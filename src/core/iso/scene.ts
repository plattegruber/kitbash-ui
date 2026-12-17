import { TONE_VAR, type Tone } from "../status";
import { h, type VNode } from "../vnode";
import { ISO_COS, ISO_SIN, add, type Vec3 } from "./projection";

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
  /** -2 = floor, -1.5 = painted areas, -1 = ground markings, 0 = objects, 1 = overlay (labels). */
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
   * next.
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
   * paused somewhere in its cycle (a stopped belt's crates), where is not known; it keeps time only with the movers
   * that give the same object, which paused with it.
   */
  clock?: { seconds: number; delay: number; held?: object };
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

/**
 * Whether two boxes can cover each other on screen. A box projects to a hexagon whose edges run along the three
 * axes, so two of them are apart exactly when they are apart along x − y, z − y or z − x.
 */
function overlapOnScreen(a: IsoBox, b: IsoBox): boolean {
  const apart = (lo1: number, hi1: number, lo2: number, hi2: number) => hi1 <= lo2 + EPS || hi2 <= lo1 + EPS;
  if (apart(a.min[0] - a.max[1], a.max[0] - a.min[1], b.min[0] - b.max[1], b.max[0] - b.min[1])) return false;
  if (apart(a.min[2] - a.max[1], a.max[2] - a.min[1], b.min[2] - b.max[1], b.max[2] - b.min[1])) return false;
  if (apart(a.min[2] - a.max[0], a.max[2] - a.min[0], b.min[2] - b.max[0], b.max[2] - b.min[0])) return false;
  return true;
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
  /** For a copy: its order against each partner of its part, by the partner's index in `flat`. */
  beside?: Map<number, -1 | 0 | 1>;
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
}

/** How many samples of a cycle to take when following a travelling part; boundaries are then found by bisection. */
const SAMPLES = 360;
/** How close to the moment it changes, as a fraction of the cycle, a stretch is cut: a cut is written to 1e-5. */
const CUT = 2e-7;
/** The most laps of its own a mover is followed over to keep time with one on another clock, and the most in all. */
const MAX_LAPS = 8;
const LAP_BUDGET = 24;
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
  };
}
/** The moments whose poses are kept: every sample, and every sweep sample. */
const GRID = SAMPLES * 2;

const union = (a: IsoBox, b: IsoBox): IsoBox => ({
  min: [Math.min(a.min[0], b.min[0]), Math.min(a.min[1], b.min[1]), Math.min(a.min[2], b.min[2])],
  max: [Math.max(a.max[0], b.max[0]), Math.max(a.max[1], b.max[1]), Math.max(a.max[2], b.max[2])],
});

const poseBox = (travel: IsoTravel, f: number): IsoBox => {
  const pose = travel.pose(Math.min(1, Math.max(0, f)));
  return boxOf(pose.at, [pose.size[0], pose.size[1]], pose.size[2]);
};

