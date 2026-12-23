// Regressions from a sweep for bugs in the isometric kit: each test names what went wrong.
import { describe, expect, it } from "vitest";
import { isoArm } from "../src/core/iso/arm";
import { isoCrane } from "../src/core/iso/crane";
import { isoShed, isoTank, isoTower } from "../src/core/iso/buildings";
import { factoryFloor, type FloorStation } from "../src/core/iso/factory-floor";
import { isoLane } from "../src/core/iso/lane";
import { isoBox, isoConveyor, isoZone } from "../src/core/iso/parts";
import { isoRack } from "../src/core/iso/rack";
import { isoRover } from "../src/core/iso/rover";
import { drawOrder, isoGroup, isoScene, relate, type IsoBox, type IsoChild, type IsoPart } from "../src/core/iso/scene";
import { drawBox, isoCrate, isoStack } from "../src/core/iso/parts";
import { isoStation } from "../src/core/iso/station";
import { project, type Vec3 } from "../src/core/iso/projection";
import { toHtml, type VNode } from "../src/core/vnode";
import type { Status } from "../src/core/status";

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
      // the crates ride from 0.2 inside the start to 0.2 inside the end
      for (const d of durations) expect(d).toBeCloseTo(0.3 / ((4 + middle - 0.4) / 6), 2);
    }
  });

  it("a belt too short for a crate carries none, and still turns its rollers forwards", () => {
    const out = html([isoConveyor({ length: 0.3, items: 3 })]);
    expect(out).not.toMatch(/crate|-[\d.]+s linear infinite running"/);
    for (const m of out.matchAll(/iso-travel (-?[\d.]+)s/g)) expect(Number(m[1])).toBeGreaterThan(0);
    expect(() => isoConveyor({ length: 0 })).toThrow(/isoConveyor: `length`/);
  });

  it("crates ride far enough apart never to overlap, and stand spread out when nothing moves", () => {
    const belt = isoConveyor({ length: 3, items: 9, period: 6, status: "idle" });
    // its crates are parts of their own, sorted apart from the belt
    const crates = belt.apart ?? [];
    // travel 2.54: three crates fit 0.7 apart
    expect(crates.length).toBe(3);
    expect(new Set(crates.map((c) => c.at[0].toFixed(2))).size).toBe(3);
  });

  it("keeps the delay and the play state in the one shorthand", () => {
    const out = html([isoConveyor({ length: 3, status: "idle" })]);
    expect(out).not.toMatch(/animation-(delay|play-state)/);
    expect(out).toMatch(/iso-travel [\d.]+s linear infinite paused/);
    expect(out).toMatch(/iso-route [\d.]+s linear -[\d.]+s infinite paused/);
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
    // 2.5 bays round to three teeth, none past the wall; the chimney and the lamp sort apart
    expect(isoShed({ size: [3, 2, 0.9], bays: 2.5 }).apart).toHaveLength(2);
  });

  it("a belt's turn and a station's turntable never get a negative radius, at any unit a floor is drawn at", () => {
    // below about unit 11.5 the ring inside a turn came out as r="-2.6" (at 4), which a browser reports as an error
    const KINDS = ["machine", "press", "scanner", "arm", "dock", "gate"] as const;
    for (const unit of [2, 4, 6, 8, 10, 11, 12, 32])
      for (const variant of KINDS) {
        const stations = ["a", "b", "c", "d", "e"].map((id): FloorStation => ({ id, label: id, status: "running", variant })); // prettier-ignore
        const out = html(factoryFloor({ stations, layout: "u", unit }).parts, unit);
        expect(out).not.toMatch(/NaN/);
        for (const s of sizes(out)) expect(s, `${variant}s at ${unit}`).toBeGreaterThanOrEqual(0);
      }
    const turn = html(
      isoConveyor({
        points: [
          [0, 0, 0.3],
          [3, 0, 0.3],
          [3, 3, 0.3],
        ],
        status: "running",
      }),
      6,
    );
    for (const s of sizes(turn)) expect(s).toBeGreaterThanOrEqual(0);
  });

  it("a crane too narrow for its trolley to run between the frames is refused, naming the prop", () => {
    expect(() => isoCrane({ span: 0.9 })).toThrow(/isoCrane: `span`/);
    expect(() => isoCrane({ span: 1.06 })).not.toThrow();
  });

  it("a crane with a period that is not a finite number of seconds over 0 is refused, naming the prop", () => {
    // as isoRover does: a typo would otherwise look like a crane that is not running (or write NaN into markup)
    for (const period of [0, -1, NaN, Infinity])
      for (const status of ["running", "idle"] as const)
        expect(() => isoCrane({ span: 3, status, period })).toThrow(
          "isoCrane: `period` must be a finite number of seconds, more than 0",
        );
    expect(() => isoCrane({ span: 3, status: "running", period: 0.5 })).not.toThrow();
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
      "a line through a scanner, a gate and a dock, with crews, piles and rovers",
      {
        stations: (["dock", "scanner", "gate", "machine", "dock"] as const).map((variant, i) =>
          station(`p${i}`, { variant }),
        ),
        layout: "line",
        rovers: 3,
      },
    ],
    [
      "a U that turns on a scanner and a gate, a gate down, crews and rovers",
      {
        stations: (["dock", "scanner", "gate", "gate", "scanner", "dock"] as const).map((variant, i) =>
          station(`q${i}`, { variant, status: i === 3 ? "blocked" : "running" }),
        ),
        rovers: 3,
      },
    ],
    [
      "a U that turns on two docks, with tracked items on them",
      {
        stations: (["machine", "dock", "dock", "machine"] as const).map((variant, i) => station(`r${i}`, { variant })),
        layout: "u",
        items: [1, 1, 1, 1, 2, 2, 2].map((s, k) => ({ id: `w${k}`, at: `r${s}` })),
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
      const parts = (factoryFloor(props).parts.flat(9) as (IsoPart | false)[])
        .flatMap((p) => (p ? [p, ...(p.apart ?? [])] : []))
        .filter((p) => (p.layer ?? 0) === 0);
      const still = parts.filter((p) => !p.travel);
      const movers = parts.filter((p) => p.travel);
      const clash: string[] = [];
      for (let i = 0; i < still.length; i++)
        for (let j = i + 1; j < still.length; j++)
          if (relate(boxOf(still[i]), boxOf(still[j])) === null) clash.push(`${still[i].key} × ${still[j].key}`);
      // a crate standing where a run of crates starts or ends is the one they split off or land on: it shares space
      // with them only there, by design (an arm's stock, a pad's)
      const meets = (m: IsoPart, s: IsoPart) =>
        /-stock$/.test(s.key ?? "") &&
        [0, 0.99999].some((f) => [0, 1, 2].every((k) => Math.abs(m.travel!.pose(f).at[k] - s.at[k]) < 1e-3));
      for (const m of movers)
        for (let f = 0; f < 1; f += 0.01)
          for (const s of still)
            if (relate(poseBox(m, f), boxOf(s)) === null && !meets(m, s))
              clash.push(`${m.key}@${f.toFixed(2)} × ${s.key}`);
      expect([...new Set(clash.map((c) => c.replace(/@[\d.]+/, "")))]).toEqual([]);
    });
});

