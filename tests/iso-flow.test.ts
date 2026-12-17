// FactoryFloor's anonymous work, followed in time at every kind of station: a crate never comes from nowhere and never
// vanishes in plain sight. Each end of a run of crates is a machine's face (it goes in or comes out of sight), an arm's
// gripper (it lifts the crate or has just put it down), the next run (it rides straight on), or a crate standing still
// there (it splits off it, or lands on it and stays).
import { describe, expect, it } from "vitest";
import { STATUS_META, STATUSES, type Status } from "../src/core/status";
import { factoryFloor, type FloorStation } from "../src/core/iso/factory-floor";
import { toHtml } from "../src/core/vnode";
import type { IsoPart } from "../src/core/iso/scene";
import type { Vec3 } from "../src/core/iso/projection";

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
