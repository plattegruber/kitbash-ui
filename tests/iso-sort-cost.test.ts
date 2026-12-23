// What the depth sort costs: how often it asks a mover where it is. A mover is followed round its cycle against what
// it can meet; what a stretch of its cycle cannot reach on screen is not asked about in that stretch.
import { describe, expect, it } from "vitest";
import {
  drawOrder,
  factoryFloor,
  isoArm,
  isoBox,
  isoConveyor,
  isoFloor,
  isoRover,
  isoScene,
  isoShed,
  isoTower,
  toHtml,
  type IsoChild,
  type IsoPart,
  type Vec3,
} from "../src/core";
import { worksScene } from "../src/docs/works";
import { yardScene } from "../src/docs/yard";
import { yardScene as exampleYard } from "../src/example/yard";
import { docsFloor } from "./fixtures/docs-floor";
import { PIN_FLOORS } from "./fixtures/pinned-drawings";

/** The parts, each travelling one counting the times it is asked where it is; and the count. */
function counted(parts: IsoChild[]) {
  const asked = { n: 0 };
  const flat = (ps: IsoChild[]): IsoPart[] =>
    ps.flatMap((p) => (Array.isArray(p) ? flat(p) : p ? [{ ...p, apart: undefined }, ...flat(p.apart ?? [])] : []));
  const out = flat(parts).map((p): IsoPart => {
    const travel = p.travel;
    if (!travel) return p;
    return { ...p, travel: { ...travel, pose: (f) => (asked.n++, travel.pose(f)) } };
  });
  return { parts: out, asked };
}

describe("the cost of the depth sort", () => {
  it("a belt's crates, which never meet, are not asked where they are at each moment of each other's cycle", () => {
    // seven crates: each runs a seventh of a cycle ahead of the next, between the moments the scene keeps
    const belt = isoConveyor({
      points: [
        [0.5, 1, 0],
        [8.5, 1, 0],
      ],
      items: 7,
      period: 12,
    });
    const { parts, asked } = counted([belt, isoBox({ at: [4, 2, 0], size: [1, 1, 1] })]);
    expect(drawOrder(parts)).toHaveLength(parts.length);
    // a cycle's poses for each crate, and a few more: not one for every moment of every other crate's walk
    expect(asked.n).toBeLessThan(7 * 1500);
  });

  it("carts on one clock far apart on screen are asked about each other only where they come near", () => {
    const loop = (y: number) =>
      isoRover({
        route: [
          [1, y, 0],
          [9, y, 0],
          [9, y + 0.6, 0],
          [1, y + 0.6, 0],
        ],
        period: 8,
        delay: y * 0.37,
      });
    const { parts, asked } = counted([loop(1), loop(5), loop(9)]);
    drawOrder(parts);
    // about a cycle's poses each, to find the space each sweeps
    expect(asked.n).toBeLessThan(3 * 1000);
  });

  it("parts free of each other are drawn furthest first, equal depths in the order they were given", () => {
    // apart on screen, so only their depths order them
    const at = (k: number): [number, number, number] => [k * 3, -k * 3, 0];
    const box = (key: string, k: number, depth: number) => isoBox({ at: at(k), size: [1, 1, 1], depth, key });
    const keys = (parts: IsoPart[]) => drawOrder(parts).map((p) => p.key);
    expect(keys([box("a", 0, 5), box("b", 1, 1), box("c", 2, 5), box("d", 3, 3)])).toEqual(["b", "d", "a", "c"]);
    expect(keys([box("a", 0, Infinity), box("b", 1, 1), box("c", 2, 2)])).toEqual(["b", "c", "a"]);
  });
});

// A cell: a belt in, an arm on the belts' beat, a belt out, on a 2.6 × 1.6 plot at (x, y)
const cell = (x: number, y: number, key: string): IsoChild[] => [
  isoConveyor({ key: `${key}-in`, at: [x, y + 0.9, 0], axis: "x", length: 0.9, items: 1, period: 4 }),
  isoArm({
    key: `${key}-arm`,
    at: [x + 0.95, y + 0.15, 0],
    pick: [x + 0.7, y + 1.25, 0.4],
    place: [x + 1.9, y + 1.25, 0.4],
    carrying: "signal",
    period: 4,
  }),
  isoConveyor({
    key: `${key}-out`,
    points: [
      [x + 1.7, y + 1.25, 0],
      [x + 2.6, y + 1.25, 0],
    ],
    items: 1,
    period: 4,
  }),
];
const grid = (x0: number, y0: number, dx: number, dy: number) =>
  [0, 1, 2].flatMap((i) => [0, 1, 2].flatMap((j) => cell(x0 + dx * i, y0 + dy * j, `c${i}${j}`)));
const copiesOf = (order: IsoPart[], key: string) =>
  order.filter((p) => p.key === key || new RegExp(`^${key}-\\d+$`).test(p.key ?? "")).length;
const square = (a: number, b: number): [Vec3, ...Vec3[]] => [
  [a, a, 0],
  [b, a, 0],
  [b, b, 0],
  [a, b, 0],
];
const drawn = (parts: IsoChild[]) => {
  const order = drawOrder(parts);
  const html = toHtml(isoScene({ extent: [14, 14, 4], label: "t", parts }, "s"));
  return { order, keyframes: html.match(/@keyframes/g)?.length ?? 0 };
};

