// FactoryFloor's anonymous work, followed in time at every kind of station: a crate never comes from nowhere and never
// vanishes in plain sight. Each end of a run of crates is a machine's face (it goes in or comes out of sight), an arm's
// gripper (it lifts the crate or has just put it down), the next run (it rides straight on), or a crate standing still
// there (it splits off it, or lands on it and stays).
import { describe, expect, it } from "vitest";
import { STATUS_META, STATUSES, type Status } from "../src/core/status";
import { factoryFloor, type FloorStation } from "../src/core/iso/factory-floor";
import { isoLane, type IsoLaneCrate } from "../src/core/iso/lane";
import { toHtml } from "../src/core/vnode";
import { drawOrder, relate, type IsoPart } from "../src/core/iso/scene";
import { shareLegs } from "../src/core/iso/iso-internal";
import { ISO_COS } from "../src/core/iso/iso-math";
import { silhouette, type Vec3 } from "../src/core/iso/projection";
import type { VNode } from "../src/core/vnode";

type Variant = NonNullable<FloorStation["variant"]>;
const KINDS: Variant[] = ["machine", "press", "scanner", "gate", "dock", "arm"];
const PADS: Variant[] = ["scanner", "gate", "dock"];

const flat = (parts: unknown[]) =>
  (parts.flat(9) as (IsoPart | false | null)[]).flatMap((p) => (p ? [p, ...(p.apart ?? [])] : []));
/** The far corner of the box a mover fills at time t, on the page's clock. */
const at = (p: IsoPart, t: number): Vec3 => {
  const c = p.travel!.clock!;
  const f = (t + c.delay) / c.seconds;
  return p.travel!.pose(f - Math.floor(f)).at;
};
const near = (a: Vec3, b: Vec3) => Math.max(...[0, 1, 2].map((k) => Math.abs(a[k] - b[k]))) < 0.02;
/** A mover that rides: one on a run that moves (a stopped run's crates are still, or held where they stand). */
const rides = (p: IsoPart) => !!p.travel?.clock && p.travel.clock.held === undefined;

/**
 * Every way a floor's anonymous crates can fail to hold together, as messages: a crate riding a run that stands, one
 * that starts or ends in plain sight, a still crate in signal.
 */
function breaks(stations: FloorStation[], layout: "line" | "u", tracked = false): string[] {
  const floor = factoryFloor({ stations, layout, items: tracked ? [{ id: "w", at: stations[0].id }] : undefined });
  const all = flat(floor.parts);
  const out: string[] = [];
  const crates = all.filter((p) => /-crate\d+$/.test(p.key ?? ""));
  const loads = all.filter((p) => /-arm-load$/.test(p.key ?? ""));
  const stocks = all.filter((p) => /-stock$/.test(p.key ?? ""));
  if (tracked) {
    // the items are the work: nothing else rides, waits or is carried
    for (const p of [...crates, ...loads, ...stocks]) out.push(`${p.key} beside tracked items`);
    return out;
  }
  // the boxes the machines and presses stand in: work goes in and comes out of sight there
  const machines = stations
    .filter((s) => s.variant === undefined || s.variant === "machine" || s.variant === "press")
    .map((s) => all.find((p) => p.key === s.id)!);
  const atMachine = (c: Vec3) =>
    machines.some((m) => [0, 1].every((k) => c[k] + 0.36 >= m.at[k] - 0.03 && c[k] <= m.at[k] + m.footprint[k] + 0.03));
  // still crates are never signal, and nothing on a stopped run moves
  for (const p of [...stocks, ...crates.filter((c) => !rides(c))]) {
    const html = toHtml(p.render({ unit: 32, pid: "s", offset: [0, 0, 0] }));
    if (/signal/.test(html)) out.push(`${p.key} stands still in signal`);
    if (p.travel?.clock && !p.travel.clock.held) out.push(`${p.key} moves`);
  }
  const riding = crates.filter(rides);
  for (const c of riding) {
    const { seconds, delay } = c.travel!.clock!;
    // the moment it wraps from the end of its run back to the start, twice over (a later beat as well)
    for (const t of [0, seconds].map((k) => k + (((-delay % seconds) + seconds) % seconds || seconds))) {
      const [end, start] = [at(c, t - 0.001), at(c, t + 0.001)];
      const others = riding.filter((o) => o !== c);
      const goes =
        atMachine(end) ||
        loads.some((l) => near(at(l, t + 0.001), end)) ||
        others.some((o) => near(at(o, t + 0.001), end)) ||
        stocks.some((s) => near(s.at, end));
      const comes =
        atMachine(start) ||
        loads.some((l) => near(at(l, t - 0.001), start)) ||
        others.some((o) => near(at(o, t - 0.001), start)) ||
        stocks.some((s) => near(s.at, start));
      if (!goes) out.push(`${c.key} vanishes at [${end.map((v) => v.toFixed(2))}]`);
      if (!comes) out.push(`${c.key} appears at [${start.map((v) => v.toFixed(2))}]`);
    }
  }
  // a crate standing at the end of a run that moves is what its crates land on, or split off: it stands where one ends
  // or starts
  for (const s of stocks.filter((p) => !/-(pick|place)-stock$/.test(p.key ?? ""))) {
    const meets = riding.some((c) => near(c.travel!.pose(0).at, s.at) || near(c.travel!.pose(0.99999).at, s.at));
    if (!meets) out.push(`${s.key} stands where no crate rides`);
  }
  return out;
}

/** A line of `n` stations: `self` at `place`, `before` and `after` on either side of it, the rest machines that run. */
function line(
  n: number,
  place: number,
  self: [Variant, Status],
  before: [Variant, Status],
  after: [Variant, Status],
): FloorStation[] {
  return Array.from({ length: n }, (_, i) => {
    const [variant, status] =
      i === place ? self : i === place - 1 ? before : i === place + 1 ? after : (["machine", "running"] as const);
    return { id: `s${i}`, label: `S${i}`, variant, status };
  });
}

