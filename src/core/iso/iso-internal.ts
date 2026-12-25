/**
 * The iso kit's own helpers, shared between its files (and their tests) and not part of the API. This file is not in
 * the barrel, so llms.txt does not offer them either. It imports nothing from parts.ts, which imports it, and only
 * types from the other files that import it.
 */
import { STATUSES, TONE_VAR, type Status, type Tone } from "../status";
import { hitBox, selectHit, selectTarget, type HitBox } from "../ui/selectable";
import { h, type VNode } from "../vnode";
import { add, ratio } from "./iso-math";
import { project, type Vec3 } from "./projection";
import type { IsoRouteProps } from "./route";
import type { IsoBox, IsoCtx, IsoPart, IsoSpan, ScreenBox } from "./scene";

const EPS = 1e-6;

/** A beacon's pole, from its foot to the middle of its lamp, in world units (drawBeacon's default). */
const BEACON_POLE = 0.45;

/** A station's pad: how high it is (every variant's, isoStation's). */
const STATION_PAD = 0.22;

/** How thick a press's crossbar is, on top of its posts (isoStation's). */
const PRESS_BAR = 0.16;

/**
 * How high an arm station's arm stands over the floor, to the top of its turret and its lamp: the arm is isoArm's, the
 * same whatever the station's height.
 */
const ARM_STANDS = 1.3;

/**
 * The box a chosen station is framed by, [at, size], for one of `variant` standing at `at` of `size` [w, d, h]: the
 * whole machine over its pad (a press's crossbar on top of it, an arm as high as it stands, which is not `h`), or a
 * dock's pad; what stands over it (a beacon, a gate's boom raised) is not framed. FactoryFloor's chosen station and a
 * hand-placed one whose label is `selected` have the same.
 */
function stationFrame(variant: string | undefined, at: Vec3, [w, d, hgt]: Vec3): [Vec3, Vec3] {
  const top =
    variant === "dock" ? STATION_PAD : variant === "press" ? hgt + PRESS_BAR : variant === "arm" ? ARM_STANDS : hgt;
  return [at, [w, d, top]];
}

/**
 * The radius of a beacon's lamp in px (drawBeacon's): it follows the scale of the scene down to 2.5 px, so a compact
 * one is not a field of balls bigger than its crates; from a unit of 32 up it is 4.5.
 */
function beaconRadius(unit: number): number {
  return Math.round(Math.min(4.5, Math.max(2.5, unit * 0.14)) * 10) / 10;
}

/**
 * The route painted on the floor: a dashed line along it, under where it climbs, closed for a circuit. A marking, as a
 * zone is: it does not move. Null for a route of one waypoint, or without `track`.
 */
function routeTrack({ route, loop = "circuit", track }: IsoRouteProps, key?: string): IsoPart | null {
  if (!track || !route || route.length < 2) return null;
  const ground = route.map((p): Vec3 => [p[0], p[1], 0]);
  const min = [0, 1].map((k) => Math.min(...ground.map((p) => p[k])));
  const max = [0, 1].map((k) => Math.max(...ground.map((p) => p[k])));
  const points = (ctx: IsoCtx) => ground.map((p) => project(add(ctx.offset, p), ctx.unit));
  return {
    at: [min[0], min[1], 0],
    footprint: [max[0] - min[0], max[1] - min[1]],
    height: 0,
    layer: -1,
    key,
    render: (ctx) =>
      h("path", {
        d: `${points(ctx)
          .map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`)
          .join("")}${loop === "circuit" && route.length > 2 ? "Z" : ""}`,
        fill: "none",
        stroke: "var(--color-ink-3)",
        "stroke-width": 1.5,
        "stroke-dasharray": "6 5",
        "stroke-linejoin": "round",
        "stroke-linecap": "round",
      }),
    screen: (ctx) => {
      const pts = points(ctx);
      const xs = pts.map(([x]) => x),
        ys = pts.map(([, y]) => y);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    },
  };
}

/* ── Checking what a part is given ───────────────────────────────────────── */

// A part that cannot draw what it is given throws an error that names the part and the prop (AGENTS.md), before it
// draws anything: a NaN or an Infinity would otherwise reach the markup, or run a loop that never ends, and a word
// from another vocabulary would fail on a lookup with a bare TypeError. These take the part's name, the prop's name as
// the caller knows it (`size`, `stations[2].status`) and the value given, and return nothing.

const TONES = Object.keys(TONE_VAR) as Tone[];
const NUMBERS = ["", "one", "two", "three"];

/** What was given, for an error: short, and quoted where it is a string. */
const given = (value: unknown) => {
  const text =
    typeof value === "string" ? JSON.stringify(value) : Array.isArray(value) ? `[${value.join(", ")}]` : String(value);
  return text.length > 40 ? `${text.slice(0, 39)}…` : text;
};

/** A finite number, at least `min` (or more than it, with `above`). */
function checkNumber(part: string, prop: string, value: unknown, min = -Infinity, above = false, unit = ""): void {
  if (typeof value === "number" && Number.isFinite(value) && (above ? value > min : value >= min)) return;
  const bound = min === -Infinity ? "" : above ? `, more than ${min}` : `, at least ${min}`;
  throw new Error(`${part}: \`${prop}\` must be a finite number${unit}${bound} (got ${given(value)})`);
}

