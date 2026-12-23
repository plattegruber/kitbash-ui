// A seeded sweep of random kitbashed scenes: buildings, stations, belts, racks, cranes, arms, masts and groups placed
// apart, and carts, workers and drones on routes round them, over them and past them (never through a part or
// another mover). Each scene is drawn as a page would draw it, and the drawn order of the copies on show is checked
// against the boxes in 3D: with motion, at many moments of the cycle the movers share (each copy shown in its
// stretches, read from the keyframes it renders, and exactly one copy of each mover there shown); with motion reduced,
// once, where each mover stands (its `progress`, the copy shown by its inline visibility). Each scene in the seed
// ranges below was clean once these were fixed: a loop broken by moving a far-off mover ahead of its order, a gate
// whose pieces closed a loop, a walk too coarse to see a partner pass, and the copy a lapped mover shows when motion is
// reduced. Movers held where they stopped (a stopped cart, a stopped belt's crates, a stopped FactoryFloor) are checked
// where they stand before they have run and wherever they could have stopped.
import { describe, expect, it } from "vitest";
import { factoryFloor, type FloorStation } from "../src/core/iso/factory-floor";
import { lagTogether } from "../src/core/iso/iso-internal";
import {
  drawOrder,
  isoAgent,
  isoArm,
  isoBox,
  isoConveyor,
  isoCrane,
  isoGroup,
  isoMast,
  isoRack,
  isoRover,
  isoShed,
  isoStack,
  isoStation,
  isoTank,
  isoTower,
  relate,
  toHtml,
  type IsoBox,
  type IsoChild,
  type IsoPart,
  type IsoSpan,
  type Vec3,
} from "../src/core";

const CTX = { unit: 32, pid: "t", offset: [0, 0, 0] as Vec3 };