describe("FactoryFloor's work at every kind of station", () => {
  // a station in the middle of a line, first and last in one, and on either side of the turn of a U
  const places = [
    { n: 3, at: 1, layout: "line" as const },
    { n: 3, at: 0, layout: "line" as const },
    { n: 3, at: 2, layout: "line" as const },
    { n: 4, at: 1, layout: "u" as const },
    { n: 4, at: 2, layout: "u" as const },
    { n: 2, at: 0, layout: "u" as const },
    { n: 2, at: 1, layout: "u" as const },
  ];

  it("a pad's crates ride across it in every combination of statuses, from and to every kind of neighbour", () => {
    let checked = 0;
    const failures: string[] = [];
    for (const { n, at: place, layout } of places)
      for (const kind of PADS)
        for (const self of STATUSES)
          for (const nb of KINDS)
            for (const before of STATUSES)
              for (const after of STATUSES) {
                // each neighbour in turn of each kind; the other a machine that runs
                for (const [bv, av] of [
                  [nb, "machine"],
                  ["machine", nb],
                ] as const) {
                  if (bv === "machine" && av === "machine" && nb !== "machine") continue;
                  const stations = line(n, place, [kind, self], [bv, before], [av, after]);
                  const what = `${layout} of ${n}: ${bv} ${before} → ${kind} ${self} at ${place} → ${av} ${after}`;
                  failures.push(...breaks(stations, layout).map((b) => `${b}; ${what}`));
                  checked++;
                }
              }
    expect(failures.slice(0, 20)).toEqual([]);
    expect(checked).toBeGreaterThan(10000);
  }, 120_000);

  it("every kind of station, next to every other, holds together in every status, in a line and a U", () => {
    const failures: string[] = [];
    for (const layout of ["line", "u"] as const)
      for (const a of KINDS)
        for (const b of KINDS)
          for (const sa of STATUSES)
            for (const sb of STATUSES) {
              const stations: FloorStation[] = [
                { id: "a", label: "A", variant: a, status: sa },
                { id: "b", label: "B", variant: b, status: sb },
                { id: "c", label: "C", status: "running" },
              ];
              failures.push(...breaks(stations, layout).map((x) => `${x}; ${layout}: ${a} ${sa} → ${b} ${sb}`));
            }
    expect(failures.slice(0, 20)).toEqual([]);
  });

  it("with tracked items, nothing rides, waits or is carried but the items, at every kind of station", () => {
    for (const { n, at: place, layout } of places)
      for (const kind of KINDS)
        for (const self of STATUSES) {
          const stations = line(n, place, [kind, self], ["dock", "running"], ["scanner", "running"]);
          expect(breaks(stations, layout, true), `${layout} ${kind} ${self} at ${place}`).toEqual([]);
        }
  });

  it("a running pad's crates ride across its strip, under the arch or the raised boom, at a belt's height", () => {
    for (const kind of PADS) {
      const stations = line(3, 1, [kind, "running"], ["machine", "running"], ["machine", "running"]);
      const all = flat(factoryFloor({ stations }).parts);
      const pad = all.find((p) => p.key === "s1")!;
      const run = all.filter((p) => p.key?.startsWith("s0-belt-crate") && rides(p));
      expect(run.length, kind).toBeGreaterThan(0);
      // the run ends at the far edge of the pad, where the belt out starts
      const end = run[0].travel!.pose(0.99999).at;
      expect(end[0] + 0.18, kind).toBeCloseTo(pad.at[0] + pad.footprint[0], 3);
      expect(end[2], kind).toBeCloseTo(0.4, 5);
      // and the strip it rides runs as the station does
      const strip = all.filter((p) => /^s1-strip\d$/.test(p.key ?? ""));
      expect(strip.length, kind).toBeGreaterThan(0);
      for (const p of strip) expect(p.at[2] + p.height!, kind).toBeCloseTo(0.4, 5);
    }
  });

  it("at a gate that is down, the crates wait in front of the boom", () => {
    for (const status of ["queued", "blocked", "failed"] as const)
      for (const layout of ["line", "u"] as const)
        for (const place of [1, 2]) {
          const stations = line(4, place, ["gate", status], ["machine", "running"], ["machine", "running"]);
          const all = flat(factoryFloor({ stations, layout }).parts);
          const boom = all.find((p) => p.key === `s${place}-boom`)!;
          const waiting = all.filter((p) => p.key?.startsWith(`s${place - 1}-belt-crate`));
          expect(waiting.length).toBeGreaterThan(0);
          // in the direction work rides (back along x after the turn of a U), every one stops short of the boom
          const back = layout === "u" && place === 2;
          for (const c of waiting)
            if (back) expect(c.at[0], `${status} ${layout} ${place}`).toBeGreaterThan(boom.at[0] + boom.footprint[0]);
            else expect(c.at[0] + 0.36, `${status} ${layout} ${place}`).toBeLessThan(boom.at[0]);
        }
  });

  it("a stopped line keeps its crates still, and a running one carries no more than its runs hold", () => {
    expect(STATUS_META.running.active).toBe(true);
    for (const kind of KINDS) {
      const still = line(4, 1, [kind, "blocked"], ["dock", "done"], ["scanner", "failed"]).map((s) => ({
        ...s,
        status: "blocked" as Status,
      }));
      for (const layout of ["line", "u"] as const)
        expect(flat(factoryFloor({ stations: still, layout }).parts).filter(rides), `${kind} ${layout}`).toEqual([]);
    }
  });
});

