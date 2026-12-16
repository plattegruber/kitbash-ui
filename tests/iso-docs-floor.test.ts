// The floor in docs/components.md ("More floor parts"), part for part: the example authors copy must hold together.
import { expect, it } from "vitest";
import { relate, type IsoBox, type IsoPart } from "../src/core";
import { docsFloor } from "./fixtures/docs-floor";
const boxOf = (p: IsoPart): IsoBox => ({
  min: p.at,
  max: [p.at[0] + p.footprint[0], p.at[1] + p.footprint[1], p.at[2] + (p.height ?? 99)],
});
it("the documented floor: no two parts share space, at any moment of any mover", () => {
  const parts = docsFloor()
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
