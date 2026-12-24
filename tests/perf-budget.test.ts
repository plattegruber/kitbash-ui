// The performance budget, in what a scene costs rather than how long it takes: the same on every machine, so it can
// fail CI without flaking. For each scene in tests/fixtures/perf-scenes.ts, drawn once: the parts it draws (inside
// groups too), the copies its movers are drawn as (in all, and the most for one mover), its @keyframes rules, its
// markup, how often the depth sort asks a mover where it is, and how often it compares two boxes (relate()). Time is
// measured by `npm run perf` (scripts/perf.mjs), as a ratio to a fixed workload run beside it.
//
// The counts come from a test-only copy of src/core/iso/scene.ts that every module here imports in its place
// (vi.mock): its source with a counter at a few lines (`anchors` below), written to a temporary file. src is not
// changed. When one of those lines changes, the first test says which; change its anchor with it.
import { rmSync } from "node:fs";
import { afterAll, describe, expect, it, vi } from "vitest";
import { isoScene, toHtml, type IsoChild, type IsoPart } from "../src/core";
import { beltScenes, perfScenes, type PerfScene } from "./fixtures/perf-scenes";

const counter = await vi.hoisted(async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const url = await import("node:url");
  const scene = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), "../src/core/iso/scene.ts");
  /** Each line counted, and what is put in its place. */
  const anchors: [string, string][] = [
    [
      "export function relate(a: IsoBox, b: IsoBox): -1 | 0 | 1 | null {",
      "export function relate(a: IsoBox, b: IsoBox): -1 | 0 | 1 | null {\n  __calls.relates++;",
    ],
    // each mover's travel as the sort takes it: every pose it asks for goes through here
    ["const t = m.p.travel!;", "const t = __posed(m.p.travel!);"],
    // what each sort draws: the scene's, and each group's
    ["  return sortParts(parts).map(({ p, name }) => {", "  return __drawn(sortParts(parts)).map(({ p, name }) => {"],
  ];
  const source = fs.readFileSync(scene, "utf8");
  const missing = anchors.filter(([line]) => source.split(line).length !== 2).map(([line]) => line);
  let text = source.replace(
    /from "(\.\.?\/[^"]+)"/g,
    (_, to: string) => `from ${JSON.stringify(path.resolve(path.dirname(scene), to))}`,
  );
  for (const [line, counted] of anchors) text = text.replace(line, counted);
  text += `
export const __calls = { relates: 0, poses: 0, parts: 0, copies: 0, most: 0 };
const __posed = (t: IsoTravel): IsoTravel => ({ ...t, pose: (f: number) => (__calls.poses++, t.pose(f)) });
function __drawn(order: Node[]): Node[] {
  __calls.parts += order.length;
  const per = new Map<number, number>();
  for (const n of order) if (n.mover !== undefined) per.set(n.mover, (per.get(n.mover) ?? 0) + 1);
  for (const k of per.values()) (__calls.copies += k), (__calls.most = Math.max(__calls.most, k));
  return order;
}
`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kitbash-perf-"));
  const file = path.join(dir, "scene-counted.ts");
  fs.writeFileSync(file, text);
  return { file, dir, missing };
});
vi.mock(import("../src/core/iso/scene"), () => import(/* @vite-ignore */ counter.file));
afterAll(() => rmSync(counter.dir, { recursive: true, force: true }));

/** What one scene costs. */
interface Cost {
  /** Parts drawn, copies included, by the scene and inside its groups. */
  parts: number;
  /** Copies drawn for its movers, in all. */
  copies: number;
  /** The most copies drawn for one mover. */
  most: number;
  /** @keyframes rules in its markup. */
  keyframes: number;
  /** Its markup, in bytes. */
  bytes: number;
  /** How often the sort asked a mover where it is (`travel.pose`). */
  poses: number;
  /** How often the sort compared two boxes (`relate`). */
  relates: number;
}

