import { formatPercent } from "../format";
import { STATUS_META, type Status, type Tone } from "../status";
import { screenStroke, selectTarget } from "../ui/selectable";
import { h, type VChild, type VNode } from "../vnode";
import {
  COUNT_LAYER,
  FLOOR_SLOTS,
  LABEL_STEP_UP,
  LANE_CRATE,
  checkNumber,
  checkStatus,
  checkText,
  checkWord,
  moreBox,
  pennantBox,
} from "./iso-internal";
import { isoLane, type IsoLaneCrate } from "./lane";
import {
  isoAgent,
  isoConveyor,
  isoCrate,
  isoFloor,
  isoLabel,
  isoPipe,
  isoStack,
  labelWidth,
  type IsoLabelProps,
} from "./parts";
import { ISO_COS, add } from "./iso-math";
import { project, silhouette, type Vec3 } from "./projection";
import { isoRover } from "./rover";
import { labelPointAt, type LabelPoint } from "./part-label";
import { isoStation, type IsoStationProps } from "./station";
import type { IsoChild, IsoCtx, IsoPart, IsoSceneProps, ScreenBox } from "./scene";

export interface FloorStation {
  /**
   * Identity, unique among the stations. Where the reader selects (`selected`, `onSelect`), no item may have the same
   * id: one id names one thing (factoryFloor throws on a clash).
   */
  id: string;
  label: string;
  status: Status;
  /** What the stage does, as on `isoStation`: machine, press, scanner, arm, dock or gate. Default machine. */
  variant?: IsoStationProps["variant"];
  /** 0–1 utilisation. */
  load?: number;
  /** Units of work waiting in front of this station. */
  queue?: number;
  /** Workers currently assigned here. At most three are drawn: for a larger crew, say how many in `detail`. */
  agents?: number;
  /** Overrides the label's second line (by default the load, or the status; "Needs you" at a blocked gate). */
  detail?: string;
}

export interface FloorItem {
  /**
   * Identity, e.g. "WO-1093". The crate glides along the belts when `at` changes. Where the reader selects, it differs
   * from every station's id.
   */
  id: string;
  /** Id of the station it is at. */
  at: string;
  /** Default "queued". Shown by its texture or the glyph on its lid, as well as its colour. */
  status?: Status;
}

export interface FactoryFloorProps {
  /** Stations in line order. Work flows from the first to the last. */
  stations: FloorStation[];
  /**
   * line = one straight run. u = out along the back row and home along the front row (a U-shaped cell),
   * which keeps long lines compact. Default: `u` when there are more than four stations.
   */
  layout?: "line" | "u";
  /**
   * Draws a rework loop from one station back to an earlier one (both by id). `active` runs dashes along it, as an
   * `isoPipe`'s `flow` does: it says work is being sent back, not a station's state, so it is a flag, not a status.
   */
  rework?: { from: string; to: string; active?: boolean };
  /**
   * Tracked work items. Each is a crate waiting on the belt into its station (on the pad, for a dock; on the floor
   * before it, for a first station that is not a dock); change an item's `at` and it travels there, along the line: in
   * a U it changes rows only on the belt across where the line turns, at one pace along each leg of the way (as the
   * shells play it, with `attachMotion`). Its status shows in its texture or glyph as well
   * as its colour. Replaces the anonymous belt crates and queue stacks. Each station's row is in the order of `items`,
   * which the shells keep in order of arrival (see `arrivalOrder`), so one that arrives joins the back.
   */
  items?: FloorItem[];
  /**
   * Id of the item the app follows: the one this view is about (the current job, the run on screen). Drawn in signal
   * with a pennant: a solid lid, its sides keeping its status texture (solid when its status shows by a glyph). It is
   * always given a place in its station's row. The reader's choice is `selected`; an item that is both needs only
   * `selected`, unless the app also follows it.
   */
  highlight?: string;
  /**
   * Carts that shuttle along the aisle, at most three. They drive while any station is running; when none is, each
   * stops where it is (before the line has run, where it parks), and sets off from there when the line runs again. Each
   * keeps its lane, its route and its clock whatever the count, so carts added or taken away leave the others where
   * they are. Default 0.
   */
  rovers?: number;
  /** Name painted on the floor. */
  title?: string;
  /**
   * Draw its own floor slab (and `title`). Default true. false: the line stands on a floor of yours, through `isoGroup`
   * (`isoGroup({ at }, factoryFloor({ …, floor: false }).parts)`), whose `extent` is the line's.
   */
  floor?: boolean;
  /**
   * Pixels per world unit. Default 32. With `fit`, how large labels are against the machines: on a narrow container,
   * a smaller unit (16–20) keeps them readable. From 4 up, labels never overlap: where they would meet, their poles
   * grow.
   */
  unit?: number;
  /**
   * Fill the container's width at any size, growing as well as shrinking; labels scale with the drawing. On a narrow
   * container pair it with a smaller `unit`.
   */
  fit?: boolean;
  /**
   * Id of the station or item the reader chose (what `onSelect` reported): framed in ink, and a station's label
   * raised on a hard shadow. Stations and items share one set of ids for this, so no item may have a station's id. A selected item is always given a place in its station's row, like `highlight`, so
   * passing the same id to both is unnecessary: use `highlight` for what the app follows, `selected` for the
   * reader's choice.
   */
  selected?: string;
  /**
   * Stations and items are buttons that report `onSelect` with their id: a station by its label (a click on the
   * machine works too), an item from the belt or pad it rests on. Set by the shell when `onSelect` is passed.
   */
  selectable?: boolean;
  /** The scene's accessible name. Default: "Factory floor." followed by what each station is doing. */
  label?: string;
  class?: string;
}

const AGENT_HALF = 0.19;
/** The rovers' lanes: the first, clear of the queue piles, and the step to the next (a cart is 0.46 wide). */
const LANE0 = 1.32,
  LANE = 0.5;
/** The most rovers a floor draws, each in a lane of its own. */
const ROVERS = 3;
const W = 2,
  D = 2,
  GAP = 2.6,
  MARGIN = 1.2,
  BELT = 0.7;
/**
 * An arm station's pad stands this far in from each side of its bay along x, and the belts along x reach in to meet
 * it: its arm then reaches both the end of the belt into it and the start of the belt out of it.
 */
const ARM_IN = 0.2;
/** A belt's crates stop and start this far inside its ends, on its top (isoConveyor's). */
const BELT_END = 0.2;
/** How fast a belt's crates ride, in world units a second: 2.2 along a belt between two machines in 3.2 s. */
const PACE = (GAP - 2 * BELT_END) / 3.2;

/** The length of a line through `points`. */
function lengthOf(points: Vec3[]): number {
  return points
    .slice(1)
    .reduce((sum, p, i) => sum + Math.hypot(...([0, 1, 2].map((k) => p[k] - points[i][k]) as Vec3)), 0);
}

/** The point `d` along a line (held at its ends), and the axis of the leg it is on. */
function pointAt(points: Vec3[], d: number): { p: Vec3; axis: "x" | "y" } {
  let left = Math.max(0, d);
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i], points[i + 1]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const axis = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? "x" : "y";
    if (left <= len || i === points.length - 2) {
      const t = len ? Math.min(1, left / len) : 0;
      return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], axis };
    }
    left -= len;
  }
  return { p: points[0], axis: "x" };
}

/** The stretch of a line from `from` to `to` along it. */
function cutLine(points: Vec3[], from: number, to: number): Vec3[] {
  const end = Math.min(to, lengthOf(points));
  const out: Vec3[] = [pointAt(points, from).p];
  let run = 0;
  for (let i = 1; i < points.length; i++) {
    run += Math.hypot(...([0, 1, 2].map((k) => points[i][k] - points[i - 1][k]) as Vec3));
    if (run > from + 1e-9 && run < end - 1e-9) out.push(points[i]);
  }
  out.push(pointAt(points, end).p);
  return out;
}

/**
 * `items` in the order they came to their stations, which is the order of each station's row: the items still at the
 * station they were at in `before` (what this returned last time) keep their order, and each that has come to a
 * station since, or is new, joins the back of its row, in the order of `items`. So a crate that arrives never cuts in
 * front of those waiting, whatever order the app keeps its list in (by id, by creation). The FactoryFloor shells pass
 * `items` through it on every update; calling `factoryFloor` yourself, do the same, keeping what it returns. Pure: it
 * returns copies of the items, so an app may move an item by changing it in place (a Svelte `$state` list).
 */
export function arrivalOrder(items: FloorItem[], before?: FloorItem[]): FloorItem[] {
  // an entry that is not an item is left for factoryFloor to name: as they are
  if (!Array.isArray(items) || !items.every((item) => item && typeof item === "object")) return items;
  // Copies, so that what this returns says where each item was when it was called: an app that moves an item by
  // changing it in place (a Svelte `$state` list) changes its own object, and the item would seem never to have moved.
  // Each field is read by name, not spread: an item may be an instance whose fields are accessors (a class with
  // `$state` fields in Svelte), which a spread would leave behind.
  const copies = items.map(({ id, at, status }): FloorItem => (status === undefined ? { id, at } : { id, at, status }));
  if (!before?.length) return copies;
  // two items with one id cannot be told apart from one render to the next: as they are
  const ids = new Set(items.map((item) => item.id));
  if (ids.size !== items.length) return copies;
  const now = new Map(copies.map((item) => [item.id, item]));
  const kept = new Set<string>();
  const stayed = before.flatMap((was) => {
    const item = was && now.get(was.id);
    if (!item || item.at !== was.at || kept.has(item.id)) return [];
    kept.add(item.id);
    return [item];
  });
  return [...stayed, ...copies.filter((item) => !kept.has(item.id))];
}

/**
 * Decide where each tracked item sits at its station. Up to four stand in a row in arrival order (or as
 * many as `slots` gives that station, by its index).
 * Beyond that the last place is a pile: its top crate carries the count of those under it (`more`) and the rest
 * are `hidden`. The highlighted item and the selected one always get a place in the row, so neither the one being
 * followed nor the reader's choice is ever buried; the row stays in arrival order. Items at an unknown station
 * are dropped.
 */
