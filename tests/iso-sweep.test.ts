// Regressions from a sweep for bugs in the isometric kit: each test names what went wrong.
import { describe, expect, it } from "vitest";
import { isoCrane } from "../src/core/iso/crane";
import { isoShed, isoTank, isoTower } from "../src/core/iso/buildings";
import { factoryFloor, type FloorStation } from "../src/core/iso/factory-floor";
import { isoLane } from "../src/core/iso/lane";
import { isoConveyor } from "../src/core/iso/parts";
import { isoRover } from "../src/core/iso/rover";
import { drawOrder, isoScene, relate, type IsoBox, type IsoChild, type IsoPart } from "../src/core/iso/scene";
import { isoStation } from "../src/core/iso/station";
import type { Vec3 } from "../src/core/iso/projection";
import { toHtml, type VNode } from "../src/core/vnode";

const html = (parts: IsoChild[], unit = 32) => toHtml(isoScene({ extent: [10, 10, 4], unit, label: "x", parts }, "s"));
/** Every width, height and radius in the markup. */
const sizes = (markup: string) =>
  [...markup.matchAll(/\b(?:width|height|r)="(-?[\d.e+-]+)"/g)].map((m) => Number(m[1]));
const boxOf = (p: IsoPart): IsoBox => ({
  min: p.at,
  max: [p.at[0] + p.footprint[0], p.at[1] + p.footprint[1], p.at[2] + (p.height ?? 99)],
});
const poseBox = (p: IsoPart, f: number): IsoBox => {
  const { at, size } = p.travel!.pose(f);
  return { min: at, max: [at[0] + size[0], at[1] + size[1], at[2] + size[2]] };
};