describe("FactoryFloor's arm stations and tracked items", () => {
  type Box = { at: Vec3; footprint: [number, number] };
  const middle = (b: Box): [number, number] => [b.at[0] + b.footprint[0] / 2, b.at[1] + b.footprint[1] / 2];
  const alongX = (b: Box) => b.footprint[0] > b.footprint[1];
  /** The two ends of a belt (or a floor lane) on its centre line, the one nearer `to` first. */
  const ends = (b: Box, to: [number, number]): [[number, number], [number, number]] => {
    const [mx, my] = middle(b);
    const e: [number, number][] = alongX(b)
      ? [
          [b.at[0], my],
          [b.at[0] + b.footprint[0], my],
        ]
      : [
          [mx, b.at[1]],
          [mx, b.at[1] + b.footprint[1]],
        ];
    const d = (p: [number, number]) => Math.hypot(p[0] - to[0], p[1] - to[1]);
    return d(e[0]) <= d(e[1]) ? [e[0], e[1]] : [e[1], e[0]];
  };
  /** Moved `by` along the line from `p` toward `q`. */
  const toward = (p: [number, number], q: [number, number], by: number): [number, number] => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return [p[0] + ((q[0] - p[0]) / l) * by, p[1] + ((q[1] - p[1]) / l) * by];
  };

  it("a tracked item glides across an arm's pad beside its base, in plain sight, and the arm still reaches", () => {
    const configs: [string, "line" | "u", boolean[]][] = [
      ["every station an arm, in a line", "line", [true, true, true, true]],
      ["arms between machines, in a line", "line", [false, true, false, true, false]],
      ["every station an arm, in a U", "u", [true, true, true, true, true, true]],
      ["arms at the turn of a U", "u", [false, false, true, true, false, false]],
      ["arms at the turn of a short U", "u", [true, true]],
    ];
    let checked = 0;
    for (const [what, layout, arms] of configs) {
      const stations: FloorStation[] = arms.map((arm, i) => ({
        id: `s${i}`,
        label: `S${i}`,
        status: "running",
        variant: arm ? "arm" : undefined,
      }));
      const all = flat(factoryFloor({ stations, layout, items: [{ id: "w", at: "s0" }] }).parts);
      const find = (key: string) => all.find((p) => p.key === key);
      const lanes = all.filter((p) => /-lane$/.test(p.key ?? ""));
      stations.forEach((s, i) => {
        if (s.variant !== "arm" || i === stations.length - 1) return;
        const pad = find(s.id)!;
        const base = find(`${s.id}-arm-base`)!;
        const c = middle(base);
        // what an item rides into the station on (the floor before the first) and out of it on
        const into = (i > 0 ? find(`s${i - 1}-belt`) : find(`${s.id}-lane`))!;
        const out = find(`${s.id}-belt`)!;
        const padMid = middle(pad);
        const [inEnd, inFar] = ends(into, padMid),
          [outStart, outFar] = ends(out, padMid);
        // straight across, or round the corner where the two centre lines meet
        const route: [number, number][] =
          alongX(into) === alongX(out)
            ? [inEnd, outStart]
            : [inEnd, alongX(into) ? [outStart[0], inEnd[1]] : [inEnd[0], outStart[1]], outStart];
        const half = 0.18;
        for (let k = 0; k < route.length - 1; k++) {
          const [p, q] = [route[k], route[k + 1]];
          const lo = [Math.min(p[0], q[0]) - half, Math.min(p[1], q[1]) - half],
            hi = [Math.max(p[0], q[0]) + half, Math.max(p[1], q[1]) + half];
          const apart = [0, 1].some((a) => base.at[a] >= hi[a] || base.at[a] + base.footprint[a] <= lo[a]);
          expect(apart, `${what}: ${s.id}'s base across the leg ${p} → ${q}`).toBe(true);
          // and all the way along it, every corner of the crate stands over a lane: it is shown whole, never cut
          for (let f = 0; f <= 1; f += 0.05) {
            const m = [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
            for (const [ox, oy] of [
              [-half, -half],
              [half, -half],
              [-half, half],
              [half, half],
            ]) {
              const c = [m[0] + ox, m[1] + oy];
              const over = lanes.some((l) =>
                [0, 1].every((a) => c[a] >= l.at[a] - 1e-9 && c[a] <= l.at[a] + l.footprint[a] + 1e-9),
              );
              expect(over, `${what}: ${s.id}, a crate at ${m.map((v) => v.toFixed(2))} outside every lane`).toBe(true);
            }
          }
        }
        // the base stands on the pad, and reaches the end of the belt into it and the start of the one out of it
        for (const a of [0, 1]) {
          expect(base.at[a] - 0.12, `${what}: ${s.id}`).toBeGreaterThanOrEqual(pad.at[a] - 1e-9);
          expect(base.at[a] + base.footprint[a] + 0.12, `${what}: ${s.id}`).toBeLessThanOrEqual(
            pad.at[a] + pad.footprint[a] + 1e-9,
          );
        }
        const pick = i > 0 ? toward(inEnd, inFar, 0.2) : null;
        const place = toward(outStart, outFar, 0.2);
        for (const p of pick ? [pick, place] : [place])
          expect(Math.hypot(p[0] - c[0], p[1] - c[1]), `${what}: ${s.id} reaches ${p}`).toBeLessThanOrEqual(1.15);
        checked++;
      });
    }
    expect(checked).toBe(13);
  });
});

/**
 * How far outside a lane's window (or a part's outline) a pixel's centre may lie and still count as inside it, in px:
 * the window's corners and each of the item's moves are written to 0.1px, so a seam between two windows that meet, or
 * a window and the item's edge, may lie up to 0.1px off where the geometry puts it. It keeps the check from turning on
 * that rounding, and is too thin to hide a gap of a whole pixel (the floors here pass with none at all).
 */
const EDGE = 0.15;
const OVERPAINT = Number(process.env.OVERPAINT ?? 1);