/**
 * `n` finite numbers: a point (`[x, y, z]`, the default names) or a size, none less than `min` (or more than it, with
 * `above`).
 */
function checkNumbers(
  part: string,
  prop: string,
  value: unknown,
  n: 2 | 3,
  { min = -Infinity, above = false, names = n === 3 ? "[x, y, z]" : "[x, y]" } = {},
): void {
  // through Array.from: `every` alone skips the holes of a sparse array ([, 1, 0])
  const fits = (v: unknown) => typeof v === "number" && Number.isFinite(v) && (above ? v > min : v >= min);
  if (Array.isArray(value) && value.length === n && Array.from(value).every(fits)) return;
  const bound = min === -Infinity ? "" : above ? `, each more than ${min}` : `, none less than ${min}`;
  throw new Error(`${part}: \`${prop}\` must be ${NUMBERS[n]} finite numbers ${names}${bound} (got ${given(value)})`);
}

/** A point in the world: three finite numbers. */
const checkPoint = (part: string, prop: string, value: unknown) => checkNumbers(part, prop, value, 3);

/** One of `words`. */
function checkWord<T extends string>(
  part: string,
  prop: string,
  value: unknown,
  words: readonly T[],
): asserts value is T {
  if (!words.includes(value as T))
    throw new Error(`${part}: \`${prop}\` must be one of ${words.join(", ")} (got ${given(value)})`);
}

/**
 * What a stopped mover is held by (`isoRover`'s `held`): an object, the same one for every mover that stops with it, as
 * the scene compares them by identity. Null is as not given. A number or a string would make movers that stopped apart
 * keep time with each other (NaN with none, not even itself).
 */
function checkHeld(part: string, held: unknown): void {
  if (held != null && typeof held !== "object" && typeof held !== "function")
    throw new Error(
      `${part}: \`held\` must be an object, the one each mover that stops with it is held by (got ${given(held)})`,
    );
}

/** A `Status`: one of the six words. */
const checkStatus = (part: string, prop: string, value: unknown): void =>
  checkWord<Status>(part, prop, value, STATUSES);
/** A `Tone`: one of the six colour roles. */
const checkTone = (part: string, prop: string, value: unknown): void => checkWord<Tone>(part, prop, value, TONES);
/** An `IsoFill`. */
const FILLS = ["paper", "tint", "solid", "hatch", "dense", "cross", "dots"] as const;
const checkFill = (part: string, prop: string, value: unknown): void => checkWord(part, prop, value, FILLS);
/** A line along x or along y: a belt's, a crane's or a rack's `axis`, a mast's `facing`. */
const checkAxis = (part: string, prop: string, value: unknown): void => checkWord(part, prop, value, ["x", "y"]);

/** Text to draw: a string (a title, a detail). */
function checkText(part: string, prop: string, value: unknown): void {
  if (typeof value !== "string")
    throw new Error(`${part}: \`${prop}\` must be a string (got ${value === undefined ? "none" : given(value)})`);
}

/**
 * An accessible name: a string with something in it to read. A scene's `label` names the drawing to assistive
 * technology (AGENTS.md rule 10), so an empty one, or none, leaves it a nameless image.
 */
function checkName(part: string, prop: string, value: unknown): void {
  if (typeof value !== "string" || !value.trim())
    throw new Error(
      `${part}: \`${prop}\` must be a non-empty string, what the drawing shows (got ${value === undefined ? "none" : given(value)})`,
    );
}

