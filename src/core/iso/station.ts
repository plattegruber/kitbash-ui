/**
 * Stations: the places where work is done. Each variant is a different kind of step, and each shows its state three
 * ways at once (colour wash, beacon and motion); only a running station moves.
 */
import { STATUS_META, TONE_VAR, type Status, type Tone } from "../status";
import { h, type VNode } from "../vnode";
import { isoArm } from "./arm";
import { drawBeacon, drawBox, isoCrate } from "./parts";
import { add, planeMatrix, project, ratio, type Vec3 } from "./projection";
import type { IsoCtx, IsoPart } from "./scene";

const INK = "var(--color-ink)";
const part = (at: Vec3, footprint: [number, number], render: IsoPart["render"], extra?: Partial<IsoPart>): IsoPart => ({
  at,
  footprint,
  layer: 0,
  render,
  ...extra,
});

export interface IsoStationProps {
  at?: Vec3;
  /** [width, depth, height]. Default [2, 2, 1.3]. */
  size?: Vec3;
  /**
   * machine = general processing (plan, build).
   * press = a forming step with a moving head (compile, package, deploy).
   * scanner = an inspection arch over a belt: a light sweeps what passes (test, review, verify).
   * arm = a robot arm that moves work across its pad (an agent doing the step by hand: implement, fix).
   * dock = a low pad where work enters or leaves (intake, release).
   * gate = a boom across the belt where work waits for a decision (approval, review, policy check, freeze): raised
   * while running or done, lowered otherwise, and it swings only when that changes.
   */
  variant?: "machine" | "press" | "scanner" | "arm" | "dock" | "gate";
  status?: Status;
  /** 0–1 utilisation, drawn as a gauge on the right face (machine only). */
  load?: number;
  /**
   * Short reference stencilled on the station, e.g. "B-02": on the base's left face (machine, press), on the pad's
   * top beside the machine (scanner, arm, dock, gate). Left out where it does not fit at the scene's unit, so keep it
   * short.
   */
  code?: string;
  /** Work flows toward −x (a line that runs right to left): the arm picks on the right, the dock's arrows point left. */
  reverse?: boolean;
  depth?: number;
  key?: string;
}

/** The smallest footprint each variant can draw (its pad, posts and insets need the room). */
const MIN_SIZE: Record<NonNullable<IsoStationProps["variant"]>, Vec3> = {
  machine: [0.6, 0.6, 0.1],
  press: [0.8, 0.7, 0.1],
  // the scanner's bar needs room to sweep between the belt and the arch
  scanner: [0.6, 0.75, 0.9],
  arm: [0.8, 0.8, 0.1],
  dock: [0.4, 0.4, 0.1],
  // the post behind the belt and the rest in front of it, and the boom above a crate
  gate: [0.8, 1.3, 0.9],
};

/**
 * A station's code, stencilled on the top of its pad in the near left corner, for the stations whose machine leaves
 * no face large enough for it (the scanner, the arm). `room` is the free corner, [along x, along y] in world units;
 * a code that does not fit at this `unit` is left out rather than spilling onto the machine.
 */
function padCode(
  code: string | undefined,
  unit: number,
  depth: number,
  room: [number, number],
  /** Set it in a right-hand corner instead, ending this many px along the edge: the near one, or the far one. */
  right?: { end: number; far?: boolean },
): VNode | null {
  if (!code || code.length * 6.7 + 8 > room[0] * unit || room[1] * unit < 12) return null;
  const cls = "num fill-ink text-[11px] font-medium";
  return right
    ? h("text", { x: right.end - 4, y: right.far ? 14 : depth * unit - 5, "text-anchor": "end", class: cls }, code)
    : h("text", { x: 4, y: depth * unit - 5, class: cls }, code);
}

/**
 * FactoryFloor's, for an arm station between its belts: where the crates of the belt into it stop (`pick`) and those
 * of the belt out of it start (`place`), each left out where no belt is; `empty`, for an arm that has nothing to carry
 * (a floor whose work is tracked items, or no work reaches it); and `stock`, the tone of a crate standing still at
 * either end, where no belt brings the next (the first station's pad) or none takes away the one it puts down (a
 * stopped belt, the last station's pad).
 */
