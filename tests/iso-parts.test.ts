import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { toHtml, type VNode } from "../src/core/vnode";
import { STATUS_META, STATUSES, type Status } from "../src/core/status";
import { isoArm } from "../src/core/iso/arm";
import { isoShed, isoTank, isoTower } from "../src/core/iso/buildings";
import { mastRings } from "../src/core/iso/iso-internal";
import { isoMast } from "../src/core/iso/mast";
import { factoryFloor } from "../src/core/iso/factory-floor";
import {
  drawBeacon,
  isoConveyor,
  isoAgent,
  isoBox,
  isoCrate,
  isoFloor,
  isoLabel,
  isoPipe,
  isoZone,
  labelWidth,
} from "../src/core/iso/parts";
import { isoRack } from "../src/core/iso/rack";
import { routeMotion } from "../src/core/iso/route";
import { isoRover } from "../src/core/iso/rover";
import { drawOrder, isoGroup, isoScene, type IsoChild, type IsoPart } from "../src/core/iso/scene";
import { isoStation } from "../src/core/iso/station";
import { silhouette, type Vec3 } from "../src/core/iso/projection";

const html = (parts: IsoChild[]) => toHtml(isoScene({ extent: [8, 8, 3], label: "x", parts }, "s"));
const walk = (node: VNode, visit: (n: VNode) => void) => {
  visit(node);
  for (const c of node.children) if (typeof c !== "string") walk(c, visit);
};
const ctx = { unit: 40, pid: "s", offset: [0, 0, 0] as Vec3 };

