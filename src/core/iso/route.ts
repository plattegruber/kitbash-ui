/**
 * The motion shared by everything that drives or walks a route (`isoRover`, a roaming `isoAgent`): the path on
 * screen, where the mover is at any moment of its cycle, and the CSS that moves it. Pure CSS: an element rides
 * `offset-path`, and each copy the scene asks for is shown only during its stretches of the cycle.
 */
import { STATUS_META, type Status } from "../status";
import { h, type VNode, type StyleMap } from "../vnode";
import { add, project, ratio, type Vec3 } from "./projection";
import type { IsoCtx, IsoPart, IsoSpan } from "./scene";

export interface IsoRouteProps {
  /** Waypoints in world units (the mover's centre, on the ground or at a height). It travels them in order. One waypoint = parked there. */
  route: [Vec3, ...Vec3[]];
  /**
   * circuit = after the last waypoint, back to the first. shuttle = to the end and back the same way. once = to the
   * end, then start again at the first (a belt's crates).
   */
  loop?: "circuit" | "shuttle" | "once";
  /**
   * It moves only while running; otherwise it stands where `progress` puts it. To stop a mover where it is and set it
   * off again from there, change its status with `setRouteStatus`.
   */
  status?: Status;
  /**
   * Seconds for one trip along the route (a shuttle takes this long each way, so its cycle is twice this). Movers
   * whose cycles fit a common one (4 s and 6 s: every 12 s) are ordered against each other as they move: give movers
   * whose routes cross periods with small whole ratios, and spread them with `delay`.
   */
  period?: number;
  /** Seconds into the trip to start at, so several movers on one route are spread out. */
  delay?: number;
  /** 0–1 position along the route while it is not moving. */
  progress?: number;
  /** Paint the route on the floor as a dashed lane, under everything but the floor and its zones (a drone's: under its path). */
  track?: boolean;
}

export interface IsoRouteMotion {
  /** Whether it is moving. */
  active: boolean;
  /** Where its centre is at fraction `f` (0–1) of the cycle, and which way it is heading there. */
  point: (f: number) => { p: Vec3; heading: "x" | "y" };
  /** Where it stands while still: a fraction of the cycle. */
  still: number;
  /** The clock it moves by, for `IsoTravel.clock`; undefined while it stands still. */
  clock: { seconds: number; delay: number; held?: object } | undefined;
  /**
   * The element that carries one drawing of the mover along the route. Draw the mover around the origin
   * (`ctx.offset` is applied to the path). `show` = the stretches during which this copy is visible, or null for always;
   * they are fractions of `laps` cycles (see `IsoTravel.copy`).
   */
  carrier: (ctx: IsoCtx, show: IsoSpan[] | null, children: VNode[], key?: string, laps?: number) => VNode;
  /**
   * The element that carries a drawing along the floor right under the mover, keeping time with it (a drone's mark on
   * the ground). Draw it around the origin, on the floor.
   */
  ground: (ctx: IsoCtx, children: VNode[], key?: string) => VNode;
}

const EPS = 1e-6;
const pct = (f: number) => `${(f * 100).toFixed(3)}%`;
const within = (spans: IsoSpan[], f: number) => spans.some(([a, b]) => f >= a - EPS && f <= b + EPS);

