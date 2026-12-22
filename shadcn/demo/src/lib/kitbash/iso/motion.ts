// Motion that survives updates. A CSS animation starts when its element is made, and again when the element is moved
// in the document, so after an update a rover's copies (and any loop a renderer had to move or remake) would each run
// on their own clock: two carts at once, or none. And a transition is lost when its element is moved: a renderer that
// keeps a lane's crates in depth order moves a crate in the same update that sends it along the belt, so the crate
// would jump instead of gliding. attachMotion pins every looping animation under `root` to the document's clock, so
// where a part is in its cycle depends only on the time and its own `delay`, and plays every glide itself, from where
// the element is at that moment.

/** The transitions of an element's inline style, by property: duration, delay and easing. */
type Glide = { duration: number; delay: number; easing: string };

const seconds = (t: string) => (t.endsWith("ms") ? parseFloat(t) : parseFloat(t) * 1000) || 0;

/** Reads `transition: transform 400ms var(--ease) 200ms, …` into its properties. Easing functions may hold commas. */
function readTransition(value: string, resolve: (v: string) => string = (v) => v): Map<string, Glide> {
  const out = new Map<string, Glide>();
  for (const item of value.split(/,(?![^(]*\))/)) {
    const words = item.trim().match(/[^\s(]+(\([^)]*\))?/g) ?? [];
    const times = words.filter((w) => /^-?[\d.]+m?s$/.test(w));
    const easing = words.find((w) => /^(var\(|cubic-bezier\(|steps\(|linear|ease)/.test(w));
    const prop = words.find((w) => w !== easing && !times.includes(w));
    if (!prop || !times.length) continue;
    out.set(prop, {
      duration: seconds(times[0]),
      delay: seconds(times[1] ?? "0s"),
      easing: easing ? resolve(easing) : "ease",
    });
  }
  return out;
}

/**
 * Where a translation puts an element, in px: a computed `matrix(1, 0, 0, 1, x, y)` or a `translate(x, y)`, or the
 * value of a `translate` (`x y`).
 */
function offset(v: string): [number, number] | null {
  if (v === "none") return [0, 0];
  const m = /^matrix\(([^)]*)\)$/.exec(v)?.[1].split(",").map(Number);
  if (m) return m.length === 6 && m[0] === 1 && !m[1] && !m[2] && m[3] === 1 ? [m[4], m[5]] : null;
  const t = /^translate\((-?[\d.]+)px(?:,\s*(-?[\d.]+)px)?\)$/.exec(v) ?? /^(-?[\d.]+)px(?:\s+(-?[\d.]+)px)?$/.exec(v);
  return t ? [+t[1], +(t[2] ?? 0)] : null;
}

/**
 * The easing for a glide that takes over from one still moving, so the element goes on at the speed it has rather
 * than stopping and setting off again: it starts at that speed and comes to rest the way `g` does. One that has to
 * turn back, or that is not a translation, starts from rest with `g`'s own easing.
 */
function carry(el: Element, prop: string, running: Animation, from: string, to: string, g: Glide): string {
  const a = offset(from),
    b = offset(to),
    at = running.currentTime;
  if (!a || !b || typeof at !== "number") return g.easing;
  // where the glide playing now was a moment ago, back no further than where it set off: never past its end, where
  // the element would read as already at the new place and seem to race there
  const STEP = Math.min(16, at - Number(running.effect?.getTiming().delay ?? 0));
  if (!(STEP >= 1)) return g.easing;
  running.currentTime = at - STEP;
  const prev = offset(getComputedStyle(el).getPropertyValue(prop));
  running.currentTime = at;
  const d = [b[0] - a[0], b[1] - a[1]],
    far = d[0] * d[0] + d[1] * d[1];
  if (!prev || far < 0.25) return g.easing;
  // its speed toward the new place, as a slope of the new glide's progress over its time
  const slope = (((a[0] - prev[0]) * d[0] + (a[1] - prev[1]) * d[1]) / far / STEP) * g.duration;
  if (!(slope > 0.05)) return g.easing;
  const end = /^cubic-bezier\([^,]+,[^,]+,([^,]+),([^)]+)\)$/.exec(g.easing);
  const x = 1 / 3;
  return `cubic-bezier(${x.toFixed(3)}, ${Math.min(1, x * slope).toFixed(3)}, ${end ? `${+end[1]}, ${+end[2]}` : "0.58, 1"})`;
}

/** One leg of a move made of legs run one after another: its glide's timing, and how far it goes. */
export interface MotionLeg {
  delay: number;
  duration: number;
  /** How far the leg goes, in any unit, the same for every leg. */
  length: number;
}

/**
 * Share the time a move's legs take between them by how far each goes, so a move turning corners keeps one pace on
 * every leg: from the start of the first to the end of the last as written, each in turn. Legs written to run at the
 * same time go together, as far as the furthest of them. Also returns `warp`, which takes a moment of the move as
 * written to its moment in the shared one, for what is timed by the legs: an end of a leg to the same end (a crate
 * showing as it turns a corner), any other moment as far from the nearer end of its leg as it was (a quick lift as
 * the move starts, a set-down as it ends), within that leg. A move of one leg, or of none that goes anywhere, is kept
 * as written.
 */
export function shareLegs(legs: MotionLeg[]): {
  legs: { delay: number; duration: number }[];
  warp: (t: number) => number;
} {
  const same = { legs: legs.map(({ delay, duration }) => ({ delay, duration })), warp: (t: number) => t };
  // the stretches of time the legs are written to take, in order, each as far as its furthest leg
  const spans: { from: number; to: number; length: number }[] = [];
  for (const { delay, duration, length } of [...legs].sort((a, b) => a.delay - b.delay)) {
    const span = spans.find((s) => s.from === delay && s.to === delay + duration);
    if (span) span.length = Math.max(span.length, length);
    else spans.push({ from: delay, to: delay + duration, length });
  }
  const total = spans.reduce((sum, s) => sum + s.length, 0);
  if (spans.length < 2 || !(total > 0) || spans.some((s, k) => k > 0 && s.from < spans[k - 1].to - 1e-6)) return same;
  const start = spans[0].from,
    time = spans[spans.length - 1].to - start;
  let at = start;
  const shared = spans.map((s) => {
    const span = { from: at, to: at + (time * s.length) / total };
    at = span.to;
    return span;
  });
  shared[shared.length - 1].to = start + time;
  const warp = (t: number) => {
    if (t <= start) return t;
    for (let k = 0; k < spans.length; k++) {
      const [w, n] = [spans[k], shared[k]];
      if (t > w.to) continue;
      if (t < w.from) return n.from;
      const room = n.to - n.from;
      return t - w.from <= w.to - t ? n.from + Math.min(t - w.from, room) : n.to - Math.min(w.to - t, room);
    }
    return t;
  };
  return {
    legs: legs.map(({ delay, duration }) => {
      const k = spans.findIndex((s) => s.from === delay && s.to === delay + duration);
      return { delay: shared[k].from, duration: shared[k].to - shared[k].from };
    }),
    warp,
  };
}

/**
 * Keep the motion under `root` (an isometric scene) right across updates: its loops on the page's clock, and its
 * glides smooth however the renderer updates them. Shells call it from an effect; without a shell, call it once on the
 * element you render scenes into. Returns a cleanup function.
 */
export function attachMotion(root: Element): () => void {
  if (typeof root.getAnimations !== "function" || typeof MutationObserver === "undefined") return () => {};
  type Glider = HTMLElement | SVGElement;
  // Every glide under root is played here, as a Web Animation, from where the element is when its value changes. A
  // CSS transition is lost when its element is moved (a renderer keeping crates in depth order moves them), and a
  // second change that comes while the first glide runs must start from where the crate is, not where it was headed.
  // A Web Animation lives through a move, and it covers the browser's own transition where that one runs too.
  const now = () => {
    const t = root.ownerDocument.timeline?.currentTime;
    return typeof t === "number" ? t : performance.now();
  };
  const seen = new WeakMap<Element, Map<string, string>>();
  const playing = new WeakMap<Element, Map<string, Animation>>();
  // when the move of each mover (an element and the gliders it holds) began, as if it had begun fresh: see retarget
  const began = new WeakMap<Element, number>();
  const gliders = () => root.querySelectorAll<Glider>('[style*="transition"]');
  const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  // an easing token's value, read once: easings do not change with the theme, and each read after the page has
  // changed would make the browser work out every style on it again
  const tokens = new Map<string, string>();
  const resolve = (v: string) => {
    const name = /^var\((--[\w-]+)/.exec(v)?.[1];
    if (!name) return v;
    let value = tokens.get(name);
    if (value === undefined) tokens.set(name, (value = getComputedStyle(root).getPropertyValue(name).trim() || "ease"));
    return value;
  };
  // Gliders nested in one another move one thing: a lane's crate is three, one per axis, and its delays send it
  // along one axis after the other.
  const moverOf = (el: Element) => {
    let mover = el;
    for (let up = el.parentElement; up && up !== root; up = up.parentElement)
      if (up.matches('[style*="transition"]')) mover = up;
    return mover;
  };
  const moving = (a: Animation | undefined): a is Animation =>
    !!a && a.playState === "running" && (Number(a.currentTime) || 0) >= Number(a.effect?.getTiming().delay ?? 0);
  const isLeg = (el: Element, prop: string) =>
    el.hasAttribute("data-leg") && (prop === "transform" || prop === "translate");
  const length = (from: string, to: string) => {
    const [a, b] = [offset(from), offset(to)];
    return a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : null;
  };
  // A second change that comes while a mover glides continues its move rather than starting one: an axis already
  // moving carries on at once, at the speed it has, and the others keep their order and the wait they have served.
  const retarget = (mover: Element, els: Glider[]) => {
    const t = now();
    type Item = { el: Glider; prop: string; g: Glide; from: string; to: string };
    const items: Item[] = [];
    const written = new Map<Glider, Map<string, Glide>>();
    for (const el of els) {
      const before = seen.get(el);
      const props = readTransition(el.style.getPropertyValue("transition"), resolve);
      written.set(el, props);
      seen.set(el, new Map([...props.keys()].map((p) => [p, el.style.getPropertyValue(p)])));
      if (!before || typeof el.animate !== "function" || still()) continue;
      for (const [prop, g] of props) {
        const was = before.get(prop),
          to = el.style.getPropertyValue(prop);
        if (was === undefined || was === to || !g.duration) continue;
        // where it glides from: part way along a glide still playing, else where it rested
        const running = playing.get(el)?.get(prop);
        const from =
          running && running.playState === "running" ? getComputedStyle(el).getPropertyValue(prop) || was : was;
        items.push({ el, prop, g, from, to });
      }
    }
    if (!items.length) return;
    const live = els.flatMap((el) =>
      [...(playing.get(el) ?? [])].filter(([, a]) => a.playState === "running").map(([prop, a]) => ({ el, prop, a })),
    );
    // how far into its move the mover is: the time since it began, as written (see below)
    const elapsed = live.length ? t - (began.get(mover) ?? t) : 0;
    let into: number;
    // A mover whose translations are marked `data-leg` (a lane's crate turning corners) runs them one after another,
    // and shares their time by how far each goes from where it is: the rest of its move (a crate showing in a lane as
    // it turns, a lift, a set-down) keeps its place in the legs. Sent on while it moves, all of its legs are shared
    // again, changed or not, by what is left of each: a leg it has done, or that goes nowhere, takes no time, the leg
    // it is on carries on at once, and the next waits for it, so it never cuts a corner.
    const legged = items.some(({ el, prop, from }) => isLeg(el, prop) && offset(from) !== null);
    if (legged) {
      for (const { el, prop, a } of live) {
        if (items.some((i) => i.el === el && i.prop === prop)) continue;
        const g = written.get(el)?.get(prop);
        // a moment of the move still to come (a crate showing, a set-down) moves with the legs; one under way goes on
        if (!g || (!isLeg(el, prop) && moving(a))) continue;
        const to = el.style.getPropertyValue(prop);
        items.push({ el, prop, g, from: getComputedStyle(el).getPropertyValue(prop) || to, to });
      }
      const legs = items.flatMap((i) => {
        const far = isLeg(i.el, i.prop) ? length(i.from, i.to) : null;
        return far === null ? [] : [{ i, far }];
      });
      const going = legs.filter(({ far }) => far >= 0.5);
      const share = shareLegs(going.map(({ i, far }) => ({ delay: i.g.delay, duration: i.g.duration, length: far })));
      const start = going.length ? Math.min(...going.map(({ i }) => i.g.delay)) : 0;
      for (const i of items) {
        const k = going.findIndex((l) => l.i === i);
        if (k >= 0) i.g = { ...i.g, ...share.legs[k] };
        else if (legs.some((l) => l.i === i)) i.g = { ...i.g, delay: start, duration: 0 };
        else {
          const delay = share.warp(i.g.delay);
          i.g = { ...i.g, delay, duration: Math.max(share.warp(i.g.delay + i.g.duration) - delay, 0) };
        }
      }
      // on its way, the leg it is on (or the next, if that one has to wait) starts now; still waiting, it keeps the
      // wait it has served
      const under = going.some(({ i }) => moving(playing.get(i.el)?.get(i.prop)));
      into = under ? start : Math.min(elapsed, start);
    } else {
      // where an axis that is moving turns, the start of that axis's leg, which it begins again from where it is
      const legs = live
        .filter(({ a }) => moving(a))
        .map(({ el, prop }) => items.find((c) => c.el === el && c.prop === prop)?.g.delay ?? elapsed);
      into = legs.length ? Math.min(...legs) : elapsed;
    }
    began.set(mover, t - into);
    for (const { el, prop, g, from, to } of items) {
      const mine = playing.get(el) ?? new Map<string, Animation>();
      playing.set(el, mine);
      const running = mine.get(prop);
      const delay = Math.max(0, g.delay - into);
      const timing =
        moving(running) && (!legged || !isLeg(el, prop) || delay === 0)
          ? { ...g, delay: 0, easing: carry(el, prop, running, from, to, g) }
          : { ...g, delay };
      running?.cancel();
      // the browser's own transition of it may outlast this glide: it would show, and jump, once this one ends
      el.getAnimations?.()
        .filter((a) => (a as CSSTransition).transitionProperty === prop)
        .forEach((a) => a.cancel());
      const anim = el.animate([{ [prop]: from }, { [prop]: to }], { ...timing, fill: "backwards" });
      // it starts at the moment `from` was read, not a frame later, so a carried-on glide does not hold for a frame
      if (root.ownerDocument.timeline) anim.startTime = t;
      mine.set(prop, anim);
    }
  };
  const glide = () => {
    const movers = new Map<Element, Glider[]>();
    gliders().forEach((el) => {
      const mover = moverOf(el);
      movers.set(mover, [...(movers.get(mover) ?? []), el]);
    });
    movers.forEach((els, mover) => retarget(mover, els));
  };
  // A paused loop (a stopped belt's crates) holds the page's time at which it paused, kept for each element and
  // animation: a copy the renderer moves or makes while it is paused starts its animation again, and is put back to
  // the same moment, so it stands where its siblings do rather than at the start of its cycle.
  const held = new WeakMap<Element, Map<string, number>>();
  const sync = () => {
    // one moment for all that paused since the last look: they paused together
    const moment = now();
    for (const a of root.getAnimations({ subtree: true })) {
      // only loops: a one-off (a crate gliding, a stamp landing) should play from when it starts
      if (a.effect?.getTiming().iterations !== Infinity) continue;
      const el = (a.effect as KeyframeEffect | null)?.target;
      const name = (a as CSSAnimation).animationName ?? "";
      if (a.playState === "running") {
        held.get(el!)?.delete(name);
        if (a.startTime !== 0) a.startTime = 0;
      } else if (a.playState === "paused" && el) {
        const mine = held.get(el) ?? new Map<string, number>();
        held.set(el, mine);
        if (!mine.has(name)) mine.set(name, moment);
        if (a.currentTime !== mine.get(name)) a.currentTime = mine.get(name)!;
      }
    }
  };
  const update = () => {
    glide();
    sync();
  };
  update();
  const watch = new MutationObserver(update);
  watch.observe(root, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["style", "class"],
  });
  return () => watch.disconnect();
}
