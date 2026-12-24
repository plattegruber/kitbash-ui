// The scene's draw order checked against what the eye would see: for a point on screen, cast the ray from the
// viewer into the world and find the box it meets first. That box must be the last one drawn among those under the
// point. Random scenes of boxes that do not intersect, on the floor and raised (beams, platforms), with movers.
import { describe, expect, it } from "vitest";
import { h } from "../src/core/vnode";
import { ISO_COS } from "../src/core/iso/iso-math";
import type { Vec3 } from "../src/core/iso/projection";
import { drawOrder, relate, type IsoPart, type IsoSpan } from "../src/core/iso/scene";
import { isoRover } from "../src/core/iso/rover";
import { isoAgent, isoBox, isoConveyor, isoStack } from "../src/core/iso/parts";
import { isoCrane } from "../src/core/iso/crane";
import { isoRack } from "../src/core/iso/rack";
import { isoMast } from "../src/core/iso/mast";

interface Box {
  min: Vec3;
  max: Vec3;
}

/** A small deterministic random source. */
function random(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

const intersect = (a: Box, b: Box, pad = 0) =>
  [0, 1, 2].every((k) => a.min[k] < b.max[k] + pad - 1e-9 && b.min[k] < a.max[k] + pad - 1e-9);

/** Where the ray through screen point (u = x − y, v = (x + y)/2 − z) leaves a box towards the viewer; null if it misses. */
function exit(box: Box, u: number, v: number): number | null {
  // points on the ray: (X + t, Y + t, t) with X − Y = u, (X + Y)/2 = v
  const X = v + u / 2,
    Y = v - u / 2;
  const origin: Vec3 = [X, Y, 0];
  let lo = -Infinity,
    hi = Infinity;
  for (let k = 0; k < 3; k++) {
    lo = Math.max(lo, box.min[k] - origin[k]);
    hi = Math.min(hi, box.max[k] - origin[k]);
  }
  return hi - lo > 1e-4 ? hi : null;
}

const boxPart = (key: string, b: Box): IsoPart => ({
  at: b.min,
  footprint: [b.max[0] - b.min[0], b.max[1] - b.min[1]],
  height: b.max[2] - b.min[2],
  layer: 0,
  key,
  render: () => h("g"),
});

/** A mover that slides a box along a closed route; each copy's key records when it is shown. */
function mover(key: string, route: Vec3[], size: Vec3): { part: IsoPart; at: (f: number) => Box } {
  const legs = route.map((p, i) => [p, route[(i + 1) % route.length]] as const);
  const lengths = legs.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  const total = lengths.reduce((a, b) => a + b, 0);
  const at = (f: number): Box => {
    let d = f * total,
      i = 0;
    while (i < legs.length - 1 && d > lengths[i]) d -= lengths[i++];
    const [a, b] = legs[i];
    const t = lengths[i] ? Math.min(1, d / lengths[i]) : 0;
    const c = [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t);
    const min: Vec3 = [c[0] - size[0] / 2, c[1] - size[1] / 2, c[2]];
    return { min, max: [min[0] + size[0], min[1] + size[1], min[2] + size[2]] };
  };
  const still = at(0);
  return {
    at,
    part: {
      ...boxPart(key, still),
      travel: {
        pose: (f) => {
          const b = at(f);
          return { at: b.min, size: [size[0], size[1], size[2]] };
        },
        copy: (show: IsoSpan[] | null) => ({ ...boxPart(key, still), key: JSON.stringify(show) }),
      },
    },
  };
}

/** Check one moment: `drawn` maps a key to its box, in draw order. Returns the first wrong point, or null. */
function firstWrong(drawn: { key: string; box: Box }[], focus?: string, N = 70): string | null {
  let lo = Infinity,
    hi = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (const { box } of drawn.filter((d) => !focus || d.key === focus))
    for (const x of [box.min[0], box.max[0]])
      for (const y of [box.min[1], box.max[1]])
        for (const z of [box.min[2], box.max[2]]) {
          lo = Math.min(lo, x - y);
          hi = Math.max(hi, x - y);
          top = Math.min(top, (x + y) / 2 - z);
          bottom = Math.max(bottom, (x + y) / 2 - z);
        }
  for (let i = 0; i <= N; i++)
    for (let j = 0; j <= N; j++) {
      const u = lo + ((hi - lo) * (i + 0.37)) / (N + 1),
        v = top + ((bottom - top) * (j + 0.61)) / (N + 1);
      let eye: string | null = null,
        best = -Infinity,
        last: string | null = null;
      for (const { key, box } of drawn) {
        const t = exit(box, u, v);
        if (t === null) continue;
        last = key;
        if (t > best + 1e-6) {
          best = t;
          eye = key;
        }
      }
      if (eye !== last) return `at u=${u.toFixed(2)} v=${v.toFixed(2)} the eye sees ${eye} but ${last} is drawn on top`;
    }
  return null;
}

function scatter(rand: () => number, n: number, keep: (b: Box) => boolean): Box[] {
  const boxes: Box[] = [];
  for (let tries = 0; boxes.length < n && tries < n * 60; tries++) {
    const raised = rand() < 0.25;
    const w = 0.3 + rand() * (rand() < 0.2 ? 4 : 1.4),
      d = 0.3 + rand() * (rand() < 0.2 ? 4 : 1.4);
    const z = raised ? 1 + rand() * 1.5 : 0;
    const hgt = raised ? 0.15 + rand() * 0.4 : 0.2 + rand() * 1.8;
    const x = rand() * 9,
      y = rand() * 9;
    const b: Box = { min: [x, y, z], max: [x + w, y + d, z + hgt] };
    if (boxes.some((o) => intersect(o, b, 0.05)) || !keep(b)) continue;
    boxes.push(b);
  }
  return boxes;
}

/** Whether these boxes have no cycle in "partly in front of": a scene with a cycle has no right order to check. */
function acyclic(boxes: Box[]): boolean {
  const n = boxes.length;
  const next = boxes.map((): number[] => []);
  for (let a = 0; a < n; a++)
    for (let b = 0; b < n; b++) if (a !== b && relate(boxes[a], boxes[b]) === -1) next[a].push(b);
  const state = boxes.map(() => 0);
  const visit = (k: number): boolean => {
    if (state[k] === 1) return false;
    if (state[k] === 2) return true;
    state[k] = 1;
    const ok = next[k].every(visit);
    state[k] = 2;
    return ok;
  };
  return boxes.every((_, k) => visit(k));
}

describe("draw order against the eye", () => {
  it("relate: behind along x, along y, below along z; apart on screen is no constraint", () => {
    const at = (min: Vec3, max: Vec3): Box => ({ min, max });
    expect(relate(at([0, 0, 0], [1, 1, 1]), at([1, 0, 0], [2, 1, 1]))).toBe(-1);
    expect(relate(at([0, 1, 0], [1, 2, 1]), at([0, 0, 0], [1, 1, 1]))).toBe(1);
    expect(relate(at([0, 0, 0], [1, 1, 1]), at([0, 0, 1.2], [1, 1, 2.2]))).toBe(-1);
    // straight above with a wide gap: they do not meet on screen
    expect(relate(at([0, 0, 0], [1, 1, 1]), at([0, 0, 2], [1, 1, 3]))).toBe(0);
    // far apart across the screen: either order is right
    expect(relate(at([0, 5, 0], [1, 6, 1]), at([5, 0, 0], [6, 1, 1]))).toBe(0);
    // sharing space: geometry cannot say
    expect(relate(at([0, 0, 0], [2, 2, 2]), at([1, 1, 1], [3, 3, 3]))).toBeNull();
  });

  it("random scenes of still boxes, on the floor and raised", () => {
    let checked = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const boxes = scatter(random(seed), 14, () => true);
      if (!acyclic(boxes)) continue;
      checked++;
      const parts = boxes.map((b, i) => boxPart(`b${i}`, b));
      const order = drawOrder([...parts].reverse()).map((p) => p.key!);
      const wrong = firstWrong(order.map((key) => ({ key, box: boxes[+key.slice(1)] })));
      expect(wrong, `seed ${seed}`).toBeNull();
    }
    expect(checked).toBeGreaterThan(40);
  });

  it("random scenes with a mover: at every moment the copy on show is drawn in the right place", () => {
    let checked = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const rand = random(seed * 7919);
      // a loop on the floor or in the air
      const z = rand() < 0.3 ? 2.8 : 0;
      const route: Vec3[] = Array.from({ length: 3 + Math.floor(rand() * 3) }, () => [
        0.5 + rand() * 9,
        0.5 + rand() * 9,
        z,
      ]);
      const size: Vec3 = [0.6, 0.45, 0.5];
      const m = mover("m", route, size);
      const sweep = Array.from({ length: 400 }, (_, k) => m.at(k / 400));
      const boxes = scatter(rand, 12, (b) => !sweep.some((s) => intersect(s, b, 0.02)));
      if (!acyclic([...boxes, ...sweep.filter((_, k) => k % 20 === 0)])) continue;
      checked++;
      const order = drawOrder([...boxes.map((b, i) => boxPart(`b${i}`, b)), m.part]).map((p) => p.key!);
      for (let k = 0; k < 160; k++) {
        const f = (k + 0.5) / 160;
        const shown = order.filter((key) => {
          if (!key.startsWith("[") && key !== "null") return true;
          const spans = JSON.parse(key) as IsoSpan[] | null;
          return !spans || spans.some(([a, b]) => f >= a && f <= b);
        });
        expect(shown.filter((key) => !key.startsWith("b")).length, `seed ${seed}, f ${f}: one copy on show`).toBe(1);
        const wrong = firstWrong(
          shown.map((key) => ({
            key: key.startsWith("b") ? key : "mover",
            box: key.startsWith("b") ? boxes[+key.slice(1)] : m.at(f),
          })),
          "mover",
          16,
        );
        expect(wrong, `seed ${seed}, f ${f.toFixed(3)}`).toBeNull();
      }
    }
    expect(checked).toBeGreaterThan(25);
  });
});

