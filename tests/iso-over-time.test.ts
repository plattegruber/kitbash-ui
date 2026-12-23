// What the iso kit draws so that motion holds together over time: a crate that arrives joins the back of its row, a
// line's carts and a crane's trolley stop where they are (their motion held, not redrawn somewhere else), a crate
// names where it rests so a change of layout does not send it gliding, and with motion reduced a move waits for nothing.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isoCrane } from "../src/core/iso/crane";
import { arrivalOrder, factoryFloor, placeItems, type FloorItem } from "../src/core/iso/factory-floor";
import { isoScene } from "../src/core/iso/scene";
import type { IsoPart } from "../src/core/iso/scene";
import { toHtml } from "../src/core/vnode";

const ctx = { unit: 32, pid: "t", offset: [0, 0, 0] as [number, number, number] };

describe("arrivalOrder", () => {
  const stations = ["intake", "build", "ship"];
  const slots = (items: FloorItem[]) =>
    Object.fromEntries(
      placeItems(items, stations).map(({ item, slot, more, hidden }) => [
        item.id,
        hidden ? "hidden" : more ? `${slot}+${more}` : slot,
      ]),
    );

  it("puts a crate that arrives at the back of its station's row, behind those waiting", () => {
    const before: FloorItem[] = [
      { id: "A", at: "intake" },
      { id: "B", at: "build" },
      { id: "C", at: "build" },
      { id: "D", at: "build" },
      { id: "E", at: "build" },
    ];
    const first = arrivalOrder(before);
    expect(slots(first)).toMatchObject({ B: 0, C: 1, D: 2, E: 3 });
    // A moves on to build; the app keeps its list in the same order
    const after = before.map((item) => (item.id === "A" ? { ...item, at: "build" } : item));
    const next = arrivalOrder(after, first);
    // the waiting crates keep their places; the newcomer goes under the pile at the back, E on top of it
    expect(slots(next)).toEqual({ B: 0, C: 1, D: 2, E: "3+1", A: "hidden" });
    // as passed in, in array order, A would cut in front
    expect(slots(after)).toMatchObject({ A: 0, B: 1 });
  });

  it("keeps the followed item where it waits when another arrives", () => {
    const first = arrivalOrder([
      { id: "A", at: "intake" },
      { id: "B", at: "build" },
    ]);
    const next = arrivalOrder(
      [
        { id: "A", at: "build" },
        { id: "B", at: "build" },
      ],
      first,
    );
    expect(placeItems(next, stations, "B").map(({ item, slot }) => [item.id, slot])).toEqual([
      ["B", 0],
      ["A", 1],
    ]);
  });

  it("takes each item as it is now, drops those gone, and is the same when nothing moved", () => {
    const first = arrivalOrder([
      { id: "A", at: "build", status: "queued" },
      { id: "B", at: "build" },
    ]);
    const next = arrivalOrder(
      [
        { id: "B", at: "build" },
        { id: "A", at: "build", status: "running" },
        { id: "C", at: "intake" },
      ],
      first,
    );
    expect(next).toEqual([
      { id: "A", at: "build", status: "running" },
      { id: "B", at: "build" },
      { id: "C", at: "intake" },
    ]);
    expect(arrivalOrder(next, next)).toEqual(next);
    expect(arrivalOrder([{ id: "B", at: "build" }], next)).toEqual([{ id: "B", at: "build" }]);
  });

  it("leaves a list with two items of one id as it is", () => {
    const twice = [
      { id: "w", at: "build" },
      { id: "w", at: "ship" },
    ];
    expect(arrivalOrder(twice, [{ id: "w", at: "ship" }])).toEqual(twice);
    expect(arrivalOrder([{ id: "w", at: "build" }], twice)).toEqual([{ id: "w", at: "build" }]);
  });
});

