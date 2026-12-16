// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { attachMotion } from "../src/core/iso/motion";

/** A stand-in for a CSS animation: what attachMotion reads and writes. */
const fake = (playState: string, iterations: number, startTime: number | null) => ({
  playState,
  startTime,
  effect: { getTiming: () => ({ iterations }) },
});

describe("attachMotion", () => {
  it("puts running loops on the page's clock and leaves one-off and paused motion alone", () => {
    const root = document.createElement("div");
    const loop = fake("running", Infinity, 1234),
      once = fake("running", 1, 1234),
      paused = fake("paused", Infinity, null);
    Object.assign(root, { getAnimations: () => [loop, once, paused] });
    const off = attachMotion(root);
    expect([loop.startTime, once.startTime, paused.startTime]).toEqual([0, 1234, null]);
    off();
  });

  it("syncs a loop that starts after an update", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    const list: ReturnType<typeof fake>[] = [];
    Object.assign(root, { getAnimations: () => list });
    const off = attachMotion(root);
    // a renderer remakes an element: its animation starts again, on its own clock
    const late = fake("running", Infinity, 5000);
    list.push(late);
    root.append(document.createElement("span"));
    await new Promise((r) => setTimeout(r));
    expect(late.startTime).toBe(0);
    off();
    root.remove();
  });

  it("plays the glide of an element a renderer moved in the same update, from where it was", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    Object.assign(root, { getAnimations: () => [] });
    const a = document.createElement("span"),
      b = document.createElement("span");
    b.style.transform = "translate(10px, 5px)";
    b.style.transition = "transform 460ms cubic-bezier(0.45, 0, 0.55, 1) 230ms";
    const played: unknown[][] = [];
    Object.assign(b, { animate: (...args: unknown[]) => played.push(args) });
    root.append(a, b);
    const off = attachMotion(root);
    // a renderer moves b in front of a and sends it on: the move loses the transition
    b.style.transform = "translate(40px, 20px)";
    root.insertBefore(b, a);
    await new Promise((r) => setTimeout(r));
    expect(played).toEqual([
      [
        [{ transform: "translate(10px, 5px)" }, { transform: "translate(40px, 20px)" }],
        { duration: 460, delay: 230, easing: "cubic-bezier(0.45, 0, 0.55, 1)", fill: "backwards" },
      ],
    ]);
    // a change without a move is the browser's own transition: nothing more to play
    b.style.transform = "translate(80px, 40px)";
    await new Promise((r) => setTimeout(r));
    expect(played).toHaveLength(1);
    off();
    root.remove();
  });

  it("does nothing where there are no animations to read", () => {
    const off = attachMotion(document.createElement("div"));
    expect(typeof off).toBe("function");
    off();
  });
});
