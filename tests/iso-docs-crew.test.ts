// The hall of stations with a worker at each (src/docs/crew.ts, docs I-25): each worker stands in sight.
import { describe, expect, it } from "vitest";
import type { IsoChild, IsoPart, ScreenBox } from "../src/core";
import { crewScene } from "../src/docs/crew";
import { initialState } from "../src/docs/sim";

const flat = (parts: IsoChild[]): IsoPart[] =>
  (parts as unknown[])
    .flat(4)
    .filter((p): p is IsoPart => !!p && typeof p === "object")
    .flatMap((p) => [p, ...(p.apart ?? [])]);

describe("the crew hall", () => {
  it("leaves every worker clear of every label, the front row's rising into the row behind", () => {
    const ctx = { unit: 32, pid: "", offset: [0, 0, 0] as [number, number, number] };
    for (const selected of [undefined, "review"]) {
      const parts = flat(crewScene({ stations: initialState().stations, selected }).parts);
      const boxes = (end: string) =>
        parts.filter((p) => p.key?.endsWith(end) && p.screen).map((p): [string, ScreenBox] => [p.key!, p.screen!(ctx)]);
      const crews = boxes("-crew"),
        labels = boxes("-label");
      expect(crews).toHaveLength(6);
      expect(labels).toHaveLength(6);
      const covered = crews.flatMap(([c, a]) =>
        labels
          .filter(([, b]) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3])
          .map(([l]) => `${c} under ${l}`),
      );
      expect(covered).toEqual([]);
    }
  });
});
