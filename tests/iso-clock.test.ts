// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { attachClock } from "../src/core/iso/clock";

/** A stand-in for a CSS animation: what attachClock reads and writes. */
const fake = (playState: string, iterations: number, startTime: number | null) => ({
  playState,
  startTime,
  effect: { getTiming: () => ({ iterations }) },
});

describe("attachClock", () => {
  it("puts running loops on the page's clock and leaves one-off and paused motion alone", () => {
    const root = document.createElement("div");
    const loop = fake("running", Infinity, 1234),
      once = fake("running", 1, 1234),
      paused = fake("paused", Infinity, null);
    Object.assign(root, { getAnimations: () => [loop, once, paused] });
    const off = attachClock(root);
    expect([loop.startTime, once.startTime, paused.startTime]).toEqual([0, 1234, null]);
    off();
  });

  it("syncs a loop that starts after an update", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    const list: ReturnType<typeof fake>[] = [];
    Object.assign(root, { getAnimations: () => list });
    const off = attachClock(root);
    // a renderer remakes an element: its animation starts again, on its own clock
    const late = fake("running", Infinity, 5000);
    list.push(late);
    root.append(document.createElement("span"));
    await new Promise((r) => setTimeout(r));
    expect(late.startTime).toBe(0);
    off();
    root.remove();
  });

  it("does nothing where there are no animations to read", () => {
    const off = attachClock(document.createElement("div"));
    expect(typeof off).toBe("function");
    off();
  });
});