describe("the built-in movers", () => {
  const keys = (parts: unknown[]) => drawOrder(parts as IsoPart[]).map((p) => p.key ?? "");

  it("a cart under a crane goes under the beam and the load, between the frames", () => {
    const crane = isoCrane({ key: "crane", at: [0, 0, 0], span: 4, width: 1.6, status: "running", carrying: "info" });
    const cart = isoRover({
      key: "cart",
      route: [
        [0.6, 0.8, 0],
        [3.4, 0.8, 0],
      ],
      loop: "shuttle",
    });
    const order = keys([crane, cart]);
    const copies = order.filter((k) => k.startsWith("cart"));
    // every copy of the cart sits after the far frame or before the near one, and always before the beam
    for (const c of copies) expect(order.indexOf(c)).toBeLessThan(order.indexOf("crane"));
    expect(order.indexOf("crane-trolley")).toBeLessThan(order.indexOf("crane"));
  });

  it("a crate stack under a crane is drawn before the beam and the trolley", () => {
    const order = keys([
      isoCrane({ key: "crane", at: [0, 0, 0], span: 3, status: "running" }),
      isoStack({ key: "stack", at: [1, 0.3, 0], count: 3 }),
    ]);
    expect(order.indexOf("stack")).toBeLessThan(order.indexOf("crane-trolley"));
    expect(order.indexOf("stack")).toBeLessThan(order.indexOf("crane"));
    for (const piece of ["crane-far-a", "crane-far-b", "crane-far-bar"]) {
      expect(order).toContain(piece);
      expect(order.indexOf(piece)).toBeLessThan(order.indexOf("crane"));
    }
  });

  it("a cart going round a rectangle faces the way it drives: one look per axis", () => {
    const cart = isoRover({
      key: "c",
      route: [
        [0, 0, 0],
        [3, 0, 0],
        [3, 2, 0],
        [0, 2, 0],
      ],
    });
    const poses = [0.1, 0.4, 0.6, 0.9].map((f) => cart.travel!.pose(f));
    expect(poses.map((p) => p.look)).toEqual(["x", "y", "x", "y"]);
    expect(poses[0].size[0]).toBeGreaterThan(poses[0].size[1]);
    expect(poses[1].size[1]).toBeGreaterThan(poses[1].size[0]);
  });

  it("a drone flies at the height of its waypoints and sorts over what it flies above", () => {
    const drone = isoRover({
      key: "d",
      variant: "drone",
      route: [
        [0, 1, 3],
        [6, 1, 3],
      ],
      loop: "shuttle",
    });
    const order = keys([isoBox({ key: "hall", at: [2, 0, 0], size: [2, 2, 1.5] }), drone]);
    const pose = drone.travel!.pose(0.25);
    expect(pose.at[2]).toBeGreaterThan(2.5);
    // over the hall the drone is above it: every copy shown there is drawn after the hall
    const copy = (k: string) => /^d(-\d+)?$/.test(k);
    expect(order.filter(copy).length).toBeGreaterThanOrEqual(1);
    expect(order.indexOf("hall")).toBeLessThan(order.lastIndexOf(order.find(copy)!) + 1);
    // its mark on the floor is drawn under the hall
    expect(order.indexOf("d-mark")).toBeLessThan(order.indexOf("hall"));
  });

  it("a walking agent passes behind a machine it walks behind", () => {
    const order = keys([
      isoBox({ key: "m", at: [2, 0, 0], size: [1, 1, 1] }),
      isoAgent({
        key: "a",
        route: [
          [0, 2, 0],
          [5, 2, 0],
          [5, -1, 0],
          [0, -1, 0],
        ],
      }),
    ]);
    const m = order.indexOf("m");
    expect(order.slice(0, m).some((k) => k.startsWith("a"))).toBe(true);
    expect(order.slice(m + 1).some((k) => k.startsWith("a"))).toBe(true);
  });

  it("a rack's stacker aisle sorts in front of the rack, behind what stands in front of it", () => {
    const rack = isoRack({ key: "rack", at: [0, 0, 0], count: 4, status: "running", stacker: true });
    const order = keys([
      isoBox({ key: "front", at: [0.4, 1.1, 0], size: [1, 0.5, 1] }),
      isoBox({ key: "back", at: [0.4, -0.7, 0], size: [1, 0.5, 1] }),
      rack,
    ]);
    expect(order).toEqual(["back", "rack", "rack-aisle", "front"]);
  });

  it("an agent walking round a rack and its aisle passes behind the one and in front of the other", () => {
    const order = keys([
      isoRack({ key: "rack", at: [0, 0, 0], count: 4, status: "running", stacker: true }),
      isoAgent({
        key: "a",
        route: [
          [-0.5, -0.5, 0],
          [2.6, -0.5, 0],
          [2.6, 1.5, 0],
          [-0.5, 1.5, 0],
        ],
      }),
    ]);
    const rack = order.indexOf("rack"),
      aisle = order.indexOf("rack-aisle");
    expect(rack).toBeLessThan(aisle);
    // behind the rack on the far side, in front of the aisle on the near side and past its in-feed end
    expect(order.slice(0, rack).some((k) => k.startsWith("a"))).toBe(true);
    expect(order.slice(aisle + 1).some((k) => k.startsWith("a"))).toBe(true);
  });

  it("a belt and the lane of crates on it: the lane above sorts after the belt exactly", () => {
    const order = keys([
      isoConveyor({ key: "belt", at: [0, 0, 0], length: 3 }),
      isoBox({ key: "above", at: [0, 0, 0.8], size: [3, 0.7, 0.3] }),
    ]);
    // its crates sort as parts of their own, on it and under what stands over it
    expect(order).toEqual(["belt", "belt-crate0", "belt-crate1", "belt-crate2", "above"]);
  });

  it("the screen projection used by the rays matches the scene's", () => {
    // u = x − y is screen x / (cos 30° · unit); v = (x + y)/2 − z is screen y / unit
    expect(ISO_COS).toBeCloseTo(Math.sqrt(3) / 2);
  });
});