describe("arms", () => {
  const arm = isoArm({ key: "arm", at: [1.5, 1.5, 0], carrying: "fail" });
  const load = arm.find((p) => p.key === "arm-load")!;
  const bin: IsoPart = { ...isoBox({ key: "bin", at: [0.55, 2.2, 0], size: [0.7, 0.35, 0.75] }) } as IsoPart;

  it("the crate it carries travels, low at the bottom of each dip and high between", () => {
    expect(load.travel).toBeTruthy();
    const z = (f: number) => load.travel!.pose(f).at[2];
    // the pick and place surfaces default to 0.4: the crate rests on them at the bottom of each dip
    expect(z(0.06)).toBeCloseTo(0.4, 2);
    expect(z(0.48)).toBeCloseTo(0.4, 2);
    expect(z(0.3)).toBeGreaterThan(0.6);
    // its box stays under the links, so they are always drawn over it
    const swing = arm.find((p) => p.key === "arm")!;
    for (let f = 0; f < 1; f += 0.01) expect(poseBox(load, f).max[2]).toBeLessThanOrEqual(swing.at[2] + 1e-9);
  });

  it("a bin in front of the pick is drawn over the crate there", () => {
    // just after the pick the crate is low beside the bin, which stands wholly in front of it along y
    expect(relate(poseBox(load, 0.07), boxOf(bin))).toBe(-1);
    const order = drawOrder([...arm, bin]).map((p) => p.key);
    expect(order.filter((k) => k?.startsWith("arm-load")).length).toBeGreaterThan(0);
  });

  it("an idle arm, or one with an empty gripper, has no crate to carry", () => {
    expect(isoArm({ status: "idle", carrying: "fail" }).length).toBe(2);
    expect(isoArm({}).length).toBe(2);
  });

  it("a point it cannot reach for names the prop", () => {
    expect(() => isoArm({ pick: [NaN, 0, 0] })).toThrow("isoArm: `pick` must be three finite numbers");
  });
});