function random(seed: number) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Rand = () => number;
const pick = <T>(r: Rand, xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
const round = (v: number, q = 0.1) => Math.round(v / q) * q;

const flat = (parts: IsoChild[]): IsoPart[] =>
  parts.flatMap((p) => (Array.isArray(p) ? flat(p) : p ? [p, ...(p.apart ? flat(p.apart) : [])] : []));
const boxOf = (p: IsoPart): IsoBox => ({
  min: p.at,
  max: [p.at[0] + p.footprint[0], p.at[1] + p.footprint[1], p.height === undefined ? Infinity : p.at[2] + p.height],
});
const poseBox = (p: IsoPart, f: number): IsoBox => {
  const { at, size } = p.travel!.pose(f);
  return { min: at, max: [at[0] + size[0], at[1] + size[1], at[2] + size[2]] };
};
const join = (a: IsoBox, b: IsoBox): IsoBox => ({
  min: [0, 1, 2].map((k) => Math.min(a.min[k], b.min[k])) as Vec3,
  max: [0, 1, 2].map((k) => Math.max(a.max[k], b.max[k])) as Vec3,
});
/** What a part fills: its box, or for a mover the space it passes through. */
const spaceOf = (p: IsoPart): IsoBox =>
  p.travel ? Array.from({ length: 101 }, (_, k) => poseBox(p, k / 100)).reduce(join) : boxOf(p);
/** Whether two boxes come closer than `m` along every axis (`axes`: along x and y alone, for footprints). */
const meets = (a: IsoBox, b: IsoBox, m: number, axes = [0, 1, 2]) =>
  axes.every((k) => a.min[k] < b.max[k] + m && b.min[k] < a.max[k] + m);

/**
 * Which of two boxes is drawn first, as `relate` says, where they stand clear of each other and overlap on screen by
 * more than a hair (0.01 along every direction an outline is bounded in): closer, no order is right or visible.
 */
function clearOrder(a: IsoBox, b: IsoBox): -1 | 0 | 1 | null {
  const r = relate(a, b);
  if (!r) return r;
  const gap = Math.max(...[0, 1, 2].map((k) => Math.max(a.min[k] - b.max[k], b.min[k] - a.max[k])));
  const span = (p: IsoBox, i: number, j: number) => [p.min[i] - p.max[j], p.max[i] - p.min[j]];
  const overlap = Math.min(
    ...[
      [0, 1],
      [2, 1],
      [2, 0],
    ].map(([i, j]) => {
      const [lo1, hi1] = span(a, i, j),
        [lo2, hi2] = span(b, i, j);
      return Math.min(hi1, hi2) - Math.max(lo1, lo2);
    }),
  );
  return gap < 0.01 || overlap < 0.01 ? 0 : r;
}

/** One random building, machine or still part at `at`. */
function building(r: Rand, at: Vec3, kind: string, k: number, periods: number[], held = false): IsoChild {
  const status = pick(r, ["running", "idle", "blocked", "running"] as const);
  const key = `${kind}${k}`;
  const period = pick(r, periods);
  switch (kind) {
    case "shed":
      return isoShed({
        at,
        size: [round(1.5 + r() * 2), round(1.2 + r() * 1.5), round(0.6 + r() * 0.6)],
        roof: pick(r, ["sawtooth", "flat"] as const),
        status,
        key,
      });
    case "tank":
      return isoTank({ at, radius: round(0.4 + r() * 0.5), height: round(0.8 + r() * 1.4), level: 0.5, status, key });
    case "tower":
      return isoTower({
        at,
        size: [round(0.8 + r() * 0.6), round(0.8 + r() * 0.6), round(1.6 + r() * 1.4)],
        status,
        load: 0.5,
        key,
      });
    case "rack":
      return isoRack({
        at,
        axis: pick(r, ["x", "y"] as const),
        bays: 2 + Math.floor(r() * 4),
        levels: 1 + Math.floor(r() * 3),
        count: 4,
        status,
        stacker: r() < 0.5,
        period,
        key,
      });
    case "mast":
      return isoMast({
        at,
        height: round(1.5 + r() * 1.5),
        facing: pick(r, ["x", "y"] as const),
        status,
        traffic: 0.7,
        key,
      });
    case "station": {
      const variant = pick(r, ["machine", "press", "scanner", "arm", "dock", "gate"] as const);
      const size: Vec3 = [
        round(1.4 + r() * 0.6),
        round(1.2 + r() * 0.6),
        variant === "dock" ? 0.22 : round(1 + r() * 0.5),
      ];
      // a gate needs a depth of 1.3
      if (variant === "gate") size[1] = Math.max(size[1], 1.3);
      return isoStation({ at, size, variant, status, key });
    }
    case "crane":
      return isoCrane({
        at,
        span: round(2 + r() * 2),
        axis: pick(r, ["x", "y"] as const),
        width: round(1.2 + r() * 0.6),
        status,
        carrying: "info",
        period,
        key,
      });
    case "belt":
      return isoConveyor({
        at: [at[0], at[1], r() < 0.2 ? 1 : 0],
        axis: pick(r, ["x", "y"] as const),
        length: round(2 + r() * 2.5),
        status: held && r() < 0.5 ? "idle" : "running",
        period,
        items: 2,
        key,
      });
    case "bent": {
      const [a, b] = [round(1.5 + r() * 2), round(1.5 + r() * 2)];
      return isoConveyor({
        points: [
          [at[0], at[1] + 0.35, 0],
          [at[0] + a, at[1] + 0.35, 0],
          [at[0] + a, at[1] + 0.35 + b, 0],
        ],
        status: held && r() < 0.5 ? "idle" : "running",
        period,
        items: 3,
        key,
      });
    }
    case "arm":
      return isoArm({ at, status, carrying: "info", period, key });
    case "box":
      return isoBox({ at, size: [round(0.5 + r() * 1.5), round(0.5 + r() * 1.5), round(0.3 + r() * 1.5)], key });
    case "stack":
      return isoStack({ at, count: 1 + Math.floor(r() * 8), key });
    default:
      return isoGroup({ at, key }, [
        isoBox({ size: [1.6, 1.2, 0.3] }),
        isoBox({ at: [0.2, 0.2, 0.3], size: [0.8, 0.6, 0.9], tone: "info" }),
        isoTank({ at: [1.05, 0.1, 0.3], radius: 0.25, height: 0.8 }),
      ]);
  }
}
const KINDS = [
  "shed",
  "tank",
  "tower",
  "rack",
  "mast",
  "station",
  "crane",
  "belt",
  "bent",
  "arm",
  "box",
  "stack",
  "group",
];

/**
 * A scene for `seed`: parts that do not overlap, then up to `movers` carts, workers and drones (each with a `progress`
 * for when motion is reduced), with routes along axes (`hug`: round a part, or over it) that never pass through a part
 * or meet another mover. A mast's rings claim a slab in front of its dish that other parts keep out of (AGENTS.md):
 * movers keep half a unit clear of it. Null when no mover fits.
 */
function scene(seed: number, { hug, movers: most, held = false }: { hug: boolean; movers: number; held?: boolean }) {
  const r = random(seed);
  const [W, D] = [6 + Math.floor(r() * 9), 6 + Math.floor(r() * 5)];
  const periods = [4, 6, 8, 12];
  const placed: { space: IsoBox; part: IsoChild }[] = [];
  for (let k = 0, tries = 0, n = 3 + Math.floor(r() * 8); k < n && tries < 200; tries++) {
    const at: Vec3 = [round(r() * (W - 2)), round(r() * (D - 2)), 0];
    const part = building(r, at, pick(r, KINDS), k, periods, held);
    const space = flat([part]).map(spaceOf).reduce(join);
    if (space.max[0] > W + 0.5 || space.max[1] > D + 0.5) continue;
    if (placed.some((p) => meets(p.space, space, 0.35, [0, 1]))) continue;
    placed.push({ space, part });
    k++;
  }
  const still = flat(placed.map((p) => p.part)).map((p) => ({
    space: spaceOf(p),
    margin: /-rings$/.test(p.key ?? "") ? 0.5 : 0.03,
  }));
  const movers: IsoPart[] = [];
  for (let k = 0, tries = 0; k < most && tries < 400; tries++) {
    const kind = pick(r, ["cart", "cart", "agent", "drone"]);
    const loop = pick(r, ["circuit", "shuttle", "circuit"] as const);
    let z = kind === "drone" ? round(1.6 + r() * 2) : 0;
    const legs = loop === "shuttle" ? 2 + Math.floor(r() * 2) : 3 + Math.floor(r() * 3);
    let route: Vec3[] = [[round(r() * W, 0.05), round(r() * D, 0.05), z]];
    for (let q = 1; q < legs; q++) {
      const last = route[q - 1];
      route.push(q % 2 ? [round(r() * W, 0.05), last[1], z] : [last[0], round(r() * D, 0.05), z]);
    }
    if (hug && placed.length && r() < 0.8) {
      const t = pick(r, placed).space;
      const m = round(0.3 + r() * 0.6, 0.05);
      if (kind === "drone") {
        z = round(Math.min(t.max[2], 6) + 0.25 + r() * 0.6, 0.05);
        const y = round(t.min[1] + r() * (t.max[1] - t.min[1]), 0.05);
        const x = () => round(t.min[0] + r() * (t.max[0] - t.min[0]), 0.05);
        route =
          r() < 0.5
            ? [
                [t.min[0] - 1.5, y, z],
                [t.max[0] + 1.5, y, z],
              ]
            : [
                [x(), t.min[1] - 1.5, z],
                [x(), t.max[1] + 1.5, z],
              ];
      } else {
        const [x0, x1, y0, y1] = [t.min[0] - m, t.max[0] + m, t.min[1] - m, t.max[1] + m];
        route =
          loop === "shuttle"
            ? r() < 0.5
              ? [
                  [x0 - 1, y1, 0],
                  [x1 + 1, y1, 0],
                ]
              : [
                  [x1, y0 - 1, 0],
                  [x1, y1 + 1, 0],
                ]
            : [
                [x0, y0, 0],
                [x1, y0, 0],
                [x1, y1, 0],
                [x0, y1, 0],
              ];
      }
    }
    const period = pick(r, periods);
    const props = {
      route: route as [Vec3, ...Vec3[]],
      loop,
      period,
      delay: round(r() * period, 0.25),
      progress: round(r(), 0.05),
      key: `${kind}${k}`,
    };
    const carrying = r() < 0.5 ? ("info" as const) : undefined;
    // stopped where it stood, held by an object of its own (as FactoryFloor holds its carts)
    const hold = held && kind !== "agent" && r() < 0.6;
    const rover = { ...props, variant: kind === "drone" ? ("drone" as const) : ("cart" as const), carrying };
    const part =
      kind === "agent"
        ? isoAgent(props)
        : hold
          ? isoRover({ ...rover, status: "idle" }, { held: {} })
          : isoRover(rover);
    if (!part.travel) continue;
    let bad = false;
    for (let s = 0; s <= 400 && !bad; s++) {
      const b = poseBox(part, s / 400);
      bad = still.some((o) => meets(o.space, b, o.margin));
    }
    // nor another mover, at any moment of the cycle they share
    // a held mover stands anywhere on its route: it keeps clear of every other mover's, wherever that one is
    const anywhere = (p: IsoPart) => !!p.travel!.clock?.held;
    if (!bad && movers.some((o) => (anywhere(o) || anywhere(part)) && meets(spaceOf(o), spaceOf(part), 0.02)))
      bad = true;
    if (!bad && movers.length) {
      const cycles = [part, ...movers].map((p) => p.travel!.clock!.seconds);
      const gcd = (a: number, b: number): number => (b < 1e-6 ? a : gcd(b, a % b));
      const T = Math.min(
        cycles.reduce((a, b) => (a * b) / gcd(a, b), 1),
        200,
      );
      const at = (p: IsoPart, t: number) => {
        const c = p.travel!.clock!;
        return poseBox(p, ((((t + c.delay) / c.seconds) % 1) + 1) % 1);
      };
      for (let s = 0, n = Math.ceil(T * 60); s < n && !bad; s++) {
        const t = (s / n) * T;
        bad = movers.some((o) => meets(at(part, t), at(o, t), 0.02));
      }
    }
    if (bad) continue;
    movers.push(part);
    k++;
  }
  if (!movers.length) return null;
  const cycles = flat([...placed.map((p) => p.part), ...movers])
    .filter((p) => p.travel?.clock)
    .map((p) => p.travel!.clock!.seconds);
  const gcd = (a: number, b: number): number => (b < 1e-6 ? a : gcd(b, a % b));
  const seconds = Math.min(
    cycles.reduce((a, b) => (a * b) / gcd(a, b), 1),
    96,
  );
  return { parts: [...placed.map((p) => p.part), ...movers] as IsoChild[], seconds };
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** When a copy is shown: its cycle, its lag and its spans, as rendered (null: always). */
function timing(part: IsoPart): { seconds: number; delay: number; show: IsoSpan[] } | null {
  const html = toHtml(part.render(CTX));
  const anim = /(iso-vis-[\w]+) ([\d.]+)s step-end (-?[\d.]+)s/.exec(html);
  if (!anim) return /visibility: ?hidden/.test(html.slice(0, 400)) ? { seconds: 1, delay: 0, show: [] } : null;
  const body = new RegExp(`@keyframes ${anim[1]}\\{(.*?)\\}\\}`).exec(html)![1] + "}";
  const marks = [...body.matchAll(/([\d.]+)%(?:,100%)?\{visibility:(\w+)\}/g)]
    .map((m) => ({ f: Number(m[1]) / 100, on: m[2] === "visible" }))
    .sort((a, b) => a.f - b.f);
  const show: IsoSpan[] = [];
  let open: number | null = null;
  for (const { f, on } of marks) {
    if (on && open === null) open = f;
    if (!on && open !== null) {
      show.push([open, f]);
      open = null;
    }
  }
  if (open !== null) show.push([open, 1]);
  return { seconds: Number(anim[2]), delay: -Number(anim[3]), show };
}

/** The copies the scene draws, each with its mover and its place in the order; and the still objects. */
function drawn(input: IsoChild[]) {
  const parts = flat(input);
  const movers = parts.filter((p) => p.travel && p.depth === undefined);
  const order = drawOrder(input);
  const copies = order.flatMap((p, index) => {
    const mover = movers.find((m) => p.key === m.key || new RegExp(`^${escape(m.key!)}-\\d+$`).test(p.key ?? ""));
    return mover ? [{ mover, index, part: p }] : [];
  });
  const still = order.flatMap((p, index) =>
    p.layer === 0 && p.depth === undefined && !p.loose && !copies.some((c) => c.index === index) ? [{ p, index }] : [],
  );
  return { movers, copies, still };
}

/** What a copy names on its element: its mover (`data-mover`) and the line it sets off with (`data-line`). */
function tagsOf(part: IsoPart) {
  const head = /^<[^>]*>/.exec(toHtml(part.render(CTX)))?.[0] ?? "";
  return { mover: /data-mover="([^"]*)"/.exec(head)?.[1], line: /data-line="([^"]*)"/.exec(head)?.[1] };
}

/**
 * The names the copies carry for attachMotion. Every copy of a mover names it, and no other mover's does, so that a
 * stopped one stands where it stood when every copy of it is made anew. Movers on one clock that the scene draws in
 * order with each other (at some moment of the cycle they overlap on screen) name one line, so that they set off as one.
 */
function wrongTags(input: IsoChild[]): string[] {
  const { movers, copies } = drawn(input);
  const wrong: string[] = [];
  const names = new Map<IsoPart, Set<string | undefined>>();
  const lines = new Map<IsoPart, Set<string | undefined>>();
  for (const c of copies) {
    const { mover, line } = tagsOf(c.part);
    names.set(c.mover, (names.get(c.mover) ?? new Set()).add(mover));
    lines.set(c.mover, (lines.get(c.mover) ?? new Set()).add(line));
  }
  const seen = new Map<string, IsoPart>();
  for (const [m, set] of names) {
    const [name] = [...set];
    if (set.size !== 1 || name === undefined) wrong.push(`${m.key}: its copies name ${[...set].join(", ")}`);
    else if (seen.has(name)) wrong.push(`${m.key} and ${seen.get(name)!.key} both name ${name}`);
    else seen.set(name, m);
    if (lines.get(m)!.size !== 1) wrong.push(`${m.key}: its copies name lines ${[...lines.get(m)!].join(", ")}`);
  }
  const live = movers.filter((m) => m.travel!.clock && !m.travel!.clock.held && names.has(m));
  for (let i = 0; i < live.length; i++)
    for (let j = i + 1; j < live.length; j++) {
      const [a, b] = [live[i], live[j]];
      const [ca, cb] = [a.travel!.clock!, b.travel!.clock!];
      if (Math.abs(ca.seconds - cb.seconds) > 1e-9) continue;
      const at = (m: IsoPart, c: typeof ca, f: number) => {
        const g = ((((f * c.seconds + c.delay) / c.seconds) % 1) + 1) % 1;
        return m.travel!.pose(g).hidden ? null : poseBox(m, g);
      };
      // (where one stays wholly on one side of all the space the other's route takes up, they are ordered so at any
      // moment of either, and need no line)
      const [sa, sb] = [spaceOf(a), spaceOf(b)];
      let meet = false;
      for (let n = 0; n < 720 && !meet; n++) {
        const [p, q] = [at(a, ca, n / 720), at(b, cb, n / 720)];
        meet = !!p && !!q && !!clearOrder(p, q) && !clearOrder(sa, q) && !clearOrder(p, sb);
      }
      const [la, lb] = [[...lines.get(a)!][0], [...lines.get(b)!][0]];
      if (meet && (la === undefined || la !== lb)) wrong.push(`${a.key} and ${b.key} meet in lines ${la} and ${lb}`);
    }
  return wrong;
}

/** With motion: at `steps` moments over `seconds`, the copies on show drawn out of order (with each other, with still objects). */
/**
 * `placeOf`: where a held mover stopped, a fraction of its cycle; attachMotion holds each of its loops there. Without
 * it, a held mover has not run: each of its paused loops stands at its own delay (the copy shown is the one its
 * visibility's delay picks, which must agree with where its route's delay puts it).
 */
function wrongInMotion(
  input: IsoChild[],
  seconds: number,
  steps: number,
  placeOf?: (m: IsoPart) => number,
  /** Held movers stand where the scene can know (before they ran, or stopped at one moment): judge every pair of them. */
  together = false,
): string[] {
  const { movers, copies, still } = drawn(input);
  const timed = copies.map((c) => ({ ...c, time: timing(c.part) }));
  const wrong = new Set<string>();
  for (let s = 0; s < steps; s++) {
    const t = ((s + 0.37) / steps) * seconds;
    const frac = (seconds: number, delay: number) => ((((t + delay) / seconds) % 1) + 1) % 1;
    // the movers with a copy at a cut then: neither shown nor missing is judged
    const atCut = new Set<IsoPart>();
    const on = timed.flatMap((c) => {
      const clock = c.mover.travel!.clock;
      if (!clock) return [{ c, box: boxOf(c.mover) }];
      const f = !clock.held
        ? frac(clock.seconds, c.time?.delay ?? clock.delay)
        : placeOf
          ? placeOf(c.mover)
          : clock.delay / clock.seconds;
      const g =
        clock.held && placeOf
          ? f
          : !c.time
            ? f
            : clock.held
              ? c.time.delay / c.time.seconds
              : frac(c.time.seconds, c.time.delay);
      const show = c.time?.show;
      // a moment at a cut (written to 0.001%) is not judged
      if (show?.some(([a, b]) => Math.abs(g - a) < 3e-5 || Math.abs(g - b) < 3e-5)) {
        atCut.add(c.mover);
        return [];
      }
      if (show && !show.some(([a, b]) => g >= a && g < b)) return [];
      // a held mover's copy on show is the one for where it stands (its paused loops agree)
      if (clock.held && show && !show.some(([a, b]) => f >= a - 3e-5 && f < b + 3e-5))
        wrong.add(`${c.part.key} shown at ${f.toFixed(3)}, outside its stretches`);
      const pose = c.mover.travel!.pose(f);
      if (pose.hidden) {
        wrong.add(`${c.part.key} shown while hidden`);
        return [];
      }
      return [{ c, box: poseBox(c.mover, f) }];
    });
    for (const m of movers) {
      const clock = m.travel!.clock;
      if (!clock || atCut.has(m)) continue;
      const mine = on.filter((x) => x.c.mover === m).length;
      if (mine > 1) wrong.add(`${m.key}: ${mine} copies on show`);
      // and one where it stands then: a mover never blinks out
      const at = !clock.held ? frac(clock.seconds, clock.delay) : placeOf ? placeOf(m) : clock.delay / clock.seconds;
      if (!mine && !m.travel!.pose(at).hidden) wrong.add(`${m.key}: no copy on show`);
    }
    for (let i = 0; i < on.length; i++) {
      const A = on[i];
      for (let j = i + 1; j < on.length; j++) {
        const B = on[j];
        if (A.c.mover === B.c.mover) continue;
        // a held mover keeps time only with those that stopped with it: against any other (one held by another object
        // that stopped at another moment, or one that runs), the scene orders it only where one stays wholly on one side
        // of all the space the other's route takes up
        const [ha, hb] = [A.c.mover.travel?.clock?.held, B.c.mover.travel?.clock?.held];
        if ((ha || hb) && ha !== hb && !(together && ha && hb)) {
          const [sa, sb] = [
            A.c.mover.travel ? spaceOf(A.c.mover) : A.box,
            B.c.mover.travel ? spaceOf(B.c.mover) : B.box,
          ];
          if (!clearOrder(sa, B.box) && !clearOrder(A.box, sb)) continue;
        }
        const r = clearOrder(A.box, B.box);
        if ((r === -1 && A.c.index > B.c.index) || (r === 1 && A.c.index < B.c.index))
          wrong.add(`${A.c.part.key} / ${B.c.part.key} at ${t.toFixed(2)}`);
      }
      for (const o of still) {
        const r = clearOrder(A.box, boxOf(o.p));
        if ((r === -1 && A.c.index > o.index) || (r === 1 && A.c.index < o.index))
          wrong.add(`${A.c.part.key} / ${o.p.key ?? o.index} at ${t.toFixed(2)}`);
      }
    }
  }
  return [...wrong];
}

/**
 * With motion reduced, every animation ends at once and what shows is each copy's inline style: one copy of each
 * mover that keeps a clock, at its `offset-distance`, drawn in order with the still objects there.
 */
function wrongReduced(input: IsoChild[]): string[] {
  const { movers, copies, still } = drawn(input);
  const wrong: string[] = [];
  const shown: { m: IsoPart; index: number; key: string; box: IsoBox }[] = [];
  for (const m of movers.filter((m) => m.travel!.clock)) {
    const on = copies.filter((c) => {
      if (c.mover !== m) return false;
      const style = /^<g[^>]*?style="([^"]*)"/.exec(toHtml(c.part.render(CTX)))?.[1] ?? "";
      return !/visibility: ?hidden/.test(style);
    });
    if (on.length !== 1) {
      wrong.push(`${m.key}: ${on.length} copies shown`);
      continue;
    }
    // where it stands; on a corner, the copy shown is the one for the moments that start there (facing the next leg)
    const at = /offset-distance: ?([\d.]+)%/.exec(toHtml(on[0].part.render(CTX)));
    const box = poseBox(m, Math.min(1, (at ? Number(at[1]) / 100 : 0) + 1e-6));
    for (const o of still) {
      const r = clearOrder(box, boxOf(o.p));
      if ((r === -1 && on[0].index > o.index) || (r === 1 && on[0].index < o.index))
        wrong.push(`${on[0].part.key} / ${o.p.key ?? o.index}`);
    }
    shown.push({ m, index: on[0].index, key: on[0].part.key ?? String(on[0].index), box });
  }
  // and against each other, each where it stands: movers that keep time with each other (one cycle, both held or
  // neither) always; others only where one stays wholly on one side of all the space the other's route takes up
  for (let i = 0; i < shown.length; i++)
    for (let j = i + 1; j < shown.length; j++) {
      const [A, B] = [shown[i], shown[j]];
      const [ca, cb] = [A.m.travel!.clock!, B.m.travel!.clock!];
      const partners = Math.abs(ca.seconds - cb.seconds) < 1e-9 && !ca.held === !cb.held;
      if (!partners && !clearOrder(spaceOf(A.m), B.box) && !clearOrder(A.box, spaceOf(B.m))) continue;
      const r = clearOrder(A.box, B.box);
      if ((r === -1 && A.index > B.index) || (r === 1 && A.index < B.index)) wrong.push(`${A.key} / ${B.key}`);
    }
  return wrong;
}

