// The floor in docs/components.md ("More floor parts"), part for part: the example authors copy must hold together.
import { expect, it } from "vitest";
import {
  isoArm,
  isoAgent,
  isoConveyor,
  isoCrane,
  isoRack,
  isoRover,
  isoShed,
  isoTank,
  isoTower,
  isoZone,
  relate,
  type IsoBox,
  type IsoPart,
} from "../src/core";
const boxOf = (p: IsoPart): IsoBox => ({
  min: p.at,
  max: [p.at[0] + p.footprint[0], p.at[1] + p.footprint[1], p.at[2] + (p.height ?? 99)],
});
it("the documented floor: no two parts share space, at any moment of any mover", () => {
  const parts = [
    isoShed({ at: [1, 1, 0], status: "running", code: "H1" }),
    isoTower({ at: [5, 1, 0], status: "running", load: 0.8 }),
    isoTank({ at: [7, 1, 0], level: 0.6 }),
    isoRover({
      route: [
        [1, 3.5, 0],
        [9, 3.5, 0],
      ],
      loop: "shuttle",
      status: "running",
      carrying: "info",
    }),
    isoCrane({ at: [1, 4, 0], span: 4.5, status: "running", carrying: "info" }),
    isoRack({ at: [1, 6, 0], count: 7 }),
    isoAgent({
      at: [1.61, 6.71, 0],
      route: [
        [1.8, 6.9, 0],
        [1.8, 8.4, 0],
      ],
      loop: "shuttle",
      status: "running",
    }),
    isoArm({ at: [4, 6.6, 0], pick: [3.9, 7.8, 0.4], place: [5.2, 6.4, 0], status: "running", carrying: "info" }),
    isoZone({ at: [4.8, 5.6, 0], size: [1.4, 1.2], fill: "dots", title: "staging" }),
    isoZone({ at: [0.5, 9, 0], size: [3, 2], fill: "cross", title: "scrap" }),
    isoConveyor({
      points: [
        [3, 7.8, 0],
        [8, 7.8, 0],
        [8, 10, 0],
      ],
      running: true,
    }),
    isoRover({
      variant: "drone",
      route: [
        [1, 1, 3.5],
        [8, 3, 3.5],
      ],
      loop: "shuttle",
      status: "running",
    }),
  ]
    .flat(3)
    .flatMap((p) => [p, ...(p.apart ?? [])])
    .filter((p) => (p.layer ?? 0) === 0) as IsoPart[];
  const still = parts.filter((p) => !p.travel),
    movers = parts.filter((p) => p.travel);
  const clash: string[] = [];
  for (let i = 0; i < still.length; i++)
    for (let j = i + 1; j < still.length; j++)
      if (relate(boxOf(still[i]), boxOf(still[j])) === null)
        clash.push(`${JSON.stringify(boxOf(still[i]))} × ${JSON.stringify(boxOf(still[j]))}`);
  for (const m of movers)
    for (let f = 0; f < 1; f += 0.01)
      for (const [j, s] of still.entries()) {
        const { at, size } = m.travel!.pose(f);
        if (relate({ min: at, max: [at[0] + size[0], at[1] + size[1], at[2] + size[2]] }, boxOf(s)) === null)
          clash.push(`mover × ${j}`);
      }
  expect([...new Set(clash)]).toEqual([]);
});
