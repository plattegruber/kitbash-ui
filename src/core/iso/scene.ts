import { TONE_VAR, type Tone } from "../status";
import { h, type VNode } from "../vnode";
import {
  checkName,
  checkNumber,
  checkNumbers,
  checkPoint,
  depthUnder,
  groundAreas,
  lapStill,
  sortsAs,
} from "./iso-internal";
import { ISO_COS, ISO_SIN, add } from "./iso-math";
import { type Vec3 } from "./projection";

/** What a part needs in order to draw itself. */
export interface IsoCtx {
  /** Pixels per world unit. */
  unit: number;
  /** Prefix of the scene's texture pattern ids: `url(#${pid}-hatch-signal)`. */
  pid: string;
  /**
   * World offset contributed by enclosing groups. `drawBox`, `drawPlane`, `drawPolygon` and `drawBeacon` add it for
   * you; add it yourself only to a point you pass to `project`.
   */
  offset: Vec3;
}

/**
 * Anything that can be placed in a scene. The built-in parts (`isoBox`, `isoStation` …) return these;
 * to make your own, return one from a function, usually by combining built-in parts with `isoGroup`.
 */
export interface IsoPart {
  /** World position, used with `footprint` and `height` for depth sorting. */
  at: Vec3;
  /** Ground footprint [w, d] in world units. */
  footprint: [number, number];
  /**
   * How far the part reaches up from `at`, in world units, including anything on top (a beacon, a chimney). With it
   * the scene can also sort things above and below each other: a cart under a crane beam, a drone over a roof.
   * Leave it out and the part is treated as reaching all the way up.
   */
  height?: number;
  /**
   * -2 = floor, -1.5 = painted areas, -1 = ground markings, 0 = objects, 0.5 = marks over the objects and the labels'
   * poles (a pile's count), 1 = overlay (labels).
   */
  layer: number;
  /** Explicit sort key; overrides the one derived from `at` and `footprint`. */
  depth?: number;
  /** Stable identity, so a part keeps its DOM (and running animations) when the list changes. */
  key?: string;
  render: (ctx: IsoCtx) => VNode;
  /**
   * For parts that move. The scene follows the part around its cycle, finds the stretches during which it stands
   * in a different place among the other objects, and draws one copy for each stretch, shown only then. A part
   * that travels this way is never drawn over something it has gone behind. See `isoRover`.
   */
  travel?: IsoTravel;
  /**
   * The box this part draws on screen, `[minX, minY, maxX, maxY]` in pixels, when its box in the world does not say:
   * something drawn at a fixed size whatever the `unit`, such as a label, or a line through points its box leaves out,
   * such as a pipe on the floor. The scene frames this instead of that box. Parts drawn in world units leave this out.
   */
  screen?: (ctx: IsoCtx) => ScreenBox;
  /**
   * Parts that come with this one but are sorted on their own: a dock's lamp, a hall's chimney, the labels and
   * painted areas in a group (which then draw in their own layers). The scene adds them to the parts it sorts.
   */
  apart?: IsoPart[];
  /**
   * Its box is the space it moves through rather than where it stands (an arm's links, swinging): along x and y the
   * scene reads its order from that box only as far as it can. Where the order closes a loop, those give way first.
   * Along z the box is exact, and holds.
   */
  loose?: boolean;
}

/** Where a travelling part is at one moment: the box it fills, and how it looks (a cart faces the way it drives). */
export interface IsoPose {
  /** Far-bottom corner of the box, in the same space as the part's `at`. */
  at: Vec3;
  /** [w, d, h] of the box. */
  size: Vec3;
  /** Copies are drawn per look as well as per place in the order: a cart driving along x, or along y. */
  look?: string;
  /** Not there at this moment (a crate an arm has not picked up yet): nothing is drawn for it, and nothing ordered. */
  hidden?: boolean;
}

/** A stretch of a cycle, as fractions 0–1. */
export type IsoSpan = [from: number, to: number];

export interface IsoTravel {
  /** Where the part is at fraction `f` (0–1) of its cycle. */
  pose: (f: number) => IsoPose;
  /**
   * The copy to draw for one stretch: visible only during `show` (null: always, the one copy), looking like `look`.
   * `key` is the copy's key when the part has one; the scene names unkeyed copies itself. `laps` (only for a travel
   * that is `lapped`; default 1): `show` spans that many of its cycles, so a copy can be shown in one lap and not the
   * next. Standing still, a copy stands at its `still` in the lap its clock is in at the page's time 0.
   */
  copy: (show: IsoSpan[] | null, look: string | undefined, key: string | undefined, laps?: number) => IsoPart;
  /**
   * `copy` takes `laps`. A lapped mover that meets one on a cycle of another length is then followed over a longer
   * cycle both keep (a cart on 4 s and a drone on 6 s: every 12 s) and ordered against it at every moment, as movers
   * on one clock are. Without it, the two are ordered only where one stays wholly behind or over the other.
   */
  lapped?: boolean;
  /**
   * The clock it moves by, while it moves: `seconds` for one cycle, and `delay`, how far into the cycle it is at the
   * page's time 0 (so at time t it is at fraction (t + delay) / seconds of it). Movers whose cycles are equally long
   * are ordered against each other at every moment (two carts on one circuit, a belt's crates), and so are lapped
   * movers whose cycles fit a common one. `held`: it stands
   * paused somewhere in its cycle (a stopped belt's crates), where is not known; it keeps time with the held movers
   * that give the same object, which paused with it, and with held movers that give another, as if they paused at the
   * same moment, but against those only where neither stays wholly on one side of the space the other's route takes up.
   * Before it has run it stands at `delay`; `ran` (for a held mover, when it differs) is the delay it runs by, so once it
   * has run and stopped it stands where that clock had it. Held movers whose `ran` and `delay` put them apart
   * differently are ordered both ways.
   */
  clock?: { seconds: number; delay: number; held?: object; ran?: number };
  /**
   * Where it stands while it runs with motion reduced (every animation ends at once): a fraction 0–1 of its cycle, the
   * one its copies' still styles put it at (a rover's `progress`). Leave it out where that is where its clock has it at
   * the page's time 0 (`delay` ÷ `seconds`). Movers on one clock that stand apart otherwise than their clocks put them
   * are ordered against each other there too.
   */
  still?: number;
}

/** A box on screen in pixels: `[minX, minY, maxX, maxY]`. */
export type ScreenBox = [number, number, number, number];

/**
 * The union of what these parts draw on screen, and the parts in their groups: each one's `screen` box, or else its box
 * in the world, or for a part that travels the space it passes through (a part without a height counts as flat). Null
 * when there are none.
 */
function screenOf(parts: IsoChild[], ctx: IsoCtx): ScreenBox | null {
  let box: ScreenBox | null = null;
  for (const p of flatten(parts)) {
    if (!p) continue;
    const world = p.screen ? null : p.travel ? travelBox(p.travel) : boxOf(p.at, p.footprint, p.height ?? 0);
    const b = p.screen ? p.screen(ctx) : world && boxOnScreen(world, ctx);
    if (!b || !b.every(Number.isFinite)) continue;
    box = box ? [Math.min(box[0], b[0]), Math.min(box[1], b[1]), Math.max(box[2], b[2]), Math.max(box[3], b[3])] : b;
  }
  return box;
}

/** What a parts list accepts: a part, a list of parts (flattened), or a falsy value (skipped). */
export type IsoChild = IsoPart | null | undefined | false | IsoChild[];

const flatten = (parts: IsoChild[]): (IsoPart | null | undefined | false)[] =>
  parts.flatMap((p) => (Array.isArray(p) ? flatten(p) : p && p.apart ? [p, ...flatten(p.apart)] : [p]));

/**
 * The parts with the place each was given in the list: its slot, counting the falsy ones (`cond && part` keeps its
 * slot when it is off), then its place in a nested list or among a part's `apart`. Unkeyed parts are named by it, so
 * one entry turning on or off renames nothing else.
 */
const slotted = (parts: IsoChild[], prefix = ""): { p: IsoPart; slot: string }[] =>
  parts.flatMap((p, k) => {
    const slot = `${prefix}${k}`;
    if (Array.isArray(p)) return slotted(p, `${slot}.`);
    if (!p) return [];
    return [{ p, slot }, ...(p.apart ? slotted(p.apart, `${slot}+`) : [])];
  });

/** A box in the world, for sorting: its min and max corners. A part without a height reaches to +∞. */
export interface IsoBox {
  min: Vec3;
  max: Vec3;
}

const boxOf = (at: Vec3, footprint: [number, number], height: number | undefined): IsoBox => ({
  min: at,
  max: [at[0] + footprint[0], at[1] + footprint[1], height === undefined ? Infinity : at[2] + height],
});

/** Where a box in the world (moved by the groups round it) falls on screen. Null when it reaches up without end. */
function boxOnScreen({ min, max }: IsoBox, { unit, offset: o }: IsoCtx): ScreenBox | null {
  if (!Number.isFinite(max[2])) return null;
  const [x0, y0, z0] = add(min, o),
    [x1, y1, z1] = add(max, o);
  return [
    (x0 - y1) * ISO_COS * unit,
    (x0 + y0) * ISO_SIN * unit - z1 * unit,
    (x1 - y0) * ISO_COS * unit,
    (x1 + y1) * ISO_SIN * unit - z0 * unit,
  ];
}

/** Centre of a box along the line of sight, for the cases geometry cannot settle. */
const centreDepth = (b: IsoBox) =>
  (b.min[0] + b.max[0]) / 2 +
  (b.min[1] + b.max[1]) / 2 +
  (Number.isFinite(b.max[2]) ? (b.min[2] + b.max[2]) / 2 : b.min[2] * 0.01);

const EPS = 1e-6;

const apart = (lo1: number, hi1: number, lo2: number, hi2: number) => hi1 <= lo2 + EPS || hi2 <= lo1 + EPS;

/**
 * Whether two boxes can cover each other on screen. A box projects to a hexagon whose edges run along the three
 * axes, so two of them are apart exactly when they are apart along x − y, z − y or z − x.
 */
function overlapOnScreen(a: IsoBox, b: IsoBox): boolean {
  if (apart(a.min[0] - a.max[1], a.max[0] - a.min[1], b.min[0] - b.max[1], b.max[0] - b.min[1])) return false;
  if (apart(a.min[2] - a.max[1], a.max[2] - a.min[1], b.min[2] - b.max[1], b.max[2] - b.min[1])) return false;
  if (apart(a.min[2] - a.max[0], a.max[2] - a.min[0], b.min[2] - b.max[0], b.max[2] - b.min[0])) return false;
  return true;
}

/**
 * How much of the screen two boxes cover both, in units of the plane they project onto (0 when they cannot overlap).
 * A box covers the screen where z − y, z − x and x − y each lie between its own bounds: the two cover both where the
 * first two lie in both pairs of bounds (a rectangle) and the third does too (a strip across it).
 */
function overlapArea(a: IsoBox, b: IsoBox): number {
  const lo1 = Math.max(a.min[2] - a.max[1], b.min[2] - b.max[1]),
    hi1 = Math.min(a.max[2] - a.min[1], b.max[2] - b.min[1]);
  const lo2 = Math.max(a.min[2] - a.max[0], b.min[2] - b.max[0]),
    hi2 = Math.min(a.max[2] - a.min[0], b.max[2] - b.min[0]);
  const c = Math.max(a.min[0] - a.max[1], b.min[0] - b.max[1]),
    d = Math.min(a.max[0] - a.min[1], b.max[0] - b.min[1]);
  if (hi1 <= lo1 || hi2 <= lo2 || d <= c) return 0;
  // along the rectangle's first side, the length of the second inside the strip is clamp(v - c) − clamp(v - d), with
  // the clamp to the second side's bounds: H is that clamp's integral
  const H = (w: number) =>
    w <= lo2 ? lo2 * w : w <= hi2 ? (lo2 * lo2 + w * w) / 2 : (lo2 * lo2 + hi2 * hi2) / 2 + hi2 * (w - hi2);
  return Math.max(0, H(hi1 - c) - H(lo1 - c) - (H(hi1 - d) - H(lo1 - d)));
}

/**
 * Which of two boxes is drawn first: -1 = a, 1 = b, 0 = either (they cannot overlap on screen), null = they
 * share space, so geometry cannot say. One box is behind another when it lies wholly beyond the other's far side
 * along x, along y, or below it along z: the eye looks along −x, −y and −z at once.
 */
export function relate(a: IsoBox, b: IsoBox): -1 | 0 | 1 | null {
  if (!overlapOnScreen(a, b)) return 0;
  const aFirst = a.max[0] <= b.min[0] + EPS || a.max[1] <= b.min[1] + EPS || a.max[2] <= b.min[2] + EPS;
  const bFirst = b.max[0] <= a.min[0] + EPS || b.max[1] <= a.min[1] + EPS || b.max[2] <= a.min[2] + EPS;
  if (aFirst === bFirst) return aFirst ? 0 : null;
  return aFirst ? -1 : 1;
}

interface Node {
  /** The part to draw. */
  p: IsoPart;
  /** Position in the flattened input, for stable ties. */
  i: number;
  depth: number;
  /** Explicit depth: compared by number with everything. */
  fixed: boolean;
  box: IsoBox;
  /** For a group: the boxes of what it draws (see `groupBoxes`). */
  inner?: Inner[];
  /** For a chosen part's outline (`sortsAs`): its body's box, which it is placed after once the rest is sorted. */
  shared?: IsoBox;
  /** Identity for an unkeyed part: its slot in the list, and for a copy of a travelling part, which copy. */
  name: string;
  /** For a copy: the objects (by node index) it must be drawn after, and before. */
  after?: number[];
  before?: number[];
  /** For a copy: which part it is a copy of, and the space it sweeps through while it is shown. */
  mover?: number;
  swept?: IsoBox;
  /** For a copy: when it is shown, in its part's cycle (null: always). */
  show?: IsoSpan[] | null;
  /**
   * For a copy: its order against each partner of its part, by the partner's index in `flat` (-1, 0 or 1), and
   * `STRANGER` for a part that is not a partner.
   */
  beside?: Int8Array;
  /**
   * For a copy: the moments of its part's cycle it overlapped each partner it met on screen (see `followTravel`'s
   * `met`), by the partner's place in `place` (a partner's index in `flat` to its place, the same for all its copies).
   */
  met?: IsoSpan[][];
  place?: Map<number, number>;
  /** For a copy: the objects it is drawn before by its own moments, before those of other movers' copies are added. */
  own?: number[];
  /** For a copy joined from several places in its walk: which (see `followTravel`); and which walk made it (`WALKS`). */
  joined?: number;
  walk?: number;
  /** For a copy of a held mover: it is the one for where the mover stands before it has run (see `followTravel`'s `pin`). */
  fresh?: boolean;
}

/** In a copy's `beside`: not a partner of its part. */
const STRANGER = 2;

/**
 * A member of a group that travels, for ordering a mover that is not one of its parts: its travel (in its group's
 * space), moved by `shift` into the scene's, and the space it passes through there.
 */