/** Follow a route. `name` is used in errors: the part that asked. */
export function routeMotion(
  { route, loop = "circuit", status = "running", period = 8, delay = 0, progress = 0 }: IsoRouteProps,
  name: string,
  /**
   * Hold it where it is in its cycle (a stopped belt's crates): its animations pause, and its clock says it is held by
   * this object, so the scene keeps time between it and only the movers held by the same one (they paused together).
   */
  { held }: { held?: object } = {},
): IsoRouteMotion {
  const paused = held !== undefined;
  if (!route?.length) throw new Error(`${name}: \`route\` needs at least one waypoint`);
  if (!route.every((p) => p.length === 3 && p.every(Number.isFinite)))
    throw new Error(`${name}: every waypoint in \`route\` must be three finite numbers [x, y, z]`);
  if (!(period > 0 && Number.isFinite(period)))
    throw new Error(`${name}: \`period\` must be a finite number of seconds, more than 0`);
  const active = STATUS_META[status].active && route.length > 1;
  // The whole cycle as one closed path: a shuttle goes out and back.
  const cycle =
    route.length === 1
      ? [route[0], route[0]] // parked: a path of no length
      : loop === "circuit"
        ? [...route, route[0]]
        : loop === "once"
          ? route
          : [...route, ...route.slice(0, -1).reverse()];
  const total = (loop === "shuttle" ? 2 : 1) * period;
  const still = ratio(progress) * (loop === "shuttle" ? 0.5 : 1);
  // Distance along the path is measured on screen (that is what offset-distance uses).
  const lengths = cycle
    .slice(1)
    .map((p, i) => Math.hypot(...project([p[0] - cycle[i][0], p[1] - cycle[i][1], p[2] - cycle[i][2]], 1)));
  const sum = lengths.reduce((a, b) => a + b, 0);
  const stops = lengths.reduce<number[]>((acc, l) => [...acc, acc[acc.length - 1] + (sum ? l / sum : 0)], [0]);
  const headingOf = (a: Vec3, b: Vec3, fallback: "x" | "y"): "x" | "y" => {
    const dx = Math.abs(b[0] - a[0]),
      dy = Math.abs(b[1] - a[1]);
    return dx < EPS && dy < EPS ? fallback : dx >= dy ? "x" : "y";
  };
  // the heading of a leg with no length on the ground (a lift straight up, a parked mover): the leg before it
  const headings: ("x" | "y")[] = [];
  for (let i = 0; i < cycle.length - 1; i++)
    headings.push(
      headingOf(cycle[i], cycle[i + 1], i ? headings[i - 1] : headingOf(route[0], route[1] ?? route[0], "x")),
    );
  const point = (f: number) => {
    if (!sum) return { p: cycle[0], heading: headings[0] };
    let i = stops.findIndex((s, k) => k > 0 && f <= s + 1e-12) - 1;
    if (i < 0) i = cycle.length - 2;
    const t = Math.min(1, Math.max(0, (f - stops[i]) / (stops[i + 1] - stops[i] || 1)));
    const a = cycle[i],
      b = cycle[i + 1];
    return {
      p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t] as Vec3,
      heading: headings[i],
    };
  };
  const carrier = (ctx: IsoCtx, show: IsoSpan[] | null, children: VNode[], key?: string, laps = 1) => {
    const pts = cycle.map((p) =>
      project(add(ctx.offset, p), ctx.unit)
        .map((n) => n.toFixed(2))
        .join(" "),
    );
    const path = `path("M${pts.join("L")}")`;
    const lag = `${(-(Number.isFinite(delay) ? delay : 0)).toFixed(3)}s`;
    const vis = shownDuring(show, still, active, total * laps, lag, paused);
    const style: StyleMap = {
      "offset-path": path,
      "offset-rotate": "0deg",
      "offset-distance": pct(still),
      visibility: vis.visibility,
    };
    // one shorthand, delay included: a renderer that updates the shorthand alone would reset a longhand
    if (active)
      style.animation = `iso-route ${total}s linear ${lag} infinite${paused ? " paused" : ""}${vis.animation ? `, ${vis.animation}` : ""}`;
    return h("g", { key, style }, vis.rule, children);
  };
  // Under the route on the floor. A leg that climbs is shorter there, or of no length (straight up), so the share of the
  // path each leg takes differs from the mover's: where it does, the floor's own keyframes map one onto the other.
  const floorLengths = cycle
    .slice(1)
    .map((p, i) => Math.hypot(...project([p[0] - cycle[i][0], p[1] - cycle[i][1], 0], 1)));
  const floorSum = floorLengths.reduce((a, b) => a + b, 0);
  const floorStops = floorLengths.reduce<number[]>(
    (acc, l) => [...acc, acc[acc.length - 1] + (floorSum ? l / floorSum : 0)],
    [0],
  );
  const onFloor = (f: number) => {
    const i = Math.max(
      0,
      stops.findIndex((s, k) => k > 0 && f <= s + 1e-12),
    );
    if (i === 0) return floorStops[0];
    const t = (f - stops[i - 1]) / (stops[i] - stops[i - 1] || 1);
    return floorStops[i - 1] + (floorStops[i] - floorStops[i - 1]) * Math.min(1, Math.max(0, t));
  };
  const same = stops.every((s, i) => Math.abs(s - floorStops[i]) < 1e-6);
  const ground = (ctx: IsoCtx, children: VNode[], key?: string) => {
    const pts = cycle.map((p) =>
      project(add(ctx.offset, [p[0], p[1], 0]), ctx.unit)
        .map((n) => n.toFixed(2))
        .join(" "),
    );
    const lag = `${(-(Number.isFinite(delay) ? delay : 0)).toFixed(3)}s`;
    const frames = same ? null : stops.map((s, i) => `${pct(s)}{offset-distance:${pct(floorStops[i])}}`).join("");
    const name = frames ? `iso-ground-${hash(frames)}` : "iso-route";
    const style: StyleMap = {
      "offset-path": `path("M${pts.join("L")}")`,
      "offset-rotate": "0deg",
      "offset-distance": pct(onFloor(still)),
    };
    if (active) style.animation = `${name} ${total}s linear ${lag} infinite${paused ? " paused" : ""}`;
    return h(
      "g",
      { key, style },
      frames && active ? h("style", { key: "ground" }, `@keyframes ${name}{${frames}}`) : null,
      children,
    );
  };
  const clock = active ? { seconds: total, delay: Number.isFinite(delay) ? delay : 0, held } : undefined;
  return { active, point, still, clock, carrier, ground };
}

