// One clock for a scene's motion. A CSS animation starts when its element is made, and again when the element is
// moved in the document, so after an update a rover's copies (and any loop a renderer had to move or remake) would
// each run on their own clock: two carts at once, or none. This pins every looping animation under `root` to the
// document's clock, so where a part is in its cycle depends only on the time and its own `delay`.

/**
 * Keep the looping motion under `root` (an isometric scene) on the page's clock across updates. Shells call it from
 * an effect; without a shell, call it once on the element you render scenes into. Returns a cleanup function.
 */
export function attachClock(root: Element): () => void {
  if (typeof root.getAnimations !== "function" || typeof MutationObserver === "undefined") return () => {};
  const sync = () => {
    for (const a of root.getAnimations({ subtree: true })) {
      // only loops: a one-off (a crate gliding, a stamp landing) should play from when it starts
      if (a.playState !== "running" || a.effect?.getTiming().iterations !== Infinity) continue;
      if (a.startTime !== 0) a.startTime = 0;
    }
  };
  sync();
  const watch = new MutationObserver(sync);
  watch.observe(root, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["style", "class"],
  });
  return () => watch.disconnect();
}