/**
 * Throw unless a label can be drawn: `isoLabel`'s, or a part's `label` (its props then named `label.status` and so on,
 * after the part, with `prefix` "label.").
 */
function checkLabel(
  part: string,
  {
    title,
    detail,
    details,
    status,
    rise,
    side,
    step,
  }: {
    title?: unknown;
    detail?: unknown;
    details?: unknown;
    status?: unknown;
    rise?: unknown;
    side?: unknown;
    step?: unknown;
  },
  prefix = "",
): void {
  checkText(part, `${prefix}title`, title);
  if (detail !== undefined) checkText(part, `${prefix}detail`, detail);
  if (details !== undefined) {
    if (!Array.isArray(details))
      throw new Error(`${part}: \`${prefix}details\` must be a list of strings (got ${given(details)})`);
    // by index: a hole in the list is a word missing
    for (let i = 0; i < details.length; i++) checkText(part, `${prefix}details[${i}]`, details[i]);
  }
  if (status !== undefined) checkStatus(part, `${prefix}status`, status);
  if (rise !== undefined) checkNumber(part, `${prefix}rise`, rise);
  if (side !== undefined) checkWord(part, `${prefix}side`, side, ["left", "right"]);
  if (step !== undefined) checkNumber(part, `${prefix}step`, step);
}

/** px: how far a label's leader rises from its point before it steps across to its flag (isoLabel's `step`). */
const LABEL_STEP_UP = 6;

/**
 * How far, in px, a mover's press area reaches past what it draws on each side: a moving thing is pressed a moment
 * after the hand set off for it.
 */
const MOVER_REACH = 4;

/**
 * A mover's drawing as something a press selects `id` by (`selectTarget`), over a press area (`selectHit`) round the
 * box it fills (`at` its far-bottom corner, `size` its sides, in world units about `offset`): what it draws grown by
 * `MOVER_REACH` on each side and to `HIT_MIN` each way. Not a stop for the keyboard. Each copy of a mover that travels
 * carries it, and only the copy on show takes the press: the area takes none while it is hidden (`visibility`). No
 * `id`: the drawing as it is.
 */
function moverTarget(
  id: string | undefined,
  { at, size }: { at: Vec3; size: Vec3 },
  { unit, offset }: Pick<IsoCtx, "unit" | "offset">,
  children: VNode[],
): VNode[] {
  if (id === undefined) return children;
  const box: HitBox = [Infinity, Infinity, -Infinity, -Infinity];
  for (const dx of [0, size[0]])
    for (const dy of [0, size[1]])
      for (const dz of [0, size[2]]) {
        const [x, y] = project(add(offset, [at[0] + dx, at[1] + dy, at[2] + dz]), unit);
        [box[0], box[1], box[2], box[3]] = [
          Math.min(box[0], x),
          Math.min(box[1], y),
          Math.max(box[2], x),
          Math.max(box[3], y),
        ];
      }
  const own: HitBox = [box[0] - MOVER_REACH, box[1] - MOVER_REACH, box[2] + MOVER_REACH, box[3] + MOVER_REACH];
  return [h("g", selectTarget(id), selectHit(hitBox(own).map((n) => +n.toFixed(1)) as HitBox), children)];
}

/* ── Routes: showing a copy of a mover only during its stretches ─────────── */

/** A fraction of a cycle as a keyframe offset. */
const pct = (f: number) => `${(f * 100).toFixed(3)}%`;
const within = (spans: IsoSpan[], f: number) => spans.some(([a, b]) => f >= a - EPS && f <= b + EPS);

/** A short name made from `text`, the same for the same text: names a keyframes rule after its body. */
function hash(text: string) {
  let n = 5381;
  for (let i = 0; i < text.length; i++) n = (Math.imul(n, 33) ^ text.charCodeAt(i)) >>> 0;
  return n.toString(36);
}

/**
 * Where a mover that stands at `still` of its own cycle stands in a cycle of `laps` of them, as a fraction of that: in
 * the lap its clock is in at the page's time 0 (`delay` seconds into a cycle of `seconds`), so that its copy on show is
 * the one for that moment, as the other movers' are. One that stands where its clock has it then (its `delay`, a
 * `delay` past one cycle or below 0 too) stands there; one that stands elsewhere (its `progress`), in that lap.
 */