export function placeItems(
  items: FloorItem[],
  stationIds: string[],
  highlight?: string,
  selected?: string,
  slots: number[] = [],
) {
  const queues = stationIds.map((): FloorItem[] => []);
  for (const item of items) queues[stationIds.indexOf(item.at)]?.push(item);
  const kept = (item: FloorItem) =>
    (highlight !== undefined && item.id === highlight) || (selected !== undefined && item.id === selected);
  return queues.flatMap((queue, station) => {
    const room = Math.max(1, slots[station] ?? FLOOR_SLOTS);
    if (queue.length <= room) return queue.map((item, slot) => ({ item, station, slot, more: 0, hidden: false }));
    // the places in the row: the items that must not be buried, then the earliest arrivals, in arrival order
    const places = room - 1;
    const must = queue.filter(kept).slice(0, places);
    const early = queue.filter((item) => !must.includes(item)).slice(0, places - must.length);
    const row = queue.filter((item) => must.includes(item) || early.includes(item));
    const pile = queue.filter((item) => !row.includes(item));
    return [
      ...row.map((item, slot) => ({ item, station, slot, more: 0, hidden: false })),
      ...pile.map((item, k) => ({
        item,
        station,
        slot: room - 1,
        more: k === 0 ? pile.length - 1 : 0,
        hidden: k > 0,
      })),
    ];
  });
}

/** Where a pile's count stands: on a side of its top crate (or centred over it), moved [right, down] in px. */
type CountPlace = { side: "left" | "right" | undefined; shift?: [number, number] };
/** How far a count keeps from a label's box, the pennant or another count, in px; and how far up it may stand. */
const COUNT_GAP = 1,
  COUNT_UP = 6;
/** The layer the labels' poles and points are drawn in: over the objects, under the piles' counts and the labels. */
const POLE_LAYER = COUNT_LAYER / 2;

/** How far apart labels keep on screen, in px, beyond the reach of their focus rings and shadows. */
const LABEL_GAP = 2;

/**
 * What a station's label may say on its second line by default as its status or its load changes: its load (up to
 * 100%), or else its status; "Needs you" at a gate, when it is blocked.
 */
const defaultDetails = (s: FloorStation) => [
  ...(s.load !== undefined && Number.isFinite(s.load)
    ? [`${formatPercent(1)} load`]
    : Object.values(STATUS_META).map((m) => m.label)),
  ...(s.variant === "gate" ? ["Needs you"] : []),
];

/** A station's number on the floor: its place in the line, from 01. */
const codeOf = (i: number) => String(i + 1).padStart(2, "0");

/** An SVG transform as the six numbers of its matrix: `matrix(…)` and `translate(…)`, which the iso kit writes. */
type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
function matrixOf(transform: unknown): Matrix {
  const m = /^\s*(matrix|translate)\(([^)]*)\)\s*$/.exec(String(transform ?? ""));
  if (!m) return IDENTITY;
  const n = m[2].split(/[\s,]+/).map(Number);
  return m[1] === "matrix" ? (n as Matrix) : [1, 0, 0, 1, n[0] || 0, n[1] || 0];
}
const times = ([a, b, c, d, e, f]: Matrix, [A, B, C, D, E, F]: Matrix): Matrix => [
  a * A + c * B,
  b * A + d * B,
  a * C + c * D,
  b * C + d * D,
  a * E + c * F + e,
  b * E + d * F + f,
];

/**
 * Where a station paints its code at this unit: the box its figures take on screen, 1px round them, or null where the
 * station leaves it out (it has no room for it). Every variant paints it on its own part (its base or its pad), not on
 * the pieces that sort apart, in 11px mono figures (6.7px each, 8px tall over the baseline) on a face's flat space.
 */
function codeBox(station: IsoPart, code: string, unit: number): ScreenBox | null {
  const find = (n: VChild, m: Matrix): ScreenBox | null => {
    if (typeof n !== "object" || n === null) return null;
    const here = n.attrs.transform === undefined ? m : times(m, matrixOf(n.attrs.transform));
    if (n.tag === "text" && n.children[0] === code) {
      const w = code.length * 6.7,
        x = Number(n.attrs.x ?? 0),
        y = Number(n.attrs.y ?? 0);
      const x0 = n.attrs["text-anchor"] === "end" ? x - w : n.attrs["text-anchor"] === "middle" ? x - w / 2 : x;
      const corners = [
        [x0 - 1, y - 9],
        [x0 + w + 1, y - 9],
        [x0 - 1, y + 1],
        [x0 + w + 1, y + 1],
      ].map(([px, py]) => [here[0] * px + here[2] * py + here[4], here[1] * px + here[3] * py + here[5]]);
      const xs = corners.map((p) => p[0]),
        ys = corners.map((p) => p[1]);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    }
    for (const c of n.children) {
      const box = find(c, here);
      if (box) return box;
    }
    return null;
  };
  return find(station.render({ unit, pid: "", offset: [0, 0, 0] }), IDENTITY);
}

