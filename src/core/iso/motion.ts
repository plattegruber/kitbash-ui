// Motion that survives updates. A CSS animation starts when its element is made, and again when the element is moved
// in the document, so after an update a rover's copies (and any loop a renderer had to move or remake) would each run
// on their own clock: two carts at once, or none. And a transition is lost when its element is moved: a renderer that
// keeps a lane's crates in depth order moves a crate in the same update that sends it along the belt, so the crate
// would jump instead of gliding. attachMotion pins every looping animation under `root` to the document's clock, so
// where a part is in its cycle depends only on the time and its own `delay`, and plays the transition a moved element
// missed.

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
 * Keep the motion under `root` (an isometric scene) right across updates: its loops on the page's clock, and the
 * glide of an element the renderer moved. Shells call it from an effect; without a shell, call it once on the element
 * you render scenes into. Returns a cleanup function.
 */
export function attachMotion(root: Element): () => void {
  if (typeof root.getAnimations !== "function" || typeof MutationObserver === "undefined") return () => {};
  // where each gliding element was at the last look, so a moved one can be sent from there
  const seen = new WeakMap<Element, Map<string, string>>();
  const gliders = () => root.querySelectorAll<HTMLElement | SVGElement>('[style*="transition"]');
  const record = (el: HTMLElement | SVGElement) => {
    const props = readTransition(el.style.getPropertyValue("transition"));
    seen.set(el, new Map([...props.keys()].map((p) => [p, el.style.getPropertyValue(p)])));
  };
  const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const resolve = (v: string) => {
    const name = /^var\((--[\w-]+)/.exec(v)?.[1];
    return name ? getComputedStyle(root).getPropertyValue(name).trim() || "ease" : v;
  };
  const glide = (moved: Set<Element>) => {
    if (still()) return;
    for (const el of moved) {
      const before = seen.get(el);
      if (!before || !(el instanceof HTMLElement || el instanceof SVGElement) || typeof el.animate !== "function")
        continue;
      for (const [prop, g] of readTransition(el.style.getPropertyValue("transition"), resolve)) {
        const from = before.get(prop),
          to = el.style.getPropertyValue(prop);
        if (from === undefined || from === to || !g.duration) continue;
        el.animate([{ [prop]: from }, { [prop]: to }], { ...g, fill: "backwards" });
      }
    }
  };
  const sync = () => {
    for (const a of root.getAnimations({ subtree: true })) {
      // only loops: a one-off (a crate gliding, a stamp landing) should play from when it starts
      if (a.playState !== "running" || a.effect?.getTiming().iterations !== Infinity) continue;
      if (a.startTime !== 0) a.startTime = 0;
    }
  };
  const update = (changes: MutationRecord[]) => {
    // an element taken out and put back in the same update was moved: its transitions never ran
    const moved = new Set<Element>();
    for (const c of changes)
      for (const n of c.removedNodes)
        if (n instanceof Element && n.isConnected && root.contains(n))
          for (const el of [n, ...n.querySelectorAll('[style*="transition"]')]) moved.add(el);
    glide(moved);
    gliders().forEach(record);
    sync();
  };
  gliders().forEach(record);
  sync();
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
