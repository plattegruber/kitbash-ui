// With motion reduced, movers on clocks of different lengths whose cycles fit a common one (2 s, 4 s and a 6 s shuttle:
// every 12 s) are each followed over that cycle, several laps of their own, and every one stands still. Each shows one
// copy, the one for where it stands in the lap its clock is in at the page's time 0, and the copies on show are drawn in
// the order the movers stand in: a `delay` past one cycle or below 0 included, and partners on one route one of which
// stands where its `progress` puts it, with a mover on another clock crossing their route.
import { describe, expect, it } from "vitest";
import {
  drawOrder,
  isoAgent,
  isoFloor,
  isoRover,
  relate,
  toHtml,
  type IsoChild,
  type IsoPart,
  type Vec3,
} from "../src/core";

const CTX = { unit: 32, pid: "t", offset: [0, 0, 0] as Vec3 };

const flat = (parts: IsoChild[]): IsoPart[] =>
  parts.flatMap((p) => (Array.isArray(p) ? flat(p) : p ? [p, ...(p.apart ? flat(p.apart) : [])] : []));

/** The copies on show while every animation stands (each copy's inline style), by mover key, in the order drawn. */
function shown(parts: IsoChild[]) {
  const movers = flat(parts).filter((p) => p.travel?.clock);
  return drawOrder(parts).flatMap((p, index) => {
    const mover = movers.find((m) => p.key === m.key || new RegExp(`^${m.key}-\\d+$`).test(p.key ?? ""));
    if (!mover) return [];
    const style = /^<g[^>]*?style="([^"]*)"/.exec(toHtml(p.render(CTX)))?.[1] ?? "";
    if (/visibility: ?hidden/.test(style)) return [];
    // where it stands; on a corner, the copy shown is the one for the moments that start there
    const f = Math.min(1, Number(/offset-distance: ?([\d.]+)%/.exec(style)![1]) / 100 + 1e-6);
    const pose = mover.travel!.pose(f);
    const box = { min: pose.at, max: pose.at.map((v, k) => v + pose.size[k]) as Vec3 };
    return [{ key: mover.key!, copy: p.key!, index, box }];
  });
}

/** Each mover shows one copy, and every two that one can hide are drawn in the order they stand in. */
function wrong(parts: IsoChild[]): string[] {
  const on = shown(parts);
  const out: string[] = [];
  for (const key of new Set(flat(parts).flatMap((p) => (p.travel?.clock ? [p.key!] : []))))
    if (on.filter((c) => c.key === key).length !== 1)
      out.push(`${key}: ${on.filter((c) => c.key === key).length} shown`);
  for (let i = 0; i < on.length; i++)
    for (let j = i + 1; j < on.length; j++) {
      const r = relate(on[i].box, on[j].box);
      if (r === 1) out.push(`${on[i].copy} (in front) drawn before ${on[j].copy}`);
    }
  return out;
}

describe("with motion reduced, lapped movers stand in the lap their clock is in", () => {
  // a walks across b's lane and under the drone's path: on 2 s, it is in a different lap of the 12 s cycle for each
  // 2 s of its `delay`, standing in one place
  const scene = (delay: number): IsoChild[] => [
    isoFloor({ size: [8, 8] }),
    isoAgent({
      route: [
        [1.84, 0.3, 0],
        [1.84, 7.5, 0],
      ],
      period: 2,
      delay,
      key: "a",
    }),
    isoAgent({
      route: [
        [0.3, 3.51, 0],
        [7.5, 3.51, 0],
      ],
      period: 4,
      delay: 0.36,
      key: "b",
    }),
    isoRover({
      variant: "drone",
      route: [
        [0.3, 3.12, 1.2],
        [7.5, 3.12, 1.2],
      ],
      loop: "shuttle",
      period: 6,
      delay: 1.76,
      carrying: "info",
      key: "d",
    }),
  ];

  it("a `delay` past one cycle, or below 0, draws what the same place within the first does", () => {
    const first = shown(scene(0.39)).map(({ copy }) => copy);
    // a is drawn as several copies over the 12 s cycle it keeps with b and the drone, and the one it shows standing
    // still is not the first
    expect(drawOrder(scene(0.39)).filter((p) => /^a-\d+$/.test(p.key ?? "")).length).toBeGreaterThan(2);
    expect(first.indexOf("a-1")).toBeGreaterThan(-1);
    for (const delay of [0.39, 2.39, 4.39, 6.39, 10.39, 12.39, 26.39, -1.61, -5.61, -11.61]) {
      expect(wrong(scene(delay)), `delay ${delay}`).toEqual([]);
      // a stands behind b, and the drone
      const on = shown(scene(delay));
      const at = (key: string) => on.find((c) => c.key === key)!.index;
      expect(at("a"), `delay ${delay}`).toBeLessThan(at("b"));
      expect(at("a"), `delay ${delay}`).toBeLessThan(at("d"));
    }
  });
});

describe("with motion reduced, partners on one route, one standing at its `progress`", () => {
  const R: [Vec3, ...Vec3[]] = [
    [5.85, 5.85, 0],
    [2.45, 5.85, 0],
    [2.45, 2.45, 0],
    [5.85, 2.45, 0],
  ];
  const scene = (period: number, delay: number): IsoChild[] => [
    isoFloor({ size: [10, 10] }),
    isoAgent({ route: R, period: 8, delay: 0.08, key: "a" }),
    isoAgent({ route: R, period: 8, delay: 4.27, progress: 0.96, key: "b" }),
    // crossing their route, on a clock that laps theirs (6 s each way: 24 s, three of theirs) or not
    isoRover({
      route: [
        [2.45, 0.2, 0],
        [2.45, 9.4, 0],
      ],
      loop: "shuttle",
      period,
      delay,
      carrying: "info",
      key: "cart",
    }),
  ];

  it("are drawn as they stand, whatever the clock of a mover crossing their route", () => {
    for (const period of [4, 6, 8, 3, 12])
      for (const delay of [0, 18.24, 2.5]) {
        expect(wrong(scene(period, delay)), `cart ${period} s, delay ${delay}`).toEqual([]);
        // b, short of the corner, stands behind a, just past it
        const on = shown(scene(period, delay));
        const at = (key: string) => on.find((c) => c.key === key)!.index;
        expect(at("b"), `cart ${period} s, delay ${delay}`).toBeLessThan(at("a"));
      }
  });
});
