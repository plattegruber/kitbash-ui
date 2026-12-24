// Motion that survives updates. A CSS animation starts when its element is made, and again when the element is moved
// in the document, so after an update a rover's copies (and any loop a renderer had to move or remake) would each run
// on their own clock: two carts at once, or none. And a transition is lost when its element is moved: a renderer that
// keeps a lane's crates in depth order moves a crate in the same update that sends it along the belt, so the crate
// would jump instead of gliding. attachMotion pins every looping animation under `root` to the document's clock, so
// where a part is in its cycle depends only on the time and its own `delay`, however the loop came to run (an update,
// a scene shown from a hidden box, reduced motion turned off), and plays every glide itself, from where the element is
// at that moment. A loop its part pauses (a stopped belt, cart or trolley) stands where it stopped, and set going
// again it catches up with the clock instead of jumping to it. The scene names each copy's mover (`data-mover`), so a
// stopped one stands where it stood however its copies are made anew, and the movers on one clock whose order with
// each other turns on how far apart they are (`data-line`), which set off as one: each as far behind its clock as the
// others, so that their order holds all the way back onto it.

import { lagTogether, shareLegs } from "./iso-internal";

/** How much faster than its pace a loop that runs again may go to gain back the time it stood. */
const CATCH_UP = 3;
/** ms: the least time a loop that runs again takes to come back onto the page's clock. */
const CATCH_MIN = 700;
/** ms: how far behind the time the page's clock may be and still be the time (a frame, and a busy one, is less). */
const STALE = 50;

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

/** A plain number (a registered `<number>`, such as a stacker's run in grid units), as a place along one axis. */
function scalar(v: string): [number, number] | null {
  return /^\s*-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?\s*$/i.test(v) ? [Number(v), 0] : null;
}

/**
 * The easing for a glide that takes over from one still moving, so the element goes on at the speed it has rather
 * than stopping and setting off again: it starts at that speed and comes to rest the way `g` does. One that has to
 * turn back, or that is neither a translation nor a number, starts from rest with `g`'s own easing.
 */
function carry(el: Element, prop: string, running: Animation, from: string, to: string, g: Glide): string {
  // a number has no px: any way still to go is a way to carry on along
  const plain = !offset(to) && !!scalar(to);
  const read = (v: string) => offset(v) ?? scalar(v);
  const a = read(from),
    b = read(to),
    at = running.currentTime;
  if (!a || !b || typeof at !== "number") return g.easing;
  // where the glide playing now was a moment ago, back no further than where it set off: never past its end, where
  // the element would read as already at the new place and seem to race there
  const STEP = Math.min(16, at - Number(running.effect?.getTiming().delay ?? 0));
  if (!(STEP >= 1)) return g.easing;
  running.currentTime = at - STEP;
  const prev = read(getComputedStyle(el).getPropertyValue(prop));
  running.currentTime = at;
  const d = [b[0] - a[0], b[1] - a[1]],
    far = d[0] * d[0] + d[1] * d[1];
  if (!prev || !(far >= (plain ? 1e-9 : 0.25))) return g.easing;
  // its speed toward the new place, as a slope of the new glide's progress over its time
  const slope = (((a[0] - prev[0]) * d[0] + (a[1] - prev[1]) * d[1]) / far / STEP) * g.duration;
  if (!(slope > 0.05)) return g.easing;
  const end = /^cubic-bezier\([^,]+,[^,]+,([^,]+),([^)]+)\)$/.exec(g.easing);
  const x = 1 / 3;
  return `cubic-bezier(${x.toFixed(3)}, ${Math.min(1, x * slope).toFixed(3)}, ${end ? `${+end[1]}, ${+end[2]}` : "0.58, 1"})`;
}