interface InnerMover {
  travel: IsoTravel;
  shift: Vec3;
  sweep: IsoBox;
}
type Inner = IsoBox | InnerMover;
const isMover = (b: Inner): b is InnerMover => "travel" in b;

/**
 * What a group draws, on the part `isoGroup` returns: the box of each of its parts and each of its movers, in the
 * scene. A mover that is not one of its parts, in the box the group is sorted by, is ordered by these rather than by
 * the group's centre. Kept on the part under a symbol, so a copy of it (`{ ...group, render }`, which makes a machine
 * you built selectable) still carries them.
 */
const GROUP_BOXES = Symbol("isoGroup boxes");
type Boxed = { [GROUP_BOXES]?: Inner[] };
const groupBoxes = {
  get: (p: IsoPart): Inner[] | undefined => (p as Boxed)[GROUP_BOXES],
  set: (p: IsoPart, inner: Inner[]) => void ((p as Boxed)[GROUP_BOXES] = inner),
};

/** A part without what it draws apart, still known by what it draws if it is a group. */
function bare(p: IsoPart): IsoPart {
  return p.apart ? { ...p, apart: undefined } : p;
}

const byDepth = (a: Node, b: Node) => a.depth - b.depth || a.i - b.i;

/** -1 = a first, 1 = b first, 0 = no constraint, for two fixed objects. */
function pairOrder(a: Node, b: Node): -1 | 0 | 1 {
  if (a.fixed || b.fixed) return byDepth(a, b) <= 0 ? -1 : 1;
  const r = relate(a.box, b.box);
  if (r !== null) return r;
  return byDepth(a, b) <= 0 ? -1 : 1;
}

/**
 * Another travelling part on a cycle as long as this one's, `shift` of a cycle ahead of it. `jumps`: it ends its cycle
 * somewhere else than it starts (a cart on a one-way route, back to the start), so the order along a line of movers
 * that meet one another turns over there.
 */
interface Partner {
  travel: IsoTravel;
  shift: number;
  jumps: boolean;
  /** How many of its own cycles it runs in the cycle both are followed over: it jumps back once per lap. */
  laps?: number;
  /** The space it sweeps over its cycle, when known: wherever this part cannot overlap it, the two are free. */
  sweep?: IsoBox | null;
  /** The space it passes through in each stretch of its cycle, as `chunksOf` gives it, when known. */
  chunks?: (IsoBox | null)[];
}

/** How many samples of a cycle to take when following a travelling part; boundaries are then found by bisection. */
const SAMPLES = 360;
/**
 * How far either side of its pin a held mover's copy for where it stands before it has run reaches, as a fraction of
 * the cycle: a few times the precision a cut is written to, so the moment it stands at is inside.
 */
const PIN = 5e-5;
/** How close to the moment it changes, as a fraction of the cycle, a stretch is cut: a cut is written to 1e-5. */
const CUT = 2e-7;
/** The most laps of its own a mover is followed over to keep time with one on another clock, and the most in all. */
const MAX_LAPS = 8;
const LAP_BUDGET = 24;
/**
 * The ways a group of partners is walked, in turn, until their copies keep one order: cut at their lines' leaders'
 * jumps or at every member's (`all`), running on through moments they do not meet or cut at every change of order
 * against one another (`exact`). See `copiesOf`.
 */
const WALKS = [
  { exact: false, all: false },
  { exact: true, all: false },
  { exact: false, all: true },
  { exact: true, all: true },
];
/** The most clocks among movers that meet that the scene tries to fit into one cycle (the busiest). */
const MAX_CLOCKS = 8;

/** A travel followed over `k` of its cycles, as one cycle `k` times as long. */
function lapsOf(t: IsoTravel, k: number): IsoTravel {
  const inner = (f: number) => {
    if (f >= 1) return 1;
    const x = f * k,
      n = Math.round(x);
    // a lap's end is the next lap's start
    return Math.abs(x - n) < 1e-9 ? 0 : x - Math.floor(x);
  };
  return {
    ...t,
    pose: (f) => t.pose(inner(f)),
    copy: (show, look, key) => t.copy(show, look, key, k),
    clock: { ...t.clock!, seconds: t.clock!.seconds * k },
    // standing still, it is in the lap its clock is in at the page's time 0 (as its copies' still styles say)
    ...(t.still !== undefined && { still: lapStill(t.still, t.clock!.delay, t.clock!.seconds, k) }),
  };
}
/** The moments whose poses are kept: every sample, and every sweep sample. */
const GRID = SAMPLES * 2;
/** How many samples of a cycle a stretch of `chunksOf` spans. */
const CHUNK = 8;

/**
 * The space a travelling part passes through in each stretch of `CHUNK` samples of its cycle (`samples` in all), widened
 * by `step`, the furthest it moves between two samples, so that it holds every moment between them too; null where it
 * is not there at any sample. Where a stretch cannot overlap something on screen, no moment of it can.
 */
function chunksOf(travel: IsoTravel, samples: number, step: number): (IsoBox | null)[] {
  const out: (IsoBox | null)[] = [];
  for (let c = 0; c < samples / CHUNK; c++) {
    let box: IsoBox | null = null;
    for (let n = c * CHUNK; n <= (c + 1) * CHUNK; n++) {
      const pose = travel.pose(n / samples);
      if (pose.hidden) continue;
      if (!box) box = poseInto(pose, scratch());
      else
        for (let k = 0; k < 3; k++) {
          box.min[k] = Math.min(box.min[k], pose.at[k]);
          box.max[k] = Math.max(box.max[k], pose.at[k] + pose.size[k]);
        }
    }
    out.push(box && widen(box, step));
  }
  return out;
}

/**
 * Whether a box can overlap on screen where a travelling part is between fractions `from` and `to` of its cycle (taken
 * round the cycle), by the space it passes through in each stretch (`chunksOf`). A stretch in which it is not there at
 * any sample counts as reaching everything: it may be there between two.
 */
function reachesIn(space: IsoBox, chunks: (IsoBox | null)[], from: number, to: number): boolean {
  const n = chunks.length;
  const first = Math.floor(from * n),
    last = Math.floor(to * n);
  for (let i = first; i <= Math.min(last, first + n - 1); i++) {
    const box = chunks[((i % n) + n) % n];
    if (!box || overlapOnScreen(space, box)) return true;
  }
  return false;
}

const union = (a: IsoBox, b: IsoBox): IsoBox => ({
  min: [Math.min(a.min[0], b.min[0]), Math.min(a.min[1], b.min[1]), Math.min(a.min[2], b.min[2])],
  max: [Math.max(a.max[0], b.max[0]), Math.max(a.max[1], b.max[1]), Math.max(a.max[2], b.max[2])],
});

const poseBox = (travel: IsoTravel, f: number): IsoBox => {
  const pose = travel.pose(Math.min(1, Math.max(0, f)));
  return boxOf(pose.at, [pose.size[0], pose.size[1]], pose.size[2]);
};
const poseDepth = (travel: IsoTravel, f: number) => centreDepth(poseBox(travel, f));
/** The box a pose fills, as `boxOf` gives it, written into `into` (a box only looked at, not kept). */
const poseInto = (pose: IsoPose, into: IsoBox): IsoBox => {
  for (let k = 0; k < 3; k++) {
    into.min[k] = pose.at[k];
    into.max[k] = pose.at[k] + pose.size[k];
  }
  return into;
};
const scratch = (): IsoBox => ({ min: [0, 0, 0], max: [0, 0, 0] });

/** How far apart two boxes are: the most any of their sides moves from one to the other. */
const moveOf = (a: IsoBox, b: IsoBox) => {
  let d = 0;
  for (let k = 0; k < 3; k++) d = Math.max(d, Math.abs(b.min[k] - a.min[k]), Math.abs(b.max[k] - a.max[k]));
  return d;
};

/**
 * How far a travelling part moves between fractions `f0` and `f1` of its cycle, where it fills `a` and `b`: as far as
 * from one to the other, unless it jumps (an arm lets go of a crate on one belt, and the next waits on the other).
 * Then, halving the time, one half holds the jump and the other a small move: it moves only that far between them.
 */
function moveBetween(travel: IsoTravel, f0: number, f1: number, a: IsoBox, b: IsoBox): number {
  const m = scratch();
  let lo = a,
    hi = b,
    small = 0;
  for (let k = 0; k < 40; k++) {
    const d = moveOf(lo, hi),
      mid = (f0 + f1) / 2;
    const pose = travel.pose(mid);
    if (pose.hidden) return Math.max(small, d);
    poseInto(pose, m);
    const before = moveOf(lo, m),
      after = moveOf(m, hi);
    // a move each side: it travels between them
    if (before >= d / 4 && after >= d / 4) return Math.max(small, d);
    const at = { min: [...m.min] as Vec3, max: [...m.max] as Vec3 };
    if (before < after) [f0, lo, small] = [mid, at, Math.max(small, before)];
    else [f1, hi, small] = [mid, at, Math.max(small, after)];
  }
  return small;
}

/** The boxes a travelling part fills at the samples of its cycle, joined, and the furthest it moves between two. */
function sweepOf(travel: IsoTravel): { box: IsoBox | null; step: number } {
  let box: IsoBox | null = null,
    prev = scratch(),
    b = scratch(),
    had = false,
    step = 0;
  for (let n = 0; n <= GRID; n++) {
    const pose = travel.pose(n / GRID);
    if (pose.hidden) {
      had = false;
      continue;
    }
    poseInto(pose, b);
    if (had && moveOf(prev, b) > step) step = Math.max(step, moveBetween(travel, (n - 1) / GRID, n / GRID, prev, b));
    if (!box) box = { min: [...b.min], max: [...b.max] };
    else
      for (let k = 0; k < 3; k++) {
        box.min[k] = Math.min(box.min[k], b.min[k]);
        box.max[k] = Math.max(box.max[k], b.max[k]);
      }
    [prev, b] = [b, prev];
    had = true;
  }
  return { box, step };
}

/**
 * The space a travelling part passes through in a whole cycle, widened by the furthest it moves between two samples
 * so that nothing it reaches between them is missed.
 */
function routeSweep(travel: IsoTravel): IsoBox | null {
  const { box, step } = sweepOf(travel);
  return box && widen(box, step);
}

/** Where a travelling part is drawn over its cycle, for framing: its boxes at the samples, joined. */
const travelBox = (travel: IsoTravel): IsoBox | null => sweepOf(travel).box;

/** Whether a travelling part fills some of a box's space at any moment of its cycle (its samples, widened by a step). */
function entersBox(travel: IsoTravel, box: IsoBox): boolean {
  const step = stepOf(travel);
  const b = scratch();
  for (let n = 0; n <= GRID; n++) {
    const pose = travel.pose(n / GRID);
    if (pose.hidden) continue;
    poseInto(pose, b);
    let inside = true;
    for (let k = 0; k < 3 && inside; k++)
      inside = b.min[k] - step < box.max[k] - EPS && box.min[k] < b.max[k] + step - EPS;
    if (inside) return true;
  }
  return false;
}

const widen = (b: IsoBox, d: number): IsoBox => ({
  min: [b.min[0] - d, b.min[1] - d, b.min[2] - d],
  max: [b.max[0] + d, b.max[1] + d, b.max[2] + d],
});

/** The furthest a travelling part moves between two samples of its cycle (not counting a jump back to its start). */
function stepOf(travel: IsoTravel): number {
  let step = 0,
    prev = scratch(),
    b = scratch();
  for (let n = 0; n <= SAMPLES; n++) {
    poseInto(travel.pose(n / SAMPLES), b);
    if (n && moveOf(prev, b) > step)
      step = Math.max(step, moveBetween(travel, (n - 1) / SAMPLES, n / SAMPLES, prev, b));
    [prev, b] = [b, prev];
  }
  return step;
}

/**
 * Where a box stands against the space another mover sweeps: 0 when they cannot overlap on screen, 1 + 2k when it lies
 * wholly before that space along axis k and 2 + 2k when wholly beyond it, or 7 when they share space. Boxes with the
 * same answer join into a box with that answer too, so a copy made of them can be ordered against every copy of the
 * other mover.
 */
function sideCode(box: IsoBox, space: IsoBox): number {
  if (!overlapOnScreen(box, space)) return 0;
  for (let k = 0; k < 3; k++) {
    if (box.max[k] <= space.min[k] + EPS) return 1 + 2 * k;
    if (box.min[k] >= space.max[k] - EPS) return 2 + 2 * k;
  }
  return 7;
}

/** Whether two boxes share heights: neither wholly below the other. */
const sharesZ = (p: IsoBox, q: IsoBox) => !(p.max[2] <= q.min[2] + EPS || q.max[2] <= p.min[2] + EPS);

/** Which way a `sideCode` orders a box against a route: -1 wholly before it, 1 wholly beyond, 0 neither (or apart). */
const sideOf = (code: number) => (code === 0 || code === 7 ? 0 : code % 2 ? -1 : 1);

const sameCodes = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return false;
  return true;
};

type Beside = -1 | 0 | 1;

/** Whether two orders against the same partners can hold for one copy: 0 (they cannot overlap) agrees with both. */
const fits = (a: Beside[], b: Beside[]) => a.every((v, k) => !v || !b[k] || v === b[k]);
const merge = (a: Beside[], b: Beside[]): Beside[] => a.map((v, k) => v || b[k]);

/**
 * Follow a travelling part around its cycle against `objects` and split the cycle into stretches in which its
 * place in the order (and its look) stays the same. Returns one entry per distinct place, with its stretches.
 * `others` is the space each mover on another clock sweeps: a stretch that lies wholly behind, in front of or above
 * one is kept apart from the rest, so the two can be ordered whenever both are shown. Against partners a stretch
 * runs on through moments it cannot overlap them, unless `exact`: then each change of order against one cuts it.
 */