describe("random scenes, drawn in order", () => {
  // Ranges that held scenes drawn out of order at 1.0.0: with movers round and over the parts (seeds 99, 162, 817, 839,
  // 884 and 994 with motion reduced; 622, 681 and 888 with motion) and with routes anywhere (355, 622, 677 and 967)
  const sets = [
    { from: 80, to: 170, hug: true, movers: 5 },
    { from: 600, to: 690, hug: true, movers: 5 },
    { from: 810, to: 1000, hug: true, movers: 5 },
    { from: 340, to: 370, hug: false, movers: 4 },
    { from: 610, to: 680, hug: false, movers: 4 },
    { from: 940, to: 1000, hug: false, movers: 4 },
  ];
  for (const { from, to, hug, movers } of sets)
    it(
      `seeds ${from}–${to}${hug ? ", round and over the parts" : ""}: with motion and with motion reduced`,
      { timeout: 60_000 },
      () => {
        const out: string[] = [];
        let scenes = 0;
        for (let seed = from; seed <= to; seed++) {
          const s = scene(seed, { hug, movers: 1 + (seed % movers) });
          if (!s) continue;
          scenes++;
          const moving = wrongInMotion(s.parts, s.seconds, Math.max(240, Math.round(s.seconds * 20)));
          const reduced = wrongReduced(s.parts);
          const tags = wrongTags(s.parts);
          if (moving.length) out.push(`seed ${seed}, with motion: ${moving.slice(0, 3).join("; ")}`);
          if (tags.length) out.push(`seed ${seed}, named: ${tags.slice(0, 3).join("; ")}`);
          if (reduced.length) out.push(`seed ${seed}, reduced: ${reduced.slice(0, 3).join("; ")}`);
        }
        expect(scenes).toBeGreaterThan((to - from) / 2);
        expect(out).toEqual([]);
      },
    );
});