interface ArmHand {
  pick?: Vec3;
  place?: Vec3;
  empty?: boolean;
  stock?: { pick?: Tone; place?: Tone };
}

/** An arm stands this far from what it picks and places when it can, or midway when they are further apart. */
const ARM_REACH = 0.85;

/**
 * Where an arm station's arm stands: the middle of its base, as far as `ARM_REACH` from both `pick` and `place` (or
 * midway between them), on the side toward the middle of the pad, or behind them when they run through it.
 */
function armCentre(pick: Vec3, place: Vec3, middle: [number, number]): [number, number] {
  const dx = place[0] - pick[0],
    dy = place[1] - pick[1];
  const half = Math.hypot(dx, dy) / 2;
  const mx = (pick[0] + place[0]) / 2,
    my = (pick[1] + place[1]) / 2;
  if (half >= ARM_REACH || half === 0) return [mx, my];
  // the two normals to pick–place; toward the middle of the pad, or else toward the back (−x −y)
  let [nx, ny] = [-dy / (2 * half), dx / (2 * half)];
  const toward = (middle[0] - mx) * nx + (middle[1] - my) * ny;
  if (toward < -1e-9 || (Math.abs(toward) <= 1e-9 && nx + ny > 0)) [nx, ny] = [-nx, -ny];
  const off = Math.sqrt(ARM_REACH * ARM_REACH - half * half);
  return [mx + nx * off, my + ny * off];
}

/**
 * A place where work is done. State is encoded three ways at once (colour wash, beacon and motion),
 * and only a running station moves.
 */