function followTravel(
  travel: IsoTravel,
  objects: Node[],
  partners: Partner[] = [],
  others: (IsoBox | null)[] = [],
  exact = false,
  /** Which of `objects` it can ever overlap on screen (by index): the rest it is never ordered against. */
  near: number[] = objects.map((_, k) => k),
  /**
   * How many of its own cycles it is followed over, and whether it jumps back at the end of each. `pin`: a moment of
   * its cycle that gets a copy of its own, a hair either side of it (a held mover, where it stands before it has run).
   */
  own: { laps: number; jumps: boolean; pin?: number } = { laps: 1, jumps: false },
  /** The space it passes through in each stretch of its cycle (`chunksOf`), to leave out what it cannot meet there. */
  chunks: (IsoBox | null)[] | null = null,
  /**
   * Whether a copy drawn after the objects `after` and before the objects `before` (by index) has no place in their
   * order: one of the latter is drawn, through the order the objects keep among themselves, before one of the former.
   */
  clash: (after: number[], before: number[]) => boolean = () => false,
  /** Joined copies (by the `joined` they were returned with) to give as the copies they join. */
  split: Set<number> | null = null,
): {
  show: IsoSpan[];
  look: string | undefined;
  after: number[];
  before: number[];
  depth: number;
  swept: IsoBox;
  /** Per partner (by its place in `partners`): 1 = the partner is drawn first, -1 = this one is, 0 = either. */
  beside: Beside[];
  /**
   * By partner (sparse: none for one it never overlapped): the moments of its cycle in which it overlapped that partner
   * on screen (where `beside` was read), widened by a sample each side. Its order against the partner holds against
   * the copy of it shown then, not every copy shown while this one is.
   */
  met: IsoSpan[][];
  /** Not there then: no copy is drawn. */
  hidden: boolean;
  /** The copy for the moments about `own.pin`. */
  fresh: boolean;
  /** For a copy joined from several places: which, to ask for it again in `split`. */
  joined?: number;
}[] {
  const none = partners.map((): Beside => 0);
  // the partners that jump back to their start, and where each is in its laps at moment 0
  const jumpers = partners.flatMap(({ shift, jumps, laps: k = 1 }) => {
    const s = shift - Math.floor(shift);
    return jumps ? [{ k, s, start: Math.floor(s * k) }] : [];
  });
  const partnerBox = scratch(),
    ownBox = scratch();
  // a partner keeps time with this part: where it is at the same moment
  const besideOf = (box: IsoBox, depth: number, f: number, j: number): Beside => {
    const { travel: other, shift, sweep } = partners[j];
    // where this part cannot overlap anything the partner sweeps, it is in no order with it wherever that is
    if (sweep && !overlapOnScreen(box, sweep)) return 0;
    const g = (((f + shift) % 1) + 1) % 1;
    const theirs = other.pose(g);
    // a partner that is not there then (an arm's crate before it is picked up) is in no order with it
    if (theirs.hidden) return 0;
    const them = poseInto(theirs, partnerBox);
    const r = relate(box, them);
    return r === null ? (centreDepth(them) <= depth ? 1 : -1) : r;
  };
  // A group's member that travels on a clock this part keeps time with (its cycle a whole number of the member's,
  // neither held, each standing with motion reduced where its clock has it at the page's time 0): where it is at
  // moment f of this part's cycle. Null for one that keeps other time.
  const mine = travel.clock;
  const standsByClock = (t: IsoTravel) => {
    const c = t.clock!;
    const d = c.delay / c.seconds - Math.floor(c.delay / c.seconds);
    return t.still === undefined || Math.min(Math.abs(t.still - d), 1 - Math.abs(t.still - d)) < 1e-9;
  };
  const timed = !!mine && mine.seconds > 0 && mine.held === undefined && own.pin === undefined && standsByClock(travel);
  const phases = new Map<IsoTravel, ((f: number) => number) | null>();
  const phaseOf = (t: IsoTravel) => {
    let known = phases.get(t);
    if (known === undefined) {
      const c = t.clock;
      const k = timed && c && c.seconds > 0 && c.held === undefined ? mine!.seconds / c.seconds : NaN;
      known =
        Math.abs(k - Math.round(k)) < 1e-6 && standsByClock(t)
          ? (f) => {
              const g = (f * mine!.seconds - mine!.delay + c!.delay) / c!.seconds;
              return g - Math.floor(g);
            }
          : null;
      phases.set(t, known);
    }
    return known;
  };
  const memberBox = scratch();
  const relOf = (box: IsoBox, depth: number, n: number, f: number): Beside => {
    const o = objects[near[n]];
    if (o.fixed) return o.depth <= depth ? 1 : -1;
    const r = relate(box, o.box);
    if (r !== null) return r;
    const centres = o.depth <= depth ? 1 : -1;
    if (!o.inner) return centres;
    // In a group's box, by what the group draws there: in front of (or behind) each of its parts it can cover or be
    // covered by. Where they disagree, the group is drawn as one all the same: on the side of those it covers more of
    // the screen with, so the least is drawn wrong. A member that travels on its clock is where it is at that moment;
    // one that keeps other time could be anywhere on its route, so its route has a say only where no other part has one.
    let sides = 0,
      front = 0,
      behind = 0,
      unsure = false,
      loose: Beside = 0,
      doubt = false;
    const vote = (b: IsoBox) => {
      const q = relate(box, b);
      if (q === null) unsure = true;
      else if (q > 0) ((sides |= 1), (front += overlapArea(box, b)));
      else if (q < 0) ((sides |= 2), (behind += overlapArea(box, b)));
    };
    for (const b of o.inner) {
      if (!isMover(b)) {
        vote(b);
        continue;
      }
      const phase = phaseOf(b.travel);
      if (!phase) {
        const q = relate(box, b.sweep);
        if (q === null || (q && loose && q !== loose)) doubt = true;
        else if (q) loose = q;
        continue;
      }
      const pose = b.travel.pose(phase(f));
      if (pose.hidden) continue;
      const at = poseInto(pose, memberBox);
      for (let k = 0; k < 3; k++) {
        at.min[k] += b.shift[k];
        at.max[k] += b.shift[k];
      }
      vote(at);
    }
    if (sides === 1 || sides === 2) return sides === 1 ? 1 : -1;
    if (sides) return front > behind ? 1 : behind > front ? -1 : centres;
    return unsure || doubt ? centres : loose;
  };
  // a partner that jumps back to its start comes in behind the rest: each stretch lies between two such jumps
  // (a partner followed over several laps of its own jumps back once per lap)
  const lapOf = (f: number, n: number) => {
    const { k, s, start } = jumpers[n];
    return Math.floor((f + s) * k) - start;
  };
  // and so does this one: each lap is a stretch of its own
  const ownLap = (f: number) =>
    own.jumps && own.laps > 1 ? Math.min(own.laps - 1, Math.floor(f * own.laps + 1e-9)) : 0;
  // and the moments about its pin, if it has one
  const pin = own.pin === undefined ? null : own.pin - Math.floor(own.pin);
  const pinned = (f: number) => {
    if (pin === null) return false;
    const d = Math.abs(f - pin);
    return Math.min(d, 1 - d) < PIN;
  };
  // It is walked as finely as the partner that runs the most laps of its own in the cycle (a circuit of 4 s beside a
  // shuttle of 16 s): that partner can pass it by between coarser samples, and the two copies then on show, one of which
  // saw it and one not, would be in no order.
  const samples = SAMPLES * Math.max(own.laps, ...partners.map((p) => p.laps ?? 1));
  // Over each stretch of its cycle (`chunks`), what it can meet: the near objects, other movers' spaces and partners
  // that stretch can overlap on screen. Against the rest it is free (0) at every moment of it, so they are not asked.
  interface Active {
    near: number[];
    farNear: number[];
    others: number[];
    farOthers: number[];
    partners: number[];
    farPartners: number[];
  }
  const all = (n: number) => Array.from({ length: n }, (_, k) => k);
  const everyone: Active = {
    near: all(near.length),
    farNear: [],
    others: all(others.length).filter((n) => others[n]),
    farOthers: all(others.length).filter((n) => !others[n]),
    partners: all(partners.length),
    farPartners: [],
  };
  const per = chunks ? samples / chunks.length : 0;
  // a partner, `shift` ahead, can be met in stretch c when what it passes through meanwhile overlaps it
  const reaches = (space: IsoBox, c: number, { shift, sweep, chunks: theirs }: Partner) =>
    theirs
      ? reachesIn(space, theirs, (c * per) / samples + shift, ((c + 1) * per) / samples + shift)
      : !sweep || overlapOnScreen(space, sweep);
  const actives: Active[] = [];
  const activeAt = (f: number): Active => {
    if (!chunks) return everyone;
    const c = Math.min(chunks.length - 1, Math.max(0, Math.floor((f * samples) / per)));
    if (actives[c]) return actives[c];
    const space = chunks[c];
    if (!space) return (actives[c] = everyone);
    const a: Active = { near: [], farNear: [], others: [], farOthers: [], partners: [], farPartners: [] };
    near.forEach((k, n) => (objects[k].fixed || overlapOnScreen(space, objects[k].box) ? a.near : a.farNear).push(n));
    others.forEach((o, n) => (o && overlapOnScreen(space, o) ? a.others : a.farOthers).push(n));
    partners.forEach((p, j) => (reaches(space, c, p) ? a.partners : a.farPartners).push(j));
    return (actives[c] = a);
  };
  /**
   * The part at one moment. Its place in the order is its order against each near object (`rel`: 1 after, -1 before,
   * 0 free), its side of each other mover's space, the laps its line has run, and its look: two moments in the same
   * place agree on all of them (`same`).
   */
  const at = (f: number) => {
    const pose = travel.pose(Math.min(1, Math.max(0, f)));
    const box = boxOf(pose.at, [pose.size[0], pose.size[1]], pose.size[2]);
    const depth = centreDepth(box);
    const pin = pinned(f);
    if (pose.hidden)
      return {
        f,
        look: pose.look,
        hidden: true,
        pin,
        depth,
        box,
        beside: none,
        rel: null,
        sides: null,
        laps: null,
        lap: 0,
      };
    const a = activeAt(f);
    const beside = partners.map((): Beside => 0),
      rel = near.map((): Beside => 0),
      sides = others.map(() => 0);
    for (const j of a.partners) beside[j] = besideOf(box, depth, f, j);
    for (const n of a.near) rel[n] = relOf(box, depth, n, f);
    for (const n of a.others) sides[n] = sideCode(box, others[n]!);
    const laps = jumpers.map((_, n) => lapOf(f, n));
    return { f, look: pose.look, hidden: false, pin, depth, box, beside, rel, sides, laps, lap: ownLap(f) };
  };
  type Sample = ReturnType<typeof at>;
  const same = (a: Sample, b: Sample) =>
    a.hidden === b.hidden &&
    a.pin === b.pin &&
    (a.hidden ||
      ((a.look ?? "") === (b.look ?? "") &&
        a.lap === b.lap &&
        sameCodes(a.rel!, b.rel!) &&
        sameCodes(a.sides!, b.sides!) &&
        sameCodes(a.laps!, b.laps!)));
  // A stretch: its place, the orders against partners it has met so far, and the space it sweeps. A partner it
  // cannot overlap leaves it free, so meeting one does not split it: a convoy stays a few copies per cart.
  interface Stretch {
    from: number;
    to: number;
    s: Sample;
    beside: Beside[];
    /** By partner, the first and last moment it met that partner (sparse: none for one it has not met). */
    met: IsoSpan[];
    swept: IsoBox;
  }
  const stretches: Stretch[] = [];
  // (its own copies of the sample's orders and box, which `take` widens in place)
  const begin = (from: number, s: Sample): Stretch => ({
    from,
    to: 1,
    s,
    beside: [...s.beside],
    met: s.beside.reduce<IsoSpan[]>((m, v, j) => (v && (m[j] = [s.f, s.f]), m), []),
    swept: { min: [...s.box.min], max: [...s.box.max] },
  });
  let cur = begin(0, at(0));
  const fit = exact ? (a: Beside[], b: Beside[]) => a.every((v, k) => v === b[k]) : fits;
  const fitOne = (mine: Beside, v: Beside) => (exact ? mine === v : !mine || !v || mine === v);
  const holds = (x: Sample) => same(x, cur.s) && fit(cur.beside, x.beside);
  // a stretch takes in a moment: the orders against partners it meets then, and the space it fills
  const takeBox = (b: IsoBox) => {
    const { min, max } = cur.swept;
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], b.min[k]);
      max[k] = Math.max(max[k], b.max[k]);
    }
  };
  // a moment it overlaps partner j on screen
  const note = (j: number, f: number) => {
    const span = cur.met[j];
    if (!span) cur.met[j] = [f, f];
    else ((span[0] = Math.min(span[0], f)), (span[1] = Math.max(span[1], f)));
  };
  const take = (x: Sample) => {
    for (let j = 0; j < x.beside.length; j++) {
      cur.beside[j] ||= x.beside[j];
      if (x.beside[j]) note(j, x.f);
    }
    takeBox(x.box);
  };
  const met = partners.map((): Beside => 0);
  /**
   * Whether the part at moment `f` holds the current stretch's place, as `holds(at(f))` says, stopping at the first
   * change. With `keep`, a moment that holds is taken into the stretch, as `take(at(f))` would.
   */
  const holdsAt = (f: number, keep = false) => {
    const s = cur.s;
    const pose = travel.pose(Math.min(1, Math.max(0, f)));
    if (!!pose.hidden !== s.hidden || pinned(f) !== s.pin) return false;
    const box = poseInto(pose, ownBox);
    if (s.hidden) {
      // not there: in no order with any partner
      if (!cur.beside.every((mine) => fitOne(mine, 0))) return false;
      if (keep) takeBox(box);
      return true;
    }
    if ((pose.look ?? "") !== (s.look ?? "") || ownLap(f) !== s.lap) return false;
    for (let n = 0; n < jumpers.length; n++) if (lapOf(f, n) !== s.laps![n]) return false;
    const depth = centreDepth(box);
    const a = activeAt(f);
    for (const n of a.farNear) if (s.rel![n] !== 0) return false;
    for (const n of a.farOthers) if (s.sides![n] !== 0) return false;
    if (exact) for (const j of a.farPartners) if (cur.beside[j] !== 0) return false;
    for (const n of a.near) if (relOf(box, depth, n, f) !== s.rel![n]) return false;
    for (const n of a.others) if (sideCode(box, others[n]!) !== s.sides![n]) return false;
    for (const j of a.partners) {
      met[j] = besideOf(box, depth, f, j);
      if (!fitOne(cur.beside[j], met[j])) return false;
    }
    if (keep) {
      for (const j of a.partners) {
        cur.beside[j] ||= met[j];
        if (met[j]) note(j, f);
      }
      takeBox(box);
    }
    return true;
  };
  // walk the cycle; where the place changes between two samples, bisect to the moment it changes
  // to well within the precision a cut is written at (a thousandth of a percent of the cycle)
  // (and the moments about its pin, which can lie between two samples: the pin itself, as an edge worked out in
  // floating point can fall a hair outside them, and its edges)
  const halvings = Math.ceil(Math.log2(1 / (samples * CUT)));
  const edges = pin === null ? [] : [pin - PIN, pin, pin + PIN].map((e) => e - Math.floor(e)).filter((e) => e > 0);
  const moments = Array.from({ length: samples }, (_, n) => (n + 1) / samples);
  if (edges.length) moments.push(...edges.flatMap((e) => (moments.includes(e) ? [] : [e])));
  moments.sort((a, b) => a - b);
  for (let n = 0, prev = 0; n < moments.length; prev = moments[n++]) {
    const f = moments[n];
    // most moments hold the place: they are only taken in
    if (holdsAt(f, true)) continue;
    const here = at(f);
    let lo0 = prev;
    for (let guard = 0; !holds(here) && guard < 8; guard++) {
      let lo = lo0,
        hi = f;
      for (let k = 0; k < halvings; k++) {
        const mid = (lo + hi) / 2;
        if (holdsAt(mid)) lo = mid;
        else hi = mid;
      }
      // each side of the cut, as far as it goes
      take(at(lo));
      cur.to = hi;
      stretches.push(cur);
      cur = begin(hi, hi === f ? here : at(hi));
      lo0 = hi;
    }
    take(here);
  }
  stretches.push(cur);
  // stretches in one place join into one copy, including across the end of the cycle
  const groups: (ReturnType<typeof followTravel>[number] & { s: Sample })[] = [];
  // (a hidden stretch's box is where it would be: only its spans matter)
  for (const st of stretches) {
    if (st.to - st.from < 1e-9) continue;
    const g = groups.find((x) => same(x.s, st.s) && fit(x.beside, st.beside));
    if (g) {
      g.show.push([st.from, st.to]);
      g.beside = merge(g.beside, st.beside);
      st.met.forEach((span, j) => (g.met[j] ??= []).push(span));
      g.swept = union(g.swept, st.swept);
    } else {
      const { rel } = st.s;
      groups.push({
        s: st.s,
        show: [[st.from, st.to]],
        look: st.s.look,
        after: rel ? near.filter((_, n) => rel[n] === 1) : [],
        before: rel ? near.filter((_, n) => rel[n] === -1) : [],
        depth: poseDepth(travel, (st.from + st.to) / 2),
        swept: st.swept,
        beside: st.beside,
        met: st.met.map((span) => [span]),
        hidden: st.s.hidden,
        fresh: st.s.pin,
      });
    }
  }
  // A place in the order is the objects it is drawn after and before; a moment it overlaps nothing on screen holds
  // any place. So places that agree wherever both say something join into one copy, if there is a slot for both at
  // once in the objects' order and the copy stays on the same side of every other mover's route: a drone over
  // everything is one copy for each way it faces, not one for each roof it passes over. (Should a joined copy close a
  // loop in the order with other movers' copies, the scene asks for it again in `split`, as the copies it joins.)
  type Group = (typeof groups)[number];
  const length = (g: Group) => g.show.reduce((n, [a, b]) => n + b - a, 0);
  const joined: (Group & { from: Group[] })[] = [];
  for (const g of [...groups].sort((a, b) => length(b) - length(a))) {
    const into =
      !g.hidden &&
      joined.find((m) => {
        if (m.hidden || m.s.pin || g.s.pin || (m.look ?? "") !== (g.look ?? "") || m.s.lap !== g.s.lap) return false;
        if (!sameCodes(m.s.laps!, g.s.laps!) || !fit(m.beside, g.beside)) return false;
        const [a, b] = [m.s.rel!, g.s.rel!];
        for (let n = 0; n < a.length; n++) if (a[n] && b[n] && a[n] !== b[n]) return false;
        const [p, q] = [m.s.sides!, g.s.sides!];
        const swept = union(m.swept, g.swept);
        for (let n = 0; n < p.length; n++) {
          // inside the space another mover's route takes up, a copy is ordered against that mover's copies by the
          // space it sweeps, which joining would widen
          if (p[n] === 7 || q[n] === 7) return false;
          if (p[n] === q[n]) continue;
          const side = sideOf(p[n]) || sideOf(q[n]);
          if (sideOf(p[n]) && sideOf(q[n]) && sideOf(p[n]) !== sideOf(q[n])) return false;
          // joined, they must still lie wholly before (or beyond) that route
          if (sideOf(sideCode(swept, others[n]!)) !== side) return false;
        }
        const after: number[] = [],
          before: number[] = [];
        for (let n = 0; n < a.length; n++) {
          const r = a[n] || b[n];
          if (!r) continue;
          (r === 1 ? after : before).push(near[n]);
          // an order against a loose part (an arm's links) holds where the two do not share heights: there it must
          // hold still
          const o = objects[near[n]];
          if (o.p.loose && sharesZ(swept, o.box) && !(sharesZ(m.swept, o.box) && sharesZ(g.swept, o.box))) return false;
        }
        return !clash(after, before);
      });
    if (!into) {
      joined.push({
        ...g,
        s: { ...g.s, rel: g.s.rel && [...g.s.rel], sides: g.s.sides && [...g.s.sides] } as Sample,
        show: [...g.show],
        beside: [...g.beside],
        met: g.met.map((spans) => [...spans]),
        from: [g],
      });
      continue;
    }
    into.from.push(g);
    into.show.push(...g.show);
    into.beside = merge(into.beside, g.beside);
    g.met.forEach((spans, j) => (into.met[j] ??= []).push(...spans));
    into.swept = union(into.swept, g.swept);
    const rel = into.s.rel!,
      sides = into.s.sides!;
    g.s.rel!.forEach((v, n) => (rel[n] ||= v));
    g.s.sides!.forEach((v, n) => (sides[n] = sides[n] === v ? v : sideCode(into.swept, others[n]!)));
    into.after = near.filter((_, n) => rel[n] === 1);
    into.before = near.filter((_, n) => rel[n] === -1);
  }
  const out = joined.flatMap(({ from, s: _s, ...g }, id) =>
    from.length > 1 && !split?.has(id)
      ? [{ ...g, joined: id }]
      : from.map(({ s: _t, ...f }) => ({ ...f, joined: undefined as number | undefined })),
  );
  // (a moment between two samples can overlap where neither does: a sample either side holds it, while it is shown)
  const wide = 1 / samples;
  for (const g of out) {
    g.show = joinSpans(g.show);
    g.met = g.met.map((spans) => within(joinSpans(spans.flatMap(([a, b]) => roundSpan(a - wide, b + wide))), g.show));
  }
  return out;
}