function lapStill(still: number, delay: number, seconds: number, laps: number): number {
  if (!(laps > 1) || !Number.isFinite(delay) || !(seconds > 0)) return still / laps;
  const at = ((((delay / (seconds * laps)) % 1) + 1) % 1) * laps;
  const near = Math.round(at - still);
  const n = Math.abs(at - still - near) < 1e-6 ? near : Math.floor(at);
  return ((((n % laps) + laps) % laps) + still) / laps;
}

/**
 * How a copy of a moving part is shown only during `show` (fractions of a cycle of `seconds`; null: always): its
 * visibility while still (at fraction `still`), the animation to add to its shorthand while moving, and the rule
 * that animation needs, to draw inside the copy.
 */
function shownDuring(
  show: IsoSpan[] | null,
  still: number,
  active: boolean,
  seconds: number,
  lag: string,
  paused = false,
) {
  const frames = show && visibilityFrames(show);
  const anim = active && frames ? `iso-vis-${hash(frames)}` : null;
  return {
    // spans meet at shared cuts: count a cut in the span that starts there, so a mover stopped on a corner shows
    // one copy, not two
    visibility:
      !show || show.some(([a, b]) => still >= a - EPS && (still < b - EPS || b >= 1 - EPS)) ? "visible" : "hidden",
    animation: anim ? `${anim} ${seconds}s step-end ${lag} infinite${paused ? " paused" : ""}` : null,
    rule: anim ? h("style", { key: "vis" }, `@keyframes ${anim}{${frames}}`) : null,
  };
}

/** The body of a `step-end` keyframes rule that shows an element only during `show` (fractions of the cycle). */
function visibilityFrames(show: IsoSpan[]): string {
  const edges = show.map(
    ([a, b]) => `${a > EPS ? `${pct(a)}{visibility:visible}` : ""}${b < 1 - EPS ? `${pct(b)}{visibility:hidden}` : ""}`,
  );
  return `0%,100%{visibility:${within(show, 0) ? "visible" : "hidden"}}${edges.join("")}`;
}

/* ── Glides made of legs (attachMotion) ──────────────────────────────────── */

/** One leg of a move made of legs run one after another: its glide's timing, and how far it goes. */
interface MotionLeg {
  delay: number;
  duration: number;
  /** How far the leg goes, in any unit, the same for every leg. */
  length: number;
}

/**
 * Share the time a move's legs take between them by how far each goes, so a move turning corners keeps one pace on
 * every leg: from the start of the first to the end of the last as written, each in turn. Legs written to run at the
 * same time go together, as far as the furthest of them. Also returns `warp`, which takes a moment of the move as
 * written to its moment in the shared one, for what is timed by the legs: an end of a leg to the same end (a crate
 * showing as it turns a corner), any other moment as far from the nearer end of its leg as it was (a quick lift as
 * the move starts, a set-down as it ends), within that leg. A move of one leg, or of none that goes anywhere, is kept
 * as written.
 */
function shareLegs(legs: MotionLeg[]): {
  legs: { delay: number; duration: number }[];
  warp: (t: number) => number;
} {
  const same = { legs: legs.map(({ delay, duration }) => ({ delay, duration })), warp: (t: number) => t };
  // the stretches of time the legs are written to take, in order, each as far as its furthest leg
  const spans: { from: number; to: number; length: number }[] = [];
  for (const { delay, duration, length } of [...legs].sort((a, b) => a.delay - b.delay)) {
    const span = spans.find((s) => s.from === delay && s.to === delay + duration);
    if (span) span.length = Math.max(span.length, length);
    else spans.push({ from: delay, to: delay + duration, length });
  }
  const total = spans.reduce((sum, s) => sum + s.length, 0);
  if (spans.length < 2 || !(total > 0) || spans.some((s, k) => k > 0 && s.from < spans[k - 1].to - 1e-6)) return same;
  const start = spans[0].from,
    time = spans[spans.length - 1].to - start;
  let at = start;
  const shared = spans.map((s) => {
    const span = { from: at, to: at + (time * s.length) / total };
    at = span.to;
    return span;
  });
  shared[shared.length - 1].to = start + time;
  const warp = (t: number) => {
    if (t <= start) return t;
    for (let k = 0; k < spans.length; k++) {
      const [w, n] = [spans[k], shared[k]];
      if (t > w.to) continue;
      if (t < w.from) return n.from;
      const room = n.to - n.from;
      return t - w.from <= w.to - t ? n.from + Math.min(t - w.from, room) : n.to - Math.min(w.to - t, room);
    }
    return t;
  };
  return {
    legs: legs.map(({ delay, duration }) => {
      const k = spans.findIndex((s) => s.from === delay && s.to === delay + duration);
      return { delay: shared[k].from, duration: shared[k].to - shared[k].from };
    }),
    warp,
  };
}