describe("sizes a part cannot draw", () => {
  it("a zone with no area or a scanner too low for its bar names the prop", () => {
    expect(() => isoZone({ size: [0, 0] })).toThrow("isoZone: `size`");
    expect(() => isoZone({ size: [-1, 2] })).toThrow("isoZone: `size`");
    expect(html([isoRack({ count: 2, bays: NaN })])).not.toContain("NaN");
    expect(html([isoRack({ count: NaN })])).not.toContain("NaN");
    expect(() => isoStation({ variant: "scanner", size: [2, 2, 0.6] })).toThrow('for variant "scanner"');
  });

  it("a building, a rack, a crane, a crate or a box it cannot draw throws, naming the part and the prop", () => {
    const cases: [() => unknown, string][] = [
      [() => isoTank({ height: -1 }), "isoTank: `height`"],
      [() => isoTank({ height: NaN }), "isoTank: `height`"],
      [() => isoTank({ radius: 0 }), "isoTank: `radius`"],
      [() => isoTower({ size: [0, 0, 0] }), "isoTower: `size`"],
      [() => isoTower({ size: [1.1, 1.1, 0.5] }), "isoTower: `size`"],
      [() => isoShed({ bays: 0 }), "isoShed: `bays`"],
      [() => isoShed({ size: [0.3, 0.3, 0.2] }), "isoShed: `size`"],
      [() => isoRack({ count: 2, bays: 0 }), "isoRack: `bays`"],
      [() => isoRack({ count: 2, levels: -1 }), "isoRack: `levels`"],
      [() => isoCrane({ span: 3, height: 0.5 }), "isoCrane: `height`"],
      [() => isoCrate({ size: 0 }), "isoCrate: `size`"],
      [() => isoBox({ size: [-1, 1, 1] }), "isoBox: `size`"],
      [() => isoBox({ size: [1, NaN, 1] }), "isoBox: `size`"],
    ];
    for (const [make, message] of cases) expect(make, message).toThrow(message);
    // the smallest of each still draws; a count that is not whole is rounded, and one that is not a number is the default
    for (const make of [
      () => isoTank({ radius: 0.2, height: 0.2 }),
      () => isoTower({ size: [0.4, 0.4, 0.8] }),
      () => isoShed({ size: [0.8, 0.8, 0.4] }),
      () => isoShed({ bays: 2.5 }),
      () => isoRack({ count: 2, levels: 2.5, bays: NaN }),
      () => isoCrane({ span: 3, height: 1.55 }),
      () => isoBox({ size: [1, 1, 0] }),
    ])
      expect(html([make() as IsoChild])).not.toMatch(/NaN|Infinity/);
  });

  it("a scanner's lamps and code stay on their faces, at any unit", () => {
    for (const unit of [12, 24, 40, 80]) {
      const out = html(
        [isoStation({ variant: "scanner", size: [0.6, 0.75, 1.3], status: "failed", code: "QA-01" })],
        unit,
      );
      // each lamp starts and ends inside the 0.45-long beam face
      const lamps = [...out.matchAll(/<rect x="([\d.]+)"[^>]*width="5"/g)].map((m) => Number(m[1]));
      for (const x of lamps) expect(x + 5).toBeLessThanOrEqual(0.45 * unit);
      // a scanner this small has no corner of its pad free for its code: it is left out, never spilt onto the arch
      expect(out).not.toContain("QA-01");
    }
  });

  it("a flat-roofed shed leaves the bay under its chimney without a fan", () => {
    const shed = (chimney: boolean) => isoShed({ size: [2, 1, 0.8], roof: "flat", status: "running", chimney });
    const count = (p: IsoPart) =>
      (toHtml(p.render({ unit: 40, offset: [0, 0, 0], pid: "p" } as never)).match(/iso-spin/g) ?? []).length;
    expect(count(shed(false))).toBe(2);
    expect(count(shed(true))).toBe(1);
  });
});

describe("station codes", () => {
  it("FactoryFloor's arm and scanner stations show their numbers at its default unit", () => {
    const props = factoryFloor({
      stations: [
        { id: "a", label: "A", status: "running" },
        { id: "b", label: "B", status: "running", variant: "arm" },
        { id: "c", label: "C", status: "running", variant: "scanner" },
      ],
    });
    const out = toHtml(isoScene(props, "s"));
    for (const code of ["01", "02", "03"]) expect(out).toContain(`>${code}</text>`);
  });

  it("every station draws its code where it fits: a press's on its low base, a dock's on its pad", () => {
    const one = (variant: "machine" | "press" | "dock", unit: number) =>
      html([isoStation({ variant, code: "B-01", status: "running" })], unit);
    for (const variant of ["machine", "press", "dock"] as const) expect(one(variant, 32)).toContain(">B-01</text>");
    // the press's base is 12.5px tall at the default unit: the code sits on it, not below it
    const y = Number(/<text x="8" y="([\d.]+)"[^>]*>B-01</.exec(one("press", 32))![1]);
    expect(y).toBeLessThanOrEqual(1.3 * 0.3 * 32 - 3 + 1e-9);
    // too small a face: left out
    expect(one("press", 20)).not.toContain(">B-01</text>");
  });
});

