/**
 * Stations: the places where work is done. Each variant is a different kind of step, and each shows its state three
 * ways at once (colour wash, beacon and motion); only a running station moves.
 */
import { STATUS_META, TONE_VAR, type Status, type Tone } from "../status";
import { h, type VNode } from "../vnode";
import { isoArm } from "./arm";
import {
  BEACON_POLE,
  PRESS_BAR,
  STATION_PAD,
  checkLabel,
  checkPoint,
  checkStatus,
  checkWord,
  stationFrame,
} from "./iso-internal";
import { withLabel, type LabelPoint } from "./part-label";
import { drawBeacon, drawBox, isoCrate, type IsoPartLabel } from "./parts";
import { add, ratio } from "./iso-math";
import { planeMatrix, project, type Vec3 } from "./projection";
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
  /** Default "idle". Shown by its colour wash and beacon; only a running station moves. */
  status?: Status;
  /** 0–1 utilisation, drawn as a gauge on the right face (machine only). */
  load?: number;
  /**
   * Short reference stencilled on the station, e.g. "B2": on the base's left face (machine, press), on the pad's
   * top beside the machine (scanner, arm, dock, gate). Left out where it does not fit at the scene's unit, so keep it
   * short: at the default size and unit, two characters fit on every variant, four ("B-02") not on a scanner or a gate.
   */
  code?: string;
  /** Work flows toward −x (a line that runs right to left): the arm picks on the right, the dock's arrows point left. */
  reverse?: boolean;
  /** A label standing on its top, its status this one's; with `select`, a click on it selects it too. */
  label?: IsoPartLabel;
  /**
   * Fix the draw order by hand: a number compared with the middle (x + y + z) of every other object's box, higher
   * drawn in front. Leave it out and the scene sorts by boxes, which is right unless parts intersect.
   */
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

const VARIANTS = Object.keys(MIN_SIZE) as NonNullable<IsoStationProps["variant"]>[];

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
  /** In the near left corner, set it 1.5 px further into the corner (2.5 from the left edge, its baseline 4 from the near). */
  snug?: boolean,
): VNode | null {
  if (!code || code.length * 6.7 + 8 > room[0] * unit || room[1] * unit < 12) return null;
  const cls = "num fill-ink text-[11px] font-medium";
  return right
    ? h("text", { x: right.end - 4, y: right.far ? 14 : depth * unit - 5, "text-anchor": "end", class: cls }, code)
    : h("text", { x: snug ? 2.5 : 4, y: depth * unit - (snug ? 4 : 5), class: cls }, code);
}

/**
 * FactoryFloor's, for a station between its belts. For an arm station: where the crates of the belt into it stop
 * (`pick`) and those of the belt out of it start (`place`), each left out where no belt is; `empty`, for an arm that has
 * nothing to carry (a floor whose work is tracked items, or no work reaches it); and `stock`, the tone of a crate
 * standing still at either end, where no belt brings the next (the first station's pad) or none takes away the one it
 * puts down (a stopped belt, the last station's pad). For a pad that work rides across (scanner, gate, dock): `turn`,
 * where the line turns on it, and `pace`, the speed of the crates riding it. For an arm, `turn` too: its base stands
 * inside the turn, clear of the line work rides.
 */
interface StationHand {
  pick?: Vec3;
  place?: Vec3;
  empty?: boolean;
  stock?: { pick?: Tone; place?: Tone };
  /**
   * The strip turns a corner in the middle of the pad: work comes in along x and leaves by the near edge (`out`), or
   * comes in by the far edge and leaves along x (`in`, with `reverse`). The machine over it stands on the leg along x;
   * an arm's base, inside the turn.
   */
  turn?: "in" | "out";
  /** World units a second: how fast the strip's rollers turn while the station runs. Default that of a belt's crates. */
  pace?: number;
  /**
   * Told where the station's label stands when it is on the lamp or the crossbar (see `Built`), or undefined:
   * FactoryFloor stands its own label there.
   */
  point?: (at: LabelPoint | undefined) => void;
}

/**
 * A station and the point its label stands on, for the stations whose pad or base leaves nothing at a corner to point
 * at: the top of an arm's lamp (over its turret), a gate's (on its post) or a scanner's (on the near end of its arch),
 * or a press's crossbar, on its left end. (Its lamp, on the right end, falls within a box's margin of a gate's across
 * the aisle of a FactoryFloor's U, where neither label's pole could pass clear of the other's box.) Undefined for a
 * machine and a dock, whose labels stand at a corner.
 */