/**
 * A tracked item's glide from one station to another, frame by frame, as the lanes draw it: the nested moves (one per
 * world axis, and in a U the rest of its x past the belt across, in the y move's `translate`) and each lane's
 * `visibility`, read off the rendered lanes before and after (their transforms, and their transitions' delays,
 * durations and easing), so it follows the real timing of its legs and the `only` delays. Returns the frames in which
 * it is drawn wrongly: in a lane, painted over an arm's pedestal it stands behind (or inside), or sunk into a belt, pad
 * or strip it rides over; anywhere, passing through a pedestal's column, or missing pixels that should show (see below).
 */
function glide(
  stations: FloorStation[],
  layout: "line" | "u",
  from: string,
  to: string,
  ahead = 0,
  unit = 32,
): string[] {
  // `ahead` items wait at each end before it, so it stands that far back in the row at both
  const queue = (st: string) => Array.from({ length: ahead }, (_, k) => ({ id: `${st}-${k}`, at: st }));
  const floorAt = (st: string) =>
    factoryFloor({ stations, layout, unit, items: [...queue(from), ...queue(to), { id: "w", at: st }] });
  const [before, after] = [floorAt(from), floorAt(to)];
  const all = flat(after.parts);
  const order = new Map<string, number>();
  drawOrder(after.parts).forEach((p, i) => p.key && !order.has(p.key) && order.set(p.key, i));
  const pedestals = all.filter((p) => /-arm-base$/.test(p.key ?? ""));
  // what the item rides on: the belts, an arm's pad, the strips and tables across the other pads
  const pads = new Set(
    stations.filter((s) => s.variant && s.variant !== "machine" && s.variant !== "press").map((s) => s.id),
  );
  const surfaces = all.filter((p) => /-belt$|-(strip\d+|table)$/.test(p.key ?? "") || pads.has(p.key ?? ""));
  const boxOf = (p: IsoPart) => ({
    min: p.at,
    max: [p.at[0] + p.footprint[0], p.at[1] + p.footprint[1], p.at[2] + p.height!] as Vec3,
  });
  const lanes = (parts: unknown[]) =>
    new Map(
      flat(parts)
        .filter((p) => /-lane$/.test(p.key ?? ""))
        .map((p) => [p.key!, p]),
    );
  const [lanesBefore, lanesAfter] = [lanes(before.parts), lanes(after.parts)];
  const ctx = { unit, pid: "s", offset: [0, 0, 0] as Vec3 };
  const kids = (n: VNode) => n.children.filter((c): c is VNode => typeof c !== "string");
  /** The item's three nested groups in a lane (x, y, z), and the lane's clip outline. */
  const read = (lane: IsoPart) => {
    const root = lane.render(ctx);
    const clip = kids(kids(root)[0])[0].attrs.points as string;
    const outer = kids(kids(root).find((c) => c.key === "crates")!).find((c) => c.key === "w")!;
    const middle = kids(outer)[0],
      inner = kids(middle)[0];
    return { clip, groups: [outer, middle, inner] };
  };
  // each group's move, by the property it moves (where the line changes rows, the y group's `translate` is the rest of x)
  const shift = (g: VNode, prop = "transform") =>
    (String(g.style![prop] ?? "0 0").match(/-?[\d.]+/g) ?? []).map(Number);
  /** `transition` entries by property: delay, duration and easing. */
  const timing = (g: VNode) =>
    new Map(
      String(g.style!.transition)
        .split(/,\s*(?=[a-z])/)
        .map((t) => {
          const [prop, dur, ...rest] = t.trim().split(/\s+(?![^(]*\))/);
          const curve = rest.find((r) => /^cubic-bezier|^linear$/.test(r)) ?? "linear";
          const delay = rest.find((r) => /ms$/.test(r)) ?? "0ms";
          return [prop, { dur: parseFloat(dur), delay: parseFloat(delay), curve }] as const;
        }),
    );
  const ease = (curve: string, u: number) => {
    const m = curve.match(/cubic-bezier\(([^)]*)\)/);
    if (!m) return u;
    const [x1, y1, x2, y2] = m[1].split(",").map(Number);
    const bez = (a: number, b: number, s: number) => 3 * (1 - s) ** 2 * s * a + 3 * (1 - s) * s * s * b + s ** 3;
    let [lo, hi] = [0, 1];
    for (let k = 0; k < 40; k++) {
      const mid = (lo + hi) / 2;
      if (bez(x1, x2, mid) < u) lo = mid;
      else hi = mid;
    }
    return bez(y1, y2, (lo + hi) / 2);
  };
  const progress = (tm: { dur: number; delay: number; curve: string } | undefined, t: number) =>
    !tm ? 1 : ease(tm.curve, Math.min(1, Math.max(0, (t - tm.delay) / Math.max(tm.dur, 1e-9))));
  const points = (s: string) => s.split(" ").map((p) => p.split(",").map(Number) as [number, number]);
  /** Twice the area of a polygon, signed by its winding. */
  const area2 = (poly: [number, number][]) =>
    poly.reduce((a, [x, y], i) => a + x * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * y, 0);
  const area = (poly: [number, number][]) => Math.abs(area2(poly)) / 2;
  /** The part of convex polygon `a` inside convex polygon `b` (Sutherland–Hodgman). */
  const clipTo = (a: [number, number][], b: [number, number][]) => {
    const sign = Math.sign(
      b.reduce((s, [x, y], i) => s + x * b[(i + 1) % b.length][1] - b[(i + 1) % b.length][0] * y, 0),
    );
    let out = a;
    for (let i = 0; i < b.length && out.length; i++) {
      const [p, q] = [b[i], b[(i + 1) % b.length]];
      const inside = ([x, y]: [number, number]) =>
        sign * ((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])) >= 0;
      const cut = (s: [number, number], e: [number, number]): [number, number] => {
        const [dx, dy] = [e[0] - s[0], e[1] - s[1]];
        const t =
          ((q[0] - p[0]) * (p[1] - s[1]) - (q[1] - p[1]) * (p[0] - s[0])) / ((q[0] - p[0]) * dy - (q[1] - p[1]) * dx);
        return [s[0] + dx * t, s[1] + dy * t];
      };
      const input = out;
      out = [];
      input.forEach((e, k) => {
        const s = input[(k + input.length - 1) % input.length];
        if (inside(e)) {
          if (!inside(s)) out.push(cut(s, e));
          out.push(e);
        } else if (inside(s)) out.push(cut(s, e));
      });
    }
    return out;
  };
  const out = new Map<string, string[]>();
  const note = (what: string, seenAt: string) => out.set(what, [...(out.get(what) ?? []), seenAt]);
  const move = `${from} → ${to}${ahead ? ` behind ${ahead}` : ""}`;
  const shapes = (parts: IsoPart[]) =>
    parts.map((p) => ({ p, box: boxOf(p), outline: points(silhouette(p.at, [...p.footprint, p.height!], unit)) }));
  const [under, beside] = [shapes(surfaces), shapes(pedestals)];
  const pairs = [...lanesAfter].flatMap(([key, lane]) => {
    const was = lanesBefore.get(key);
    return was ? [{ key, a: read(was), b: read(lane) }] : [];
  });
  // the item moves alike in every lane: only whether it shows there differs
  const { a, b } = pairs[0];
  const tms = b.groups.map(timing);
  // As attachMotion plays it: where its line changes rows, the legs it moves along share the move's time by how far
  // each goes, and what is timed by them (its height, its showing in a lane) keeps its place in them (see shareLegs).
  let warp = (t: number) => t;
  const legs = (
    [
      [0, "transform"],
      [1, "transform"],
      [1, "translate"],
    ] as const
  ).filter(([k, prop]) => tms[k].has(prop) && shift(a.groups[k], prop).join() !== shift(b.groups[k], prop).join());
  if (b.groups[0].attrs["data-leg"] !== undefined && legs.length > 1) {
    const share = shareLegs(
      legs.map(([k, prop]) => {
        const [s0, s1] = [shift(a.groups[k], prop), shift(b.groups[k], prop)];
        const tm = tms[k].get(prop)!;
        return { delay: tm.delay, duration: tm.dur, length: Math.hypot(s1[0] - s0[0], s1[1] - s0[1]) };
      }),
    );
    legs.forEach(([k, prop], n) =>
      tms[k].set(prop, { ...tms[k].get(prop)!, delay: share.legs[n].delay, dur: share.legs[n].duration }),
    );
    warp = share.warp;
    for (const [prop, tm] of tms[2])
      tms[2].set(prop, { ...tm, delay: warp(tm.delay), dur: warp(tm.delay + tm.dur) - warp(tm.delay) });
  }
  const vis = (g: VNode) => g.style!.visibility !== "hidden";
  // What stands in front of the item or paints over it, besides the lanes: every part on the object layer but the
  // floor and an arm's links (`loose`: their box is the space they sweep, not what is drawn), by its box. Each lane and
  // part with its place in the drawing order, and its outline as a convex region of the screen.
  const region = (poly: [number, number][]) => {
    const sign = Math.sign(area2(poly));
    const edges = poly.map(([x0, y0], k) => {
      const [x1, y1] = poly[(k + 1) % poly.length];
      const l = Math.hypot(x1 - x0, y1 - y0) || 1;
      return [x0, y0, (sign * (x1 - x0)) / l, (sign * (y1 - y0)) / l];
    });
    const xs = poly.map((p) => p[0]),
      ys = poly.map((p) => p[1]);
    return {
      box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
      /** Whether (x, y) lies inside, or at most `eps` px outside. */
      has: (x: number, y: number, eps: number) =>
        edges.every(([x0, y0, dx, dy]) => dx * (y - y0) - dy * (x - x0) >= -eps),
    };
  };
  const solids = all
    .filter((p) => p.layer === 0 && p.key && !/-lane$/.test(p.key) && !p.loose && !p.travel && (p.height ?? 0) > 0)
    .map((p) => {
      const poly = points(silhouette(p.at, [...p.footprint, p.height!], unit));
      return { p, box: boxOf(p), rank: order.get(p.key!)!, poly, at: region(poly) };
    });
  const windows = new Map(pairs.map(({ key, b }) => [key, { rank: order.get(key)!, at: region(points(b.clip)) }]));
  const meets = (r: number[], s: number[]) => r[0] <= s[2] && s[0] <= r[2] && r[1] <= s[3] && s[1] <= r[3];
  for (let t = 0; t <= 700; t += 5) {
    // each group's own shift, part way from where it was to where it goes
    const px = [...b.groups.map((_, k) => [k, "transform"] as const), [1, "translate"] as const].map(([k, prop]) => {
      const [s0, s1] = [shift(a.groups[k], prop), shift(b.groups[k], prop)];
      const f = progress(tms[k].get(prop), t);
      return [s0[0] + (s1[0] - s0[0]) * f, s0[1] + (s1[1] - s0[1]) * f];
    });
    const at: Vec3 = [(px[0][0] + px[3][0]) / (ISO_COS * unit), -px[1][0] / (ISO_COS * unit), -px[2][1] / unit];
    const crate = { min: at, max: [at[0] + 0.36, at[1] + 0.36, at[2] + 0.36] as Vec3 };
    const outline = points(silhouette(at, [0.36, 0.36, 0.36], unit));
    const frame = `${t}ms [${at.map((v) => v.toFixed(2))}]`;
    // never through a pedestal, shown or not: a crate's path keeps out of the column each one stands in
    for (const { p, box } of beside)
      if (
        at[0] < box.max[0] - 1e-6 &&
        at[0] + 0.36 > box.min[0] + 1e-6 &&
        at[1] < box.max[1] - 1e-6 &&
        at[1] + 0.36 > box.min[1] + 1e-6
      )
        note(`${move}: in ${p.key}'s column`, frame);
    const showing: string[] = [];
    for (const { key, a, b } of pairs) {
      // a change of visibility over 1ms: visible all through the change, whichever way it goes
      const [shown0, shown1] = [vis(a.groups[0]), vis(b.groups[0])];
      const flip = timing(b.groups[0]).get("visibility");
      const [on, off] = flip ? [warp(flip.delay), warp(flip.delay + flip.dur)] : [0, 0];
      const shown = shown0 === shown1 ? shown0 : shown1 ? t > on : t < off;
      if (!shown) continue;
      showing.push(key);
      const seen = clipTo(outline, points(b.clip));
      if (area(seen) < 1) continue;
      // sunk into what it rides on, where that shows
      for (const { p, box, outline } of under)
        if (relate(crate, box) === null && at[2] < box.max[2] - 0.01 && area(clipTo(seen, outline)) >= 1)
          note(`${move}: in ${key}, cut by ${p.key}`, frame);
      // Overpaint: painted after a part it stands wholly behind (a machine's body, a scanner's arch or post, a gate's
      // boom, a belt), over that part. (A lane's window lets through what passes just behind its far faces too, as a
      // crate coming out of a machine shows a moment before it is through the machine's face: inside the part, where
      // the reader sees the crate come out of it, not over it.)
      for (const s of solids) {
        if (s.rank > order.get(key)! || /-arm-base$/.test(s.p.key!) || relate(crate, s.box) !== -1) continue;
        const over = area(clipTo(seen, s.poly));
        if (over >= OVERPAINT) note(`${move}: in ${key}, over ${s.p.key}`, `${frame} ${over.toFixed(0)}px²`);
      }
      // painted after a pedestal while behind it, or inside it
      for (const { p, box, outline } of beside) {
        const rel = relate(crate, box);
        if ((rel !== -1 && rel !== null) || order.get(key)! < order.get(p.key!)!) continue;
        const over = area(clipTo(seen, outline));
        if (over >= 1)
          note(
            `${move}: in ${key}, over ${p.key}${rel === null ? " (inside it)" : ""}`,
            `${frame} ${over.toFixed(0)}px²`,
          );
      }
    }
    // Missing: each pixel of the item that should show (no part it stands behind, or inside, covers it) is painted by
    // whatever is drawn last there, in the scene's order: one of the lanes that show it, or a part behind it that the
    // scene drew later. Lanes that show it all draw it in one place, so which of them wins does not matter; a part
    // behind it drawn after the last of them paints over it, and where no lane shows it, it is not there at all. Parts
    // count as their boxes (an item inside a machine's box is out of sight, though its cap is narrower than its base),
    // and each pixel by its centre, `EDGE` aside.
    const span = outline.reduce(
      (r, [x, y]) => [Math.min(r[0], x), Math.min(r[1], y), Math.max(r[2], x), Math.max(r[3], y)],
      [Infinity, Infinity, -Infinity, -Infinity],
    );
    const body = region(outline);
    const lit = showing.map((k) => windows.get(k)!).filter((w) => meets(w.at.box, span));
    const close = solids.filter((s) => meets(s.at.box, span));
    const front = close.filter((s) => {
      const rel = relate(crate, s.box);
      return rel === -1 || rel === null;
    });
    const back = close.filter((s) => relate(crate, s.box) === 1);
    let missing = 0;
    for (let py = Math.floor(span[1]); py < span[3]; py++)
      for (let px = Math.floor(span[0]); px < span[2]; px++) {
        const [x, y] = [px + 0.5, py + 0.5];
        if (!body.has(x, y, 0) || front.some((s) => s.at.has(x, y, EDGE))) continue;
        const lane = Math.max(-1, ...lit.filter((w) => w.at.has(x, y, EDGE)).map((w) => w.rank));
        if (lane < 0 || back.some((s) => s.rank > lane && s.at.has(x, y, -EDGE))) missing++;
      }
    if (missing > 0) note(`${move}: missing`, `${frame} ${missing}px`);
  }
  return [...out].map(([what, frames]) => `${what}, ${frames.length} frames from ${frames[0]}`);
}