describe("FactoryFloor's codes", () => {
  it("are painted on every station or on none: a numbered line never shows gaps", () => {
    const stations: FloorStation[] = (["machine", "press", "arm", "scanner", "gate", "dock"] as const).map(
      (variant, i) => ({ id: `s${i}`, label: variant, status: "running", variant }),
    );
    const codes = (unit: number, layout: "u" | "line") => {
      const out = toHtml(isoScene(factoryFloor({ stations, unit, layout }), "s"));
      return [...out.matchAll(/>(0\d)<\/text>/g)].map((m) => m[1]).sort();
    };
    const seen = new Set<number>();
    for (const layout of ["u", "line"] as const)
      for (const unit of [16, 20, 24, 26, 28, 30, 32, 36, 40, 48]) {
        const n = codes(unit, layout).length;
        expect([0, 6], `${layout} at ${unit}`).toContain(n);
        seen.add(n);
      }
    // and all of them at the default unit
    expect(codes(32, "u")).toEqual(["01", "02", "03", "04", "05", "06"]);
    expect(seen).toEqual(new Set([0, 6]));
  });
});

describe("a scanner's code", () => {
  it("stands clear of its arch's near post at every unit, and shows at FactoryFloor's default", () => {
    // the figures' ink, measured in a browser: 6.5 px a figure, 7.75 px over the baseline, 0.5 in from the start
    const covered = (size: Vec3, code: string, unit: number) => {
      const station = isoStation({ key: "s", at: [0, 0, 0], size, variant: "scanner", status: "running", code });
      let text: VNode | undefined;
      const walk = (n: VNode) => {
        if (n.tag === "text") text = n;
        for (const c of n.children) if (typeof c !== "string") walk(c);
      };
      walk(station.render({ unit, offset: [0, 0, 0], pid: "p" } as never));
      if (!text) return null;
      const post = station.apart!.find((p) => p.key === "s-post-near")!;
      const [ax, py] = post.at,
        [pw, pd] = post.footprint;
      const tx = Number(text.attrs.x),
        ty = Number(text.attrs.y);
      // a point on the pad's top is under the post where the line of sight (1, 1, 1) from it runs through the post
      const under = (u: number, v: number) => {
        const [X, Y] = [u / unit, v / unit];
        const lo = Math.max(ax - X, py - Y, 0),
          hi = Math.min(ax + pw - X, py + pd - Y);
        return lo < hi - 0.2 / unit;
      };
      const right = tx + code.length * 6.5 - 0.25;
      return [
        [tx + 0.5, ty - 7.75],
        [right, ty - 7.75],
        [right, ty],
      ].some(([u, v]) => under(u, v));
    };
    for (const size of [
      [2, 2, 1.3],
      [1.6, 1.6, 1.1],
      [2.4, 2, 1.3],
    ] as Vec3[])
      for (const code of ["QA", "04", "QA-7"])
        for (let unit = 20; unit <= 64; unit += 1)
          expect(covered(size, code, unit), `${size} ${code} ${unit}`).not.toBe(true);
    expect(covered([2, 2, 1.3], "04", 32)).toBe(false);
  });
});