interface Built {
  body: IsoPart;
  point?: LabelPoint;
}

/** An arm stands this far from what it picks and places when it can, and never further than it reaches (isoArm's). */
const ARM_REACH = 0.85,
  ARM_MAX = 1.15;
/**
 * How far the middle of an arm station's base stands from the line its work rides through the pad (FactoryFloor's
 * tracked items glide along it): half a crate (0.18), half its pedestal (0.23) and a little room, so a crate passes
 * beside the pedestal, never through it.
 */
const ARM_CLEAR = 0.45;
/** Half an arm's base (isoArm's is 0.7 square), which stands wholly on the pad, and half the pedestal on it. */
const BASE_HALF = 0.35,
  PEDESTAL_HALF = 0.23;

/**
 * Where an arm station's arm stands: the middle of its base, on its pad (`pad`, [x0, y0, x1, y1]), off the line work
 * rides through it. Where the line runs straight from `pick` to `place`, as far as `ARM_REACH` from both (or midway
 * between them), at least `ARM_CLEAR` to the side toward the middle of the pad, or in front of the line (+x +y) where
 * it runs through the middle: the far corner, where the pad's code stands, stays clear, and work passes behind the
 * base. Where it turns a corner (`turn`: along x then out by the near edge, or in by the far edge then along x), inside
 * the turn, `ARM_CLEAR` from both legs.
 */
function armCentre(
  pick: Vec3,
  place: Vec3,
  pad: [number, number, number, number],
  turn?: "in" | "out",
): [number, number] {
  const onPad = ([cx, cy]: [number, number]): [number, number] => [
    Math.min(Math.max(cx, pad[0] + BASE_HALF), pad[2] - BASE_HALF),
    Math.min(Math.max(cy, pad[1] + BASE_HALF), pad[3] - BASE_HALF),
  ];
  // the corner the line turns: along x from the pick to below the place, or along y from the pick to beside it
  const corner = turn === "out" ? [place[0], pick[1]] : turn === "in" ? [pick[0], place[1]] : null;
  const unit = (p: Vec3, from: number[]) => {
    const l = Math.hypot(p[0] - from[0], p[1] - from[1]);
    return l ? [(p[0] - from[0]) / l, (p[1] - from[1]) / l] : null;
  };
  const [a, b] = corner ? [unit(pick, corner), unit(place, corner)] : [null, null];
  if (corner && a && b) return onPad([corner[0] + (a[0] + b[0]) * ARM_CLEAR, corner[1] + (a[1] + b[1]) * ARM_CLEAR]);
  const dx = place[0] - pick[0],
    dy = place[1] - pick[1];
  const span = Math.hypot(dx, dy) / 2;
  const mx = (pick[0] + place[0]) / 2,
    my = (pick[1] + place[1]) / 2;
  if (span === 0) return onPad([mx, my]);
  // the two normals to pick–place; toward the middle of the pad, or else toward the front (+x +y)
  let [nx, ny] = [-dy / (2 * span), dx / (2 * span)];
  const toward = ((pad[0] + pad[2]) / 2 - mx) * nx + ((pad[1] + pad[3]) / 2 - my) * ny;
  if (toward < -1e-9 || (Math.abs(toward) <= 1e-9 && nx + ny < 0)) [nx, ny] = [-nx, -ny];
  const off = Math.min(
    Math.max(ARM_CLEAR, Math.sqrt(Math.max(0, ARM_REACH * ARM_REACH - span * span))),
    Math.sqrt(Math.max(0, ARM_MAX * ARM_MAX - span * span)),
  );
  return onPad([mx + nx * off, my + ny * off]);
}

/**
 * A place where work is done. State is encoded three ways at once (colour wash, beacon and motion),
 * and only a running station moves.
 */
