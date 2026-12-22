// The isometric demos on both docs pages (src/docs/gallery.ts): each is what an author copies, so each must hold together.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { relate, type IsoBox, type IsoChild, type IsoPart, type IsoSceneProps } from "../src/core";
import { CELL_SOURCE, cellScene, partGallery } from "../src/docs/gallery";

const boxOf = (p: IsoPart): IsoBox => ({
  min: p.at,
  max: [p.at[0] + p.footprint[0], p.at[1] + p.footprint[1], p.at[2] + (p.height ?? 99)],
});
const flat = (parts: IsoChild[]): IsoPart[] =>
  (parts as unknown[])
    .flat(4)
    .filter((p): p is IsoPart => !!p && typeof p === "object")
    .flatMap((p) => [p, ...(p.apart ?? [])])
    .filter((p) => (p.layer ?? 0) === 0);
const poseBox = (m: IsoPart, t: number): IsoBox => {
  const { seconds, delay } = m.travel!.clock ?? { seconds: 1, delay: 0 };
  const { at, size } = m.travel!.pose(((((t + delay) / seconds) % 1) + 1) % 1);
  return { min: at, max: [at[0] + size[0], at[1] + size[1], at[2] + size[2]] };
};
const gallery = (live: boolean) =>
  partGallery({ run: live ? "running" : "idle", live, tankLevel: 0.5, towerLoad: 0.6, traffic: 0.5 });

/** Every pair of parts that share space: two still parts, a mover and a still part, or two movers at one moment. */
function clashes({ parts }: IsoSceneProps): string[] {
  const all = flat(parts);
  const still = all.filter((p) => !p.travel),
    movers = all.filter((p) => p.travel);
  const out: string[] = [];
  const name = (p: IsoPart) => `${p.key ?? "part"}@${p.at.map((n) => +n.toFixed(2)).join(",")}`;
  for (let i = 0; i < still.length; i++)
    for (let j = i + 1; j < still.length; j++)
      if (relate(boxOf(still[i]), boxOf(still[j])) === null) out.push(`${name(still[i])} × ${name(still[j])}`);
  // 24 s at 50 ms steps: every mover's whole cycle, and every moment at which the 6 s cart and the 8 s drone in I-08 meet
  for (let t = 0; t < 24; t += 0.05)
    for (const [i, m] of movers.entries()) {
      const a = poseBox(m, t);
      for (const s of still) if (relate(a, boxOf(s)) === null) out.push(`mover ${name(m)} × ${name(s)}`);
      for (const n of movers.slice(i + 1))
        if (relate(a, poseBox(n, t)) === null) out.push(`mover ${name(m)} × mover ${name(n)}`);
    }
  return [...new Set(out)];
}

describe("the part gallery", () => {
  for (const live of [true, false])
    for (const { code, scene } of gallery(live))
      it(`${code} (${live ? "running" : "idle"}): no two parts share space, at any moment of any mover`, () => {
        expect(clashes(scene)).toEqual([]);
      });

  it("I-18 shows a pipe overhead on a leg, beside the one on the ground", () => {
    const pipes = gallery(true).find((g) => g.code === "I-18")!;
    const all = flat(pipes.scene.parts);
    // the overhead run is off the floor, and stands on a leg: a thin post from the floor up to it
    const run = all.filter((p) => p.at[2] > 0.5);
    const legs = all.filter((p) => p.at[2] === 0 && p.footprint[0] < 0.1 && (p.height ?? 0) > 0.5);
    expect(run.length).toBeGreaterThan(0);
    expect(legs.length).toBeGreaterThan(0);
  });
});

describe("the composed cell", () => {
  const calls = (s: string) => (s.match(/\biso[A-Z]\w*\(/g) ?? []).sort();
  // every position, size and route: the innermost arrays of numbers, whitespace aside
  const arrays = (s: string) => (s.match(/\[[\d.,\s-]+\]/g) ?? []).map((a) => a.replace(/\s+/g, "")).sort();
  // every number the scene sets as a literal (a length, a count, the unit), as `name: n` or `name={n}`
  const numbers = (s: string) => [...s.matchAll(/(\w+)(?::\s*|=\{)(-?[\d.]+)\b/g)].map(([, k, n]) => `${k}=${n}`);
  it("its source draws what the scene beside it draws, call for call", () => {
    const scene = cellSceneSource();
    expect(calls(CELL_SOURCE)).toEqual(calls(scene));
    expect(arrays(CELL_SOURCE)).toEqual(arrays(scene));
    const shown = numbers(CELL_SOURCE);
    expect(numbers(scene).filter((n) => !shown.includes(n))).toEqual([]);
  });
  for (const blocked of [false, true])
    it(`no two parts share space (${blocked ? "line B blocked" : "running"})`, () => {
      expect(clashes(cellScene({ run: "running", live: true, blocked, testLoad: 0.7, testQueue: 3 }))).toEqual([]);
    });
});

/** The calls cellScene makes, read from its own source text. */
function cellSceneSource(): string {
  const text = readFileSync(new URL("../src/docs/gallery.ts", import.meta.url), "utf8");
  const start = text.indexOf("export function cellScene(");
  return text.slice(start, text.indexOf("\n}\n", start));
}