describe("FactoryFloor's tracked items moving past an arm", () => {
  const configs: [string, "line" | "u", (Variant | undefined)[]][] = [
    ["every station an arm, in a line", "line", ["arm", "arm", "arm", "arm"]],
    ["arms between machines, in a line", "line", [undefined, "arm", undefined, "arm", undefined]],
    ["every station an arm, in a U", "u", ["arm", "arm", "arm", "arm", "arm", "arm"]],
    ["arms at the turn of a U", "u", [undefined, undefined, "arm", "arm", undefined, undefined]],
    ["arms at the turn of a short U", "u", ["arm", "arm"]],
    ["an arm between docks, in a U", "u", ["dock", "arm", "dock"]],
    ["the example app's line", "u", ["dock", undefined, "arm", "scanner", "gate", "dock"]],
    ["a scanner first, then an arm, in a line", "line", ["scanner", "arm", undefined, "gate"]],
    ["a gate first, then arms, in a U", "u", ["gate", "arm", "arm", "scanner", "arm"]],
    ["a dock after an arm at the turn of a U", "u", [undefined, "arm", "dock", undefined]],
    ["a dock between arms at the turn of a U", "u", ["arm", "arm", "dock", "arm"]],
    ["a gate after an arm at the turn of a U", "u", [undefined, "arm", "gate", "scanner"]],
    ["an arm at the turn of a long U", "u", ["press", undefined, "arm", "scanner", "dock", "gate"]],
    ["arms and docks in turn, in a line", "line", ["arm", "dock", "arm", "dock"]],
  ];

  it("is never drawn over an arm's pedestal it passes behind, nor sunk into what it rides, nor missing, forward or back", () => {
    const failures: string[] = [];
    let moves = 0;
    for (const [what, layout, kinds] of configs) {
      const stations: FloorStation[] = kinds.map((variant, i) => ({
        id: `s${i}`,
        label: `S${i}`,
        status: "running",
        variant,
      }));
      for (const a of stations)
        for (const b of stations)
          for (const ahead of [0, 1, 2])
            if (a !== b) {
              failures.push(...glide(stations, layout, a.id, b.id, ahead).map((f) => `${what}: ${f}`));
              moves++;
            }
    }
    expect(failures.slice(0, 20)).toEqual([]);
    expect(moves).toBe(720);
  }, 120_000);

  it("a lane that shows only some crates hides one that leaves at the end of the leg that takes it out", () => {
    // a belt across, along y: a crate that leaves along x after a first leg along y is out of it after that leg
    const lane = (crate: IsoLaneCrate) =>
      flat([isoLane({ at: [0, 1, 0.4], size: [0.7, 2], crates: [crate], only: [] })])[0].render({
        unit: 32,
        pid: "s",
        offset: [0, 0, 0],
      });
    const style = (crate: IsoLaneCrate) => {
      const node = lane(crate).children[1] as VNode;
      const g = node.children[0] as VNode;
      return [String(g.style!.transition), String(((g.children[0] as VNode).children[0] as VNode).style!.transition)];
    };
    // arriving along x, its first leg runs along y: to a rest beyond the belt's far end, it is out after that leg;
    // to one level with the belt, it leaves on the last
    expect(style({ id: "w", at: [-2, 0.4, 0.4] })[0]).toContain("visibility 1ms linear 230ms");
    expect(style({ id: "w", at: [-2, 1.5, 0.4] })[0]).toContain("visibility 1ms linear 690ms");
    // arriving along y, its first leg runs along x: off to the side of the belt, out after it; down the belt's line,
    // on the last
    expect(style({ id: "w", at: [-2, 4, 0.4], arrive: "y" })[0]).toContain("visibility 1ms linear 230ms");
    expect(style({ id: "w", at: [0.2, 4, 0.4], arrive: "y" })[0]).toContain("visibility 1ms linear 690ms");
    // and its height: rising over the first leg when that leg runs along y, at once when it runs along x, landing
    // on the floor at the very end
    expect(style({ id: "w", at: [-2, 0.4, 0.4] })[1]).toMatch(/^transform 230ms \S+ \S+ \S+ \S+ 0ms, opacity 1ms$/);
    expect(style({ id: "w", at: [-2, 0.4, 0.4], arrive: "y" })[1]).toMatch(/^transform 30ms .* 0ms, opacity 1ms$/);
    expect(style({ id: "w", at: [-2, 0.4, 0] })[1]).toMatch(/^transform 30ms .* 660ms, opacity 1ms$/);
  });

  it("changes rows only on the belt across: along its row to it, across, then along the other", () => {
    const groups = (crate: IsoLaneCrate, only?: string[]) => {
      const root = flat([isoLane({ at: [0, 0, 0.4], size: [9, 9], crates: [crate], only })])[0].render({
        unit: 32,
        pid: "s",
        offset: [0, 0, 0],
      });
      const outer = (root.children[1] as VNode).children[0] as VNode;
      const middle = outer.children[0] as VNode;
      return { outer: outer.style!, middle: middle.style!, inner: (middle.children[0] as VNode).style! };
    };
    const x = (s: string | number | undefined, k = 0) => Number(/-?[\d.]+/g.exec(String(s))?.[k]) / (ISO_COS * 32);
    // past the belt (x 4): the x up to it, and the rest of its x in the y move's `translate`
    const past = groups({ id: "w", at: [1, 6, 0.4], cross: { x: 4, past: true } }, ["w"]);
    expect(x(past.outer.transform)).toBeCloseTo(4, 1);
    expect(x(past.middle.translate)).toBeCloseTo(-3, 1);
    // arriving along x past it: up to the belt first (once off the floor), across, then on along its row; shown in a
    // lane that lists it as it sets off across
    expect(past.outer.transition).toMatch(/^transform 85ms \S+ \S+ \S+ \S+ 30ms, visibility 1ms linear 115ms$/);
    expect(past.middle.transition).toMatch(/^transform 115ms .* 115ms, translate 460ms .* 230ms$/);
    expect(past.inner.transition).toMatch(/^transform 30ms .* 0ms, opacity 1ms$/);
    // before it: the rest of its x is nothing, and the leg along the other row runs in the `translate`
    const before = groups({ id: "w", at: [1, 1, 0.4], cross: { x: 4, past: false } });
    expect(x(before.outer.transform)).toBeCloseTo(1, 1);
    expect(before.middle.translate).toBe("0.0px 0.0px");
    expect(before.outer.transition).toMatch(/^transform 460ms .* 230ms$/);
    expect(before.middle.transition).toMatch(/^transform 115ms .* 115ms, translate 85ms .* 30ms$/);
    // arriving along y (onto the belt across), along x first, both parts at once (only one of them changes)
    const onto = groups({ id: "w", at: [4, 3, 0.4], arrive: "y", cross: { x: 4, past: true } });
    expect(onto.outer.transition).toMatch(/^transform 230ms .* 0ms$/);
    expect(onto.middle.transition).toMatch(/^transform 460ms .* 230ms, translate 230ms .* 0ms$/);
    // with no crossing, no `translate`
    expect(groups({ id: "w", at: [1, 6, 0.4] }).middle.translate).toBeUndefined();
  });

  it("between rows, shares the move's time between its legs by how far each goes, as attachMotion plays it", () => {
    const stations: FloorStation[] = Array.from({ length: 6 }, (_, i) => ({
      id: `s${i}`,
      label: `S${i}`,
      status: "running",
    }));
    /** The item's moves along x up to the belt across, along y, and along x past it, in a lane, resting at `st`. */
    const moves = (st: string) => {
      const floor = factoryFloor({ stations, layout: "u", items: [{ id: "w", at: st }] });
      const lane = flat(floor.parts).find((p) => p.key === "s0-belt-lane")!;
      const root = lane.render({ unit: 32, pid: "s", offset: [0, 0, 0] });
      const outer = (root.children[1] as VNode).children.find((c) => (c as VNode).key === "w") as VNode;
      const middle = outer.children[0] as VNode;
      const px = (v: unknown) => (String(v).match(/-?[\d.]+/g) ?? []).map(Number);
      const legs = [
        [outer, "transform"],
        [middle, "transform"],
        [middle, "translate"],
      ] as const;
      return legs.map(([g, prop]) => {
        const t = String(g.style!.transition)
          .split(/,\s*(?=[a-z])/)
          .find((e) => e.startsWith(`${prop} `))!;
        const [dur, delay] = (t.match(/\d+ms/g) ?? []).map(parseFloat);
        return { at: px(g.style![prop]), delay, duration: dur, leg: g.attrs["data-leg"] !== undefined };
      });
    };
    // the first station's queue (x 2, on the floor) to the second of the front row (x 7.5): along the back row to the
    // belt across (x 12.9), across, then back along the front row
    const [from, to] = [moves("s0"), moves("s4")];
    expect(to.every((m) => m.leg)).toBe(true);
    const share = shareLegs(
      to.map((m, k) => ({ ...m, length: Math.hypot(m.at[0] - from[k].at[0], (m.at[1] ?? 0) - (from[k].at[1] ?? 0)) })),
    );
    const lengths = to.map((m, k) => Math.hypot(m.at[0] - from[k].at[0], (m.at[1] ?? 0) - (from[k].at[1] ?? 0)));
    // as written, the leg along the back row takes 85 ms however long it is; shared, it takes its part of the move
    expect(to[0].duration).toBe(85);
    expect(share.legs[0].duration).toBeGreaterThan(250);
    // one after another from 30 ms (once it is off the floor) to 690 ms, at one pace
    expect(share.legs[0].delay).toBe(30);
    for (let k = 1; k < 3; k++)
      expect(share.legs[k].delay).toBeCloseTo(share.legs[k - 1].delay + share.legs[k - 1].duration);
    expect(share.legs[2].delay + share.legs[2].duration).toBeCloseTo(690);
    const pace = lengths.map((l, k) => l / share.legs[k].duration);
    for (const p of pace) expect(p).toBeCloseTo(pace[0], 6);
    // a move along one row (only the x before the belt changes) is kept as written: it sets off after 230 ms
    const along = moves("s1");
    const changed = along.filter((m, k) => m.at.join() !== from[k].at.join());
    expect(changed).toHaveLength(1);
    expect(shareLegs(changed.map((m) => ({ ...m, length: 1 }))).legs).toEqual([{ delay: 230, duration: 460 }]);
  });

  it("rises off the floor before the first station clear of what it rides on, and comes down onto it so, however far", () => {
    const failures: string[] = [];
    for (const [layout, n] of [
      ["line", 8],
      ["u", 12],
    ] as const)
      for (const first of ["scanner", "gate", "arm", undefined] as const) {
        const stations: FloorStation[] = Array.from({ length: n }, (_, i) => ({
          id: `s${i}`,
          label: `S${i}`,
          status: "running",
          variant: i === 0 ? first : i % 3 === 1 ? "arm" : i % 3 === 2 ? "scanner" : undefined,
        }));
        for (const s of stations.slice(1))
          for (const [a, b] of [
            ["s0", s.id],
            [s.id, "s0"],
          ])
            failures.push(...glide(stations, layout, a, b).map((f) => `${layout} of ${n}, ${first} first: ${f}`));
      }
    expect(failures.slice(0, 20)).toEqual([]);
  }, 60_000);
});

