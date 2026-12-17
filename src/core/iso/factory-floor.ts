import { formatPercent } from "../format";
import { STATUS_META, type Status, type Tone } from "../status";
import { selectTarget } from "../ui/selectable";
import { h } from "../vnode";
import { isoLane, moreBox, pennantBox, type IsoLaneCrate } from "./lane";
import { isoAgent, isoConveyor, isoCrate, isoFloor, isoLabel, isoPipe, isoStack, type IsoLabelProps } from "./parts";
import { add, ISO_COS, project, silhouette, type Vec3 } from "./projection";
import { isoRover } from "./rover";
import { isoStation, type IsoStationProps } from "./station";
import type { IsoChild, IsoPart, IsoSceneProps, ScreenBox } from "./scene";

export interface FloorStation {
  id: string;
  label: string;
  status: Status;
  variant?: IsoStationProps["variant"];
  /** 0–1 utilisation. */
  load?: number;
  /** Units of work waiting in front of this station. */
  queue?: number;
  /** Workers currently assigned here. */
  agents?: number;
  /** Overrides the label's second line (by default the load, or the status; "Needs you" at a blocked gate). */
  detail?: string;
}

export interface FloorItem {
  /** Identity, e.g. "WO-1093". The crate glides along the belts when `at` changes. */
  id: string;
  /** Id of the station it is at. */
  at: string;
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
  /** Draws a rework loop from one station back to an earlier one (both by id). */
  rework?: { from: string; to: string; active?: boolean };
  /**
   * Tracked work items. Each is a crate waiting on the belt into its station (on the pad, for a dock; on the floor
   * before it, for a first station that is not a dock); change an item's `at` and it travels there, along the line: in
   * a U it changes rows only on the belt across where the line turns. Its status shows in its texture or glyph as well
   * as its colour. Replaces the anonymous belt crates and queue stacks.
   */
  items?: FloorItem[];
  /**
   * Id of the item the app follows: the one this view is about (the current job, the run on screen). Drawn in signal
   * with a pennant: a solid lid, its sides keeping its status texture (solid when its status shows by a glyph). It is
   * always given a place in its station's row. The reader's choice is `selected`; an item that is both needs only
   * `selected`, unless the app also follows it.
   */
  highlight?: string;
  /** Carts that shuttle along the aisle. They drive while any station is running. Default 0. */
  rovers?: number;
  /** Name painted on the floor. */
  title?: string;
  /**
   * Pixels per world unit. Default 32. With `fit`, how large labels are against the machines: on a narrow container,
   * a smaller unit (16–20) keeps them readable. Labels never overlap: where they would meet, their poles grow.
   */
  unit?: number;
  /**
   * Fill the container's width at any size, growing as well as shrinking; labels scale with the drawing. On a narrow
   * container pair it with a smaller `unit`.
   */
  fit?: boolean;
  /**
   * Id of the station or item the reader chose (what `onSelect` reported): framed in ink, and a station's label
   * raised on a hard shadow. A selected item is always given a place in its station's row, like `highlight`, so
   * passing the same id to both is unnecessary: use `highlight` for what the app follows, `selected` for the
   * reader's choice.
   */
  selected?: string;
  /**
   * Stations and items are buttons that report `onSelect` with their id: a station by its label (a click on the
   * machine works too), an item from the belt or pad it rests on. Set by the shell when `onSelect` is passed.
   */
  selectable?: boolean;
  class?: string;
}

const AGENT_HALF = 0.19;
/** The rovers' lanes: the first, clear of the queue piles, and the step to the next (a cart is 0.46 wide). */
const LANE0 = 1.32,
  LANE = 0.5;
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

/** How many crates a station shows side by side. The last place becomes a pile when more are waiting. */
export const FLOOR_SLOTS = 4;

/**
 * Decide where each tracked item sits at its station. Up to `FLOOR_SLOTS` stand in a row in arrival order (or as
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

/** How far apart labels keep on screen, in px, beyond the reach of their focus rings and shadows. */
const LABEL_GAP = 2;

/**
 * Raise the poles of labels that would meet, so that no two of them overlap on screen and none covers another's pole
 * or point, or any of the boxes in `keep` (what must stay in sight under them). A label hangs to the right of its pole,
 * so where one reaches over the pole of a label to its right, it must stand above that label: they are placed from
 * right to left, each on the shortest pole (at least its own `rise`) that clears the labels already placed, every point
 * and every box kept. Returns the rise of each label, in order, and what each draws: its box (its focus ring
 * included), its pole and its point.
 */