/** Every style that sets an animation in what a part draws. */
const animations = (part: IsoPart) =>
  [...toHtml(part.render(ctx)).matchAll(/animation:\s*([^;"]+)/g)].map((m) => m[1].trim());
const parts = (props: Parameters<typeof factoryFloor>[0]) => factoryFloor(props).parts.flat(3) as IsoPart[];

describe("a FactoryFloor's carts when the line stops", () => {
  const stations = (status: "running" | "idle") => [
    { id: "build", label: "Build", status },
    { id: "ship", label: "Ship", status: "idle" as const },
  ];
  it("hold where they are: their motion pauses (from where they park) instead of being drawn parked", () => {
    const [still] = parts({ stations: stations("idle"), rovers: 1 }).filter((p) => p.key === "rover0");
    expect(still.travel?.clock?.held).toBeDefined();
    expect(animations(still)).toEqual([expect.stringMatching(/^iso-route 18s linear -4\.500s infinite paused/)]);
    // before the line has run, it parks where it always did: half way along its aisle
    expect(toHtml(still.render(ctx))).toMatch(/offset-distance:\s*25(\.0+)?%/);
    const [moving] = parts({ stations: stations("running"), rovers: 1 }).filter((p) => p.key === "rover0");
    expect(moving.travel?.clock).toEqual({ seconds: 18, delay: 0, held: undefined });
    expect(animations(moving)).toEqual([expect.stringMatching(/^iso-route 18s linear -?0\.000s infinite$/)]);
  });
  it("are still drawn as stopped carts, and the scene draws them", () => {
    // two carts park half way and a sixth of the way along their aisles (18 s and 23 s there and back): where each
    // parks is its own, whatever the count (the first half way, as it does alone)
    const html = toHtml(isoScene(factoryFloor({ stations: stations("idle"), rovers: 2 }), "f"));
    expect(html).toMatch(/iso-route 18s linear -4\.500s infinite paused/);
    expect(html).toMatch(/iso-route 23s linear -1\.917s infinite paused/);
  });
});

describe("isoCrane's trolley when it stops", () => {
  const trolley = (status: "running" | "idle", progress?: number) =>
    isoCrane({ at: [1, 1, 0], span: 6, status, carrying: "info", progress }).find((p) => p.footprint[1] === 0.4)!;
  it("holds its travel, paused at the moment of it where `progress` puts it, over the same place drawn still", () => {
    const html = toHtml(trolley("idle").render(ctx));
    expect(animations(trolley("idle"))).toEqual(["iso-travel 5s ease-in-out -2.500s infinite alternate paused"]);
    // with motion reduced the paused travel draws nothing, and the trolley stands where `progress` puts it
    expect(html).toMatch(/transform:\s*translate\(-?[\d.]+px, -?[\d.]+px\)/);
    expect(animations(trolley("running"))).toEqual(["iso-travel 5s ease-in-out infinite alternate"]);
  });
  it("finds the moment of its eased travel at which it has gone `progress` of the way", () => {
    // ease-in-out is cubic-bezier(0.42, 0, 0.58, 1): a quarter of the way along is about 35% into the trip
    const lag = (p: number) => Number(/(-[\d.]+)s infinite/.exec(animations(trolley("idle", p))[0])![1]);
    expect(lag(0)).toBe(-0);
    expect(lag(1)).toBe(-5);
    expect(lag(0.25)).toBeCloseTo(-1.73, 2);
    expect(lag(0.75)).toBeCloseTo(-3.27, 2);
  });
});

describe("a FactoryFloor's crates name where they rest", () => {
  it("by station and place in the row, so a change of layout alone sends none of them gliding", () => {
    const html = toHtml(
      isoScene(
        factoryFloor({
          stations: [
            { id: "build", label: "Build", status: "running" },
            { id: "ship", label: "Ship", status: "idle" },
          ],
          items: [
            { id: "A", at: "build" },
            { id: "B", at: "build" },
            { id: "C", at: "ship" },
          ],
        }),
        "f",
      ),
    );
    expect(new Set(html.match(/data-place="[^"]+"/g))).toEqual(
      new Set(['data-place="build 0"', 'data-place="build 1"', 'data-place="ship 0"']),
    );
  });
});

describe("motion reduced", () => {
  it("leaves no transition waiting: a crate's legs and a lane's showing land in one change", () => {
    const css = readFileSync(new URL("../src/styles/kitbash.css", import.meta.url), "utf8");
    const reduced = /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/.exec(css)![1];
    expect(reduced).toMatch(/transition-delay: 0s !important/);
    expect(reduced).toMatch(/transition-duration: 0\.001ms !important/);
  });
});
