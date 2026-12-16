import { TONE_VAR, type Tone } from "../status";
import { h, type VNode } from "../vnode";
import { ISO_COS, ISO_SIN, add, type Vec3 } from "./projection";

/** What a part needs in order to draw itself. */
export interface IsoCtx {
  /** Pixels per world unit. */
  unit: number;
  /** Prefix of the scene's texture pattern ids: `url(#${pid}-hatch-signal)`. */
  pid: string;
  /** World offset contributed by enclosing groups. Add it to your own position before projecting. */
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
   * The box this part draws on screen, `[minX, minY, maxX, maxY]` in pixels, when it can reach past the scene's
   * world extent: something drawn at a fixed size whatever the `unit`, such as a label. The scene widens its frame
   * to hold it. Parts drawn in world units leave this out.
   */
  screen?: (ctx: IsoCtx) => ScreenBox;
  /**
   * Parts that come with this one but are sorted on their own: a dock's lamp, a hall's chimney, the labels and
   * painted areas in a group (which then draw in their own layers). The scene adds them to the parts it sorts.
   */
  apart?: IsoPart[];
}

/** Where a travelling part is at one moment: the box it fills, and how it looks (a cart faces the way it drives). */
export interface IsoPose {
  /** Far-bottom corner of the box, in the same space as the part's `at`. */
  at: Vec3;
  /** [w, d, h] of the box. */
  size: Vec3;
  /** Copies are drawn per look as well as per place in the order: a cart driving along x, or along y. */
  look?: string;
}

/** A stretch of a cycle, as fractions 0–1. */
export type IsoSpan = [from: number, to: number];

export interface IsoTravel {
  /** Where the part is at fraction `f` (0–1) of its cycle. */
  pose: (f: number) => IsoPose;
  /**
   * The copy to draw for one stretch: visible only during `show` (null: always, the one copy), looking like `look`.
   * `key` is the copy's key when the part has one; the scene names unkeyed copies itself.
   */
  copy: (show: IsoSpan[] | null, look: string | undefined, key: string | undefined) => IsoPart;
  /**
   * The clock it moves by, while it moves: `seconds` for one cycle, and `delay`, how far into the cycle it is at the
   * page's time 0 (so at time t it is at fraction (t + delay) / seconds of it). Movers whose cycles are equally long
   * are ordered against each other at every moment: two carts on one circuit, a belt's crates.
   */
  clock?: { seconds: number; delay: number };
}

/** A box on screen in pixels: `[minX, minY, maxX, maxY]`. */
export type ScreenBox = [number, number, number, number];

/** The union of the screen boxes of these parts and of the parts in their groups, or null when none has one. */
function screenOf(parts: IsoChild[], ctx: IsoCtx): ScreenBox | null {
  let box: ScreenBox | null = null;
  for (const p of flatten(parts)) {
    const b = p && p.screen?.(ctx);
    if (!b || !b.every(Number.isFinite)) continue;
    box = box ? [Math.min(box[0], b[0]), Math.min(box[1], b[1]), Math.max(box[2], b[2]), Math.max(box[3], b[3])] : b;
  }
  return box;
}

/** What a parts list accepts: a part, a list of parts (flattened), or a falsy value (skipped). */
export type IsoChild = IsoPart | null | undefined | false | IsoChild[];

const flatten = (parts: IsoChild[]): (IsoPart | null | undefined | false)[] =>
  parts.flatMap((p) => (Array.isArray(p) ? flatten(p) : p && p.apart ? [p, ...flatten(p.apart)] : [p]));

/** A box in the world, for sorting: its min and max corners. A part without a height reaches to +∞. */
export interface IsoBox {
  min: Vec3;
  max: Vec3;
}

const boxOf = (at: Vec3, footprint: [number, number], height: number | undefined): IsoBox => ({
  min: at,
  max: [at[0] + footprint[0], at[1] + footprint[1], height === undefined ? Infinity : at[2] + height],
});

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
  /** Identity for a generated copy of a travelling part. */
  name?: string;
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

/** Another travelling part on a cycle as long as this one's, `shift` of a cycle ahead of it. */
interface Partner {
  travel: IsoTravel;
  shift: number;
}

/** How many samples of a cycle to take when following a travelling part; boundaries are then found by bisection. */
const SAMPLES = 360;

/**
 * Follow a travelling part around its cycle against `objects` and split the cycle into stretches in which its
 * place in the order (and its look) stays the same. Returns one entry per distinct place, with its stretches.
 */