describe("isoArm", () => {
  /** The two angles a turning group is drawn at, in order: link 1, link 2. */
  const angles = (part: IsoPart, which: "--iso-a" | "--iso-b") => {
    const out: number[] = [];
    walk(part.render(ctx), (n) => {
      const v = n.style?.[which];
      if (typeof v === "string") out.push(parseFloat(v));
    });
    // every copy of link 2 also carries link 1's turn: the distinct angles, in order, are link 1's then link 2's
    return [...new Set(out)];
  };

  it("reaches over the pick and the place: the joint angles put its tip there", () => {
    const at: Vec3 = [2, 2, 0];
    const pick: Vec3 = [1.4, 2.9, 0.4],
      place: Vec3 = [3.3, 2.7, 0.4];
    const [, swing] = isoArm({ at, pick, place, status: "running" });
    const centre = [at[0] + 0.35, at[1] + 0.35];
    const tip = (a1: number, a2: number) => {
      const r = Math.PI / 180;
      return [
        centre[0] + 0.62 * Math.cos(a1 * r) + 0.55 * Math.cos((a1 + a2) * r),
        centre[1] + 0.62 * Math.sin(a1 * r) + 0.55 * Math.sin((a1 + a2) * r),
      ];
    };
    const [a1, a2] = angles(swing, "--iso-a");
    const [b1, b2] = angles(swing, "--iso-b");
    expect(tip(a1, a2)[0]).toBeCloseTo(pick[0], 3);
    expect(tip(a1, a2)[1]).toBeCloseTo(pick[1], 3);
    expect(tip(b1, b2)[0]).toBeCloseTo(place[0], 3);
    expect(tip(b1, b2)[1]).toBeCloseTo(place[1], 3);
    // it swings less than a full turn, and its elbow keeps one side
    expect(Math.abs(b1 - a1)).toBeLessThan(360);
    expect(Math.sign(a2)).toBe(Math.sign(b2));
  });

  it("on its belts' beat, takes the crate that reaches the end of one and puts it down as the next starts on the other", () => {
    const beat = 3.6;
    for (const items of [1, 2, 3]) {
      // a straight belt in, a belt given by its points out: both carry a crate every 3.6 s, the arm's period, at least
      // 1 apart (a belt `items` + 0.5 long)
      const length = items + 0.6;
      const end = 0.5 + length - 0.2;
      const pick: Vec3 = [end, 2.35, 0.4],
        place: Vec3 = [end + 1.63, 2.35, 0.4];
      const into = isoConveyor({ at: [0.5, 2, 0], axis: "x", length, items, period: beat * items });
      const out = isoConveyor({
        points: [
          [place[0] - 0.2, 2.35, 0],
          [place[0] - 0.2 + length, 2.35, 0],
        ],
        items,
        period: beat * items,
      });
      const load = isoArm({ key: "a", at: [end + 0.48, 1.55, 0], pick, place, carrying: "info", period: beat }).find(
        (p) => p.key === "a-load",
      )!;
      const crates = [...(into.apart ?? []), ...out.filter((p) => p.travel)];
      expect(crates.length).toBe(2 * items);
      /** The middle of a mover's crate at time t, on the page's clock. */
      const at = (p: IsoPart, t: number): Vec3 => {
        const c = p.travel!.clock!;
        const f = (t + c.delay) / c.seconds;
        const a = p.travel!.pose(f - Math.floor(f)).at;
        return [a[0] + 0.18, a[1] + 0.18, a[2]];
      };
      const near = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.05;
      for (let t = 0; t < beat * items; t += 0.004) {
        const l = at(load, t);
        // never two crates in one place: the one it carries or waits for stands clear of every crate on the belts
        for (const c of crates) {
          const m = at(c, t);
          expect(Math.max(...[0, 1, 2].map((k) => Math.abs(m[k] - l[k])))).toBeGreaterThan(0.36);
        }
      }
      // half a beat after the page's time 0 and every beat on, a crate reaches the end of the belt in and one starts
      // on the belt out: just before, the arm holds one over the place, and just after, one waits on the pick
      for (let k = 0; k < items; k++) {
        const t = (k + 0.5) * beat;
        expect(crates.some((c) => near(at(c, t - 0.002), pick))).toBe(true);
        expect(near(at(load, t - 0.002), place)).toBe(true);
        expect(near(at(load, t + 0.002), pick)).toBe(true);
        expect(crates.some((c) => near(at(c, t + 0.002), place))).toBe(true);
      }
    }
  });

  it("FactoryFloor's belts into and out of an arm station carry one crate a beat of its arm", () => {
    const { parts } = factoryFloor({
      stations: ["a", "b", "c", "d"].map((id) => ({
        id,
        label: id,
        status: "running" as const,
        variant: id === "b" ? ("arm" as const) : undefined,
      })),
    });
    const belt = (key: string) => (parts.flat(4) as IsoPart[]).find((p) => p && p.key === key)!;
    for (const key of ["a-belt", "b-belt"]) {
      expect(belt(key).apart!.length).toBe(1);
      expect(belt(key).apart![0].travel!.clock!.seconds).toBe(3.2);
    }
    expect(belt("c-belt").apart!.length).toBe(2);
  });

  it("FactoryFloor's arm stations take the crate where the belt in leaves it and put it down where the belt out starts", () => {
    /** The box a mover fills at time t, on the page's clock. */
    const at = (p: IsoPart, t: number): Vec3 => {
      const c = p.travel!.clock!;
      const f = (t + c.delay) / c.seconds;
      return p.travel!.pose(f - Math.floor(f)).at;
    };
    const near = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.02;
    // every place an arm can stand: in a line, and in a U where the line turns (along y) and comes home reversed;
    // one arm at a time, and every station an arm (a belt between two arms)
    for (const n of [3, 6])
      for (const only of [...Array.from({ length: n }, (_, i) => i), -1]) {
        const ids = Array.from({ length: n }, (_, i) => `s${i}`);
        const { parts } = factoryFloor({
          layout: n > 4 ? "u" : "line",
          stations: ids.map((id, i) => ({
            id,
            label: id,
            status: "running" as const,
            variant: only < 0 || i === only ? ("arm" as const) : undefined,
          })),
        });
        const all = (parts.flat(4) as (IsoPart | false)[]).flatMap((p) => (p ? [p, ...(p.apart ?? [])] : []));
        const crates = (belt: string) => all.filter((p) => p.key?.startsWith(`${belt}-belt-crate`));
        for (const arm of only < 0 ? ids.keys() : [only]) {
          const what = `arm at ${arm} of ${n}${only < 0 ? ", all arms" : ""}`;
          const load = all.find((p) => p.key === `s${arm}-arm-load`)!;
          const into = arm > 0 ? crates(ids[arm - 1]) : [];
          const out = arm < n - 1 ? crates(ids[arm]) : [];
          expect(into.length + out.length, what).toBe((arm > 0 ? 1 : 0) + (arm < n - 1 ? 1 : 0));
          // on every beat the crate that reached the end of the belt in waits for it just there, and the one it held
          // over the start of the belt out rides away from just there: nothing jumps
          for (const t of [1.6, 4.8]) {
            const [before, after] = [at(load, t - 0.001), at(load, t + 0.001)];
            if (into.length) expect(near(at(into[0], t - 0.001), after), `pick, ${what}`).toBe(true);
            if (out.length) expect(near(before, at(out[0], t + 0.001)), `place, ${what}`).toBe(true);
            // and it reaches both: the crate waiting on the pick is the one it grips (0.58 of a beat on)
            const grip = t + 0.58 * 3.2;
            expect(near(at(load, grip - 0.001), at(load, grip + 0.001)), `grip, ${what}`).toBe(true);
          }
        }
      }
  });

  it("FactoryFloor hands work on in every combination of statuses: no crate comes from nowhere or vanishes", () => {
    const at = (p: IsoPart, t: number): Vec3 => {
      const c = p.travel!.clock!;
      const f = (t + c.delay) / c.seconds;
      return p.travel!.pose(f - Math.floor(f)).at;
    };
    const near = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.02;
    /** A crate that rides: one on a running belt (a stopped belt's are still, or held where they stand). */
    const rides = (p: IsoPart) => !!p.travel?.clock && p.travel.clock.held === undefined;
    const kinds = [undefined, "arm"] as const;
    // an arm in the middle of a line, at either end of one, and on either side of the turn of a U
    const places = [
      { n: 3, arm: 1, layout: "line" as const },
      { n: 3, arm: 0, layout: "line" as const },
      { n: 3, arm: 2, layout: "line" as const },
      { n: 4, arm: 1, layout: "u" as const },
      { n: 4, arm: 2, layout: "u" as const },
    ];
    let checked = 0;
    for (const { n, arm, layout } of places)
      for (const before of STATUSES)
        for (const self of STATUSES)
          for (const after of STATUSES)
            for (const pv of kinds)
              for (const nv of kinds)
                for (const tracked of [false, true]) {
                  // the neighbours of the arm take `before` and `after` (and their variants), the rest run
                  const stations = Array.from({ length: n }, (_, i) => ({
                    id: `s${i}`,
                    label: `s${i}`,
                    status: (i === arm ? self : i === arm - 1 ? before : i === arm + 1 ? after : "running") as Status,
                    variant: i === arm ? ("arm" as const) : i === arm - 1 ? pv : i === arm + 1 ? nv : undefined,
                  }));
                  if (tracked && (pv || nv || before !== after)) continue; // with items, a lighter sweep
                  const { parts } = factoryFloor({
                    layout,
                    stations,
                    items: tracked ? [{ id: "w", at: `s${arm}` }] : undefined,
                  });
                  const all = (parts.flat(4) as (IsoPart | false)[]).flatMap((p) => (p ? [p, ...(p.apart ?? [])] : []));
                  const crates = (i: number) => all.filter((p) => p.key?.startsWith(`s${i}-belt-crate`));
                  const what = `${layout} of ${n}, arm at ${arm}: ${pv ?? "machine"} ${before} → arm ${self} → ${nv ?? "machine"} ${after}${tracked ? ", tracked" : ""}`;
                  // every stopped belt stands still, crates and all
                  for (let i = 0; i < n - 1; i++)
                    if (!STATUS_META[stations[i + 1].status].active)
                      expect(crates(i).filter(rides).length, `belt ${i} stopped, ${what}`).toBe(0);
                  for (const [a, s] of stations.entries()) {
                    if (s.variant !== "arm") continue;
                    const load = all.find((p) => p.key === `s${a}-arm-load`);
                    const stock = (end: string) => all.find((p) => p.key === `s${a}-${end}-stock`);
                    const into = a > 0 ? crates(a - 1).filter(rides) : [];
                    const out = a < n - 1 ? crates(a).filter(rides) : [];
                    // with tracked items, the arm and the belts carry nothing: the items are the work
                    if (tracked)
                      expect([load, ...into, ...out, stock("pick"), stock("place")].filter(Boolean)).toEqual([]);
                    // what rides into the arm, it takes; what rides out of it, it put down
                    if (into.length || out.length) expect(load, `arm carries, ${what}`).toBeDefined();
                    if (!load) {
                      expect(stock("pick") ?? stock("place"), `no stock without a crate, ${what}`).toBeUndefined();
                      continue;
                    }
                    expect(STATUS_META[s.status].active, what).toBe(true);
                    for (const t of [1.6, 4.8]) {
                      const [held, waits] = [at(load, t - 0.001), at(load, t + 0.001)];
                      // the next it takes: the one the belt in brings to its end, or one standing on the pick
                      const next =
                        into.some((c) => near(at(c, t - 0.001), waits)) || near(stock("pick")?.at ?? [9, 9, 9], waits);
                      expect(next, `pick, ${what}`).toBe(true);
                      // the one it lets go of: it rides away on the belt out, or lands on the one standing there
                      const gone =
                        out.some((c) => near(held, at(c, t + 0.001))) || near(held, stock("place")?.at ?? [9, 9, 9]);
                      expect(gone, `place, ${what}`).toBe(true);
                    }
                    checked++;
                  }
                }
    expect(checked).toBeGreaterThan(500);
  });

  it("between a running belt and a stopped one, sets its crate down on the crate standing at the stopped one's start", () => {
    const pick: Vec3 = [1.9, 1.35, 0.4],
      place: Vec3 = [3.53, 1.35, 0.4];
    const into = isoConveyor({ at: [0.5, 1, 0], length: 1.6, items: 1, period: 3.2 });
    const stopped = isoConveyor({ at: [3.33, 1, 0], length: 1.6, items: 0, period: 3.2, status: "idle" });
    const still = isoCrate({ at: [place[0] - 0.18, place[1] - 0.18, place[2]], tone: "neutral" });
    const load = isoArm({ key: "a", at: [2.38, 0.55, 0], pick, place, carrying: "info", period: 3.2 }).find(
      (p) => p.key === "a-load",
    )!;
    const at = (p: IsoPart, t: number): Vec3 => {
      const c = p.travel!.clock!;
      const f = (t + c.delay) / c.seconds;
      return p.travel!.pose(f - Math.floor(f)).at;
    };
    const near = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.02;
    expect(stopped.apart ?? []).toEqual([]);
    for (const t of [1.6, 4.8]) {
      // it takes the one the running belt brings, and lets go of its own just where the still crate stands
      expect(near(at(into.apart![0], t - 0.001), at(load, t + 0.001))).toBe(true);
      expect(near(at(load, t - 0.001), still.at)).toBe(true);
    }
  });

  it("swings round the back, never across the reader", () => {
    const [, swing] = isoArm({ at: [2, 2, 0], pick: [1.4, 2.35, 0.4], place: [3.3, 2.35, 0.4] });
    const [a1] = angles(swing, "--iso-a");
    const [b1] = angles(swing, "--iso-b");
    const mid = ((((a1 + b1) / 2) % 360) + 360) % 360;
    // the middle of the swing points away from the reader: toward −x or −y
    const r = (mid * Math.PI) / 180;
    expect(Math.cos(r) + Math.sin(r)).toBeLessThan(0);
  });

  it("is two parts: the pedestal on the floor, the swing above whatever it reaches over", () => {
    const [base, swing] = isoArm({ key: "a", at: [2, 2, 0] });
    expect(base.key).toBe("a-base");
    expect(swing.at[2]).toBeGreaterThanOrEqual(base.at[2] + base.height!);
    // a belt (0.4 high) carrying crates in a lane (0.36) stays below the swing
    expect(swing.at[2]).toBeGreaterThan(0.76);
    const belt = isoConveyor({ key: "belt", at: [0.5, 2.1, 0], length: 1.6 });
    const order = drawOrder([swing, base, belt]).map((p) => p.key);
    expect(order.indexOf("belt")).toBeLessThan(order.indexOf("a"));
  });

  it("draws its lamp over its links, in every pose, as part of the swing", () => {
    for (const arm of [
      isoArm({
        at: [1.6, 0.4, 0],
        status: "running",
        carrying: "signal",
        pick: [1.2, 0.75, 0.4],
        place: [1.75, 1.8, 0.4],
      }),
      isoArm({ at: [2, 2, 0], status: "running" }),
      isoStation({ at: [1, 1, 0], variant: "arm", status: "running" }),
    ]) {
      const parts = ([arm] as IsoChild[]).flat(4) as IsoPart[];
      const out = toHtml(isoScene({ extent: [8, 8, 3], label: "x", parts }, "s"));
      // the lamp's ring and ball come after the last link's lit top (its tint, at 0.18)
      expect(out.lastIndexOf("iso-ring")).toBeGreaterThan(out.lastIndexOf('opacity="0.18"'));
      // and not from the pedestal, which the swing is always drawn over
      const base = parts.find((p) => p.key?.endsWith("-base") || (p.at[2] === 0 && !p.loose && !p.travel));
      if (base) expect(toHtml(base.render(ctx))).not.toMatch(/iso-ring/);
    }
  });

  // The dashed ring round its base is a marking on the floor (or the pad) it stands on: it was drawn with the pedestal,
  // over a worker and a cart standing on it beside the pedestal, which the pedestal itself never touches.
  it("draws the ring round its base under what stands on it beside the pedestal", () => {
    const ring = (p: IsoPart) => /<ellipse[^>]*stroke-dasharray="3 3"/.test(toHtml(p.render(ctx)));
    const cases: [string, IsoChild, string, number][] = [
      // on the floor, with the floor's markings; standing on something, a flat part on its top; an arm station's, on
      // its pad
      ["on the floor", isoArm({ key: "a", at: [2, 2, 0], status: "idle" }), "a-floor", 0],
      ["on a platform", [isoBox({ key: "p", at: [0.5, 0.5, 0], size: [3.5, 3.5, 0.3] }), isoArm({ key: "a", at: [2, 2, 0.3], status: "idle" })], "a-floor", 0.3], // prettier-ignore
      ["arm station", isoStation({ key: "st", at: [1.4, 1.4, 0], size: [1.9, 1.9, 0.4], variant: "arm", status: "idle" }), "st", 0.22], // prettier-ignore
      // in a group: on the floor, as on its own; in one that stands on a platform, on the platform's top, not under it,
      // with the group's other markings
      ["in a group on the floor", isoGroup({ key: "g", at: [1, 1, 0] }, [isoArm({ key: "a", at: [1, 1, 0], status: "idle" })]), "g/a-floor", 0], // prettier-ignore
      ["in a group on a platform", [isoBox({ key: "p", at: [0.5, 0.5, 0], size: [3.5, 3.5, 0.3] }), isoGroup({ key: "g", at: [0, 0, 0.3] }, [isoArm({ key: "a", at: [2, 2, 0], status: "idle" })])], "g-ground", 0.3], // prettier-ignore
      ["in a group in one on a platform", [isoBox({ key: "p", at: [0.5, 0.5, 0], size: [3.5, 3.5, 0.3] }), isoGroup({ key: "o", at: [0, 0, 0.3] }, [isoGroup({ key: "g" }, [isoArm({ key: "a", at: [2, 2, 0], status: "idle" })])])], "o-ground", 0.3], // prettier-ignore
    ];
    for (const [name, arm, drawer, lift] of cases) {
      const order = drawOrder([
        arm,
        isoAgent({ key: "w", at: [1.55, 2.45, lift] }),
        isoRover({ key: "c", route: [[2.3, 1.78, lift]], status: "idle" }),
      ]);
      const at = order.findIndex(ring);
      // drawn once, not with the pedestal
      expect(order.filter(ring), name).toHaveLength(1);
      expect(order[at].key, name).toBe(drawer);
      for (const k of ["w", "c", "a-base", "st-arm-base", "g", "o"]) {
        const other = order.findIndex((p) => p.key === k);
        if (other >= 0) expect(at, `${name}: ${k}`).toBeLessThan(other);
      }
      // over what it stands on
      if (name.endsWith("on a platform")) expect(at, name).toBeGreaterThan(order.findIndex((p) => p.key === "p"));
    }
  });

  // An explicit depth places the arm by number. Its ring, a marking on what it stands on, is still drawn under its
  // pedestal, and where its own box already puts it there, it is sorted by that box: under a worker standing on it,
  // whatever number the arm was given, as on the floor (where it is a ground marking, and the depth does not move it).
  // Only a depth below the ring's middle fixes it by number, just under the pedestal.
  it("with a depth, draws its ring under its pedestal, and under a worker on it where the number allows", () => {
    const ring = (p: IsoPart) => /<ellipse[^>]*stroke-dasharray="3 3"/.test(toHtml(p.render(ctx)));
    // (the platform's middle is at 4.65, the ring's at 5, the worker's at 5.12)
    const platform = isoBox({ key: "p", at: [0.5, 0.5, 0], size: [3.5, 3.5, 0.3] });
    for (const depth of [4.9, 30])
      for (const z of [0, 0.3]) {
        const order = drawOrder([
          z ? platform : null,
          isoArm({ key: "a", at: [2, 2, z], status: "idle", depth }),
          isoAgent({ key: "w", at: [1.55, 2.45, z] }),
        ]);
        const [at, base, w] = [
          order.findIndex(ring),
          ...["a-base", "w"].map((k) => order.findIndex((p) => p.key === k)),
        ];
        const name = `depth ${depth}, z ${z}`;
        if (z) {
          expect(at, name).toBeLessThan(base);
          expect(at, name).toBeGreaterThan(order.findIndex((p) => p.key === "p"));
          // on e17188f, depth 30 drew the ring over the worker standing on it
          expect(at, name).toBeLessThan(w);
          // sorted by its box, unless the depth is below its middle
          expect(order[at].depth, name).toBe(depth < 5 ? depth - 1e-3 : undefined);
        } else expect(order[at].layer, name).toBe(-1);
      }
    // an arm at the far corner of a wide platform (its middle at 6.15, the ring's at 11), given a depth between the two:
    // the ring's own box would put it after the pedestal, so it is fixed just under it
    const order = drawOrder([
      isoBox({ key: "p", at: [0, 0, 0], size: [6, 6, 0.3] }),
      isoArm({ key: "a", at: [5, 5, 0.3], status: "idle", depth: 8 }),
    ]);
    const at = order.findIndex(ring);
    expect(order[at].depth).toBeCloseTo(8 - 1e-3, 9);
    expect(at).toBe(order.findIndex((p) => p.key === "a-base") - 1);
    expect(at).toBeGreaterThan(order.findIndex((p) => p.key === "p"));
  });

  it("moves only while running; a target out of reach or on its axis draws without NaN", () => {
    for (const status of STATUSES) {
      const out = html(isoArm({ at: [2, 2, 0], status, carrying: "info" }));
      expect(out).not.toMatch(/NaN/);
      expect(out.includes("iso-arm")).toBe(status === "running");
    }
    expect(html(isoArm({ at: [2, 2, 0], pick: [2.35, 2.35, 0], place: [9, 9, 0] }))).not.toMatch(/NaN|Infinity/);
    expect(() => isoArm({ period: 0 })).toThrow(/isoArm.*period/);
    expect(() => isoArm({ period: Infinity })).toThrow(/isoArm.*period/);
  });
});