export function isoStation(
  {
    at = [0, 0, 0],
    size = [2, 2, 1.3],
    variant = "machine",
    status = "idle",
    load,
    code,
    reverse,
    depth,
    key,
  }: IsoStationProps = {},
  // FactoryFloor's: where its belts meet an arm station (see `ArmHand`)
  hand: ArmHand = {},
): IsoPart {
  const min = MIN_SIZE[variant];
  if (!(size[0] >= min[0] && size[1] >= min[1] && size[2] >= min[2]))
    throw new Error(`isoStation: \`size\` must be at least [${min.join(", ")}] for variant "${variant}"`);
  const [x, y, z] = at;
  const [w, d] = size;
  // The arm variant: an arm on the pad, moving work across the station, from just inside the edge the work comes in
  // at to just inside the one it leaves by, or from the end of the belt into it to the start of the belt out of it
  // (`hand`), on the beat of belts that carry a crate every 3.2 s (FactoryFloor's). It is an arm of its own, sorted
  // apart from the pad as a standalone one is: the crate it carries, and the next one waiting, are drawn in front of
  // its pedestal or behind it as they stand.
  let arm: IsoPart[] = [];
  // the pad's code stands in its far right corner, clear of the arm and of the crew along its near edge, unless a belt
  // arrives or leaves on the far side (where a U turns into the front row): then in the near right corner
  let codeFar = true;
  if (variant === "arm") {
    const pick = hand.pick ?? [reverse ? x + w - 0.26 : x + 0.26, y + d / 2, z + PAD];
    const place = hand.place ?? [reverse ? x + 0.26 : x + w - 0.26, y + d / 2, z + PAD];
    codeFar = pick[1] > y + 0.3 && place[1] > y + 0.3;
    const [cx, cy] = hand.pick || hand.place ? armCentre(pick, place, [x + w / 2, y + d / 2]) : [x + w / 2, y + d / 2];
    arm = isoArm({
      at: [cx - 0.35, cy - 0.35, z + PAD],
      pick,
      place,
      status,
      carrying: status === "running" && !hand.empty ? "signal" : undefined,
      period: 3.2,
      depth,
      key: key && `${key}-arm`,
    });
    // a crate standing still where it picks or places: it lifts the next off the one at its pick, and the one it puts
    // down lands on the one at its place and stays
    for (const [end, p] of [
      ["pick", pick],
      ["place", place],
    ] as const) {
      const tone = hand.stock?.[end];
      if (tone)
        arm.push(isoCrate({ at: [p[0] - 0.18, p[1] - 0.18, p[2]], tone, depth, key: key && `${key}-${end}-stock` }));
    }
  }
  return part(
    at,
    [size[0], size[1]],
    (ctx) => {
      const { unit } = ctx;
      const hgt = size[2];
      const meta = STATUS_META[status];
      const tone = meta.tone;
      const wash = status === "idle" ? "paper" : "tint";
      const color = TONE_VAR[tone];
      // the code on the left face of the base, `faceH` tall, ending before `room` px along it: raised to fit a low face,
      // and left out where it cannot fit
      const codeDecal = (faceH: number, room: number) =>
        code && faceH * unit >= 12 && code.length * 6.7 + 8 <= room
          ? h("text", { x: 8, y: Math.min(16, faceH * unit - 3), class: "num fill-ink text-[11px] font-medium" }, code)
          : null;

      if (variant === "dock") {
        const cx = (w * unit) / 2,
          cy = (d * unit) / 2;
        return h(
          "g",
          null,
          drawBox(ctx, {
            at,
            size: [w, d, 0.22],
            tone,
            top: status === "idle" ? "dots" : "tint",
            right: "solid",
            left: "hatch",
            decals: {
              top: [
                h(
                  "g",
                  { fill: "none", stroke: status === "idle" ? "var(--color-ink-3)" : color, "stroke-width": 2 },
                  [-10, 0, 10].map((o) =>
                    h("path", {
                      d: reverse ? `M${cx + o + 5} ${cy - 9}l-8 9 8 9` : `M${cx + o - 5} ${cy - 9}l8 9-8 9`,
                    }),
                  ),
                ),
                // in the near corner: under the arrows where the pad is deep enough, else beside them
                padCode(code, unit, d, [cy - 9 >= 16 ? w : Math.max(0, (cx - 19) / unit), d / 2]),
              ],
            },
          }),
        );
      }

      if (variant === "scanner") return drawScanner(ctx, { at, size, status, code });
      if (variant === "gate") return drawGate(ctx, { at, size, status, code });

      // the arm stands on it, apart
      if (variant === "arm")
        return drawBox(ctx, {
          at,
          size: [w, d, PAD],
          tone,
          top: "dots",
          left: wash,
          right: "hatch",
          // the code in a right-hand corner (see codeFar): the arm leans toward a belt at its near left where the line
          // turns, and a front-row label stands at its near left
          decals: { top: padCode(code, unit, d, [w - 0.2, d / 2 - 0.4], { end: w * unit, far: codeFar }) },
        });

      if (variant === "press") {
        const baseH = hgt * 0.3,
          headH = hgt * 0.26;
        const post = (px: number) =>
          drawBox(ctx, { at: [px, y + d / 2 - 0.1, z + baseH], size: [0.2, 0.2, hgt - baseH], right: "dense" });
        return h(
          "g",
          null,
          drawBox(ctx, {
            at,
            size: [w, d, baseH],
            tone,
            left: wash,
            right: "hatch",
            top: "dots",
            decals: { left: codeDecal(baseH, w * unit - 8) },
          }),
          post(x + 0.1),
          h(
            "g",
            {
              style: meta.active
                ? {
                    animation: "iso-press 1.4s cubic-bezier(.7,0,.3,1) infinite",
                    "--iso-stroke": `${(hgt * 0.3 * unit).toFixed(1)}px`,
                  }
                : undefined,
            },
            drawBox(ctx, {
              at: [x + 0.4, y + 0.35, z + hgt - headH - 0.1],
              size: [w - 0.8, d - 0.7, headH],
              tone,
              top: status === "idle" ? "paper" : "solid",
              left: wash,
              right: "dense",
            }),
          ),
          post(x + w - 0.3),
          drawBox(ctx, { at: [x, y + d / 2 - 0.18, z + hgt], size: [w, 0.36, 0.16], right: "solid" }),
          drawBeacon(ctx, { at: [x + w - 0.2, y + d / 2, z + hgt + 0.16], status }),
        );
      }

      const baseH = hgt * 0.62,
        capH = hgt - baseH,
        inset = 0.3;
      const faceD = d * unit;
      const v = ratio(load);
      return h(
        "g",
        null,
        drawBox(ctx, {
          at,
          size: [w, d, baseH],
          tone,
          left: wash,
          right: "hatch",
          decals: {
            left: [
              codeDecal(baseH, w * unit - 28),
              h(
                "g",
                { stroke: INK, "stroke-width": 1.25 },
                [0, 1, 2].map((i) =>
                  h("line", {
                    x1: w * unit - 26,
                    x2: w * unit - 8,
                    y1: baseH * unit - 8 - i * 5,
                    y2: baseH * unit - 8 - i * 5,
                  }),
                ),
              ),
            ],
            right:
              load !== undefined &&
              h(
                "g",
                null,
                h("rect", {
                  x: 7,
                  y: 7,
                  width: faceD - 14,
                  height: 7,
                  fill: "var(--color-surface)",
                  stroke: INK,
                  "stroke-width": 1,
                }),
                h("rect", {
                  x: 7,
                  y: 7,
                  width: (faceD - 14) * v,
                  height: 7,
                  fill: v >= 0.9 ? "var(--color-signal)" : INK,
                  style: { transition: "width 500ms var(--ease-snap)" },
                }),
              ),
          },
        }),
        drawBox(ctx, {
          at: [x + inset, y + inset, z + baseH],
          size: [w - inset * 2, d - inset * 2, capH],
          tone,
          top: status === "running" ? "hatch" : status === "failed" ? "cross" : status === "idle" ? "paper" : "tint",
          left: "paper",
          right: "dense",
        }),
        drawBeacon(ctx, { at: [x + w - 0.15, y + 0.15, z + baseH], status }),
      );
    },
    {
      // with the beacon on top
      height:
        variant === "dock" || variant === "arm"
          ? PAD // the pad, which work stands on (a lane of crates); its lamp, or its arm, sorts apart
          : variant === "press" || variant === "scanner"
            ? size[2] + 0.16 + 0.6
            : variant === "gate"
              ? gateHeight(size)
              : Math.max(size[2], size[2] * 0.62 + 0.6),
      depth,
      key,
      // a dock's lamp stands in its far corner, sorted on its own: crates on the pad pass in front of it, and
      // whatever stands behind the dock is drawn behind it
      apart:
        variant === "dock"
          ? [
              {
                at: [x + w - 0.3, y, z + 0.22],
                footprint: [0.3, 0.3],
                height: 0.6,
                layer: 0,
                depth,
                key: key && `${key}-lamp`,
                render: (ctx) => drawBeacon(ctx, { at: [x + w - 0.15, y + 0.15, z + 0.22], status }),
              },
            ]
          : arm.length
            ? arm
            : undefined,
    },
  );
}