function followTravel(
  travel: IsoTravel,
  objects: Node[],
  partners: Partner[] = [],
): {
  show: IsoSpan[];
  look: string | undefined;
  after: number[];
  before: number[];
  depth: number;
  swept: IsoBox;
  /** Per partner (by its place in `partners`): 1 = the partner is drawn first, -1 = this one is, 0 = either. */
  beside: (-1 | 0 | 1)[];
}[] {
  const at = (f: number) => {
    const pose = travel.pose(Math.min(1, Math.max(0, f)));
    const box = boxOf(pose.at, [pose.size[0], pose.size[1]], pose.size[2]);
    const after: number[] = [],
      before: number[] = [];
    const depth = centreDepth(box);
    // a partner keeps time with this part: where it is at the same moment
    const beside = partners.map(({ travel: other, shift }) => {
      const q = other.pose((((f + shift) % 1) + 1) % 1);
      const theirs = boxOf(q.at, [q.size[0], q.size[1]], q.size[2]);
      const r = relate(box, theirs);
      return r === null ? (centreDepth(theirs) <= depth ? 1 : -1) : r;
    });
    objects.forEach((o, k) => {
      let r: -1 | 0 | 1 | null;
      if (o.fixed) r = o.depth <= depth ? 1 : -1;
      else {
        r = relate(box, o.box);
        if (r === null) r = centreDepth(o.box) <= depth ? 1 : -1;
      }
      if (r === 1) after.push(k);
      else if (r === -1) before.push(k);
    });
    return {
      look: pose.look,
      after,
      before,
      depth,
      box,
      beside,
      sig: `${pose.look ?? ""}|${after.join(",")}|${before.join(",")}|${beside.join(",")}`,
    };
  };
  // the space each place sweeps through while it is shown, so two movers can be ordered where their sweeps allow
  const swept = new Map<string, IsoBox>();
  const sweep = (s: ReturnType<typeof at>) => {
    const b = swept.get(s.sig);
    swept.set(
      s.sig,
      b
        ? {
            min: [Math.min(b.min[0], s.box.min[0]), Math.min(b.min[1], s.box.min[1]), Math.min(b.min[2], s.box.min[2])],
            max: [Math.max(b.max[0], s.box.max[0]), Math.max(b.max[1], s.box.max[1]), Math.max(b.max[2], s.box.max[2])],
          }
        : s.box,
    );
  };
  // walk the cycle; where the place changes between two samples, bisect to the moment it changes
  const cuts: number[] = [0];
  let prev = at(0);
  sweep(prev);
  for (let n = 1; n <= SAMPLES; n++) {
    const f = n / SAMPLES;
    const here = at(f);
    if (here.sig !== prev.sig) {
      let lo = (n - 1) / SAMPLES,
        hi = f;
      for (let k = 0; k < 18; k++) {
        const mid = (lo + hi) / 2;
        if (at(mid).sig === prev.sig) lo = mid;
        else hi = mid;
      }
      cuts.push(hi);
      // each side of the cut, as far as it goes
      sweep(at(lo));
      sweep(at(hi));
    }
    sweep(here);
    prev = here;
  }
  cuts.push(1);
  const groups = new Map<string, ReturnType<typeof followTravel>[number]>();
  for (let c = 0; c < cuts.length - 1; c++) {
    const [a, b] = [cuts[c], cuts[c + 1]];
    if (b - a < 1e-9) continue;
    const s = at((a + b) / 2);
    const g = groups.get(s.sig);
    if (g) g.show.push([a, b]);
    else
      groups.set(s.sig, {
        show: [[a, b]],
        look: s.look,
        after: s.after,
        before: s.before,
        depth: s.depth,
        swept: swept.get(s.sig) ?? s.box,
        beside: s.beside,
      });
  }
  // neighbouring stretches of one place join up, including across the end of the cycle
  for (const g of groups.values()) g.show = joinSpans(g.show);
  return [...groups.values()];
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
  const edge = (first: number, second: number) => {
    next[first].push(second);
    waits[second]++;
  };
  for (let a = 0; a < n; a++) {
    const A = nodes[a];
    if (A.after) {
      for (const k of A.after) edge(k, a);
      for (const k of A.before!) edge(a, k);
      continue;
    }
    for (let b = a + 1; b < n; b++) {
      if (nodes[b].after) continue;
      const r = pairOrder(A, nodes[b]);
      if (r === -1) edge(a, b);
      else if (r === 1) edge(b, a);
    }
  }
  const out: Node[] = [];
  const left = new Set(nodes.map((_, k) => k));
  while (left.size) {
    let pick = -1;
    for (const k of left) if (waits[k] === 0 && (pick < 0 || byDepth(nodes[k], nodes[pick]) < 0)) pick = k;
    // a cycle (three objects each partly in front of the next) has no right answer: take the furthest
    if (pick < 0) for (const k of left) if (pick < 0 || byDepth(nodes[k], nodes[pick]) < 0) pick = k;
    left.delete(pick);
    out.push(nodes[pick]);
    for (const k of next[pick]) waits[k]--;
  }
  return out;
}

