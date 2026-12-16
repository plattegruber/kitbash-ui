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

  it("holds a paused loop at the page's time it paused, and puts one a renderer remade while paused back there", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    const crate = document.createElement("span"),
      other = document.createElement("span");
    root.append(crate, other);
    const loop = (target: Element, playState: string) => ({
      playState,
      startTime: 0 as number | null,
      currentTime: 0,
      animationName: "iso-route",
      effect: { target, getTiming: () => ({ iterations: Infinity }) },
    });
    const list = [loop(crate, "running"), loop(other, "running")];
    Object.assign(root, { getAnimations: () => list });
    const off = attachMotion(root);
    // the belt stops: both pause, at the moment they stood
    list.forEach((a) => (a.playState = "paused"));
    root.append(document.createElement("i"));
    await new Promise((r) => setTimeout(r));
    const at = list[0].currentTime;
    expect(list[1].currentTime).toBe(at);
    // later the renderer moves the crate: its animation starts again, paused at 0, and is put back
    await new Promise((r) => setTimeout(r, 20));
    list[0] = loop(crate, "paused");
    root.insertBefore(crate, null);
    await new Promise((r) => setTimeout(r));
    expect(list[0].currentTime).toBe(at);
    // the belt runs again: back on the page's clock, and a later stop holds the new moment
    list.forEach((a) => (a.playState = "running"));
    root.append(document.createElement("i"));
    await new Promise((r) => setTimeout(r, 20));
    list.forEach((a) => (a.playState = "paused"));
    root.append(document.createElement("i"));
    await new Promise((r) => setTimeout(r));
    expect(list[0].currentTime).toBeGreaterThan(at);
    expect(list[1].currentTime).toBe(list[0].currentTime);
    off();
    root.remove();
  });

  /** A gliding element, as a lane draws a crate, with a stand-in for `animate` that records each glide. */
  const glider = () => {
    const el = document.createElement("span");
    el.style.transform = "translate(10px, 5px)";
    el.style.transition = "transform 460ms cubic-bezier(0.45, 0, 0.55, 1) 230ms";
    const played: { frames: unknown; timing: unknown; anim: { playState: string; cancel: () => void } }[] = [];
    Object.assign(el, {
      animate: (frames: unknown, timing: unknown) => {
        const anim = {
          playState: "running",
          cancel() {
            this.playState = "idle";
          },
        };
        played.push({ frames, timing, anim });
        return anim;
      },
    });
    return { el, played };
  };
  const settle = () => new Promise((r) => setTimeout(r));
  const timing = { duration: 460, delay: 230, easing: "cubic-bezier(0.45, 0, 0.55, 1)", fill: "backwards" };

  it("plays the glide of an element a renderer moved in the same update, from where it was", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    Object.assign(root, { getAnimations: () => [] });
    const other = document.createElement("span");
    const { el, played } = glider();
    root.append(other, el);
    const off = attachMotion(root);
    // a renderer moves the crate in front of another and sends it on: the move loses the browser's transition
    el.style.transform = "translate(40px, 20px)";
    root.insertBefore(el, other);
    await settle();
    expect(played.map(({ frames, timing }) => [frames, timing])).toEqual([
      [[{ transform: "translate(10px, 5px)" }, { transform: "translate(40px, 20px)" }], timing],
    ]);
    off();
    root.remove();
  });

  it("a second change while a glide plays starts from where the element is, and replaces that glide", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    Object.assign(root, { getAnimations: () => [] });
    const { el, played } = glider();
    root.append(el);
    const off = attachMotion(root);
    el.style.transform = "translate(40px, 20px)";
    await settle();
    // part way along the first glide, the item goes on again
    const real = window.getComputedStyle;
    window.getComputedStyle = ((target: Element) =>
      target === el ? { getPropertyValue: () => "matrix(1, 0, 0, 1, 25, 12)" } : real(target)) as typeof real;
    el.style.transform = "translate(80px, 40px)";
    await settle();
    window.getComputedStyle = real;
    expect(played).toHaveLength(2);
    expect(played[0].anim.playState).toBe("idle");
    expect(played[1].frames).toEqual([
      { transform: "matrix(1, 0, 0, 1, 25, 12)" },
      { transform: "translate(80px, 40px)" },
    ]);
    // once a glide has ended, the next starts from where it rested
    played[1].anim.playState = "finished";
    el.style.transform = "translate(5px, 2px)";
    await settle();
    expect(played[2].frames).toEqual([{ transform: "translate(80px, 40px)" }, { transform: "translate(5px, 2px)" }]);
    off();
    root.remove();
  });

  it("leaves an unchanged element, a new one and a reader who asks for less motion alone", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    Object.assign(root, { getAnimations: () => [] });
    const off = attachMotion(root);
    const { el, played } = glider();
    root.append(el); // new: it appears where it is, as with the browser's transitions
    await settle();
    root.append(document.createElement("i")); // an update elsewhere
    await settle();
    expect(played).toHaveLength(0);
    const real = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes("reduce") })) as typeof real;
    el.style.transform = "translate(40px, 20px)";
    await settle();
    window.matchMedia = real;
    expect(played).toHaveLength(0);
    off();
    root.remove();
  });

  it("does nothing where there are no animations to read", () => {
    const off = attachMotion(document.createElement("div"));
    expect(typeof off).toBe("function");
    off();
  });
});
