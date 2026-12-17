// What stands on the floor under what is up in the air: a drone's mark, a lifted belt's legs, an overhead pipe.
import { describe, expect, it } from "vitest";
import { toHtml, type VNode } from "../src/core/vnode";
import { isoBox, isoConveyor, isoPipe } from "../src/core/iso/parts";
import { routeMotion } from "../src/core/iso/route";
import { isoRover } from "../src/core/iso/rover";
import { drawOrder, relate, type IsoBox, type IsoPart } from "../src/core/iso/scene";
import type { Vec3 } from "../src/core/iso/projection";

const ctx = { unit: 32, pid: "s", offset: [0, 0, 0] as Vec3 };
const boxOf = (p: IsoPart): IsoBox => ({
  min: p.at,
  max: [p.at[0] + p.footprint[0], p.at[1] + p.footprint[1], p.at[2] + (p.height ?? Infinity)],
});
const poseBox = (p: IsoPart, f: number): IsoBox => {
  const { at, size } = p.travel!.pose(f);
  return { min: at, max: [at[0] + size[0], at[1] + size[1], at[2] + size[2]] };
};
const find = (node: VNode, test: (n: VNode) => boolean): VNode | null => {
  if (test(node)) return node;
  for (const c of node.children) {
    const hit = typeof c === "string" ? null : find(c, test);
    if (hit) return hit;
  }
  return null;
};

describe("a drone's mark on the floor", () => {
  const route: [Vec3, ...Vec3[]] = [
    [1, 1, 3],
    [6, 1, 3],
  ];

  it("a drone carries a ground marking under it; a cart, which has its own shadow, does not", () => {
    const drone = isoRover({ key: "d", variant: "drone", route, loop: "shuttle" });
    expect(drone.apart).toHaveLength(1);
    const mark = drone.apart![0];
    expect(mark.layer).toBe(-1);
    expect(mark.travel).toBeUndefined();
    expect(mark.key).toBe("d-mark");
    expect(mark.at[2]).toBe(0);
    expect(isoRover({ route: [[1, 1, 0]] }).apart).toBeUndefined();
    // standing still, it has one too
    expect(isoRover({ variant: "drone", route: [[2, 2, 2]], status: "idle" }).apart).toHaveLength(1);
  });

  it("is drawn under every object, so what the drone flies over covers it", () => {
    const drone = isoRover({ key: "d", variant: "drone", route, loop: "shuttle" });
    const hall = isoBox({ key: "hall", at: [3, 0.5, 0], size: [1, 1, 1.5] });
    const order = drawOrder([hall, drone]).map((p) => p.key);
    expect(order.indexOf("d-mark")).toBeLessThan(order.indexOf("hall"));
    expect(order.indexOf("hall")).toBeLessThan(order.indexOf("d"));
  });

  it("rides the floor right under the drone: the drone's path at z 0, on its clock", () => {
    const drone = isoRover({ variant: "drone", route, loop: "shuttle", period: 5, delay: 1 });
    const node = drone.apart![0].render(ctx);
    const g = find(node, (n) => typeof n.style?.["offset-path"] === "string")!;
    // [1,1,0] and [6,1,0] on screen
    expect(g.style!["offset-path"]).toBe('path("M0.00 32.00L138.56 112.00L0.00 32.00")');
    // a level route: each leg takes the same share of the path on the floor, so it shares the drone's keyframes
    expect(g.style!.animation).toBe("iso-route 10s linear -1.000s infinite");
    expect(toHtml(node)).toContain("<ellipse");
  });

  it("keeps under a drone that climbs: the floor's own keyframes hold it still while the drone goes straight up", () => {
    const motion = routeMotion(
      {
        route: [
          [0, 0, 1],
          [2, 0, 1],
          [2, 0, 3],
        ],
        loop: "once",
        period: 4,
      },
      "test",
    );
    const out = toHtml(motion.ground(ctx, []));
    // half the drone's path (on screen) is the level leg, the whole of the mark's
    expect(out).toContain(
      "0.000%{offset-distance:0.000%}50.000%{offset-distance:100.000%}100.000%{offset-distance:100.000%}",
    );
    expect(out).toMatch(/animation:iso-ground-\w+ 4s linear/);
    // and where it is parked, a still one stands at its place on the floor
    const parked = routeMotion(
      {
        route: [
          [0, 0, 1],
          [2, 0, 1],
          [2, 0, 3],
        ],
        loop: "once",
        status: "idle",
        progress: 0.75,
      },
      "t",
    );
    expect(toHtml(parked.ground(ctx, []))).toContain("offset-distance:100.000%");
  });
});

