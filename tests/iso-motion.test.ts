// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { shareLegs } from "../src/core/iso/iso-internal";
import { attachMotion } from "../src/core/iso/motion";
import { isoRack } from "../src/core/iso/rack";
import { isoScene } from "../src/core/iso/scene";
import { toHtml } from "../src/core/vnode";

/** A stand-in for a CSS animation: what attachMotion reads and writes. */
const fake = (playState: string, iterations: number, startTime: number | null) => ({
  playState,
  startTime,
  effect: { getTiming: () => ({ iterations }) },
});

/**
 * A stand-in for a CSS loop that keeps time as a browser's does, on the page's clock (in jsdom, `performance.now()`,
 * which is what attachMotion reads there): its current time runs from its start time at its rate, and a pause holds it.
 */
function clockLoop(
  target: Element | null,
  {
    name = "iso-route",
    duration = 4000,
    delay = 0,
    direction = "normal",
    playState = "running",
    startTime = 0,
  }: {
    name?: string;
    duration?: number;
    delay?: number;
    direction?: string;
    playState?: string;
    startTime?: number;
  } = {},
) {
  let state = playState,
    start = startTime,
    rate = 1,
    frozen = 0;
  const clock = () => performance.now();
  const timing = { iterations: Infinity, duration, delay, direction };
  const loop = {
    animationName: name,
    timing,
    effect: { target, getTiming: () => timing },
    get playState() {
      return state;
    },
    set playState(next: string) {
      if (next === "paused" && state !== "paused") frozen = loop.currentTime;
      if (next === "running" && state === "paused" && rate) start = clock() - frozen / rate;
      state = next;
    },
    get startTime() {
      return start;
    },
    set startTime(t: number) {
      start = t;
    },
    get currentTime(): number {
      return state === "paused" || !rate ? frozen : (clock() - start) * rate;
    },
    set currentTime(t: number) {
      if (state === "paused" || !rate) frozen = t;
      else start = clock() - t / rate;
    },
    get playbackRate() {
      return rate;
    },
    set playbackRate(r: number) {
      const at = loop.currentTime;
      rate = r;
      loop.currentTime = at;
    },
  };
  return loop;
}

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

  it("holds a paused loop where it stood, and puts one a renderer remade while paused back there", async () => {
    // the page's clock, which stands still within a frame
    let page = 1000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    const root = document.createElement("div");
    document.body.append(root);
    const crate = document.createElement("span"),
      other = document.createElement("span");
    root.append(crate, other);
    const list = [clockLoop(crate), clockLoop(other)];
    Object.assign(root, { getAnimations: () => list });
    const off = attachMotion(root);
    page += 20;
    // the belt stops: both pause, where they stood
    list.forEach((a) => (a.playState = "paused"));
    root.append(document.createElement("i"));
    await new Promise((r) => setTimeout(r));
    const at = list[0].currentTime;
    expect(at).toBe(1020);
    expect(list[1].currentTime).toBe(at);
    // later the renderer moves the crate: its animation starts again, paused at 0, and is put back
    page += 20;
    list[0] = clockLoop(crate, { playState: "paused" });
    root.insertBefore(crate, null);
    await new Promise((r) => setTimeout(r));
    expect(list[0].currentTime).toBe(at);
    // the belt runs again, and a later stop holds the new place: both together
    list.forEach((a) => (a.playState = "running"));
    root.append(document.createElement("i"));
    await new Promise((r) => setTimeout(r));
    page += 20;
    list.forEach((a) => (a.playState = "paused"));
    root.append(document.createElement("i"));
    await new Promise((r) => setTimeout(r));
    expect(list[0].currentTime).toBeGreaterThan(at);
    expect(list[1].currentTime).toBe(list[0].currentTime);
    off();
    root.remove();
    clock.mockRestore();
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

  it("plays a `translate` beside a transform as a glide of its own, with its own timing", async () => {
    // a crate past the belt across where a U's line turns: the rest of its x is its y move's `translate`
    const root = document.createElement("div");
    document.body.append(root);
    Object.assign(root, { getAnimations: () => [] });
    const { el, played } = glider();
    el.style.setProperty("translate", "0px 0px");
    el.style.transition = "transform 115ms cubic-bezier(0.45, 0, 0.55, 1) 115ms, translate 460ms linear 230ms";
    root.append(el);
    const off = attachMotion(root);
    el.style.setProperty("translate", "-30px -15px");
    el.style.transform = "translate(10px, 25px)";
    await settle();
    expect(played.map(({ frames, timing }) => [frames, timing])).toEqual([
      [
        [{ transform: "translate(10px, 5px)" }, { transform: "translate(10px, 25px)" }],
        { ...timing, duration: 115, delay: 115 },
      ],
      [[{ translate: "0px" }, { translate: "-30px -15px" }], { ...timing, easing: "linear" }],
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

  /**
   * A crate as a lane draws it: one glider per axis, nested, each with its own leg of the move. `animate` records each
   * glide as a stand-in animation whose clock the test sets, and the page's clock is the test's too.
   */
  const crate = (legs: { delay: number; duration: number }[]) => {
    const played: { el: Element; frames: Keyframe[]; timing: KeyframeAnimationOptions; anim: Fake }[] = [];
    type Fake = {
      playState: string;
      currentTime: number;
      startTime: number | null;
      effect: { getTiming: () => { delay: number } };
      cancel: () => void;
    };
    const els = legs.map(({ delay, duration }) => {
      const el = document.createElement("span");
      el.style.transform = "translate(0px, 0px)";
      el.style.transition = `transform ${duration}ms cubic-bezier(0.45, 0, 0.55, 1) ${delay}ms`;
      Object.assign(el, {
        animate: (frames: Keyframe[], timing: KeyframeAnimationOptions) => {
          const anim: Fake = {
            playState: "running",
            currentTime: 0,
            startTime: null,
            effect: { getTiming: () => ({ delay: Number(timing.delay) }) },
            cancel() {
              this.playState = "idle";
            },
          };
          played.push({ el, frames, timing, anim });
          return anim;
        },
      });
      return el;
    });
    els.reduce((outer, inner) => (outer.append(inner), inner));
    return { els, played };
  };
  /** The page's clock, set by the test, and the time with it (a clock behind the time has stood: see attachMotion). */
  const clock = (at: number) => {
    Object.defineProperty(document, "timeline", { value: { currentTime: at }, configurable: true });
    vi.spyOn(performance, "now").mockReturnValue(at);
  };
  afterEach(() => vi.restoreAllMocks());

  it("a glide sent on while it moves carries on at once, at its speed, instead of waiting out its delay again", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    Object.assign(root, { getAnimations: () => [] });
    const {
      els: [el],
      played,
    } = crate([{ delay: 230, duration: 460 }]);
    root.append(el);
    clock(1000);
    const off = attachMotion(root);
    el.style.transform = "translate(100px, 0px)";
    await settle();
    expect(played[0].timing.delay).toBe(230);
    // 300 ms on it is moving at 100 px in 460 ms; the browser's own transition runs under it
    const real = window.getComputedStyle;
    window.getComputedStyle = ((target: Element) =>
      target === el
        ? { getPropertyValue: () => `matrix(1, 0, 0, 1, ${((played[0].anim.currentTime - 230) / 460) * 100}, 0)` }
        : real(target)) as typeof real;
    const css = { transitionProperty: "transform", playState: "running", cancel: () => (css.playState = "idle") };
    Object.assign(el, { getAnimations: () => [css] });
    clock(1300);
    played[0].anim.currentTime = 300;
    el.style.transform = "translate(200px, 0px)";
    await settle();
    expect(played[0].anim.playState).toBe("idle");
    expect(played[1].frames).toEqual([
      { transform: "matrix(1, 0, 0, 1, 15.217391304347828, 0)" },
      { transform: "translate(200px)" },
    ]);
    // no wait, and it sets off at the speed it had: 100/460 px a ms over the 184.8 px left, in 460 ms
    expect(played[1].timing).toMatchObject({ delay: 0, duration: 460 });
    expect(played[1].timing.easing).toBe("cubic-bezier(0.333, 0.180, 0.55, 1)");
    expect(played[1].anim.startTime).toBe(1300);
    // and the browser's own transition, which would outlast it and show once it ends, is gone
    expect(css.playState).toBe("idle");
    // sent back the way it came, it has to stop and turn: from rest, still without a wait
    clock(1400);
    played[1].anim.currentTime = 100;
    played[1].anim.effect = { getTiming: () => ({ delay: 0 }) };
    window.getComputedStyle = ((target: Element) =>
      target === el ? { getPropertyValue: () => "matrix(1, 0, 0, 1, 60, 0)" } : real(target)) as typeof real;
    el.style.transform = "translate(0px, 0px)";
    await settle();
    window.getComputedStyle = real;
    expect(played[2].timing).toMatchObject({ delay: 0, easing: "cubic-bezier(0.45, 0, 0.55, 1)" });
    off();
    root.remove();
    Reflect.deleteProperty(document, "timeline");
  });

  it("a number sent on while it glides carries on at its speed too (a stacker's run, in units)", async () => {
    // the stacker's run and lift are registered numbers in grid units: read as no translation, a count that changed
    // again while it glided to its slot stopped it dead and set it off again from rest
    const root = document.createElement("div");
    document.body.append(root);
    Object.assign(root, { getAnimations: () => [] });
    const el = document.createElement("span");
    el.style.setProperty("--iso-stack-dx", "0.000");
    el.style.transition = "--iso-stack-dx 600ms cubic-bezier(0.6, 0, 0.35, 1)";
    type Played = { frames: unknown; timing: { easing: string; delay: number }; anim: Record<string, unknown> };
    const played: Played[] = [];
    Object.assign(el, {
      getAnimations: () => [],
      animate: (frames: unknown, timing: Played["timing"]) => {
        const anim = { playState: "running", currentTime: 0, cancel: () => (anim.playState = "idle") };
        played.push({ frames, timing, anim });
        return anim;
      },
    });
    root.append(el);
    clock(1000);
    const off = attachMotion(root);
    el.style.setProperty("--iso-stack-dx", "1.000");
    await settle();
    expect(played[0].timing.easing).toBe("cubic-bezier(0.6, 0, 0.35, 1)");
    // 300 ms on it is half way, at an even 1/600 a ms (the browser serialises a number as it likes)
    const real = window.getComputedStyle;
    window.getComputedStyle = ((target: Element) =>
      target === el
        ? { getPropertyValue: () => String(Number(played[0].anim.currentTime) / 600) }
        : real(target)) as typeof real;
    clock(1300);
    played[0].anim.currentTime = 300;
    el.style.setProperty("--iso-stack-dx", "2.000");
    await settle();
    window.getComputedStyle = real;
    expect(played[1].frames).toEqual([{ "--iso-stack-dx": "0.5" }, { "--iso-stack-dx": "2.000" }]);
    // 1/600 a ms over the 1.5 left in 600 ms: a slope of 2/3 at its start, not from rest
    expect(played[1].timing).toMatchObject({ delay: 0, easing: "cubic-bezier(0.333, 0.222, 0.35, 1)" });
    off();
    root.remove();
    Reflect.deleteProperty(document, "timeline");
  });

  // Firefox stops the page's clock while nothing on the page animates, and it jumps to the time once something does: a
  // glide timed from where the clock stood would be over before it shows, and the crate would land at once.
  it("starts a glide at the time when the page's clock stood while nothing animated", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    Object.assign(root, { getAnimations: () => [] });
    const {
      els: [el],
      played,
    } = crate([{ delay: 230, duration: 460 }]);
    root.append(el);
    clock(1000);
    const off = attachMotion(root);
    // 3 s on, the clock still reads 1000
    vi.spyOn(performance, "now").mockReturnValue(4000);
    el.style.transform = "translate(100px, 0px)";
    await settle();
    expect(played[0].anim.startTime).toBe(4000);
    // a clock a frame behind the time is the clock as it runs: a glide is timed by it
    clock(5000);
    vi.spyOn(performance, "now").mockReturnValue(5016);
    el.style.transform = "translate(0px, 0px)";
    await settle();
    expect(played[1].anim.startTime).toBe(5000);
    off();
    root.remove();
    Reflect.deleteProperty(document, "timeline");
  });

  it("a glide sent on in its last moments carries on at the speed it has, not at a rush toward the new place", async () => {
    // a glide of 100 px in 460 ms at an even speed, after 230 ms of wait; past its end the element reads as its own
    // value (it fills only backwards), which by then is already the new place
    for (const left of [10, 16, 1]) {
      const root = document.createElement("div");
      document.body.append(root);
      Object.assign(root, { getAnimations: () => [] });
      const {
        els: [el],
        played,
      } = crate([{ delay: 230, duration: 460 }]);
      root.append(el);
      clock(1000);
      const off = attachMotion(root);
      el.style.transform = "translate(100px, 0px)";
      await settle();
      const real = window.getComputedStyle;
      window.getComputedStyle = ((target: Element) => {
        if (target !== el) return real(target);
        const t = played[0].anim.currentTime;
        const x = t > 690 ? parseFloat(el.style.transform.slice(10)) : (Math.max(0, t - 230) / 460) * 100;
        return { getPropertyValue: () => `matrix(1, 0, 0, 1, ${x}, 0)` };
      }) as typeof real;
      clock(1690 - left);
      played[0].anim.currentTime = 690 - left;
      el.style.transform = "translate(200px, 0px)";
      await settle();
      window.getComputedStyle = real;
      // it goes on at 100/460 px a ms over the ~100 px left, in 460 ms: a slope of about 1, not about 28
      const [, y1] = /cubic-bezier\(([\d.]+), ([\d.]+)/.exec(String(played[1].timing.easing))!.slice(1).map(Number);
      expect(y1, `${left} ms left`).toBeGreaterThan(0.3);
      expect(y1, `${left} ms left`).toBeLessThan(0.34);
      // and the glide it took over from is where it was, not moved on
      expect(played[0].anim.currentTime).toBe(690 - left);
      off();
      root.remove();
      Reflect.deleteProperty(document, "timeline");
    }
  });

  it("a glide sent on exactly at its end, or as it sets off, starts at (almost) rest", async () => {
    for (const t of [690, 230]) {
      const root = document.createElement("div");
      document.body.append(root);
      Object.assign(root, { getAnimations: () => [] });
      const {
        els: [el],
        played,
      } = crate([{ delay: 230, duration: 460 }]);
      root.append(el);
      clock(1000);
      const off = attachMotion(root);
      el.style.transform = "translate(100px, 0px)";
      await settle();
      const real = window.getComputedStyle;
      // an eased glide: at rest at either end
      window.getComputedStyle = ((target: Element) => {
        if (target !== el) return real(target);
        const at = played[0].anim.currentTime;
        const p = Math.min(1, Math.max(0, (at - 230) / 460));
        const x = at > 690 ? parseFloat(el.style.transform.slice(10)) : (100 * (1 - Math.cos(Math.PI * p))) / 2;
        return { getPropertyValue: () => `matrix(1, 0, 0, 1, ${x}, 0)` };
      }) as typeof real;
      clock(1000 + t);
      played[0].anim.currentTime = t;
      el.style.transform = "translate(200px, 0px)";
      await settle();
      window.getComputedStyle = real;
      const easing = String(played[1].timing.easing);
      if (t === 230) expect(easing).toBe("cubic-bezier(0.45, 0, 0.55, 1)");
      // at the end it has all but stopped: the new glide leaves gently, not at full slope (y1 1) as if it raced there
      else expect(Number(/cubic-bezier\([\d.]+, ([\d.]+)/.exec(easing)![1]), easing).toBeLessThan(0.05);
      off();
      root.remove();
      Reflect.deleteProperty(document, "timeline");
    }
  });

  it("keeps a crate's legs in order when it is sent on, and counts the wait it has served", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    Object.assign(root, { getAnimations: () => [] });
    // across, then along, then (with the along leg) up: as a lane moves a crate that arrives along x
    const { els, played } = crate([
      { delay: 0, duration: 230 },
      { delay: 230, duration: 460 },
      { delay: 230, duration: 460 },
    ]);
    const [across, along, up] = els;
    root.append(across);
    clock(1000);
    const off = attachMotion(root);
    const real = window.getComputedStyle;
    window.getComputedStyle = ((target: Element) =>
      els.includes(target as HTMLElement)
        ? { getPropertyValue: () => "matrix(1, 0, 0, 1, 3, 0)" }
        : real(target)) as typeof real;
    const timing = (el: Element) => played.filter((p) => p.el === el).at(-1)!.timing;
    const at = (ms: number) => {
      clock(1000 + ms);
      for (const { anim, timing } of played) {
        anim.currentTime = 1000 + ms - (anim.startTime ?? 1000);
        if (anim.playState === "running" && anim.currentTime >= Number(timing.delay) + Number(timing.duration))
          anim.playState = "finished";
      }
    };
    // only along: its leg waits for the one across, even though that one has nowhere to go
    along.style.transform = "translate(100px, 0px)";
    await settle();
    expect(timing(along).delay).toBe(230);
    // sent on twice more within 300 ms, it still sets off 230 ms after the first
    at(100);
    along.style.transform = "translate(200px, 0px)";
    await settle();
    expect(timing(along).delay).toBe(130);
    at(200);
    along.style.transform = "translate(300px, 0px)";
    await settle();
    expect(timing(along).delay).toBe(30);
    // moving along, it turns a corner and rises: along carries on, up goes with it, across moves now
    at(500);
    across.style.transform = "translate(0px, 50px)";
    along.style.transform = "translate(400px, 0px)";
    up.style.transform = "translate(0px, -20px)";
    await settle();
    expect([timing(across).delay, timing(along).delay, timing(up).delay]).toEqual([0, 0, 0]);
    // all at rest, it moves across and along; while it moves across, it is sent across further: across begins its
    // leg again from where it is, and along waits for it
    at(5000);
    across.style.transform = "translate(0px, 0px)";
    along.style.transform = "translate(0px, 0px)";
    await settle();
    expect([timing(across).delay, timing(along).delay]).toEqual([0, 230]);
    at(5100);
    across.style.transform = "translate(0px, 80px)";
    along.style.transform = "translate(50px, 0px)";
    await settle();
    expect([timing(across).delay, timing(along).delay]).toEqual([0, 230]);
    // the same once more: nothing changes, nothing plays
    const count = played.length;
    at(5200);
    across.style.transform = "translate(0px, 80px)";
    await settle();
    expect(played).toHaveLength(count);
    window.getComputedStyle = real;
    off();
    root.remove();
    Reflect.deleteProperty(document, "timeline");
  });

  it("shares the time of a move's legs by how far each goes, one after another, and keeps the rest in their place", () => {
    // along a row, across, along the other: 10, 4 and 6 long, written as 85, 115 and 460 ms from 30 ms
    const legs = [
      { delay: 30, duration: 85, length: 10 },
      { delay: 115, duration: 115, length: 4 },
      { delay: 230, duration: 460, length: 6 },
    ];
    const { legs: shared, warp } = shareLegs(legs);
    expect(shared).toEqual([
      { delay: 30, duration: 330 },
      { delay: 360, duration: 132 },
      { delay: 492, duration: 198 },
    ]);
    // the ends of the legs move with them; a moment inside one keeps its distance from the nearer end of its leg
    expect([0, 30, 115, 230, 690].map(warp)).toEqual([0, 30, 360, 492, 690]);
    expect([60, 200, 660].map(warp)).toEqual([60, 462, 660]);
    // legs written to run at once go together, as far as the furthest; one leg, or none that goes anywhere, as written
    expect(
      shareLegs([
        { delay: 0, duration: 230, length: 0 },
        { delay: 0, duration: 230, length: 3 },
        { delay: 230, duration: 460, length: 1 },
      ]).legs,
    ).toEqual([
      { delay: 0, duration: 517.5 },
      { delay: 0, duration: 517.5 },
      { delay: 517.5, duration: 172.5 },
    ]);
    expect(shareLegs([{ delay: 230, duration: 460, length: 5 }]).legs).toEqual([{ delay: 230, duration: 460 }]);
    expect(shareLegs(legs.map((l) => ({ ...l, length: 0 }))).legs).toEqual(
      legs.map(({ delay, duration }) => ({ delay, duration })),
    );
  });

  it("plays the legs of a crate changing rows at one pace, and its showing in a lane and its lift in their place", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    Object.assign(root, { getAnimations: () => [] });
    // along x to the belt across, across (and along the other row, in its `translate`), and up: as a lane draws it
    const { els, played } = crate([
      { delay: 30, duration: 85 },
      { delay: 115, duration: 115 },
      { delay: 0, duration: 30 },
    ]);
    const [outer, middle, inner] = els;
    for (const el of [outer, middle]) el.setAttribute("data-leg", "");
    middle.style.setProperty("translate", "0px 0px");
    middle.style.transition += ", translate 460ms cubic-bezier(0.45, 0, 0.55, 1) 230ms";
    outer.style.visibility = "hidden";
    outer.style.transition += ", visibility 1ms linear 115ms";
    root.append(outer);
    const off = attachMotion(root);
    // 335, 134 and 201 px: a half, a fifth and three tenths of the way
    outer.style.transform = "translate(300px, 150px)";
    outer.style.visibility = "visible";
    middle.style.transform = "translate(-120px, 60px)";
    middle.style.setProperty("translate", "-180px -90px");
    inner.style.transform = "translate(0px, -12px)";
    await settle();
    const timing = (el: Element, prop: string) => {
      const p = played.find((p) => p.el === el && prop in p.frames[0])!;
      return [Math.round(Number(p.timing.delay)), Math.round(Number(p.timing.duration))];
    };
    expect(timing(outer, "transform")).toEqual([30, 330]);
    expect(timing(middle, "transform")).toEqual([360, 132]);
    expect(timing(middle, "translate")).toEqual([492, 198]);
    // shown as it sets off across, and up off the floor before it sets off at all
    expect(timing(outer, "visibility")).toEqual([360, 1]);
    expect(timing(inner, "transform")).toEqual([0, 30]);
    // unmarked, the same move plays as written
    for (const p of played) p.anim.playState = "finished";
    for (const el of [outer, middle]) el.removeAttribute("data-leg");
    outer.style.transform = "translate(0px, 0px)";
    middle.style.transform = "translate(0px, 0px)";
    await settle();
    expect(played.at(-2)!.timing).toMatchObject({ delay: 30, duration: 85 });
    expect(played.at(-1)!.timing).toMatchObject({ delay: 115, duration: 115 });
    off();
    root.remove();
  });

  /**
   * A crate changing rows, as a lane draws it, sent along x to the belt across, across, and along the other row (335,
   * 134 and 201 px, shared as 30–360, 360–492 and 492–690 ms), then sent further along the other row at `ms`, where it
   * stands at `where`. Returns the glides played for the second change, by leg, as [delay, duration] from then.
   */
  const redirect = async (ms: number, where: Record<string, string>) => {
    const root = document.createElement("div");
    document.body.append(root);
    Object.assign(root, { getAnimations: () => [] });
    const { els, played } = crate([
      { delay: 30, duration: 85 },
      { delay: 115, duration: 115 },
      { delay: 0, duration: 30 },
    ]);
    const [outer, middle, inner] = els;
    for (const el of [outer, middle]) el.setAttribute("data-leg", "");
    middle.style.setProperty("translate", "0px 0px");
    middle.style.transition += ", translate 460ms cubic-bezier(0.45, 0, 0.55, 1) 230ms";
    outer.style.visibility = "hidden";
    outer.style.transition += ", visibility 1ms linear 115ms";
    root.append(outer);
    clock(1000);
    const off = attachMotion(root);
    outer.style.transform = "translate(300px, 150px)";
    outer.style.visibility = "visible";
    middle.style.transform = "translate(-120px, 60px)";
    middle.style.setProperty("translate", "-180px -90px");
    inner.style.transform = "translate(0px, -12px)";
    await settle();
    const first = played.length;
    // `ms` on: each glide where its clock says, and the crate where the test puts it
    clock(1000 + ms);
    for (const { anim, timing } of played) {
      anim.currentTime = ms;
      if (ms >= Number(timing.delay) + Number(timing.duration)) anim.playState = "finished";
    }
    const real = window.getComputedStyle;
    window.getComputedStyle = ((target: Element) => {
      const name = target === outer ? "outer" : target === middle ? "middle" : target === inner ? "inner" : null;
      if (!name) return real(target);
      return {
        getPropertyValue: (prop: string) =>
          where[`${name} ${prop}`] ?? (target as HTMLElement).style.getPropertyValue(prop),
      };
    }) as typeof real;
    middle.style.setProperty("translate", "-240px -120px");
    await settle();
    window.getComputedStyle = real;
    const again = played.slice(first);
    const leg = (el: Element, prop: string) => {
      const p = again.find((p) => p.el === el && prop in p.frames[0]);
      return p && [Math.round(Number(p.timing.delay)), Math.round(Number(p.timing.duration))];
    };
    off();
    root.remove();
    Reflect.deleteProperty(document, "timeline");
    return {
      xa: leg(outer, "transform"),
      y: leg(middle, "transform"),
      xb: leg(middle, "translate"),
      shown: leg(outer, "visibility"),
      lift: leg(inner, "transform"),
    };
  };

  it("sent on in the first leg of a move changing rows, shares all of what is left again, and cuts no corner", async () => {
    // half way along its row: 168 px left of it, 134 across, and now 268 along the other row, in the 660 ms of a move
    const legs = await redirect(200, {
      "outer transform": "matrix(1, 0, 0, 1, 150, 75)",
      "outer visibility": "hidden",
      "middle transform": "matrix(1, 0, 0, 1, 0, 0)",
      "middle translate": "0px",
    });
    expect(legs.xa).toEqual([0, 194]);
    expect(legs.y).toEqual([194, 155]);
    expect(legs.xb).toEqual([349, 311]);
    // it still shows as it sets off across, and its lift, long done, is not played again
    expect(legs.shown).toEqual([194, 1]);
    expect(legs.lift).toBeUndefined();
  });

  it("sent on in the second leg of a move changing rows, goes on across first, then along the other row", async () => {
    // half way across: its leg along the first row is done, 67 px across are left, then 268 along the other row
    const legs = await redirect(426, {
      "middle transform": "matrix(1, 0, 0, 1, -60, 30)",
      "middle translate": "0px",
    });
    expect(legs.xa).toBeUndefined();
    expect(legs.y).toEqual([0, 115]);
    expect(legs.xb).toEqual([115, 460]);
    expect(legs.shown).toBeUndefined();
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

  it("a crate that names its place stands in its new place at once when only the drawing moved under it", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    Object.assign(root, { getAnimations: () => [] });
    const { el, played } = glider();
    el.setAttribute("data-place", "ship 0");
    root.append(el);
    const off = attachMotion(root);
    // another unit, or a station added before it: the same place, somewhere else on screen
    el.style.transform = "translate(30px, 15px)";
    await settle();
    expect(played).toHaveLength(0);
    // sent on: it glides
    el.setAttribute("data-place", "ship 1");
    el.style.transform = "translate(50px, 25px)";
    await settle();
    expect(played.map(({ frames }) => frames)).toEqual([
      [{ transform: "translate(30px, 15px)" }, { transform: "translate(50px, 25px)" }],
    ]);
    // the layout moves while it glides: the glide gives way, and it stands where it rests now
    el.style.transform = "translate(40px, 20px)";
    await settle();
    expect(played).toHaveLength(1);
    expect(played[0].anim.playState).toBe("idle");
    off();
    root.remove();
  });

  it("forgets an element that stops gliding: given a glide again, it is new (a stacker stopped, then set off)", async () => {
    // a stopped stacker draws no run and names no slot: set off again at another, it was played a glide from the slot
    // it stored into before it stopped, shown there at once a bay and a shelf away from where it was parked
    const root = document.createElement("div");
    document.body.append(root);
    Object.assign(root, { getAnimations: () => [] });
    const { el, played } = glider();
    el.setAttribute("data-place", "3");
    root.append(el);
    const off = attachMotion(root);
    el.removeAttribute("style");
    el.removeAttribute("data-place");
    await settle();
    // set off for another slot: the browser's own transition takes it out from where it stands
    el.setAttribute("data-place", "25");
    el.style.transform = "translate(50px, 25px)";
    el.style.transition = "transform 460ms cubic-bezier(0.45, 0, 0.55, 1) 230ms";
    await settle();
    expect(played).toEqual([]);
    // and on to the next slot from there, in a glide
    el.setAttribute("data-place", "26");
    el.style.transform = "translate(60px, 30px)";
    await settle();
    expect(played.map(({ frames }) => frames)).toEqual([
      [{ transform: "translate(50px, 25px)" }, { transform: "translate(60px, 30px)" }],
    ]);
    off();
    root.remove();
  });

  it("a running stacker stands at its slot at once when the unit changes, and glides only to a new slot", async () => {
    // its run and lift were px at the scene's unit: another unit made it glide off its slot for 600 ms
    const draw = (unit: number, count: number) => {
      const box = document.createElement("div");
      box.innerHTML = toHtml(
        isoScene(
          {
            extent: [6, 3, 3],
            unit,
            label: "store",
            parts: [isoRack({ at: [0.5, 0.5, 0], bays: 8, levels: 4, count, status: "running", stacker: true })],
          },
          "s",
        ),
      );
      return [...box.querySelectorAll<SVGElement>('g[style*="--iso-stack-"]')];
    };
    const root = document.createElement("div");
    document.body.append(root);
    Object.assign(root, { getAnimations: () => [] });
    const shown = draw(40, 27);
    expect(shown).toHaveLength(2);
    root.append(shown[0]);
    const played: unknown[] = [];
    for (const el of shown) Object.assign(el, { animate: (frames: unknown) => (played.push(frames), { cancel() {} }) });
    const off = attachMotion(root);
    // a renderer updates the stacker and its carriage in place
    const update = (unit: number, count: number) =>
      draw(unit, count).forEach((next, k) => {
        for (const { name, value } of [...next.attributes]) shown[k].setAttribute(name, value);
      });
    update(28, 27);
    await settle();
    expect(played).toEqual([]);
    // the count changes: on to the slot after the new last full one, in a glide
    update(28, 31);
    await settle();
    expect(played.length).toBeGreaterThan(0);
    off();
    root.remove();
  });

  it("does nothing where there are no animations to read", () => {
    const off = attachMotion(document.createElement("div"));
    expect(typeof off).toBe("function");
    off();
  });
});

describe("attachMotion over time", () => {
  const settle = (ms = 0) => new Promise((r) => setTimeout(r, ms));
  // a page's clock a test set (most go by the time alone, as a page whose clock is the time)
  afterEach(() => void Reflect.deleteProperty(document, "timeline"));
  const scene = (list: ReturnType<typeof clockLoop>[]) => {
    const root = document.createElement("div");
    document.body.append(root);
    Object.assign(root, { getAnimations: () => list });
    return root;
  };
  /** Where a loop is in its cycle of `cycle` ms: its current time less its delay. */
  const place = (a: ReturnType<typeof clockLoop>, cycle: number) =>
    (((a.currentTime - a.timing.delay) % cycle) + cycle) % cycle;

  it("puts loops on the page's clock when they start with nothing changed under it (shown from a hidden box)", async () => {
    const list: ReturnType<typeof clockLoop>[] = [];
    const root = scene(list);
    const off = attachMotion(root);
    // a closed Collapsible opens: the browser starts the scene's loops, and nothing under the scene changes
    const child = root.appendChild(document.createElement("span"));
    await settle();
    list.push(clockLoop(child, { startTime: 3000 }), clockLoop(child, { name: "iso-press", startTime: 3000 }));
    child.dispatchEvent(new Event("animationstart", { bubbles: true }));
    expect(list.map((a) => a.startTime)).toEqual([0, 0]);
    off();
    root.remove();
  });

  it("puts loops on the page's clock before the first frame a box shown from hidden paints (its size is told)", async () => {
    // a ResizeObserver as a browser's: told of a box's size after layout, before the frame is painted
    const observers: { fn: ResizeObserverCallback; on: Set<Element> }[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        o: (typeof observers)[number];
        constructor(fn: ResizeObserverCallback) {
          observers.push((this.o = { fn, on: new Set() }));
        }
        observe(el: Element) {
          this.o.on.add(el);
        }
        unobserve(el: Element) {
          this.o.on.delete(el);
        }
        disconnect() {
          this.o.on.clear();
        }
      },
    );
    const tell = (el: Element, width: number) =>
      observers
        .filter((o) => o.on.has(el))
        .forEach((o) => o.fn([{ target: el, contentRect: { width, height: width / 2 } } as never], {} as never));
    const list: ReturnType<typeof clockLoop>[] = [];
    // a shell's wrapper draws no box of its own (`display: contents`): the scene's does
    const root = scene(list);
    const svg = root.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "svg"));
    const off = attachMotion(root);
    tell(svg, 0);
    // a closed Collapsible opens: the browser starts the scene's loops as it lays the box out, and tells of them
    // (animationstart) only once that frame is on screen
    list.push(clockLoop(svg, { startTime: 3000 }), clockLoop(svg, { name: "iso-press", startTime: 3000 }));
    tell(root, 0);
    tell(svg, 800);
    expect(list.map((a) => a.startTime)).toEqual([0, 0]);
    // a box that only changes size is left alone, as is one hidden again
    list.push(clockLoop(svg, { name: "iso-ring", startTime: 120 }));
    tell(svg, 600);
    tell(svg, 0);
    expect(list[2].startTime).toBe(120);
    off();
    expect(observers.every((o) => !o.on.size)).toBe(true);
    vi.unstubAllGlobals();
    root.remove();
  });

  it("puts loops on the page's clock when reduced motion is turned off", async () => {
    const listeners: (() => void)[] = [];
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: false,
      media: q,
      addEventListener: (_: string, fn: () => void) => listeners.push(fn),
      removeEventListener: (_: string, fn: () => void) => listeners.splice(listeners.indexOf(fn), 1),
    }));
    const list: ReturnType<typeof clockLoop>[] = [];
    const root = scene(list);
    const off = attachMotion(root);
    // the loops were one-offs while motion was reduced; now they loop again, from when they were made
    list.push(clockLoop(null, { startTime: 551 }));
    listeners.forEach((fn) => fn());
    expect(list[0].startTime).toBe(0);
    off();
    expect(listeners).toHaveLength(0);
    vi.unstubAllGlobals();
    root.remove();
  });

  it("leaves a paused loop it never saw run where its part put it (a crane's `progress`)", async () => {
    // a stopped crane, drawn from the moment of its travel at which it stands at its `progress`
    const trolley = clockLoop(null, { name: "iso-travel", duration: 5000, delay: -2500, playState: "paused" });
    const root = scene([trolley]);
    await settle(10);
    const off = attachMotion(root);
    expect(trolley.currentTime).toBe(0);
    off();
    root.remove();
  });

  it("holds a loop that stops where it stood, though its part draws it stopped with another delay", async () => {
    // the page's clock stands still meanwhile: where the cart stood is read once, and must not move on with the time a
    // loaded machine takes to run the test
    const clock = vi.spyOn(performance, "now").mockImplementation(() => 7000);
    const cart = document.createElement("span"),
      copy = document.createElement("span");
    const list = [clockLoop(cart, { duration: 18000 })];
    const root = scene(list);
    root.append(cart);
    const off = attachMotion(root);
    await settle(30);
    // the line stops: the cart's loop pauses, now drawn from the moment at which it would park; and the scene makes
    // another copy of the cart, paused, from the same moment
    const at = place(list[0], 18000);
    list[0].playState = "paused";
    list[0].timing.delay = -4500;
    list.push(clockLoop(copy, { duration: 18000, delay: -4500, playState: "paused" }));
    root.append(copy);
    await settle();
    expect(place(list[0], 18000)).toBeCloseTo(at, 0);
    expect(place(list[1], 18000)).toBeCloseTo(at, 0);
    // never before the start of its first cycle, where it would not be drawn at all
    expect(list[0].currentTime).toBeGreaterThanOrEqual(0);
    off();
    root.remove();
    clock.mockRestore();
  });

  it("sets a held loop off from where it stood, and brings it back onto the page's clock without a jump", async () => {
    let page = 1000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    const cart = document.createElement("span");
    const list = [clockLoop(cart, { duration: 4000 })];
    const root = scene(list);
    root.append(cart);
    const off = attachMotion(root);
    list[0].playState = "paused";
    root.append(document.createElement("i"));
    await settle();
    const stood = place(list[0], 4000);
    // 300 ms later the line runs again
    page += 300;
    list[0].playState = "running";
    list[0].startTime = 12345;
    root.append(document.createElement("i"));
    await settle();
    expect(place(list[0], 4000)).toBe(stood);
    // it gains on the clock, at no more than three times its pace, and keeps where it is going
    expect(list[0].playbackRate).toBeGreaterThan(1);
    expect(list[0].playbackRate).toBeLessThanOrEqual(3);
    page += 350;
    const halfway = place(list[0], 4000);
    expect(halfway).toBeGreaterThan(stood + 350);
    // in a while it is on the page's clock again, at its own pace, where it had got to
    page += 350;
    const there = place(list[0], 4000);
    await settle(800);
    expect(list[0].startTime).toBe(0);
    expect(list[0].playbackRate).toBe(1);
    expect(place(list[0], 4000)).toBeCloseTo(there, 6);
    expect(there).toBe(page % 4000);
    off();
    root.remove();
    clock.mockRestore();
  });

  // A held mover's copies are cut where it stands in a different place in the order, and the scene cuts them otherwise
  // once it stops (its partners keep time with it another way): each copy's visibility loop then has new keyframes, so a
  // new name. It must stand where its route loop stands, or the copy on show is not the one for where the mover is.
  it("stands a copy's visibility, new as its mover stops, where the copy's route loop stopped", async () => {
    let page = 5300;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    const cart = document.createElement("span");
    const list = [
      clockLoop(cart, { duration: 8000, delay: -4000 }),
      clockLoop(cart, { name: "iso-vis-a", duration: 8000, delay: -4000 }),
    ];
    const root = scene(list);
    root.append(cart);
    const off = attachMotion(root);
    await settle();
    const at = place(list[0], 8000);
    expect(at).toBe(1300);
    // it stops: its route loop pauses, drawn from where its `progress` puts it, and its visibility is another loop
    list[0].playState = "paused";
    list[0].timing.delay = -800;
    list.splice(1, 1, clockLoop(cart, { name: "iso-vis-b", duration: 8000, delay: -800, playState: "paused" }));
    root.append(document.createElement("i"));
    await settle();
    expect(list.map((a) => place(a, 8000))).toEqual([at, at]);
    off();
    root.remove();
    clock.mockRestore();
  });

  it("forgets, once a mover runs again, where the loops it had while it stood were held", async () => {
    let page = 1000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    const cart = document.createElement("span");
    // never seen running: it stands where its `progress` puts it, 800 ms into its cycle
    const list = [
      clockLoop(cart, { duration: 8000, delay: -800, playState: "paused" }),
      clockLoop(cart, { name: "iso-vis-a", duration: 8000, delay: -800, playState: "paused" }),
    ];
    const root = scene(list);
    root.append(cart);
    const off = attachMotion(root);
    await settle();
    expect(list.map((a) => place(a, 8000))).toEqual([800, 800]);
    // it runs, its copies cut otherwise (another visibility), on its way back onto the page's clock
    list[0].playState = "running";
    list[0].timing.delay = -4000;
    list.splice(1, 1, clockLoop(cart, { name: "iso-vis-c", duration: 8000, delay: -4000, startTime: page }));
    root.append(document.createElement("i"));
    await settle();
    page += 2500;
    const at = place(list[0], 8000);
    expect(at).not.toBe(800);
    // and stops again, cut as it was cut before it ran: the visibility it had then stands where it stops now
    list[0].playState = "paused";
    list[0].timing.delay = -800;
    list.splice(1, 1, clockLoop(cart, { name: "iso-vis-a", duration: 8000, delay: -800, playState: "paused" }));
    root.append(document.createElement("i"));
    await settle();
    expect(list.map((a) => place(a, 8000))).toEqual([at, at]);
    off();
    root.remove();
    clock.mockRestore();
  });

  it("holds a mover whose copies a renderer moved as it stopped where its clock had it", async () => {
    let page = 5300;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    const cart = document.createElement("span");
    const list = [
      clockLoop(cart, { duration: 8000, delay: -4000 }),
      clockLoop(cart, { name: "iso-vis-a", duration: 8000, delay: -4000 }),
    ];
    const root = scene(list);
    root.append(cart);
    const off = attachMotion(root);
    await settle();
    // it stops, and the renderer moves its element to keep the copies in depth order: its loops start again, from 0
    page += 20;
    list.splice(
      0,
      2,
      clockLoop(cart, { duration: 8000, delay: -800, playState: "paused" }),
      clockLoop(cart, { name: "iso-vis-b", duration: 8000, delay: -800, playState: "paused" }),
    );
    root.append(document.createElement("i"));
    await settle();
    expect(list.map((a) => place(a, 8000))).toEqual([1320, 1320]);
    off();
    root.remove();
    clock.mockRestore();
  });

  // An update while a mover stands can cut its copies otherwise (a part added beside its route): the renderer makes a
  // copy it did not have, whose loops start at the delay that puts it where its `progress` says. It must stand with its
  // siblings, or the mover is drawn twice (once where it stopped, once at its `progress`) or not at all.
  it("stands a copy the renderer makes while its mover stands where the mover's other copies stand", async () => {
    let page = 5300;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    const copy = (route: string) => {
      const el = document.createElement("span");
      el.setAttribute("style", `offset-path: path("${route}"); offset-distance: 10%; visibility: visible`);
      return el;
    };
    // two carts on routes of their own, each drawn as two copies, on clocks 4 s and 1 s ahead
    const [a1, a2, b1] = [copy("M0 0L10 0"), copy("M0 0L10 0"), copy("M0 5L10 5")];
    const list = [
      clockLoop(a1, { duration: 8000, delay: -4000 }),
      clockLoop(a1, { name: "iso-vis-a", duration: 8000, delay: -4000 }),
      clockLoop(a2, { duration: 8000, delay: -4000 }),
      clockLoop(a2, { name: "iso-vis-b", duration: 8000, delay: -4000 }),
      clockLoop(b1, { duration: 8000, delay: -1000 }),
    ];
    const root = scene(list);
    root.append(a1, a2, b1);
    const off = attachMotion(root);
    await settle();
    // they stop together, each drawn where its `progress` puts it (the same for both)
    for (const a of list) [a.playState, a.timing.delay] = ["paused", -800];
    root.append(document.createElement("i"));
    await settle();
    const [a, b] = [place(list[0], 8000), place(list[4], 8000)];
    expect([a, b]).toEqual([1300, 6300]);
    // later, still stopped, an update cuts the first cart's copies otherwise: the renderer makes it a third copy
    page += 3000;
    const a3 = copy("M0 0L10 0");
    list.push(
      clockLoop(a3, { duration: 8000, delay: -800, playState: "paused" }),
      clockLoop(a3, { name: "iso-vis-c", duration: 8000, delay: -800, playState: "paused" }),
    );
    root.append(a3);
    await settle();
    expect(list.map((l) => place(l, 8000))).toEqual([a, a, a, a, b, a, a]);
    off();
    root.remove();
    clock.mockRestore();
  });

  // A mover's copies are named after it (`data-mover`). An update can make every one of them anew at once (its copies
  // cut otherwise, so that all their keys change): with no copy left to take the place from, it stood where its
  // `progress` puts it.
  const copyOf = (mover: string, line?: string) => {
    const el = document.createElement("span");
    el.setAttribute("data-mover", mover);
    if (line) el.setAttribute("data-line", line);
    el.setAttribute("style", 'offset-path: path("M0 0L10 0"); offset-distance: 10%; visibility: visible');
    return el;
  };
  it("stands a stopped mover whose every copy an update makes anew where it stood", async () => {
    let page = 5300;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    const [a1, a2] = [copyOf("k:a"), copyOf("k:a")];
    const list = [
      clockLoop(a1, { duration: 8000, delay: -4000 }),
      clockLoop(a1, { name: "iso-vis-a", duration: 8000, delay: -4000 }),
      clockLoop(a2, { duration: 8000, delay: -4000 }),
      clockLoop(a2, { name: "iso-vis-b", duration: 8000, delay: -4000 }),
    ];
    const root = scene(list);
    root.append(a1, a2);
    const off = attachMotion(root);
    await settle();
    for (const a of list) [a.playState, a.timing.delay] = ["paused", -800];
    root.append(document.createElement("i"));
    await settle();
    expect(list.map((l) => place(l, 8000))).toEqual([1300, 1300, 1300, 1300]);
    // later, still stopped, it is drawn as one copy: its key and its copies' keys are not the same, so all are new
    page += 3000;
    const a3 = copyOf("k:a");
    list.splice(
      0,
      4,
      clockLoop(a3, { duration: 8000, delay: -800, playState: "paused" }),
      clockLoop(a3, { name: "iso-vis-c", duration: 8000, delay: -800, playState: "paused" }),
    );
    a1.remove();
    a2.remove();
    root.append(a3);
    await settle();
    expect(list.map((l) => place(l, 8000))).toEqual([1300, 1300]);
    off();
    root.remove();
    clock.mockRestore();
  });

  it("stands a mover whose every copy is made anew in the update that stops it where its clock had it", async () => {
    let page = 5300;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    const a1 = copyOf("k:a");
    const list = [
      clockLoop(a1, { duration: 8000, delay: -4000 }),
      clockLoop(a1, { name: "iso-vis-a", duration: 8000, delay: -4000 }),
    ];
    const root = scene(list);
    root.append(a1);
    const off = attachMotion(root);
    await settle();
    page += 200;
    const a2 = copyOf("k:a");
    list.splice(
      0,
      2,
      clockLoop(a2, { duration: 8000, delay: -800, playState: "paused" }),
      clockLoop(a2, { name: "iso-vis-b", duration: 8000, delay: -800, playState: "paused" }),
    );
    a1.remove();
    root.append(a2);
    await settle();
    expect(list.map((l) => place(l, 8000))).toEqual([1500, 1500]);
    off();
    root.remove();
    clock.mockRestore();
  });

  // Carts on one circuit look alike to the browser where their `progress` is the same (their stopped loops share their
  // timing and their style): a new copy of one stands where that one stands, not the other.
  it("stands a new copy of a stopped mover with its own, not with one that looks the same", async () => {
    let page = 5300;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    const [b1, a1] = [copyOf("k:b"), copyOf("k:a")];
    const list = [clockLoop(b1, { duration: 8000, delay: -4000 }), clockLoop(a1, { duration: 8000, delay: 0 })];
    const root = scene(list);
    root.append(b1, a1);
    const off = attachMotion(root);
    await settle();
    for (const a of list) [a.playState, a.timing.delay] = ["paused", 0];
    root.append(document.createElement("i"));
    await settle();
    expect(list.map((l) => place(l, 8000))).toEqual([1300, 5300]);
    page += 3000;
    const b2 = copyOf("k:b");
    list.push(clockLoop(b2, { duration: 8000, delay: 0, playState: "paused" }));
    root.append(b2);
    await settle();
    expect(list.map((l) => place(l, 8000))).toEqual([1300, 5300, 1300]);
    off();
    root.remove();
    clock.mockRestore();
  });

  it("sets a stopped mover whose every copy is made anew as it sets off off from where it stood", async () => {
    let page = 1000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    const a1 = copyOf("k:a");
    const list = [clockLoop(a1, { duration: 8000, delay: -800, playState: "paused" })];
    const root = scene(list);
    root.append(a1);
    const off = attachMotion(root);
    await settle();
    expect(place(list[0], 8000)).toBe(800);
    page += 500;
    const a2 = copyOf("k:a");
    list.splice(0, 1, clockLoop(a2, { duration: 8000, delay: -4000, startTime: page }));
    a1.remove();
    root.append(a2);
    await settle();
    expect(place(list[0], 8000)).toBe(800);
    expect(list[0].playbackRate).not.toBe(1);
    off();
    root.remove();
    clock.mockRestore();
  });

  // Scenes rendered into one element, as without a shell: their movers' names are their own (two floors both have a
  // `rover0`), so a cart new in one scene stands where its `progress` puts it, not where the other scene's stopped.
  it("keeps the names of the movers of each scene under it apart", async () => {
    let page = 5300;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    const svg = () => document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const [one, two] = [svg(), svg()];
    const a1 = copyOf("k:a");
    const list = [clockLoop(a1, { duration: 8000, delay: -4000 })];
    const root = scene(list);
    one.append(a1);
    root.append(one);
    const off = attachMotion(root);
    await settle();
    list[0].playState = "paused";
    list[0].timing.delay = 0;
    root.append(document.createElement("i"));
    await settle();
    expect(place(list[0], 8000)).toBe(1300);
    // another scene comes in, its cart stopped and never seen running: at its `progress`, 0.1 of the cycle
    page += 1000;
    const a2 = copyOf("k:a");
    list.push(clockLoop(a2, { duration: 8000, delay: -800, playState: "paused" }));
    two.append(a2);
    root.append(two);
    await settle();
    expect(list.map((l) => place(l, 8000))).toEqual([1300, 800]);
    off();
    root.remove();
    clock.mockRestore();
  });

  // Carts the scene draws in order with each other (a line, `data-line`) keep that order only where each is as far
  // along its clock as the others. Before they ever ran they stand where their `progress` puts them, which can put them
  // apart otherwise: set off each on its own, they come onto the clock at paces of their own, and stand apart otherwise
  // for as long as that takes (2.7 s on an 8 s cycle), running or stopped then.
  // A mover's parts that loop on their own (a drone's rotors, which spin whether it flies or not) are its own, not
  // others of its line already running: it sets off with its line, not onto the clock at once.
  it("sets the movers of a line off as one when their parts loop on their own", async () => {
    let page = 1000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    const [a, b] = [copyOf("k:a", "k:a"), copyOf("k:b", "k:a")];
    const [ra, rb] = [a.appendChild(document.createElement("i")), b.appendChild(document.createElement("i"))];
    const list = [
      clockLoop(a, { duration: 8000, delay: -1300 }),
      clockLoop(b, { duration: 8000, delay: -5300 }),
      clockLoop(ra, { name: "iso-spin", duration: 400 }),
      clockLoop(rb, { name: "iso-spin", duration: 400 }),
    ];
    const root = scene(list);
    root.append(a, b);
    const off = attachMotion(root);
    await settle();
    for (const l of list.slice(0, 2)) l.playState = "paused";
    root.append(document.createElement("i"));
    await settle();
    expect(list.slice(0, 2).map((l) => place(l, 8000))).toEqual([2300, 6300]);
    // set off 2 s later: they come back onto the clock as one, from where they stood
    page += 2000;
    for (const l of list.slice(0, 2)) l.playState = "running";
    root.append(document.createElement("i"));
    await settle();
    expect(list.slice(0, 2).map((l) => place(l, 8000))).toEqual([2300, 6300]);
    expect(list[0].playbackRate).not.toBe(1);
    expect(list[1].playbackRate).toBe(list[0].playbackRate);
    off();
    root.remove();
    clock.mockRestore();
  });

  it("sets the movers of a line off as one, as far apart as their clocks put them from the first frame", async () => {
    let page = 1000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    const [a, b] = [copyOf("k:a", "k:a"), copyOf("k:b", "k:a")];
    // never seen running: at their `progress`, 0 and 0.1 of the cycle; their clocks put them half a cycle apart
    const list = [
      clockLoop(a, { duration: 8000, delay: 0, playState: "paused" }),
      clockLoop(b, { duration: 8000, delay: -800, playState: "paused" }),
    ];
    const root = scene(list);
    root.append(a, b);
    const off = attachMotion(root);
    await settle();
    expect(list.map((l) => place(l, 8000))).toEqual([0, 800]);
    page += 700;
    for (const [l, d] of [
      [list[0], 0],
      [list[1], -4000],
    ] as const)
      [l.playState, l.timing.delay, l.startTime] = ["running", d, page];
    root.append(document.createElement("i"));
    await settle();
    // each moves as little as it can to stand half a cycle from the other: 1600 ms of its cycle
    const [pa, pb] = list.map((l) => place(l, 8000));
    expect(((pb - pa + 8000) % 8000) / 8000).toBeCloseTo(0.5, 6);
    expect(Math.min(Math.abs(pa - 0), 8000 - Math.abs(pa - 0))).toBeCloseTo(1600, 0);
    expect(list[0].playbackRate).toBe(list[1].playbackRate);
    // and so on their way back onto the clock, stopped then, and on it again
    for (let k = 0; k < 6; k++) {
      page += 250;
      const [qa, qb] = list.map((l) => place(l, 8000));
      expect(((qb - qa + 8000) % 8000) / 8000).toBeCloseTo(0.5, 6);
    }
    // (3300 ms behind, at three times its pace: 1650 ms)
    page = 1700 + 1650;
    await settle(1800);
    expect(list.map((l) => [l.startTime, l.playbackRate])).toEqual([
      [0, 1],
      [0, 1],
    ]);
    off();
    root.remove();
    clock.mockRestore();
  });

  it("stops the movers of a line on their way back onto the clock as far apart as their clocks put them", async () => {
    let page = 1000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    const [a, b] = [copyOf("k:a", "k:a"), copyOf("k:b", "k:a")];
    const list = [
      clockLoop(a, { duration: 8000, delay: 0, playState: "paused" }),
      clockLoop(b, { duration: 8000, delay: -800, playState: "paused" }),
    ];
    const root = scene(list);
    root.append(a, b);
    const off = attachMotion(root);
    await settle();
    page += 700;
    list[0].playState = list[1].playState = "running";
    list[1].timing.delay = -4000;
    root.append(document.createElement("i"));
    await settle();
    page += 900;
    for (const l of list) [l.playState, l.timing.delay] = ["paused", l === list[0] ? 0 : -800];
    root.append(document.createElement("i"));
    await settle();
    const [pa, pb] = list.map((l) => place(l, 8000));
    expect(((pb - pa + 8000) % 8000) / 8000).toBeCloseTo(0.5, 6);
    off();
    root.remove();
    clock.mockRestore();
  });

  it("sets a mover off on its line's clock when others of its line run already", async () => {
    let page = 1000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    const [a, b] = [copyOf("k:a", "k:a"), copyOf("k:b", "k:a")];
    const list = [
      clockLoop(a, { duration: 8000, delay: 0 }),
      clockLoop(b, { duration: 8000, delay: -800, playState: "paused" }),
    ];
    const root = scene(list);
    root.append(a, b);
    const off = attachMotion(root);
    await settle();
    page += 700;
    [list[1].playState, list[1].timing.delay] = ["running", -4000];
    root.append(document.createElement("i"));
    await settle();
    expect(list.map((l) => [l.startTime, l.playbackRate])).toEqual([
      [0, 1],
      [0, 1],
    ]);
    off();
    root.remove();
    clock.mockRestore();
  });

  // WebKit: a CSS loop whose start a script set (the page's clock), paused by its style, takes its time from the start
  // the browser gave it once the pause takes effect, unless a script has set its time since.
  const webkitLoop = (target: Element, options: Parameters<typeof clockLoop>[1] & { startTime: number }) => {
    const loop = clockLoop(target, options);
    const [state, time] = [
      Object.getOwnPropertyDescriptor(loop, "playState")!,
      Object.getOwnPropertyDescriptor(loop, "currentTime")!,
    ];
    let pending = false;
    Object.defineProperty(loop, "playState", {
      get: state.get,
      set(next: string) {
        if (next === "paused" && loop.playState !== "paused") pending = true;
        state.set!.call(loop, next);
      },
    });
    Object.defineProperty(loop, "currentTime", {
      get: time.get,
      set(t: number) {
        pending = false;
        time.set!.call(loop, t);
      },
    });
    /** The pause takes effect (the browser's next frame). */
    const paint = () => {
      if (pending) time.set!.call(loop, performance.now() - options.startTime);
      pending = false;
    };
    return Object.assign(loop, { paint });
  };
  it("holds a loop where it stopped in a browser that would put it back by the start it gave it (WebKit)", async () => {
    let page = 1000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    const cart = copyOf("k:a");
    // the browser started its loop at 600, and the page's clock is put on it
    const list = [webkitLoop(cart, { duration: 8000, startTime: 600 })];
    const root = scene(list);
    root.append(cart);
    const off = attachMotion(root);
    await settle();
    expect(list[0].startTime).toBe(0);
    page += 1500;
    list[0].playState = "paused";
    root.append(document.createElement("i"));
    await settle();
    list[0].paint();
    expect(place(list[0], 8000)).toBe(2500);
    // and it sets off again from there
    page += 500;
    list[0].playState = "running";
    root.append(document.createElement("i"));
    await settle();
    expect(place(list[0], 8000)).toBe(2500);
    off();
    root.remove();
    clock.mockRestore();
  });

  // A catch-up is its mover's own. A held mover that sets off can cut another mover's copies otherwise (a cart doing its
  // rounds under the drone that sets off), so that the other's loops are new in that update: they stay on the page's
  // clock, though their timing (name, period, delay) is the same as the loops that set off.
  it("leaves a running mover on the clock when one with the same timing sets off and its copies are made anew", async () => {
    let page = 1000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    const [cart, drone] = [copyOf("k:cart"), copyOf("k:drone")];
    // the cart runs; the drone never ran, and stands where its `progress` puts it
    const list = [
      clockLoop(cart, { duration: 8000 }),
      clockLoop(drone, { duration: 8000, delay: -5600, playState: "paused" }),
    ];
    const root = scene(list);
    root.append(cart, drone);
    const off = attachMotion(root);
    await settle();
    page += 1500;
    // the drone sets off, with the cart's period and delay; the cart's copy is made anew, its loop on a clock of its own
    const again = copyOf("k:cart");
    [list[1].playState, list[1].timing.delay, list[1].startTime] = ["running", 0, page];
    list[0] = clockLoop(again, { duration: 8000, startTime: page });
    cart.replaceWith(again);
    await settle();
    expect(list[1].playbackRate).not.toBe(1);
    expect([list[0].startTime, list[0].playbackRate]).toEqual([0, 1]);
    off();
    root.remove();
    clock.mockRestore();
  });

  // A mover that is not held (an arm's load, a cart without `held`) is drawn standing without a loop while stopped, and
  // runs on the clock as soon as its line runs again: it is not one of the line's movers already running, which a held
  // mover of the line would join on the clock at once.
  it("sets a stopped mover off from where it stood when a mover of its line that is not held runs again with it", async () => {
    let page = 1000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    const [crate, load] = [copyOf("k:crate", "k:load"), copyOf("k:load", "k:load")];
    const list = [clockLoop(crate, { duration: 4000 }), clockLoop(load, { duration: 4000 })];
    const root = scene(list);
    root.append(crate, load);
    const off = attachMotion(root);
    await settle();
    page += 20;
    // they stop: the crate is held where it is, the load drawn standing
    list[0].playState = "paused";
    list.splice(1, 1);
    root.append(document.createElement("i"));
    await settle();
    const stood = place(list[0], 4000);
    expect(stood).toBe(1020);
    page += 1500;
    list[0].playState = "running";
    list.push(clockLoop(load, { duration: 4000, startTime: page }));
    root.append(document.createElement("i"));
    await settle();
    expect(place(list[0], 4000)).toBe(stood);
    expect(list[0].playbackRate).toBeGreaterThan(1);
    off();
    root.remove();
    clock.mockRestore();
  });

  // Some browsers stop the document's clock while nothing on the page animates (headless Firefox), and a timer can fire
  // a little before the clock reaches its time. A mover that stands still to let the clock come round (a rate-0
  // catch-up) is the only thing moving then: it must come back onto the clock all the same.
  it("brings a mover that stands for the clock back onto it though the page's clock stops while nothing animates", async () => {
    let page = 1000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    const cart = copyOf("k:a");
    const list = [clockLoop(cart, { duration: 4000 })];
    const root = scene(list);
    root.append(cart);
    const off = attachMotion(root);
    await settle();
    list[0].playState = "paused";
    root.append(document.createElement("i"));
    await settle();
    // 3 s later it runs again: 3 s behind on a 4 s cycle, it stands for the clock to come round, 1 s
    page += 3000;
    [list[0].playState, list[0].startTime] = ["running", 12345];
    root.append(document.createElement("i"));
    await settle();
    expect(list[0].playbackRate).toBe(0);
    // the page's clock stops 400 ms in, and its timer finds it short of its time
    page += 400;
    await settle(1300);
    expect([list[0].startTime, list[0].playbackRate]).toEqual([0, 1]);
    off();
    root.remove();
    clock.mockRestore();
  });

  it("sets a mover that stands for the clock off again when its timer fires before the page's clock reaches its time", async () => {
    // the page's clock runs at half the pace of the timers: each timer finds it short of its time
    const t0 = Date.now();
    let base = 1000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => base + (Date.now() - t0) / 2);
    const cart = copyOf("k:a");
    const list = [clockLoop(cart, { duration: 4000 })];
    const root = scene(list);
    root.append(cart);
    const off = attachMotion(root);
    await settle();
    list[0].playState = "paused";
    root.append(document.createElement("i"));
    await settle();
    base += 3000;
    [list[0].playState, list[0].startTime] = ["running", 12345];
    root.append(document.createElement("i"));
    await settle();
    expect(list[0].playbackRate).toBe(0);
    // its stand ends 2 s from now by the timers, and it moves again
    await settle(2600);
    expect(list[0].playbackRate).toBeGreaterThanOrEqual(1);
    off();
    root.remove();
    clock.mockRestore();
  });

  it("sets a stopped mover off from where it stood when the page's clock stood while nothing animated", async () => {
    // Firefox: nothing else on the page animates while the cart stands, so the page's clock stands too
    let [page, timeline] = [1000, 1000];
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    Object.defineProperty(document, "timeline", {
      value: {
        get currentTime() {
          return timeline;
        },
      },
      configurable: true,
    });
    const cart = copyOf("k:a");
    const list = [clockLoop(cart, { duration: 4000 })];
    const root = scene(list);
    root.append(cart);
    const off = attachMotion(root);
    await settle();
    page = timeline = 1020;
    list[0].playState = "paused";
    root.append(document.createElement("i"));
    await settle();
    expect(place(list[0], 4000)).toBe(1020);
    // 2 s later it runs again, 2 s behind the clock: it sets off from where it stood and gains on it, at three times
    // its pace, rather than taking the clock's stale reading for the time and landing 2 s on at once
    page += 2000;
    list[0].playState = "running";
    root.append(document.createElement("i"));
    await settle();
    expect(place(list[0], 4000)).toBe(1020);
    expect(list[0].playbackRate).toBe(3);
    off();
    root.remove();
    Reflect.deleteProperty(document, "timeline");
    clock.mockRestore();
  });

  it("sets a stopped mover off from where it stood in the first frame after a long task, timed before it set off", async () => {
    // Chromium: a frame asked for while a long task runs is timed from when it was due, before the task's end
    let [page, timeline] = [1000, 1000];
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    Object.defineProperty(document, "timeline", {
      value: {
        get currentTime() {
          return timeline;
        },
      },
      configurable: true,
    });
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => frames.push(fn));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const cart = copyOf("k:a");
    const list = [clockLoop(cart, { duration: 4000 })];
    const root = scene(list);
    root.append(cart);
    const off = attachMotion(root);
    await settle();
    list[0].playState = "paused";
    root.append(document.createElement("i"));
    await settle();
    const stood = place(list[0], 4000);
    // 1.5 s later, at the end of an 80 ms task: the page's clock was last read at the frame before it
    timeline = 2500;
    page = 2590;
    list[0].playState = "running";
    root.append(document.createElement("i"));
    await settle();
    expect(place(list[0], 4000)).toBe(stood);
    // the next frame is timed 2510, before it set off: there it stands where it stood, then sets off from there
    page = timeline = 2510;
    frames.splice(0).forEach((fn) => fn(2510));
    expect(place(list[0], 4000)).toBe(stood);
    page = timeline = 2526;
    expect(place(list[0], 4000)).toBeGreaterThan(stood);
    // and comes back onto the page's clock when its time is up: 1510 ms behind it in that frame, at three times its
    // pace, 755 ms on
    page = timeline = 2510 + 755;
    await settle(1100);
    expect(list[0].startTime).toBe(0);
    expect(list[0].playbackRate).toBe(1);
    expect(place(list[0], 4000)).toBeCloseTo(3265, 6);
    off();
    root.remove();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, "timeline");
    clock.mockRestore();
  });

  it("leaves a mover stopped again before the first frame after a long task standing, where it stood", async () => {
    let [page, timeline] = [1000, 1000];
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    Object.defineProperty(document, "timeline", {
      value: {
        get currentTime() {
          return timeline;
        },
      },
      configurable: true,
    });
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => frames.push(fn));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const cart = copyOf("k:a");
    const list = [clockLoop(cart, { duration: 4000 })];
    const root = scene(list);
    root.append(cart);
    const off = attachMotion(root);
    await settle();
    list[0].playState = "paused";
    root.append(document.createElement("i"));
    await settle();
    const stood = place(list[0], 4000);
    // set off at the end of an 80 ms task, and stopped again by the next change, before a frame has shown it
    timeline = 2500;
    page = 2590;
    list[0].playState = "running";
    root.append(document.createElement("i"));
    await settle();
    list[0].playState = "paused";
    root.append(document.createElement("i"));
    await settle();
    const [start, rate] = [list[0].startTime, list[0].playbackRate];
    expect(place(list[0], 4000)).toBe(stood);
    // the frame the set-off asked for does not set it going again, nor at its catch-up's pace
    page = timeline = 2510;
    frames.splice(0).forEach((fn) => fn(2510));
    expect(list[0].playState).toBe("paused");
    expect([list[0].startTime, list[0].playbackRate]).toEqual([start, rate]);
    expect(rate).toBe(1);
    page = timeline = 4000;
    await settle(1100);
    expect(place(list[0], 4000)).toBe(stood);
    off();
    root.remove();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, "timeline");
    clock.mockRestore();
  });

  it("sets movers that are in no line off each on its own, from where each stood", async () => {
    let page = 1000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => page);
    // two belts' crates, stopped at different moments; they never meet, so the scene puts them in no line
    const [a, b] = [copyOf("k:a"), copyOf("k:b")];
    const list = [
      clockLoop(a, { duration: 8000, delay: 0, playState: "paused" }),
      clockLoop(b, { duration: 8000, delay: -3000, playState: "paused" }),
    ];
    const root = scene(list);
    root.append(a, b);
    const off = attachMotion(root);
    await settle();
    page += 700;
    list[0].playState = list[1].playState = "running";
    root.append(document.createElement("i"));
    await settle();
    expect(list.map((l) => place(l, 8000))).toEqual([0, 3000]);
    off();
    root.remove();
    clock.mockRestore();
  });
});