/**
 * The route painted on the floor: a dashed line along it, under where it climbs, closed for a circuit. A marking, as a
 * zone is: it does not move. Null for a route of one waypoint, or without `track`.
 */
export function routeTrack({ route, loop = "circuit", track }: IsoRouteProps, key?: string): IsoPart | null {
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

/** The page's clock, in seconds: the one `attachMotion` keeps every loop on (the document's timeline). */
function pageSeconds(): number {
  const t = typeof document !== "undefined" ? document.timeline?.currentTime : null;
  if (typeof t === "number") return t / 1000;
  return typeof performance !== "undefined" ? performance.now() / 1000 : 0;
}

/** Whether the reader asked for reduced motion: then nothing loops, and a running mover stands where `progress` puts it. */
function reducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches === true;
}

export interface RouteStatusOptions {
  /**
   * Whether the page shows motion reduced (`prefers-reduced-motion`): a running mover then stands still where
   * `progress` puts it, so stopping it keeps its `progress` rather than taking its place from the clock. Read from the
   * page; leave it out.
   */
  reduced?: boolean;
}

/**
 * The same mover with its status changed and its place kept: stopping, it stands where it is now (its `progress`);
 * setting off, it starts from where it stands (its `delay`), the way it was heading. Keep the props you rendered and
 * pass them on through this whenever the status changes: `rover = setRouteStatus(rover, "idle")`. `now` is the page's
 * clock in seconds, the one scenes move by; leave it out. With motion reduced a mover stands still while it runs, so
 * neither stopping nor setting off moves it.
 */
export function setRouteStatus<P extends Partial<IsoRouteProps>>(
  props: P,
  status: Status,
  now = pageSeconds(),
  { reduced = reducedMotion() }: RouteStatusOptions = {},
): P & { status: Status } {
  const { route, loop = "circuit", period = 8, delay = 0, progress } = props;
  const was = STATUS_META[props.status ?? "running"].active,
    will = STATUS_META[status].active;
  const total = (loop === "shuttle" ? 2 : 1) * period;
  if (was === will || !route || route.length < 2 || !(total > 0 && Number.isFinite(total)) || !Number.isFinite(now))
    return { ...props, status };
  const wrap = (n: number, m: number) => ((n % m) + m) % m;
  const lag = Number.isFinite(delay) ? delay : 0;
  if (!will) {
    // where it is in its cycle now; a shuttle's `progress` is along the route either way, and the way it was heading
    // is kept in `delay`, which a mover standing still does not use: the moment of its cycle at the page's time 0.
    // With motion reduced it was not moving: it stands where `progress` puts it, heading out
    if (reduced) return { ...props, status, delay: ratio(progress) * (loop === "shuttle" ? 0.5 : 1) * total };
    const f = wrap((now + lag) / total, 1);
    return { ...props, status, progress: loop === "shuttle" ? 1 - Math.abs(1 - 2 * f) : f, delay: f * total };
  }
  // the moment of its cycle at which it stands where `progress` puts it: a shuttle passes each place twice, out and
  // back, and goes on the way it was heading when it stopped
  const p = ratio(progress);
  const kept = wrap(lag / total, 1);
  const turns = loop === "shuttle" ? [p / 2, 1 - p / 2] : [p];
  const apart = (f: number) => Math.min(wrap(f - kept, 1), wrap(kept - f, 1));
  const f = turns.reduce((a, b) => (apart(b) < apart(a) ? b : a));
  return { ...props, status, delay: wrap(f * total - now, total) };
}

/**
 * How a copy of a moving part is shown only during `show` (fractions of a cycle of `seconds`; null: always): its
 * visibility while still (at fraction `still`), the animation to add to its shorthand while moving, and the rule
 * that animation needs, to draw inside the copy.
 */
export function shownDuring(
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
export function visibilityFrames(show: IsoSpan[]): string {
  const edges = show.map(
    ([a, b]) => `${a > EPS ? `${pct(a)}{visibility:visible}` : ""}${b < 1 - EPS ? `${pct(b)}{visibility:hidden}` : ""}`,
  );
  return `0%,100%{visibility:${within(show, 0) ? "visible" : "hidden"}}${edges.join("")}`;
}

function hash(text: string) {
  let n = 5381;
  for (let i = 0; i < text.length; i++) n = (Math.imul(n, 33) ^ text.charCodeAt(i)) >>> 0;
  return n.toString(36);
}