/**
 * Where each held mover stands had it run and stopped at `t`, all at once (a line that stops): each where the clock it
 * ran by (`ran`) had it then, whatever it is held by.
 */
const stoppedTogether = (t: number) => (m: IsoPart) => {
  const c = m.travel!.clock!;
  return ((((t + (c.ran ?? c.delay)) / c.seconds) % 1) + 1) % 1;
};

/** Where each held mover stands had it run and stopped at `t`: movers held by one object stopped together. */
const stoppedAt = (t: number) => {
  const apart = new Map<object, number>();
  return (m: IsoPart) => {
    const c = m.travel!.clock!;
    if (!apart.has(c.held!)) apart.set(c.held!, apart.size * 2.71);
    return ((((t + apart.get(c.held!)! + c.delay) / c.seconds) % 1) + 1) % 1;
  };
};

describe("with motion reduced, movers on one clock where each stands", () => {
  // With motion reduced each mover stands where its `progress` puts it, which can put two on one clock apart otherwise
  // than their delays do. Movers that never met as they ran were drawn in any order there: a drone over a cart went
  // behind it, and only its mark on the floor showed.
  it("a drone over a cart, neither given a progress", () => {
    const cart = isoRover({
      key: "cart",
      route: [
        [0.5, 3, 0],
        [3.5, 3, 0],
      ],
      period: 4,
      delay: 3,
    });
    const drone = isoRover({ key: "drone", variant: "drone", route: [[2.5, 5, 1.85], [2.5, 1, 1.85]], period: 4, delay: 0.5 }); // prettier-ignore
    expect(wrongReduced([cart, drone])).toEqual([]);
    expect(wrongReduced([drone, cart])).toEqual([]);
    // and as they run, unchanged
    expect(wrongInMotion([cart, drone], 4, 240)).toEqual([]);
  });

  // A cart stopped on a corner shows the copy for the moments that start there, facing the next leg, which is longer
  // along it. Ordered as it stood facing the last leg, the cart in front along x went behind the one beside it.
  it("carts standing on a corner, facing the next leg", () => {
    const a = isoRover({ key: "a", route: [[1.3, 1.4, 0], [3, 1.4, 0], [3, 3.1, 0]], loop: "shuttle", period: 4, delay: 7.2, progress: 0.5 }); // prettier-ignore
    const b = isoRover({ key: "b", route: [[2, 1.9, 0], [2.5, 1.9, 0], [2.5, 2.4, 0]], loop: "shuttle", period: 4, delay: 0.2, progress: 0.5 }); // prettier-ignore
    expect(wrongReduced([a, b])).toEqual([]);
    expect(wrongReduced([b, a])).toEqual([]);
    expect(wrongInMotion([a, b], 8, 240)).toEqual([]);
    // and one on a lap of the other's cycle (4 s round a square, 8 s out and back)
    const c = isoRover({ key: "c", route: [[6.5, 0.9, 0], [8.02, 0.9, 0], [8.02, 2.42, 0], [6.5, 2.42, 0]], period: 4, delay: 2, progress: 0.75 }); // prettier-ignore
    const d = isoRover({ key: "d", route: [[0.5, 5.1, 0], [6.7, 5.1, 0], [6.7, 2.65, 0]], loop: "shuttle", period: 4, delay: 0.5, progress: 0.9, carrying: "info" }); // prettier-ignore
    expect(wrongReduced([c, d])).toEqual([]);
    expect(wrongReduced([d, c])).toEqual([]);
  });
});