/**
 * Whether a copy shown during `a` and one shown during `b` are ever shown at once, when the second's cycle runs
 * `shift` of a cycle ahead of the first's. Null spans: always shown.
 */
function together(a: IsoSpan[] | null, b: IsoSpan[] | null, shift: number): boolean {
  // (two spans that end and begin at one moment, each found on its own clock to within `CUT`, can overlap by a hair:
  // that is not being together)
  const overlap = (s: number, e: number, p: number, q: number) => Math.min(e, q) - Math.max(s, p) > 5 * CUT;
  for (const [s, e] of b ?? ALWAYS) {
    // b's span, in a's time (a moment f of a is moment f + shift of b), split where it runs past the end of the cycle
    const lo = s - shift - Math.floor(s - shift),
      len = e - s;
    for (const [p, q] of a ?? ALWAYS)
      if (lo + len <= 1 ? overlap(p, q, lo, lo + len) : overlap(p, q, lo, 1) || overlap(p, q, 0, lo + len - 1))
        return true;
  }
  return false;
}
const ALWAYS: IsoSpan[] = [[0, 1]];

/** The moments of `a` that are in `b` too (both joined, in order). */
function within(a: IsoSpan[], b: IsoSpan[]): IsoSpan[] {
  const out: IsoSpan[] = [];
  for (const [s, e] of a)
    for (const [p, q] of b) {
      const lo = Math.max(s, p),
        hi = Math.min(e, q);
      if (hi > lo) out.push([lo, hi]);
    }
  return out;
}

/** A span that may run past either end of the cycle, as spans inside it. */
function roundSpan(a: number, b: number): IsoSpan[] {
  if (b - a >= 1) return [[0, 1]];
  const lo = a - Math.floor(a),
    hi = lo + (b - a);
  return hi <= 1
    ? [[lo, hi]]
    : [
        [lo, 1],
        [0, hi - 1],
      ];
}

/** Merge touching spans, in order. */
function joinSpans(spans: IsoSpan[]): IsoSpan[] {
  const out: IsoSpan[] = [];
  for (const s of [...spans].sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1];
    if (last && s[0] <= last[1] + 1e-9) last[1] = Math.max(last[1], s[1]);
    else out.push([s[0], s[1]]);
  }
  return out;
}

/**
 * Order objects back to front, and slot in the copies of travelling parts. Two objects that cannot overlap on
 * screen are left free; otherwise the one wholly behind (beyond along x or y, or below) goes first. Only objects that
 * share space, and parts with an explicit `depth`, fall back to comparing centres.
 */
function orderObjects(nodes: Node[]): Node[] {
  const n = nodes.length;
  const waits = nodes.map(() => 0);
  const next = nodes.map((): number[] => []);
  // The edges each node waits on that may give way, by the node they come from, in the order they give way: those read
  // from a loose part's box (`soft`); then those between copies of movers that keep no time with each other, read from
  // the space each sweeps while shown, which hold if the two meet but may never be needed (`stranger`); then those
  // between partners' copies, each read from a moment at which the two overlap (`copy`). Each list holds the ones before.
  const softFrom = nodes.map((): number[] => []);
  const strangerFrom = nodes.map((): number[] => []);
  const copyFrom = nodes.map((): number[] => []);
  const edge = (first: number, second: number, soft = false) => {
    next[first].push(second);
    waits[second]++;
    const [F, S] = [nodes[first], nodes[second]];
    const copies = F.mover !== undefined && S.mover !== undefined;
    if (soft) softFrom[second].push(first);
    if (soft || (copies && F.beside?.[S.mover!] === STRANGER)) strangerFrom[second].push(first);
    if (soft || copies) copyFrom[second].push(first);
  };
  // an order read from a loose part's box along x or y (for a copy, from the space it sweeps)
  const loosely = (a: Node, b: Node) => {
    if (!a.p.loose && !b.p.loose) return false;
    const [p, q] = [a.swept ?? a.box, b.swept ?? b.box];
    return !(p.max[2] <= q.min[2] + EPS || q.max[2] <= p.min[2] + EPS);
  };
  for (let a = 0; a < n; a++) {
    const A = nodes[a];
    if (A.after) {
      for (const k of A.after) edge(k, a, loosely(A, nodes[k]));
      for (const k of A.before!) edge(a, k, loosely(A, nodes[k]));
      continue;
    }
    for (let b = a + 1; b < n; b++) {
      if (nodes[b].after) continue;
      const r = pairOrder(A, nodes[b]);
      if (r === -1) edge(a, b, loosely(A, nodes[b]));
      else if (r === 1) edge(b, a, loosely(A, nodes[b]));
    }
  }
  const out: Node[] = [];
  const left = new Set(nodes.map((_, k) => k));
  // the nodes that wait on no other, furthest first: kept in a heap where the furthest is one order (finite depths,
  // each place in the list once), else found by looking at them all
  const ranked =
    nodes.every((x) => Number.isFinite(x.depth)) && new Set(nodes.map((x) => x.i)).size === n ? readyHeap(nodes) : null;
  if (ranked) for (let k = 0; k < n; k++) if (waits[k] === 0) ranked.push(k);
  while (left.size) {
    let pick = -1;
    if (ranked)
      while (pick < 0 && ranked.size()) {
        const k = ranked.pop();
        if (left.has(k)) pick = k;
      }
    else for (const k of left) if (waits[k] === 0 && (pick < 0 || byDepth(nodes[k], nodes[pick]) < 0)) pick = k;
    if (pick < 0) {
      // A loop. It is broken inside itself: among the nodes of a loop that nothing else left waits for (a strongly
      // connected part of what is left, with no order into it from outside), so no node is drawn ahead of an order
      // from outside its loop. First the orders read from a loose part's box give way, at the furthest node that
      // waits on no other; then those between copies of movers on other clocks; then those between partners' copies
      // (a copy keeps its order against the objects it overlaps)
      const loop = loopsLeft(left, next);
      for (const from of [softFrom, strangerFrom, copyFrom]) {
        for (const k of loop) {
          let weak = 0;
          for (const f of from[k]) if (left.has(f)) weak++;
          if (weak && waits[k] === weak && (pick < 0 || byDepth(nodes[k], nodes[pick]) < 0)) pick = k;
        }
        if (pick >= 0) break;
      }
      // a cycle (three objects each partly in front of the next) has no right answer: take the furthest of it
      if (pick < 0) for (const k of loop) if (pick < 0 || byDepth(nodes[k], nodes[pick]) < 0) pick = k;
    }
    left.delete(pick);
    out.push(nodes[pick]);
    for (const k of next[pick]) if (--waits[k] === 0 && ranked && left.has(k)) ranked.push(k);
  }
  return out;
}

/**
 * The nodes of the loops among those `left` (ordered by `next`) that nothing else left is drawn before: the strongly
 * connected parts of what is left, of more than one node, with no order into them from outside. When no node left is
 * free, there is at least one. Found by Tarjan's walk.
 */
function loopsLeft(left: Set<number>, next: number[][]): number[] {
  const index = new Map<number, number>(),
    low = new Map<number, number>(),
    part = new Map<number, number>();
  const stack: number[] = [],
    onStack = new Set<number>();
  let count = 0,
    parts = 0;
  for (const root of left) {
    if (index.has(root)) continue;
    const walk: [number, number][] = [[root, 0]];
    index.set(root, count);
    low.set(root, count++);
    stack.push(root);
    onStack.add(root);
    while (walk.length) {
      const top = walk[walk.length - 1];
      const [v, e] = top;
      if (e < next[v].length) {
        top[1]++;
        const w = next[v][e];
        if (!left.has(w)) continue;
        if (!index.has(w)) {
          index.set(w, count);
          low.set(w, count++);
          stack.push(w);
          onStack.add(w);
          walk.push([w, 0]);
        } else if (onStack.has(w)) low.set(v, Math.min(low.get(v)!, index.get(w)!));
        continue;
      }
      walk.pop();
      if (walk.length) {
        const u = walk[walk.length - 1][0];
        low.set(u, Math.min(low.get(u)!, low.get(v)!));
      }
      if (low.get(v) === index.get(v)) {
        let w: number;
        do {
          w = stack.pop()!;
          onStack.delete(w);
          part.set(w, parts);
        } while (w !== v);
        parts++;
      }
    }
  }
  // a part is fed from outside when an order runs into it from another part
  const fed = new Uint8Array(parts),
    size = new Int32Array(parts);
  for (const v of left) {
    size[part.get(v)!]++;
    for (const w of next[v]) if (left.has(w) && part.get(w) !== part.get(v)) fed[part.get(w)!] = 1;
  }
  return [...left].filter((v) => !fed[part.get(v)!] && size[part.get(v)!] > 1);
}

/** A heap of node indices, the furthest (by `byDepth`) on top. */
function readyHeap(nodes: Node[]) {
  const heap: number[] = [];
  const before = (a: number, b: number) => byDepth(nodes[heap[a]], nodes[heap[b]]) < 0;
  const swap = (a: number, b: number) => ([heap[a], heap[b]] = [heap[b], heap[a]]);
  return {
    size: () => heap.length,
    push(k: number) {
      heap.push(k);
      for (let c = heap.length - 1; c > 0 && before(c, (c - 1) >> 1); c = (c - 1) >> 1) swap(c, (c - 1) >> 1);
    },
    pop(): number {
      const top = heap[0],
        last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        for (let c = 0; ;) {
          const l = 2 * c + 1,
            r = l + 1;
          let m = c;
          if (l < heap.length && before(l, m)) m = l;
          if (r < heap.length && before(r, m)) m = r;
          if (m === c) break;
          swap(c, m);
          c = m;
        }
      }
      return top;
    },
  };
}

/** Whether the orders between these copies (of different movers) close a loop. */
function looped(copies: Node[], order: (a: Node, b: Node) => -1 | 0 | 1 | null): boolean {
  const n = copies.length;
  const waits = copies.map(() => 0);
  const next = copies.map((): number[] => []);
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++) {
      if (copies[a].mover === copies[b].mover) continue;
      const r = order(copies[a], copies[b]);
      if (r === -1) (next[a].push(b), waits[b]++);
      else if (r === 1) (next[b].push(a), waits[a]++);
    }
  const ready = copies.map((_, k) => k).filter((k) => waits[k] === 0);
  let done = 0;
  while (ready.length) {
    const k = ready.pop()!;
    done++;
    for (const m of next[k]) if (--waits[m] === 0) ready.push(m);
  }
  return done < n;
}