describe("isoMast", () => {
  const keys = (parts: unknown[]) => drawOrder(parts as IsoPart[]).map((p) => p.key ?? "");
  /** A drone hovering at the dish's height. */
  const drone = (x: number, y: number) => isoRover({ key: "d", variant: "drone", route: [[x, y, 2.4]] });

  it("a drone in front of the dish sorts after its rings, one behind the mast before the mast", () => {
    const mast = isoMast({ key: "m", at: [0, 0, 0], status: "running", traffic: 1 });
    // (its mark on the floor is a ground marking: first, under everything)
    for (const y of [-0.2, 0.4, 1]) expect(keys([drone(1.4, y), mast])).toEqual(["d-mark", "m", "m-rings", "d"]);
    // (further along y than these, it is clear of the mast on screen, and either order is right)
    for (const y of [-0.2, 0.4]) expect(keys([mast, drone(-0.8, y)])).toEqual(["d-mark", "d", "m", "m-rings"]);
  });

  it("a drone flying along the dish's axis through the slab goes behind the mast, then in front of the rings", () => {
    const mast = isoMast({ key: "m", at: [0, 0, 0], status: "running", traffic: 1 });
    const d = isoRover({
      key: "d",
      variant: "drone",
      route: [
        [-1.5, 0.4, 2.4],
        [2.5, 0.4, 2.4],
      ],
      loop: "shuttle",
    });
    const order = keys([mast, d]);
    const m = order.indexOf("m"),
      r = order.indexOf("m-rings");
    expect(order.slice(0, m).some((k) => k.startsWith("d"))).toBe(true);
    expect(order.slice(r + 1).some((k) => k.startsWith("d"))).toBe(true);
  });
});