describe("random scenes with stopped movers held where they stood, drawn in order", () => {
  for (const { from, to, hug, movers } of [
    { from: 1, to: 50, hug: true, movers: 5 },
    { from: 1, to: 30, hug: false, movers: 4 },
  ])
    it(`seeds ${from}–${to}${hug ? ", round and over the parts" : ""}`, { timeout: 120_000 }, () => {
      const out: string[] = [];
      let held = 0;
      for (let seed = from; seed <= to; seed++) {
        const s = scene(seed, { hug, movers: 1 + (seed % movers), held: true });
        if (!s || !flat(s.parts).some((p) => p.travel?.clock?.held)) continue;
        held++;
        const steps = Math.max(60, Math.round(s.seconds * 5));
        // before they ran each stands at its `progress`, and stopped at once each where its clock had it then: the
        // scene knows where, and every pair of held movers is judged; stopped at moments of their own, only where one
        // stays wholly on one side of the other's route
        for (const [when, placeOf, together] of [
          ["before it ran", undefined, true],
          ...[0.3, 1.7, 5.1].map((t) => [`stopped at ${t} s`, stoppedAt(t), false] as const),
          ...[0.3, 4.4].map((t) => [`all stopped at ${t} s`, stoppedTogether(t), true] as const),
        ] as const) {
          const wrong = wrongInMotion(s.parts, s.seconds, steps, placeOf, together);
          if (wrong.length) out.push(`seed ${seed}, ${when}: ${wrong.slice(0, 3).join("; ")}`);
        }
        const reduced = wrongReduced(s.parts);
        if (reduced.length) out.push(`seed ${seed}, reduced: ${reduced.slice(0, 3).join("; ")}`);
        const tags = wrongTags(s.parts);
        if (tags.length) out.push(`seed ${seed}, named: ${tags.slice(0, 3).join("; ")}`);
      }
      expect(held).toBeGreaterThan((to - from) / 2);
      expect(out).toEqual([]);
    });

  it("a stopped FactoryFloor: its carts and its belts' crates, before they ran and wherever they stopped", () => {
    const out: string[] = [];
    const VARIANTS: FloorStation["variant"][] = [
      "dock",
      "press",
      "machine",
      "scanner",
      "gate",
      "arm",
      "dock",
      "machine",
    ];
    for (const n of [2, 3, 5, 8])
      for (const layout of ["line", "u"] as const)
        for (const rovers of [1, 3])
          for (const mixed of [false, true]) {
            const stations = Array.from({ length: n }, (_, i): FloorStation => ({
              id: `s${i}`,
              label: `S${i}`,
              status: i % 3 === 0 ? "blocked" : "idle",
              variant: mixed ? VARIANTS[i] : "machine",
            }));
            const { parts } = factoryFloor({
              stations,
              layout,
              rovers,
              title: "Line A",
              items: [{ id: "a", at: "s1" }],
            });
            const name = `${n} ${layout}, ${rovers} rovers${mixed ? ", mixed" : ""}`;
            expect(flat(parts as IsoChild[]).filter((p) => p.travel?.clock?.held).length, name).toBeGreaterThanOrEqual(
              rovers,
            );
            for (const [when, placeOf, together] of [
              ["before it ran", undefined, true],
              ...[0.4, 3.3, 7.1, 12.2, 20.3].map((t) => [`stopped at ${t} s`, stoppedAt(t), false] as const),
              ...[0.4, 7.1, 20.3].map((t) => [`all stopped at ${t} s`, stoppedTogether(t), true] as const),
            ] as const) {
              const wrong = wrongInMotion(parts as IsoChild[], 12, 1, placeOf, together);
              if (wrong.length) out.push(`${name}, ${when}: ${wrong.slice(0, 3).join("; ")}`);
            }
            const reduced = wrongReduced(parts as IsoChild[]);
            if (reduced.length) out.push(`${name}, reduced: ${reduced.slice(0, 3).join("; ")}`);
          }
    expect(out).toEqual([]);
  }, 120_000);
});