describe("FactoryFloor's tracked items changing rows where a U turns out of a station", () => {
  const configs: (Variant | undefined)[][] = [
    ["machine", "machine", "machine", "machine", "machine", "machine"],
    ["arm", "arm", "press", "machine", "arm", "scanner", "arm"],
    ["arm", "dock", "scanner", "dock", "scanner"],
    ["machine", "gate", "press"],
    ["press", "scanner", "gate", "machine", "dock", "arm"],
    ["dock", "press", "press", "dock"],
    [undefined, "scanner", "scanner", "gate"],
    ["gate", "gate", "gate", "gate"],
    ["arm", "machine", "dock", "scanner"],
    ["scanner", "dock", "dock", "press", "gate"],
  ];

  it("is never drawn over the station it passes behind or through, nor missing, forward or back", () => {
    const failures: string[] = [];
    for (const kinds of configs) {
      const stations: FloorStation[] = kinds.map((variant, i) => ({
        id: `s${i}`,
        label: `S${i}`,
        status: "running",
        variant,
      }));
      for (const a of stations)
        for (const b of stations)
          for (const [ahead, unit] of [
            [0, 32],
            [2, 32],
            [1, 16],
          ])
            if (a !== b)
              failures.push(
                ...glide(stations, "u", a.id, b.id, ahead, unit).map(
                  (f) => `${kinds.map((k) => k ?? "machine")} at ${unit}: ${f}`,
                ),
              );
    }
    expect(failures.slice(0, 30)).toEqual([]);
  }, 120_000);
});