/**
 * Keep the motion under `root` (an isometric scene) right across updates: its loops on the page's clock (a stopped
 * mover held where it stopped, and brought back onto the clock without a jump when it runs again; movers on one clock
 * whose order with each other turns on how far apart they are, `data-line`, come back as one, so one that stood apart
 * from the others otherwise than its clock puts it steps to that spacing as it sets off), and its glides smooth however
 * the renderer updates them (a crate that names its place, `data-place`, glides only when that changes).
 * Shells call it from an effect; without a shell, call it once on the element you render scenes into. Returns a
 * cleanup function.
 */
export function attachMotion(root: Element): () => void {
  if (typeof root.getAnimations !== "function" || typeof MutationObserver === "undefined") return () => {};
  type Glider = HTMLElement | SVGElement;
  // The page's clock (the time of the frame the browser draws), and the time a change made now shows at. Some browsers
  // (Firefox) stop the clock while nothing on the page animates, and it jumps to the time once something does again: a
  // clock that has fallen behind the time by more than a frame stands for the time, so that a glide that starts then
  // is not over before it shows, nor a loop that sets off ahead by the time the clock stood.
  const clock = () => {
    const t = root.ownerDocument.timeline?.currentTime;
    return typeof t === "number" ? t : performance.now();
  };
  const now = () => {
    const [t, time] = [clock(), performance.now()];
    return time - t <= STALE ? t : time;
  };
  // Every glide under root is played here, as a Web Animation, from where the element is when its value changes. A
  // CSS transition is lost when its element is moved (a renderer keeping crates in depth order moves them), and a
  // second change that comes while the first glide runs must start from where the crate is, not where it was headed.
  // A Web Animation lives through a move, and it covers the browser's own transition where that one runs too.
  const seen = new WeakMap<Element, Map<string, string>>();
  const playing = new WeakMap<Element, Map<string, Animation>>();
  // when the move of each mover (an element and the gliders it holds) began, as if it had begun fresh: see retarget
  const began = new WeakMap<Element, number>();
  // where each mover that names it rests (`data-place`), as last seen
  const places = new WeakMap<Element, string>();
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
    // a mover that names where it rests (`data-place`, a lane's crate) and rests there still has not moved: what
    // changed is the drawing under it (another unit, a station added), so it stands in its new place at once
    const place = mover.getAttribute("data-place");
    const stays = place !== null && places.get(mover) === place;
    if (place !== null) places.set(mover, place);
    for (const el of els) {
      const before = seen.get(el);
      const props = readTransition(el.style.getPropertyValue("transition"), resolve);
      written.set(el, props);
      seen.set(el, new Map([...props.keys()].map((p) => [p, el.style.getPropertyValue(p)])));
      if (!before || typeof el.animate !== "function" || still()) continue;
      for (const [prop, g] of props) {
        const was = before.get(prop),
          to = el.style.getPropertyValue(prop);
        if (was === to || !g.duration) continue;
        // (a property it had not moved by before, such as the `translate` of a line that now turns, included: the
        // browser would glide it from nothing)
        if (stays) {
          playing.get(el)?.get(prop)?.cancel();
          playing.get(el)?.delete(prop);
          el.getAnimations?.()
            .filter((a) => (a as CSSTransition).transitionProperty === prop)
            .forEach((a) => a.cancel());
          continue;
        }
        if (was === undefined) continue;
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
  // the gliders of the last pass: one that is no longer among them (a stacker that stopped, which draws no run) is
  // forgotten, its glide too, so that given a glide again it is new and the browser's own transition takes it from
  // where it stands, rather than one played here from a value it had before it stopped
  let last = new Set<Glider>();
  const glide = () => {
    const movers = new Map<Element, Glider[]>();
    const current = new Set(gliders());
    for (const el of last)
      if (!current.has(el)) {
        playing.get(el)?.forEach((a) => a.cancel());
        for (const map of [seen, playing, places, began]) map.delete(el);
      }
    last = current;
    current.forEach((el) => {
      const mover = moverOf(el);
      movers.set(mover, [...(movers.get(mover) ?? []), el]);
    });
    movers.forEach((els, mover) => retarget(mover, els));
  };
  // A loop's place in its cycle is its current time less its delay. A paused loop (a stopped belt's crates, a parked
  // cart, a crane's trolley) holds the place where it stopped, kept for each element and animation: a copy the
  // renderer moves or makes while it is paused starts its animation again, and is put back there, so it stands where
  // its siblings do rather than at the start of its cycle. A part may draw a stopped loop with another delay (one that
  // puts a part that never ran where its `progress` says): the place it stopped at is read with the delay it ran by.
  // One that was never seen running keeps its own place, unless its element holds another loop on the same cycle.
  const held = new WeakMap<Element, Map<string, number>>();
  /** The delay each running loop was last seen with. */
  const ran = new WeakMap<Animation, number>();
  /** The paused loops whose time has been written since they last ran. */
  const pinned = new WeakSet<Animation>();
  // and each element's running loops, by name, with the catch-up they were on: a renderer that moves an element as its
  // mover stops (to keep copies in depth order) starts its loops again, and its place is then read from the clock
  const going = new WeakMap<Element, { delays: Map<string, number>; plan?: Catch }>();
  // A held loop that runs again sets off from where it stood and gains on the page's clock (or lets it come round, if
  // that is sooner) until it is back on it: no jump. Every loop of its element keeps one pace, so a mover's copies and
  // the stretches they show in keep together; a copy the renderer makes as it sets off joins its siblings (by its
  // mover's name and the loop's name and timing: another mover on the same timing, whose copies the update makes anew
  // too, is not on its way back).
  type Catch = { from: number; at: number; rate: number; until: number; cycle: number };
  const catching = new WeakMap<Element, Catch>();
  const catchBy = new Map<string, Catch>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  // catch-ups whose time is up by the timers while the page's clock stood still (see wake)
  const overdue = new WeakSet<Catch>();
  const delayOf = (a: Animation) => Number(a.effect?.getTiming().delay ?? 0);
  const nameOf = (a: Animation) => (a as CSSAnimation).animationName ?? "";
  const signature = (a: Animation) => {
    const g = a.effect?.getTiming();
    return `${nameOf(a)} ${g?.duration} ${g?.delay} ${g?.direction}`;
  };
  /** A loop's timing and its element's style but for what differs between a mover's copies: one look per mover. */
  const lookOf = (el: Element, a: Animation) =>
    `${signature(a)} ${(el.getAttribute("style") ?? "").replace(/(^|;)\s*(visibility|animation)\s*:[^;]*/g, "")}`;
  // The mover a loop's element draws, as the scene names it (`data-mover`), and the line of movers it is drawn in order
  // with (`data-line`): they set off as one. A name is a scene's own: scenes rendered into one element (as without a
  // shell) are told apart by their place among its scenes, which an update that makes them anew keeps.
  let scenes: Map<Element, number> | null = null;
  const sceneOf = (on: Element) => {
    let svg = on.closest("svg");
    for (let up = svg?.parentElement?.closest("svg"); up && root.contains(up); up = up.parentElement?.closest("svg"))
      svg = up;
    scenes ??= new Map([...root.querySelectorAll("svg:not(svg svg)")].map((e, k) => [e, k]));
    return (svg && scenes.get(svg)) ?? 0;
  };
  const tag = (el: Element, name: string) => {
    const on = el.closest(`[${name}]`);
    return on && root.contains(on) ? `${sceneOf(on)} ${on.getAttribute(name)}` : null;
  };
  /** The catch-up a copy of `el`'s mover made as it sets off joins: its mover's, for the loop's name and timing. */
  const catchKey = (el: Element, a: Animation) => `${tag(el, "data-mover") ?? ""} ${signature(a)}`;
  // a current time for `a` at the same place in its cycle as `t`, and never before its start (a loop with a negative
  // delay given a negative time would stand before its first cycle, where it is not drawn at all)
  const cycleOf = (a: Animation) => {
    const g = a.effect?.getTiming();
    return (Number(g?.duration) || 0) * (String(g?.direction ?? "").includes("alternate") ? 2 : 1);
  };
  const longest = (loops: Animation[]) => Math.max(0, ...loops.map(cycleOf));
  const ahead = (a: Animation, t: number) => {
    const cycle = cycleOf(a);
    return t >= 0 || !(cycle > 0) ? t : t + Math.ceil(-t / cycle) * cycle;
  };
  /** The pace at which to set off from `from` (a current time) at time `t`, and how long until it is back on the clock. */
  const paceOf = (from: number, cycle: number, t: number) => {
    if (!(cycle > 0)) return null;
    const behind = (((t - from) % cycle) + cycle) % cycle;
    if (behind < 1 || cycle - behind < 1) return null;
    // gain on the clock at up to CATCH_UP times its pace, or stand until it comes round: whichever is sooner
    const gain = behind / (CATCH_UP - 1),
      wait = cycle - behind;
    const take = Math.max(CATCH_MIN, Math.min(gain, wait));
    return { rate: gain <= wait ? 1 + behind / take : 1 - wait / take, take };
  };
  /** How to set off from `from` (a current time) at time `t` and come back onto the page's clock, on a `cycle` ms long. */
  const catchUp = (from: number, cycle: number, t: number): Catch | null => {
    const pace = paceOf(from, cycle, t);
    if (!pace) return null;
    const plan = { from, at: t, rate: pace.rate, until: t + pace.take, cycle };
    wake(plan, pace.take + 20);
    if (t - clock() > STALE) settle(plan);
    return plan;
  };
  // A catch-up planned while the page's clock stands a long frame behind the time (at the end of a long task) starts at
  // the time. The frame that first shows it may be timed before that (Chromium times a frame from when it was due), and
  // would show its loops behind where they stood: in that frame, a catch-up that starts later than the frame starts at
  // the frame's time instead, its loops with it, so that it sets off from where it stood in the first frame it shows.
  const unsettled = new Set<Catch>();
  let settling = 0;
  const settle = (plan: Catch) => {
    unsettled.add(plan);
    if (settling || typeof requestAnimationFrame !== "function") return;
    settling = requestAnimationFrame(() => {
      settling = 0;
      const frame = clock();
      const plans = [...unsettled].filter((p) => p.at > frame);
      unsettled.clear();
      if (!plans.length) return;
      for (const plan of plans) {
        const pace = paceOf(plan.from, plan.cycle, frame);
        Object.assign(plan, { at: frame, rate: pace?.rate ?? 1, until: frame + (pace?.take ?? 0) });
        wake(plan, (pace?.take ?? 0) + 20);
      }
      for (const a of root.getAnimations({ subtree: true })) {
        const plan = following.get(a);
        // (not one that stopped again before this frame: set going, it would run while its mover stands)
        if (!plan || !plans.includes(plan) || a.playState !== "running") continue;
        following.delete(a);
        follow(a, plan, frame);
      }
    });
  };
  // A catch-up is looked at again once its time is up. A timer can fire a little before the page's clock gets there
  // (the clock moves on with the frames): it looks again soon. And some browsers stop the clock while nothing on the
  // page animates (a mover standing for the clock to come round may be all there is): a clock that has not moved
  // between two looks has stopped, and the catch-up is over by the timers, so its loops go back onto the clock, which
  // runs again with them.
  const wake = (plan: Catch, ms: number, last = NaN) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      const t = now();
      if (t < plan.until && t !== last) return wake(plan, Math.min(plan.until - t, 100) + 20, t);
      if (t < plan.until) overdue.add(plan);
      sync();
    }, ms);
    timers.add(timer);
  };
  /** When a catch-up is over: at its time, or now if the timers have it over while the page's clock stood. */
  const over = (plan: Catch, t: number) => (t >= plan.until || overdue.has(plan) ? Math.max(t, plan.until) : null);
  // A loop joins its catch-up once, set to where the catch-up has got to; after that the browser runs it. It is given
  // the moment its catch-up started from, not where it is to be now: one that was paused a moment ago would otherwise
  // start a frame later than asked, behind its plan (and behind a mover that sets off with it). (Put back on the plan's
  // time each look, it would jump.)
  const following = new WeakMap<Animation, Catch>();
  const follow = (a: Animation, plan: Catch, t: number) => {
    if (a.playbackRate !== plan.rate) a.playbackRate = plan.rate;
    if (following.get(a) === plan) return;
    following.set(a, plan);
    const want = ahead(a, plan.from + plan.rate * (t - plan.at));
    if (plan.rate > 0 && root.ownerDocument.timeline) {
      const start = t - want / plan.rate;
      if (!(Math.abs(Number(a.startTime) - start) <= 0.5)) a.startTime = start;
    } else if (Math.abs((Number(a.currentTime) || 0) - want) > 0.5) a.currentTime = want;
  };
  /**
   * Where a catch-up has got to on `el`: the time of its loop with the longest cycle, as the browser runs it (less the
   * cycles it was put ahead by, so that movers set off as one stay one).
   */
  const reached = (plan: Catch, mine: Animation[], t: number) => {
    const due = plan.from + plan.rate * (t - plan.at);
    const on = mine.filter((a) => following.get(a) === plan && a.playState === "running");
    if (!on.length) return due;
    const a = on.reduce((x, y) => (cycleOf(y) > cycleOf(x) ? y : x));
    const [got, c] = [Number(a.currentTime) || 0, cycleOf(a)];
    return c > 0 ? due + ((((got - due + c / 2) % c) + c) % c) - c / 2 : got;
  };
  /** A mover's loops, as last seen: their delays and cycles by name. */
  type Seen = Map<string, { delay: number; cycle: number }>;
  /** The entry for `a` in what was seen of its mover: its own name's, or else a loop's on the same cycle. */
  const entry = <T>(seen: Map<string, T & { cycle: number }> | undefined, a: Animation) =>
    seen?.get(nameOf(a)) ?? [...(seen?.values() ?? [])].find((v) => Math.abs(v.cycle - cycleOf(a)) < 0.5);
  // By mover (`data-mover`): where each stood at the last look, and how each ran. A renderer can make every copy of a
  // mover anew in one update (its copies cut otherwise, so that their keys change): its new loops are put where the
  // mover stood, or where its clock had it if it stops in that update, not where its `progress` says.
  let stands = new Map<string, Map<string, { place: number; cycle: number }>>();
  let runs = new Map<string, { loops: Seen; plan?: Catch }>();
  /**
   * Where a mover that ran with `delay` on `plan` (or on the clock) is at `t`: the place it stops at then. Before its
   * plan starts (a frame timed before a set-off planned at the end of a long task), where it set off from.
   */
  const clockPlace = (plan: Catch | undefined, delay: number, t: number) =>
    (plan
      ? plan.from + plan.rate * (Math.min(Math.max(t, plan.at), plan.until) - plan.at) + Math.max(0, t - plan.until)
      : t) - delay;
  const sync = () => {
    // the time, for what sets off; and the page's clock, by which what stops now was last drawn
    const [t, drawn] = [now(), clock()];
    scenes = null;
    for (const [key, plan] of catchBy) if (over(plan, t) !== null) catchBy.delete(key);
    // only loops: a one-off (a crate gliding, a stamp landing) should play from when it starts
    const loops = new Map<Element, Animation[]>();
    for (const a of root.getAnimations({ subtree: true })) {
      if (a.effect?.getTiming().iterations !== Infinity) continue;
      const el = (a.effect as KeyframeEffect | null)?.target ?? root;
      loops.set(el, [...(loops.get(el) ?? []), a]);
    }
    const stood = stands,
      ranThen = runs;
    stands = new Map();
    runs = new Map();
    // what stopped, held where it stands; and what runs again, setting off from there
    const hold = (el: Element, a: Animation, place: number) => {
      const keep = held.get(el) ?? new Map<string, number>();
      held.set(el, keep);
      if (!keep.has(nameOf(a))) keep.set(nameOf(a), place);
      const at = ahead(a, keep.get(nameOf(a))! + delayOf(a));
      // written once as it stops, though it reads so already: WebKit, once the pause takes effect, would otherwise hold
      // a loop whose start a script set at the time from the start it gave it itself
      if (a.currentTime !== at || !pinned.has(a)) a.currentTime = at;
      pinned.add(a);
      const id = tag(el, "data-mover");
      if (id !== null) {
        const mine = stands.get(id) ?? new Map<string, { place: number; cycle: number }>();
        stands.set(id, mine);
        if (!mine.has(nameOf(a))) mine.set(nameOf(a), { place: keep.get(nameOf(a))!, cycle: cycleOf(a) });
      }
    };
    /** Where the mover `el` draws stands, for its loop `a`: where it stood at the last look, or stopped just now. */
    const standing = (el: Element, a: Animation) => {
      const id = tag(el, "data-mover");
      if (id === null) return undefined;
      const now = entry(stands.get(id), a) ?? entry(stood.get(id), a);
      if (now) return now.place;
      const went = ranThen.get(id),
        loop = entry(went?.loops, a);
      return loop && clockPlace(went!.plan, loop.delay, drawn);
    };
    // where the loops that stopped just now stand, by their name and timing: a copy the renderer makes as its mover
    // stops stands with its siblings
    const stopped = new Map<string, number>();
    const fresh: [Element, Animation][] = [];
    // what sets off again from where it stood: each on its own, or as one with the movers of its line
    const starters: { el: Element; from: number; running: Animation[] }[] = [];
    // A catch-up ends a little after its time (a timer is late, a frame is long), a little past the clock: what is
    // left is caught up the same way, at a pace too close to its own to see, rather than jumped.
    const renewed = new Map<Catch, Catch | null>();
    const renew = (plan: Catch, el: Element, running: Animation[], end: number) => {
      if (!renewed.has(plan)) renewed.set(plan, catchUp(reached(plan, running, end), plan.cycle, end));
      const next = renewed.get(plan);
      if (next) for (const b of running) catchBy.set(catchKey(el, b), next);
      return next ?? undefined;
    };
    for (const [el, mine] of loops) {
      let plan = catching.get(el);
      const end = plan && over(plan, t);
      if (plan && mine.some((a) => a.playState === "paused")) catching.delete(el);
      else if (plan && end != null) {
        const next = renew(
          plan,
          el,
          mine.filter((a) => a.playState === "running"),
          end,
        );
        if (next) catching.set(el, next);
        else catching.delete(el);
      }
      plan = catching.get(el);
      const places = held.get(el);
      const last = going.get(el);
      let starting = false;
      for (const a of mine) {
        const name = nameOf(a);
        if (a.playState === "paused") {
          if (a.playbackRate !== 1) a.playbackRate = 1;
          const was = ran.get(a);
          if (places?.has(name)) hold(el, a, places.get(name)!);
          else if (was === undefined && last?.delays.has(name)) {
            const place = clockPlace(last.plan, last.delays.get(name)!, drawn);
            hold(el, a, place);
            stopped.set(signature(a), place);
          } else if (was === undefined) fresh.push([el, a]);
          else {
            // stopped again before a frame has shown it set off on a plan made at the end of a long task: the browser
            // has it behind where it set off from, by the time the page's clock stands behind that plan (see settle)
            const planned = following.get(a);
            const place =
              planned && planned.at > drawn ? clockPlace(planned, was, drawn) : (Number(a.currentTime) || 0) - was;
            hold(el, a, place);
            stopped.set(signature(a), place);
          }
        } else if (a.playState === "running" && !plan && !starting) {
          // where it stood: held on this element, or (every copy of its mover made anew as it sets off) by its mover
          const place = places?.has(name) ? places.get(name)! : ran.has(a) ? undefined : entry(stood.get(tag(el, "data-mover") ?? ""), a)?.place; // prettier-ignore
          if (place === undefined) continue;
          starting = true;
          starters.push({ el, from: place + delayOf(a), running: mine.filter((b) => b.playState === "running") });
        }
      }
    }
    // Movers drawn in order with each other (a line) set off as one: each as far behind its clock as the others, so
    // that they stand where the clock had them all at one moment and keep their order while they come back onto it.
    // Where they stood apart otherwise (before they ever ran, where their `progress` put them), they move to that
    // spacing as they set off, each as little as it can. One that sets off while others of its line run goes as they do.
    const start = (s: (typeof starters)[number], plan: Catch | null | undefined) => {
      if (!plan) return;
      catching.set(s.el, plan);
      for (const b of s.running) catchBy.set(catchKey(s.el, b), plan);
    };
    const lineOf = new Map<string, typeof starters>();
    for (const s of starters) {
      const line = tag(s.el, "data-line");
      if (line === null) start(s, catchUp(s.from, longest(s.running), t));
      else lineOf.set(line, [...(lineOf.get(line) ?? []), s]);
    }
    for (const [line, set] of lineOf) {
      // the others of its line that run already: other movers, not the parts of its own that loop on their own (a
      // drone's rotors spin whether it flies or not), and not one that was not running at the last look (a mover that
      // is not held, drawn standing while it stopped, runs on the clock again in this same update)
      const setting = new Set(set.map((s) => tag(s.el, "data-mover")));
      const mates = [...loops].filter(([el, mine]) => {
        const id = tag(el, "data-mover");
        return (
          tag(el, "data-line") === line &&
          !setting.has(id) &&
          mine.some((a) => a.playState === "running" && (id === null ? ran.has(a) : ranThen.has(id)))
        );
      });
      // the cycle they all keep: the longest, if the others fit it (a lapped line's copies show over it)
      const cycles = set.map((s) => longest(s.running));
      const most = Math.max(...cycles);
      if (mates.length) {
        const plan = mates.map(([el]) => catching.get(el)).find((p) => p && over(p, t) === null);
        for (const s of set) start(s, plan);
      } else if (!cycles.every((c) => c > 0 && Math.abs(most / c - Math.round(most / c)) < 1e-6))
        for (const s of set) start(s, catchUp(s.from, longest(s.running), t));
      else {
        const lag = lagTogether(
          set.map((s, k) => ({ behind: (((t - s.from) % cycles[k]) + cycles[k]) % cycles[k], cycle: cycles[k] })),
          most,
        );
        const plan = catchUp(t - lag, most, t);
        for (const s of set) start(s, plan);
      }
    }
    // A copy the renderer makes while its mover stands (an update cuts its copies otherwise: a part added beside its
    // route) stands where its siblings stand, found by its mover's name, or else by the loop's timing and the rest of
    // the element's style (its route and where it stands still), not where its `progress` puts it.
    const alike = new Map<string, number>();
    for (const [el, mine] of fresh.length ? loops : []) {
      const keep = held.get(el);
      for (const a of mine)
        if (keep?.has(nameOf(a)) && a.playState === "paused") alike.set(lookOf(el, a), keep.get(nameOf(a))!);
    }
    // A loop its element did not have before (its copy's stretches changed as it stopped, so its visibility's keyframes
    // have a new name) stands where the element's other loops on the same cycle stand: the copy on show is the one for
    // where its mover stands.
    const later: [Element, Animation][] = [];
    for (const [el, a] of fresh) {
      const place = standing(el, a) ?? stopped.get(signature(a)) ?? alike.get(lookOf(el, a));
      if (place === undefined) later.push([el, a]);
      else hold(el, a, place);
    }
    for (const [el, a] of later) {
      const keep = held.get(el);
      const twin = keep && loops.get(el)!.find((b) => b !== a && keep.has(nameOf(b)) && cycleOf(b) === cycleOf(a));
      hold(el, a, twin ? keep.get(nameOf(twin))! : (Number(a.currentTime) || 0) - delayOf(a));
    }
    // what runs: on the page's clock, or on its way back to it
    for (const [el, mine] of loops) {
      let plan = catching.get(el);
      // an element that runs again holds nothing: not the places of loops it had while it stood (a copy's visibility,
      // whose keyframes are named after its stretches), which it would stand at, stale, if it had them again
      if (!mine.some((a) => a.playState === "paused")) held.delete(el);
      const delays = new Map<string, number>();
      const id = tag(el, "data-mover");
      for (const a of mine) {
        if (a.playState !== "running") continue;
        held.get(el)?.delete(nameOf(a));
        pinned.delete(a);
        // a copy made as its mover sets off
        if (!plan && !ran.has(a)) {
          plan = catchBy.get(catchKey(el, a));
          if (plan) catching.set(el, plan);
        }
        ran.set(a, delayOf(a));
        delays.set(nameOf(a), delayOf(a));
        if (plan) follow(a, plan, t);
        else if (a.startTime !== 0 || a.playbackRate !== 1) {
          if (a.playbackRate !== 1) a.playbackRate = 1;
          a.startTime = 0;
        }
        if (id !== null) {
          const went = runs.get(id) ?? { loops: new Map(), plan };
          runs.set(id, went);
          if (!went.loops.has(nameOf(a))) went.loops.set(nameOf(a), { delay: delayOf(a), cycle: cycleOf(a) });
        }
      }
      if (delays.size) going.set(el, { delays, plan });
      else going.delete(el);
    }
  };
  // Loops the browser starts with nothing changed under root: a scene shown from a hidden box (a closed Collapsible, a
  // pane), or reduced motion turned off. Those of one frame start together: the first to start syncs them all.
  let synced = NaN;
  const started = () => {
    const t = clock();
    if (t !== synced) ((synced = t), sync());
  };
  // animationstart is told once the frame they start in is on screen, a frame late: shown from a hidden box, the loops
  // would paint that frame each at the start of its cycle. The scene's box comes to have a size in the same frame, after
  // layout and before it is painted, which is when a ResizeObserver is told: they are put on the clock then. Root's box,
  // or its children's where it draws none of its own (a shell's `display: contents` wrapper). (A browser may tell of a
  // hidden box's size as it is first observed, or not: it starts as hidden.)
  let shown = false;
  const boxes = new Map<Element, boolean>();
  const sized =
    typeof ResizeObserver === "function"
      ? new ResizeObserver((seen) => {
          for (const { target, contentRect: r } of seen) boxes.set(target, r.width > 0 || r.height > 0);
          const now = [...boxes.values()].some(Boolean);
          if (now && !shown) ((synced = clock()), sync());
          shown = now;
        })
      : null;
  const measure = () => {
    if (!sized) return;
    for (const el of boxes.keys()) {
      if (el === root || el.parentElement === root) continue;
      sized.unobserve(el);
      boxes.delete(el);
    }
    for (const el of [root, ...root.children]) {
      if (boxes.has(el)) continue;
      boxes.set(el, false);
      sized.observe(el);
    }
  };
  const update = () => {
    glide();
    sync();
    measure();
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
  root.addEventListener("animationstart", started);
  const reduced = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  reduced?.addEventListener?.("change", sync);
  return () => {
    watch.disconnect();
    sized?.disconnect();
    root.removeEventListener("animationstart", started);
    reduced?.removeEventListener?.("change", sync);
    timers.forEach(clearTimeout);
    if (settling) cancelAnimationFrame(settling);
  };
}