describe("a lifted belt", () => {
  it("stands on pairs of stilts under both ends and no more than 2 apart, all under the belt", () => {
    const belt = isoConveyor({ key: "b", at: [0.5, 5, 1.4], axis: "x", length: 7 });
    // its riding crates are apart too
    const legs = belt.apart!.filter((p) => p.key?.includes("-stilt"));
    expect(legs).toHaveLength(10);
    const xs = [...new Set(legs.map((l) => +l.at[0].toFixed(3)))].sort((a, b) => a - b);
    expect(xs[0]).toBeCloseTo(0.62);
    expect(xs[xs.length - 1] + 0.1).toBeCloseTo(7.5 - 0.12);
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeLessThanOrEqual(2);
    for (const l of legs) {
      expect(l.at[2]).toBe(0);
      expect(l.height).toBeCloseTo(1.4);
      expect(relate(boxOf(l), boxOf(belt))).toBe(-1);
    }
    expect(
      isoConveyor({ key: "f", at: [0, 0, 0], length: 4 }).apart?.some((p) => p.key?.includes("-stilt")),
    ).toBeFalsy();
  });

  it("a cart drives under it between the stilts: below the belt, and never sharing space with one", () => {
    const belt = isoConveyor({
      key: "b",
      points: [
        [0.5, 2.5, 1.4],
        [7.5, 2.5, 1.4],
      ],
    });
    const legs = belt.flatMap((p) => p.apart ?? []).filter((p) => p.key?.includes("-stilt"));
    expect(legs.length).toBeGreaterThan(0);
    const cart = isoRover({
      key: "cart",
      route: [
        [3, 0.5, 0],
        [3, 4.5, 0],
      ],
      loop: "shuttle",
      period: 3,
    });
    for (let f = 0; f < 1; f += 0.01) {
      const b = poseBox(cart, f);
      for (const l of legs) expect(relate(b, boxOf(l))).not.toBeNull();
      expect(relate(b, boxOf(belt[0]))).not.toBeNull();
    }
    // right under the belt it is out of the belt's way on screen; wherever the two meet, the cart is drawn first
    for (const f of [0.2, 0.25, 0.3]) {
      const under: IsoBox = poseBox(cart, f);
      expect(under.max[2]).toBeLessThan(1.4);
      expect(relate(under, boxOf(belt[0]))).not.toBe(1);
    }
    expect(relate(poseBox(cart, 0.15), boxOf(belt[0]))).toBe(-1);
  });
});