describe("isoRack", () => {
  const crates = (part: IsoPart) => {
    let n = 0;
    walk(part.render(ctx), (node) => {
      // a crate is a box whose lit faces carry the crate tone's wash
      if (node.tag === "rect" && node.attrs.fill === "var(--color-info)" && node.attrs.opacity === 0.18) n++;
    });
    return n / 2; // two lit faces each
  };
  it("draws one crate per filled slot, and never more than it holds", () => {
    expect(crates(isoRack({ count: 0 }))).toBe(0);
    expect(crates(isoRack({ count: 4 }))).toBe(4);
    expect(crates(isoRack({ count: 9 }))).toBe(9);
    // over capacity: full, the top row dense ("and more")
    expect(crates(isoRack({ count: 40 }))).toBe(6);
    expect(html([isoRack({ count: 40 })])).toMatch(/dense-info/);
  });
  it("takes odd input without NaN", () => {
    for (const props of [
      { count: Number.NaN },
      { count: -3 },
      { count: 2, bays: Number.NaN, levels: 2.4 },
      { count: 2.6, axis: "y" as const },
    ])
      expect(html([isoRack(props)])).not.toMatch(/NaN/);
    // no bays or no shelves is no rack: it names the prop rather than drawing one of each
    expect(() => isoRack({ count: 2, bays: 0, levels: 0 })).toThrow("isoRack: `bays` must be at least 1");
  });
});