/**
 * A convoy: carts (and a drone over them) that keep one clock and are held by one object, with any `delay` and any
 * `progress`, so that where they stand before they have run and where they stand once they have run and stopped put
 * them apart differently. And a few still parts about them. Null when they do not fit.
 */
function convoy(seed: number, { own = false }: { own?: boolean } = {}) {
  const r = random(seed);
  const period = pick(r, [4, 6, 8]);
  const loop = pick(r, ["circuit", "circuit", "shuttle"] as const);
  const total = loop === "shuttle" ? 2 * period : period;
  const [x0, y0] = [round(0.5 + r() * 2), round(0.5 + r() * 2)];
  const [w, d] = [round(2 + r() * 3), round(0.8 + r() * 1.7)];
  const routes: [Vec3, ...Vec3[]][] =
    loop === "circuit"
      ? [
          [
            [x0, y0, 0],
            [x0 + w, y0, 0],
            [x0 + w, y0 + d, 0],
            [x0, y0 + d, 0],
          ],
        ]
      : // a lane each, side by side, as FactoryFloor drives them
        Array.from({ length: 3 }, (_, k) => [
          [x0, y0 + k * 0.7, 0],
          [x0 + w, y0 + k * 0.7, 0],
        ]);
  const line = {};
  const delays = new Map<IsoPart, number>();
  const movers: IsoPart[] = [],
    running: IsoPart[] = [];
  const n = 2 + Math.floor(r() * 3);
  for (let k = 0, tries = 0; k < n && tries < 60; tries++) {
    const drone = k > 0 && r() < 0.2;
    const route = drone
      ? ([
          [x0 - 1, y0 + round(r() * d), 1.4],
          [x0 + w + 1, y0 + round(r() * d), 1.4],
        ] as [Vec3, ...Vec3[]])
      : routes[k % routes.length];
    const props = {
      route,
      loop: drone ? ("shuttle" as const) : loop,
      period: drone && loop === "circuit" ? period / 2 : period,
      delay: round(r() * total, 0.25),
      progress: round(r(), 0.05),
      status: "idle" as const,
      variant: drone ? ("drone" as const) : ("cart" as const),
      carrying: r() < 0.5 ? ("info" as const) : undefined,
      key: `${drone ? "drone" : "cart"}${k}`,
    };
    // (each held by an object of its own, as FactoryFloor holds a cart: they stop together only when one change stops all)
    const part = isoRover(props, { held: own ? {} : line });
    // they never meet: neither as they run, nor where each stands before it has run
    const run = (p: IsoPart, t: number) => poseBox(p, ((((t + delays.get(p)!) / total) % 1) + 1) % 1);
    const fresh = (p: IsoPart) => poseBox(p, p.travel!.clock!.delay / p.travel!.clock!.seconds);
    delays.set(part, props.delay);
    let bad = movers.some((o) => meets(fresh(o), fresh(part), 0.02));
    for (let s = 0; s < 400 && !bad; s++) bad = movers.some((o) => meets(run(o, (s / 400) * total), run(part, (s / 400) * total), 0.02)); // prettier-ignore
    if (bad) {
      delays.delete(part);
      continue;
    }
    movers.push(part);
    running.push(isoRover({ ...props, status: "running" }));
    k++;
  }
  if (movers.length < 2) return null;
  // still parts about them, clear of every route
  const still: IsoChild[] = [];
  for (let k = 0, tries = 0, m = Math.floor(r() * 4); k < m && tries < 40; tries++) {
    const at: Vec3 = [round(r() * (x0 + w + 2)), round(r() * (y0 + d + 3)), 0];
    const part = pick(r, [
      () => isoBox({ at, size: [round(0.4 + r()), round(0.4 + r()), round(0.3 + r() * 1.2)], key: `box${k}` }),
      () => isoTower({ at, size: [0.8, 0.8, round(1.5 + r())], status: "idle", load: 0.5, key: `tower${k}` }),
    ])();
    const box = flat([part]).map(boxOf).reduce(join);
    if (movers.some((o) => meets(spaceOf(o), box, 0.1)) || still.some((o) => meets(boxOf(o as IsoPart), box, 0.1)))
      continue;
    still.push(part);
    k++;
  }
  return { parts: [...still, ...movers] as IsoChild[], running: [...still, ...running] as IsoChild[], total, delays };
}

