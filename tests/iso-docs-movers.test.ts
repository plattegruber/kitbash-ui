// The docs' mover panel (src/docs/movers.ts): its scene holds together at every moment of every mover, and each
// mover the list beside it names selects its own id, in every copy the scene draws of it.
import { expect, it } from "vitest";
import { drawOrder, relate, toHtml, type IsoBox, type IsoPart } from "../src/core";
import { MOVERS, moverScene } from "../src/docs/movers";

const boxOf = (p: IsoPart): IsoBox => ({
  min: p.at,
  max: [p.at[0] + p.footprint[0], p.at[1] + p.footprint[1], p.at[2] + (p.height ?? 99)],
});

it("the docs' mover scene: no mover shares space with a part that stands, at any moment", () => {
  const parts = (moverScene({ run: "running" }).parts as IsoPart[])
    .flatMap((p) => [p, ...(p.apart ?? [])])
    .filter((p) => (p.layer ?? 0) === 0);
  const still = parts.filter((p) => !p.travel);
  const movers = parts.filter((p) => p.travel);
  expect(movers.length).toBe(3);
  const clash: string[] = [];
  for (const m of movers)
    for (let f = 0; f < 1; f += 0.01)
      for (const [j, s] of still.entries()) {
        const { at, size } = m.travel!.pose(f);
        if (relate({ min: at, max: [at[0] + size[0], at[1] + size[1], at[2] + size[2]] }, boxOf(s)) === null)
          clash.push(`${m.key} × ${s.key ?? j}`);
      }
  expect([...new Set(clash)]).toEqual([]);
});

it("each mover the list names selects its id in every copy drawn, and nothing else selects", () => {
  const drawn = drawOrder(moverScene({ run: "running" }).parts).map((p) =>
    toHtml(p.render({ unit: 32, pid: "d", offset: [0, 0, 0] })),
  );
  for (const { id } of MOVERS) {
    const copies = drawn.filter((html) => html.includes(`data-mover="k:${id}"`));
    expect(copies.length, id).toBeGreaterThan(0);
    for (const html of copies) expect(html.split(`data-select="${id}"`).length - 1, id).toBe(1);
  }
  const ids = new Set(drawn.flatMap((html) => [...html.matchAll(/data-select="([^"]+)"/g)].map((m) => m[1])));
  expect([...ids].sort()).toEqual(MOVERS.map((m) => m.id).sort());
});