describe("isoRack with a stacker", () => {
  /** The inline style values the stacker carries, and the keys drawn, of a rack and its aisle. */
  const look = (props: Parameters<typeof isoRack>[0], unit = ctx.unit) => {
    const rack = isoRack(props);
    const styles: Record<string, string>[] = [];
    const keys = new Set<string>();
    for (const p of [rack, ...(rack.apart ?? [])])
      walk(p.render({ ...ctx, unit }), (n) => {
        if (n.style) styles.push(n.style as Record<string, string>);
        if (n.key) keys.add(String(n.key));
      });
    const find = (name: string) => styles.find((st) => st[name] !== undefined)?.[name];
    const animations = styles.map((st) => st.animation).filter(Boolean);
    return { rack, keys, find, animations };
  };
  const C = Math.cos(Math.PI / 6);

  it("stores into the next free slot: out to its bay and up to its shelf, one cycle per period", () => {
    // 4 stored in 3 bays: the next slot is bay 1 on shelf 1, 1.0 back from the in-feed and one shelf (0.5) up, in units
    // of the scene's unit
    const { find, animations, keys } = look({ count: 4, status: "running", stacker: true, period: 5 });
    expect(find("--iso-stack-dx")).toBe((-1 * C).toFixed(3));
    expect(find("--iso-stack-dy")).toBe("-0.500");
    expect(find("--iso-stack-lift")).toBe("-0.500");
    expect(find("--iso-stack-u")).toBe("40px");
    expect(animations).toEqual(["iso-stack 5s infinite", "iso-stack 5s infinite", "iso-grip 5s step-end infinite"]);
    expect(keys.has("storing")).toBe(true);
    expect(keys.has("load")).toBe(true);
  });

  it("glides to a new slot as the count changes: its loop moves how far out it is, never where the slot is", () => {
    // its loop rescaled at once under a crane out at the rack (inline lengths read by the keyframes) made it jump a slot
    const styles: Record<string, string>[] = [];
    const [aisle] = isoRack({ count: 4, status: "running", stacker: true }).apart!;
    walk(aisle.render(ctx), (n) => {
      if (n.style && String((n.style as Record<string, string>).animation).startsWith("iso-stack"))
        styles.push(n.style as Record<string, string>);
    });
    const [crane, carriage] = styles;
    expect(crane.transform).toMatch(/var\(--iso-stack-at\) \* var\(--iso-stack-dx\) \* var\(--iso-stack-u\)/);
    expect(crane.transition).toMatch(/^--iso-stack-dx \d+ms .+, --iso-stack-dy \d+ms /);
    expect(carriage.transform).toMatch(/var\(--iso-stack-at\) \* var\(--iso-stack-lift\) \* var\(--iso-stack-u\)/);
    expect(carriage.transition).toMatch(/^--iso-stack-lift \d+ms /);
    const css = readFileSync(new URL("../src/styles/kitbash.css", import.meta.url), "utf8");
    const loop = /@keyframes iso-stack \{([\s\S]*?)\n\}/.exec(css)![1];
    expect(loop).not.toMatch(/var\(/);
    // registered, so that they animate, and glide
    for (const name of ["at", "dx", "dy", "lift"]) expect(css).toMatch(new RegExp(`@property --iso-stack-${name} \\{`));
  });

  it("runs and lifts in units, the same at any unit: only --iso-stack-u, which is not glided, changes with it", () => {
    // in px at the scene's unit, a count and a unit changed in one update glided from the old slot at the old unit, past
    // the rack's end
    const at = (unit: number) => look({ count: 4, status: "running", stacker: true }, unit);
    for (const name of ["--iso-stack-dx", "--iso-stack-dy", "--iso-stack-lift"]) {
      expect(at(40).find(name), name).toMatch(/^-?\d+\.\d+$/);
      expect(at(28).find(name), name).toBe(at(40).find(name));
    }
    expect(at(28).find("--iso-stack-u")).toBe("28px");
    // the scene's unit is no glide, and the run and the lift are registered as numbers, so that they glide
    const glides: string[] = [];
    const [aisle] = isoRack({ count: 4, status: "running", stacker: true }).apart!;
    walk(aisle.render(ctx), (n) => {
      const st = n.style as Record<string, string> | undefined;
      if (st?.transition) glides.push(st.transition);
    });
    expect(glides).toHaveLength(2);
    for (const g of glides) expect(g).not.toMatch(/--iso-stack-u/);
    const css = readFileSync(new URL("../src/styles/kitbash.css", import.meta.url), "utf8");
    for (const name of ["dx", "dy", "lift"])
      expect(css).toMatch(new RegExp(`@property --iso-stack-${name} \\{\\s*syntax: "<number>";`));
  });

  it("treats a count that is not a number as empty: the first slot", () => {
    const { find } = look({ count: Number.NaN, status: "running", stacker: true });
    expect(find("--iso-stack-dx")).toBe((-1.5 * C).toFixed(3));
    expect(find("--iso-stack-lift")).toBe("0.000");
    expect(html([isoRack({ count: Number.NaN, stacker: true, status: "running" })])).not.toMatch(/NaN/);
  });

  it("parks with its crate when the rack is full or past full, and hatches no slot", () => {
    for (const count of [9, 40]) {
      const { animations, keys } = look({ count, status: "running", stacker: true });
      expect(animations).toEqual([]);
      expect(keys.has("storing")).toBe(false);
      expect(keys.has("load")).toBe(true);
    }
  });

  it("hatches the slot it stores into only while running", () => {
    for (const status of ["idle", "queued", "blocked", "failed", "done"] as const) {
      const { animations, keys } = look({ count: 2, status, stacker: true });
      expect(animations, status).toEqual([]);
      expect(keys.has("storing"), status).toBe(false);
      // a crate on the carriage: blocked, or stopped at the slot (failed); work waiting on the pad: queued
      expect(keys.has("load"), status).toBe(status === "blocked" || status === "failed");
      expect(keys.has("waiting"), status).toBe(status === "queued");
    }
    // no status is idle: parked, empty
    expect(look({ count: 2, stacker: true }).keys.has("load")).toBe(false);
  });

  it("sorts its aisle apart, a box exactly in front of the near face and past the near end", () => {
    const [aisle] = isoRack({ at: [1, 2, 0], count: 0, stacker: true, key: "r" }).apart!;
    expect(aisle.key).toBe("r-aisle");
    expect(aisle.at[0]).toBeCloseTo(1);
    expect(aisle.at[1]).toBeCloseTo(2.62);
    expect(aisle.footprint[0]).toBeCloseTo(1.58 + 0.5);
    expect(aisle.footprint[1]).toBeCloseTo(0.45);
    expect(aisle.height).toBeCloseTo(1.55 + 0.15);
    const [side] = isoRack({ at: [1, 2, 0], axis: "y", bays: 2, count: 0, stacker: true }).apart!;
    expect(side.at[0]).toBeCloseTo(1.62);
    expect(side.at[1]).toBeCloseTo(2);
    expect(side.footprint[0]).toBeCloseTo(0.45);
    expect(side.footprint[1]).toBeCloseTo(1.08 + 0.5);
    // without one, a rack is what it was
    expect(isoRack({ count: 3 }).apart).toBeUndefined();
  });

  it("names the slot it stores into (`data-place`), so a new unit moves it at once and only a new slot glides", () => {
    // its run and lift are px at the scene's unit, with a transition: another unit made it glide off its slot
    const place = (props: Parameters<typeof isoRack>[0], unit = 40) => {
      const found: unknown[] = [];
      walk(isoRack(props).apart![0].render({ ...ctx, unit }), (n) => {
        if (n.key === "stacker") found.push(n.attrs["data-place"]);
      });
      return found;
    };
    const running = { bays: 8, levels: 4, count: 27, status: "running" as const, stacker: true };
    expect(place(running)).toEqual(["27"]);
    expect(place(running, 28)).toEqual(["27"]);
    expect(place({ ...running, count: 31 }, 28)).toEqual(["31"]);
    // standing still, it names none
    for (const status of ["idle", "queued", "blocked", "failed", "done"] as const)
      expect(place({ ...running, status }), status).toEqual([undefined]);
    expect(place({ ...running, count: 32 })).toEqual([undefined]);
  });

  it("needs a finite period of more than 0 seconds", () => {
    expect(() => isoRack({ count: 1, stacker: true, period: 0 })).toThrow(/isoRack: `period`/);
    expect(() => isoRack({ count: 1, stacker: true, period: Infinity })).toThrow(/isoRack: `period`/);
    expect(() => isoConveyor({ length: 3, period: Infinity })).toThrow(/isoConveyor: `period`/);
    expect(() =>
      isoRover({
        route: [
          [0, 0, 0],
          [2, 0, 0],
        ],
        period: Infinity,
      }),
    ).toThrow(/isoRover: `period`/);
    expect(() => isoRack({ count: 1, period: 0 })).not.toThrow();
  });
});

describe("isoZone", () => {
  it("is painted under ground markings and objects, over the floor", () => {
    const order = drawOrder([
      isoPipe({
        key: "pipe",
        points: [
          [0, 0, 0],
          [3, 0, 0],
        ],
      }),
      isoZone({ key: "zone", at: [0, 0, 0], size: [3, 3] }),
      isoRack({ key: "rack", count: 1 }),
    ]).map((p) => p.key);
    expect(order).toEqual(["zone", "pipe", "rack"]);
  });
});

describe("painted titles", () => {
  const drawn = (part: IsoPart, unit: number) => {
    let out: string | undefined;
    walk(part.render({ ...ctx, unit }), (n) => {
      if (n.tag === "text") out = String(n.children[0]);
    });
    return out;
  };
  it("a zone paints its title only where it fits along its near-left edge, at any unit", () => {
    for (const unit of [12, 16, 24, 32, 40, 48, 64])
      for (const [w, d] of [
        [2.6, 1.6],
        [1.2, 1.2],
        [1.2, 2],
        [4, 0.4],
      ])
        for (const title of ["Quarantine bay", "Staging", "STAGE"]) {
          const t = drawn(isoZone({ size: [w, d], title }), unit);
          if (t) {
            expect(8 + labelWidth(t, 10), `${title} on ${w} at ${unit}`).toBeLessThanOrEqual(w * unit - 4);
            expect(d * unit).toBeGreaterThanOrEqual(18);
          }
        }
    expect(drawn(isoZone({ size: [2.6, 1.6], title: "Quarantine bay" }), 12)).toBeUndefined();
    expect(drawn(isoZone({ size: [2.6, 1.6], title: "Quarantine bay" }), 48)).toBe("Quarantine bay");
    expect(drawn(isoZone({ size: [2, 1.2], title: "STAGE" }), 28)).toBe("STAGE");
  });
  it("a floor paints its title only where it fits along its near-left edge", () => {
    for (const unit of [12, 16, 24, 32, 40])
      for (const title of ["CELL BLOCKED", "Line A", "CELL B — MERGE"]) {
        const t = drawn(isoFloor({ size: [3, 2], title }), unit);
        if (t) expect(10 + labelWidth(t, 11), `${title} at ${unit}`).toBeLessThanOrEqual(3 * unit - 4);
      }
    expect(drawn(isoFloor({ size: [3, 2], title: "CELL BLOCKED" }), 24)).toBeUndefined();
    expect(drawn(isoFloor({ size: [11, 7.4], title: "CELL B — MERGE" }), 30)).toBe("CELL B — MERGE");
  });
  it("counts wide letters wide and narrow ones narrow, at no less than the type runs", () => {
    // widths of the label type at 10 px, measured in a browser with getBBox (IBM Plex Sans Condensed 600, tracked)
    const measured: [string, number][] = [
      ["WWW WWW", 59.47],
      ["MMMMMMMM", 65.38],
      ["QUARANTINE BAY", 88.52],
      ["CELL BLOCKED", 72.86],
      ["IIII", 18.69],
      ["1111", 24.81],
      ["CELL B — MERGE", 81.92],
    ];
    for (const [text, px] of measured) {
      expect(labelWidth(text, 10), text).toBeGreaterThanOrEqual(px);
      expect(labelWidth(text, 10), text).toBeLessThanOrEqual(px * 1.12);
    }
    // set in capitals, as the type shows it; an accented capital as its letter; a sign beyond the table (from
    // another font: 区 runs to 10.8 px, 🚚 to 13.3 with the tracking) counts 1.4 em
    expect(labelWidth("quarantine bay", 10)).toBe(labelWidth("QUARANTINE BAY", 10));
    expect(labelWidth("expédition", 10)).toBe(labelWidth("EXPEDITION", 10));
    expect(labelWidth("区", 10)).toBe(14);
    expect(labelWidth("🚚", 10)).toBe(14);
    expect(labelWidth("WW", 11)).toBeCloseTo((labelWidth("WW", 10) * 11) / 10);
  });
  it("leaves out a title of wide letters that would run past its edge, and keeps the words that fit", () => {
    // the overflows a browser found: "WWW WWW" ran to 67.5 px on a 57.6 px zone edge, "MMMMMMMM" to 81.9 on 72
    expect(drawn(isoZone({ size: [1.2, 1.2], title: "WWW WWW" }), 48)).toBeUndefined();
    expect(drawn(isoFloor({ size: [3, 2], title: "MMMMMMMM" }), 24)).toBeUndefined();
    // signs from another font: "🚚🚚🚚" ran to 47.8 px on a 44 px zone edge, eight 区 to 94.3 on 94
    expect(drawn(isoZone({ size: [44 / 24, 1.2], title: "🚚🚚🚚" }), 24)).toBeUndefined();
    expect(drawn(isoZone({ size: [94 / 24, 1.2], title: "区区区区区区区区" }), 24)).toBeUndefined();
    expect(drawn(isoZone({ size: [1.2, 1.2], title: "IIII III" }), 48)).toBe("IIII III");
    expect(drawn(isoZone({ size: [3.2, 2.3], title: "QUARANTINE" }), 30)).toBe("QUARANTINE");
    expect(drawn(isoZone({ size: [3.4, 1.1], title: "staging" }), 24)).toBe("staging");
    expect(drawn(isoFloor({ size: [3, 2], title: "CELL BLOCKED" }), 40)).toBe("CELL BLOCKED");
    expect(drawn(isoFloor({ size: [11.2, 6.4], title: "YARD" }), 22)).toBe("YARD");
  });
});

describe("isoConveyor with points", () => {
  const path: [Vec3, Vec3, ...Vec3[]] = [
    [0, 0.5, 0],
    [3, 0.5, 0],
    [3, 3, 0],
    [6, 3, 0],
  ];
  it("is its legs, a turntable at each corner, and its crates", () => {
    const parts = isoConveyor({ key: "b", points: path, items: 4 });
    const keys = parts.map((p) => p.key);
    expect(keys.filter((k) => k?.startsWith("b-leg"))).toHaveLength(3);
    expect(keys.filter((k) => k?.startsWith("b-turn"))).toHaveLength(2);
    expect(keys.filter((k) => k?.startsWith("b-crate"))).toHaveLength(4);
    expect(html(parts)).not.toMatch(/NaN/);
  });
  it("the legs and turntables do not overlap, so they sort exactly", () => {
    const solid = isoConveyor({ points: path, items: 0 });
    for (const a of solid)
      for (const b of solid) {
        if (a === b) continue;
        const apart =
          a.at[0] + a.footprint[0] <= b.at[0] + 1e-9 ||
          b.at[0] + b.footprint[0] <= a.at[0] + 1e-9 ||
          a.at[1] + a.footprint[1] <= b.at[1] + 1e-9 ||
          b.at[1] + b.footprint[1] <= a.at[1] + 1e-9;
        expect(apart).toBe(true);
      }
  });
  it("a crate rides on top of the belt round every corner", () => {
    const crate = isoConveyor({ points: path, items: 1 }).find((p) => p.travel)!;
    for (let f = 0; f <= 1; f += 0.05) {
      const pose = crate.travel!.pose(f);
      expect(pose.at[2]).toBeCloseTo(0.4);
    }
  });
  it("refuses a diagonal leg or a short path, naming itself", () => {
    expect(() =>
      isoConveyor({
        points: [
          [0, 0, 0],
          [2, 2, 0],
        ],
      }),
    ).toThrow(/isoConveyor.*leg 1/);
    expect(() => isoConveyor({ points: [[0, 0, 0]] as never })).toThrow(/isoConveyor.*two points/);
  });
});

describe("route", () => {
  it("once: to the end, then from the start again; parked when it has one point", () => {
    const m = routeMotion(
      {
        route: [
          [0, 0, 0],
          [4, 0, 0],
        ],
        loop: "once",
      },
      "t",
    );
    expect(m.point(0.5).p).toEqual([2, 0, 0]);
    expect(m.point(1).p).toEqual([4, 0, 0]);
    const parked = routeMotion({ route: [[1, 2, 0]] }, "t");
    expect(parked.active).toBe(false);
    expect(parked.point(0.7).p).toEqual([1, 2, 0]);
  });
  it("names the part when a waypoint is not a number", () => {
    expect(() => routeMotion({ route: [[0, Number.NaN, 0]] }, "isoAgent")).toThrow(/isoAgent.*finite/);
  });
});

describe("isoStation variants", () => {
  it("every variant in every status draws without NaN, and only running ones move", () => {
    for (const variant of ["machine", "press", "scanner", "arm", "dock", "gate"] as const)
      for (const status of STATUSES) {
        const out = html([isoStation({ variant, status, load: 0.5, code: "01" })]);
        expect(out).not.toMatch(/NaN/);
        if (variant === "scanner") expect(out.includes("iso-press")).toBe(status === "running");
        if (variant === "arm") expect(out.includes("iso-arm")).toBe(status === "running");
      }
  });
  it("a machine draws only the vent slots that fit on its base's left face", () => {
    for (const [size, unit] of [
      [[1.4, 1.4, 1], 18],
      [[2, 2, 1.25], 18],
      [[2, 2, 1.25], 22],
      [[1.2, 1.2, 0.6], 16],
      [[2, 2, 1.25], 40],
    ] as [Vec3, number][]) {
      const w = size[0],
        baseH = size[2] * 0.62;
      const slots: VNode[] = [];
      walk(isoStation({ size, variant: "machine", status: "idle" }).render({ ...ctx, unit }), (n) => {
        if (n.tag === "line" && n.attrs.x2 === w * unit - 8) slots.push(n);
      });
      for (const s of slots) {
        expect(Number(s.attrs.y1), `${size} at ${unit}`).toBeGreaterThanOrEqual(3);
        expect(Number(s.attrs.x1), `${size} at ${unit}`).toBeGreaterThanOrEqual(4);
        expect(Number(s.attrs.y1)).toBeLessThanOrEqual(baseH * unit);
      }
      // where all three fit, all three are drawn
      if (baseH * unit - 18 >= 3 && w * unit >= 34) expect(slots.length).toBe(3);
    }
  });
  it("an arm station's crate is drawn behind its pedestal where it stands behind it, in front where it stands in front", () => {
    for (const reverse of [false, true]) {
      const keys = drawOrder([isoStation({ variant: "arm", status: "running", key: "s", reverse })]).map((p) => p.key);
      const base = keys.indexOf("s-arm-base");
      // the first stretch of its cycle: the crate waiting on the pick, on the far side of the pedestal (along x), or on
      // the near side when the station is turned
      const waiting = keys.indexOf("s-arm-load-0");
      expect(base).toBeGreaterThan(0);
      expect(waiting > base, `reverse ${reverse}`).toBe(reverse);
      // and the crate it holds over the place, on the other side
      expect(keys.some((k, i) => k?.startsWith("s-arm-load") && i > base !== reverse)).toBe(true);
    }
  });
  it("a gate's boom is raised while work passes and once it has, lowered otherwise, and only swings", () => {
    for (const status of STATUSES) {
      const turns: string[] = [];
      // the boom is a part of its own, apart from the pad (as are the post, the rest and the strip): every part of it
      const gate = isoStation({ variant: "gate", status });
      for (const part of [gate, ...(gate.apart ?? [])])
        walk(part.render(ctx), (n) => {
          if (n.style?.transform) turns.push(String(n.style.transform));
          // nothing loops but the strip's rollers, which turn only while it runs
          if (n.style?.animation)
            expect(String(n.style.animation)).toMatch(
              status === "running" ? /^iso-travel .* running$/ : /^iso-travel .* paused$/,
            );
        });
      expect(turns.length).toBeGreaterThan(1);
      expect(new Set(turns)).toEqual(
        new Set([status === "running" || status === "done" ? "rotate(80deg)" : "rotate(0deg)"]),
      );
    }
  });
  it("a gate's boom is dotted while work waits and crossed when it is rejected", () => {
    expect(html([isoStation({ variant: "gate", status: "blocked" })])).toMatch(/url\(#s-dots-warn\)/);
    expect(html([isoStation({ variant: "gate", status: "queued" })])).toMatch(/url\(#s-dots-info\)/);
    expect(html([isoStation({ variant: "gate", status: "failed" })])).toMatch(/url\(#s-cross-fail\)/);
  });
  it("a gate too small for its post, belt and rest throws, naming the variant", () => {
    expect(() => isoStation({ variant: "gate", size: [2, 1, 1.3] })).toThrow(/isoStation.*size.*"gate"/);
    expect(() => isoStation({ variant: "gate", size: [2, 2, 0.6] })).toThrow(/gate/);
  });
  it("a gate's box holds its raised boom", () => {
    // the boom sorts apart from the pad, in a box of its own: raised, it stands over the gate's 1.3 and within a floor's
    // 2.7; lowered, it lies across the strip, over a crate's middle
    const boom = (status: Status) =>
      isoStation({ variant: "gate", status, key: "g" }).apart!.find((p) => p.key === "g-boom")!;
    const top = (p: IsoPart) => p.at[2] + p.height!;
    expect(top(boom("running"))).toBeGreaterThan(1.3 + 0.4);
    expect(top(boom("running"))).toBeLessThan(2.7);
    expect(boom("blocked").at[2]).toBeLessThan(0.4 + 0.18);
    expect(top(boom("blocked"))).toBeGreaterThan(0.4 + 0.18);
  });
  it("a blocked gate on a floor says it awaits approval, unless the app says otherwise", () => {
    const labels = (detail?: string) =>
      toHtml(
        isoScene(
          factoryFloor({
            stations: [{ id: "r", label: "Review", status: "blocked", variant: "gate", load: 0.4, detail }],
          }),
          "f",
        ),
      );
    expect(labels()).toMatch(/Needs you/);
    expect(labels("2 for you")).not.toMatch(/Needs you/);
  });
  it("reverse turns the dock's arrows and the arm's pick and place round", () => {
    const forward = html([isoStation({ variant: "dock", status: "done" })]);
    const back = html([isoStation({ variant: "dock", status: "done", reverse: true })]);
    expect(forward).not.toEqual(back);
    expect(back).toMatch(/l-8 9 8 9/);
  });
});

describe("factoryFloor crews", () => {
  const stations = [
    { id: "a", label: "A", status: "running" as const, agents: 2 },
    { id: "b", label: "B", status: "idle" as const, agents: 2 },
  ];
  it("agents at a running station walk their own stretch; at an idle one they stay put", () => {
    const parts = factoryFloor({ stations }).parts.flat(3) as IsoPart[];
    const crew = (id: string) => parts.filter((p) => p && p.key?.startsWith(`${id}-agent`));
    expect(crew("a").every((p) => p.travel)).toBe(true);
    expect(crew("b").some((p) => p.travel)).toBe(false);
    // their beats do not overlap
    const [one, two] = crew("a").map((p) => {
      const xs = [0, 0.25, 0.5].map((f) => p.travel!.pose(f).at[0]);
      return [Math.min(...xs), Math.max(...xs) + 0.38];
    });
    expect(one[1]).toBeLessThanOrEqual(two[0]);
  });
});

describe("faces in shade", () => {
  it("an idle part paints no face in ink: a neutral solid face is in shade, an idle pad's side hatched", async () => {
    const { isoTank, isoTower } = await import("../src/core/iso/buildings");
    const { isoCrane } = await import("../src/core/iso/crane");
    const { isoStack, isoBox, drawPolygon } = await import("../src/core/iso/parts");
    const idle: IsoChild[] = [
      ...(["machine", "press", "scanner", "arm", "dock", "gate"] as const).map((variant) =>
        isoStation({ variant, status: "idle", code: "01" }),
      ),
      isoShed({ status: "idle" }),
      isoShed({ status: "idle", roof: "flat" }),
      isoTank({ status: "idle" }),
      isoTower({ status: "idle" }),
      isoMast({ status: "idle" }),
      isoRack({ count: 3 }),
      isoRack({ count: 3, stacker: true, status: "idle" }),
      isoCrane({ span: 3, status: "idle", carrying: "info" }),
      isoArm({ status: "idle", carrying: "info" }),
      isoStack({ count: 6 }),
      isoCrate({ at: [0, 0, 0] }),
      isoBox({ size: [1, 1, 1], right: "solid" }),
    ];
    for (const part of idle) {
      const out = html([part]);
      // a face is a rect or polygon filled whole; only small marks (an eye, a jaw, a hub) are filled with ink
      for (const m of out.matchAll(/<(rect|polygon)([^>]*)fill="var\(--color-ink\)"/g)) {
        const w = Number(/width="([\d.]+)"/.exec(m[2])?.[1] ?? 0),
          hgt = Number(/height="([\d.]+)"/.exec(m[2])?.[1] ?? 0);
        expect(m[1] === "rect" && w * hgt <= 40, `${m[0]}`).toBe(true);
      }
    }
    expect(
      toHtml(
        drawPolygon(ctx, {
          points: [
            [0, 0, 0],
            [1, 0, 0],
            [1, 1, 0],
          ],
          fill: "solid",
        }),
      ),
    ).toContain('fill="var(--color-shade)"');
  });
});

describe("drawBeacon", () => {
  it("sizes its lamp with the unit, from 2.5 at a compact 16 to 4.5 from 32 up", () => {
    const radii = (unit: number) => {
      const out = toHtml(drawBeacon({ ...ctx, unit }, { at: [0, 0, 0], status: "running" }));
      return [...out.matchAll(/ r="([\d.]+)"/g)].map((m) => Number(m[1]));
    };
    expect(radii(16)).toEqual([2.5, 2.5]);
    expect(radii(12)).toEqual([2.5, 2.5]);
    expect(radii(24)).toEqual([3.4, 3.4]);
    for (const unit of [32, 40, 64]) expect(radii(unit)).toEqual([4.5, 4.5]);
  });
});

describe("buildings", () => {
  it("a flat roof spins its fans only while running", () => {
    for (const status of STATUSES) {
      const out = html([isoShed({ roof: "flat", status, bays: 3 })]);
      expect(out).not.toMatch(/NaN/);
      expect((out.match(/iso-spin/g) ?? []).length).toBe(status === "running" ? 3 : 0);
    }
  });

  it("a tower sorts its shaft and its overhanging cab in boxes that hold each", () => {
    const tower = isoTower({ key: "t", at: [1, 1, 0], size: [1.1, 1.1, 2.6], status: "running" });
    // the shaft's box is the shaft, so a cart passing close by its foot is beside it, not under the cab
    expect([tower.at, tower.footprint, tower.height]).toEqual([[1, 1, 0], [1.1, 1.1], 2.6 - 0.42]);
    // the cab overhangs it by 0.12 all round, with the mast and lamp 0.55 over its roof
    const cab = tower.apart!.find((p) => p.key === "t-cab")!;
    expect(cab.at.map((v) => +v.toFixed(6))).toEqual([0.88, 0.88, 2.18]);
    expect(cab.footprint.map((v) => +v.toFixed(6))).toEqual([1.34, 1.34]);
    expect(cab.at[2] + cab.height!).toBeGreaterThanOrEqual(2.6 + 0.55 + 0.1);
  });
});

describe("isoMast", () => {
  /** The rings drawn: animated ones, by their inline animation (their own keyframe, iso-wave). */
  const rings = (out: string) => (out.match(/animation:iso-wave/g) ?? []).length;

  it("runs one to three rings with traffic, one for traffic that is not a number, and none unless running", () => {
    const run = (traffic: number) => html([isoMast({ status: "running", traffic })]);
    expect([0, 0.5, 1, NaN, 7].map((t) => rings(run(t)))).toEqual([1, 2, 3, 1, 3]);
    expect([0, 0.5, 1, NaN].map(mastRings)).toEqual([1, 2, 3, 1]);
    for (const status of STATUSES) {
      const out = html([isoMast({ status, traffic: 1, code: "API" })]);
      expect(out).not.toMatch(/NaN/);
      if (status !== "running") expect(rings(out)).toBe(0);
      expect(isoMast({ status, traffic: 1 }).apart?.length ?? 0).toBe(status === "running" ? 1 : 0);
    }
  });

  it("draws its rings with a line that scales with the scene, as wide at every point of the swell, linear", () => {
    // not a fixed 2px on screen (non-scaling-stroke): drawn small, three rings 2px wide ran into one band
    const at = (unit: number) =>
      toHtml(
        isoScene({ extent: [8, 8, 3], unit, label: "x", parts: [isoMast({ status: "running", traffic: 1 })] }, "s"),
      );
    const out = at(32);
    const circles = out.match(/<circle[^>]*animation:iso-wave[^>]*>/g) ?? [];
    expect(circles).toHaveLength(3);
    for (const c of circles) {
      expect(c).not.toContain("vector-effect");
      expect(c).toMatch(/iso-wave 1\.8s linear/);
      // at rest, its line divided by its own scale: as wide in the drawing as every other ring's
      const scale = Number(/transform:scale\(([\d.]+)\)/.exec(c)![1]);
      const line = Number(/stroke-width:([\d.]+)px/.exec(c)![1]);
      expect(line * scale).toBeCloseTo(2, 2);
    }
    expect(out).toMatch(/stroke-width="2"[^>]*--iso-ring-w:2px[^>]*>\s*<circle[^>]*iso-wave/);
    // while it swells: the keyframe's stroke-width divided by its scale, close at every moment
    const css = readFileSync(new URL("../src/styles/kitbash.css", import.meta.url), "utf8");
    const body = /@keyframes iso-wave \{([\s\S]*?)\n\}/.exec(css)![1];
    const stops = [...body.matchAll(/(\d+)% \{[^}]*?stroke-width: calc\(var\(--iso-ring-w\) \/ ([\d.]+)\)/g)].map(
      (m) => [Number(m[1]) / 100, 1 / Number(m[2])] as const,
    );
    expect(stops[0][0]).toBe(0);
    expect(stops.at(-1)![0]).toBe(1);
    for (let t = 0; t <= 1; t += 0.01) {
      const k = stops.findIndex(([o]) => o >= t - 1e-9);
      const [o1, w1] = stops[Math.max(0, k - 1)];
      const [o2, w2] = stops[k];
      const w = o2 === o1 ? w2 : w1 + ((w2 - w1) * (t - o1)) / (o2 - o1);
      expect(w * (0.6 + 1.8 * t), `at ${t.toFixed(2)}`).toBeGreaterThan(0.97);
      expect(w * (0.6 + 1.8 * t), `at ${t.toFixed(2)}`).toBeLessThan(1.03);
    }
    // at a small unit the line is thinner, never more than half the room between two rings (0.18 of a unit)
    for (const unit of [8, 12, 16, 22]) {
      const line = Number(/--iso-ring-w:([\d.]+)px/.exec(at(unit))![1]);
      expect(line, `unit ${unit}`).toBeLessThanOrEqual((0.18 * unit) / 2 + 0.01);
      expect(line, `unit ${unit}`).toBeGreaterThan(0.5);
    }
  });

  it("swells every ring from one size, a third of a swell apart, so no two coincide; at rest their sizes differ", () => {
    const out = html([isoMast({ status: "running", traffic: 1 })]);
    const circles = out.match(/<circle[^>]*animation:iso-wave[^>]*>/g) ?? [];
    const r = circles.map((c) => /\br="([\d.]+)"/.exec(c)![1]);
    expect(new Set(r).size).toBe(1);
    // where they stand while they swell: the keyframe's scale (0.6 to 2.4, linear) at each one's phase
    const phase = circles.map((c) => -Number(/linear (-?[\d.]+)s/.exec(c)![1]) / 1.8);
    const sizes = (t: number) => phase.map((p) => 0.6 + 1.8 * ((p + t) % 1)).sort((a, b) => a - b);
    for (let t = 0; t < 1; t += 0.05) {
      const [a, b, c] = sizes(t);
      expect(Math.min(b - a, c - b), `at ${t.toFixed(2)} of a swell`).toBeGreaterThan(0.59);
    }
    // standing still (reduced motion), their own sizes: largest first
    const rest = circles.map((c) => Number(/transform:scale\(([\d.]+)\)/.exec(c)![1]));
    expect(rest).toEqual([1, 0.8, 0.6]);
  });

  it("a failed dish sags, with a transition, and every other stands upright", () => {
    const dish = (status: Status, facing?: "x" | "y") => {
      let style: Record<string, string | number | undefined> | undefined;
      walk(isoMast({ status, facing }).render(ctx), (n) => {
        if (n.key === "dish") style = n.style;
      });
      return style!;
    };
    expect(dish("idle").transform).toBe("matrix(1, 0, 0, 1, 0, 0)");
    expect(dish("running").transform).toBe("matrix(1, 0, 0, 1, 0, 0)");
    expect(dish("failed").transform).not.toBe("matrix(1, 0, 0, 1, 0, 0)");
    expect(dish("failed", "y").transform).not.toBe(dish("failed").transform);
    expect(dish("failed").transition).toMatch(/transform 450ms/);
  });

  it("the rings' slab stands just in front of the dish, wholly beyond the mast along the way it faces", () => {
    for (const facing of ["x", "y"] as const) {
      const mast = isoMast({ at: [1, 2, 0], status: "running", facing });
      const slab = mast.apart![0];
      const k = facing === "x" ? 0 : 1;
      expect(slab.at[k]).toBeCloseTo(mast.at[k] + mast.footprint[k]);
      expect(slab.footprint[k]).toBeCloseTo(0.1);
      expect(slab.footprint[1 - k]).toBeCloseTo(1.44);
      expect(slab.at[2]).toBeCloseTo(3 - 0.45 - 0.72);
      expect(slab.height).toBeCloseTo(1.44);
    }
  });

  it("throws, naming the part and the prop, for a height under 1.5 or not a number", () => {
    for (const height of [1.4, 0, NaN, Infinity]) expect(() => isoMast({ height })).toThrow(/isoMast: `height`/);
    expect(() => isoMast({ height: 1.5 })).not.toThrow();
  });

  it("paints its code on the plinth where it fits, and leaves it out where it does not", () => {
    const text = (code: string, unit: number) =>
      toHtml(isoScene({ extent: [2, 2, 4], unit, label: "x", parts: [isoMast({ code })] }, "s")).includes(
        `>${code}</text>`,
      );
    expect(text("API", 40)).toBe(true);
    expect(text("PROD", 40)).toBe(false);
    expect(text("P1", 26)).toBe(false);
  });
});

describe("FactoryFloor's still crates", () => {
  it("are never signal: waiting at the line's start, done at its end, a stopped belt's tone between", () => {
    const ids = ["a", "b", "c"];
    for (const after of STATUSES)
      for (const layout of ["line", "u"] as const) {
        const floor = factoryFloor({
          layout,
          stations: ids.map((id, i) => ({
            id,
            label: id,
            variant: "arm" as const,
            status: i === 2 ? after : ("running" as Status),
          })),
        });
        const found: VNode[] = [];
        const walk = (n: VNode | string) => {
          if (typeof n === "string") return;
          if (/-stock$/.test(String(n.key ?? ""))) found.push(n);
          n.children.forEach(walk);
        };
        walk(isoScene(floor, "t"));
        const html = found.map((n) => toHtml(n));
        expect(html.length, `${layout} ${after}`).toBeGreaterThan(0);
        for (const h of html) expect(h, `${layout} ${after}`).not.toMatch(/signal/);
      }
  });
});

describe("isoLabel", () => {
  const plate = (title: string) => {
    const g = isoLabel({ at: [0, 0, 0], title }).render({ unit: 32, pid: "p", offset: [0, 0, 0] }) as VNode;
    return Number((g.children.find((c) => typeof c === "object" && c?.key === "box") as VNode).attrs.width);
  };

  it("keeps the plate of an ordinary title and widens it for wide letters and signs from another font", () => {
    expect(plate("BUILD")).toBeCloseTo(5 * 6.9 + 14, 0);
    for (const title of ["MMMMMMMM", "WWWW", "倉庫エリア", "🚚🚚🚚"])
      expect(plate(title)).toBeGreaterThanOrEqual(labelWidth(title, 11) + 14);
  });

  it("steps its leader across, 6px over the point, and hangs its flag from where the leader rises on", () => {
    const ctx = { unit: 32, pid: "p", offset: [0, 0, 0] as [number, number, number] };
    const drawn = (step?: number, side?: "left" | "right") => {
      const part = isoLabel({ at: [0, 0, 0], title: "Ship", rise: 40, step, side });
      const g = part.render(ctx) as VNode;
      const by = (key: string) => g.children.find((c) => typeof c === "object" && c?.key === key) as VNode | undefined;
      return {
        leader: by("leader")!.attrs,
        step: by("step")?.attrs.d,
        box: by("box")!.attrs,
        screen: part.screen!(ctx),
      };
    };
    const straight = drawn();
    expect(straight.step).toBeUndefined();
    expect(straight.leader).toMatchObject({ x1: 0, y1: 0, x2: 0, y2: -40 });
    const left = drawn(-8);
    expect(left.step).toBe("M0 0V-6H-8");
    expect(left.leader).toMatchObject({ x1: -8, y1: -6, x2: -8, y2: -40 });
    expect(left.box.x).toBe(-8);
    // what it takes on screen reaches the point as well as the flag
    expect(drawn(12, "left").screen[2]).toBe(12);
    expect(drawn(-80, "right").screen[2]).toBe(2);
  });
});

describe("a part whose label is selected", () => {
  // the reader's choice is framed in ink on the part itself, as FactoryFloor frames its chosen station: the silhouette
  // of the part's box grown by 0.12 round it and over it, 2px on screen
  const label = (selected?: boolean) => ({ title: "It", select: "it", selected });
  const makers: [string, (selected?: boolean) => IsoPart][] = [
    ["tower", (s) => isoTower({ at: [1, 1, 0], status: "running", label: label(s) })],
    ["tank", (s) => isoTank({ at: [1, 1, 0], level: 0.5, label: label(s) })],
    ["shed", (s) => isoShed({ at: [1, 1, 0], status: "running", label: label(s) })],
    ["rack", (s) => isoRack({ at: [1, 1, 0], count: 2, status: "running", stacker: true, label: label(s) })],
    ["mast", (s) => isoMast({ at: [1, 1, 0], status: "running", label: label(s) })],
    ["station", (s) => isoStation({ at: [1, 1, 0], status: "running", label: label(s) })],
  ];
  /** The outlines drawn by a part and what it draws apart from it. */
  const outlines = (p: IsoPart) => {
    const found: VNode[] = [];
    for (const q of [p, ...(p.apart ?? [])])
      walk(q.render(ctx) as VNode, (n) => {
        if (n.tag === "polygon" && n.key === "selected") found.push(n);
      });
    return found;
  };

  /**
   * The box each part is framed by, [at, size]: its body's, but for a tower (its cab too), a rack (its shelves) and a
   * station (its `size`, as FactoryFloor's).
   */
  const frames: Record<string, [Vec3, Vec3]> = {
    station: [
      [1, 1, 0],
      [2, 2, 1.3],
    ],
    tower: [
      [0.88, 0.88, 0],
      [1.34, 1.34, 2.6],
    ],
    rack: [
      [1, 1, 0],
      [1.58, 0.62, 1.55],
    ],
  };
  /** The outline FactoryFloor draws round a chosen station whose box is `at` of `size`: chosenOutline's. */
  const ring = ([x, y, z]: Vec3, [w, d, hgt]: Vec3) =>
    silhouette([x - 0.12, y - 0.12, z], [w + 0.24, d + 0.24, hgt + 0.12], ctx.unit);

  it("outlines the part's body in ink, the way FactoryFloor outlines a station", () => {
    for (const [name, make] of makers) {
      const body = make(true);
      const [outline, ...more] = outlines(body);
      expect(outline, name).toBeDefined();
      expect(more, name).toEqual([]);
      const [at, size] = frames[name] ?? [body.at, [...body.footprint, body.height!]];
      expect(outline.attrs, name).toMatchObject({
        points: ring(at, size),
        fill: "none",
        stroke: "var(--color-ink)",
        "stroke-width": 2,
        "vector-effect": "non-scaling-stroke",
      });
      // not selected, or with no label: none
      expect(outlines(make(false)), name).toEqual([]);
      expect(outlines(make()), name).toEqual([]);
    }
  });

  it("frames a hand-placed station's whole machine, as FactoryFloor frames a chosen station of its variant", () => {
    // its body's box is its pad (0.22 high) where the machine stands apart from it (scanner, gate, arm): a flat ring
    // round the pad, hard to tell from its edge, where FactoryFloor framed the same station to its full height
    const variants = ["machine", "press", "scanner", "arm", "dock", "gate"] as const;
    for (const variant of variants) {
      const size: Vec3 = [1.8, 1.6, 1.3];
      const part = isoStation({ at: [1, 1, 0], size, variant, status: "running", label: label(true) });
      // a dock is its pad, a press up to the top of its crossbar
      const hgt = variant === "dock" ? 0.22 : variant === "press" ? 1.46 : 1.3;
      expect(outlines(part)[0].attrs.points, variant).toBe(ring([1, 1, 0], [1.8, 1.6, hgt]));
    }
    // an arm is as high as it stands, whatever the station's height (its arm is isoArm's, the same for any): framed to
    // its `size`, a low station's outline cut through the arm, and a tall one's stood empty over it
    for (const tall of [0.4, 2.4]) {
      const part = isoStation({
        at: [1, 1, 0],
        size: [1.8, 1.6, tall],
        variant: "arm",
        status: "running",
        label: label(true),
      });
      expect(outlines(part)[0].attrs.points, `arm ${tall} high`).toBe(ring([1, 1, 0], [1.8, 1.6, 1.3]));
    }
    // FactoryFloor's own, for the same box (an arm's pad stands inside its cell there, so not the arm)
    for (const variant of variants.filter((v) => v !== "arm")) {
      const { parts: floor } = factoryFloor({
        stations: [{ id: "a", label: "A", status: "running", variant }],
        selected: "a",
      });
      const station = floor.find((p): p is IsoPart => !!p && !Array.isArray(p) && p.key === "a")!;
      const size: Vec3 = [...station.footprint, 1.3];
      const hand = isoStation({ at: station.at, size, variant, status: "running", label: label(true) });
      expect(outlines(hand)[0].attrs.points, variant).toBe(outlines(station)[0].attrs.points);
    }
  });

  it("frames a tower round its cab, where the cab drawn after it covers none of the outline", () => {
    const tower = isoTower({ at: [1, 1, 0], status: "running", label: label(true) });
    const outline = (outlines(tower)[0].attrs.points as string).split(" ").map((p) => p.split(",").map(Number));
    const cab = tower.apart!.find((p) => p.footprint[0] > tower.footprint[0])!;
    const corners = silhouette(cab.at, [...cab.footprint, 0.42], ctx.unit)
      .split(" ")
      .map((p) => p.split(",").map(Number));
    // inside a convex outline: on the inner side of each of its edges, clear of the 2px stroke
    for (const [px, py] of corners)
      for (let i = 0; i < outline.length; i++) {
        const [ax, ay] = outline[i],
          [bx, by] = outline[(i + 1) % outline.length];
        const side = ((bx - ax) * (py - ay) - (by - ay) * (px - ax)) / Math.hypot(bx - ax, by - ay);
        const inner =
          (bx - ax) * (outline[(i + 2) % outline.length][1] - ay) -
            (by - ay) * (outline[(i + 2) % outline.length][0] - ax) >
          0;
        expect(inner ? side : -side).toBeGreaterThan(1);
      }
  });

  it("frames a rack's shelves, not the beacon over them", () => {
    for (const status of [undefined, "running"] as const) {
      const rack = isoRack({ at: [1, 1, 0], count: 2, status, label: label(true) });
      expect(outlines(rack)[0].attrs.points, status).toBe(ring([1, 1, 0], [1.58, 0.62, 1.55]));
    }
  });

  it("adds only the outline as it is chosen: the body keeps every node it had, so a renderer redraws none of it", () => {
    // a group put round the body as it was chosen made the shells draw the whole body again: its loops started over
    // and a glide under way (a tank's level) was lost. The outline is a part of its own, last among what the part
    // draws apart, so nothing else is renamed either; only the label (which shows the choice too) changes
    const drawn = (p: IsoPart) => [p, ...(p.apart ?? []).filter((q) => q.layer <= 0)].map((q) => q.render(ctx));
    const plain = (selected?: boolean) =>
      isoTower({ at: [1, 1, 0], status: "running", label: { title: "It", selected } });
    for (const [name, make] of [...makers, ["tower, no select", plain] as const]) {
      const [was, now] = [make(false), make(true)];
      expect(drawn(now).slice(0, -1), name).toEqual(drawn(was));
      const outline = now.apart!.at(-1)!;
      expect(outlines({ ...outline, apart: undefined }), name).toHaveLength(1);
    }
    // keyed, the outline is named after the part
    const keyed = isoStation({ at: [1, 1, 0], status: "running", label: label(true), key: "st" });
    expect(keyed.apart!.at(-1)!.key).toBe("st-selected");
    // it selects what the part selects; with no `select`, it is no target
    const target = (p: IsoPart) => (p.apart!.at(-1)!.render(ctx) as VNode).attrs["data-select"];
    expect(target(keyed)).toBe("it");
    expect(target(plain(true))).toBeUndefined();
  });
});