/** The pad's height (every pad's), and the width of the belt strip across it (the scanner's and the gate's). */
const PAD = 0.22,
  BELT = 0.7;

/**
 * The pad and the belt strip that runs across it along x, which the scanner and the gate stand over. `room` is the
 * free corner for the code, [along x, along y], as for `padCode`.
 */
function drawPadBelt(
  ctx: IsoCtx,
  { at, size, status, code, room }: { at: Vec3; size: Vec3; status: Status; code?: string; room: [number, number] },
): VNode[] {
  const { unit } = ctx;
  const [x, y, z] = at;
  const [w, d] = size;
  const tone = STATUS_META[status].tone;
  return [
    drawBox(ctx, {
      at,
      size: [w, d, PAD],
      tone,
      top: status === "idle" ? "dots" : "tint",
      left: "hatch",
      right: "solid",
      decals: { top: padCode(code, unit, d, room) },
    }),
    drawBox(ctx, {
      at: [x, y + (d - BELT) / 2, z + PAD],
      size: [w, BELT, 0.06],
      top: "paper",
      left: "dots",
      right: "hatch",
      decals: {
        top: h(
          "g",
          { stroke: "var(--color-ink-3)", "stroke-width": 1 },
          Array.from({ length: Math.floor(w / 0.25) }, (_, i) =>
            h("line", { x1: (i + 0.5) * 0.25 * unit, x2: (i + 0.5) * 0.25 * unit, y1: 3, y2: BELT * unit - 3 }),
          ),
        ),
      },
    }),
  ];
}