/** The boxes a travelling part fills at the samples of its cycle, joined, and the furthest it moves between two. */
function sweepOf(travel: IsoTravel): { box: IsoBox | null; step: number } {
  let box: IsoBox | null = null,
    prev: IsoBox | null = null,
    step = 0;
  for (let n = 0; n <= GRID; n++) {
    const f = n / GRID;
    if (travel.pose(f).hidden) {
      prev = null;
      continue;
    }
    const b = poseBox(travel, f);
    if (prev)
      for (let k = 0; k < 3; k++)
        step = Math.max(step, Math.abs(b.min[k] - prev.min[k]), Math.abs(b.max[k] - prev.max[k]));
    box = box ? union(box, b) : b;
    prev = b;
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

const widen = (b: IsoBox, d: number): IsoBox => ({
  min: [b.min[0] - d, b.min[1] - d, b.min[2] - d],
  max: [b.max[0] + d, b.max[1] + d, b.max[2] + d],
});

/** The furthest a travelling part moves between two samples of its cycle (not counting a jump back to its start). */
function stepOf(travel: IsoTravel): number {
  let step = 0,
    prev: IsoBox | null = null;
  for (let n = 0; n <= SAMPLES; n++) {
    const b = poseBox(travel, n / SAMPLES);
    if (prev)
      for (let k = 0; k < 3; k++)
        step = Math.max(step, Math.abs(b.min[k] - prev.min[k]), Math.abs(b.max[k] - prev.max[k]));
    prev = b;
  }
  return step;
}

/**
 * Where a box stands against the space another mover sweeps: "0" when they cannot overlap on screen, the axis and
 * side along which it lies wholly apart from it, or "n" when they share space. Boxes with the same answer join into a
 * box with that answer too, so a copy made of them can be ordered against every copy of the other mover.
 */
function sideOf(box: IsoBox, space: IsoBox): string {
  if (!overlapOnScreen(box, space)) return "0";
  for (let k = 0; k < 3; k++) {
    if (box.max[k] <= space.min[k] + EPS) return `${k}-`;
    if (box.min[k] >= space.max[k] - EPS) return `${k}+`;
  }
  return "n";
}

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
  /** How many of its own cycles it is followed over, and whether it jumps back at the end of each. */
  own: { laps: number; jumps: boolean } = { laps: 1, jumps: false },
): {
  show: IsoSpan[];
  look: string | undefined;
  after: number[];
  before: number[];
  depth: number;
  swept: IsoBox;
  /** Per partner (by its place in `partners`): 1 = the partner is drawn first, -1 = this one is, 0 = either. */
  beside: Beside[];
  /** Not there then: no copy is drawn. */
  hidden: boolean;
}[] {
  const at = (f: number) => {
    const pose = travel.pose(Math.min(1, Math.max(0, f)));
    const box = boxOf(pose.at, [pose.size[0], pose.size[1]], pose.size[2]);
    const after: number[] = [],
      before: number[] = [];
    const depth = centreDepth(box);
    if (pose.hidden)
      return { look: pose.look, after, before, depth, box, beside: partners.map((): Beside => 0), sig: "hidden" };
    // a partner keeps time with this part: where it is at the same moment
    const beside = partners.map(({ travel: other, shift }): Beside => {
      const g = (((f + shift) % 1) + 1) % 1;
      // a partner that is not there then (an arm's crate before it is picked up) is in no order with it
      if (other.pose(g).hidden) return 0;
      const theirs = poseBox(other, g);
      const r = relate(box, theirs);
      return r === null ? (centreDepth(theirs) <= depth ? 1 : -1) : r;
    });
    near.forEach((k) => {
      const o = objects[k];
      let r: -1 | 0 | 1 | null;
      if (o.fixed) r = o.depth <= depth ? 1 : -1;
      else {
        r = relate(box, o.box);
        if (r === null) r = centreDepth(o.box) <= depth ? 1 : -1;
      }
      if (r === 1) after.push(k);
      else if (r === -1) before.push(k);
    });
    const sides = others.map((o) => (o ? sideOf(box, o) : "0"));
    // a partner that jumps back to its start comes in behind the rest: each stretch lies between two such jumps
    // (a partner followed over several laps of its own jumps back once per lap)
    const laps = partners.map(({ shift, jumps, laps: k = 1 }) => {
      const s = shift - Math.floor(shift);
      return jumps ? Math.floor((f + s) * k) - Math.floor(s * k) : 0;
    });
    // and so does this one: each lap is a stretch of its own
    const lap = own.jumps && own.laps > 1 ? Math.min(own.laps - 1, Math.floor(f * own.laps + 1e-9)) : 0;
    return {
      look: pose.look,
      after,
      before,
      depth,
      box,
      beside,
      sig: `${pose.look ?? ""}|${after.join(",")}|${before.join(",")}|${sides.join(",")}|${laps.join(",")}|${lap}`,
    };
  };
  type Sample = ReturnType<typeof at>;
  // A stretch: its place, the orders against partners it has met so far, and the space it sweeps. A partner it
  // cannot overlap leaves it free, so meeting one does not split it: a convoy stays a few copies per cart.
  interface Stretch {
    from: number;
    to: number;
    s: Sample;
    beside: Beside[];
    swept: IsoBox;
  }
  const stretches: Stretch[] = [];
  const begin = (from: number, s: Sample): Stretch => ({ from, to: 1, s, beside: s.beside, swept: s.box });
  let cur = begin(0, at(0));
  const fit = exact ? (a: Beside[], b: Beside[]) => a.every((v, k) => v === b[k]) : fits;
  const holds = (x: Sample) => x.sig === cur.s.sig && fit(cur.beside, x.beside);
  const take = (x: Sample) => {
    cur.beside = merge(cur.beside, x.beside);
    cur.swept = union(cur.swept, x.box);
  };
  // walk the cycle; where the place changes between two samples, bisect to the moment it changes
  const samples = SAMPLES * own.laps;
  // to well within the precision a cut is written at (a thousandth of a percent of the cycle)
  const halvings = Math.ceil(Math.log2(1 / (samples * CUT)));
  for (let n = 1; n <= samples; n++) {
    const f = n / samples;
    const here = at(f);
    let lo0 = (n - 1) / samples;
    for (let guard = 0; !holds(here) && guard < 8; guard++) {
      let lo = lo0,
        hi = f,
        loS: Sample | null = null,
        hiS = here;
      for (let k = 0; k < halvings; k++) {
        const mid = (lo + hi) / 2,
          s = at(mid);
        if (holds(s)) [lo, loS] = [mid, s];
        else [hi, hiS] = [mid, s];
      }
      // each side of the cut, as far as it goes
      take(loS ?? at(lo));
      cur.to = hi;
      stretches.push(cur);
      cur = begin(hi, hiS);
      lo0 = hi;
    }
    take(here);
  }
  stretches.push(cur);
  // stretches in one place join into one copy, including across the end of the cycle
  const groups: (ReturnType<typeof followTravel>[number] & { sig: string })[] = [];
  // (a hidden stretch's box is where it would be: only its spans matter)
  for (const st of stretches) {
    if (st.to - st.from < 1e-9) continue;
    const g = groups.find((x) => x.sig === st.s.sig && fit(x.beside, st.beside));
    if (g) {
      g.show.push([st.from, st.to]);
      g.beside = merge(g.beside, st.beside);
      g.swept = union(g.swept, st.swept);
    } else {
      const mid = at((st.from + st.to) / 2);
      groups.push({
        sig: st.s.sig,
        show: [[st.from, st.to]],
        look: st.s.look,
        after: st.s.after,
        before: st.s.before,
        depth: mid.depth,
        swept: st.swept,
        beside: st.beside,
        hidden: st.s.sig === "hidden",
      });
    }
  }
  for (const g of groups) g.show = joinSpans(g.show);
  return groups.map(({ sig: _sig, ...g }) => g);
}

/**
 * Whether a copy shown during `a` and one shown during `b` are ever shown at once, when the second's cycle runs
 * `shift` of a cycle ahead of the first's. Null spans: always shown.
 */
function together(a: IsoSpan[] | null, b: IsoSpan[] | null, shift: number): boolean {
  const all: IsoSpan[] = [[0, 1]];
  // b's spans, in a's time: a moment f of a is moment f + shift of b
  const moved = (b ?? all).flatMap(([s, e]): IsoSpan[] => {
    const lo = s - shift - Math.floor(s - shift),
      len = e - s;
    return lo + len <= 1
      ? [[lo, lo + len]]
      : [
          [lo, 1],
          [0, lo + len - 1],
        ];
  });
  return (a ?? all).some(([s, e]) => moved.some(([p, q]) => Math.min(e, q) - Math.max(s, p) > 1e-9));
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
  // the edges each node waits on that may give way, by the node they come from
  const softFrom = nodes.map((): number[] => []);
  const edge = (first: number, second: number, soft = false) => {
    next[first].push(second);
    waits[second]++;
    if (soft) softFrom[second].push(first);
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
  while (left.size) {
    let pick = -1;
    for (const k of left) if (waits[k] === 0 && (pick < 0 || byDepth(nodes[k], nodes[pick]) < 0)) pick = k;
    // a loop: first let the orders read from a loose part's box give way, at the furthest node that waits on no other
    if (pick < 0)
      for (const k of left) {
        const soft = softFrom[k].filter((f) => left.has(f)).length;
        if (soft && waits[k] === soft && (pick < 0 || byDepth(nodes[k], nodes[pick]) < 0)) pick = k;
      }
    // a cycle (three objects each partly in front of the next) has no right answer: take the furthest
    if (pick < 0) for (const k of left) if (pick < 0 || byDepth(nodes[k], nodes[pick]) < 0) pick = k;
    left.delete(pick);
    out.push(nodes[pick]);
    for (const k of next[pick]) waits[k]--;
  }
  return out;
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

/** Painter's algorithm: lower layers first; within the object layer, back to front. */
function sortParts(parts: IsoChild[]): Node[] {
  const flat: Node[] = slotted(parts).map(({ p, slot }, i) => {
    const box = boxOf(p.at, p.footprint, p.height);
    return { p, i, name: slot, box, fixed: p.depth !== undefined, depth: p.depth ?? centreDepth(box) };
  });
  const still = flat.filter((s) => !s.p.travel || s.p.depth !== undefined);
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
    const root = new Map(live.map((m) => [m.i, m.i]));
    const find = (i: number): number => (root.get(i) === i ? i : find(root.get(i)!));
    live.forEach((a, k) =>
      live.slice(k + 1).forEach((b) => {
        if (overlapOnScreen(sweeps.get(a.i)!, sweeps.get(b.i)!)) root.set(find(a.i), find(b.i));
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
        clocks.map((b) =>
          a === b
            ? 0
            : a.reduce((n, x) => n + b.filter((y) => overlapOnScreen(sweeps.get(x.i)!, sweeps.get(y.i)!)).length, 0),
        ),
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
      const touch = (a: Node, b: Node) => overlapOnScreen(sweeps.get(a.i)!, sweeps.get(b.i)!);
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
  // movers on cycles equally long keep time with each other, so each is followed against the others too
  const clocks = new Map(movers.map((m) => [m.i, travels.get(m.i)!.clock]));
  const partnersOf = (m: Node) => {
    const mine = clocks.get(m.i);
    if (!mine || !(mine.seconds > 0)) return [];
    return movers.filter((o) => {
      const theirs = clocks.get(o.i);
      return o !== m && !!theirs && Math.abs(theirs.seconds - mine.seconds) < 1e-9 && theirs.held === mine.held;
    });
  };
  const shiftOf = (a: Node, b: Node) => (clocks.get(b.i)!.delay - clocks.get(a.i)!.delay) / clocks.get(a.i)!.seconds;
  // Which partners ever meet on screen. Where movers meet one after another in a line (carts on a one-way route), the
  // one in front changes whenever any of them jumps back to its start, so each is cut at the jumps of all of the
  // line; crates along one belt never meet, and are cut at none.
  const meet = (a: Node, b: Node) => {
    const [ta, tb] = [travels.get(a.i)!, travels.get(b.i)!];
    const reach = steps.get(a.i)! + steps.get(b.i)!,
      shift = shiftOf(a, b),
      samples = SAMPLES * laps.get(a.i)!;
    for (let n = 0; n <= samples; n++) {
      const f = n / samples,
        g = (((f + shift) % 1) + 1) % 1;
      if (ta.pose(f).hidden || tb.pose(g).hidden) continue;
      if (overlapOnScreen(widen(poseBox(ta, f), reach), poseBox(tb, g))) return true;
    }
    return false;
  };
  const line = new Map(movers.map((m) => [m.i, m.i]));
  const lineOf = (i: number): number => (line.get(i) === i ? i : lineOf(line.get(i)!));
  movers.forEach((a, k) =>
    movers.slice(k + 1).forEach((b) => {
      if (lineOf(a.i) !== lineOf(b.i) && partnersOf(a).includes(b) && meet(a, b)) line.set(lineOf(a.i), lineOf(b.i));
    }),
  );
  // the objects each mover can ever overlap on screen: it is never ordered against the rest
  const nearOf = (m: Node) => {
    const space = sweeps.get(m.i);
    return objects.flatMap((o, k) => (o.fixed || !space || overlapOnScreen(space, o.box) ? [k] : []));
  };
  const copiesOf = (mover: Node, exact: boolean): Node[] => {
    const travel = travels.get(mover.i)!;
    const partners = partnersOf(mover);
    // a mover whose route never meets this one's on screen is never ordered against it: it is left out of the walk
    const space = sweeps.get(mover.i);
    const meets = (o: Node) => {
      const theirs = sweeps.get(o.i);
      return !space || !theirs || overlapOnScreen(space, theirs);
    };
    const met = partners.filter(meets);
    const out: Node[] = [];
    followTravel(
      travels.get(mover.i)!,
      objects,
      met.map((o) => ({
        travel: travels.get(o.i)!,
        shift: shiftOf(mover, o),
        jumps: jumps.get(o.i)! && lineOf(o.i) === lineOf(mover.i),
        laps: laps.get(o.i),
      })),
      movers.filter((o) => o !== mover && !partners.includes(o) && meets(o)).map((o) => sweeps.get(o.i)!),
      exact,
      nearOf(mover),
      { laps: laps.get(mover.i)!, jumps: jumps.get(mover.i)! },
    ).forEach((g, n, all) => {
      if (g.hidden) return;
      const show = all.length === 1 ? null : g.show;
      const key = mover.p.key === undefined ? undefined : all.length === 1 ? mover.p.key : `${mover.p.key}-${n}`;
      const part = travel.copy(show, g.look, key);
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
        mover: mover.i,
        swept: g.swept,
        show,
        beside: new Map(partners.map((o) => [o.i, met.includes(o) ? g.beside[met.indexOf(o)] : 0])),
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
    if (!A.beside!.has(B.mover!)) return relate(A.swept!, B.swept!);
    const shift = shiftOf(byMover.get(A.mover!)!, byMover.get(B.mover!)!);
    const mine = A.beside!.get(B.mover!)!,
      theirs = B.beside!.get(A.mover!) ?? 0;
    return mine && mine === -theirs && together(A.show!, B.show!, shift) ? mine : 0;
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
  for (const members of groups) {
    let mine = members.flatMap((m) => copiesOf(m, false));
    if (members.length > 1 && looped(mine, order)) mine = members.flatMap((m) => copiesOf(m, true));
    copies.push(...mine);
  }
  for (let a = 0; a < copies.length; a++)
    for (let b = a + 1; b < copies.length; b++) {
      const A = copies[a],
        B = copies[b];
      if (A.mover === B.mover) continue;
      const r = order(A, B);
      if (r === -1) A.before!.push(objects.length + b);
      else if (r === 1) B.before!.push(objects.length + a);
    }
  return [...below, ...orderObjects([...objects, ...copies]), ...above];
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
  depth?: number;
  key?: string;
}

/**
 * Move a set of parts together and sort them as one unit. This is how you build your own machines. Labels, painted
 * areas and pipes on the floor in it still draw in their own layers (a label over everything, a zone under it), moved with it.
 * Props first, then the list of parts, placed in the group's own space: `isoGroup({ at: [6, 2, 0], key: "reactor" },
 * [isoBox({ size: [2, 2, 0.3] }), isoBox({ at: [0.5, 0.5, 0.3], size: [1, 1, 1.4], tone: "info" })])`.
 */
export function isoGroup({ at = [0, 0, 0], size, height, depth, key }: IsoGroupProps, parts: IsoChild[]): IsoPart {
  const all = flatten(parts).filter((p): p is IsoPart => !!p);
  const shift = (ctx: IsoCtx): IsoCtx => ({ ...ctx, offset: add(ctx.offset, at) });
  // flatten has already brought each child's own `apart` parts into the list
  const objects = all.filter((p) => p.layer === 0).map((p) => (p.apart ? { ...p, apart: undefined } : p));
  const layered = all
    .filter((p) => p.layer !== 0)
    .map((p): IsoPart => ({
      ...p,
      // drawn beside the group's siblings now, so a key of its own is made the group's: two of one machine in a
      // scene would otherwise give two labels one key
      key: p.key === undefined ? undefined : `${key ?? at.join(",")}/${p.key}`,
      at: add(p.at, at),
      render: (ctx) => p.render(shift(ctx)),
      screen: p.screen && ((ctx) => p.screen!(shift(ctx))),
    }));
  // what the group is sorted by: what it was given, or the box round its parts
  const round = objects
    .map((p) => boxOf(p.at, p.footprint, p.height))
    .reduce<IsoBox | null>((b, p) => (b ? union(b, p) : p), null);
  const top = height ?? (round && Number.isFinite(round.max[2]) ? round.max[2] : undefined);
  const corner: Vec3 = size || !round ? at : add(at, round.min);
  return {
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
  /** Accessible description of what the scene shows. Required: the drawing itself is not readable by assistive tech. */
  label: string;
  /** Fill the container's width at any size, growing as well as shrinking; labels scale with the drawing. */
  fit?: boolean;
  /**
   * Some parts select something (`selectButton`): the scene is a group of those buttons, named by `label`, and the
   * rest of the drawing is hidden from assistive technology. Set by the shell when `onSelect` is passed.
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