describe("conveyors", () => {
  it("rollers on every leg of a cornered belt turn forwards, at the crates' speed", () => {
    for (const middle of [1, 1.16, 2.5]) {
      const out = html([
        isoConveyor({
          points: [
            [0, 0, 0],
            [2, 0, 0],
            [2, middle, 0],
            [4, middle, 0],
          ],
          period: 6,
        }),
      ]);
      const durations = [...out.matchAll(/iso-travel (-?[\d.]+)s/g)].map((m) => Number(m[1]));
      expect(durations.length).toBeGreaterThan(0);
      for (const d of durations) expect(d).toBeCloseTo(0.3 / ((4 + middle) / 6), 2);
    }
  });

  it("a belt too short for a crate carries none, and still turns its rollers forwards", () => {
    const out = html([isoConveyor({ length: 0.3, items: 3 })]);
    expect(out).not.toMatch(/crate|-[\d.]+s linear infinite running"/);
    for (const m of out.matchAll(/iso-travel (-?[\d.]+)s/g)) expect(Number(m[1])).toBeGreaterThan(0);
    expect(() => isoConveyor({ length: 0 })).toThrow(/isoConveyor: `length`/);
  });

  it("crates ride far enough apart never to overlap, and stand spread out when nothing moves", () => {
    const belt = isoConveyor({ length: 3, items: 9, period: 6 });
    const out = toHtml(belt.render({ unit: 32, pid: "s", offset: [0, 0, 0] }));
    const crates = [...out.matchAll(/transform:translate\(([-\d.]+)px, ([-\d.]+)px\)/g)];
    // travel 2.54: three crates fit 0.7 apart
    expect(crates.length).toBe(3);
    expect(new Set(crates.map((m) => m[1])).size).toBe(3);
  });

  it("keeps the delay and the play state in the one shorthand", () => {
    const out = html([isoConveyor({ length: 3, running: false })]);
    expect(out).not.toMatch(/animation-(delay|play-state)/);
    expect(out).toMatch(/iso-travel [\d.]+s linear -[\d.]+s infinite paused/);
  });
});

describe("buildings and machines take odd sizes", () => {
  it("a short tower or tank never draws a negative size", () => {
    for (const unit of [12, 16, 32, 48]) {
      const out = html(
        [
          isoTower({ size: [1.1, 1.1, 1.2], status: "running", load: 1 }),
          isoTower({ at: [2, 0, 0], size: [0.5, 0.5, 2.6], status: "running", load: 0.5 }),
          isoTank({ at: [4, 0, 0], height: 0.4, level: 0.5, status: "running" }),
        ],
        unit,
      );
      expect(out).not.toMatch(/NaN/);
      for (const s of sizes(out)) expect(s).toBeGreaterThanOrEqual(0);
    }
  });

  it("a shed rounds its bays, and its fans never get a negative radius", () => {
    const out = html([isoShed({ size: [3, 2, 0.9], bays: 2.5 }), isoShed({ at: [0, 3, 0], roof: "flat", bays: 12 })]);
    for (const s of sizes(out)) expect(s).toBeGreaterThanOrEqual(0);
    // 2.5 bays: three teeth, none past the wall
    expect(isoShed({ size: [3, 2, 0.9], bays: 2.5 })).toHaveLength(3);
  });

  it("a crane too narrow for its trolley to run between the frames is refused, naming the prop", () => {
    expect(() => isoCrane({ span: 0.9 })).toThrow(/isoCrane: `span`/);
    expect(() => isoCrane({ span: 1.06 })).not.toThrow();
  });

  it("a station too small for its variant is refused, naming the prop and the variant", () => {
    expect(() => isoStation({ variant: "press", size: [0.5, 0.5, 0.5] })).toThrow(/isoStation: `size`.*"press"/);
    for (const variant of ["machine", "press", "scanner", "arm", "dock"] as const) {
      const out = html([isoStation({ variant, size: [1, 1, 1], status: "running" })]);
      for (const s of sizes(out)) expect(s).toBeGreaterThanOrEqual(0);
    }
  });

  it("an empty factory floor is a normal input", () => {
    const scene = factoryFloor({ stations: [] });
    expect(scene.extent.every((n) => n > 0)).toBe(true);
    expect(scene.label).toBe("Factory floor, no stations.");
    for (const s of sizes(toHtml(isoScene(scene, "f")))) expect(s).toBeGreaterThanOrEqual(0);
  });
});

describe("draw order", () => {
  it("a lane draws its crates far to near, so one further back never covers the one in front", () => {
    const lane = isoLane({
      at: [0, 0, 0],
      size: [3, 0.6],
      crates: [0, 1, 2].map((k) => ({ id: `c${k}`, at: [2 - k * 0.45, 0.1, 0] as Vec3 })),
    });
    const order: string[] = [];
    const walk = (n: VNode | string) => {
      if (typeof n === "string") return;
      if (typeof n.key === "string" && /^c\d$/.test(n.key)) order.push(n.key);
      n.children.forEach(walk);
    };
    walk(lane.render({ unit: 32, pid: "s", offset: [0, 0, 0] }));
    expect(order).toEqual(["c2", "c1", "c0"]);
  });

  it("a drone over a shed's roof is drawn over the roof, and in front of a chimney it has passed", () => {
    const shed = isoShed({ at: [2, 2, 0], size: [3, 2, 0.9], status: "running", key: "h" });
    const drone = isoRover({
      key: "d",
      variant: "drone",
      route: [
        [2.7, 3, 2],
        [2.7, 3, 2],
      ],
      status: "idle",
    });
    const order = drawOrder([shed, drone]).map((p) => p.key);
    expect(order.indexOf("d")).toBeGreaterThan(order.indexOf("h"));
    expect(order.indexOf("d")).toBeGreaterThan(order.indexOf("h-chimney"));
  });

  it("a mover stopped exactly on a corner shows one copy, not two", () => {
    for (const loop of ["shuttle", "once", "circuit"] as const) {
      const out = html([
        isoRover({
          route: [
            [0.5, 0.5, 0],
            [4.5, 0.5, 0],
            [4.5, 4.5, 0],
          ],
          loop,
          status: "blocked",
          progress: loop === "circuit" ? 4 / (8 + Math.hypot(4, 4) * 0 + 8) : loop === "shuttle" ? 0.5 : 0.5,
        }),
      ]);
      expect((out.match(/visibility:visible/g) ?? []).length).toBe(1);
    }
  });
});

describe("factoryFloor: nothing shares space", () => {
  const station = (id: string, extra: Partial<FloorStation> = {}): FloorStation => ({
    id,
    label: id.toUpperCase(),
    status: "running",
    agents: 3,
    queue: 7,
    ...extra,
  });
  const layouts: [string, Parameters<typeof factoryFloor>[0]][] = [
    ["a line with crews, piles and rovers", { stations: ["a", "b", "c"].map((s) => station(s)), rovers: 3 }],
    [
      "a U with a dock, crews at the turn, and rovers",
      {
        stations: ["a", "b", "c", "d", "e", "f"].map((s, i) => station(s, i === 5 ? { variant: "dock" } : {})),
        rovers: 3,
      },
    ],
    [
      "a U with tracked items",
      {
        stations: ["a", "b", "c", "d", "e"].map((s, i) => station(s, i === 4 ? { variant: "dock" } : {})),
        items: [
          { id: "1", at: "a" },
          { id: "2", at: "b" },
          { id: "3", at: "e" },
        ],
        rovers: 2,
      },
    ],
  ];
  for (const [name, props] of layouts)
    it(name, () => {
      const parts = (factoryFloor(props).parts.flat(9) as (IsoPart | false)[]).filter(
        (p): p is IsoPart => !!p && (p.layer ?? 0) === 0,
      );
      const still = parts.filter((p) => !p.travel);
      const movers = parts.filter((p) => p.travel);
      const clash: string[] = [];
      for (let i = 0; i < still.length; i++)
        for (let j = i + 1; j < still.length; j++)
          if (relate(boxOf(still[i]), boxOf(still[j])) === null) clash.push(`${still[i].key} × ${still[j].key}`);
      for (const m of movers)
        for (let f = 0; f < 1; f += 0.01)
          for (const s of still)
            if (relate(poseBox(m, f), boxOf(s)) === null) clash.push(`${m.key}@${f.toFixed(2)} × ${s.key}`);
      expect([...new Set(clash.map((c) => c.replace(/@[\d.]+/, "")))]).toEqual([]);
    });
});