/** The inspection arch: a belt strip across the pad, an arch over it, and a light bar that sweeps while it runs. */
function drawScanner(
  ctx: IsoCtx,
  { at, size, status, code }: { at: Vec3; size: Vec3; status: Status; code?: string },
): VNode {
  const { unit } = ctx;
  const [x, y, z] = at;
  const [w, d, hgt] = size;
  const meta = STATUS_META[status];
  const tone = meta.tone;
  const color = TONE_VAR[tone];
  const POST = 0.22,
    TOP = 0.26;
  const ax = x + w / 2 - 0.28; // the arch stands across the middle of the pad
  const inner = hgt - TOP; // height under the arch
  const span = d - 0.3; // the arch spans the pad, leaving a margin
  const y0 = y + 0.15;
  // the bar sweeps from just under the arch to just above the belt
  const barTop = z + inner - 0.1,
    barBottom = z + PAD + 0.12;
  const sweep = (barTop - barBottom) * unit;
  const pitch = Math.max(9, 0.32 * unit);
  const bar = (at: number) =>
    drawBox(ctx, {
      at: [ax + 0.12, y0 + POST, at],
      size: [0.32, span - POST * 2, 0.05],
      tone,
      top: status === "idle" ? "paper" : "solid",
      left: status === "idle" ? "paper" : "solid",
      right: "dense",
    });
  const resting = status === "done" ? barTop : status === "failed" || status === "blocked" ? barBottom : barTop;
  const post = (py: number) =>
    drawBox(ctx, { at: [ax, py, z + PAD], size: [0.56, POST, inner - PAD], tone, left: "paper", right: "dense" });
  return h(
    "g",
    null,
    // the code in the corner in front of the belt, left of the arch
    drawPadBelt(ctx, { at, size, status, code, room: [w / 2 - 0.28, d / 2 - 0.4] }),
    post(y0),
    meta.active
      ? h(
          "g",
          {
            key: "sweep",
            style: { "--iso-stroke": `${sweep.toFixed(1)}px`, animation: "iso-press 1.8s ease-in-out infinite" },
          },
          bar(barTop),
        )
      : h("g", { key: "bar" }, bar(resting)),
    drawBox(ctx, {
      at: [ax, y0, z + inner],
      size: [0.56, span, TOP],
      tone,
      top: "paper",
      left: status === "idle" ? "paper" : "tint",
      right: "dense",
      decals: {
        // the verdict lamps along the arch's long face, lit in the status tone, as many as it holds
        right: Array.from({ length: Math.max(0, Math.floor((span * unit - 8) / pitch)) }, (_, i) =>
          h("rect", {
            x: 6 + i * pitch,
            y: (TOP * unit) / 2 - 2.5,
            width: 5,
            height: 5,
            fill: status === "idle" ? "var(--color-surface)" : color,
            stroke: INK,
            "stroke-width": 1,
          }),
        ),
      },
    }),
    post(y0 + span - POST),
    drawBeacon(ctx, { at: [ax + 0.28, y0 + span - POST / 2, z + hgt], status }),
  );
}

/** The gate's boom, raised: how far it turns from lying across the belt. */
const GATE_OPEN = 80;

/**
 * Where the gate's pieces stand, from its far corner: the post behind the belt, the hinge on the post's far-x face
 * (so the raised boom stands behind the lamp, not over it), the boom from the hinge across the belt to the rest in
 * front of it.
 */
function gateGeometry([x, y, z]: Vec3, [w, d, hgt]: Vec3) {
  const POST = 0.22,
    BOOM = 0.2, // the boom's height: room for its fill to read
    THICK = 0.1, // and its thickness along x
    STUB = 0.14; // the counterweight behind the hinge
  const beltY = y + (d - BELT) / 2;
  const px = x + w / 2 - POST / 2,
    py = Math.max(y + 0.04, beltY - POST - 0.08);
  const postH = hgt * 0.62; // above the pad
  // the boom lies across a crate's middle: the crate would meet it
  const hinge: Vec3 = [px, py + POST / 2, z + PAD + 0.4];
  const restY = Math.min(y + d - 0.1, beltY + BELT + 0.24);
  const length = restY - hinge[1];
  return { POST, BOOM, THICK, STUB, px, py, postH, hinge, length, restY };
}