describe("round four", () => {
  it("FactoryFloor draws whole rovers on a floor that holds them, and none for a count that is not a number", () => {
    const stations = [0, 1, 2].map((i) => ({ id: `s${i}`, label: `S${i}`, status: "running" as const }));
    expect(toHtml(isoScene(factoryFloor({ stations, rovers: NaN }), "s"))).not.toContain("NaN");
    for (const rovers of [1.5, 2.5]) {
      const props = factoryFloor({ stations, rovers });
      const carts = props.parts.flat(4).filter((p) => p && (p as IsoPart).key?.startsWith("rover")) as IsoPart[];
      expect(carts.length).toBe(Math.floor(rovers));
      for (const c of carts) expect(c.at[1] + c.footprint[1]).toBeLessThanOrEqual(props.extent[1]);
    }
  });

  it("a crane's load clears a belt's crates and a stack of 8 under it", () => {
    const trolley = isoCrane({ at: [0, 0, 0], span: 5, status: "running", carrying: "warn", key: "c" }).find(
      (p) => p.key === "c-trolley",
    )!;
    expect(trolley.at[2]).toBeGreaterThanOrEqual(0.85 - 1e-9);
    expect(isoStack({ count: 8 }).height!).toBeLessThan(0.85);
    const belt = isoConveyor({
      points: [
        [2, 0, 0],
        [2, 3, 0],
      ],
      items: 2,
    });
    for (const crate of belt.slice(1)) expect(crate.at[2] + crate.height!).toBeLessThan(0.85);
  });

  it("an entry turning on or off renames no other part", () => {
    const keys = (on: boolean) =>
      isoScene(
        {
          extent: [6, 6, 3],
          label: "x",
          parts: [
            isoBox({ at: [0, 0, 0], size: [1, 1, 1] }),
            on && isoStack({ at: [3, 3, 0], count: 3 }),
            isoStation({ at: [2, 0, 0], status: "running" }),
            isoCrate({ at: [5, 5, 0] }),
          ],
        },
        "s",
      )
        .children.filter((c): c is VNode => typeof c !== "string" && c.tag === "g")
        .map((c) => c.key);
    const off = keys(false),
      on = keys(true);
    expect(on.filter((k) => !off.includes(k))).toHaveLength(1);
    for (const k of off) expect(on).toContain(k);
  });

  it("a group without a size is sorted by the box round its parts", () => {
    const machine = isoGroup({ at: [1, 1, 0], key: "m" }, [isoBox({ size: [2, 2, 1.2] })]);
    expect(machine.at).toEqual([1, 1, 0]);
    expect(machine.footprint).toEqual([2, 2]);
    expect(machine.height).toBeCloseTo(1.2);
    const order = drawOrder([machine, isoCrate({ at: [2.2, 0.4, 0], key: "behind" })]).map((p) => p.key);
    expect(order).toEqual(["behind", "m"]);
  });

  it("a part of your own draws in its group's place: the draw helpers add the group's offset", () => {
    const mine: IsoPart = {
      at: [0, 0, 0],
      footprint: [1, 1],
      height: 1,
      layer: 0,
      render: (ctx) => drawBox(ctx, { at: [0, 0, 0], size: [1, 1, 1] }),
    };
    const alone = html([isoBox({ at: [2, 2, 0], size: [1, 1, 1] })]);
    const grouped = html([isoGroup({ at: [2, 2, 0] }, [mine])]);
    const pts = (m: string) => [...m.matchAll(/points="([^"]+)"/g)].map((x) => x[1]);
    expect(pts(grouped)).toEqual(pts(alone));
  });
});