describe("convoys held by one object, whatever their delay and progress", () => {
  // At the first fix of `held`, the scene ordered movers held by one object as if each stood where its `progress` puts
  // it. Once they had run and stopped, each stood where its clock had it then: two carts on one circuit (period 8,
  // delays 0 and 4, progress 0 and 0.1) were drawn in the wrong order when stopped 5.2–5.75 s into the cycle.
  it("the carts of the report: before they ran, and stopped at every moment of the cycle", () => {
    const out: string[] = [];
    const route: [Vec3, ...Vec3[]] = [
      [0, 0, 0],
      [4, 0, 0],
      [4, 0.8, 0],
      [0, 0.8, 0],
    ];
    for (const [d0, d1, p0, p1] of [
      [0, 4, 0, 0.1],
      [0, 2, 0.3, 0.05],
      [0, 4, 0, 0.5],
    ]) {
      const line = {};
      const a = isoRover({ route, period: 8, delay: d0, progress: p0, status: "idle", key: "a" }, { held: line });
      const b = isoRover({ route, period: 8, delay: d1, progress: p1, status: "idle", key: "b" }, { held: line });
      const name = `delays ${d0}/${d1}, progress ${p0}/${p1}`;
      const fresh = wrongInMotion([a, b], 8, 1);
      if (fresh.length) out.push(`${name}, before they ran: ${fresh.join("; ")}`);
      for (let T = 0; T < 8; T += 0.05) {
        const placeOf = (m: IsoPart) => ((((T + (m === a ? d0 : d1)) / 8) % 1) + 1) % 1;
        const ran = wrongInMotion([a, b], 8, 1, placeOf);
        if (ran.length) out.push(`${name}, stopped at ${T.toFixed(2)} s: ${ran.join("; ")}`);
      }
      const reduced = wrongReduced([a, b]);
      if (reduced.length) out.push(`${name}, reduced: ${reduced.join("; ")}`);
    }
    expect(out).toEqual([]);
  });

  it("random convoys: before they ran, and stopped at every moment of the cycle", { timeout: 120_000 }, () => {
    const out: string[] = [];
    let convoys = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const c = convoy(seed);
      if (!c) continue;
      convoys++;
      const fresh = wrongInMotion(c.parts, c.total, 1);
      if (fresh.length) out.push(`seed ${seed}, before they ran: ${fresh.slice(0, 3).join("; ")}`);
      for (let s = 0; s < 48; s++) {
        const T = ((s + 0.37) / 48) * c.total;
        const placeOf = (m: IsoPart) => ((((T + c.delays.get(m)!) / c.total) % 1) + 1) % 1;
        const ran = wrongInMotion(c.parts, c.total, 1, placeOf);
        if (ran.length) out.push(`seed ${seed}, stopped at ${T.toFixed(2)} s: ${ran.slice(0, 3).join("; ")}`);
      }
      const reduced = wrongReduced(c.parts);
      if (reduced.length) out.push(`seed ${seed}, reduced: ${reduced.slice(0, 3).join("; ")}`);
    }
    expect(convoys).toBeGreaterThan(50);
    expect(out).toEqual([]);
  });
});

describe("convoys whose carts are each held by an object of their own", () => {
  // Held by objects of their own, carts on one circuit were ordered against each other only where one stayed wholly
  // on one side of the other's route: before they ran (each at its `progress`) and stopped by one change (a line that
  // stops), each stands where the scene can know, and they are drawn in order there. Stopped at moments of their own,
  // where each stands is not known: they are judged only where one stays on one side of the other's route.
  it(
    "random convoys: before they ran, stopped all at once at every moment, and stopped apart",
    { timeout: 120_000 },
    () => {
      const out: string[] = [];
      let convoys = 0;
      for (let seed = 1; seed <= 80; seed++) {
        const c = convoy(seed, { own: true });
        if (!c) continue;
        convoys++;
        const fresh = wrongInMotion(c.parts, c.total, 1, undefined, true);
        if (fresh.length) out.push(`seed ${seed}, before they ran: ${fresh.slice(0, 3).join("; ")}`);
        for (let s = 0; s < 48; s++) {
          const T = ((s + 0.37) / 48) * c.total;
          const ran = wrongInMotion(c.parts, c.total, 1, stoppedTogether(T), true);
          if (ran.length) out.push(`seed ${seed}, all stopped at ${T.toFixed(2)} s: ${ran.slice(0, 3).join("; ")}`);
          const apart = wrongInMotion(c.parts, c.total, 1, stoppedAt(T));
          if (apart.length)
            out.push(`seed ${seed}, stopped apart at ${T.toFixed(2)} s: ${apart.slice(0, 3).join("; ")}`);
        }
        const reduced = wrongReduced(c.parts);
        if (reduced.length) out.push(`seed ${seed}, reduced: ${reduced.slice(0, 3).join("; ")}`);
        const tags = wrongTags(c.parts);
        if (tags.length) out.push(`seed ${seed}, named: ${tags.slice(0, 3).join("; ")}`);
      }
      expect(convoys).toBeGreaterThan(50);
      expect(out).toEqual([]);
    },
  );
});