/** The height of a gate's box: the lamp on its post, or the boom's raised tip if that stands higher. */
function gateHeight(size: Vec3): number {
  const g = gateGeometry([0, 0, 0], size);
  const a = (GATE_OPEN * Math.PI) / 180;
  const tip = g.hinge[2] + g.length * Math.sin(a) + (g.BOOM / 2) * Math.cos(a);
  return Math.max(PAD + g.postH + 0.6, tip);
}

/**
 * The gate: a post behind the belt and a boom across it that rests on a short post in front. The boom is raised while
 * work passes (running) and once it has (done), and lowered across the belt otherwise; its face is filled with what
 * holds it (dots while work waits, cross when rejected). It turns in the y–z plane, so it swings in place when the
 * status crosses between open and closed, and nowhere else.
 */
function drawGate(
  ctx: IsoCtx,
  { at, size, status, code }: { at: Vec3; size: Vec3; status: Status; code?: string },
): VNode {
  const { unit } = ctx;
  const [, , z] = at;
  const [w] = size;
  const g = gateGeometry(at, size);
  const meta = STATUS_META[status];
  const tone = meta.tone;
  const open = status === "running" || status === "done";
  const fill =
    status === "idle"
      ? "paper"
      : status === "queued" || status === "blocked"
        ? "dots"
        : status === "failed"
          ? "cross"
          : "tint";
  const [hx, hy, hz] = g.hinge;
  const len = g.length * unit,
    stub = g.STUB * unit,
    bh = g.BOOM * unit;
  const turn = {
    transform: `rotate(${open ? GATE_OPEN : 0}deg)`,
    "transform-origin": "0 0",
    transition: "transform 600ms var(--ease-snap)",
  };
  // the boom: its face in the y–z plane, drawn from the hinge toward +y (the plane's −x), given thickness by copies
  // one pixel apart along x, the near one filled and lit
  const n = Math.max(1, Math.round(g.THICK * unit));
  const box = { x: -len, y: -bh / 2, width: len + stub, height: bh };
  const boom = Array.from({ length: n + 1 }, (_, i) => {
    const near = i === n;
    return h(
      "g",
      {
        key: `boom${i}`,
        transform: planeMatrix("right", project(add(ctx.offset, [hx - g.THICK + (g.THICK * i) / n, hy, hz]), unit)),
      },
      h(
        "g",
        { style: turn },
        h("rect", {
          ...box,
          fill: "var(--color-surface)",
          stroke: near || i === 0 ? INK : undefined,
          "stroke-width": near || i === 0 ? 1.25 : undefined,
        }),
        near && fill === "tint" && h("rect", { key: "tint", ...box, fill: TONE_VAR[tone], opacity: 0.18 }),
        near &&
          fill !== "paper" &&
          fill !== "tint" &&
          h("rect", { key: "tx", ...box, fill: `url(#${ctx.pid}-${fill}-${tone})` }),
        near && h("rect", { key: "line", ...box, fill: "none", stroke: INK, "stroke-width": 1.25 }),
        // the counterweight behind the hinge
        near && h("rect", { key: "weight", x: 0, y: -bh / 2, width: stub, height: bh, fill: INK }),
      ),
    );
  });
  const restH = hz - g.BOOM / 2 - (z + PAD);
  return h(
    "g",
    null,
    // the code in the near left corner, left of the rest
    drawPadBelt(ctx, { at, size, status, code, room: [w / 2 - 0.15, size[1] / 2 - 0.4] }),
    drawBox(ctx, {
      at: [hx - g.THICK / 2 - 0.06, g.restY - 0.12, z + PAD],
      size: [0.12, 0.12, restH],
      left: "paper",
      right: "dense",
    }),
    // behind the post: the boom turns on its far face
    boom,
    drawBox(ctx, {
      at: [g.px, g.py, z + PAD],
      size: [g.POST, g.POST, g.postH],
      tone,
      left: "paper",
      right: "dense",
    }),
    drawBeacon(ctx, { at: [g.px + g.POST / 2, g.py + g.POST / 2, z + PAD + g.postH], status }),
  );
}
