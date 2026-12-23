// A seeded sweep of random kitbashed scenes: buildings, stations, belts, racks, cranes, arms, masts and groups placed
// apart, and carts, workers and drones on routes round them, over them and past them (never through a part or
// another mover). Each scene is drawn as a page would draw it, and the drawn order of the copies on show is checked
// against the boxes in 3D: with motion, at many moments of the cycle the movers share (each copy shown in its
// stretches, read from the keyframes it renders, and exactly one copy of each mover there shown); with motion reduced,
// once, where each mover stands (its `progress`, the copy shown by its inline visibility). Each scene in the seed
// ranges below was clean once these were fixed: a loop broken by moving a far-off mover ahead of its order, a gate
// whose pieces closed a loop, a walk too coarse to see a partner pass, and the copy a lapped mover shows when motion is
// reduced.
import { describe, expect, it } from "vitest";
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
function building(r: Rand, at: Vec3, kind: string, k: number, periods: number[]): IsoChild {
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
        status: "running",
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
        status: "running",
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
function scene(seed: number, { hug, movers: most }: { hug: boolean; movers: number }) {
  const r = random(seed);
  const [W, D] = [6 + Math.floor(r() * 9), 6 + Math.floor(r() * 5)];
  const periods = [4, 6, 8, 12];
  const placed: { space: IsoBox; part: IsoChild }[] = [];
  for (let k = 0, tries = 0, n = 3 + Math.floor(r() * 8); k < n && tries < 200; tries++) {
    const at: Vec3 = [round(r() * (W - 2)), round(r() * (D - 2)), 0];
    const part = building(r, at, pick(r, KINDS), k, periods);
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
    const part =
      kind === "agent"
        ? isoAgent(props)
        : isoRover({ ...props, variant: kind === "drone" ? "drone" : "cart", carrying });
    if (!part.travel) continue;
    let bad = false;
    for (let s = 0; s <= 400 && !bad; s++) {
      const b = poseBox(part, s / 400);
      bad = still.some((o) => meets(o.space, b, o.margin));
    }
    // nor another mover, at any moment of the cycle they share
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

/** With motion: at `steps` moments over `seconds`, the copies on show drawn out of order (with each other, with still objects). */
function wrongInMotion(input: IsoChild[], seconds: number, steps: number): string[] {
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
      const f = frac(clock.seconds, c.time?.delay ?? clock.delay);
      const g = c.time ? frac(c.time.seconds, c.time.delay) : f;
      const show = c.time?.show;
      // a moment at a cut (written to 0.001%) is not judged
      if (show?.some(([a, b]) => Math.abs(g - a) < 3e-5 || Math.abs(g - b) < 3e-5)) {
        atCut.add(c.mover);
        return [];
      }
      if (show && !show.some(([a, b]) => g >= a && g < b)) return [];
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
      if (!mine && !m.travel!.pose(frac(clock.seconds, clock.delay)).hidden) wrong.add(`${m.key}: no copy on show`);
    }
    for (let i = 0; i < on.length; i++) {
      const A = on[i];
      for (let j = i + 1; j < on.length; j++) {
        const B = on[j];
        if (A.c.mover === B.c.mover) continue;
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
  for (const m of movers.filter((m) => m.travel!.clock && !m.travel!.clock.held)) {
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
          if (moving.length) out.push(`seed ${seed}, with motion: ${moving.slice(0, 3).join("; ")}`);
          if (reduced.length) out.push(`seed ${seed}, reduced: ${reduced.slice(0, 3).join("; ")}`);
        }
        expect(scenes).toBeGreaterThan((to - from) / 2);
        expect(out).toEqual([]);
      },
    );
});
