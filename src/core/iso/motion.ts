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
  const seen = new WeakMap<Element, Map<string, string>>();
  const playing = new WeakMap<Element, Map<string, Animation>>();
  const gliders = () => root.querySelectorAll<Glider>('[style*="transition"]');
  const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const resolve = (v: string) => {
    const name = /^var\((--[\w-]+)/.exec(v)?.[1];
    return name ? getComputedStyle(root).getPropertyValue(name).trim() || "ease" : v;
  };
  const glide = (el: Glider) => {
    const before = seen.get(el);
    const props = readTransition(el.style.getPropertyValue("transition"), resolve);
    seen.set(el, new Map([...props.keys()].map((p) => [p, el.style.getPropertyValue(p)])));
    if (!before || typeof el.animate !== "function" || still()) return;
    for (const [prop, g] of props) {
      const was = before.get(prop),
        to = el.style.getPropertyValue(prop);
      if (was === undefined || was === to || !g.duration) continue;
      const mine = playing.get(el) ?? new Map<string, Animation>();
      playing.set(el, mine);
      const running = mine.get(prop);
      // from where it is now: part way along a glide still playing, else where it rested
      const from =
        running && running.playState === "running" ? getComputedStyle(el).getPropertyValue(prop) || was : was;
      running?.cancel();
      mine.set(prop, el.animate([{ [prop]: from }, { [prop]: to }], { ...g, fill: "backwards" }));
    }
  };
  // A paused loop (a stopped belt's crates) holds the page's time at which it paused, kept for each element and
  // animation: a copy the renderer moves or makes while it is paused starts its animation again, and is put back to
  // the same moment, so it stands where its siblings do rather than at the start of its cycle.
  const held = new WeakMap<Element, Map<string, number>>();
  const now = () => {
    const t = root.ownerDocument.timeline?.currentTime;
    return typeof t === "number" ? t : performance.now();
  };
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
    gliders().forEach(glide);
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