/**
 * The copies (by index in `copies`) that lie on a loop of the order: the objects (`n` of them, ordered among
 * themselves by `next`) and the copies, each drawn after its `after` and before its `before` (indices past `n` are
 * copies). Found as the strongly connected parts of that order, by Tarjan's walk.
 */
function loopsOf(n: number, next: number[][], copies: Node[]): number[] {
  const total = n + copies.length;
  const out: number[][] = next.map((ks) => [...ks]);
  for (let c = 0; c < copies.length; c++) out.push([...copies[c].before!]);
  for (let c = 0; c < copies.length; c++) for (const k of copies[c].after!) out[k].push(n + c);
  const index = new Int32Array(total).fill(-1),
    low = new Int32Array(total),
    onStack = new Uint8Array(total);
  const stack: number[] = [],
    found: number[] = [];
  let count = 0;
  for (let root = 0; root < total; root++) {
    if (index[root] >= 0) continue;
    // each frame: a node and how far through its edges the walk is
    const walk: [number, number][] = [[root, 0]];
    index[root] = low[root] = count++;
    stack.push(root);
    onStack[root] = 1;
    while (walk.length) {
      const top = walk[walk.length - 1];
      const [v, e] = top;
      if (e < out[v].length) {
        top[1]++;
        const w = out[v][e];
        if (index[w] < 0) {
          index[w] = low[w] = count++;
          stack.push(w);
          onStack[w] = 1;
          walk.push([w, 0]);
        } else if (onStack[w]) low[v] = Math.min(low[v], index[w]);
        continue;
      }
      walk.pop();
      if (walk.length) low[walk[walk.length - 1][0]] = Math.min(low[walk[walk.length - 1][0]], low[v]);
      if (low[v] === index[v]) {
        const part: number[] = [];
        let w: number;
        do {
          w = stack.pop()!;
          onStack[w] = 0;
          part.push(w);
        } while (w !== v);
        if (part.length > 1) for (const k of part) if (k >= n) found.push(k - n);
      }
    }
  }
  return found;
}

/** The box a part is ordered by where its own shares space with another's, if not its own (`sortsAs`), in the scene. */
function sharedBox(p: IsoPart): IsoBox | null {
  const rel = sortsAs.get(p);
  return rel ? { min: add(rel.min, p.at), max: add(rel.max, p.at) } : null;
}

