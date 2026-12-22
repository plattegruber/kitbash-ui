import { describe, expect, it } from "vitest";
import { crewPose, focusOf, parseSel, picked, selArg, type Selection } from "../src/example/selection";
import { agents, initialState, step } from "../src/example/sim";

describe("control room selection", () => {
  it("reads and writes the address, and anything else is no selection", () => {
    const all: Selection[] = [
      { kind: "order", n: 418 },
      { kind: "agent", id: "smith-a" },
      { kind: "station", id: "test" },
      { kind: "yard", id: "budget" },
    ];
    for (const sel of all) expect(parseSel(selArg(sel))).toEqual(sel);
    expect(selArg(undefined)).toBeUndefined();
    // old lens addresses, typos and extra parts land on the whole line
    for (const arg of [undefined, "", "board", "floor", "order", "order/x", "agent/nobody", "station/qa", "yard/moon"])
      expect(parseSel(arg)).toBeUndefined();
    expect(parseSel("order/418/extra")).toBeUndefined();
  });

  it("turns what a drawing reports into a selection", () => {
    expect(picked("#421")).toEqual({ kind: "order", n: 421 });
    expect(picked("build")).toEqual({ kind: "station", id: "build" });
    expect(picked("yard:budget")).toEqual({ kind: "yard", id: "budget" });
    expect(picked("yard:tower")).toEqual({ kind: "agent", id: "foreman" });
    expect(picked("smith-b")).toEqual({ kind: "agent", id: "smith-b" });
  });

  it("highlights what a selection touches in every panel", () => {
    const sim = step(initialState(), "t");
    const crew = agents(sim);
    expect(focusOf(undefined, sim)).toEqual({ agents: [] });

    const smith = crew.find((a) => a.name === "smith-a")!;
    expect(smith.status).toBe("running");
    const f = focusOf({ kind: "agent", id: "smith-a" }, sim);
    expect(f).toMatchObject({ station: "build", agents: ["smith-a"], floorSelected: "build" });
    // the floor follows the order the agent works on, only while it works on it
    expect(f.highlight).toBe(`#${smith.order}`);
    expect(focusOf({ kind: "agent", id: "janitor" }, sim).highlight).toBeUndefined();

    const o = focusOf({ kind: "order", n: smith.order! }, sim);
    expect(o).toMatchObject({ order: `#${smith.order}`, station: "build", agents: ["smith-a"] });
    // the floor raises the order's station, and follows the crate in signal while it is worked
    expect(o.floorSelected).toBe("build");
    expect(o.highlight).toBe(`#${smith.order}`);
    const waiting = focusOf({ kind: "order", n: 418 }, sim);
    expect(waiting).toMatchObject({ order: "#418", station: "review", floorSelected: "review" });
    expect(waiting.highlight).toBeUndefined();
    // paused, nothing moves: no pennant
    expect(focusOf({ kind: "order", n: smith.order! }, { ...sim, running: false }).highlight).toBeUndefined();

    expect(focusOf({ kind: "station", id: "build" }, sim)).toMatchObject({
      station: "build",
      agents: ["smith-a", "smith-b"],
      floorSelected: "build",
    });
    expect(focusOf({ kind: "yard", id: "store" }, sim)).toEqual({ agents: [], yard: "store" });
    // a shipped order keeps its selection, with nothing on the floor to frame
    expect(focusOf({ kind: "order", n: 411 }, sim)).toEqual({ order: "#411", agents: [] });
  });

  it("poses the crew by their work, and the foreman by the chat while a turn runs", () => {
    const crew = agents(initialState());
    const by = (name: string) => crew.find((a) => a.name === name)!;
    expect(crewPose(by("smith-a"))).toBe("build");
    expect(crewPose(by("inspector"))).toBe("test");
    expect(crewPose(by("janitor"))).toBe("sleep");
    expect(crewPose(by("foreman"))).toBe("think");
    expect(crewPose(by("foreman"), { status: "running", pose: "search" })).toBe("search");
    expect(crewPose(by("foreman"), { status: "idle" })).toBe("think");
    expect(crewPose({ ...by("smith-a"), status: "blocked" })).toBe("wait");
    expect(crewPose({ ...by("scribe"), status: "idle" })).toBeUndefined();
  });
});
