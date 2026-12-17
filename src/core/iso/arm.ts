/**
 * A robot arm (a SCARA: two links that swing in level planes, and a quill that moves up and down at the tip).
 * A rotation about an upright axis is exact for anything flat in one level plane, so each link is drawn flat in its
 * plane and turned there with CSS, and given thickness by stacking copies a pixel apart. The quill moves straight up
 * and down on screen, which is exactly how height looks.
 */
import { STATUS_META, TONE_VAR, type Status, type Tone } from "../status";
import { h, type VInput, type VNode } from "../vnode";
import { drawBeacon, drawBox } from "./parts";
import { add, planeMatrix, project, type Vec3 } from "./projection";
import type { IsoCtx, IsoPart, IsoPose } from "./scene";
import { shownDuring } from "./route";

const INK = "var(--color-ink)";
const SURFACE = "var(--color-surface)";

export interface IsoArmProps {
  /**
   * Far corner of its base, which is 0.7 × 0.7. The links swing at the top of its pedestal: 0.8 high, or higher where
   * the crate it carries must swing over a belt's crates (1.1 when it picks from a belt 0.4 high). Keep what stands
   * within reach lower than the links (belts, pads and the crates on them are).
   */
  at?: Vec3;
  /**
   * Where it picks work up: the world point the crate rests on (the end of a belt, a pad). Default: to its left. It
   * reaches 1.15 from the middle of its base; a point further away, it stretches toward. Pick from the end of a
   * belt and place on its start: in the middle of a running belt, the belt's own crates would pass through its dip.
   */
  pick?: Vec3;
  /** Where it puts work down. Default: to its right. */
  place?: Vec3;
  /** It swings only while running; otherwise it rests over `pick`. */
  status?: Status;
  /** Tone of the crate it carries across. Omit for an empty gripper. */
  carrying?: Tone;
  /** Seconds for one pick and place, there and back. Default 3.6. */
  period?: number;
  /** Seconds into the cycle to start at, so arms side by side do not move as one. */
  delay?: number;
  depth?: number;
  key?: string;
}

const BASE = 0.7;
const PEDESTAL = 0.8;
/** What the crate it carries clears as it swings: a belt's crates are 0.36 high. */
const CLEAR = 0.4;
const L1 = 0.62,
  L2 = 0.55;
const LINK_W = 0.2,
  LINK_T = 0.12;
const CRATE = 0.3;

/** A CSS cubic-bezier timing function, as a function of progress 0–1 (solved as browsers do: Newton, then halving). */
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const at = (t: number, p1: number, p2: number) =>
    ((1 - 3 * p2 + 3 * p1) * t + (3 * p2 - 6 * p1)) * t * t + 3 * p1 * t;
  const slope = (t: number) => (3 * (1 - 3 * x2 + 3 * x1) * t + 2 * (3 * x2 - 6 * x1)) * t + 3 * x1;
  return (x: number) => {
    if (x <= 0 || x >= 1) return x <= 0 ? 0 : 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const err = at(t, x1, x2) - x;
      if (Math.abs(err) < 1e-7) return at(t, y1, y2);
      const d = slope(t);
      if (Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (at(mid, x1, x2) < x) lo = mid;
      else hi = mid;
    }
    return at((lo + hi) / 2, y1, y2);
  };
}
const swing = bezier(0.6, 0, 0.35, 1),
  easeIn = bezier(0.42, 0, 1, 1),
  easeOut = bezier(0, 0, 0.58, 1);

/** The joint angles (degrees, from +x towards +y) that put the tip over a point `d` away at bearing `phi`. */
function reach(dx: number, dy: number, elbow: 1 | -1): [number, number] {
  const d = Math.min(L1 + L2 - 0.02, Math.max(Math.abs(L1 - L2) + 0.02, Math.hypot(dx, dy)));
  const phi = Math.atan2(dy, dx);
  const c2 = (d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2);
  const t2 = elbow * Math.acos(Math.min(1, Math.max(-1, c2)));
  const t1 = phi - Math.atan2(L2 * Math.sin(t2), L1 + L2 * Math.cos(t2));
  const deg = (r: number) => (r * 180) / Math.PI;
  return [deg(t1), deg(t2)];
}