/** Painter's algorithm: lower layers first; within the object layer, back to front. */
function sortParts(parts: IsoChild[]): Node[] {
  const flat: Node[] = slotted(parts).map(({ p, slot }, i) => {
    const box = boxOf(p.at, p.footprint, p.height);
    const inner = groupBoxes.get(p);
    const shared = sharedBox(p);
    return {
      p,
      i,
      name: slot,
      box,
      fixed: p.depth !== undefined,
      // one ordered as its body is comes just after it where nothing else decides: its box, worked out again from its
      // own place, puts its centre a rounding error to either side of its body's
      depth: p.depth ?? (shared ? centreDepth(shared) + 1e-9 : centreDepth(box)),
      ...(inner && { inner }),
      ...(shared && { shared }),
    };
  });
  // A chosen part's outline is the weakest of orders: the rest is sorted as if it were not there, and it is placed
  // after its body then (`placeOutlines`). Its body is the still part before it (it is drawn apart from it) whose box
  // is the one it sorts as; one whose body is not in the list is sorted by its own box.
  const outlines = new Map<Node, Node>();
  for (const s of flat) {
    if (!s.shared || s.p.travel || s.fixed || s.p.layer !== 0) continue;
    const same = (b: IsoBox) =>
      [0, 1, 2].every((k) => near(b.min[k], s.shared!.min[k]) && near(b.max[k], s.shared!.max[k]));
    for (let k = s.i - 1; k >= 0; k--) {
      const b = flat[k];
      if (b.p.layer === 0 && !b.p.travel && !b.shared && same(b.box)) {
        outlines.set(s, b);
        break;
      }
    }
  }
  const still = flat.filter((s) => (!s.p.travel || s.p.depth !== undefined) && !outlines.has(s));
  const below = still
    .filter((s) => s.p.layer < 0)
    .sort((a, b) => a.p.layer - b.p.layer || a.depth - b.depth || a.i - b.i);
  const above = still
    .filter((s) => s.p.layer > 0)
    .sort((a, b) => a.p.layer - b.p.layer || a.depth - b.depth || a.i - b.i);
  const objects = still.filter((s) => s.p.layer === 0);
  const copies: Node[] = [];
  const movers = flat.filter((s) => s.p.travel && s.p.depth === undefined);
  // each mover's pose is asked for at the same moments many times over (against each object, each partner): once
  const travels = new Map(
    movers.map((m) => {
      const t = m.p.travel!;
      // the samples fall on a grid; the moments between them (bisection) are asked for once each
      const grid: IsoPose[] = [];
      const pose = (f: number) => {
        const n = Math.round(f * GRID);
        if (Math.abs(n - f * GRID) > 1e-7) return t.pose(f);
        return (grid[n] ??= t.pose(f));
      };
      return [m.i, { ...t, pose }];
    }),
  );
  // the space each mover sweeps, how far it goes between samples, and whether it ends its cycle somewhere else than it
  // starts (taken over one cycle of its own)
  const sweeps = new Map(movers.map((m) => [m.i, routeSweep(travels.get(m.i)!)]));
  const steps = new Map(movers.map((m) => [m.i, stepOf(travels.get(m.i)!)]));
  const jumps = new Map(
    movers.map((m) => {
      const [a, b] = [travels.get(m.i)!.pose(0), travels.get(m.i)!.pose(1)];
      return [m.i, a.at.some((v, k) => Math.abs(v - b.at[k]) > 1e-6)];
    }),
  );
  // Movers on cycles of different lengths that meet keep no time with each other, unless their cycles fit in a longer
  // one (4 s and 6 s: every 12 s). Then each that meets them is followed over that cycle, several laps of its own, and
  // they are ordered as movers on one clock are, at every moment.
  const laps = new Map(movers.map((m) => [m.i, 1]));
  {
    const live = movers.filter((m) => {
      const c = travels.get(m.i)!.clock;
      return !!c && c.seconds > 0 && c.held === undefined && !!sweeps.get(m.i);
    });
    // Two movers need a shared clock only where each comes into the space the other's route takes up, neither wholly
    // behind, in front of nor over all of it. A mover that stays on one side of another's route (a cart doing its
    // rounds about a belt's crates, a part far off) is cut where it passes from one side to another and ordered so,
    // whatever their clocks: it takes no shared clock from a pair that crosses.
    const own = new Map(live.map((m) => [m.i, chunksOf(travels.get(m.i)!, SAMPLES, steps.get(m.i)!)]));
    const into = new Map<string, boolean>();
    const enters = (a: Node, b: Node): boolean => {
      const id = `${a.i} ${b.i}`;
      let known = into.get(id);
      if (known !== undefined) return known;
      known = false;
      const [space, travel, step, chunks] = [sweeps.get(b.i)!, travels.get(a.i)!, steps.get(a.i)!, own.get(a.i)!];
      const box = scratch();
      for (let c = 0; c < chunks.length && !known; c++) {
        // a stretch wholly on one side holds every moment of it on that side
        if (!chunks[c] || sideCode(chunks[c]!, space) !== 7) continue;
        for (let n = c * CHUNK; n <= (c + 1) * CHUNK && !known; n++) {
          const pose = travel.pose(n / SAMPLES);
          if (!pose.hidden) known = sideCode(widen(poseInto(pose, box), step), space) === 7;
        }
      }
      into.set(id, known);
      return known;
    };
    const tangled = (a: Node, b: Node) =>
      overlapOnScreen(sweeps.get(a.i)!, sweeps.get(b.i)!) && enters(a, b) && enters(b, a);
    const root = new Map(live.map((m) => [m.i, m.i]));
    const find = (i: number): number => (root.get(i) === i ? i : find(root.get(i)!));
    live.forEach((a, k) =>
      live.slice(k + 1).forEach((b) => {
        if (tangled(a, b)) root.set(find(a.i), find(b.i));
      }),
    );
    const sets = new Map<number, Node[]>();
    for (const m of live) sets.set(find(m.i), [...(sets.get(find(m.i)) ?? []), m]);
    // the cycle these movers all keep, a whole number of laps each and not too many in all, if there is one
    const common = (ms: Node[]): number | null => {
      const periods = ms.map((m) => travels.get(m.i)!.clock!.seconds);
      const longest = Math.max(...periods);
      for (let n = 1; n <= MAX_LAPS; n++) {
        const ks = periods.map((p) => (longest * n) / p);
        if (!ks.every((k) => Math.abs(k - Math.round(k)) < 1e-6 && Math.round(k) <= MAX_LAPS)) continue;
        return ks.reduce((sum, k) => sum + Math.round(k), 0) <= LAP_BUDGET ? longest * n : null;
      }
      return null;
    };
    for (const set of sets.values()) {
      // Movers on one clock stay together. Of the clocks that fit a common cycle, the scene takes those that cover the
      // most pairs of movers that meet across clocks (they are the ones that can cross), and the fewest laps for that.
      const clocks: Node[][] = [];
      for (const m of set.filter((m) => travels.get(m.i)!.lapped)) {
        const s = travels.get(m.i)!.clock!.seconds;
        const same = clocks.find((c) => Math.abs(travels.get(c[0].i)!.clock!.seconds - s) < 1e-9);
        if (same) same.push(m);
        else clocks.push([m]);
      }
      if (clocks.length > MAX_CLOCKS) clocks.sort((a, b) => b.length - a.length).splice(MAX_CLOCKS);
      const meet = clocks.map((a) =>
        clocks.map((b) => (a === b ? 0 : a.reduce((n, x) => n + b.filter((y) => tangled(x, y)).length, 0))),
      );
      let joined: Node[][] = [],
        best = 0,
        cost = Infinity;
      for (let pick = 1; pick < 1 << clocks.length; pick++) {
        const ids = clocks.map((_, k) => k).filter((k) => pick & (1 << k));
        if (ids.length < 2) continue;
        const covered = ids.reduce((n, a) => n + ids.reduce((m, b) => m + (a < b ? meet[a][b] : 0), 0), 0);
        if (covered < best) continue;
        const ms = ids.flatMap((k) => clocks[k]);
        const cycle = common(ms);
        if (cycle === null) continue;
        const total = ms.reduce((n, m) => n + cycle / travels.get(m.i)!.clock!.seconds, 0);
        if (covered > best || total < cost) [joined, best, cost] = [ids.map((k) => clocks[k]), covered, total];
      }
      if (joined.length < 2) continue;
      // Only the movers that meet one on another clock are followed over the long cycle, and those on their own clock
      // that meet them (a line of carts), so that they stay partners; the rest keep a cycle of their own.
      const classOf = new Map(joined.flatMap((c, k) => c.map((m) => [m.i, k] as const)));
      const touch = tangled;
      const all = joined.flat();
      const needed = new Set(
        all.filter((a) => all.some((b) => classOf.get(b.i) !== classOf.get(a.i) && touch(a, b))).map((m) => m.i),
      );
      for (let grew = true; grew;) {
        grew = false;
        for (const a of all)
          if (
            !needed.has(a.i) &&
            all.some((b) => needed.has(b.i) && classOf.get(b.i) === classOf.get(a.i) && touch(a, b))
          ) {
            needed.add(a.i);
            grew = true;
          }
      }
      const chosen = all.filter((m) => needed.has(m.i));
      const cycle = chosen.length > 1 ? common(chosen) : null;
      if (cycle === null) continue;
      for (const m of chosen) {
        const k = Math.round(cycle / travels.get(m.i)!.clock!.seconds);
        if (k === 1) continue;
        laps.set(m.i, k);
        travels.set(m.i, lapsOf(travels.get(m.i)!, k));
      }
    }
  }
  // Movers on cycles equally long keep time with each other, so each is followed against the others too. A held mover
  // keeps time with the held movers that stopped with it: those held by the same object, and those held by others,
  // which the scene takes to have stopped at the same moment (a line that stops at once). Those it is only loosely
  // tied to (`loosely`): wherever one stays wholly on one side of all the space the other's route takes up, the two
  // are ordered so, whenever each stopped.
  const clocks = new Map(movers.map((m) => [m.i, travels.get(m.i)!.clock]));
  const partnersOf = (m: Node) => {
    const mine = clocks.get(m.i);
    if (!mine || !(mine.seconds > 0)) return [];
    return movers.filter((o) => {
      const theirs = clocks.get(o.i);
      return (
        o !== m &&
        !!theirs &&
        Math.abs(theirs.seconds - mine.seconds) < 1e-9 &&
        (theirs.held === undefined) === (mine.held === undefined)
      );
    });
  };
  const loosely = (a: Node, b: Node) => {
    const [x, y] = [clocks.get(a.i)?.held, clocks.get(b.i)?.held];
    return x !== undefined && y !== undefined && x !== y;
  };
  // Movers held by one object stopped together: once they have run, each stands where the clock it ran by (`ran`) had it
  // then, wherever that was; before, where its `delay` puts it (its `progress`). Where the two put partners apart
  // differently, they keep time by the clock they ran by, and each also has a copy of its own for where it stands
  // before it has run, ordered against theirs as they stand then (`fresh`).
  const offsetOf = (m: Node) => {
    const c = clocks.get(m.i)!;
    return c.held === undefined || c.ran === undefined || !Number.isFinite(c.ran) ? 0 : c.ran - c.delay;
  };
  const aparts = new Map<string, boolean>();
  const apart = (a: Node, b: Node) => {
    const id = `${a.i} ${b.i}`;
    let known = aparts.get(id);
    if (known === undefined) {
      const d = (offsetOf(b) - offsetOf(a)) / (clocks.get(a.i)?.seconds ?? 1);
      known = !!clocks.get(a.i)?.held && Math.abs(d - Math.round(d)) > 1e-6 && partnersOf(a).includes(b);
      aparts.set(id, known);
    }
    return known;
  };
  const shiftOf = (a: Node, b: Node) => {
    const [ca, cb] = [clocks.get(a.i)!, clocks.get(b.i)!];
    return apart(a, b) ? (cb.ran! - ca.ran!) / ca.seconds : (cb.delay - ca.delay) / ca.seconds;
  };
  // Where each stands while it does not move: a held mover before it has run, at its `delay`; with motion reduced, one
  // that runs where its `still` says (a rover's `progress`), which can put partners apart otherwise than clocks do.
  const standOf = (m: Node) => {
    const c = clocks.get(m.i)!,
      still = travels.get(m.i)!.still;
    const f = c.held === undefined && still !== undefined && Number.isFinite(still) ? still : c.delay / c.seconds;
    return ((f % 1) + 1) % 1;
  };
  const freshBoxes = new Map<number, IsoBox | null>();
  const freshBox = (m: Node) => {
    if (!freshBoxes.has(m.i)) {
      // on a corner, the copy shown is the one for the moments that start there: facing the next leg
      const f = standOf(m) + 1e-6;
      const pose = travels.get(m.i)!.pose(f >= 1 ? f - 1 : f);
      freshBoxes.set(m.i, pose.hidden ? null : poseInto(pose, scratch()));
    }
    return freshBoxes.get(m.i)!;
  };
  // Partners that run, with motion reduced: where they stand differs from where the clock has them at one moment, and
  // they stand where one can hide the other. Where the copies they show there are not drawn in that order, each is
  // given a copy of its own for where it stands (a pin, below), and the two are ordered as they stand there (`fresh`),
  // as held ones are before they have run.
  const standApart = (a: Node, b: Node) => {
    const id = `still ${a.i} ${b.i}`;
    let known = aparts.get(id);
    if (known === undefined) {
      known = false;
      if (clocks.get(a.i)?.held === undefined && partnersOf(a).includes(b)) {
        const d = standOf(b) - standOf(a) - shiftOf(a, b);
        const [p, q] = [freshBox(a), freshBox(b)];
        known = Math.abs(d - Math.round(d)) > 1e-6 && !!p && !!q && overlapOnScreen(p, q);
      }
      aparts.set(id, known);
    }
    return known;
  };
  const pins = new Map<number, number>(
    movers.flatMap((m) => {
      const c = clocks.get(m.i);
      return c?.held && partnersOf(m).some((o) => apart(m, o)) ? [[m.i, c.delay / c.seconds] as const] : [];
    }),
  );
  // Which partners ever meet on screen. Where movers meet one after another in a line (carts on a one-way route), the
  // one in front changes whenever any of them jumps back to its start, so each is cut at the jumps of all of the
  // line; crates along one belt never meet, and are cut at none.
  const reachBox = scratch(),
    otherBox = scratch();
  // the space each mover passes through in each stretch of its cycle, followed over its laps
  const chunkCache = new Map<number, (IsoBox | null)[]>();
  const chunkOf = (m: Node) => {
    let c = chunkCache.get(m.i);
    if (!c) chunkCache.set(m.i, (c = chunksOf(travels.get(m.i)!, SAMPLES * laps.get(m.i)!, steps.get(m.i)!)));
    return c;
  };
  const meet = (a: Node, b: Node) => {
    const [ta, tb] = [travels.get(a.i)!, travels.get(b.i)!];
    const reach = steps.get(a.i)! + steps.get(b.i)!,
      shift = shiftOf(a, b),
      samples = SAMPLES * laps.get(a.i)!;
    // what one can reach and the space the other sweeps: where they cannot overlap, neither can the two at any moment
    const [mine, theirs] = [sweeps.get(a.i), sweeps.get(b.i)];
    if (mine && theirs && !overlapOnScreen(widen(mine, reach), theirs)) return false;
    // and so, stretch by stretch of the one's cycle, with what the other passes through meanwhile
    const [own, other] = [chunkOf(a), chunkOf(b)];
    const live: boolean[] = [];
    // (one not there at any sample of a stretch meets nothing in it: it is looked at only at those samples)
    const meets = (c: number) =>
      !!own[c] &&
      reachesIn(widen(own[c]!, reach), other, (c * CHUNK) / samples + shift, ((c + 1) * CHUNK) / samples + shift);
    for (let n = 0; n <= samples; n++) {
      const c = Math.min(own.length - 1, Math.floor(n / CHUNK));
      if (!(live[c] ??= meets(c))) continue;
      const f = n / samples,
        g = (((f + shift) % 1) + 1) % 1;
      const pa = ta.pose(f);
      if (pa.hidden) continue;
      const near = poseInto(pa, reachBox);
      for (let k = 0; k < 3; k++) {
        near.min[k] -= reach;
        near.max[k] += reach;
      }
      if (theirs && !overlapOnScreen(near, theirs)) continue;
      const pb = tb.pose(g);
      if (pb.hidden) continue;
      if (overlapOnScreen(near, poseInto(pb, otherBox))) return true;
    }
    return false;
  };
  const line = new Map(movers.map((m) => [m.i, m.i]));
  const lineOf = (i: number): number => (line.get(i) === i ? i : lineOf(line.get(i)!));
  // Of those, the partners whose order with each other turns on where each is in its cycle (`tie`): they meet, and
  // neither stays wholly on one side of all the space the other's route takes up. attachMotion sets them off as one;
  // the rest of a line are in the same order whatever their spacing, and come back onto the clock each on its own.
  const tie = new Map(movers.map((m) => [m.i, m.i]));
  const tieOf = (i: number): number => (tie.get(i) === i ? i : tieOf(tie.get(i)!));
  const phased = (a: Node, b: Node) => {
    const [p, q] = [sweeps.get(a.i), sweeps.get(b.i)];
    return !p || !q || relate(p, q) === null;
  };
  movers.forEach((a, k) =>
    movers.slice(k + 1).forEach((b) => {
      if (!partnersOf(a).includes(b)) return;
      const joins = lineOf(a.i) !== lineOf(b.i),
        ties = tieOf(a.i) !== tieOf(b.i) && phased(a, b);
      if ((joins || ties) && meet(a, b)) {
        if (joins) line.set(lineOf(a.i), lineOf(b.i));
        if (ties) tie.set(tieOf(a.i), tieOf(b.i));
      }
    }),
  );
  // The order the objects keep among themselves, as `orderObjects` reads it, and what each is drawn before through
  // the others (found when asked): a copy cannot be drawn after one object and before another drawn before it.
  let ahead: number[][] | null = null;
  const objectOrder = () => {
    if (ahead) return ahead;
    const next: number[][] = objects.map(() => []);
    for (let a = 0; a < objects.length; a++)
      for (let b = a + 1; b < objects.length; b++) {
        const r = pairOrder(objects[a], objects[b]);
        if (r === -1) next[a].push(b);
        else if (r === 1) next[b].push(a);
      }
    return (ahead = next);
  };
  const reach = new Map<number, Uint8Array>();
  const reachOf = (from: number) => {
    let seen = reach.get(from);
    if (seen) return seen;
    const next = objectOrder();
    seen = new Uint8Array(objects.length);
    const todo = [from];
    while (todo.length) for (const k of next[todo.pop()!]) if (!seen[k]) ((seen[k] = 1), todo.push(k));
    reach.set(from, seen);
    return seen;
  };
  const clash = (after: number[], before: number[]) =>
    after.length > 0 && before.some((b) => after.some((a) => a === b || reachOf(b)[a] === 1));
  // the objects each mover can ever overlap on screen: it is never ordered against the rest
  const nearOf = (m: Node) => {
    const space = sweeps.get(m.i);
    return objects.flatMap((o, k) => (o.fixed || !space || overlapOnScreen(space, o.box) ? [k] : []));
  };
  // Each copy names its mover (`data-mover`), so attachMotion keeps where a stopped one stands when every copy of it is
  // made anew; and the partners whose order with it turns on where each is in its cycle (`data-line`), which
  // attachMotion sets off as one, so that they keep the order they are drawn in while they come back onto the clock.
  const idOf = (m: Node) => (m.p.key !== undefined ? `k:${m.p.key}` : `p:${m.name}`);
  const lines = new Map<number, number>();
  for (const m of movers) lines.set(tieOf(m.i), (lines.get(tieOf(m.i)) ?? 0) + 1);
  const named = (part: IsoPart, mover: Node): IsoPart => {
    const id = idOf(mover),
      root = tieOf(mover.i);
    const line = lines.get(root)! > 1 ? idOf(movers.find((m) => m.i === root)!) : undefined;
    return {
      ...part,
      render: (ctx) => {
        const node = part.render(ctx);
        node.attrs = { ...node.attrs, "data-mover": id, ...(line !== undefined && { "data-line": line }) };
        return node;
      },
    };
  };
  // What a mover of a line draws apart from itself and rides its route with it (a drone's mark on the floor) sets off
  // with it, so it keeps under it, step and all.
  for (const m of movers) {
    if (lines.get(tieOf(m.i))! < 2) continue;
    for (const s of still)
      if (s.name.startsWith(`${m.name}+`) && !s.name.slice(m.name.length + 1).includes("+")) s.p = named(s.p, m);
  }
  // The members of a line that ride one route, each where the one before was some time ago (a belt's crates, carts in a
  // convoy on a one-way route): a chain, by its first member, which is its leader (see `copiesOf`).
  const chain = new Map<number, number>();
  const sameRoute = (a: Node, b: Node) => {
    const [p, q] = [travels.get(a.i)!, travels.get(b.i)!];
    for (let n = 0; n <= GRID; n++) {
      const [x, y] = [p.pose(n / GRID), q.pose(n / GRID)];
      if (!!x.hidden !== !!y.hidden || (x.look ?? "") !== (y.look ?? "")) return false;
      for (let k = 0; k < 3; k++)
        if (Math.abs(x.at[k] - y.at[k]) > 1e-9 || Math.abs(x.size[k] - y.size[k]) > 1e-9) return false;
    }
    return true;
  };
  for (const m of movers) {
    if (!jumps.get(m.i)) continue;
    const mine = partnersOf(m);
    const first = mine.find(
      (o) =>
        o.i < m.i &&
        chain.get(o.i) === o.i &&
        lineOf(o.i) === lineOf(m.i) &&
        laps.get(o.i) === laps.get(m.i) &&
        sameRoute(o, m),
    );
    chain.set(m.i, first ? first.i : m.i);
  }
  const copiesOf = (mover: Node, exact: boolean, all: boolean, split: Set<number> | null = null): Node[] => {
    const travel = travels.get(mover.i)!;
    const partners = partnersOf(mover);
    // a mover whose route never meets this one's on screen is never ordered against it: it is left out of the walk
    const space = sweeps.get(mover.i);
    const meets = (o: Node) => {
      const theirs = sweeps.get(o.i);
      return !space || !theirs || overlapOnScreen(space, theirs);
    };
    const met = partners.filter(meets);
    // A line's order turns over where one of it jumps back to its start: cut at every member's jumps (`all`), each
    // stretch holds one order of the line. But a chain's order among itself turns over only where its leader jumps:
    // cut at the leader's jumps alone, a member has a copy from its own jump to the leader's and one from the leader's
    // to its own, and those of a chain taken together keep one order: the members that have jumped since the leader
    // did, in the order they jumped, the leader, then those yet to jump. So a belt's crates are drawn as about two
    // copies each, not one per crate each. And so against another chain (a belt crossing over this one): cut at its
    // leader's jumps, not at each of its members'. (The leader is cut at none of its chain's jumps; a member that does
    // not meet its leader, at the jumps of all of the line it meets.)
    const leader = chain.get(mover.i);
    const lone = leader !== mover.i && !met.some((p) => p.i === leader);
    const jumper = (o: Node) =>
      jumps.get(o.i)! && lineOf(o.i) === lineOf(mover.i) && (all || lone || o.i === (chain.get(o.i) ?? o.i));
    const out: Node[] = [];
    // where each partner it met is in the walk's list
    const place = new Map(met.map((o, k) => [o.i, k]));
    followTravel(
      travels.get(mover.i)!,
      objects,
      met.map((o) => ({
        travel: travels.get(o.i)!,
        shift: shiftOf(mover, o),
        jumps: jumper(o),
        laps: laps.get(o.i),
        sweep: sweeps.get(o.i),
        chunks: chunkOf(o),
      })),
      movers
        .filter((o) => o !== mover && (!partners.includes(o) || loosely(mover, o)) && meets(o))
        .map((o) => sweeps.get(o.i)!),
      exact,
      nearOf(mover),
      { laps: laps.get(mover.i)!, jumps: jumps.get(mover.i)!, pin: pins.get(mover.i) },
      chunkOf(mover),
      clash,
      split,
    ).forEach((g, n, all) => {
      if (g.hidden) return;
      const show = all.length === 1 ? null : g.show;
      const key = mover.p.key === undefined ? undefined : all.length === 1 ? mover.p.key : `${mover.p.key}-${n}`;
      const part = named(travel.copy(show, g.look, key), mover);
      out.push({
        p: part,
        i: mover.i + n / 1000,
        box: boxOf(part.at, part.footprint, part.height),
        fixed: false,
        depth: g.depth,
        // a copy without a key of its own is named after its part and its place, so it survives re-sorting
        name: `${mover.name}@${n}`,
        after: g.after,
        before: [...g.before],
        own: g.before,
        mover: mover.i,
        swept: g.swept,
        show,
        joined: g.joined,
        fresh: g.fresh,
        beside: partners.reduce(
          (b, o) => ((b[o.i] = place.has(o.i) ? g.beside[place.get(o.i)!] : 0), b),
          new Int8Array(flat.length).fill(STRANGER),
        ),
        met: g.met,
        place,
      });
    });
    return out;
  };
  // Two copies of different movers. Partners keep time: two of their copies shown at the same moment are ordered as
  // they stand then, when both say so (a copy that never overlaps the other says 0). Other movers keep their own
  // time, so their order cannot follow it: their copies are ordered only where one sweeps through space wholly
  // behind or below the other's, which then holds whenever both are shown. A copy is cut wherever it passes from
  // one side of another mover's route to another, so that it does.
  const byMover = new Map(movers.map((m) => [m.i, m]));
  const order = (A: Node, B: Node): -1 | 0 | 1 | null => {
    const [a, b] = [byMover.get(A.mover!)!, byMover.get(B.mover!)!];
    // movers held by different objects: where the spaces their copies sweep say, whenever each stopped
    if (loosely(a, b)) {
      const r = relate(A.swept!, B.swept!);
      if (r !== null) return r;
    }
    // partners' copies for where they stand still (held, before they have run; running, with motion reduced), as they
    // stand then
    if (A.fresh && B.fresh) {
      if (apart(a, b) || standApart(a, b)) {
        const [p, q] = [freshBox(a), freshBox(b)];
        const r = p && q ? relate(p, q) : 0;
        if (r === null) return centreDepth(p!) <= centreDepth(q!) ? -1 : 1;
        if (r) return r;
      }
    }
    const mine = A.beside![B.mover!];
    if (mine === STRANGER) return relate(A.swept!, B.swept!);
    if (!mine) return 0;
    const theirs = B.beside![A.mover!];
    if (mine !== -(theirs === STRANGER ? 0 : theirs)) return 0;
    // (ordered where each overlapped the other while both were shown, not wherever both are shown: one copy's moments
    // with a partner, widened by a sample, can run a little into the next copy of the partner's, which never met it)
    const met = (C: Node, D: Node) => C.met?.[C.place?.get(D.mover!) ?? -1] ?? C.show!;
    return together(met(A, B), met(B, A), shiftOf(a, b)) ? (mine as Beside) : 0;
  };
  // Partners' copies run on through moments they do not meet, so a cart keeps a few copies however long its convoy.
  // But a convoy is a loop: each cart in front of the one behind it, at one moment or another. Where its copies'
  // orders close a loop that no one drawing can keep, the partners are followed exactly instead, cut at every change.
  const groups: Node[][] = [];
  for (const m of movers) {
    const theirs = groups.find((g) => partnersOf(m).includes(g[0]));
    if (theirs) theirs.push(m);
    else groups.push([m]);
  }
  // the joined copies to give as the copies they join, by mover and by the walk that made them
  const splits = new Map<string, Set<number>>();
  const splitOf = (m: Node, walk: number) => splits.get(`${m.i} ${walk}`) ?? null;
  // (a mover's copies, kept until it is asked for others)
  const walked = new Map<string, Node[]>();
  const copiesFor = (m: Node, walk: number) => {
    const split = splitOf(m, walk);
    const id = `${m.i} ${walk} ${split ? [...split].join(",") : ""} ${pins.get(m.i) ?? ""}`;
    let mine = walked.get(id);
    const { exact, all } = WALKS[walk];
    if (!mine) walked.set(id, (mine = copiesOf(m, exact, all, split)));
    for (const c of mine) c.walk = walk;
    return mine;
  };
  // The first walk whose copies keep one order, else the last. (Where no chain has more than its leader, cut at a
  // chain's leader's jumps is cut at every member's: only the walks that cut at all are taken.)
  const copiesOfGroup = (members: Node[]) => {
    const chained = members.some((m) => chain.has(m.i) && chain.get(m.i) !== m.i);
    const ways = WALKS.flatMap((w, k) => (chained || w.all ? [k] : []));
    let mine: Node[] = [];
    for (const walk of ways) {
      mine = members.flatMap((m) => copiesFor(m, walk));
      if (members.length < 2 || !looped(mine, order)) break;
    }
    return mine;
  };
  const made = groups.map(copiesOfGroup);
  // With motion reduced, each partner that runs shows the copy for where it stands (its `still`). Where two that stand
  // apart otherwise than their clocks put them would be drawn there out of the order they stand in, each is pinned
  // where it stands, and the group is walked again (until none is).
  const standing = (m: Node, mine: Node[]) => {
    const f = standOf(m);
    return mine.find(
      (c) => c.mover === m.i && (!c.show || c.show.some(([a, b]) => f >= a - EPS && (f < b - EPS || b >= 1 - EPS))),
    );
  };
  made.forEach((_, g) => {
    const members = groups[g];
    for (let changed = true; changed && members.length > 1;) {
      changed = false;
      for (let x = 0; x < members.length; x++)
        for (let y = x + 1; y < members.length; y++) {
          const [a, b] = [members[x], members[y]];
          if ((pins.has(a.i) && pins.has(b.i)) || !standApart(a, b)) continue;
          const [A, B] = [standing(a, made[g]), standing(b, made[g])];
          // (two that stand in each other's space have no order to keep)
          const want = relate(freshBox(a)!, freshBox(b)!);
          if (!A || !B || !want || order(A, B) === want) continue;
          for (const m of [a, b]) if (!pins.has(m.i)) pins.set(m.i, standOf(m));
          changed = true;
        }
      if (changed) made[g] = copiesOfGroup(members);
    }
  });
  // A joined copy is drawn after the objects any of its moments is drawn after, and before those any is drawn before:
  // through the other movers' copies, those orders can close a loop that its moments apart would not. Each joined
  // copy in such a loop is given as the copies it joins, until none is.
  for (let round = 0; ; round++) {
    copies.splice(0, copies.length, ...made.flat());
    for (const c of copies) c.before = [...c.own!];
    for (let a = 0; a < copies.length; a++)
      for (let b = a + 1; b < copies.length; b++) {
        const A = copies[a],
          B = copies[b];
        if (A.mover === B.mover) continue;
        const r = order(A, B);
        if (r === -1) A.before!.push(objects.length + b);
        else if (r === 1) B.before!.push(objects.length + a);
      }
    if (!copies.some((c) => c.joined !== undefined)) break;
    const looping = loopsOf(objects.length, objectOrder(), copies).filter((k) => copies[k].joined !== undefined);
    if (!looping.length) break;
    const again = new Set<number>();
    for (const k of looping) {
      const c = copies[k],
        mover = byMover.get(c.mover!)!;
      const id = `${mover.i} ${c.walk ?? 0}`;
      if (!splits.has(id)) splits.set(id, new Set());
      // after a few rounds, every joined copy of a mover still in a loop
      if (round < 3) splits.get(id)!.add(c.joined!);
      else for (const d of copies) if (d.mover === mover.i && d.joined !== undefined) splits.get(id)!.add(d.joined);
      again.add(groups.findIndex((g) => g.includes(mover)));
    }
    for (const g of again) made[g] = copiesOfGroup(groups[g]);
  }
  // a copy's moments while it is shown, for placing an outline against it: a mover that passes behind a chosen part
  // and then before it (a belt round it) is weighed where it is, not by the space it sweeps; and with motion reduced,
  // where it stands for good
  const momentsOf = (c: Node): Moment[] => {
    const travel = travels.get(c.mover!)!;
    const shown = (f: number) => !c.show || c.show.some(([a, b]) => f >= a - EPS && (f < b - EPS || b >= 1 - EPS));
    const out: Moment[] = [];
    for (let n = 0; n < OUTLINE_SAMPLES; n++) {
      const f = (n + 0.5) / OUTLINE_SAMPLES;
      const pose = shown(f) && travel.pose(f);
      if (pose && !pose.hidden) out.push({ box: poseInto(pose, scratch()), weight: 1 / OUTLINE_SAMPLES });
    }
    const m = byMover.get(c.mover!);
    if (m && clocks.get(m.i) && shown(standOf(m))) {
      const box = freshBox(m);
      if (box) out.push({ box, weight: 1 });
    }
    return out;
  };
  return [...below, ...placeOutlines(orderObjects([...objects, ...copies]), outlines, momentsOf), ...above];
}