function raiseLabels(
  labels: IsoLabelProps[],
  unit: number,
  keep: ScreenBox[] = [],
): { rise: number[]; boxes: ScreenBox[]; poles: ScreenBox[]; points: ScreenBox[] } {
  const ctx = { unit, pid: "", offset: [0, 0, 0] as Vec3 };
  type Box = [x0: number, y0: number, x1: number, y1: number];
  // each label's box as drawn on its point (rise 0), with the 3px its focus ring and shadow take as a button: isoLabel
  // gives its sides and top as its box on screen
  const flags = labels.map((props) => {
    const [x0, top, x1] = isoLabel({ ...props, rise: 0, select: "" }).screen!(ctx);
    const [ax, ay] = project(props.at, unit);
    return { ax, ay, x0, x1, top, bottom: ay + 3 };
  });
  const rise = labels.map((p) => p.rise ?? 26);
  const points = flags.map(({ ax, ay }): Box => [ax - 2, ay - 2, ax + 2, ay + 2]);
  const taken: Box[] = [...keep, ...points];
  const meets = (a: Box, b: Box) =>
    a[0] < b[2] + LABEL_GAP && b[0] < a[2] + LABEL_GAP && a[1] < b[3] + LABEL_GAP && b[1] < a[3] + LABEL_GAP;
  const order = flags.map((_, i) => i).sort((i, j) => flags[j].ax - flags[i].ax || flags[j].ay - flags[i].ay || i - j);
  for (const i of order) {
    const { ax, ay, x0, x1, top, bottom } = flags[i];
    const box = (): Box => [x0, top - rise[i], x1, bottom - rise[i]];
    // up past whatever it meets, until it meets nothing: each step clears one more thing, and never comes back down
    for (let hit = taken.find((t) => meets(box(), t)); hit; hit = taken.find((t) => meets(box(), t)))
      // to a whole pixel past it, and never back onto its edge by rounding
      rise[i] = Math.ceil(bottom - hit[1] + LABEL_GAP + 1e-6);
    taken.push(box(), [ax - 0.5, ay - rise[i], ax + 0.5, ay]);
  }
  return {
    rise,
    boxes: flags.map(({ x0, x1, top, bottom }, i): Box => [x0, top - rise[i], x1, bottom - rise[i]]),
    poles: flags.map(({ ax, ay }, i): Box => [ax - 0.5, ay - rise[i], ax + 0.5, ay]),
    points,
  };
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
  title,
  unit = 32,
  fit,
  selected,
  selectable,
  class: className,
}: FactoryFloorProps): IsoSceneProps {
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
  const lanes = Math.min(3, Math.max(0, Math.floor(rovers) || 0));
  const floorD = MARGIN + rows * D + (rows - 1) * GAP + (u ? 1.9 : Math.max(1.9, LANE0 + (lanes - 1) * LANE + 0.43));
  // Back row runs left→right; the front row comes home right→left.
  const cell = (i: number) => (i < cols ? { col: i, row: 0 } : { col: cols - 1 - (i - cols), row: 1 });
  const pos = (i: number): [number, number] => [left + cell(i).col * (W + GAP), MARGIN + cell(i).row * (D + GAP)];
  // the station the line turns into: its work arrives along y, on the belt from the station behind it
  const turnsInto = (i: number) => i > 0 && cell(i - 1).row !== cell(i).row;
  // The rework loop's run: between the rows of a U; in a line, on the floor between the crews and the rovers' aisle
  const aisle = MARGIN + D + (u ? 2.05 : 1.18);
  // what waits at each station: the tracked items there when there are any, else its `queue`
  const waiting = (s: FloorStation) => {
    if (!items) return s.queue ? `, ${s.queue} queued` : "";
    const here = items.filter((item) => item.at === s.id).length;
    return here ? `, ${here} ${here === 1 ? "item" : "items"}` : "";
  };
  const summary = stations
    .map((s) => `${s.label} ${STATUS_META[s.status].label.toLowerCase()}${waiting(s)}`)
    .join("; ");

  const parts: IsoChild[] = [isoFloor({ size: [floorW, floorD], title })];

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
  /** Where each pile's count stands, by the id of its top crate: chosen once the labels are placed (below). */
  const countAt = new Map<string, CountPlace>();
  const crates = (): IsoLaneCrate[] =>
    placed.map(({ item, station, slot, more, hidden }): IsoLaneCrate => ({
      id: item.id,
      status: item.status,
      highlight: item.id === highlight,
      more,
      moreSide: more ? countAt.get(item.id)?.side : undefined,
      moreShift: more ? countAt.get(item.id)?.shift : undefined,
      hidden,
      selected: item.id === selected ? true : undefined,
      label: selectable
        ? `${item.id}, ${STATUS_META[item.status ?? "queued"].label.toLowerCase()}, at ${stations[station].label}${more ? `, and ${more} more` : ""}`
        : undefined,
      ...rest(station, slot),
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
  const piles = placed
    .filter((p) => p.more > 0)
    .map(({ item, station, slot, more }) => {
      const [px, py] = project(rest(station, slot).at, unit);
      return { id: item.id, more, px, py, open: pileSide(station) };
    });
  /** The pennant on the followed item, which a count keeps clear of too. */
  const pennants = placed
    .filter((p) => p.item.id === highlight && !p.hidden)
    .map(({ station, slot }): ScreenBox => {
      const [px, py] = project(rest(station, slot).at, unit);
      const [x0, y0, x1, y1] = pennantBox(unit);
      return [px + x0, py + y0, px + x1, py + y1];
    });
  /** Where a pile's count stands on screen on one side of it (or centred over it), its halo included. */
  const countBox = (pile: (typeof piles)[number], { side, shift }: CountPlace): ScreenBox => {
    const [x0, y0, x1, y1] = moreBox(pile.more, side, unit, shift);
    return [pile.px + x0, pile.py + y0, pile.px + x1, pile.py + y1];
  };
  /** The count a pole standing on `at`, `rise` px tall, would pass through, if any: a 1px line, kept `LABEL_GAP` clear. */
  const crossed = (counts: ScreenBox[], at: Vec3, rise: number) => {
    const [ax, ay] = project(at, unit);
    const reach = LABEL_GAP + 0.5;
    return counts.find(([x0, y0, x1, y1]) => ax > x0 - reach && ax < x1 + reach && ay - rise < y1 && ay > y0);
  };
  /** A label's point moved along x until its pole passes no count: right while it stays short of `max`, else left. */
  const clearOfCounts = (counts: ScreenBox[], at: Vec3, rise: number, min: number, max: number): Vec3 => {
    const reach = LABEL_GAP + 0.5 + 1e-6;
    const step = (dir: 1 | -1, limit: number) => {
      let p: Vec3 = at;
      for (let c = crossed(counts, p, rise); c; c = crossed(counts, p, rise)) {
        const ax = project(p, unit)[0];
        const x = p[0] + (dir > 0 ? c[2] + reach - ax : c[0] - reach - ax) / (ISO_COS * unit);
        if (dir > 0 ? x > limit : x < limit) return null;
        p = [x, p[1], p[2]];
      }
      return p;
    };
    return crossed(counts, at, rise) ? (step(1, max) ?? step(-1, min) ?? at) : at;
  };

  let labelDepth = -Infinity;
  const labels: { slot: number; depth: number; props: IsoLabelProps }[] = [];
  const built = stations.map((s, i) => {
    const { row } = cell(i);
    const next = stations[i + 1];
    return isoStation(
      {
        key: s.id,
        at: [pos(i)[0] + padIn(i), pos(i)[1], 0],
        size: [W - 2 * padIn(i), D, 1.3],
        variant: s.variant,
        status: s.status,
        load: s.load,
        code: String(i + 1).padStart(2, "0"),
        reverse: row === 1,
      },
      // an arm picks where the crates of the belt into it stop and places where those of the belt out of it start, so
      // the crate it lifts is the one that came, and the one it sets down rides away (or stays, on a stopped belt). With
      // tracked items the belts carry none, and it carries none either: a crate of its own would read as an item
      // nobody counts. A pad's strip turns where the line does, and its rollers turn as fast as its crates ride.
      kind(i) === "arm"
        ? {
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
          ? { turn: turnsOut(i) ? "out" : turnsInto(i) ? "in" : undefined, pace: runs[i]!.pace }
          : undefined,
    );
  });
  /** The crates riding the run into station `j` (see `runs`). */
  const riding = (j: number, key: string): IsoPart[] => {
    const run = runs[j];
    let count = rideCount(j);
    if (!run || !count) return [];
    let line = run.line;
    // at a gate that is down they wait in front of the boom
    const boom = built[j].apart?.find((p) => p.key === `${stations[j].id}-boom`);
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
      running: active(j),
      // signal only on a run that moves
      tone: STATUS_META[stations[j].status].tone,
      key,
    }).filter((p) => /-crate\d+$/.test(p.key ?? ""));
  };
  /** A crate standing still with its middle at `p`. */
  const stock = (p: Vec3, tone: Tone, key: string) => isoCrate({ at: [p[0] - C / 2, p[1] - C / 2, p[2]], tone, key });
  /** The top of a station, whatever its parts. */
  const top = (p: IsoPart): number => Math.max(...[p, ...(p.apart ?? [])].map((q) => q.at[2] + (q.height ?? 0)));

  stations.forEach((s, i) => {
    const [x, y] = pos(i);
    const { row } = cell(i);
    const hgt = s.variant === "dock" ? 0.22 : 1.3;
    const next = stations[i + 1];
    const chosen = s.id === selected;
    const station = built[i];
    // over a gate in the front row, clear of its boom raised, whatever its status: the label stays put as it swings
    const gateTop =
      s.variant === "gate" ? top(isoStation({ variant: "gate", status: "running", size: [W, D, 1.3] })) : hgt;
    // a click on the machine selects it too, on an arm (which stands apart from its pad) as well
    const target = (p: IsoPart): IsoPart => ({
      ...p,
      render: (ctx) => h("g", selectTarget(s.id), p.render(ctx)),
    });
    // A front-row label stands in front of the station: over a gate, it clears the raised boom and the lamp; on a
    // dock, behind the code painted at the pad's near edge.
    const labelAt: Vec3 =
      row === 0
        ? [x + 0.2, y + 0.2, hgt]
        : s.variant === "dock"
          ? [x + 0.2, y + D - Math.min(0.7, Math.max(0.2, 18 / unit)), hgt]
          : [x + 0.2, y + D - 0.2, s.variant === "gate" ? gateTop : hgt];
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
                    "stroke-width": 2,
                  }),
              ),
          }
        : station,
    );
    // its label, placed once every label's place is known (below)
    labels.push({
      slot: parts.push(null) - 1,
      depth: labelDepth,
      props: {
        key: `${s.id}-label`,
        at: labelAt,
        title: s.label,
        status: s.status,
        detail:
          s.detail ??
          (s.variant === "gate" && s.status === "blocked"
            ? "Needs you"
            : s.load !== undefined && Number.isFinite(s.load)
              ? `${formatPercent(s.load)} load`
              : STATUS_META[s.status].label),
        rise: row === 1 ? 18 : s.variant === "dock" ? 42 : 30,
        select: selectable ? s.id : undefined,
        selected: chosen || undefined,
      },
    });
    if (next) {
      // its rollers turn as fast as the crates of the run it belongs to ride (see `runs`), and it carries them
      const run = beltFrom(i);
      const pace = runs[i + 1]!.pace;
      const belt = isoConveyor({
        key: `${s.id}-belt`,
        ...run,
        running: active(i + 1),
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
    if (s.queue && !items)
      parts.push(isoStack({ key: `${s.id}-queue`, at: [x - 0.3, y + D + 0.12, 0], count: s.queue }));
    // the crew, in one row in front of the station: at work each walks a stretch of its own along it, otherwise
    // they wait at its start. One row, never passing each other, so each is drawn in the right order against the
    // others and the rovers, whatever their clocks. The row starts past the station's code, which it would stand in
    // front of; where the line turns, a belt runs down the middle of the front, so it starts past that.
    const crew = Math.min(s.agents ?? 0, 3);
    const turns = !!next && cell(i + 1).row !== row;
    const cy = y + D + 0.3;
    for (let a = 0; a < crew; a++) {
      const cx = x + (turns ? 1.55 : 1.4) + a * 0.6;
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

  // What the labels leave in sight: where the line turns into a pad and something rides its strip, along y and on
  // along x, the work riding it, under where the labels nearby hang (each place a crate passes there, on its way or
  // resting). Anonymous work rides it while its run carries crates or one stands at its end; tracked work rests on a
  // dock's (it only passes over another's).
  const strips: ScreenBox[] = [];
  stations.forEach((s, i) => {
    if (kind(i) !== "pad" || !turnsInto(i)) return;
    const rides = items
      ? s.variant === "dock" && placed.some((p) => p.station === i)
      : rideCount(i) > 0 || (active(i) && feeds[i] && !(i + 1 < n && active(i + 1)));
    if (!rides) return;
    const line = stripLine(i);
    for (let k = 0; k <= Math.ceil(lengthOf(line) / 0.1); k++) {
      const [cx, cy] = pointAt(line, k * 0.1).p;
      const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((c) =>
        project([cx + (c & 1 ? C / 2 : -C / 2), cy + (c & 2 ? C / 2 : -C / 2), BELT_H + (c & 4 ? C : 0)], unit),
      );
      const xs = corners.map((p) => p[0]),
        ys = corners.map((p) => p[1]);
      strips.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
    }
  });
  const meets = (a: ScreenBox, b: ScreenBox) =>
    a[0] < b[2] + LABEL_GAP && b[0] < a[2] + LABEL_GAP && a[1] < b[3] + LABEL_GAP && b[1] < a[3] + LABEL_GAP;
  /**
   * Where labels would meet, the poles of those on the left grow, clear of the work riding a strip and of the counts in
   * `reserved`. A pole never rises through one of those counts either: one that would moves along its station's edge,
   * right past the count (in a U's front row, past the count on the pile of the station after it), or left of it where
   * the edge ends first; then the poles are raised again. A few rounds settle them.
   */
  const placeLabels = (reserved: ScreenBox[]) => {
    const props = labels.map((l) => l.props);
    let raised = raiseLabels(props, unit, [...strips, ...reserved]);
    for (let round = 0, moved = !!reserved.length; moved && round < 4; round++) {
      moved = false;
      props.forEach((p, i) => {
        const at = clearOfCounts(reserved, p.at, raised.rise[i], pos(i)[0], pos(i)[0] + W - 0.2);
        if (at[0] !== p.at[0]) [props[i], moved] = [{ ...p, at }, true];
      });
      if (moved) raised = raiseLabels(props, unit, [...strips, ...reserved]);
    }
    return { props, ...raised };
  };
  // Each pile's count stands clear of every label, pole and pennant, and of the other counts: on the pile's open side,
  // or a little way off it (further out, a little up, or down beside the pile), or else centred over the pile, or else
  // on its other side (over the crate next to it), each as near its own place as it can.
  const reach = Math.min(24, Math.max(8, Math.round(unit * 0.6))),
    drop = Math.min(12, Math.round(C * unit)),
    lift = 4;
  const placesNear = (pile: (typeof piles)[number], reach: number, lift: number, drop: number) => {
    const other = pile.open === "left" ? "right" : "left";
    const out = pile.open === "left" ? -1 : 1;
    const all: (CountPlace & { cost: number })[] = [];
    for (let a = 0; a <= reach; a++)
      for (let b = -lift; b <= drop; b++) {
        all.push({ side: pile.open, shift: [out * a, b], cost: a + Math.abs(b) });
        if (a === 0 && b <= 0) all.push({ side: undefined, shift: [0, b], cost: 4 - b });
        if (b <= 0) all.push({ side: other, shift: [-out * a, b], cost: 8 + a - b });
      }
    return all.sort((p, q) => p.cost - q.cost);
  };
  const places = piles.map((pile) => placesNear(pile, reach, lift, drop));
  /** Places further off, up to twice as far: for where the labels would rise a long way to make room nearer. */
  const further = (k: number) =>
    placesNear(piles[k], reach * 2, reach, drop * 2).filter((p) => p.cost > places[k][places[k].length - 1].cost);
  /**
   * Lays out the labels clear of the counts `reserved` (by pile), then finds each other count the first clear place.
   * Returns the labels, where each count stands, and the piles whose counts found none.
   */
  const settle = (reserved: Map<number, CountPlace>) => {
    const taken = [...reserved].map(([k, place]) => countBox(piles[k], place));
    const hung = placeLabels(taken);
    const drawn = [...hung.boxes, ...hung.poles, ...hung.points, ...pennants];
    const at = new Map(reserved);
    const blocked: number[] = [];
    piles.forEach((pile, k) => {
      if (reserved.has(k)) return;
      const near = [...drawn, ...taken];
      const place = places[k].find((place) => !near.some((d) => meets(countBox(pile, place), d)));
      if (!place) return blocked.push(k);
      at.set(k, place);
      taken.push(countBox(pile, place));
    });
    return { hung, at, taken, blocked, tallest: Math.max(0, ...hung.rise) };
  };
  /**
   * Where no place is clear for a count, the labels make way for it. The places that ask least of them come first:
   * those only labels' boxes cover (not their poles or points, a pennant or another count), by the height those rise
   * to clear them, all together. Of the first few, the count takes the one that leaves the fewest other counts with no
   * place, and then the lowest poles.
   */
  const makeWay = (k: number, { hung, taken }: ReturnType<typeof settle>) => {
    // the cheapest place under each set of labels: the labels that rise differ from one to the next
    const ranked = new Map<string, { place: CountPlace; raise: number }>();
    for (const place of places[k]) {
      const box = countBox(piles[k], place);
      if ([...hung.poles, ...hung.points, ...pennants, ...taken].some((d) => meets(box, d))) continue;
      let raise = 0;
      const under: number[] = [];
      hung.boxes.forEach((b, i) => {
        // rising, its pole would pass through the count
        const pole = hung.poles[i];
        if (!meets(box, b)) return;
        under.push(i);
        raise += pole[0] < box[2] + LABEL_GAP && box[0] < pole[2] + LABEL_GAP ? Infinity : b[3] + LABEL_GAP - box[1];
      });
      const key = under.join();
      if (raise < (ranked.get(key)?.raise ?? Infinity)) ranked.set(key, { place, raise });
    }
    const options = [...ranked.values()]
      .sort((a, b) => a.raise - b.raise)
      .slice(0, 6)
      .map(({ place }) => ({ place, away: 0 }));
    // or further off, where nothing rises, but the count stands away from its pile
    const drawn = [...hung.boxes, ...hung.poles, ...hung.points, ...pennants, ...taken];
    const off = further(k).find((place) => !drawn.some((d) => meets(countBox(piles[k], place), d)));
    if (off) options.push({ place: off, away: off.cost * 2 });
    return options.length ? options : [{ place: { side: piles[k].open }, away: 0 }];
  };
  let reserved = new Map<number, CountPlace>();
  let state = settle(reserved);
  while (state.blocked.length) {
    const k = state.blocked[0];
    const tries = makeWay(k, state).map(({ place, away }) => {
      const next = new Map(reserved).set(k, place);
      const state = settle(next);
      return { reserved: next, state, score: state.tallest + away };
    });
    ({ reserved, state } = tries.reduce((a, b) =>
      b.state.blocked.length < a.state.blocked.length ||
      (b.state.blocked.length === a.state.blocked.length && b.score < a.score)
        ? b
        : a,
    ));
  }
  const hung = state.hung;
  piles.forEach((pile, k) => countAt.set(pile.id, state.at.get(k)!));
  labels.forEach(
    ({ slot, depth }, k) => (parts[slot] = { ...isoLabel({ ...hung.props[k], rise: hung.rise[k] }), depth }),
  );
  const tracked = crates();
  laneSlots.forEach(({ slot, ...lane }) => (parts[slot] = isoLane({ ...lane, crates: tracked, selectable })));

  const working = stations.some((s) => STATUS_META[s.status].active);
  // The aisle, in front of the piles and the crews (which reach 1.04 in front of the stations). Each rover shuttles a
  // lane of its own, a cart's width from the next: movers on different clocks are ordered against each other only
  // where one passes wholly beyond the other, so carts that could meet would be drawn in no particular order. In a U the lanes stop
  // short of the belt that turns the line, and start further left when there is only one column.
  const lastX = left + (cols - 1) * (W + GAP);
  const end = u ? lastX + (W - BELT) / 2 - 0.4 : floorW - MARGIN - 0.3;
  // In a line the aisle runs along the floor's near edge, where its title is painted (11px type, 10px in from the
  // corner): the carts start past it, far enough along that the nearest lane's cart (0.62 long, 0.46 wide, centred
  // on its lane) stands clear of it on screen.
  const titleEnd = title && !u ? (10 + title.length * 6.9) / unit : 0;
  const pastTitle = titleEnd && titleEnd + LANE0 + (lanes - 1) * LANE + 0.6 - (floorD - MARGIN - D) + 22 / unit;
  const start = Math.min(Math.max(MARGIN + 0.3, pastTitle), end - 1);
  for (let r = 0; r < lanes; r++) {
    const period = 9 + r * 2.5;
    const ly = MARGIN + D + LANE0 + r * LANE;
    parts.push(
      isoRover({
        key: `rover${r}`,
        route: [
          [start, ly, 0],
          [end, ly, 0],
        ],
        loop: "shuttle",
        status: working ? "running" : "idle",
        carrying: r % 2 === 0 ? "info" : undefined,
        period,
        delay: (r * period) / lanes,
        progress: (r + 0.5) / lanes,
      }),
    );
  }

  return {
    extent: [floorW, floorD, 2.7],
    unit,
    label: n ? `Factory floor. ${summary}.` : "Factory floor, no stations.",
    parts,
    fit,
    selectable,
    class: className,
  };
}