/**
 * A pick-and-place arm: work being handled by an agent. While running it swings from `pick` to `place`, lowers its
 * quill at each end and carries a crate across; blocked, failed or idle, it rests over `pick`. Place it between two
 * belts, or between a pad and a belt (a staging area, a bin): its links swing over what stands in reach, so keep
 * taller things (a rack, a machine) out of it.
 */
export function isoArm(props: IsoArmProps = {}): IsoPart[] {
  const arm = armDrawing(props);
  const { depth, key } = props;
  return [
    { ...arm.pedestal, layer: 0, depth, key: key && `${key}-base`, render: arm.drawPedestal },
    { ...arm.swing, layer: 0, depth, key, loose: true, render: arm.drawSwing },
    arm.load(depth, key && `${key}-load`),
  ].filter((p): p is IsoPart => !!p);
}

/**
 * The arm's two pieces as boxes (for sorting) and as drawings: the pedestal, and everything that turns above it.
 * `isoArm` makes them two parts; `isoStation({ variant: "arm" })` draws both on its pad.
 */
export function armDrawing({
  at = [0, 0, 0],
  pick,
  place,
  status = "running",
  carrying,
  period = 3.6,
  delay = 0,
}: IsoArmProps) {
  if (!(period > 0 && Number.isFinite(period)))
    throw new Error("isoArm: `period` must be a finite number of seconds, more than 0");
  for (const [name, p] of [
    ["at", at],
    ["pick", pick],
    ["place", place],
  ] as const)
    if (p && !(p.length === 3 && p.every(Number.isFinite)))
      throw new Error(`isoArm: \`${name}\` must be three finite numbers [x, y, z]`);
  const [x, y, z] = at;
  const centre: Vec3 = [x + BASE / 2, y + BASE / 2, z];
  const from = pick ?? [centre[0] - 0.95, centre[1], z + 0.4];
  const to = place ?? [centre[0] + 0.95, centre[1], z + 0.4];
  // the quill's tip hangs above whichever surface is higher, so the crate it carries swings clear of a belt's
  // crates (0.36) riding under it; the pedestal is tall enough to keep the links above that
  const rest = Math.max(from[2], to[2]) + CLEAR + CRATE + 0.02;
  const ped = Math.max(PEDESTAL, rest - z - 0.02);
  const z1 = z + ped + 0.06 + LINK_T; // top of link 1, on the turret
  const z2 = z1 + LINK_T; // top of link 2
  const drops = [from[2], to[2]].map((s) => rest - (s + CRATE) - 0.02);
  // keep the elbow on the far side, where it hides nothing
  const pose = (p: Vec3, elbow: 1 | -1) => reach(p[0] - centre[0], p[1] - centre[1], elbow);
  const elbowDepth = (e: 1 | -1) =>
    [from, to].reduce((sum, p) => {
      const [t1] = pose(p, e);
      return sum + Math.cos((t1 * Math.PI) / 180) + Math.sin((t1 * Math.PI) / 180);
    }, 0);
  const elbow: 1 | -1 = elbowDepth(1) <= elbowDepth(-1) ? 1 : -1;
  const [a1, a2] = pose(from, elbow);
  let [b1, b2] = pose(to, elbow);
  // swing the long way round the back (towards −x −y), never across the front of the reader
  const back = 225;
  const mid = (u: number, v: number) => ((((u + v) / 2) % 360) + 360) % 360;
  const off = (m: number) => Math.min(Math.abs(m - back), 360 - Math.abs(m - back));
  b1 = [b1 - 360, b1, b1 + 360]
    .filter((c) => Math.abs(c - a1) < 360)
    .reduce((best, c) => (off(mid(a1, c)) < off(mid(a1, best)) ? c : best));
  if (Math.abs(b2 - a2) > 180) b2 += b2 < a2 ? 360 : -360;
  const meta = STATUS_META[status];
  const active = meta.active;
  // The space the links sweep between pick and place (both joints turn together, from a to b and back), not the
  // whole circle they could reach: a part that stands beside the arm but outside its swing is not behind it.
  const swept = Array.from({ length: 65 }, (_, k) => k / 64).flatMap((t) => {
    const t1 = ((a1 + (b1 - a1) * t) * Math.PI) / 180,
      t2 = t1 + ((a2 + (b2 - a2) * t) * Math.PI) / 180;
    const elbowAt = [centre[0] + L1 * Math.cos(t1), centre[1] + L1 * Math.sin(t1)];
    return [[centre[0], centre[1]], elbowAt, [elbowAt[0] + L2 * Math.cos(t2), elbowAt[1] + L2 * Math.sin(t2)]];
  });
  // round each joint and the gripper at the tip: half a link's width and its end cap
  const SWEPT_PAD = LINK_W + 0.05;
  const lo = [0, 1].map((k) => Math.min(...swept.map((p) => p[k])) - SWEPT_PAD),
    hi = [0, 1].map((k) => Math.max(...swept.map((p) => p[k])) + SWEPT_PAD);
  const swingFrom = z + ped + 0.06;

  // the delay goes in the shorthand: a renderer that updates the shorthand alone would reset a longhand
  const lag = `${(-(Number.isFinite(delay) ? delay : 0)).toFixed(3)}s`;
  /** The quill and what it holds move straight down and up together. */
  const dropStyle = (unit: number) => ({
    "--iso-drop-a": `${(drops[0] * unit).toFixed(1)}px`,
    "--iso-drop-b": `${(drops[1] * unit).toFixed(1)}px`,
    ...(active && { animation: `iso-quill ${period}s ${lag} infinite` }),
  });
  /** Drawing helpers for everything that turns, at one scale. */
  const tools = (ctx: IsoCtx) => {
    const { unit } = ctx;
    const turn1 = {
      "--iso-a": `${a1.toFixed(2)}deg`,
      "--iso-b": `${b1.toFixed(2)}deg`,
      transform: `rotate(${a1.toFixed(2)}deg)`,
      ...(active && { animation: `iso-arm ${period}s ${lag} infinite` }),
    };
    const turn2 = {
      "--iso-a": `${a2.toFixed(2)}deg`,
      "--iso-b": `${b2.toFixed(2)}deg`,
      transform: `rotate(${a2.toFixed(2)}deg)`,
      ...(active && { animation: `iso-arm ${period}s ${lag} infinite` }),
    };
    /** Something drawn in the level plane at height `hz`, turned with link 1 (and link 2 if `outer`). */
    const level = (hz: number, outer: boolean, content: VInput, k: string) =>
      h(
        "g",
        { key: k, transform: planeMatrix("top", project(add(ctx.offset, [centre[0], centre[1], hz]), unit)) },
        h(
          "g",
          { style: turn1 },
          outer
            ? h("g", { transform: `translate(${(L1 * unit).toFixed(2)} 0)` }, h("g", { style: turn2 }, content))
            : content,
        ),
      );
    /** A flat shape given thickness: copies from `bottom` up to `top`, one per pixel, the top one lit. */
    const slab = (
      bottom: number,
      top: number,
      outer: boolean,
      shape: (fill: string, line: boolean) => VInput,
      k: string,
    ) => {
      const n = Math.max(1, Math.round((top - bottom) * unit));
      const out: VNode[] = [];
      for (let i = 0; i <= n; i++) {
        const last = i === n;
        out.push(
          level(
            bottom + ((top - bottom) * i) / n,
            outer,
            shape(last ? "top" : i === 0 ? "base" : "side", last || i === 0),
            `${k}${i}`,
          ),
        );
      }
      return out;
    };
    const tone = TONE_VAR[meta.tone];
    const link = (len: number) => (fill: string, line: boolean) => {
      const w = LINK_W * unit;
      const box = { x: -w / 2, y: -w / 2, width: len * unit + w, height: w };
      return [
        h("rect", { ...box, fill: SURFACE, stroke: line ? INK : undefined, "stroke-width": line ? 1.25 : undefined }),
        fill === "top" && status !== "idle" && h("rect", { ...box, fill: tone, opacity: 0.18 }),
        fill === "top" && h("rect", { ...box, fill: "none", stroke: INK, "stroke-width": 1.25 }),
        fill === "top" &&
          h("circle", { cx: len * unit, cy: 0, r: w * 0.22, fill: SURFACE, stroke: INK, "stroke-width": 1 }),
        fill === "top" && h("circle", { cx: 0, cy: 0, r: w * 0.3, fill: INK }),
      ];
    };
    /** A square centred on the tip of link 2. */
    const tip =
      (s: number, fill: (f: string) => string, line = true) =>
      (f: string, edge: boolean) =>
        h("rect", {
          x: L2 * unit - (s * unit) / 2,
          y: -(s * unit) / 2,
          width: s * unit,
          height: s * unit,
          fill: fill(f),
          stroke: line && edge ? INK : undefined,
          "stroke-width": line && edge ? 1 : undefined,
        });
    return { unit, level, slab, tip, link, tone };
  };

  /**
   * Where the crate it carries is at fraction `f` of the cycle, following the keyframes (iso-arm, iso-quill,
   * iso-grip in kitbash.css): the box it fills, so the scene can place it among the parts around it at each moment.
   */
  const loadPose = (f: number): IsoPose => {
    const turn = (u: number, v: number) =>
      f < 0.12
        ? u
        : f < 0.42
          ? u + (v - u) * swing((f - 0.12) / 0.3)
          : f < 0.62
            ? v
            : f < 0.92
              ? v + (u - v) * swing((f - 0.62) / 0.3)
              : u;
    const t1 = (turn(a1, b1) * Math.PI) / 180,
      t12 = t1 + (turn(a2, b2) * Math.PI) / 180;
    const tx = centre[0] + L1 * Math.cos(t1) + L2 * Math.cos(t12),
      ty = centre[1] + L1 * Math.sin(t1) + L2 * Math.sin(t12);
    const dip = (from: number, d: number) =>
      f < from || f >= from + 0.12
        ? 0
        : f < from + 0.06
          ? d * easeIn((f - from) / 0.06)
          : d * (1 - easeOut((f - from - 0.06) / 0.06));
    const bottom = rest - CRATE - 0.02 - dip(0, drops[0]) - dip(0.42, drops[1]);
    // its top is kept under the links, which hang just over it: the links are always drawn after it
    const top = Math.max(bottom + 0.01, Math.min(bottom + CRATE, swingFrom));
    // a dip is a look of its own, so the swing between is ordered on its own: high over a belt's crates, it is
    // always drawn after them, while in a dip it meets them where it picks and places
    const look = (f >= 0 && f < 0.12) || (f >= 0.42 && f < 0.54) ? "dip" : "swing";
    // it holds the crate from the bottom of the first dip to the bottom of the second (iso-grip): not there otherwise
    const hidden = f < 0.06 || f >= 0.48;
    return { at: [tx - CRATE / 2, ty - CRATE / 2, bottom], size: [CRATE, CRATE, top - bottom], look, hidden };
  };
  /** The crate it carries: shown from the bottom of the first dip to the bottom of the second. */
  const drawLoad = (ctx: IsoCtx) => {
    if (!carrying) return h("g", null);
    const { unit, level, slab, tip } = tools(ctx);
    const crateTone = TONE_VAR[carrying];
    return h(
      "g",
      { key: "load", style: dropStyle(unit) },
      h(
        "g",
        { style: { opacity: 0, ...(active && { animation: `iso-grip ${period}s step-end ${lag} infinite` }) } },
        slab(
          rest - CRATE - 0.02,
          rest - 0.02,
          true,
          tip(CRATE, (f) => (f === "side" ? crateTone : SURFACE)),
          "c",
        ),
        level(
          rest - 0.02,
          true,
          h("rect", {
            x: L2 * unit - (CRATE * unit) / 2,
            y: -(CRATE * unit) / 2,
            width: CRATE * unit,
            height: CRATE * unit,
            fill: crateTone,
            "fill-opacity": 0.3,
            stroke: INK,
            "stroke-width": 1,
          }),
          "ct",
        ),
      ),
    );
  };
  /**
   * The crate as a part of its own that travels: the scene follows it round the cycle and draws it in its place
   * among the parts around it, behind a bin it passes behind, in front of one it passes in front of.
   */
  const load = (depth: number | undefined, key: string | undefined): IsoPart | null =>
    carrying && active
      ? {
          at: loadPose(0).at,
          footprint: [CRATE, CRATE],
          height: CRATE,
          layer: 0,
          depth,
          key,
          render: drawLoad,
          travel: {
            pose: loadPose,
            copy: (show, _look, k, laps = 1) => ({
              at: loadPose(0).at,
              footprint: [CRATE, CRATE],
              height: CRATE,
              layer: 0,
              key: k,
              render: (ctx) => {
                const vis = shownDuring(show, 0, true, period * laps, lag);
                return h(
                  "g",
                  { key: k, style: { visibility: vis.visibility, ...(vis.animation && { animation: vis.animation }) } },
                  vis.rule,
                  drawLoad(ctx),
                );
              },
            }),
            clock: { seconds: period, delay: Number.isFinite(delay) ? delay : 0 },
            lapped: true,
          },
        }
      : null;

  return {
    load,
    drawLoad,
    pedestal: {
      at: [x + 0.12, y + 0.12, z] as Vec3,
      footprint: [BASE - 0.24, BASE - 0.24] as [number, number],
      height: ped + 0.06,
    },
    swing: {
      at: [lo[0], lo[1], swingFrom] as Vec3,
      footprint: [hi[0] - lo[0], hi[1] - lo[1]] as [number, number],
      height: z2 + 0.35 - swingFrom,
    },
    drawPedestal: (ctx: IsoCtx) => {
      const { unit } = ctx;
      const [cx, cy] = project(add(ctx.offset, centre), unit);
      return h(
        "g",
        null,
        h("ellipse", {
          key: "floor",
          cx,
          cy,
          rx: BASE * 0.95 * unit,
          ry: BASE * 0.48 * unit,
          fill: "none",
          stroke: "var(--color-ink-3)",
          "stroke-width": 1,
          "stroke-dasharray": "3 3",
        }),
        drawBox(ctx, {
          at: [x + 0.12, y + 0.12, z],
          size: [BASE - 0.24, BASE - 0.24, ped],
          tone: meta.tone,
          left: status === "idle" ? "paper" : "tint",
          right: "hatch",
          decals: {
            left: h(
              "g",
              { stroke: INK, "stroke-width": 1.25 },
              [0, 1, 2].map((i) => h("line", { x1: 6, x2: 14, y1: 10 + i * 4, y2: 10 + i * 4 })),
            ),
          },
        }),
        drawBox(ctx, {
          at: [centre[0] - 0.17, centre[1] - 0.17, z + ped],
          size: [0.34, 0.34, 0.06],
          right: "solid",
        }),
        drawBeacon(ctx, { at: [x + 0.2, y + 0.2, z + ped], status, height: 0.32 }),
      );
    },
    // everything that turns, above the pedestal: sorted as one box over all it reaches across
    drawSwing: (ctx: IsoCtx) => {
      const { unit, level, slab, tip, link } = tools(ctx);
      // the quill and what it holds move straight down and up together
      const quill = h(
        "g",
        { key: "quill", style: dropStyle(unit) },
        slab(
          rest,
          z2 + 0.32,
          true,
          tip(0.07, (f) => (f === "side" ? INK : SURFACE), false),
          "q",
        ),
        level(
          rest,
          true,
          h("rect", {
            x: L2 * unit - 0.09 * unit,
            y: -0.09 * unit,
            width: 0.18 * unit,
            height: 0.18 * unit,
            fill: INK,
          }),
          "jaw",
        ),
      );
      return h(
        "g",
        null,
        slab(z1 - LINK_T, z1, false, link(L1), "l1"),
        quill,
        slab(z2 - LINK_T + 0.01, z2, true, link(L2), "l2"),
      );
    },
  };
}