/** A moment of a copy, for placing an outline against it: where it stands then, and how much that moment counts. */
interface Moment {
  box: IsoBox;
  weight: number;
}
/** How many moments of a copy's cycle an outline is weighed against. */
const OUTLINE_SAMPLES = 48;

const near = (a: number, b: number) => a === b || Math.abs(a - b) < 1e-6;

/**
 * Where a chosen part's `outline` is drawn against `other`: 1 = over it (after it), -1 = under it (before it), 0 =
 * either. By the outline's box against `box` (the other's, or for a copy, where it stands at one moment, by default the
 * space it sweeps while shown); where that shares space with the other, as its `body` is; where that does too, by their
 * centres, the outline's a hair beyond its body's.
 */
function outlineSide(outline: Node, body: Node, other: Node, box: IsoBox = other.swept ?? other.box): -1 | 0 | 1 {
  if (other.fixed) return byDepth(outline, other) <= 0 ? -1 : 1;
  const r = relate(outline.box, box);
  if (r !== null) return r;
  const s = relate(body.box, box);
  if (s !== null) return s;
  const depth = other.swept ? centreDepth(box) : other.depth;
  return (outline.depth - depth || outline.i - other.i) <= 0 ? -1 : 1;
}

/**
 * The drawing order with each chosen part's outline put in, as the weakest of orders: every two parts that can cover
 * each other on screen keep the order they have without it, so choosing a part changes nothing else in the picture.
 * Within that, the outline is drawn over everything round it that its box puts behind it and under everything in front
 * (weighed by how much of the band round its frame each covers; a copy moment by moment while it is shown, as it can be
 * behind the outline for part of its trip and in front of it for the rest). Its body, which it runs round clear of on
 * screen, is not weighed. Where those sides cannot all be kept (a belt beside the body, a crane's trolley over the belt
 * behind it: one part that must be drawn over the outline comes, through what overlaps what, before one that must be
 * drawn under it), the sides weighing least in all are given up, so the outline is what is drawn wrong, never a belt's
 * crate (`outlineSides`). The outline goes where the least of what crosses it is drawn on the wrong side, the nearest
 * such place just after its body; then each part on the wrong side of it crosses over, taking along what it may not
 * pass (a walkway its legs, a raised belt its stilts), and nothing else moves.
 */
function placeOutlines(drawn: Node[], outlines: Map<Node, Node>, momentsOf: (copy: Node) => Moment[]): Node[] {
  let out = drawn;
  for (const [outline, body] of outlines) {
    const n = out.length;
    // the box it frames: the outline's grown back by chosenOutline's 0.12, so what lies between the two on screen is
    // the band the outline is drawn in
    const { min, max } = outline.box;
    const frame: IsoBox = {
      min: [min[0] + 0.12, min[1] + 0.12, min[2]],
      max: [max[0] - 0.12, max[1] - 0.12, max[2] - 0.12],
    };
    const band = (b: IsoBox) => {
      const w = overlapArea(outline.box, b) - overlapArea(frame, b);
      return w > 1e-9 ? w : 0;
    };
    const boxes = out.map((o) => o.swept ?? o.box);
    // how much each would be drawn wrong with the outline under it (over: it should be drawn over it) and over it: a
    // still part by its box, a copy moment by moment while it is shown
    const over = new Float64Array(n),
      under = new Float64Array(n);
    out.forEach((o, k) => {
      if (o === body || !overlapOnScreen(outline.box, boxes[k])) return;
      const moments = o.mover === undefined || o.fixed ? [{ box: boxes[k], weight: 1 }] : momentsOf(o);
      for (const { box, weight } of moments) {
        const w = band(box) * weight;
        if (!w) continue;
        const side = outlineSide(outline, body, o, box);
        if (side > 0) over[k] += w;
        else if (side < 0) under[k] += w;
      }
    });
    // cost[p]: the weight drawn wrong with the outline put before out[p] (over one after it, under one before it)
    const cost = new Float64Array(n + 1);
    for (let k = 0; k < n; k++) cost[0] += over[k];
    for (let p = 1; p <= n; p++) cost[p] = cost[p - 1] - over[p - 1] + under[p - 1];
    const home = out.indexOf(body) + 1 || n;
    let place = home;
    for (let d = 1; d <= n; d++)
      for (const p of [home + d, home - d]) if (p >= 0 && p <= n && cost[p] < cost[place] - 1e-9) place = p;
    const ahead = outlineSides(boxes, over, under, place);
    out = [...out.filter((_, k) => ahead[k]), outline, ...out.filter((_, k) => !ahead[k])];
  }
  return out;
}

/**
 * Which of `boxes` (in drawing order) are drawn before an outline put in among them at `place`. `over[k]` is how much
 * `k` is drawn wrong with the outline under it (it belongs under the outline: a back part), `under[k]` with the outline
 * over it (a front part). Two that overlap on screen keep their order, so a back part after the place crosses before the
 * outline with everything between that it cannot pass, and a front part before the place crosses after it the same way.
 * Where a front part reaches a back part after it through what overlaps what, the two cannot both be on their side; of
 * every such pair one gives way, those that weigh least in all (`leastCut`): the outline is on the right side of every
 * neighbour wherever an order can put it there. Only the stretch from the first front part that comes too early, or
 * before a back part, to the place or the last back part is walked.
 */
function outlineSides(boxes: IsoBox[], over: Float64Array, under: Float64Array, place: number): boolean[] {
  const n = boxes.length;
  const ahead = boxes.map((_, k) => k < place);
  // the neighbours with a side: drawn under the outline (`back`) or over it (`front`), and by how much
  const back: number[] = [],
    front: number[] = [];
  const weight = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    weight[k] = Math.abs(over[k] - under[k]);
    if (over[k] > under[k] + 1e-9) back.push(k);
    else if (under[k] > over[k] + 1e-9) front.push(k);
  }
  // all already on their side: the usual case, nothing walked
  if (!back.some((k) => k >= place) && !front.some((k) => k < place)) return ahead;
  const lastBack = back.length ? back[back.length - 1] : -1;
  // Walked once from the first front part to be walked: which of them reach each part through what overlaps what on
  // screen, after them (a bit each). Those before the place are what a front part takes along; the back parts they
  // reach are what it holds back (a back part after it that it reaches must then be drawn after the outline too).
  const walked = front.filter((k) => k < place || k < lastBack);
  const words = (walked.length + 31) >> 5;
  // the bits of each part from `at(m)`: which of the walked fronts reach it
  const bits = new Uint32Array(n * words);
  const at = (m: number) => m * words;
  const has = (m: number, s: number) => (bits[at(m) + (s >> 5)] & (1 << (s & 31))) !== 0;
  const reached: number[] = [];
  for (let m = walked.length ? walked[0] : n, s = 0; m <= Math.max(place - 1, lastBack); m++) {
    let mine = false;
    if (walked[s] === m) ((bits[at(m) + (s >> 5)] |= 1 << (s & 31)), (mine = true), s++);
    for (const r of reached) {
      // (one whose fronts this already has needs no test)
      let more = false;
      for (let w = 0; w < words && !more; w++) more = (bits[at(r) + w] & ~bits[at(m) + w]) !== 0;
      if (!more || !overlapOnScreen(boxes[r], boxes[m])) continue;
      for (let w = 0; w < words; w++) bits[at(m) + w] |= bits[at(r) + w];
      mine = true;
    }
    if (mine) reached.push(m);
  }
  const fronts = (m: number) => walked.filter((_, s) => has(m, s));
  const clash = new Map<number, number[]>();
  for (const m of back) for (const k of fronts(m)) (clash.get(k) ?? clash.set(k, []).get(k)!).push(m);
  const lost = clash.size ? leastCut(clash, weight) : new Set<number>();
  // a front part before the place crosses after the outline with all it reaches before it
  const kept = walked.map((k) => k < place && !lost.has(k));
  for (const m of reached) if (m < place && walked.some((_, s) => kept[s] && has(m, s))) ahead[m] = false;
  // a back part after it crosses before it with all that reaches it from after the place: walked back from the last
  const behind = back.filter((k) => k >= place && !lost.has(k));
  if (behind.length) {
    const taken: number[] = [];
    for (let m = behind[behind.length - 1], s = behind.length - 1; m >= place; m--) {
      const mine = behind[s] === m ? (s--, true) : taken.some((r) => overlapOnScreen(boxes[r], boxes[m]));
      if (mine) (taken.push(m), (ahead[m] = true));
    }
  }
  return ahead;
}

/**
 * The lightest set of parts to give way so that no two in `clash` (each front part, the back parts it holds back) both
 * keep their side: a least weighted cover of the clashes, by the most that can flow from a source through the front
 * parts (each as much as it weighs) and the back parts (each as much as it weighs) to a sink. Where it is cut, a front
 * part cut off from the source gives way, and a back part still reached from it.
 */