/**
 * Today's cost of each scene, measured at 456d361. The budget for each measure is 15% over it, and at least one over:
 * a change that goes past it makes scenes much slower or heavier, and should say why. A change that makes a scene
 * much cheaper should lower its numbers here, so the next one cannot spend what it saved unnoticed. The failure
 * message gives a scene's numbers in this form; `PERF_PRINT=1 npx vitest run tests/perf-budget.test.ts` prints them all.
 */
const TODAY: Record<string, Cost> = {
  "docs floor t0": { parts: 58, copies: 5, most: 1, keyframes: 0, bytes: 193608, poses: 3832, relates: 4402 },
  "docs yard t0": { parts: 40, copies: 6, most: 2, keyframes: 4, bytes: 66745, poses: 3606, relates: 3160 },
  "docs works t0": { parts: 34, copies: 8, most: 1, keyframes: 0, bytes: 88450, poses: 7335, relates: 9912 },
  // a FactoryFloor line in an isoGroup: its movers are sorted inside the group, as the group draws
  "docs site t0": { parts: 33, copies: 8, most: 1, keyframes: 0, bytes: 58636, poses: 6829, relates: 10993 },
  "docs floor t40": { parts: 58, copies: 5, most: 1, keyframes: 0, bytes: 191315, poses: 3862, relates: 4833 },
  "docs yard t40": { parts: 37, copies: 2, most: 1, keyframes: 0, bytes: 65857, poses: 1516, relates: 2636 },
  "docs works t40": { parts: 54, copies: 28, most: 8, keyframes: 26, bytes: 129053, poses: 8868, relates: 13242 },
  "docs site t40": { parts: 52, copies: 27, most: 4, keyframes: 24, bytes: 85954, poses: 9467, relates: 14033 },
  // 1.0.1: a mover is walked as finely as the partner it keeps time with that runs the most laps of its own, so it sees
  // that partner pass between its own samples (relates were 5999, poses 5615)
  "docs floor parts": { parts: 34, copies: 12, most: 5, keyframes: 9, bytes: 91028, poses: 5663, relates: 7223 },
  "example floor t0": { parts: 60, copies: 4, most: 1, keyframes: 0, bytes: 222340, poses: 2952, relates: 4716 },
  "example yard t0": { parts: 16, copies: 0, most: 0, keyframes: 0, bytes: 48072, poses: 0, relates: 45 },
  "example floor t20": { parts: 60, copies: 3, most: 1, keyframes: 0, bytes: 259878, poses: 2198, relates: 4257 },
  "example yard t20": { parts: 18, copies: 2, most: 2, keyframes: 2, bytes: 54014, poses: 994, relates: 276 },
  // the line held (review full): nothing moves
  "example floor t200": { parts: 61, copies: 0, most: 0, keyframes: 0, bytes: 348032, poses: 0, relates: 1035 },
  "example yard t200": { parts: 16, copies: 0, most: 0, keyframes: 0, bytes: 49320, poses: 0, relates: 45 },
  // the heaviest: `npm run perf` times this one (1.0.1, walked as finely as its partners: poses were 48555, relates 135398)
  "nine cells": { parts: 541, copies: 503, most: 132, keyframes: 498, bytes: 1319163, poses: 50099, relates: 138952 },
  // every lane is given every crate: about 10 KB of markup for each of the first crates, 5 KB from the 30th
  "U of 8, 30 items": { parts: 76, copies: 8, most: 1, keyframes: 0, bytes: 789849, poses: 6470, relates: 8232 },
  // belts packed with crates, about two copies a crate (each crate was drawn once per crate on its belt: 625 copies and
  // 796 KB for the packed belt, 2,116 and 2.7 MB for the long one, 961 and 1.25 MB for the U)
  "packed belt": { parts: 50, copies: 49, most: 2, keyframes: 48, bytes: 72784, poses: 44486, relates: 27647 },
  "long belt": { parts: 92, copies: 91, most: 2, keyframes: 90, bytes: 133504, poses: 164770, relates: 117756 },
  "U path belt": { parts: 66, copies: 61, most: 2, keyframes: 60, bytes: 96757, poses: 94633, relates: 77823 },
  // two belts of 25 crates, one lifted over the other: each crate was cut at every jump of the other belt's (1,250
  // copies, 1.6 MB)
  "crossing belts": { parts: 128, copies: 98, most: 2, keyframes: 96, bytes: 161387, poses: 122191, relates: 117611 },
};