/** The area of a box on screen that a convex outline (its corners in order) covers. */
function areaUnder([x0, y0, x1, y1]: ScreenBox, outline: [number, number][]): number {
  // the outline clipped to each side of the box in turn
  let poly = outline;
  for (const [axis, edge, keep] of [
    [0, x0, 1],
    [0, x1, -1],
    [1, y0, 1],
    [1, y1, -1],
  ] as const) {
    const inside = (p: [number, number]) => (p[axis] - edge) * keep >= 0;
    const out: [number, number][] = [];
    poly.forEach((p, k) => {
      const q = poly[(k + 1) % poly.length];
      if (inside(p)) out.push(p);
      if (inside(p) !== inside(q)) {
        const t = (edge - p[axis]) / (q[axis] - p[axis]);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    });
    poly = out;
    if (!poly.length) return 0;
  }
  return (
    Math.abs(
      poly.reduce(
        (sum, p, k) => sum + p[0] * poly[(k + 1) % poly.length][1] - poly[(k + 1) % poly.length][0] * p[1],
        0,
      ),
    ) / 2
  );
}

/** The box on screen a crate of a lane takes with its far bottom corner at `at`. */
function crateBox(at: Vec3, unit: number): ScreenBox {
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((c) =>
    project(
      [at[0] + (c & 1 ? LANE_CRATE : 0), at[1] + (c & 2 ? LANE_CRATE : 0), at[2] + (c & 4 ? LANE_CRATE : 0)],
      unit,
    ),
  );
  const xs = corners.map((p) => p[0]),
    ys = corners.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/**
 * The box on screen a member of a crew takes with its far bottom corner at `at`, wherever its work takes it: along its
 * stretch (0.2 along x), lifted (0.2) and bobbing (3px) as it works, its antenna 9.3px over its top's middle (as at
 * unit 32 and up: under it, the antenna and the bob are smaller, see isoAgent, and the labels keep the room all the
 * same, so they stand where they did). As much whatever its station's status, so the labels kept clear of it stand
 * still as that changes.
 */
function crewBox(at: Vec3, unit: number): ScreenBox {
  const s = 2 * AGENT_HALF;
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((c) =>
    project([at[0] + (c & 1 ? s + 0.2 : 0), at[1] + (c & 2 ? s : 0), at[2] + (c & 4 ? 0.2 + s : 0)], unit),
  );
  const [, ty] = project([at[0] + s / 2, at[1] + s / 2, at[2] + 0.2 + s], unit);
  const xs = corners.map((p) => p[0]),
    ys = corners.map((p) => p[1]);
  return [Math.min(...xs), Math.min(ty - 9.3, ...ys) - 3, Math.max(...xs), Math.max(...ys)];
}

/**
 * How near a label's pole another's point may stand, in px, and be placed after it: a pole, its half pixel, clears the
 * reach of a box beside it (3px) by the gap.
 */
const OVER_POLE = 0.5 + 3 + LABEL_GAP;

/** How far a label's pole may step across to clear what stands in its way, in px: the shortest steps first. */
const STEPS = [6, 9, 12, 15, 18, 24, 30].flatMap((d) => [-d, d]);
/** How far a pole stands from a point it passes, in px, centre to centre: its half pixel, the point's 2, the gap. */
const PASS = 0.5 + 2 + 2;
/** The steps a sweep of the poles tries (see `raiseLabels`), the least first: none, then on out to 120px. */
const SWEEP = [0, ...STEPS, ...[36, 42, 48, 60, 72, 84, 96, 120].flatMap((d) => [-d, d])];

/**
 * Raise the poles of labels that would meet, so that no two of them overlap on screen, none covers another's pole or
 * point, or any of the boxes in `keep` (what must stay in sight under them), and no pole runs through another
 * label's point, pole or box. A label hangs to the right of its pole, so where one reaches over the pole of a label to
 * its right, it must stand above that label: they are placed from right to left, each on the shortest pole (at least
 * its own `rise`) that clears the labels already placed, every point and every box kept. A label that must stand
 * taller to the right hangs to the left instead where that takes a shorter pole, over no point of a label still to
 * place (whose pole would cross it). A pole that cannot rise straight past what is over its point (in a U, the point
 * of the back-row label straight above a front-row one, and its pole) steps across, as little as it can, before it
 * rises. Each is sized for the widest of the words `details` gives it (by default its own), so a label whose second
 * line changes with its status stands still. Where no order of hanging leaves every label a place (at a small unit),
 * the poles are swept from right to left instead (see `sweep`). Returns the rise, the side and the step of each label,
 * in order, and the box each then takes (its focus ring included).
 */
function raiseLabels(
  labels: IsoLabelProps[],
  unit: number,
  keep: ScreenBox[] = [],
  details: (string | undefined)[][] = [],
): { rise: number[]; side: ("left" | "right")[]; step: number[]; boxes: ScreenBox[] } {
  const ctx = { unit, pid: "", offset: [0, 0, 0] as Vec3 };
  type Box = [x0: number, y0: number, x1: number, y1: number];
  // each label's box as drawn on its point (rise 0) on either side, with the 3px its focus ring and shadow take as a
  // button: isoLabel gives its sides and top as its box on screen
  const flags = labels.map((props, i) => {
    const sized = (side: "left" | "right") =>
      (details[i] ?? [props.detail]).map((detail) =>
        isoLabel({ ...props, detail, side, rise: 0, select: "" }).screen!(ctx),
      );
    const [right, left] = [sized("right"), sized("left")];
    const [ax, ay] = project(props.at, unit);
    return {
      ax,
      ay,
      right: [Math.min(...right.map((b) => b[0])), Math.max(...right.map((b) => b[2]))],
      left: [Math.min(...left.map((b) => b[0])), Math.max(...left.map((b) => b[2]))],
      top: Math.min(...right.map((b) => b[1])),
      bottom: ay + 3,
    };
  });
  const base = labels.map((p) => p.rise ?? 26);
  const points = flags.map(({ ax, ay }): Box => [ax - 2, ay - 2, ax + 2, ay + 2]);
  const meets = (a: Box, b: Box) =>
    a[0] < b[2] + LABEL_GAP && b[0] < a[2] + LABEL_GAP && a[1] < b[3] + LABEL_GAP && b[1] < a[3] + LABEL_GAP;
  const boxOf = (i: number, s: "left" | "right", r: number, dx = 0): Box => {
    const { top, bottom } = flags[i];
    const [x0, x1] = flags[i][s];
    return [x0 + dx, top - r, x1 + dx, bottom - r];
  };
  /** The pole on screen (1px wide): straight up from the point, or up, across by `dx` and on up (isoLabel's `step`). */
  const poleOf = (i: number, r: number, dx = 0): Box[] => {
    const { ax, ay } = flags[i];
    if (!dx) return [[ax - 0.5, ay - r, ax + 0.5, ay]];
    const up = Math.min(LABEL_STEP_UP, r);
    return [
      [ax - 0.5, ay - up, ax + 0.5, ay],
      [Math.min(ax, ax + dx) - 0.5, ay - up - 0.5, Math.max(ax, ax + dx) + 0.5, ay - up + 0.5],
      [ax + dx - 0.5, ay - r, ax + dx + 0.5, ay - up],
    ];
  };
  /**
   * The shortest pole on that side, stepped across by `dx`, whose box clears everything in `clear`: up past whatever
   * it meets, each step past one more thing. With `poles`, none where the pole would cross another label's point,
   * box or pole: what stands over a pole only stands in its way the more as it rises. `drawn` is what of the labels
   * placed a pole must clear (their boxes and poles); every point is cleared.
   */
  const lowestIn =
    (drawn: Box[]) =>
    (i: number, s: "left" | "right", clear: Box[], dx = 0, poles = true) => {
      for (let r = base[i]; ;) {
        const box = boxOf(i, s, r, dx);
        const hit = clear.find((t) => meets(box, t));
        if (!hit) {
          const others = [...points.filter((_, j) => j !== i), ...drawn];
          return poles && poleOf(i, r, dx).some((p) => others.some((t) => meets(p, t))) ? Infinity : r;
        }
        if (!Number.isFinite(hit[1])) return Infinity;
        // to a whole pixel past it, and never back onto its edge by rounding
        r = Math.ceil(flags[i].bottom - hit[1] + LABEL_GAP + 1e-6);
      }
    };
  /** The labels hung in this order: each one's rise, side and step, and how many found no place that clears all. */
  const hang = (order: number[]) => {
    const rise = [...base];
    const side = labels.map((): "left" | "right" => "right");
    const step = labels.map(() => 0);
    const taken: Box[] = [...keep, ...points];
    // what of the labels a pole must clear: the points, and the boxes and poles of the labels placed
    const drawn: Box[] = [];
    const lowest = lowestIn(drawn);
    let stuck = 0;
    order.forEach((i, k) => {
      // to the left, never over the point of a label still to place: its pole would run up through the box
      const ahead = order.slice(k + 1).map((j): Box => [flags[j].ax - 0.5, -Infinity, flags[j].ax + 0.5, flags[j].ay]);
      const place = (poles: boolean, dx = 0) => {
        let best = { r: lowest(i, "right", taken, dx, poles), s: "right" as "left" | "right" };
        if (best.r > base[i]) {
          const left = lowest(i, "left", [...taken, ...ahead], dx, poles);
          if (left < best.r) best = { r: left, s: "left" };
        }
        return best;
      };
      let best = { ...place(true), dx: 0 };
      // a pole that cannot rise straight steps across, as little as it can on the shortest pole
      for (const dx of Number.isFinite(best.r) ? [] : STEPS) {
        const stepped = place(true, dx);
        if (stepped.r < best.r) best = { ...stepped, dx };
      }
      // where nothing clears, as straight as before
      if (!Number.isFinite(best.r)) [best, stuck] = [{ ...place(false), dx: 0 }, stuck + 1];
      [rise[i], side[i], step[i]] = [best.r, best.s, best.dx];
      const own = [boxOf(i, side[i], rise[i], step[i]), ...poleOf(i, rise[i], step[i])];
      taken.push(...own);
      drawn.push(...own);
    });
    return { rise, side, step, stuck };
  };
  /**
   * Where no order leaves every label a place (at a small unit, where the labels stand far taller and wider than the
   * stations under them, and a front row's labels have no room under the back row's), the poles are swept from right
   * to left instead. Each time, of the labels still to place, the one whose pole stands furthest right, on its least
   * step that passes every point and stands left of every pole placed, hangs to the right of it on the shortest pole
   * that clears what is placed, and where the poles still to place first rise and step across. So no pole runs up
   * through a box placed before it, and each box rises over the poles to its right.
   */
  const sweep = () => {
    const rise = [...base];
    const side = labels.map((): "left" | "right" => "right");
    const step = labels.map(() => 0);
    const taken: Box[] = [...keep, ...points];
    const drawn: Box[] = [];
    const lowest = lowestIn(drawn);
    // how far left of a pole another must stand so that neither crosses the box hung to the right of the other
    const apart = Math.max(...flags.map((f) => f.ax - f.right[0])) + 0.5 + LABEL_GAP;
    const passes = (i: number, dx: number) =>
      poleOf(i, Infinity, dx).every((p) => points.every((t, j) => j === i || !meets(p, t)));
    const refused = labels.map(() => new Set<number>());
    const left = new Set(labels.map((_, i) => i));
    let edge = Infinity;
    const put = (i: number, r: number, dx: number) => {
      [rise[i], step[i]] = [r, dx];
      left.delete(i);
      const own = [boxOf(i, "right", r, dx), ...poleOf(i, r, dx)];
      taken.push(...own);
      drawn.push(...own);
    };
    while (left.size) {
      let pick: { i: number; dx: number; x: number } | undefined;
      for (const i of left) {
        const { ax } = flags[i];
        // the steps it tries, the least first: the kit's, and those that bring it just left of the poles placed or just
        // clear of a point (to a quarter pixel)
        const near = [
          Math.floor((edge - apart - ax) * 4) / 4,
          ...flags.flatMap((f, j) =>
            j === i ? [] : [Math.floor((f.ax - PASS - ax) * 4) / 4, Math.ceil((f.ax + PASS - ax) * 4) / 4],
          ),
        ];
        const tries = [...SWEEP, ...near.filter(Number.isFinite)].sort((a, b) => Math.abs(a) - Math.abs(b));
        const dx = tries.find((d) => !refused[i].has(d) && ax + d <= edge - apart && passes(i, d));
        if (dx === undefined) continue;
        const x = ax + dx;
        if (!pick || x > pick.x || (x === pick.x && flags[i].ay > flags[pick.i].ay)) pick = { i, dx, x };
      }
      if (!pick) {
        // what is left has nowhere to go: as straight as before
        const rest = [...left];
        for (const i of rest) put(i, lowest(i, "right", taken, 0, false), 0);
        return { rise, side, step, stuck: rest.length };
      }
      const { i, dx, x } = pick;
      // where each pole still to place first rises from its point, and steps across to the left of this one
      const rises = [...left]
        .filter((j) => j !== i)
        .map((j): Box => {
          const { ax, ay } = flags[j];
          return [Math.min(ax, x - apart) - 0.5, ay - LABEL_STEP_UP - 0.5, ax + 0.5, ay];
        });
      const r = lowest(i, "right", [...taken, ...rises], dx);
      if (!Number.isFinite(r)) refused[i].add(dx);
      else {
        put(i, r, dx);
        edge = x;
      }
    }
    return { rise, side, step, stuck: 0 };
  };
  // from right to left
  const right = flags.map((_, i) => i).sort((i, j) => flags[j].ax - flags[i].ax || flags[j].ay - flags[i].ay || i - j);
  let hung = hang(right);
  if (hung.stuck) {
    // where that leaves a label nowhere to go (a front-row pole hung first, that the back-row label straight over it
    // could neither rise past nor step round), a point that stands over another's pole, within a box's reach of it,
    // goes first: the pole under it then stops short of it, or steps round it
    const over = (i: number, j: number) => flags[j].ay < flags[i].ay && Math.abs(flags[j].ax - flags[i].ax) < OVER_POLE;
    const order: number[] = [];
    const visit = (i: number): void => {
      if (order.includes(i)) return;
      for (const j of right) if (over(i, j)) visit(j);
      order.push(i);
    };
    right.forEach(visit);
    const again = hang(order);
    if (again.stuck < hung.stuck) hung = again;
  }
  if (hung.stuck) {
    const swept = sweep();
    if (swept.stuck < hung.stuck) hung = swept;
  }
  const { rise, side, step } = hung;
  return { rise, side, step, boxes: flags.map((_, i) => boxOf(i, side[i], rise[i], step[i])) };
}

const VARIANTS = ["machine", "press", "scanner", "arm", "dock", "gate"] as const;

/**
 * Throw unless the line can be drawn from what it is given, naming the prop (`stations[2].status`): data that reached
 * it unmapped, a word from another vocabulary, a count that is not a number. And where the reader selects, unless a
 * station and an item never share an id: `selected` and `onSelect` carry one id, which would name both.
 */
function checkFloor({
  stations,
  layout,
  items,
  unit,
  title,
  selected,
  selectable,
}: Pick<FactoryFloorProps, "stations" | "layout" | "items" | "unit" | "title" | "selected" | "selectable">) {
  if (!Array.isArray(stations)) throw new Error("factoryFloor: `stations` must be a list of stations, in line order");
  if (layout !== undefined) checkWord("factoryFloor", "layout", layout, ["line", "u"]);
  checkNumber("factoryFloor", "unit", unit, 0, true);
  if (title !== undefined) checkText("factoryFloor", "title", title);
  // where each id was first given: items, a rework loop and the reader's choice name a station by it
  const first = new Map<unknown, number>();
  // by index: a hole in a list is a station or an item missing
  for (let i = 0; i < stations.length; i++) {
    const s = stations[i];
    const at = `stations[${i}]`;
    if (typeof s !== "object" || s === null)
      throw new Error(`factoryFloor: \`${at}\` must be a station ({ id, label, status }) (got ${String(s)})`);
    const was = first.get(s.id);
    if (was !== undefined)
      throw new Error(
        `factoryFloor: \`${at}.id\` ${
          s.id == null
            ? `must be given (got ${String(s.id)}, as \`stations[${was}].id\` was)`
            : `is ${typeof s.id === "string" ? JSON.stringify(s.id) : String(s.id)}, the id of \`stations[${was}]\``
        }: an item, a rework loop and \`selected\` name a station by its id, so give each station an id of its own`,
      );
    first.set(s.id, i);
    if (typeof s.label !== "string")
      throw new Error(`factoryFloor: \`${at}.label\` must be a string (got ${typeof s.label})`);
    checkStatus("factoryFloor", `${at}.status`, s.status);
    if (s.variant !== undefined) checkWord("factoryFloor", `${at}.variant`, s.variant, VARIANTS);
    if (s.queue !== undefined) checkNumber("factoryFloor", `${at}.queue`, s.queue, 0);
    if (s.detail !== undefined) checkText("factoryFloor", `${at}.detail`, s.detail);
  }
  if (items === undefined) return;
  if (!Array.isArray(items)) throw new Error("factoryFloor: `items` must be a list of tracked items");
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (typeof item !== "object" || item === null)
      throw new Error(`factoryFloor: \`items[${i}]\` must be an item ({ id, at }) (got ${String(item)})`);
    // an item's id names its crate to the reader and to the app: without one, every such crate is "undefined"
    if (item.id == null) throw new Error(`factoryFloor: \`items[${i}].id\` must be given (got ${String(item.id)})`);
    if (item.status !== undefined) checkStatus("factoryFloor", `items[${i}].status`, item.status);
  }
  if (!selectable && selected == null) return;
  const ids = new Set(stations.map((s) => s.id));
  const both = items.find((item) => ids.has(item.id));
  if (both)
    throw new Error(
      `factoryFloor: \`stations\` and \`items\` share the id ${JSON.stringify(both.id)}, so \`selected\` and \`onSelect\` ` +
        `cannot tell the station from the item: give them ids that differ (for example "stage-${both.id}" and "job-${both.id}")`,
    );
}

/**
 * A whole production line from data: one station per stage, belts between them, queues in front, workers
 * alongside. A belt runs when the station it feeds is running; an `arm` station, and the strip across a `scanner`,
 * `gate` or `dock`, hands on only what reaches it, and what cannot go on stays where it lands. Everything else derives
 * from each station's `status`.
 * Returns scene props: pass them to `isoScene` or the shell's `IsoScene`, or add your own parts first.
 */
export function factoryFloor({
  stations,
  layout,
  rework,
  items,
  highlight,
  rovers = 0,
  title: named,
  floor = true,
  unit = 32,
  fit,
  selected,
  selectable,
  label,
  class: className,
}: FactoryFloorProps): IsoSceneProps {
  checkFloor({ stations, layout, items, unit, title: named, selected, selectable });
  // without its floor, no title is painted, and the carts need not start past one
  const title = floor ? named : undefined;
  const n = stations.length;
  const u = (layout ?? (n > 4 ? "u" : "line")) === "u";
  // an empty line is a normal input: the floor of one empty bay
  const cols = Math.max(1, u ? Math.ceil(n / 2) : n);
  const rows = u ? 2 : 1;
  // work waiting at a first station that is not a dock queues on the floor before it: the floor makes room
  const left = items && n && stations[0].variant !== "dock" ? GAP + 0.3 : MARGIN;
  const floorW = left + MARGIN + cols * W + (cols - 1) * GAP;
  // each rover drives a lane of its own across the aisle (see below); a line grows a little for a third
  // whole rovers, at most three: a count that is not a number draws none
  const lanes = Math.min(ROVERS, Math.max(0, Math.floor(rovers) || 0));
  /** How far the floor reaches in front of the front row with this many lanes: a line grows for its second and third. */
  const front = (count: number) => (u ? 1.9 : Math.max(1.9, LANE0 + (count - 1) * LANE + 0.43));
  const floorD = MARGIN + rows * D + (rows - 1) * GAP + front(lanes);
  // Back row runs left→right; the front row comes home right→left.
  const cell = (i: number) => (i < cols ? { col: i, row: 0 } : { col: cols - 1 - (i - cols), row: 1 });
  const pos = (i: number): [number, number] => [left + cell(i).col * (W + GAP), MARGIN + cell(i).row * (D + GAP)];
  // the station the line turns into: its work arrives along y, on the belt from the station behind it
  const turnsInto = (i: number) => i > 0 && cell(i - 1).row !== cell(i).row;
  // The rework loop's run: between the rows of a U; in a line, on the floor between the crews and the rovers' aisle
  const aisle = MARGIN + D + (u ? 2.05 : 1.18);
  // what waits at each station: the tracked items there when there are any, else its `queue`
  const counted = new Map<string, number>();
  for (const item of items ?? []) counted.set(item.at, (counted.get(item.at) ?? 0) + 1);
  const waiting = (s: FloorStation) => {
    if (!items) return s.queue ? `, ${s.queue} queued` : "";
    const here = counted.get(s.id) ?? 0;
    return here ? `, ${here} ${here === 1 ? "item" : "items"}` : "";
  };
  const summary = stations
    .map((s) => `${s.label} ${STATUS_META[s.status].label.toLowerCase()}${waiting(s)}`)
    .join("; ");

  const parts: IsoChild[] = floor ? [isoFloor({ size: [floorW, floorD], title })] : [];

  const fromI = rework ? stations.findIndex((s) => s.id === rework.from) : -1;
  const toI = rework ? stations.findIndex((s) => s.id === rework.to) : -1;
  if (fromI >= 0 && toI >= 0) {
    const [fx, fy] = pos(fromI),
      [tx, ty] = pos(toI);
    // Leave toward the aisle, travel along it, arrive at the target's aisle-side edge, on the side the loop comes from.
    const edge = (i: number, y: number) => (cell(i).row === 0 ? y + D : y);
    // where the line turns, a belt runs from the middle of the aisle-side edge across the aisle: a loop from a station
    // there leaves by its side instead, in front of (or behind) the belt between it and its neighbour
    const turnSide = (cell(fromI).row === 0 && fromI + 1 < n && cell(fromI + 1).row === 1) || turnsInto(fromI);
    const leave: Vec3[] = turnSide
      ? [
          [fx, edge(fromI, fy) + (cell(fromI).row === 0 ? -0.3 : 0.3), 0],
          [fx - 0.45, edge(fromI, fy) + (cell(fromI).row === 0 ? -0.3 : 0.3), 0],
          [fx - 0.45, aisle, 0],
        ]
      : [
          [fx + W / 2, edge(fromI, fy), 0],
          [fx + W / 2, aisle, 0],
        ];
    const arriveX = leave[leave.length - 1][0] < tx + W / 2 ? tx - 0.45 : tx + W + 0.45;
    // (a loop from where the line turns back to the station before it runs straight across: one leg fewer)
    const route = [
      ...leave,
      [arriveX, aisle, 0],
      [arriveX, edge(toI, ty) + (cell(toI).row === 0 ? 0.12 : -0.12), 0],
    ].filter((p, k, all) => k === 0 || p[0] !== all[k - 1][0] || p[1] !== all[k - 1][1]) as Vec3[];
    parts.push(
      isoPipe({
        key: "rework",
        tone: "warn",
        flow: rework?.active,
        dashed: true,
        points: route as [Vec3, Vec3, ...Vec3[]],
      }),
    );
  }

  // Tracked items: where each one rests, and the lanes (one per belt and pad) that show them.
  const C = 0.36,
    PITCH = 0.45,
    BELT_H = 0.4,
    // a pad's top, and half the band a crate glides along across an arm's pad (a crate is 0.36 wide)
    PAD_TOP = 0.22,
    BAND = 0.2;
  const active = (i: number) => STATUS_META[stations[i].status].active;
  // what a station does with the work that reaches it: a machine takes it in out of sight, an arm lifts it off a belt,
  // and a pad (scanner, gate, dock) has it ride across, on a strip at a belt's height
  const kind = (i: number) => {
    const v = stations[i].variant;
    return v === "arm" ? "arm" : v === "scanner" || v === "gate" || v === "dock" ? "pad" : "machine";
  };
  // the station the line turns out of: its work leaves along y, on the belt across the aisle
  const turnsOut = (i: number) => i + 1 < n && cell(i + 1).row !== cell(i).row;
  /**
   * The line a pad's crates ride across it, their middles on its strip: straight along its row, or, where the line
   * turns, along x to the middle and along y to (or from) the aisle.
   */
  const stripLine = (i: number): Vec3[] => {
    const [x, y] = pos(i);
    const m = y + D / 2;
    if (turnsOut(i))
      return [
        [x, m, BELT_H],
        [x + W / 2, m, BELT_H],
        [x + W / 2, y + D, BELT_H],
      ];
    if (turnsInto(i))
      return [
        [x + W / 2, y, BELT_H],
        [x + W / 2, m, BELT_H],
        [x, m, BELT_H],
      ];
    return cell(i).row === 0
      ? [
          [x, m, BELT_H],
          [x + W, m, BELT_H],
        ]
      : [
          [x + W, m, BELT_H],
          [x, m, BELT_H],
        ];
  };
  const rest = (i: number, k: number): Pick<IsoLaneCrate, "at" | "arrive"> => {
    const [x, y] = pos(i);
    const { row } = cell(i);
    // rest a little back from the machine, whose cap would otherwise hide the nearest crate
    const n = k * PITCH,
      BACK = 0.55,
      mid = y + (D - C) / 2;
    if (stations[i].variant === "dock") {
      // on a dock's bed, from its far end in either row (the front row's label stands at the near end); where the line
      // turns out on it, back from where work leaves it, round the turn, close enough to stand three on the leg along x;
      // where it turns into it, back from the turn up the leg along y, in line with the belt across that brings them
      // (an arm turning the line out before it stands inside its turn, beside that line: off it, a crate leaving would
      // pass through the arm's pedestal)
      if (!turnsOut(i) && !turnsInto(i)) return { at: [x + W - 0.5 - n, mid, BELT_H] };
      const line = stripLine(i);
      const { p, axis } = pointAt(line, turnsInto(i) ? D / 2 - 0.4 * k : lengthOf(line) - 0.2 - 0.4 * k);
      return { at: [p[0] - C / 2, p[1] - C / 2, BELT_H], arrive: axis };
    }
    if (turnsInto(i)) return { at: [x + (W - C) / 2, y - BACK - C - n, BELT_H], arrive: "y" };
    return { at: [row === 0 ? x - BACK - C - n : x + W + 0.2 + n, mid, i === 0 ? 0 : BELT_H] };
  };
  // after the turn, one place fewer: a fourth would stand on the code painted on the face of the turn station
  const room = (i: number) => (turnsInto(i) ? FLOOR_SLOTS - 1 : FLOOR_SLOTS);
  /**
   * The side of a station's pile its count stands on: the open one, away from the crate next to it in the row (whose
   * pennant, when it is followed, flies right). Where the row runs left on screen, the left; where it runs right, the
   * right.
   */
  const pileSide = (i: number): "left" | "right" => {
    const last = room(i) - 1;
    return project(rest(i, last).at, unit)[0] < project(rest(i, Math.max(0, last - 1)).at, unit)[0] ? "left" : "right";
  };
  const placed = placeItems(
    items ?? [],
    stations.map((s) => s.id),
    highlight,
    selected,
    stations.map((_, i) => room(i)),
  );
  // where each place in a station's row is, worked out once: every crate buried in a pile stands in the same one
  const rests = new Map<number, Pick<IsoLaneCrate, "at" | "arrive">>();
  const restAt = (station: number, slot: number) => {
    const key = station * FLOOR_SLOTS + slot;
    let place = rests.get(key);
    if (!place) rests.set(key, (place = rest(station, slot)));
    return place;
  };
  /** The crates, each pile's count where `countAt` puts it (by the id of its top crate, once the labels are placed). */
  const crates = (countAt: Map<string, CountPlace>): IsoLaneCrate[] =>
    placed.map(({ item, station, slot, more, hidden }): IsoLaneCrate => ({
      id: item.id,
      status: item.status,
      highlight: item.id === highlight,
      more,
      moreSide: more ? countAt.get(item.id)?.side : undefined,
      moreShift: more ? countAt.get(item.id)?.shift : undefined,
      hidden,
      selected: item.id === selected ? true : undefined,
      // a buried crate is no button
      label:
        selectable && !hidden
          ? `${item.id}, ${STATUS_META[item.status ?? "queued"].label.toLowerCase()}, at ${stations[station].label}${more ? `, and ${more} more` : ""}`
          : undefined,
      ...restAt(station, slot),
      // it glides when it changes station or place in the row, not when the layout moves under it: into a pile (where
      // it goes from sight as it lands), and out of it when its turn comes
      place: `${item.at} ${slot}`,
      // in a U, work changes rows on the belt across where the line turns, never straight across the aisle
      cross: n > cols ? { x: pos(cols - 1)[0] + (W - C) / 2, past: station >= cols } : undefined,
    }));
  // each lane keeps its place in the parts, and is drawn once the counts' places are known (below)
  const laneSlots: { slot: number; key: string; at: Vec3; size: [number, number]; only?: string[] }[] = [];
  const lane = (key: string, at: Vec3, size: [number, number], only?: string[]) =>
    items && laneSlots.push({ slot: parts.push(null) - 1, key: `${key}-lane`, at, size, only });
  /**
   * Where the line turns out of an arm station, its base stands inside the turn: work rides along x behind it, then
   * away along y in front of it, down the belt across the aisle (work changes rows nowhere else, see `cross`). The
   * lanes in front of it (over that leg and the belt) would show a crate passing behind the base over it, so they show
   * only the crates that come to rest past the turn, once they have turned onto that leg, and until they turn off it
   * back into the row before. Past the turn nothing is drawn through those lanes' windows but what rides that leg.
   */
  const outOfArm = (i: number) =>
    kind(i) === "arm" && turnsOut(i) ? placed.filter((p) => p.station > i).map((p) => p.item.id) : undefined;

  // how far a station's pad stands in from each side of its bay
  const padIn = (i: number) => (stations[i]?.variant === "arm" ? ARM_IN : 0);
  /** The belt from station `i` to the next: across the aisle where the line turns, else along its row. */
  const beltFrom = (i: number) => {
    const [x, y] = pos(i);
    const { row } = cell(i);
    const reach = padIn(i) + padIn(i + 1);
    return cell(i + 1).row !== row
      ? { at: [x + (W - BELT) / 2, y + D, 0] as Vec3, axis: "y" as const, length: GAP, reverse: false }
      : row === 0
        ? {
            at: [x + W - padIn(i), y + (D - BELT) / 2, 0] as Vec3,
            axis: "x" as const,
            length: GAP + reach,
            reverse: false,
          }
        : {
            at: [x - GAP - padIn(i + 1), y + (D - BELT) / 2, 0] as Vec3,
            axis: "x" as const,
            length: GAP + reach,
            reverse: true,
          };
  };
  /** Where a belt's crates start and where they stop, `inset` inside its ends: their middles, on its top. */
  const beltEnds = ({ at, axis, length, reverse }: ReturnType<typeof beltFrom>, inset = BELT_END): [Vec3, Vec3] => {
    const along = (t: number): Vec3 =>
      axis === "x" ? [at[0] + t, at[1] + BELT / 2, BELT_H] : [at[0] + BELT / 2, at[1] + t, BELT_H];
    const ends: [Vec3, Vec3] = [along(inset), along(length - inset)];
    return reverse ? [ends[1], ends[0]] : ends;
  };

  // Where work goes. A belt runs when the station it feeds runs, and so does the strip across a pad: the belt into a
  // pad and the strip across it are one run, which carries its crates from where the belt starts to where the strip
  // ends, and they ride straight on to the next run while it runs too. A machine gives a running belt out of it work
  // whatever its own status, out of sight inside it; an arm, or a pad, hands on only what reaches it, while it runs,
  // in plain sight. Work reaches it on the run into it, from a machine, or from an arm or a pad that is handing work
  // on itself, or, first in the line, off a crate standing on its pad. Otherwise an arm swings empty, and the run out
  // of it carries nothing. What reaches the end of a run that cannot go on (the next stands still, or the line ends
  // there) lands on a crate standing there, and stays: the crate an arm puts down, or the one riding a pad's strip.
  const feeds: boolean[] = [],
    gives: boolean[] = [],
    carries: boolean[] = [];
  stations.forEach((_, i) => {
    feeds[i] = !items && (i === 0 ? kind(0) !== "machine" : gives[i - 1]);
    gives[i] = kind(i) === "machine" ? !items : active(i) && feeds[i];
    carries[i] = kind(i) === "arm" && gives[i];
  });
  /** The run of crates into station `j`, their middles in order of travel: none into a first station but a pad. */
  const runLine = (j: number): Vec3[] | null => {
    let line: Vec3[];
    if (j > 0) {
      const b = beltFrom(j - 1);
      const [s0, t0] = beltEnds(b, 0),
        [s, t] = beltEnds(b);
      // from a pad the run starts on the seam where its strip meets the belt; into one it rides on across the strip
      line = [kind(j - 1) === "pad" ? s0 : s, kind(j) === "pad" ? t0 : t];
      if (kind(j) === "pad") line.push(...stripLine(j).slice(1));
    } else if (kind(0) === "pad") line = cutLine(stripLine(0), BELT_END, Infinity);
    else return null;
    // a pad last in the line keeps its crate wholly on its strip
    return kind(j) === "pad" && j === n - 1 ? cutLine(line, 0, lengthOf(line) - BELT_END) : line;
  };
  // Runs joined at a pad keep one beat, so a crate reaches the seam as the next starts from it: one crate a beat of an
  // arm's swing (3.2 s) along a stretch an arm picks from or places on, else one every 1.6 s. Each carries as many as
  // ride about as fast as a belt's crates do.
  const touchesArm = (j: number) => kind(j) === "arm" || (j > 0 && kind(j - 1) === "arm");
  const beat: number[] = [];
  for (let j = 0, k = 0; j < n; j = k + 1) {
    for (k = j; k + 1 < n && kind(k) === "pad"; k++);
    const b = Array.from({ length: k - j + 1 }, (_, m) => touchesArm(j + m)).some(Boolean) ? 3.2 : 1.6;
    for (let m = j; m <= k; m++) beat[m] = b;
  }
  const runs = stations.map((_, j) => {
    const line = runLine(j);
    if (!line) return null;
    const length = lengthOf(line);
    const count = Math.max(1, Math.min(Math.round(length / (beat[j] * PACE)), Math.floor(length / 0.75)));
    return { line, length, count, period: count * beat[j], pace: length / (count * beat[j]) };
  });
  /** How many crates the run into station `j` carries: none with tracked items, or where none can come from. */
  const rideCount = (j: number) => {
    const run = runs[j];
    if (items || !run) return 0;
    if (active(j)) return feeds[j] ? run.count : 0;
    // a stopped run holds what rode it, but for one whose work lands on a crate standing at its start
    return stations[j].status === "idle" || (j > 0 && kind(j - 1) !== "machine" && gives[j - 1]) ? 0 : run.count;
  };

  /** The piles: where each one's top crate stands on screen, its count, and the side its count stands on by default. */
  const pilesAt = (unit: number) =>
    placed
      .filter((p) => p.more > 0)
      .map(({ item, station, slot, more }) => {
        const [px, py] = project(restAt(station, slot).at, unit);
        return { id: item.id, station, more, px, py, open: pileSide(station) };
      });
  /** The pennant on the followed item, which a count keeps clear of too. */
  const pennantsAt = (unit: number) =>
    placed
      .filter((p) => p.item.id === highlight && !p.hidden)
      .map(({ station, slot }): ScreenBox => {
        const [px, py] = project(restAt(station, slot).at, unit);
        const [x0, y0, x1, y1] = pennantBox(unit);
        return [px + x0, py + y0, px + x1, py + y1];
      });
  /** Where a pile's count stands on screen on one side of it (or centred over it), its halo included. */
  const countBox = (pile: ReturnType<typeof pilesAt>[number], { side, shift }: CountPlace, unit: number): ScreenBox => {
    const [x0, y0, x1, y1] = moreBox(pile.more, side, unit, shift);
    return [pile.px + x0, pile.py + y0, pile.px + x1, pile.py + y1];
  };

  let labelDepth = -Infinity;
  /**
   * Each station's label: its words, and where it stands at a unit (on a lamp, whose ball is sized in px, its point
   * depends on it), with the details it is sized for (see `raiseLabels`).
   */
  const labels: {
    slot: number;
    depth: number;
    props: IsoLabelProps;
    at: (unit: number) => Pick<IsoLabelProps, "at" | "rise">;
    details: (string | undefined)[];
  }[] = [];
  /** Where each station's label stands when it is on the station's lamp or crossbar (isoStation's). */
  const points: (LabelPoint | undefined)[] = [];
  const build = (codes: boolean) =>
    stations.map((s, i) => {
      const { row } = cell(i);
      const next = stations[i + 1];
      const point = (at: LabelPoint | undefined) => (points[i] = at);
      return isoStation(
        {
          key: s.id,
          at: [pos(i)[0] + padIn(i), pos(i)[1], 0],
          size: [W - 2 * padIn(i), D, 1.3],
          variant: s.variant,
          status: s.status,
          load: s.load,
          code: codes ? codeOf(i) : undefined,
          reverse: row === 1,
        },
        // an arm picks where the crates of the belt into it stop and places where those of the belt out of it start, so
        // the crate it lifts is the one that came, and the one it sets down rides away (or stays, on a stopped belt). With
        // tracked items the belts carry none, and it carries none either: a crate of its own would read as an item
        // nobody counts. A pad's strip turns where the line does, and its rollers turn as fast as its crates ride.
        kind(i) === "arm"
          ? {
              point,
              pick: i > 0 ? beltEnds(beltFrom(i - 1))[1] : undefined,
              place: next ? beltEnds(beltFrom(i))[0] : undefined,
              // its base stands clear of the line tracked items glide along across its pad: inside the turn, if it has one
              turn: turnsOut(i) ? "out" : turnsInto(i) ? "in" : undefined,
              empty: !carries[i],
              stock: carries[i]
                ? {
                    // still crates are never signal: at the start of the line, work waiting to go in (a queued
                    // item's tone); at its end, work done; on a stopped belt, the tone of that belt, as its crates are
                    pick: i === 0 ? STATUS_META.queued.tone : undefined,
                    place: !next
                      ? STATUS_META.done.tone
                      : STATUS_META[next.status].active
                        ? undefined
                        : STATUS_META[next.status].tone,
                  }
                : undefined,
            }
          : kind(i) === "pad"
            ? { point, turn: turnsOut(i) ? "out" : turnsInto(i) ? "in" : undefined, pace: runs[i]!.pace }
            : { point },
      );
    });
  // The stations' numbers are painted on all of them or on none: where one has no room for its number at the unit the
  // scene draws at (a press's low base, a scanner's corner), a line numbered with gaps would read as stations missing.
  // A code is painted on the station's own part, so the two builds differ in nothing else.
  const trial = build(true);
  let unnumbered: IsoPart[] | undefined;
  const plain = (i: number) => (unnumbered ??= build(false))[i];
  /** The crates riding the run into station `j` (see `runs`). */
  const riding = (j: number, key: string): IsoPart[] => {
    const run = runs[j];
    let count = rideCount(j);
    if (!run || !count) return [];
    let line = run.line;
    // at a gate that is down they wait in front of the boom
    const boom = trial[j].apart?.find((p) => p.key === `${stations[j].id}-boom`);
    if (stations[j].variant === "gate" && !active(j) && boom) {
      const meets = (d: number) => {
        const { p } = pointAt(line, d);
        return [0, 1].every(
          (a) => p[a] + C / 2 > boom.at[a] - 0.01 && p[a] - C / 2 < boom.at[a] + boom.footprint[a] + 0.01,
        );
      };
      let d = 0;
      while (d < run.length && !meets(d)) d += 0.01;
      line = cutLine(line, 0, Math.max(0, d - 0.02));
      count = Math.min(count, Math.floor(lengthOf(line) / 0.75));
      if (!count) return [];
    }
    // a belt's crates ride from just inside its ends: reach the line out by that much, and keep only its crates
    const out = (a: Vec3, b: Vec3): Vec3 => {
      const l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
      return [a[0] + ((a[0] - b[0]) / l) * BELT_END, a[1] + ((a[1] - b[1]) / l) * BELT_END, 0];
    };
    const points: [Vec3, Vec3, ...Vec3[]] = [
      out(line[0], line[1]),
      ...line.slice(1, -1).map((p): Vec3 => [p[0], p[1], 0]),
      out(line[line.length - 1], line[line.length - 2]),
    ] as Vec3[] as [Vec3, Vec3, ...Vec3[]];
    return isoConveyor({
      points,
      items: count,
      period: run.period,
      status: stations[j].status,
      // signal only on a run that moves
      tone: STATUS_META[stations[j].status].tone,
      key,
    }).filter((p) => /-crate\d+$/.test(p.key ?? ""));
  };
  /** A crate standing still with its middle at `p`. */
  const stock = (p: Vec3, tone: Tone, key: string) => isoCrate({ at: [p[0] - C / 2, p[1] - C / 2, p[2]], tone, key });
  /** The top of a station, whatever its parts. */
  const top = (p: IsoPart): number => Math.max(...[p, ...(p.apart ?? [])].map((q) => q.at[2] + (q.height ?? 0)));
  /** Where each member of a crew stands (its far bottom corner), at every station: the labels keep them in sight. */
  const crews: Vec3[] = [];

  stations.forEach((s, i) => {
    const [x, y] = pos(i);
    const { row } = cell(i);
    const hgt = s.variant === "dock" ? 0.22 : 1.3;
    const next = stations[i + 1];
    const chosen = s.id === selected;
    // numbered or not as the unit the scene draws at allows the whole line (see `layoutAt`)
    const station: IsoPart = {
      ...trial[i],
      render: (ctx) => (layoutAt(ctx.unit).codes ? trial[i] : plain(i)).render(ctx),
    };
    // over a gate in the front row, clear of its boom raised, whatever its status: the label stays put as it swings
    const gateTop =
      s.variant === "gate" ? top(isoStation({ variant: "gate", status: "running", size: [W, D, 1.3] })) : hgt;
    // a click on the machine selects it too, on an arm (which stands apart from its pad) as well
    const target = (p: IsoPart): IsoPart => ({
      ...p,
      render: (ctx) => h("g", selectTarget(s.id), p.render(ctx)),
    });
    // An arm's, a gate's or a scanner's label hangs from the top of its lamp, and a press's from its crossbar: their
    // pads and bases leave nothing at a corner to point at, and a pole standing there crosses nothing. Over a gate, its flag
    // clears the raised boom whatever its status, so the label stays put as the boom swings.
    const point = points[i];
    // Any other front-row label stands in front of the station; on a dock, behind the code painted at the pad's near
    // edge. Where a lamp's ball stands depends on the unit, and so does how far a gate's raised boom reaches over it.
    const placeAt = (unit: number): Pick<IsoLabelProps, "at" | "rise"> => {
      const labelAt: Vec3 =
        (point && labelPointAt(point, unit)) ??
        (row === 0
          ? [x + 0.2, y + 0.2, hgt]
          : s.variant === "dock"
            ? [x + 0.2, y + D - Math.min(0.7, Math.max(0.2, 18 / unit)), hgt]
            : [x + 0.2, y + D - 0.2, hgt]);
      const baseRise = row === 1 ? 18 : s.variant === "dock" ? 42 : 30;
      return {
        at: labelAt,
        rise: s.variant === "gate" ? Math.max(baseRise, Math.ceil((gateTop - labelAt[2]) * unit) + 4) : baseRise,
      };
    };
    const { at: labelAt } = placeAt(unit);
    // The labels are the stations' stops for the keyboard, which meets them in the order they are drawn: in line
    // order, then. Each is drawn at its own depth, or just after the label before it where the line comes back toward
    // the reader (a U's front row), which no label there overlaps.
    labelDepth = Math.max(labelAt[0] + labelAt[1] + labelAt[2] * 0.01, labelDepth + 1e-3);
    parts.push(
      selectable || chosen
        ? {
            ...station,
            apart: selectable ? station.apart?.map((p) => (p.travel ? p : target(p))) : station.apart,
            // a click on the machine selects it too; the label is the one stop for the keyboard
            render: (ctx) =>
              h(
                "g",
                selectable ? selectTarget(s.id) : null,
                station.render(ctx),
                chosen &&
                  h("polygon", {
                    key: "selected",
                    points: silhouette(
                      add(ctx.offset, [x - 0.12, y - 0.12, 0]),
                      [W + 0.24, D + 0.24, hgt + 0.12],
                      ctx.unit,
                    ),
                    fill: "none",
                    stroke: "var(--color-ink)",
                    ...screenStroke(2),
                  }),
              ),
          }
        : station,
    );
    const loaded = s.load !== undefined && Number.isFinite(s.load);
    const detail =
      s.detail ??
      (s.variant === "gate" && s.status === "blocked"
        ? "Needs you"
        : loaded
          ? `${formatPercent(s.load!)} load`
          : STATUS_META[s.status].label);
    // its label, placed once every label's place is known (below)
    labels.push({
      slot: parts.push(null) - 1,
      depth: labelDepth,
      props: {
        key: `${s.id}-label`,
        ...placeAt(unit),
        title: s.label,
        status: s.status,
        detail,
        select: selectable ? s.id : undefined,
        selected: chosen || undefined,
      },
      at: placeAt,
      // its second line, by default, changes with the station's status, or its load: its place is kept for the widest
      details: s.detail !== undefined ? [detail] : [detail, ...defaultDetails(s)],
    });
    if (next) {
      // its rollers turn as fast as the crates of the run it belongs to ride (see `runs`), and it carries them
      const run = beltFrom(i);
      const pace = runs[i + 1]!.pace;
      const belt = isoConveyor({
        key: `${s.id}-belt`,
        ...run,
        status: stations[i + 1].status,
        items: 0,
        period: Math.max(run.length - 2 * BELT_END, 0.01) / pace,
      });
      const crates = riding(i + 1, `${s.id}-belt`);
      parts.push(crates.length ? { ...belt, apart: [...(belt.apart ?? []), ...crates] } : belt);
      lane(
        `${s.id}-belt`,
        [run.at[0], run.at[1], BELT_H],
        run.axis === "y" ? [BELT, run.length] : [run.length, BELT],
        outOfArm(i),
      );
    }
    if (kind(i) === "pad") {
      // first in the line, what rides its strip, and the crate standing where it starts; at the end of a run that
      // cannot go on, the crate standing where it stops (never signal: see the arm's stock)
      if (i === 0) parts.push(...riding(0, `${s.id}-pad`));
      const run = runs[i]!;
      if (!items && active(i) && feeds[i]) {
        if (i === 0) parts.push(stock(run.line[0], STATUS_META.queued.tone, `${s.id}-in-stock`));
        if (!next || !active(i + 1))
          parts.push(
            stock(
              run.line[run.line.length - 1],
              next ? STATUS_META[next.status].tone : STATUS_META.done.tone,
              `${s.id}-out-stock`,
            ),
          );
      }
      // tracked items ride its strip in plain sight; at a gate, on either side of the boom, which may lie across it
      const boom = station.apart?.find((p) => p.key === `${s.id}-boom`);
      station.apart
        ?.filter((p) => /-(strip\d+|table)$/.test(p.key ?? ""))
        .forEach((p, k) => {
          const [px, py] = p.at,
            [pw, pd] = p.footprint;
          const cuts: [number, number][] =
            boom && boom.at[0] < px + pw && boom.at[0] + boom.footprint[0] > px
              ? [
                  [px, boom.at[0]],
                  [boom.at[0] + boom.footprint[0], px + pw],
                ]
              : [[px, px + pw]];
          cuts.forEach(
            ([x0, x1], c) => x1 - x0 > 0.01 && lane(`${s.id}-strip${k}-${c}`, [x0, py, BELT_H], [x1 - x0, pd]),
          );
        });
    }
    if (kind(i) === "arm") {
      // tracked items glide across an arm's pad from the belt into it to the belt out of it, beside its base (which
      // stands clear of their line, see isoStation): in plain sight all the way, in a lane over each leg of the line,
      // as narrow as a crate so the base stands wholly beside it
      const x0 = x + padIn(i),
        x1 = x + W - padIn(i);
      const line = stripLine(i);
      line.slice(1).forEach((q, k) => {
        const p = line[k];
        const a = p[0] !== q[0] ? 0 : 1;
        const sign = q[a] > p[a] ? 1 : -1;
        // the corner goes with the leg into it
        const from = p[a] + (k > 0 ? sign * BAND : 0),
          to = q[a] + (k < line.length - 2 ? sign * BAND : 0);
        const lo = [Math.min(from, to), p[1 - a] - BAND],
          hi = [Math.max(from, to), p[1 - a] + BAND];
        const [bx0, bx1] = a === 0 ? [lo[0], hi[0]] : [lo[1], hi[1]],
          [by0, by1] = a === 0 ? [lo[1], hi[1]] : [lo[0], hi[0]];
        const [cx0, cx1, cy0, cy1] = [Math.max(bx0, x0), Math.min(bx1, x1), Math.max(by0, y), Math.min(by1, y + D)];
        if (cx1 - cx0 > 0.01 && cy1 - cy0 > 0.01)
          lane(`${s.id}-pad${k}`, [cx0, cy0, PAD_TOP], [cx1 - cx0, cy1 - cy0], k > 0 ? outOfArm(i) : undefined);
      });
    }
    // the floor before the first station, up to its pad (an arm's stands in from the edge of its bay)
    if (i === 0 && s.variant !== "dock") lane(s.id, [x - GAP, y + (D - BELT) / 2, 0], [GAP + padIn(0), BELT]);
    // In front of each station, nothing shares space (shared space has no right drawing order): the queue's pile
    // on the left, the crew in lanes of their own to its right, and the rovers' aisle beyond both.
    // The crew, in one row in front of the station: at work each walks a stretch of its own along it, otherwise
    // they wait at its start. One row, never passing each other, so each is drawn in the right order against the
    // others and the rovers, whatever their clocks. The row starts past the station's code, which it would stand in
    // front of; where the line turns, a belt runs down the middle of the front, so it starts past that. Where the line
    // turns into a scanner, a gate or an arm, the code stands in the pad's near right corner (see isoStation): the row
    // stands half a step further out, where it passes in front of the code on screen without standing on it, and
    // starts where a turning station's does; the queue's pile there stands 0.3 further out too, so the crew bobbing
    // at its side stays clear of it on screen at any unit (an agent's antenna and bob shrink with a small unit).
    const crew = Math.min(s.agents ?? 0, 3);
    const turns = !!next && cell(i + 1).row !== row;
    const codeRight = turnsInto(i) && (s.variant === "scanner" || s.variant === "gate" || s.variant === "arm");
    if (s.queue && !items)
      parts.push(
        isoStack({ key: `${s.id}-queue`, at: [x - 0.3, y + D + (codeRight ? 0.42 : 0.12), 0], count: s.queue }),
      );
    const cy = y + D + (codeRight ? 0.8 : 0.3);
    for (let a = 0; a < crew; a++) {
      const cx = x + (turns || codeRight ? 1.55 : 1.4) + a * 0.6;
      crews.push([cx - AGENT_HALF, cy - AGENT_HALF, 0]);
      parts.push(
        isoAgent({
          key: `${s.id}-agent${a}`,
          at: [cx - AGENT_HALF, cy - AGENT_HALF, 0],
          status: active(i) ? "running" : "idle",
          ...(active(i) && {
            route: [
              [cx, cy, 0],
              [cx + 0.2, cy, 0],
            ],
            loop: "shuttle" as const,
            period: 3.2 + a * 0.9,
            delay: a * 1.3,
          }),
        }),
      );
    }
  });

  // What the labels leave in sight, at a unit. Where the line turns into a pad and something rides its strip, along y
  // and on along x, the work riding it, under where the labels nearby hang (each place a crate passes there, on its way
  // or resting): anonymous work rides it while its run carries crates or one stands at its end; tracked work rests on a
  // dock's, whatever is on it now (it only passes over another's). Every place a tracked crate can rest, at every
  // station, and the pennant it would fly if followed, whether or not one rests there now, so the labels stand still
  // as work moves: a front-row label never hangs over the queue at the station behind it, nor a dock's over the work
  // on it. The crews, all the way along their walk whether they work or wait (a U's front-row labels hung over the
  // crews of the back row). And the stations' codes.
  const keptAt = (unit: number, codes: ScreenBox[]): ScreenBox[] => {
    const kept: ScreenBox[] = [...codes, ...crews.map((at) => crewBox(at, unit))];
    stations.forEach((s, i) => {
      if (kind(i) !== "pad" || !turnsInto(i)) return;
      const rides = items
        ? s.variant === "dock"
        : rideCount(i) > 0 || (active(i) && feeds[i] && !(i + 1 < n && active(i + 1)));
      if (!rides) return;
      const line = stripLine(i);
      for (let k = 0; k <= Math.ceil(lengthOf(line) / 0.1); k++) {
        const [cx, cy] = pointAt(line, k * 0.1).p;
        kept.push(crateBox([cx - C / 2, cy - C / 2, BELT_H], unit));
      }
    });
    if (items)
      stations.forEach((_, i) => {
        for (let k = 0; k < room(i); k++) {
          const [px, py] = project(restAt(i, k).at, unit);
          const [x0, y0, x1, y1] = pennantBox(unit);
          kept.push(crateBox(restAt(i, k).at, unit), [px + x0, py + y0, px + x1, py + y1]);
        }
      });
    return kept;
  };
  // Each pile's count takes the first of a few places by its pile that is clear of every label's box (its focus ring
  // included), every station's code, the pennant on the followed item and the counts placed before it: on the pile's
  // open side, centred over it, on its other side (over the crate next to it), on its open side a little higher, then
  // down beside the pile on its open side, level with the middle of the top crate's side, with its foot, and below it.
  // Where none is clear (a tall label hangs over the pile), the nearest clear place just past what covers one of those,
  // above it, below it or to a side (and past what that one meets in turn); failing that, the one that covers least.
  // It is drawn over the labels' poles on a halo (see `COUNT_LAYER`), so a pole passing behind it is broken there and
  // its figures stay readable.
  const covers = (a: ScreenBox, b: ScreenBox) =>
    Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const countsAt = (unit: number, clear: ScreenBox[]) => {
    const countAt = new Map<string, CountPlace>();
    const half = C * ISO_COS * unit;
    const taken: ScreenBox[] = [...clear, ...pennantsAt(unit)];
    // each station's body on screen (not what stands apart from it: an arm's links, a gate's boom, a lamp)
    const outlines = trial.map((st) => {
      const corners = silhouette(st.at, [...st.footprint, st.height ?? 0], unit)
        .split(" ")
        .map((c) => c.split(",").map(Number) as [number, number]);
      const [xs, ys] = [0, 1].map((k) => corners.map((c) => c[k]));
      const bounds: ScreenBox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      return { corners, bounds };
    });
    for (const pile of pilesAt(unit)) {
      const { open } = pile;
      // beside the top crate, 1px past its corner, its baseline 3px below the point `down` of the way down its side
      // (from where `moreBox` puts it: 2px left of the lid's middle or 5.5px right of it, 5px over the lid)
      const beside = (down: number): CountPlace => ({
        side: open,
        shift: [open === "left" ? -half - 3 : half - 4.5, C * unit * down + 8],
      });
      const places: CountPlace[] = [
        { side: open },
        { side: undefined },
        { side: open === "left" ? "right" : "left" },
        { side: open, shift: [0, -COUNT_UP] },
        beside(0.5),
        beside(1),
        beside(2),
      ];
      const grown = (place: CountPlace): ScreenBox => {
        const [x0, y0, x1, y1] = countBox(pile, place, unit);
        return [x0 - COUNT_GAP, y0 - COUNT_GAP, x1 + COUNT_GAP, y1 + COUNT_GAP];
      };
      const cover = (place: CountPlace) => taken.reduce((sum, b) => sum + covers(grown(place), b), 0);
      // of the places clear of all that, the first that stands on no other station (where it would read as that
      // station's count), else the one that stands least on one
      const onOthers = (place: CountPlace) => {
        const box = grown(place);
        return outlines.reduce(
          (sum, { bounds, corners }, i) =>
            sum + (i === pile.station || !covers(box, bounds) ? 0 : areaUnder(box, corners)),
          0,
        );
      };
      let best = { place: places[0], cover: Infinity },
        least = Infinity;
      for (const place of places) {
        const c = cover(place);
        if (c > 0) {
          if (least === Infinity && c < best.cover) best = { place, cover: c };
          continue;
        }
        const on = onOthers(place);
        if (on < least) [best, least] = [{ place, cover: 0 }, on];
        if (!on) break;
      }
      // where every place stands on another station (a short belt to it), past that station's edge, by the least it
      // takes, if that is clear
      if (least > 0 && least < Infinity) {
        const past: { place: CountPlace; by: number }[] = [];
        for (const place of places) {
          const box = grown(place);
          const [sx, sy] = place.shift ?? [0, 0];
          outlines.forEach(({ bounds: b }, i) => {
            if (i === pile.station || !covers(box, b)) return;
            for (const [dx, dy] of [
              [b[2] - box[0], 0],
              [b[0] - box[2], 0],
              [0, b[1] - box[3]],
              [0, b[3] - box[1]],
            ])
              past.push({ place: { side: place.side, shift: [sx + dx, sy + dy] }, by: Math.hypot(dx, dy) });
          });
        }
        past.sort((a, b) => a.by - b.by);
        const clear = past.find(({ place }) => !cover(place) && !onOthers(place));
        if (clear) best = { place: clear.place, cover: 0 };
      }
      // past what covers each place, by the least it takes, twice over: the nearest clear one
      for (let round = 0, from = places; best.cover > 0 && round < 2; round++) {
        const next: { place: CountPlace; by: number }[] = [];
        for (const place of from) {
          const box = grown(place);
          const [sx, sy] = place.shift ?? [0, 0];
          for (const b of taken.filter((b) => covers(box, b) > 0))
            for (const [dx, dy] of [
              [0, b[1] - box[3]],
              [0, b[3] - box[1]],
              [b[0] - box[2], 0],
              [b[2] - box[0], 0],
            ])
              next.push({ place: { side: place.side, shift: [sx + dx, sy + dy] }, by: Math.hypot(dx, dy) });
        }
        next.sort((a, b) => a.by - b.by);
        const clear = next.find(({ place }) => !cover(place));
        if (clear) best = { place: clear.place, cover: 0 };
        from = next.map((n) => n.place);
      }
      countAt.set(pile.id, best.place);
      taken.push(countBox(pile, best.place, unit));
    }
    return countAt;
  };
  /**
   * What depends on the unit the scene draws at, which may not be this one (the line's parts in a scene of the app's,
   * at a unit of its own): whether the stations are numbered, where each label stands, the space each takes on screen,
   * and where each pile's count does. Worked out once a unit.
   */
  const layouts = new Map<number, { codes: boolean; labels: IsoPart[]; sized: IsoPart[][]; crates: IsoLaneCrate[] }>();
  const layoutAt = (unit: number) => {
    let layout = layouts.get(unit);
    if (layout) return layout;
    const painted = trial.map((st, i) => codeBox(st, codeOf(i), unit));
    const codes = painted.every(Boolean) ? (painted as ScreenBox[]) : [];
    // The labels stand as they would with any tracked work at all: a count never moves or raises one.
    const props = labels.map((l) => ({ ...l.props, ...l.at(unit) }));
    const hung = raiseLabels(
      props,
      unit,
      keptAt(unit, codes),
      labels.map((l) => l.details),
    );
    const placed = props.map((p, k) => ({ ...p, rise: hung.rise[k], side: hung.side[k], step: hung.step[k] }));
    layout = {
      codes: codes.length > 0,
      labels: placed.map((p) => isoLabel(p)),
      // each label as it stands with each of the words it is sized for: its space on screen is the widest of them, so
      // the scene's frame (and with `fit`, the drawing's scale) stands still as its second line changes. With the 3px
      // its focus ring and its shadow take as a button or when chosen, whether it is either now (as where it is placed,
      // see `raiseLabels`): the frame stands still as `selected` changes, on a floor the reader cannot select from too
      sized: placed.map((p, k) =>
        labels[k].details.map((detail) => isoLabel({ ...p, detail, select: p.select ?? "" })),
      ),
      crates: crates(countsAt(unit, [...hung.boxes, ...codes])),
    };
    layouts.set(unit, layout);
    return layout;
  };
  // With tracked work, each label's pole and point are drawn in a layer of their own, under the counts (its box over
  // them).
  labels.forEach(({ slot, depth, props }, k) => {
    const label: IsoPart = {
      ...isoLabel(props),
      depth,
      render: (ctx) => layoutAt(ctx.unit).labels[k].render(ctx),
      screen: (ctx) => {
        const boxes = layoutAt(ctx.unit).sized[k].map((l) => l.screen!(ctx));
        return [
          Math.min(...boxes.map((b) => b[0])),
          Math.min(...boxes.map((b) => b[1])),
          Math.max(...boxes.map((b) => b[2])),
          Math.max(...boxes.map((b) => b[3])),
        ];
      },
    };
    if (!items) return (parts[slot] = label);
    const pole = (c: VChild) =>
      typeof c === "object" && c !== null && (c.key === "leader" || c.key === "point" || c.key === "step");
    const only = (keep: boolean) => (ctx: IsoCtx) => {
      const node = label.render(ctx) as VNode;
      return { ...node, children: node.children.filter((c) => pole(c) === keep) };
    };
    parts[slot] = {
      ...label,
      render: only(false),
      apart: [{ ...label, key: `${props.key}-pole`, layer: POLE_LAYER, screen: undefined, render: only(true) }],
    };
  });
  // A lane's window reaches no higher than the crates it carries need (a pennant has a window of its own): anything
  // taller would show a crate passing behind the lane, over what stands in front of it. Where crates rest (a crate
  // belongs to the lane its middle is over, which draws its focus ring), room for the ring round each, 0.15 out and
  // 2px wide, and where the ring reaches past the lane's far side, as much again as it reaches: the window's top
  // stands back with that side, and would cut the ring's top. Where crates only pass, room for the frame round the
  // reader's choice.
  const resting = stations.flatMap((_, i) => Array.from({ length: room(i) }, (_, k) => restAt(i, k).at));
  laneSlots.forEach(({ slot, ...lane }) => {
    const { at, size } = lane;
    const homes = resting.filter((p) => [0, 1].every((a) => p[a] + C / 2 >= at[a] && p[a] + C / 2 < at[a] + size[a]));
    const past = Math.max(0, ...homes.flatMap((p) => [0, 1].map((a) => at[a] - (p[a] - 0.15))));
    // drawn at the unit the scene draws at: its window's room for a ring is in px, and so is where a pile's count stands
    const drawn = new Map<number, IsoPart>();
    const laneAt = (unit: number) => {
      let part = drawn.get(unit);
      if (!part) {
        const above = homes.length ? 0.15 + past + 2 / unit : 0.07 + 1.5 / unit;
        const height = Math.max(BELT_H - at[2], 0) + C + above;
        drawn.set(unit, (part = isoLane({ ...lane, height, crates: layoutAt(unit).crates, selectable })));
      }
      return part;
    };
    const own = laneAt(unit);
    parts[slot] = {
      ...own,
      render: (ctx) => laneAt(ctx.unit).render(ctx),
      apart: own.apart?.map((p, j) => ({
        ...p,
        render: (ctx) => laneAt(ctx.unit).apart![j].render(ctx),
        screen: p.screen && ((ctx) => laneAt(ctx.unit).apart![j].screen!(ctx)),
      })),
    };
  });

  const working = stations.some((s) => STATUS_META[s.status].active);
  // The aisle, in front of the piles and the crews (which reach 1.04 in front of the stations). Each rover shuttles a
  // lane of its own, a cart's width from the next: movers on different clocks are ordered against each other only
  // where one passes wholly beyond the other, so carts that could meet would be drawn in no particular order. In a U the lanes stop
  // short of the belt that turns the line, and start further left when there is only one column.
  const lastX = left + (cols - 1) * (W + GAP);
  const end = u ? lastX + (W - BELT) / 2 - 0.4 : floorW - MARGIN - 0.3;
  // In a line the aisle runs along the floor's near edge, where its title is painted (11px type, 10px in from the
  // corner): each cart starts past it, far enough along that it (0.62 long, 0.46 wide, centred on its lane) stands clear
  // of it on screen.
  const titleEnd = title && !u ? (10 + labelWidth(title, 11)) / unit : 0;
  // Each cart's route and clock are its own, whatever the count, so the carts already there stay where they are as
  // carts come and go: its start clears the title on the shallowest floor that draws it (the floor grows for a second
  // and a third lane, taking its near edge and the title further from the carts), and its delay and where it parks
  // before the line has run are kept for it among the most a floor draws. The first parks halfway along.
  const PARK = [1 / 2, 1 / 6, 5 / 6];
  for (let r = 0; r < lanes; r++) {
    const period = 9 + r * 2.5;
    const ly = MARGIN + D + LANE0 + r * LANE;
    const pastTitle = titleEnd && titleEnd + (ly - MARGIN - D) + 0.6 - front(r + 1) + 22 / unit;
    const start = Math.min(Math.max(MARGIN + 0.3, pastTitle), end - 1);
    const route: [Vec3, Vec3] = [
      [start, ly, 0],
      [end, ly, 0],
    ];
    parts.push(
      isoRover(
        {
          key: `rover${r}`,
          route,
          loop: "shuttle",
          status: working ? "running" : "idle",
          carrying: r % 2 === 0 ? "info" : undefined,
          period,
          delay: (r * period) / ROVERS,
          progress: PARK[r],
        },
        // when the line stops, a cart stops where it is, and sets off from there when the line runs again
        { held: route },
      ),
    );
  }

  return {
    extent: [floorW, floorD, 2.7],
    unit,
    label: label || (n ? `Factory floor. ${summary}.` : "Factory floor, no stations."),
    parts,
    fit,
    selectable,
    class: className,
  };
}