/* ── Piles and pennants on a lane (isoLane, FactoryFloor) ────────────────── */

/** The edge of a lane's crate, in world units. */
const LANE_CRATE = 0.36;
/** "+N" is set in 9px mono figures: 5.4px a character, and a 3px halo round them. */
const MORE_CHAR = 5.4;
/**
 * Where a crate's "+N" stands on screen: set from `x` px right of the middle of its lid, its baseline 5px above it.
 * Centred, it stands over the lid. To a side it starts just past the middle: on the left, short of the pole of a
 * pennant on the crate to its right; on the right, past the flag of one on the crate to its left, which flies 8.5px
 * right of that crate's middle. Crates in a row stand 0.4 to 0.45 apart (5–5.5px at the smallest unit, 14).
 */
const morePlace = (side: "left" | "right" | undefined) =>
  side === "left"
    ? { x: 2, anchor: "end" as const }
    : side === "right"
      ? { x: 5.5, anchor: "start" as const }
      : { x: 0, anchor: "middle" as const };
/** px: how far a "+N"'s baseline stands above its crate's lid. */
const MORE_LIFT = 5;
/** px: how far a pennant reaches above its crate's lid, its stroke included. */
const PENNANT = 15;
/**
 * The layer a pile's count is drawn in: over every object (a lane drawing a pile's crates included), under the labels'
 * boxes. FactoryFloor draws its labels' poles under it, so a pole passing behind a count is broken by its halo.
 */
const COUNT_LAYER = 0.5;

/**
 * The box on screen a crate's "+N" takes, its halo included, relative to where the crate's `at` projects (its far
 * bottom corner). For laying out what stands near a pile: a label, say.
 */
function moreBox(
  more: number,
  side: "left" | "right" | undefined,
  unit: number,
  [dx, dy]: [number, number] = [0, 0],
): ScreenBox {
  const [tx, ty] = project([LANE_CRATE / 2, LANE_CRATE / 2, LANE_CRATE], unit);
  const { x, anchor } = morePlace(side);
  const w = `+${more}`.length * MORE_CHAR;
  const x0 = tx + dx + x - (anchor === "end" ? w : anchor === "middle" ? w / 2 : 0);
  const y = ty + dy - MORE_LIFT;
  // figures stand 0.7em above the baseline; the halo adds 1.5px all round
  return [x0 - 1.5, y - 6.3 - 1.5, x0 + w + 1.5, y + 1.5];
}

/**
 * The box on screen the pennant on a followed crate takes, its strokes included, relative to where the crate's `at`
 * projects (its far bottom corner): its pole stands on the middle of the lid, its flag flies right.
 */
function pennantBox(unit: number): ScreenBox {
  const [tx, ty] = project([LANE_CRATE / 2, LANE_CRATE / 2, LANE_CRATE], unit);
  return [tx - 0.6, ty - 13.5, tx + 8.5, ty + 0.6];
}

/* ── FactoryFloor and isoMast ────────────────────────────────────────────── */

/**
 * How far behind the page's clock movers that set off together run while they come back onto it, all by the same
 * time, so that each stands where the clock had it that long ago and they keep the order they are drawn in. Each is
 * `behind` its clock where it stands (ms, on a cycle of its own of `cycle` ms); the lag (0 to `cycle`, the cycle they
 * all keep) moves the one that has to move the most as little as it can, and is the least lag of those that do.
 */