export function isoStation(props: IsoStationProps = {}, hand: StationHand = {}): IsoPart {
  const { at = [0, 0, 0], size = [2, 2, 1.3], variant = "machine", status = "idle", label } = props;
  // before anything is drawn: an arm station's arm would otherwise name itself in the error
  checkPoint("isoStation", "at", at);
  checkWord("isoStation", "variant", variant, VARIANTS);
  checkStatus("isoStation", "status", status);
  if (label) checkLabel("isoStation", label, "label.");
  const { body, point } = station(props, hand);
  hand.point?.(point);
  // its label stands where FactoryFloor's do: on its lamp or its crossbar, or at its far corner, on the machine or on a
  // dock's pad; chosen, it is framed as FactoryFloor frames its station, round the whole machine (which stands apart
  // from a scanner's, a gate's or an arm's pad) or a dock's pad
  const top = at[2] + (variant === "dock" ? PAD : size[2]);
  return withLabel(body, label, point ?? [at[0] + 0.2, at[1] + 0.2, top], status, stationFrame(variant, at, size));
}

function station(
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
  // FactoryFloor's: where its belts meet it (see `StationHand`)
  hand: StationHand = {},
): Built {
  const min = MIN_SIZE[variant];
  // finite, too: a scanner draws its strip's rollers one by one
  if (!(size?.length === 3 && Array.from(size).every((v, k) => v >= min[k] && Number.isFinite(v))))
    throw new Error(`isoStation: \`size\` must be finite and at least [${min.join(", ")}] for variant "${variant}"`);
  const [x, y, z] = at;
  const [w, d] = size;
  // A pad that work rides across (scanner, gate, dock): the pad, and apart from it the strip crates ride and each piece
  // of the machine over it, so a crate is drawn under the arch, past the posts and under the raised boom as it stands
  if (variant === "dock" || variant === "scanner" || variant === "gate")
    return padStation({ at, size, variant, status, code, reverse: !!reverse, depth, key }, hand);
  // The arm variant: an arm on the pad, moving work across the station, from just inside the edge the work comes in
  // at to just inside the one it leaves by, or from the end of the belt into it to the start of the belt out of it
  // (`hand`), on the beat of belts that carry a crate every 3.2 s (FactoryFloor's). It is an arm of its own, sorted
  // apart from the pad as a standalone one is: the crate it carries, and the next one waiting, are drawn in front of
  // its pedestal or behind it as they stand.
  let arm: IsoPart[] = [];
  let ring: IsoPart | undefined;
  // the pad's code stands in its far right corner, clear of the arm and of the crew along its near edge, unless a belt
  // arrives or leaves on the far side (where a U turns into the front row): then in the near right corner. A base that
  // stands back toward the far edge leaves it only the room right of its pedestal, which would hide it
  let codeFar = true,
    codeRoom = w - 0.2;
  // on the top of the left end of a press's crossbar
  let point: LabelPoint | undefined = variant === "press" ? [x + 0.2, y + d / 2, z + size[2] + PRESS_BAR] : undefined;
  if (variant === "arm") {
    const pick = hand.pick ?? [reverse ? x + w - 0.26 : x + 0.26, y + d / 2, z + PAD];
    const place = hand.place ?? [reverse ? x + 0.26 : x + w - 0.26, y + d / 2, z + PAD];
    codeFar = pick[1] > y + 0.3 && place[1] > y + 0.3;
    const [cx, cy] =
      hand.pick || hand.place ? armCentre(pick, place, [x, y, x + w, y + d], hand.turn) : [x + w / 2, y + d / 2];
    if (codeFar && cy - PEDESTAL_HALF < y + 0.5) codeRoom = Math.min(codeRoom, x + w - (cx + PEDESTAL_HALF));
    arm = isoArm({
      at: [cx - BASE_HALF, cy - BASE_HALF, z + PAD],
      pick,
      place,
      status,
      carrying: status === "running" && !hand.empty ? "signal" : undefined,
      period: 3.2,
      depth,
      key: key && `${key}-arm`,
    });
    // its lamp stands on its turret, 0.08 in from the pedestal's far corner and 0.26 over its top (isoArm's)
    const base = arm[0];
    // the ring round its base (isoArm's, a part apart from its pedestal) is drawn on the pad, under all that stands on it
    ring = base.apart?.[0];
    arm[0] = { ...base, apart: undefined };
    point = { lamp: [base.at[0] + 0.08, base.at[1] + 0.08, base.at[2] + base.height! + 0.26] };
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
  const body = part(
    at,
    [size[0], size[1]],
    (ctx) => {
      const { unit } = ctx;
      const hgt = size[2];
      const meta = STATUS_META[status];
      const tone = meta.tone;
      const wash = status === "idle" ? "paper" : "tint";
      // the code on the left face of the base, `faceH` tall, ending before `room` px along it: raised to fit a low face,
      // and left out where it cannot fit
      const codeDecal = (faceH: number, room: number) =>
        code && faceH * unit >= 12 && code.length * 6.7 + 8 <= room
          ? h("text", { x: 8, y: Math.min(16, faceH * unit - 3), class: "num fill-ink text-[11px] font-medium" }, code)
          : null;

      // the arm stands on it, apart, and the ring round the arm's base on its top
      if (variant === "arm")
        return h(
          "g",
          null,
          drawBox(ctx, {
            at,
            size: [w, d, PAD],
            tone,
            top: "dots",
            left: wash,
            right: "hatch",
            // the code in a right-hand corner (see codeFar): the arm leans toward a belt at its near left where the line
            // turns, and a front-row label stands at its near left
            decals: { top: padCode(code, unit, d, [codeRoom, d / 2 - 0.4], { end: w * unit, far: codeFar }) },
          }),
          ring?.render(ctx),
        );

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
          drawBox(ctx, { at: [x, y + d / 2 - 0.18, z + hgt], size: [w, 0.36, PRESS_BAR], right: "solid" }),
          drawBeacon(ctx, { at: [x + w - 0.2, y + d / 2, z + hgt + PRESS_BAR], status }),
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
              // three vent slots at the near end of the face, as many as fit under its top edge, none on a narrow one
              w * unit >= 34 &&
                h(
                  "g",
                  { stroke: INK, "stroke-width": 1.25 },
                  [0, 1, 2]
                    .filter((i) => baseH * unit - 8 - i * 5 >= 3)
                    .map((i) =>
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
      // with the beacon on top; an arm station's pad is what work stands on, and its arm sorts apart
      height:
        variant === "arm"
          ? PAD
          : variant === "press"
            ? size[2] + PRESS_BAR + 0.6
            : Math.max(size[2], size[2] * 0.62 + 0.6),
      depth,
      key,
      apart: arm.length ? arm : undefined,
    },
  );
  return { body, point };
}

/**
 * The pad's height (every pad's); the width of the strip across a pad that work rides (the scanner's, the gate's, the
 * dock's bed) and its thickness: its top is level with a belt's (isoConveyor's default height), so crates ride on
 * from one to the other.
 */
const PAD = STATION_PAD,
  BELT = 0.7,
  STRIP = 0.18;
/** A crate's side (isoCrate's). */
const CRATE = 0.36;
/** How fast a belt's crates ride (FactoryFloor's: 2.2 in 3.2 s), in world units a second: a strip's rollers' default. */
const PACE = 2.2 / 3.2;

/** One straight stretch of a pad's strip, and which way work rides it. */
interface Leg {
  at: Vec3;
  size: Vec3;
  axis: "x" | "y";
  dir: 1 | -1;
}

/**
 * Where a pad's strip runs: one leg straight across along x, or, where the line turns on it (`turn`), a leg along x and
 * one along y that meet at a turntable in the middle of the pad. `mid` is the middle, along x, of the stretch the
 * machine stands over: the whole pad, or the leg along x.
 */
function padStrip(
  [x, y, z]: Vec3,
  [w, d]: Vec3,
  width: number,
  reverse: boolean,
  turn?: "in" | "out",
): { legs: Leg[]; table?: { at: Vec3; size: Vec3 }; mid: number } {
  const top = z + PAD,
    sy = y + (d - width) / 2;
  if (!turn)
    return { legs: [{ at: [x, sy, top], size: [w, width, STRIP], axis: "x", dir: reverse ? -1 : 1 }], mid: x + w / 2 };
  const tx = x + (w - width) / 2;
  const along: Leg = { at: [x, sy, top], size: [tx - x, width, STRIP], axis: "x", dir: turn === "in" ? -1 : 1 };
  const across: Leg =
    turn === "out"
      ? { at: [tx, sy + width, top], size: [width, y + d - sy - width, STRIP], axis: "y", dir: 1 }
      : { at: [tx, y, top], size: [width, sy - y, STRIP], axis: "y", dir: 1 };
  return {
    legs: turn === "out" ? [along, across] : [across, along],
    table: { at: [tx, sy, top], size: [width, width, STRIP] },
    mid: x + (tx - x) / 2,
  };
}

/**
 * A leg of a strip: rollers that turn the way work rides while the station runs, at `pace`, or (a dock's bed) the
 * arrows that say which way it goes.
 */
function drawLeg(
  ctx: IsoCtx,
  { at, size, axis, dir }: Leg,
  running: boolean,
  pace: number,
  arrows?: Tone | null,
): VNode {
  const { unit, offset } = ctx;
  const alongX = axis === "x";
  const W = size[0] * unit,
    D = size[1] * unit;
  const length = alongX ? size[0] : size[1];
  let top: VNode | null;
  if (arrows !== undefined) {
    // the arrows (drawn on 30 × 18 px), as large as the leg holds; left out where it holds them too small to read
    const k = Math.min(1, ((alongX ? D : W) - 4) / 18, (length * unit - 4) / 30);
    const back = alongX && dir < 0;
    top =
      k >= 0.45
        ? h(
            "g",
            {
              transform: `translate(${(W / 2).toFixed(1)} ${(D / 2).toFixed(1)})${alongX ? "" : " rotate(90)"} scale(${k.toFixed(3)})`,
              fill: "none",
              stroke: arrows ? TONE_VAR[arrows] : "var(--color-ink-3)",
              "stroke-width": 2,
              "vector-effect": "non-scaling-stroke",
            },
            [-10, 0, 10].map((o) => h("path", { d: back ? `M${o + 5} -9l-8 9 8 9` : `M${o - 5} -9l8 9-8 9` })),
          )
        : null;
  } else {
    const step = unit * 0.3;
    const clip = `${ctx.pid}-strip-${add(offset, at).join("_")}-${axis}`.replace(/\./g, "p");
    const rollers: VNode[] = [];
    for (let p = -step; p < length * unit + step; p += step)
      rollers.push(
        alongX ? h("line", { x1: p, x2: p, y1: 3, y2: D - 3 }) : h("line", { y1: p, y2: p, x1: 3, x2: W - 3 }),
      );
    top = h(
      "g",
      null,
      h("clipPath", { id: clip }, h("rect", { width: W, height: D })),
      h(
        "g",
        { "clip-path": `url(#${clip})`, stroke: "var(--color-ink-3)", "stroke-width": 1 },
        h(
          "g",
          {
            style: {
              "--iso-dx": alongX ? `${step * dir}px` : "0px",
              "--iso-dy": alongX ? "0px" : `${step * dir}px`,
              animation: `iso-travel ${(0.3 / pace).toFixed(3)}s linear infinite ${running ? "running" : "paused"}`,
            },
          },
          rollers,
        ),
      ),
    );
  }
  return drawBox(ctx, {
    at,
    size,
    top: "paper",
    left: alongX ? "dots" : "paper",
    right: alongX ? "hatch" : "dots",
    decals: { top },
  });
}

/**
 * The scanner, the gate and the dock: a pad with a strip across it at a belt's height, which work rides from the belt
 * into the station to the belt out of it, and the machine over it, each piece a part of its own (see `isoStation`).
 */
function padStation(
  {
    at,
    size,
    variant,
    status,
    code,
    reverse,
    depth,
    key,
  }: {
    at: Vec3;
    size: Vec3;
    variant: "dock" | "scanner" | "gate";
    status: Status;
    code?: string;
    reverse: boolean;
    depth?: number;
    key?: string;
  },
  { turn, pace = PACE }: StationHand,
): Built {
  const [x, y, z] = at;
  const [w, d, hgt] = size;
  const meta = STATUS_META[status];
  const tone = meta.tone;
  const name = (piece: string) => key && `${key}-${piece}`;
  const piece = (pAt: Vec3, pSize: Vec3, render: IsoPart["render"], pKey: string): IsoPart => ({
    at: pAt,
    footprint: [pSize[0], pSize[1]],
    height: pSize[2],
    layer: 0,
    depth,
    key: name(pKey),
    render,
  });
  // the scanner's arch keeps its posts clear of the strip, and the gate's post stands clear behind it (see
  // `gateGeometry`): a small one has a narrow strip
  const POST = 0.22;
  const width =
    variant === "scanner"
      ? Math.min(BELT, Math.max(0.1, d - 0.3 - 2 * POST - 0.04))
      : variant === "gate"
        ? Math.min(BELT, d - 2 * GATE_BEHIND)
        : Math.min(BELT, d - 0.1);
  const strip = padStrip(at, size, width, reverse, turn);
  const { mid } = strip;
  const apart: IsoPart[] = strip.legs.map((leg, i) =>
    piece(
      leg.at,
      leg.size,
      (ctx) => drawLeg(ctx, leg, meta.active, pace, variant === "dock" ? (status === "idle" ? null : tone) : undefined),
      `strip${i}`,
    ),
  );
  if (strip.table) {
    const t = strip.table;
    apart.push(
      piece(
        t.at,
        t.size,
        (ctx) =>
          drawBox(ctx, {
            at: t.at,
            size: t.size,
            top: "paper",
            left: "dots",
            right: "hatch",
            decals: {
              top: h("circle", {
                cx: (t.size[0] * ctx.unit) / 2,
                cy: (t.size[1] * ctx.unit) / 2,
                // none where the table is too small on screen for a ring inside it, rather than a negative radius
                r: Math.max(0, (t.size[0] * ctx.unit) / 2 - 4),
                fill: "none",
                stroke: "var(--color-ink-3)",
                "stroke-width": 1,
              }),
            },
          }),
        "table",
      ),
    );
  }
  // the free corner of the pad for its code (see padCode): in front of the strip, or, where the line turns, in the
  // band the turn leaves clear (behind the strip when it turns toward the near edge), right of the machine
  const band = (d - width) / 2;
  let point: LabelPoint | undefined;
  let codeAt: {
    room: [number, number] | ((unit: number) => [number, number]);
    right?: { end: (unit: number) => number; far?: boolean };
    snug?: boolean;
  };

  if (variant === "dock") {
    // the lamp in the far corner, sorted on its own: crates on the bed pass in front of it
    apart.push(
      piece(
        [x + w - 0.3, y, z + PAD],
        [0.3, 0.3, 0.6],
        (ctx) => drawBeacon(ctx, { at: [x + w - 0.15, y + 0.15, z + PAD], status }),
        "lamp",
      ),
    );
    codeAt =
      turn === "out"
        ? { room: [w - 0.35, band], right: { end: (unit) => (w - 0.3) * unit, far: true } }
        : { room: [w, band] };
  } else if (variant === "scanner") {
    const TOP = 0.26;
    const ax = mid - 0.28; // the arch stands across the middle of the stretch
    const inner = hgt - TOP; // height under the arch
    const span = d - 0.3; // the arch spans the pad, leaving a margin
    const y0 = y + 0.15;
    // the bar sweeps from just under the arch down to just over the crates riding under it, where the arch is tall
    // enough (FactoryFloor's is), and never into the strip
    const barTop = z + inner - 0.1,
      barBottom = z + Math.max(PAD + STRIP + 0.05, Math.min(PAD + STRIP + CRATE + 0.04, inner - 0.24));
    const sweep = barTop - barBottom;
    const resting = status === "failed" || status === "blocked" ? barBottom : barTop;
    // the lamp on the near end of the arch
    const beacon: Vec3 = [ax + 0.28, y0 + span - POST / 2, z + hgt];
    point = { lamp: [beacon[0], beacon[1], beacon[2] + BEACON_POLE] };
    const post = (py: number, k: string) =>
      piece(
        [ax, py, z + PAD],
        [0.56, POST, inner - PAD],
        (ctx) =>
          drawBox(ctx, { at: [ax, py, z + PAD], size: [0.56, POST, inner - PAD], tone, left: "paper", right: "dense" }),
        k,
      );
    const bar = (ctx: IsoCtx, barZ: number) =>
      drawBox(ctx, {
        at: [ax + 0.12, y0 + POST, barZ],
        size: [0.32, span - POST * 2, 0.05],
        tone,
        top: status === "idle" ? "paper" : "solid",
        left: status === "idle" ? "paper" : "solid",
        right: "dense",
      });
    apart.push(
      post(y0, "post-far"),
      post(y0 + span - POST, "post-near"),
      piece(
        [ax + 0.12, y0 + POST, barBottom],
        [0.32, span - POST * 2, sweep + 0.05],
        (ctx) =>
          meta.active
            ? h(
                "g",
                {
                  key: "sweep",
                  style: {
                    "--iso-stroke": `${(sweep * ctx.unit).toFixed(1)}px`,
                    animation: "iso-press 1.8s ease-in-out infinite",
                  },
                },
                bar(ctx, barTop),
              )
            : h("g", { key: "bar" }, bar(ctx, resting)),
        "bar",
      ),
      piece(
        [ax, y0, z + inner],
        [0.56, span, TOP + 0.6],
        (ctx) => {
          const { unit } = ctx;
          const pitch = Math.max(9, 0.32 * unit);
          return h(
            "g",
            null,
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
                    fill: status === "idle" ? "var(--color-surface)" : TONE_VAR[tone],
                    stroke: INK,
                    "stroke-width": 1,
                  }),
                ),
              },
            }),
            drawBeacon(ctx, { at: beacon, status }),
          );
        },
        "arch",
      ),
    );
    const clear = x + w - (ax + 0.56) - 0.05;
    codeAt =
      turn === "out"
        ? { room: [clear, band], right: { end: (unit) => w * unit, far: true } }
        : turn === "in"
          ? { room: [clear, band], right: { end: (unit) => w * unit } }
          : // in the corner in front of the strip, left of the arch, set snug into it. The near post rises over the pad
            // 0.15 in from the near edge, so on screen its edge leans over the code's end: the code ends where that edge
            // stands at the code's top (its figures 7.75 px tall over a baseline 4 px in from the near edge)
            { room: (unit) => [ax - x + 0.15 - 6 / unit, d / 2 - 0.4], snug: true };
  } else {
    const g = gateGeometry(at, size, mid, width);
    const open = status === "running" || status === "done";
    const [hx, , hz] = g.hinge;
    const restH = hz - g.BOOM / 2 - (z + PAD);
    const boom = boomBox(g, open);
    // the lamp on the post; a label on it clears the boom raised, whatever the status, so it stays put as it swings
    const beacon: Vec3 = [g.px + g.POST / 2, g.py + g.POST / 2, z + PAD + g.postH];
    const ball: Vec3 = [beacon[0], beacon[1], beacon[2] + BEACON_POLE];
    const raised = boomBox(g, true);
    // how far the raised boom's box reaches over the lamp's middle on screen, a unit at a time: its highest top corner
    const [bx, by, bz] = raised.at;
    const [bw, bd, bh] = raised.size;
    const corners: Vec3[] = [
      [bx, by, bz + bh],
      [bx + bw, by, bz + bh],
      [bx, by + bd, bz + bh],
      [bx + bw, by + bd, bz + bh],
    ];
    point = { lamp: ball, clear: Math.max(...corners.map((c) => project(ball, 1)[1] - project(c, 1)[1])) };
    apart.push(
      piece(
        [hx - g.THICK / 2 - 0.06, g.restY - 0.12, z + PAD],
        [0.12, 0.12, restH],
        (ctx) =>
          drawBox(ctx, {
            at: [hx - g.THICK / 2 - 0.06, g.restY - 0.12, z + PAD],
            size: [0.12, 0.12, restH],
            left: "paper",
            right: "dense",
          }),
        "rest",
      ),
      // behind the post along x: the boom turns on its far face
      piece(boom.at, boom.size, (ctx) => drawBoom(ctx, g, status, open), "boom"),
      piece(
        [g.px, g.py, z + PAD],
        [g.POST, g.POST, g.postH + 0.6],
        (ctx) =>
          h(
            "g",
            null,
            drawBox(ctx, {
              at: [g.px, g.py, z + PAD],
              size: [g.POST, g.POST, g.postH],
              tone,
              left: "paper",
              right: "dense",
            }),
            drawBeacon(ctx, { at: beacon, status }),
          ),
        "post",
      ),
    );
    const clear = x + w - (g.px + g.POST) - 0.05;
    codeAt =
      turn === "out"
        ? { room: [clear, band], right: { end: (unit) => w * unit, far: true } }
        : turn === "in"
          ? { room: [clear, band], right: { end: (unit) => w * unit } }
          : // in the near left corner, left of the rest
            { room: [hx - g.THICK / 2 - 0.06 - x - 0.04, d / 2 - 0.4] };
  }
  const topDecal = (unit: number) =>
    padCode(
      code,
      unit,
      d,
      typeof codeAt.room === "function" ? codeAt.room(unit) : codeAt.room,
      codeAt.right && { end: codeAt.right.end(unit), far: codeAt.right.far },
      codeAt.snug,
    );
  const body: IsoPart = {
    at,
    footprint: [w, d],
    // the pad, which the strip and the machine stand on
    height: PAD,
    layer: 0,
    depth,
    key,
    render: (ctx) =>
      drawBox(ctx, {
        at,
        size: [w, d, PAD],
        tone,
        top: status === "idle" ? "dots" : "tint",
        left: "hatch",
        // the side carries the status's colour; an idle pad's is shaded, as an idle machine's base is
        right: status === "idle" ? "hatch" : "solid",
        decals: { top: topDecal(ctx.unit) },
      }),
    apart,
  };
  return { body, point };
}