describe("isoPipe", () => {
  it("on the floor draws exactly as it always has: a line in the ground markings, ending in an arrowhead", () => {
    const p = isoPipe({
      key: "rw",
      tone: "warn",
      flow: true,
      points: [
        [0.5, 0.5, 0],
        [2.5, 0.5, 0],
        [2.5, 2.5, 0],
      ],
    });
    expect([p.at, p.footprint, p.layer, p.key, p.apart]).toEqual([[0.5, 0.5, 0], [0, 0], -1, "rw", undefined]);
    expect(toHtml(p.render(ctx))).toBe(
      '<g><path d="M0.0 16.0L55.4 48.0L0.0 80.0" fill="none" stroke="var(--color-warn)" stroke-width="1.5" stroke-dasharray="5 3" style="animation:iso-flow 0.8s linear infinite"></path><path d="M0 0-7-3.5V3.5Z" fill="var(--color-warn)" transform="translate(0.0 80.0) rotate(150.0)"></path></g>',
    );
    const q = isoPipe({
      dashed: true,
      points: [
        [1, 0, 0],
        [1, 3, 0],
      ],
    });
    expect(toHtml(q.render(ctx))).toBe(
      '<g><path d="M27.7 16.0L-55.4 64.0" fill="none" stroke="var(--color-ink)" stroke-width="1.5" stroke-dasharray="5 3"></path><path d="M0 0-7-3.5V3.5Z" fill="var(--color-ink)" transform="translate(-55.4 64.0) rotate(150.0)"></path></g>',
    );
  });

  // from a tank's side up a riser, overhead past the tower, round a turn in the air, into a hall's face
  const pipe = () =>
    isoPipe({
      key: "feed",
      tone: "info",
      flow: true,
      points: [
        [12.8, 2.6, 0.6],
        [12.8, 3.6, 0.6],
        [12.8, 3.6, 1.6],
        [4.5, 3.6, 1.6],
        [4.5, 2.4, 1.6],
        [4, 2.4, 1.6],
      ],
    });
  const pieces = (p: IsoPart) => [p, ...(p.apart ?? [])];

  it("in the air is an object: one part per run, and legs to the floor", () => {
    const all = pieces(pipe());
    expect(all.every((p) => p.layer === 0)).toBe(true);
    const runs = all.filter((p) => !p.key!.includes("leg"));
    const legs = all.filter((p) => p.key!.includes("leg"));
    expect(runs.map((p) => p.key)).toEqual(["feed", "feed-1", "feed-2", "feed-3", "feed-4"]);
    // the long run (8.3) on four legs, one under each turn in the air (the riser's foot, the corner over the
    // floor), none where it goes straight down, and none under the short hop into the hall
    const feet = legs.map((l) => [+(l.at[0] + 0.03).toFixed(2), +(l.at[1] + 0.03).toFixed(2), l.height]);
    expect(feet).toEqual(
      [
        [12.8, 3.6, 0.53],
        [11.14, 3.6, 1.53],
        [9.48, 3.6, 1.53],
        [7.82, 3.6, 1.53],
        [6.16, 3.6, 1.53],
        [4.5, 3.6, 1.53],
        [4.5, 2.4, 1.53],
      ].map(([x, y, h]) => [x, y, expect.closeTo(h, 6)]),
    );
    // each leg stands wholly under the pipe
    const run = runs.find((p) => p.key === "feed-2")!;
    for (const l of legs.slice(1, 5)) expect(relate(boxOf(l), boxOf(run))).toBe(-1);
    const html = toHtml(runs[runs.length - 1].render(ctx));
    expect(html).toContain("iso-flow");
    expect(html).toContain('d="M0 0-7-3.5V3.5Z"');
    expect(toHtml(runs[0].render(ctx))).not.toContain("M0 0-7-3.5V3.5Z");
    expect(html).not.toMatch(/NaN/);
  });

  it("passes over a cart and behind a building in front of it, and meets a hall's face without entering it", () => {
    const all = pieces(pipe());
    const cart = isoRover({
      key: "cart",
      route: [
        [9, 0.6, 0],
        [9, 5.5, 0],
      ],
      loop: "shuttle",
      period: 3,
    });
    for (let f = 0; f < 1; f += 0.01) for (const p of all) expect(relate(poseBox(cart, f), boxOf(p))).not.toBeNull();
    const front = isoBox({ key: "front", at: [7, 4.5, 0], size: [1, 1, 2.5] });
    const hall = isoBox({ key: "hall", at: [1, 1, 0], size: [3, 2, 2] });
    const order = drawOrder([front, hall, pipe()]).map((p) => p.key);
    expect(order.indexOf("feed-2")).toBeLessThan(order.indexOf("front"));
    expect(relate(boxOf(all.find((p) => p.key === "feed-4")!), boxOf(hall))).toBe(1);
  });

  it("names itself for points that are not three finite numbers, or all one point", () => {
    expect(() =>
      isoPipe({
        points: [
          [0, 0, 0],
          [1, NaN, 0],
        ],
      }),
    ).toThrow(/isoPipe: every point/);
    expect(() =>
      isoPipe({
        points: [
          [1, 1, 1],
          [1, 1, 1],
        ],
      }),
    ).toThrow(/isoPipe: `points`/);
  });
});
