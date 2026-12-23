/**
 * A large scene on the docs pages, in a box that scrolls sideways: the scene shrinks with its panel to `SCENE_MIN_SCALE`
 * of its own size at the least, and past that the box scrolls, so its labels (11px, details 10px) stay readable on a
 * phone. Both docs pages use it, React through `SceneScroll` (parts.tsx) and Svelte through `{@attach holdSceneScale}`.
 */

/** How far a docs scene shrinks before its box scrolls instead: its labels stay at about 9px. */
export const SCENE_MIN_SCALE = 0.8;

/**
 * Keep the scene inside `box` at least `SCENE_MIN_SCALE` of its own width (its viewBox's), whether it fits its width or
 * not, as it changes; and while the box's scroller (its parent) scrolls, let the keyboard reach it. Returns the
 * cleanup.
 */
export function holdSceneScale(box: HTMLElement): () => void {
  const scroller = box.parentElement!;
  const update = () => {
    const svg = box.querySelector("svg");
    const width = svg?.viewBox.baseVal?.width;
    const min = width ? `${Math.ceil(width * SCENE_MIN_SCALE)}px` : "";
    if (box.style.minWidth !== min) box.style.minWidth = min;
    const scrolls = scroller.scrollWidth > scroller.clientWidth + 1;
    // the keyboard scrolls what it can reach: a scene with nothing to press in it gives its box a tab stop
    if (scrolls && !box.querySelector("[tabindex], a[href], button")) scroller.setAttribute("tabindex", "0");
    else scroller.removeAttribute("tabindex");
  };
  update();
  const changes = new MutationObserver(update);
  changes.observe(box, { childList: true, subtree: true, attributeFilter: ["viewBox"] });
  const resize = new ResizeObserver(update);
  resize.observe(scroller);
  // What a key moves focus to comes into view: Chromium leaves a thing in the drawing that only touches the box's edge
  // where it is, out of sight. Only on a key: focus that follows a moving crate (preventScroll) does not scroll the box.
  const doc = box.ownerDocument;
  let keyed = false;
  const key = () => {
    keyed = true;
    setTimeout(() => (keyed = false));
  };
  const reveal = (e: FocusEvent) => {
    if (keyed && e.target instanceof Element) e.target.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  doc.addEventListener("keydown", key, true);
  box.addEventListener("focusin", reveal);
  return () => {
    changes.disconnect();
    resize.disconnect();
    doc.removeEventListener("keydown", key, true);
    box.removeEventListener("focusin", reveal);
  };
}