const over = (today: number) => Math.max(today + 1, Math.ceil(today * 1.15));

function costOf({ extent, parts, label, unit }: PerfScene): Cost {
  const { __calls: calls } = counted;
  for (const k of Object.keys(calls) as (keyof typeof calls)[]) calls[k] = 0;
  const html = toHtml(isoScene({ extent, parts, label, unit }, "s"));
  return {
    parts: calls.parts,
    copies: calls.copies,
    most: calls.most,
    keyframes: html.match(/@keyframes/g)?.length ?? 0,
    bytes: Buffer.byteLength(html),
    poses: calls.poses,
    relates: calls.relates,
  };
}

const counted = (await import(/* @vite-ignore */ counter.file)) as {
  __calls: { relates: number; poses: number; parts: number; copies: number; most: number };
};

describe("the performance budget", () => {
  const scenes = perfScenes();

  it("the lines counted are in src/core/iso/scene.ts, once each", () => {
    expect(counter.missing).toEqual([]);
  });

  it("every scene measured has today's numbers, and every number has a scene", () => {
    expect(Object.keys(TODAY).sort()).toEqual(scenes.map((s) => s.name).sort());
  });

  // what is counted is exact, but drawing every scene takes a few seconds on a busy machine
  const slow = { timeout: 60_000 };

  it("the counted copy of the scene draws what the scene draws", slow, async () => {
    const actual = await vi.importActual<typeof import("../src/core/iso/scene")>("../src/core/iso/scene");
    for (const { name, extent, parts, label, unit } of scenes) {
      const props = { extent, parts, label, unit };
      expect(toHtml(isoScene(props, "s")) === toHtml(actual.isoScene(props, "s")), name).toBe(true);
    }
  });

  it("a belt's crates are drawn as two copies each at most, in markup that grows with the crates", slow, () => {
    const flat = (parts: IsoChild[]): IsoPart[] =>
      parts.flatMap((p) => (Array.isArray(p) ? flat(p) : p ? [p, ...(p.apart ? flat(p.apart) : [])] : []));
    for (const scene of beltScenes()) {
      const crates = flat(scene.parts).filter((p) => p.travel).length;
      const cost = costOf(scene);
      expect(crates, scene.name).toBeGreaterThan(20);
      expect(cost.copies, scene.name).toBeLessThanOrEqual(2 * crates);
      expect(cost.most, scene.name).toBeLessThanOrEqual(2);
      expect(cost.bytes, scene.name).toBeLessThanOrEqual(4000 * crates);
    }
  });

  for (const scene of scenes)
    it(`${scene.name}: within 15% of today's cost`, slow, () => {
      const cost = costOf(scene);
      const today = TODAY[scene.name];
      const line = `"${scene.name}": ${JSON.stringify(cost).replace(/"(\w+)":/g, "$1: ")}`;
      // PERF_PRINT=1 prints each scene's line, to write into TODAY
      if (process.env.PERF_PRINT) console.log(`  ${line},`);
      expect(today, line).toBeDefined();
      // every scene compares boxes and draws parts: a count of none means the counted copy is not the one drawing
      expect(cost.relates > 0 && cost.parts > 0, `nothing counted: ${line}`).toBe(true);
      const past = (Object.keys(cost) as (keyof Cost)[]).filter((k) => cost[k] > over(today[k]));
      expect(past, `past the budget (today ${JSON.stringify(today)}): now ${line}`).toEqual([]);
    });
});
