import { drawOrder, isoBox, isoScene, toHtml, type IsoChild, type Status, type Vec3 } from "@/core";
import { describe, expect, it } from "vitest";
import { isoCourier, isoVault } from "../src/docs/guide/vault";

const order = (parts: IsoChild[]) => drawOrder(parts).map((p) => p.key ?? "");
const STATUSES: Status[] = ["idle", "queued", "running", "blocked", "failed", "done"];

describe("isoVault and isoCourier", () => {
  it("sort among other parts: the vault behind a crate in front of it, its lamp on its own", () => {
    const keys = order([
      isoBox({ at: [1, 3, 0], size: [1, 1, 1], key: "crate" }),
      isoVault({ at: [1, 1, 0], key: "v" }),
    ]);
    expect(keys.indexOf("v")).toBeLessThan(keys.indexOf("crate"));
    expect(keys).toContain("v-lamp");
  });

  it("draw a courier going round the vault behind it and in front of it", () => {
    // its near leg passes close enough in front that the two overlap on screen (from 2.8 on they only touch, and the
    // scene leaves a pair that never overlaps in any order)
    const route: [Vec3, ...Vec3[]] = [
      [0.5, 0.5, 0],
      [3.9, 0.5, 0],
      [3.9, 2.6, 0],
      [0.5, 2.6, 0],
    ];
    const keys = order([isoVault({ at: [1.2, 1, 0], key: "v" }), isoCourier({ route, key: "pod" })]);
    const v = keys.indexOf("v");
    expect(keys.slice(0, v).some((k) => k.startsWith("pod"))).toBe(true);
    expect(keys.slice(v + 1).some((k) => k.startsWith("pod"))).toBe(true);
  });

  it("paint in tokens only, and never draw NaN", () => {
    for (const status of STATUSES) {
      const parts = [isoVault({ status }), isoCourier({ route: [[0, 3, 0], [4, 3, 0]], status })]; // prettier-ignore
      const html = toHtml(isoScene({ extent: [5, 5, 2], label: "A vault", parts }, "t"));
      expect(html).not.toMatch(/NaN/);
      expect(html).not.toMatch(/(?:fill|stroke)="(?!none|url\(|var\(|currentColor)/);
    }
  });

  it("name themselves and the prop when they cannot draw", () => {
    expect(() => isoVault({ at: [0, Number.NaN, 0] })).toThrow(/isoVault: `at`/);
    expect(() => isoCourier({ route: [] as never })).toThrow(/isoCourier: `route`/);
  });
});