/** The gate's boom, raised: how far it turns from lying across the belt. */
const GATE_OPEN = 80;

/**
 * How far in from the pad's far edge the gate's strip starts, at least: the post stands 0.04 in, and a strip's height
 * (and a little) in front of the post. A shallow gate has a narrow strip rather than a post the strip hides the foot of.
 */
const GATE_BEHIND = 0.04 + 0.22 + STRIP + 0.02;

/**
 * Where the gate's pieces stand, from its far corner: the post behind the strip, the hinge on the post's far-x face
 * (so the raised boom stands behind the lamp, not over it), the boom from the hinge across the strip to the rest in
 * front of it, all about `mid` along x. `width`: the strip's, across the pad's middle.
 */
function gateGeometry([, y, z]: Vec3, [, d, hgt]: Vec3, mid: number, width: number) {
  const POST = 0.22,
    BOOM = 0.2, // the boom's height: room for its fill to read
    THICK = 0.1, // and its thickness along x
    STUB = 0.14; // the counterweight behind the hinge
  const beltY = y + (d - BELT) / 2,
    stripY = y + (d - width) / 2;
  // The post stands far enough behind the strip that the strip, a step up from the pad, hides none of its foot (the
  // strip is narrowed to leave it the room, GATE_BEHIND). The boom lies over the strip and behind the post, so the post
  // must be free of the strip in the order: in front of it, it would close a loop (post before strip, strip before
  // boom, boom before post) that no order draws right.
  const px = mid - POST / 2,
    py = Math.max(y + 0.04, stripY - POST - STRIP - 0.02);
  const postH = hgt * 0.62; // above the pad
  // the boom lies across a crate's middle: a crate on the strip would meet it
  const hinge: Vec3 = [px, py + POST / 2, z + PAD + 0.4];
  const restY = Math.min(y + d - 0.1, beltY + BELT + 0.24);
  const length = restY - hinge[1];
  return { POST, BOOM, THICK, STUB, px, py, postH, hinge, length, restY };
}