function leastCut(clash: Map<number, number[]>, weight: Float64Array): Set<number> {
  const parts = [...new Set([...clash].flatMap(([k, ms]) => [k, ...ms]))];
  // nodes: 0 the source, 1 the sink, then the parts; edges in pairs, each with its way back
  const node = new Map(parts.map((k, a) => [k, 2 + a]));
  const size = 2 + parts.length;
  const to: number[] = [],
    room: number[] = [],
    out: number[][] = Array.from({ length: size }, () => []);
  const edge = (a: number, b: number, c: number) => {
    (out[a].push(to.length), to.push(b), room.push(c));
    (out[b].push(to.length), to.push(a), room.push(0));
  };
  for (const [k, ms] of clash) {
    edge(0, node.get(k)!, weight[k]);
    for (const m of ms) edge(node.get(k)!, node.get(m)!, Infinity);
  }
  for (const m of new Set([...clash.values()].flat())) edge(node.get(m)!, 1, weight[m]);
  // the shortest path with room left from the source, by the edge into each node (-1: not reached)
  const paths = () => {
    const via = new Array<number>(size).fill(-1);
    via[0] = -2;
    const queue = [0];
    for (let q = 0; q < queue.length && via[1] === -1; q++)
      for (const e of out[queue[q]])
        if (via[to[e]] === -1 && room[e] > 1e-12) {
          via[to[e]] = e;
          queue.push(to[e]);
        }
    return via;
  };
  for (let via = paths(); via[1] !== -1; via = paths()) {
    let most = Infinity;
    for (let v = 1; v !== 0; v = to[via[v] ^ 1]) most = Math.min(most, room[via[v]]);
    for (let v = 1; v !== 0; v = to[via[v] ^ 1]) ((room[via[v]] -= most), (room[via[v] ^ 1] += most));
  }
  const reached = paths();
  const lost = new Set<number>();
  for (const [k, ms] of clash) {
    if (reached[node.get(k)!] === -1) lost.add(k);
    for (const m of ms) if (reached[node.get(m)!] !== -1) lost.add(m);
  }
  return lost;
}

/** The order a scene will draw these parts in, back to front. Useful for testing a part you wrote. */
export function drawOrder(parts: IsoChild[]): IsoPart[] {
  return sortParts(parts).map((s) => s.p);
}

function renderParts(parts: IsoChild[], ctx: IsoCtx) {
  return sortParts(parts).map(({ p, name }) => {
    const node = p.render(ctx);
    // prefixes keep a caller's key apart from the generated ones
    node.key = p.key !== undefined ? `k:${p.key}` : `p:${name}`;
    return node;
  });
}

export interface IsoGroupProps {
  /** World position of the group's origin. Parts inside are positioned relative to it. */
  at?: Vec3;
  /**
   * Footprint [w, d] used to depth-sort the group as one object among its siblings. Leave it out and the group is
   * sorted by the box round its parts.
   */
  size?: [number, number];
  /** How far the group reaches up from `at`, for sorting against things above or below it. Default: its tallest part. */
  height?: number;
  /**
   * Fix the draw order by hand: a number compared with the middle (x + y + z) of every other object's box, higher
   * drawn in front. Leave it out and the scene sorts by boxes, which is right unless parts intersect.
   */
  depth?: number;
  key?: string;
}

/**
 * Move a set of parts together and sort them as one unit. This is how you build your own machines. Labels, painted
 * areas and pipes on the floor in it still draw in their own layers (a label over everything, a zone under it), moved with it.
 * In a group that stands on something (an `at` above 0), what is painted on its floor (zones, pipes, a drone's mark, an
 * arm's ring, a route's track) is drawn on that instead, under whatever stands on it.
 * Props first, then the list of parts, placed in the group's own space: `isoGroup({ at: [6, 2, 0], key: "reactor" },
 * [isoBox({ size: [2, 2, 0.3] }), isoBox({ at: [0.5, 0.5, 0.3], size: [1, 1, 1.4], tone: "info" })])`.
 */
export function isoGroup({ at = [0, 0, 0], size, height, depth, key }: IsoGroupProps, parts: IsoChild[]): IsoPart {
  checkPoint("isoGroup", "at", at);
  if (size !== undefined) checkNumbers("isoGroup", "size", size, 2, { min: 0, names: "[w, d]" });
  if (height !== undefined) checkNumber("isoGroup", "height", height);
  // one part given where the list goes: it would otherwise fail inside, with a TypeError that names neither
  if (!Array.isArray(parts))
    throw new Error(
      `isoGroup: \`parts\` must be a list of parts, after the props: isoGroup({ … }, [part, …]) (got ${
        parts === undefined ? "none" : parts && typeof parts === "object" ? "one part" : String(parts)
      })`,
    );
  const all = flatten(parts).filter((p): p is IsoPart => !!p);
  const shift = (ctx: IsoCtx): IsoCtx => ({ ...ctx, offset: add(ctx.offset, at) });
  // a part drawn beside the group's siblings, moved with it (flatten has already brought each child's own `apart`
  // parts into the list, so it keeps none). A key of its own is made the group's: two of one machine in a scene would
  // otherwise give two labels one key
  const moved = (p: IsoPart, own = true): IsoPart => {
    const out: IsoPart = {
      ...p,
      key: !own || p.key === undefined ? p.key : `${key ?? at.join(",")}/${p.key}`,
      at: add(p.at, at),
      render: (ctx) => p.render(shift(ctx)),
      screen: p.screen && ((ctx) => p.screen!(shift(ctx))),
      apart: undefined,
    };
    // (moved, a marking keeps the floor it covers, for a group round this one that stands on something)
    const area = groundAreas.get(p);
    if (area) groundAreas.set(out, { at: add(area.at, at), footprint: area.footprint });
    return out;
  };
  const travels = (p: IsoPart) => p.layer === 0 && !!p.travel && p.depth === undefined;
  const objects = all.filter((p) => p.layer === 0 && !travels(p)).map(bare);
  // what the group is sorted by: what it was given, or the box round its parts (but a chosen part's outline, which
  // orders nothing: the group is sorted as if it were not chosen)
  const framed = objects.filter((p) => !sortsAs.get(p));
  let round = framed
    .map((p) => boxOf(p.at, p.footprint, p.height))
    .reduce<IsoBox | null>((b, p) => (b ? union(b, p) : p), null);
  // A part that travels and never enters that box (a cart doing its rounds about a machine) is sorted by the scene
  // with the group's siblings, as a mover: it goes in front of a building and behind it as it would outside a group.
  // One that does (a belt's crates, an arm's load) stays in the group, and the group's box grows to hold its route.
  // Where a roamer comes into that box all the same (another member's route grew it, or the group was given a `size`),
  // it is ordered by what the group draws there (`groupBoxes`), not by the group's centre.
  const roamers: IsoPart[] = [];
  const still = round;
  for (const p of all.filter(travels)) {
    if (!still || !entersBox(p.travel!, still)) {
      const t = p.travel!;
      roamers.push({
        ...moved(p),
        travel: {
          ...t,
          pose: (f) => {
            const pose = t.pose(f);
            return { ...pose, at: add(pose.at, at) };
          },
          copy: (show, look, copyKey, laps) => moved(t.copy(show, look, copyKey, laps), false),
        },
      });
      continue;
    }
    objects.push(bare(p));
    const swept = travelBox(p.travel!);
    if (swept) round = union(round!, swept);
  }
  // What it paints on its floor (a zone, a pipe, a drone's mark, an arm's ring, a route's track), when the group stands
  // on something: in the ground layers it would be painted under what the group stands on. It is drawn on its top
  // instead, as one flat part sorted with the objects, the markings in it in the order the floor's own are drawn in.
  // With a `depth`, still before the group. (Its floor, a slab, stays the floor.)
  const marks = at[2] !== 0 ? all.filter((p) => p.layer < 0 && p.layer > -2) : [];
  const painted = marks.length ? groundOf(marks, at, depth, key) : null;
  const layered = [
    ...(painted ? [painted] : []),
    ...all.filter((p) => p.layer !== 0 && !marks.includes(p)).map((p) => moved(p)),
    ...roamers,
  ];
  const top = height ?? (round && Number.isFinite(round.max[2]) ? round.max[2] : undefined);
  const corner: Vec3 = size || !round ? at : add(at, round.min);
  const moveBox = (b: IsoBox): IsoBox => ({ min: add(b.min, at), max: add(b.max, at) });
  const inner = objects
    .filter((p) => !sortsAs.get(p))
    .flatMap((p): Inner[] => {
      if (p.travel) {
        const sweep = travelBox(p.travel);
        return sweep ? [{ travel: p.travel, shift: at, sweep: moveBox(sweep) }] : [];
      }
      return (groupBoxes.get(p) ?? [boxOf(p.at, p.footprint, p.height)]).map((b) =>
        isMover(b) ? { ...b, shift: add(b.shift, at), sweep: moveBox(b.sweep) } : moveBox(b),
      );
    });
  const group: IsoPart = {
    at: corner,
    footprint: size ?? (round ? [round.max[0] - round.min[0], round.max[1] - round.min[1]] : [0, 0]),
    height: top === undefined ? undefined : top - (corner[2] - at[2]),
    layer: 0,
    depth,
    key,
    render: (ctx) => h("g", null, renderParts(objects, shift(ctx))),
    screen: (ctx) => screenOf(objects, shift(ctx)) ?? [Infinity, Infinity, -Infinity, -Infinity],
    apart: layered.length ? layered : undefined,
  };
  groupBoxes.set(group, inner);
  return group;
}

/**
 * A raised group's ground markings (in its own space) as one flat part on what it stands on: over that, under whatever
 * stands on it, sorted by the floor they cover together. With a `depth`, still drawn before the group (see `depthUnder`).
 */
function groundOf(marks: IsoPart[], at: Vec3, depth: number | undefined, key: string | undefined): IsoPart {
  const own = marks.map(bare);
  const area = marks
    .map((p) => {
      const a = groundAreas.get(p) ?? p;
      return boxOf([a.at[0], a.at[1], p.at[2]], a.footprint, 0);
    })
    .reduce(union);
  const shift = (ctx: IsoCtx): IsoCtx => ({ ...ctx, offset: add(ctx.offset, at) });
  const footprint: [number, number] = [area.max[0] - area.min[0], area.max[1] - area.min[1]];
  const box = { at: add(at, area.min), footprint };
  return {
    ...box,
    height: 0,
    layer: 0,
    depth: depthUnder(box, depth),
    key: key && `${key}-ground`,
    render: (ctx) => h("g", null, renderParts(own, shift(ctx))),
    screen: (ctx) => screenOf(own, shift(ctx)) ?? [Infinity, Infinity, -Infinity, -Infinity],
  };
}

const TONES: Tone[] = ["neutral", "signal", "info", "ok", "warn", "fail"];

function scenePatterns(pid: string) {
  return h(
    "defs",
    null,
    TONES.map((tone) => {
      const color = tone === "neutral" ? "var(--color-ink-2)" : TONE_VAR[tone];
      const line = { stroke: color, "stroke-width": 1 };
      const diag = { patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" };
      return [
        h(
          "pattern",
          { id: `${pid}-hatch-${tone}`, width: 5, height: 5, ...diag },
          h("line", { x1: 0, y1: 0, x2: 0, y2: 5, ...line }),
        ),
        h(
          "pattern",
          { id: `${pid}-dense-${tone}`, width: 3, height: 3, ...diag },
          h("line", { x1: 0, y1: 0, x2: 0, y2: 3, ...line }),
        ),
        h(
          "pattern",
          { id: `${pid}-cross-${tone}`, width: 5, height: 5, ...diag },
          h("line", { x1: 0, y1: 0, x2: 0, y2: 5, ...line }),
          h("line", { x1: 0, y1: 0, x2: 5, y2: 0, ...line }),
        ),
        h(
          "pattern",
          { id: `${pid}-dots-${tone}`, width: 6, height: 6, patternUnits: "userSpaceOnUse" },
          h("circle", { cx: 3, cy: 3, r: 0.9, fill: color }),
        ),
      ];
    }),
  );
}

export interface IsoSceneProps {
  /**
   * World bounds to frame at least: [width along x, depth along y, height along z]. The frame grows to hold every part
   * (a tall tower, a drone's route, a label), so nothing is cut off; parts inside it leave it as it is.
   */
  extent: Vec3;
  /** The parts to draw, in any order: the scene depth-sorts them. Falsy entries are skipped; nested lists are flattened. */
  parts: IsoChild[];
  /** Pixels per world unit. Default 32. With `fit`, how large labels are against the machines. */
  unit?: number;
  /** Extra screen-space margin in px. */
  padding?: number;
  /**
   * Accessible description of what the scene shows. Required, and not blank (isoScene throws): the drawing itself is
   * not readable by assistive tech.
   */
  label: string;
  /** Fill the container's width at any size, growing as well as shrinking; labels scale with the drawing. */
  fit?: boolean;
  /**
   * Some parts select something (`selectButton`): the scene is a group of those buttons, named by `label`, and the
   * rest of the drawing is hidden from assistive technology. Set by the shell when `onSelect` is passed; the shell's
   * `attachSelect` makes the group one stop for the keyboard, moved through with the arrow keys.
   */
  selectable?: boolean;
  class?: string;
}

/** Whether a drawn part holds something the keyboard reaches. */
const reachable = (node: VNode): boolean =>
  "tabindex" in node.attrs ||
  (node.tag === "a" && "href" in node.attrs) ||
  node.children.some((c) => typeof c !== "string" && reachable(c));

/**
 * The canvas for isometric parts. Give it the world bounds to frame and a list of parts; it works out the
 * viewBox (grown to hold any part past those bounds), supplies the textures and depth-sorts. `id` must be unique in the document (shells pass one).
 */
export function isoScene(
  { extent, parts, unit = 32, padding = 16, label, fit, selectable, class: className }: IsoSceneProps,
  id: string,
): VNode {
  checkNumbers("isoScene", "extent", extent, 3, { min: 0, names: "[w, d, h]" });
  checkNumber("isoScene", "unit", unit, 0, true);
  checkNumber("isoScene", "padding", padding);
  checkName("isoScene", "label", label);
  const [w, d, hgt] = extent;
  const pid = id.replace(/[^a-zA-Z0-9_-]/g, "");
  const ctx: IsoCtx = { unit, pid, offset: [0, 0, 0] };
  // the world extent, widened to hold every part (a tall one, a mover's route, a label), with the same margin all round
  const drawn = screenOf(parts, ctx);
  const minX = Math.min(-d * ISO_COS * unit, drawn ? drawn[0] : Infinity) - padding;
  const maxX = Math.max(w * ISO_COS * unit, drawn ? drawn[2] : -Infinity) + padding;
  const minY = Math.min(-hgt * unit, drawn ? drawn[1] : Infinity) - padding;
  const maxY = Math.max((w + d) * ISO_SIN * unit, drawn ? drawn[3] : -Infinity) + padding;
  return h(
    "svg",
    {
      role: selectable ? "group" : "img",
      "aria-label": label,
      viewBox: `${minX.toFixed(1)} ${minY.toFixed(1)} ${(maxX - minX).toFixed(1)} ${(maxY - minY).toFixed(1)}`,
      // the natural size, shrinking to fit; or as wide as the container, with the height that keeps the shape
      width: fit ? undefined : Math.round(maxX - minX),
      class: `${fit ? "block h-auto w-full" : "block h-auto max-w-full"} text-ink${className ? ` ${className}` : ""}`,
      "stroke-linejoin": "round",
      "stroke-linecap": "round",
    },
    scenePatterns(pid),
    selectable
      ? renderParts(parts, ctx).map((node) =>
          reachable(node) ? node : { ...node, attrs: { ...node.attrs, "aria-hidden": "true" } },
        )
      : renderParts(parts, ctx),
  );
}