/** Painter's algorithm: lower layers first; within the object layer, back to front. */
function sortParts(parts: IsoChild[]): Node[] {
  const flat: Node[] = flatten(parts)
    .filter((p): p is IsoPart => !!p)
    .map((p, i) => {
      const box = boxOf(p.at, p.footprint, p.height);
      return { p, i, box, fixed: p.depth !== undefined, depth: p.depth ?? centreDepth(box) };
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
  // movers on cycles equally long keep time with each other, so each is followed against the others too
  const clocks = new Map(movers.map((m) => [m.i, m.p.travel!.clock]));
  const partnersOf = (m: Node) => {
    const mine = clocks.get(m.i);
    if (!mine || !(mine.seconds > 0)) return [];
    return movers.filter((o) => {
      const theirs = clocks.get(o.i);
      return o !== m && !!theirs && Math.abs(theirs.seconds - mine.seconds) < 1e-9;
    });
  };
  const shiftOf = (a: Node, b: Node) => (clocks.get(b.i)!.delay - clocks.get(a.i)!.delay) / clocks.get(a.i)!.seconds;
  for (const mover of movers) {
    const travel = mover.p.travel!;
    const partners = partnersOf(mover);
    followTravel(
      travel,
      objects,
      partners.map((o) => ({ travel: o.p.travel!, shift: shiftOf(mover, o) })),
    ).forEach((g, n, all) => {
      const show = all.length === 1 ? null : g.show;
      const key = mover.p.key === undefined ? undefined : all.length === 1 ? mover.p.key : `${mover.p.key}-${n}`;
      const part = travel.copy(show, g.look, key);
      copies.push({
        p: part,
        i: mover.i + n / 1000,
        box: boxOf(part.at, part.footprint, part.height),
        fixed: false,
        depth: g.depth,
        // a copy without a key of its own is named after its part and its place, so it survives re-sorting
        name: `${mover.i}@${n}`,
        after: g.after,
        before: [...g.before],
        mover: mover.i,
        swept: g.swept,
        show,
        beside: new Map(partners.map((o, k) => [o.i, g.beside[k]])),
      });
    });
  }
  // Two copies of different movers. Partners keep time: two of their copies shown at the same moment are ordered as
  // they stand then. Other movers keep their own time, so their order cannot follow it: their copies are ordered
  // only where one sweeps through space wholly behind or below the other's, which holds whenever both are shown.
  const byMover = new Map(movers.map((m) => [m.i, m]));
  for (let a = 0; a < copies.length; a++)
    for (let b = a + 1; b < copies.length; b++) {
      const A = copies[a],
        B = copies[b];
      if (A.mover === B.mover) continue;
      let r: -1 | 0 | 1 | null;
      if (A.beside!.has(B.mover!)) {
        const shift = shiftOf(byMover.get(A.mover!)!, byMover.get(B.mover!)!);
        r = together(A.show!, B.show!, shift) ? A.beside!.get(B.mover!)! : 0;
      } else r = relate(A.swept!, B.swept!);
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
  return sortParts(parts).map(({ p, i, name }) => {
    const node = p.render(ctx);
    // prefixes keep a caller's key apart from the generated ones
    node.key = p.key !== undefined ? `k:${p.key}` : `p:${name ?? i}`;
    return node;
  });
}

export interface IsoGroupProps {
  /** World position of the group's origin. Parts inside are positioned relative to it. */
  at?: Vec3;
  /** Footprint [w, d] used to depth-sort the group as one object among its siblings. */
  size?: [number, number];
  /** How far the group reaches up from `at`, for sorting against things above or below it. */
  height?: number;
  depth?: number;
  key?: string;
}

/**
 * Move a set of parts together and sort them as one unit. This is how you build your own machines. Labels, painted
 * areas and pipes in it still draw in their own layers (a label over everything, a zone under it), moved with it.
 */
export function isoGroup(
  { at = [0, 0, 0], size = [0, 0], height, depth, key }: IsoGroupProps,
  parts: IsoChild[],
): IsoPart {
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
  return {
    at,
    footprint: size,
    height,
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
  /** World bounds to frame: [width along x, depth along y, height along z]. */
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
 * viewBox, supplies the textures and depth-sorts. `id` must be unique in the document (shells pass one).
 */
export function isoScene(
  { extent, parts, unit = 32, padding = 16, label, fit, selectable, class: className }: IsoSceneProps,
  id: string,
): VNode {
  const [w, d, hgt] = extent;
  const pid = id.replace(/[^a-zA-Z0-9_-]/g, "");
  const ctx: IsoCtx = { unit, pid, offset: [0, 0, 0] };
  // the world extent, widened to hold what is drawn at a fixed size (labels), with the same margin all round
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