describe("what the depth sort draws", () => {
  it("a drone over a field of arm cells is a copy for each way it faces, not one for each cell it passes over", () => {
    // was 64 copies: one for each place in the order it passed through, though everything it flies over it is over
    const route: [Vec3, ...Vec3[]] = [
      [1, 1, 3],
      [12, 1, 3],
      [12, 8, 3],
      [1, 8, 3],
    ];
    const order = drawOrder([...grid(1, 0.5, 4, 2.6), isoRover({ key: "d", variant: "drone", route, period: 8 })]);
    expect(copiesOf(order, "d")).toBeLessThanOrEqual(2);
  });

  it("a floor of nine cells with four carts and a drone stays within its budget of copies, keyframes and time", () => {
    // 9 arms, 18 belts, 2 carts on a circuit round the cells, 2 shuttles across them, a drone climbing over them:
    // were 1,143 parts with 1,100 keyframes rules, 2.9 MB of markup. Now about 540 and 500.
    const parts = [
      isoFloor({ size: [14, 14] }),
      ...grid(1.4, 1.4, 4, 4),
      isoRover({ key: "cart0", route: square(0.7, 12.7), period: 16 }),
      isoRover({ key: "cart1", route: square(0.7, 12.7), period: 16, delay: 8, carrying: "info" }),
      isoRover({
        key: "cart2",
        route: [
          [4.7, 0.7, 0],
          [4.7, 12.7, 0],
        ],
        loop: "shuttle",
        period: 6,
      }),
      isoRover({
        key: "cart3",
        route: [
          [0.7, 8.7, 0],
          [12.7, 8.7, 0],
        ],
        loop: "shuttle",
        period: 4,
        carrying: "signal",
      }),
      isoRover({
        key: "drone",
        variant: "drone",
        route: [
          [2, 2, 0.3],
          [2, 2, 3],
          [11, 11, 3],
          [11, 11, 0.3],
        ],
        loop: "shuttle",
        period: 4,
      }),
    ];
    const start = performance.now();
    const { order, keyframes } = drawn(parts);
    // the sort and the drawing, on a busy machine (about 0.3 s alone)
    expect(performance.now() - start).toBeLessThan(4000);
    expect(order.length).toBeLessThan(700);
    expect(keyframes).toBeLessThan(650);
  });

  it("two carts crossing on clocks that share no short cycle, among nine buildings, stay within a few copies", () => {
    // A cart round a ring and one shuttling across it, among halls and towers on a 3 × 3 grid clear of both routes.
    // Their cycles (11 s and 12 s, 7 s and 9 s, 6.6 s and 7.2 s) fit a common one only after 9 laps or more, so they
    // are ordered against each other only where one is wholly behind, in front of or over the other. Followed over up
    // to 12 laps each, 36 in all, the first drew 217 parts and 193 keyframes rules; at most 8 and 24, 45 and 21.
    const buildings = [1.1, 5.4, 9].flatMap((x, i) =>
      [1.4, 5.4, 9.4].map((y, j) =>
        (i * 3 + j) % 2
          ? isoTower({ key: `t${i}${j}`, at: [x, y, 0], status: "running", load: 0.5 })
          : isoShed({ key: `s${i}${j}`, at: [x, y, 0], status: "running" }),
      ),
    );
    for (const [ring, across] of [
      [11, 12],
      [7, 9],
      [6.6, 7.2],
    ]) {
      const parts = [
        isoFloor({ size: [14, 14] }),
        ...buildings,
        isoRover({ key: "ring", route: square(0.6, 12.6), period: ring }),
        // a shuttle's cycle is twice its period
        isoRover({
          key: "across",
          route: [
            [4.6, 0.6, 0],
            [4.6, 12.6, 0],
          ],
          loop: "shuttle",
          period: across / 2,
          carrying: "info",
        }),
      ];
      const { order, keyframes } = drawn(parts);
      expect([ring, across, order.length < 80, keyframes < 60], `${order.length} ${keyframes}`).toEqual([
        ring,
        across,
        true,
        true,
      ]);
    }
  });

  it("the docs' and the example's scenes draw no more copies than they did", () => {
    // before copies whose places in the order agree began to join: works 352 parts (326 keyframes rules), the docs
    // yard 46 (14), the docs floor 103 (82), the example's yard 21 (6), the pinned floors 37 (18) and 50 (11)
    const budget: [string, IsoChild[], number, number][] = [
      ["works", worksScene({ run: "running", failing: true, stored: 5 }).parts, 60, 30],
      ["docs yard", yardScene({ run: "running", blocked: false, load: 0.6, queue: 3 }).parts, 40, 6],
      ["docs floor", docsFloor(), 36, 10],
      [
        "example yard",
        exampleYard({
          hall: "running",
          hallDetail: "next 02:00",
          run: "running",
          load: 0.67,
          busy: "4/6",
          budgetLeft: 0.68,
          moneyLeft: "$14",
          stored: 7,
          lastStored: "#417",
          moving: "running",
          prod: "running",
          traffic: 0.5,
          lastHour: 2,
          selected: "budget",
        }).parts,
        // 17, and one more once a tower's cab began to sort apart from its shaft
        18,
        2,
      ],
      ...PIN_FLOORS.map((p, i): [string, IsoChild[], number, number] => [
        `pinned floor ${i}`,
        factoryFloor(p).parts,
        [25, 41][i],
        0,
      ]),
    ];
    for (const [name, parts, most, rules] of budget) {
      const { order, keyframes } = drawn(parts);
      expect([name, order.length <= most, keyframes <= rules], `${order.length} ${keyframes}`).toEqual([
        name,
        true,
        true,
      ]);
    }
  });
});