function lagTogether(movers: { behind: number; cycle: number }[], cycle: number): number {
  if (!movers.length || !(cycle > 0)) return 0;
  const wrap = (v: number, m: number) => ((v % m) + m) % m;
  const off = (lag: number) =>
    Math.max(
      ...movers.map(({ behind, cycle: c }) => {
        const d = wrap(lag - behind, c);
        return Math.min(d, c - d);
      }),
    );
  // the best lag is where a mover stands, or halfway between two of them (each where its clock comes round in `cycle`)
  const marks = movers.flatMap(({ behind, cycle: c }) =>
    Array.from({ length: Math.max(1, Math.round(cycle / c)) }, (_, k) => wrap(behind + k * c, cycle)),
  );
  const halves = marks.flatMap((a, i) =>
    marks.slice(i + 1).flatMap((b) => [wrap((a + b) / 2, cycle), wrap((a + b) / 2 + cycle / 2, cycle)]),
  );
  let best = 0,
    least = Infinity;
  for (const lag of [...marks, ...halves].sort((a, b) => a - b)) {
    const v = off(lag);
    if (v < least - 1e-6) [best, least] = [lag, v];
  }
  return best;
}

/**
 * The floor a ground marking covers, `[x, y]` corner and `[w, d]`, where its own box says less: a pipe on the floor (its
 * box is the point it starts at), a drone's mark (its box is where the drone stands still, the mark rides its route). An
 * `isoGroup` standing on something draws its markings on what it stands on, as one flat part, and sorts it by this.
 */
const groundAreas = new WeakMap<IsoPart, { at: Vec3; footprint: [number, number] }>();

/**
 * Marks a chosen part's outline, with its body's box relative to the outline's `at`. The scene sorts everything else
 * as if the outline were not there (a group too takes its box from the rest), then puts the outline in where the least
 * that crosses it is on the wrong side of it, nearest just after its body, moving nothing else past what it can cover
 * on screen. Against what its own box shares space with it is ordered as its body is (before, after or free, and by
 * centres where that too shares space). Under a symbol, so a copy of the part (moved into a group, made a target)
 * keeps it.
 */
const SORTS_AS = Symbol("iso sorts as");
type SortsAs = { [SORTS_AS]?: IsoBox };
const sortsAs = {
  get: (p: IsoPart): IsoBox | undefined => (p as SortsAs)[SORTS_AS],
  set: <P extends IsoPart>(p: P, box: IsoBox): P => Object.assign(p, { [SORTS_AS]: box }),
};

/** The floor round these points, `pad` wider on every side: for `groundAreas`. */
function groundRound(points: readonly Vec3[], pad = 0): { at: Vec3; footprint: [number, number] } {
  const [x0, y0] = [0, 1].map((k) => Math.min(...points.map((p) => p[k])) - pad);
  const [x1, y1] = [0, 1].map((k) => Math.max(...points.map((p) => p[k])) + pad);
  return { at: [x0, y0, 0], footprint: [x1 - x0, y1 - y0] };
}

/**
 * The depth of a flat marking on what a part placed by hand (`depth`) stands on, drawn under it: none where the middle of
 * its own box already puts it before that part (sorted by its box, it is then under whatever stands on it beside, as a
 * marking on the floor is), else just under the part's. A depth of its own would put it over everything the author's
 * number puts behind the part, a worker standing on it included.
 */
function depthUnder(box: { at: Vec3; footprint: [number, number] }, depth: number | undefined): number | undefined {
  if (depth === undefined) return undefined;
  const middle = box.at[0] + box.footprint[0] / 2 + box.at[1] + box.footprint[1] / 2 + box.at[2];
  return middle < depth - 1e-3 ? undefined : depth - 1e-3;
}

/** How many crates a station shows side by side. The last place becomes a pile when more are waiting. */
const FLOOR_SLOTS = 4;

/** Rings that run for a share of capacity served: one to three, and one (as for 0) for a share that is not a number. */
const mastRings = (traffic: number | undefined) => 1 + Math.round(ratio(traffic) * 2);

export {
  BEACON_POLE,
  COUNT_LAYER,
  FLOOR_SLOTS,
  LABEL_STEP_UP,
  LANE_CRATE,
  MORE_LIFT,
  PENNANT,
  PRESS_BAR,
  STATION_PAD,
  beaconRadius,
  checkAxis,
  checkFill,
  checkHeld,
  checkLabel,
  checkName,
  checkNumber,
  checkNumbers,
  checkPoint,
  checkStatus,
  checkText,
  checkTone,
  checkWord,
  depthUnder,
  groundAreas,
  groundRound,
  hash,
  lagTogether,
  lapStill,
  mastRings,
  moreBox,
  morePlace,
  moverTarget,
  pct,
  pennantBox,
  routeTrack,
  shareLegs,
  shownDuring,
  sortsAs,
  stationFrame,
  visibilityFrames,
  type MotionLeg,
};
