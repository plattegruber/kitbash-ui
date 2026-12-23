// A station and an item with the same id: `selected` and `onSelect` carry one id, so where the reader selects, one id
// must name one thing. Stages and jobs that both come from tables with integer ids clash (station "2", job "2"): the
// floor framed both as selected and reported "2" for a click on either. Now it says so, at once, with the id.
import { describe, expect, it } from "vitest";
import { factoryFloor, type FactoryFloorProps } from "../src/core/iso/factory-floor";
import { isoScene } from "../src/core/iso/scene";
import { toHtml } from "../src/core/vnode";

const stations: FactoryFloorProps["stations"] = [
  { id: "1", label: "Stage 1", status: "done", variant: "dock" },
  { id: "2", label: "Stage 2", status: "running", variant: "press" },
  { id: "3", label: "Stage 3", status: "idle", variant: "dock" },
];
const clashing = [
  { id: "2", at: "3", status: "queued" as const },
  { id: "7", at: "2", status: "running" as const },
];
const selects = (props: FactoryFloorProps) =>
  [...toHtml(isoScene(factoryFloor(props), "f")).matchAll(/data-select="([^"]*)"[^>]*?aria-current="true"/g)].map(
    (m) => m[1],
  );

describe("factoryFloor ids where the reader selects", () => {
  it("throws, naming the id, when a station and an item share one and the reader selects", () => {
    for (const props of [
      { stations, items: clashing, selectable: true },
      { stations, items: clashing, selected: "7" },
      { stations, items: clashing, selected: "2", selectable: true },
    ])
      expect(() => factoryFloor(props)).toThrow(
        /^factoryFloor: `stations` and `items` share the id "2", so `selected` and `onSelect` cannot tell/,
      );
  });

  it("draws the same ids as before where nothing is selected: they reach no reader", () => {
    expect(() => isoScene(factoryFloor({ stations, items: clashing }), "f")).not.toThrow();
    // React state that starts as null is nothing selected, as undefined is
    expect(() => factoryFloor({ stations, items: clashing, selected: null as never })).not.toThrow();
  });

  it("frames one thing for one id once the ids differ", () => {
    const items = clashing.map((item) => ({ ...item, id: `job-${item.id}` }));
    expect(selects({ stations, items, selectable: true, selected: "2" })).toEqual(["2"]);
    expect(selects({ stations, items, selectable: true, selected: "job-2" })).toEqual(["job-2"]);
  });
});