describe("convoys setting off for the first time", () => {
  // Before they ever ran, carts stand where their `progress` puts them, which can put them apart otherwise than their
  // clocks do. Set off each on its own, they came onto the clock at paces of their own, and for as long as that took
  // (up to 2.7 s on an 8 s cycle) they stood apart as neither the running nor the stopped drawing had them. They are
  // drawn in one line (`data-line`), which attachMotion sets off as one, each as far behind its clock as the others
  // (`lagTogether`): wherever they are on the way, running or stopped, they stand as the clock had them at one moment.
  it("random convoys: one line, and where they stand on the way back onto the clock", { timeout: 120_000 }, () => {
    const out: string[] = [];
    let lines = 0;
    for (const own of [false, true])
      for (let seed = 1; seed <= 80; seed++) {
        const c = convoy(seed, { own });
        if (!c) continue;
        const tags = wrongTags(c.running);
        if (tags.length) out.push(`seed ${seed}, running, named: ${tags.slice(0, 3).join("; ")}`);
        const carts = flat(c.parts).filter((p) => p.travel?.clock?.held);
        if (new Set(drawn(c.running).copies.map((x) => tagsOf(x.part).line)).size === 1) lines++;
        const cycle = c.total * 1000;
        for (const t0 of [130, 2900, 6100]) {
          // each where its `progress` put it, set off at t0 ms: how far behind its clock it stands
          const behind = carts.map((m) => {
            const { delay, ran, seconds } = m.travel!.clock!;
            return { behind: ((((t0 + ran! * 1000 - delay * 1000) % cycle) + cycle) % cycle), cycle: seconds * 1000 }; // prettier-ignore
          });
          const lag = lagTogether(behind, cycle);
          // each moves as little as one has to: no lag (to the millisecond) moves the one that moves most less far
          const off = (lag: number) =>
            Math.max(
              ...behind.map(({ behind: b, cycle: c }) => {
                const d = (((lag - b) % c) + c) % c;
                return Math.min(d, c - d);
              }),
            );
          let least = Infinity;
          for (let l = 0; l < cycle; l++) least = Math.min(least, off(l));
          if (off(lag) > least + 1)
            out.push(`seed ${seed}, set off at ${t0}: one moves ${off(lag)} ms, where ${least} would do`);
          // on the way, or stopped on it, they stand where the clock had them all `lag` ago
          for (const x of [0, 400, 1100]) {
            const wrong = wrongInMotion(c.parts, c.total, 1, stoppedTogether((t0 + x - lag) / 1000), true);
            if (wrong.length)
              out.push(`seed ${seed}, ${x} ms after setting off at ${t0}: ${wrong.slice(0, 3).join("; ")}`);
          }
        }
      }
    expect(lines).toBeGreaterThan(100);
    expect(out).toEqual([]);
  });
});

describe("movers whose order does not turn on their spacing", () => {
  // A cart on a circuit of its own wholly in front of another's meets it on screen, and is drawn in front of it however
  // far apart they are. Set off while the other runs, or for the first time where its `progress` puts it, it comes back
  // onto the clock on its own, without a step: it names no line (`data-line`), which attachMotion would set off as one.
  it("name no line, while carts on one circuit do", () => {
    const back: Vec3[] = [
      [1, 1, 0],
      [6, 1, 0],
      [6, 1.8, 0],
      [1, 1.8, 0],
    ];
    const front: Vec3[] = back.map(([x, y, z]) => [x, y + 1.6, z]);
    const cart = (route: Vec3[], delay: number, key: string) =>
      isoRover({ route: route as [Vec3, ...Vec3[]], period: 8, delay, progress: 0, status: "running", key });
    const lines = (parts: IsoChild[]) => new Set(drawn(parts).copies.map((c) => tagsOf(c.part).line));
    const apart = [cart(back, 0, "a"), cart(front, 2, "b")];
    // (they do meet on screen: the front one passes over the back one's near leg)
    const spaces = apart.map((m) => spaceOf(m));
    expect(relate(spaces[0], spaces[1])).toBe(-1);
    expect(lines(apart)).toEqual(new Set([undefined]));
    expect(lines([cart(back, 0, "a"), cart(back, 4, "b")]).size).toBe(1);
    expect(lines([cart(back, 0, "a"), cart(back, 4, "b")]).has(undefined)).toBe(false);
  });

  // A drone's mark on the floor rides its route apart from it. Where its drone steps to its line's spacing as it sets
  // off, it steps with it, so that it stays under it: it names the drone and its line.
  it("a drone's mark on the floor sets off with its drone's line", () => {
    const route: [Vec3, ...Vec3[]] = [
      [1, 1, 1.2],
      [6, 1, 1.2],
      [6, 1.8, 1.2],
      [1, 1.8, 1.2],
    ];
    const drone = (delay: number, progress: number, key: string) =>
      isoRover({ route, period: 8, delay, progress, status: "running", variant: "drone", key });
    const order = drawOrder([drone(0, 0, "a"), drone(4, 0.1, "b")]);
    const tags = (key: string) => order.filter((p) => p.key === key).map(tagsOf);
    const line = tagsOf(order.find((p) => p.key?.startsWith("b"))!).line;
    expect(line).toBeDefined();
    expect(tags("a-mark")).toEqual([{ mover: "k:a", line }]);
    expect(tags("b-mark")).toEqual([{ mover: "k:b", line }]);
    // alone, in no line, it is as it was
    expect(
      drawOrder([drone(0, 0, "a")])
        .filter((p) => p.key === "a-mark")
        .map(tagsOf),
    ).toEqual([{ mover: undefined, line: undefined }]);
  });
});
