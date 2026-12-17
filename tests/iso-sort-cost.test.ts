// What the depth sort costs: how often it asks a mover where it is. A mover is followed round its cycle against what
// it can meet; what a stretch of its cycle cannot reach on screen is not asked about in that stretch.
import { describe, expect, it } from "vitest";
import { drawOrder, isoBox, isoConveyor, isoRover, type IsoChild, type IsoPart } from "../src/core";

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