/** The box the boom fills, lowered across the strip or raised behind it: from its counterweight to its tip. */
function boomBox(g: ReturnType<typeof gateGeometry>, open: boolean): { at: Vec3; size: Vec3 } {
  const a = ((open ? GATE_OPEN : 0) * Math.PI) / 180;
  const [hx, hy, hz] = g.hinge;
  // its corners in the y–z plane, along it from behind the hinge to the tip and across it either side
  const corners = [-g.STUB, g.length].flatMap((u) =>
    [-g.BOOM / 2, g.BOOM / 2].map((v) => [
      hy + u * Math.cos(a) - v * Math.sin(a),
      hz + u * Math.sin(a) + v * Math.cos(a),
    ]),
  );
  const ys = corners.map((c) => c[0]),
    zs = corners.map((c) => c[1]);
  const lo: Vec3 = [hx - g.THICK, Math.min(...ys), Math.min(...zs)];
  return { at: lo, size: [g.THICK, Math.max(...ys) - lo[1], Math.max(...zs) - lo[2]] };
}

/**
 * The gate's boom: raised while work passes (running) and once it has (done), lowered across the strip otherwise; its
 * face is filled with what holds it (dots while work waits, cross when rejected). It turns in the y–z plane, so it
 * swings in place when the status crosses between open and closed, and nowhere else.
 */
function drawBoom(ctx: IsoCtx, g: ReturnType<typeof gateGeometry>, status: Status, open: boolean): VNode {
  const { unit } = ctx;
  const tone = STATUS_META[status].tone;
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
  // its face in the y–z plane, drawn from the hinge toward +y (the plane's −x), given thickness by copies one pixel
  // apart along x, the near one filled and lit
  const n = Math.max(1, Math.round(g.THICK * unit));
  const box = { x: -len, y: -bh / 2, width: len + stub, height: bh };
  return h(
    "g",
    null,
    Array.from({ length: n + 1 }, (_, i) => {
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
    }),
  );
}