describe("a belt's status", () => {
  it("moves a belt only while its status is active, running by default", () => {
    const animations = (status?: Status) => [
      ...html([isoConveyor({ length: 3, status })]).matchAll(/animation: ?([^;"]+)/g),
    ];
    for (const status of [undefined, "running"] as const) {
      expect(animations(status).length).toBeGreaterThan(0);
      for (const [, a] of animations(status)) expect(a).not.toMatch(/paused/);
    }
    for (const status of ["idle", "queued", "blocked", "failed", "done"] as const)
      for (const [, a] of animations(status)) expect(a).toMatch(/paused/);
  });

  it("FactoryFloor stops the belt into a station that is not running, and names its scene with `label`", () => {
    const stations: FloorStation[] = [
      { id: "a", label: "A", status: "running" },
      { id: "b", label: "B", status: "blocked" },
    ];
    const floor = factoryFloor({ stations, label: "Line 3" });
    expect(floor.label).toBe("Line 3");
    expect(factoryFloor({ stations }).label).toMatch(/^Factory floor\. /);
    expect(html(floor.parts)).toMatch(/iso-travel [\d.]+s linear infinite paused/);
  });
});

describe("round five", () => {
  it("a stopped bent belt holds its crates where they are, as a straight one does", () => {
    const belt = (status: Status) =>
      isoConveyor({
        points: [
          [0, 0, 0],
          [3, 0, 0],
          [3, 2, 0],
        ],
        status,
      });
    const crates = belt("idle").filter((p) => p.travel);
    expect(crates.length).toBeGreaterThan(0);
    for (const c of crates) expect(c.travel!.clock).toBeDefined();
    const out = html([belt("blocked")]);
    for (const m of out.matchAll(/animation: ?([^;"]+)/g)) expect(m[1]).toMatch(/paused/);
    expect(html([belt("running")])).not.toMatch(/iso-route[^;"]*paused/);
  });

  it("FactoryFloor's crew stands clear of its stations' codes", () => {
    const stations = [0, 1, 2].map((i) => ({ id: `s${i}`, label: `S${i}`, status: "running" as const, agents: 3 }));
    const parts = factoryFloor({ stations }).parts.flat(4) as IsoPart[];
    const machines = parts.filter((p) => p && /^s\d$/.test(p.key ?? ""));
    for (const m of machines) {
      const crew = parts.filter((p) => p && p.key?.startsWith(`${m.key}-agent`));
      // the code runs from 8px to 8 + 2 × 6.7px along the face at unit 32; an agent in front, 0.5 to the left of it
      for (const a of crew) expect(a.at[0] - 0.5).toBeGreaterThanOrEqual(m.at[0] + (8 + 2 * 6.7) / 32);
    }
  });

  it("a tower starts its windows under its code", () => {
    for (const unit of [24, 26, 28, 32]) {
      const out = html([isoTower({ at: [0, 0, 0], code: "CT", status: "running" })], unit);
      expect(out).toContain(">CT</text>");
      const tops = [...out.matchAll(/<rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="[\d.]+"/g)].map((m) =>
        Number(m[1]),
      );
      expect(Math.min(...tops)).toBeGreaterThanOrEqual(19);
    }
  });
});

describe("round six", () => {
  it("a building's code is painted only where it fits, clear of the wall's edge and of a shed's door", () => {
    const text = (out: string) => [...out.matchAll(/>([\w-]+)<\/text>/g)].map((m) => m[1]);
    // a default tower is 1.1 wide: 35px at unit 32, room for four characters
    expect(text(html([isoTower({ at: [0, 0, 0], code: "CTL-1" })], 32))).toEqual([]);
    expect(text(html([isoTower({ at: [0, 0, 0], code: "CTL" })], 32))).toEqual(["CTL"]);
    expect(text(html([isoTower({ at: [0, 0, 0], code: "OPS" })], 24))).toEqual([]);
    // the door of a default shed reaches the code's line at unit 24: the code must end before it
    expect(text(html([isoShed({ at: [0, 0, 0], code: "HALL-2" })], 24))).toEqual([]);
    expect(text(html([isoShed({ at: [0, 0, 0], code: "H2" })], 24))).toEqual(["H2"]);
    expect(text(html([isoShed({ at: [0, 0, 0], code: "HALL-2" })], 40))).toEqual(["HALL-2"]);
    // a wall too low for the text
    expect(text(html([isoShed({ at: [0, 0, 0], size: [1.5, 1.5, 0.6], code: "H2" })], 24))).toEqual([]);
  });
});

describe("round eight: FactoryFloor", () => {
  const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
  const line = (n: number, extra: Partial<FloorStation> = {}): FloorStation[] =>
    ids.slice(0, n).map((id) => ({ id, label: `Station ${id}`, status: "running", ...extra }));
  const flat = (props: Parameters<typeof factoryFloor>[0]) =>
    (factoryFloor(props).parts.flat(9) as (IsoPart | false)[]).flatMap((p) => (p ? [p, ...(p.apart ?? [])] : []));
  /** The rework loop's points on the floor, read back from its drawing. */
  const loopPoints = (parts: IsoPart[]): [number, number][] => {
    const pipe = parts.find((p) => p.key === "rework")!;
    const d = /d="([^"]+)"/.exec(toHtml(pipe.render({ unit: 100, pid: "s", offset: [0, 0, 0] })))![1];
    const [c, s] = project([1, 0, 0], 100);
    return [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => {
      const [sx, sy] = [Number(m[1]) / c, Number(m[2]) / s];
      return [(sx + sy) / 2, (sy - sx) / 2];
    });
  };
  /** Whether the run from a to b (along x or along y) passes through the inside of a part's footprint. */
  const through = (a: [number, number], b: [number, number], p: IsoPart) => {
    const [x0, y0] = [p.at[0] + 0.02, p.at[1] + 0.02];
    const [x1, y1] = [p.at[0] + p.footprint[0] - 0.02, p.at[1] + p.footprint[1] - 0.02];
    const [lx, hx] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
    const [ly, hy] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
    return lx < x1 && hx > x0 && ly < y1 && hy > y0;
  };

  it("in a line, the rework loop runs on the floor, in front of the piles and crews, clear of the edge", () => {
    for (const rovers of [0, 1, 2, 3])
      for (const crowd of [{}, { agents: 3, queue: 7 }]) {
        const props = { stations: line(4, crowd), layout: "line" as const, rovers, rework: { from: "c", to: "a" } };
        const parts = flat(props);
        const pts = loopPoints(parts);
        const depth = factoryFloor(props).extent[1];
        // what stands in front of the stations: the piles and the crews
        const front = Math.max(
          ...parts.filter((p) => /-(queue|agent\d)$/.test(p.key ?? "")).map((p) => p.at[1] + p.footprint[1]),
          3.2,
        );
        for (const [, y] of pts) expect(y, `${rovers} rovers`).toBeLessThanOrEqual(depth - 0.5);
        for (const [, y] of pts.slice(1, -1)) expect(y, `${rovers} rovers`).toBeGreaterThan(front);
      }
  });

  it("the rework loop leaves its station visibly and never runs under a belt or a machine, for every pair", () => {
    for (const layout of ["line", "u"] as const)
      for (const n of [3, 5, 6, 7, 8])
        for (let from = 1; from < n; from++)
          for (let to = 0; to < from; to++) {
            const name = `${layout}, ${n} stations, ${ids[from]} to ${ids[to]}`;
            const parts = flat({ stations: line(n), layout, rework: { from: ids[from], to: ids[to] } });
            const pts = loopPoints(parts);
            const solid = parts.filter((p) => ids.includes(p.key ?? "") || /-belt$/.test(p.key ?? ""));
            for (let k = 1; k < pts.length; k++)
              for (const p of solid) expect(through(pts[k - 1], pts[k], p), `${name}: ${p.key}`).toBe(false);
            // it starts on the edge of the station it leaves
            const own = parts.find((p) => p.key === ids[from])!;
            const [x, y] = pts[0];
            const onEdge =
              x >= own.at[0] - 1e-3 &&
              x <= own.at[0] + 2 + 1e-3 &&
              y >= own.at[1] - 1e-3 &&
              y <= own.at[1] + 2 + 1e-3 &&
              [x - own.at[0], own.at[0] + 2 - x, y - own.at[1], own.at[1] + 2 - y].some((e) => Math.abs(e) < 1e-2);
            expect(onEdge, name).toBe(true);
          }
  });

  it("with tracked items, the summary counts the items at each station rather than the queues", () => {
    const stations = line(3).map((s, i) => ({ ...s, queue: i === 1 ? 3 : undefined }));
    expect(factoryFloor({ stations }).label).toContain("Station b running, 3 queued");
    const items = [
      { id: "1", at: "b" },
      { id: "2", at: "c" },
      { id: "3", at: "c" },
    ];
    const label = factoryFloor({ stations, items }).label;
    expect(label).toBe("Factory floor. Station a running; Station b running, 1 item; Station c running, 2 items.");
  });

  it("stations' labels come in line order, and a nearer label still draws over a farther one it overlaps", () => {
    for (const layout of ["line", "u"] as const)
      for (const n of [4, 6, 8])
        for (const unit of [24, 32, 48]) {
          const name = `${layout}, ${n} stations at ${unit}`;
          const props = factoryFloor({ stations: line(n), layout, unit, selectable: true });
          const out = toHtml(isoScene(props, "f"));
          const met = [
            ...out.matchAll(/data-select="([a-h])"[^>]*role="button"|role="button"[^>]*data-select="([a-h])"/g),
          ];
          expect(
            met.map((m) => m[1] ?? m[2]),
            name,
          ).toEqual(ids.slice(0, n));
          const labels = drawOrder(props.parts).filter((p) => p.layer === 1);
          const ctx = { unit, pid: "f", offset: [0, 0, 0] as Vec3 };
          const boxes = labels.map((p) => p.screen!(ctx));
          for (let i = 0; i < labels.length; i++)
            for (let j = i + 1; j < labels.length; j++) {
              const [a, b] = [boxes[i], boxes[j]];
              if (a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]) {
                const near = (p: IsoPart) => p.at[0] + p.at[1];
                expect(near(labels[j]), `${name}: ${labels[i].key} under ${labels[j].key}`).toBeGreaterThanOrEqual(
                  near(labels[i]),
                );
              }
            }
        }
  });

  it("in a line, the rovers keep clear of the floor's title", () => {
    for (const title of ["CI/CD", "Production line"])
      for (const unit of [24, 32, 48])
        for (const rovers of [1, 2, 3])
          for (const status of ["running", "idle"] as const) {
            const name = `${title} at ${unit}, ${rovers} rovers, ${status}`;
            const props = factoryFloor({ stations: line(4, { status }), layout: "line", unit, rovers, title });
            const depth = props.extent[1];
            // the title: 11px type painted 10px in from the near-left corner
            const corners = (pts: Vec3[]) => pts.map((p) => project(p, unit));
            const bbox = (pts: [number, number][]) => [
              Math.min(...pts.map((p) => p[0])),
              Math.min(...pts.map((p) => p[1])),
              Math.max(...pts.map((p) => p[0])),
              Math.max(...pts.map((p) => p[1])),
            ];
            const [tx0, tx1] = [10 / unit, (10 + title.length * 6.9) / unit];
            const [ty0, ty1] = [depth - 21 / unit, depth - 10 / unit];
            const text = bbox(
              corners([
                [tx0, ty0, 0],
                [tx1, ty0, 0],
                [tx0, ty1, 0],
                [tx1, ty1, 0],
              ]),
            );
            const carts = (props.parts.flat(9) as IsoPart[]).filter((p) => p && /^rover\d$/.test(p.key ?? ""));
            expect(carts.length).toBe(rovers);
            for (const cart of carts)
              for (let f = 0; f < 1; f += 0.02) {
                const { at, size } = cart.travel
                  ? cart.travel.pose(f)
                  : { at: cart.at, size: [...cart.footprint, 0.5] };
                const box = bbox(
                  corners(
                    [0, 1].flatMap((i) =>
                      [0, 1].flatMap((j) =>
                        [0, 1].map((k): Vec3 => [at[0] + i * size[0], at[1] + j * size[1], at[2] + k * size[2]]),
                      ),
                    ),
                  ),
                );
                const overlap = box[0] < text[2] && text[0] < box[2] && box[1] < text[3] && text[1] < box[3];
                expect(overlap, name).toBe(false);
              }
          }
  });

  it("a dock in the front row has its label stand behind the code painted at its near edge", () => {
    const stations = line(6).map((s, i) => (i === 5 ? { ...s, variant: "dock" as const } : s));
    for (const unit of [24, 32, 48, 64]) {
      const parts = flat({ stations, layout: "u", unit });
      const dock = parts.find((p) => p.key === "f")!;
      const label = parts.find((p) => p.key === "f-label")!;
      // the code's type stands 5 to 13px in from the near edge
      expect(label.at[1]).toBeLessThanOrEqual(dock.at[1] + 2 - 15 / unit);
      expect(label.at[1]).toBeGreaterThan(dock.at[1] + 1);
    }
  });

  it("a running arm station carries a signal crate; with tracked items, FactoryFloor's carries none", () => {
    // the parts' own markup, without the scene's textures (which name every tone)
    const drawn = (parts: IsoChild[]) =>
      (parts.flat(9) as IsoPart[])
        .flatMap((p) => [p, ...(p.apart ?? [])])
        .map((p) => toHtml(p.render({ unit: 32, pid: "s", offset: [0, 0, 0] })))
        .join("");
    const arm = drawn([isoStation({ variant: "arm", status: "running", key: "s", at: [1, 1, 0] })]);
    expect(arm).toContain("var(--color-signal)");
    expect(arm).toContain("iso-wait");
    const stations: FloorStation[] = [
      { id: "a", label: "A", status: "running" },
      { id: "b", label: "B", status: "running", variant: "arm" },
      { id: "c", label: "C", status: "running" },
    ];
    const armParts = (items?: { id: string; at: string }[]) =>
      flat({ stations, items }).filter((p) => p.key === "b" || p.key?.startsWith("b-arm"));
    // without items it hands the belts' crates along; with them, its gripper is empty: no crate waits on its pick
    // or rides in its gripper that is not an item the floor counts
    expect(armParts().some((p) => p.key === "b-arm-load")).toBe(true);
    const tracked = armParts([{ id: "1", at: "a" }]);
    expect(tracked.some((p) => p.key === "b-arm")).toBe(true);
    expect(tracked.some((p) => p.key === "b-arm-load")).toBe(false);
    expect(drawn(tracked)).not.toMatch(/iso-wait|iso-grip/);
  });
});

describe("round eight: tracked crates show their status by more than colour", () => {
  const STATUSES = ["running", "queued", "failed", "blocked", "done", "idle"] as const;
  const crate = (status: (typeof STATUSES)[number], highlight = false) => {
    const lane = isoLane({ at: [0, 0, 0], size: [2, 1], crates: [{ id: "c", at: [0.5, 0.3, 0], status, highlight }] });
    return toHtml(lane.render({ unit: 32, pid: "s", offset: [0, 0, 0] }));
  };
  const textures = (out: string) => [...out.matchAll(/url\(#s-(hatch|dense|cross|dots)-\w+\)/g)].map((m) => m[1]);
  it("textures keep their meaning: hatch only while running, dots while queued, cross when failed", () => {
    expect(new Set(textures(crate("running")))).toEqual(new Set(["hatch"]));
    expect(new Set(textures(crate("queued")))).toEqual(new Set(["dots"]));
    expect(new Set(textures(crate("failed")))).toEqual(new Set(["cross"]));
    for (const status of ["blocked", "done", "idle"] as const) expect(textures(crate(status)), status).toEqual([]);
    // the followed item keeps its status texture under its signal
    expect(textures(crate("failed", true))).toContain("cross");
  });
  it("blocked, done and idle crates carry their status glyph, each a different shape", () => {
    const glyphs = ["blocked", "done", "idle"].map(
      (s) => /<g transform="translate[^"]*scale[^>]*>(.*?)<\/g>/.exec(crate(s as never))![1],
    );
    expect(new Set(glyphs).size).toBe(3);
    for (const status of ["running", "queued", "failed"] as const) expect(crate(status)).not.toMatch(/scale\(/);
  });
});
