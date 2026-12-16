/**
 * Selection inside a drawing (a chart, a scene), framework-free: the view marks what selects what with
 * `selectButton()` and `selectTarget()`, and `attachSelect()` makes the rendered DOM answer the pointer and the keys.
 * A drawing is one image to assistive technology until something in it can be selected; then it is a group of
 * buttons, each named with what it is and its status.
 */
import { cn } from "../cn";
import { h, type VNode } from "../vnode";

export interface SelectHandlers {
  /** A node, station or item was clicked, or activated with Enter or Space. Show it with the `selected` prop. */
  onSelect?: (id: string) => void;
}

/** Classes for the element a reader focuses to select something. Its focus ring is drawn by `SELECT_RING_CLASS`. */
export const SELECT_CLASS = "group/select cursor-pointer outline-none";
/**
 * Classes for the focus ring drawn inside a selectable element: shown while it has keyboard focus. Draw it in
 * `var(--color-info)`, 2px, just outside the shape, as `focus-ring` does for HTML.
 */
export const SELECT_RING_CLASS = "pointer-events-none opacity-0 group-focus-visible/select:opacity-100";

/**
 * Attributes for the one element a reader focuses and activates to select `id`: a button named `label`, marked
 * `aria-current` while it is the selected one. Give each selectable thing exactly one.
 */
export function selectButton(id: string, label: string, selected = false, className?: string) {
  return {
    "data-select": id,
    role: "button",
    tabindex: 0,
    "aria-label": label,
    "aria-current": selected ? "true" : undefined,
    class: cn(SELECT_CLASS, className),
  };
}

/**
 * What a reader presses in a drawing: an invisible rectangle over the thing (`x`, `y`, `width`, `height` in the
 * drawing's pixels) that takes the pointer, and the focus ring 3px outside it. Make these the only children of the
 * element made with `selectButton` (or of a link), drawn over the thing, and mark the thing's own text
 * `aria-hidden`: a button that holds no text is named by its label alone, which the visible words are part of.
 */
export function selectArea(x: number, y: number, width: number, height: number): VNode[] {
  return [
    h("rect", { key: "hit", x, y, width, height, fill: "none", "pointer-events": "all" }),
    h("rect", {
      key: "ring",
      x: x - 3,
      y: y - 3,
      width: width + 6,
      height: height + 6,
      rx: 3,
      fill: "none",
      stroke: "var(--color-info)",
      "stroke-width": 2,
      class: SELECT_RING_CLASS,
    }),
  ];
}

/**
 * Attributes for drawing that selects `id` when clicked but is not a stop for the keyboard: the body of a machine
 * whose label is the button, or a second copy of something drawn twice. Hidden from assistive technology.
 */
export function selectTarget(id: string, className?: string) {
  return { "data-select": id, "aria-hidden": "true", class: cn("cursor-pointer", className) };
}

/**
 * Make a rendered drawing selectable: a click on anything marked by `selectButton` or `selectTarget` calls
 * `onSelect` with its id, and so do Enter and Space on a focused button. Reads `on.onSelect` when something happens,
 * so a shell can attach once and keep the handler current. Keyboard focus follows a focused button's id when the
 * drawing moves it, and goes to its neighbour when it leaves the drawing. Call on an element that contains the
 * drawing; returns a cleanup function.
 */
export function attachSelect(root: Element, on: SelectHandlers): () => void {
  const owner = (t: EventTarget | null) => {
    const el = t instanceof Element ? t.closest("[data-select]") : null;
    return el && root.contains(el) ? el : null;
  };
  const click = (e: Event) => {
    const el = owner(e.target);
    if (el) on.onSelect?.(el.getAttribute("data-select")!);
  };
  const keydown = (e: Event) => {
    const { key, target } = e as KeyboardEvent;
    if (key !== "Enter" && key !== " ") return;
    // only the button itself: a link or a control inside something selectable keeps its own keys
    if (!(target instanceof Element) || !target.matches('[data-select][role="button"]') || owner(target) !== target)
      return;
    e.preventDefault();
    on.onSelect?.(target.getAttribute("data-select")!);
  };
  // A button can move: a crate is a button only in the lane it rests in, so when its item goes to another station
  // the focused element stops being one. Focus then follows the id to its new button instead of falling to the page.
  const isButton = (el: Element) => el.isConnected && root.contains(el) && el.matches(BUTTON);
  // the button that has focus, by id. Kept when focus falls to the page because a renderer moved its element or it
  // stopped being a button; dropped when the reader takes focus elsewhere. A browser may report the blur of a moved
  // element only once it is back, so a blur that goes nowhere is judged a moment later, after the mutations.
  // `around`: the ids of the buttons in order when it took focus, so that focus goes to a neighbour when its own
  // button leaves the drawing altogether (an order shipped), instead of to the start of the page
  let held: { id: string; el: Element; around: string[] } | null = null;
  const ids = () => [...root.querySelectorAll(BUTTON)].map((b) => b.getAttribute("data-select")!);
  const focusin = (e: Event) => {
    const t = e.target;
    held = t instanceof Element && isButton(t) ? { id: t.getAttribute("data-select")!, el: t, around: ids() } : null;
  };
  const focusout = (e: Event) => {
    if ((e as FocusEvent).relatedTarget) held = null;
    else
      setTimeout(() => {
        const active = document.activeElement;
        if (held && !(active && root.contains(active))) held = null;
      });
  };
  const follow = (changes: MutationRecord[]) => {
    if (!held) return;
    const { id, el, around } = held;
    const active = document.activeElement;
    const moved = changes.some((c) => [...c.removedNodes].some((n) => n === el || n.contains(el)));
    const dropped = !active || active === document.body ? moved || !isButton(el) : active === el && !isButton(el);
    if (!dropped) return; // focus is somewhere on purpose, or still where it was
    const buttons = [...root.querySelectorAll(BUTTON)];
    const by = (want: string) => buttons.find((b) => b.getAttribute("data-select") === want);
    // its own button, else the next one that was after it, else the one before
    const at = around.indexOf(id);
    const next =
      by(id) ??
      [...around.slice(at + 1), ...around.slice(0, Math.max(0, at)).reverse()].map(by).find((b) => !!b) ??
      buttons[0];
    if (next && next !== active) (next as HTMLElement | SVGElement).focus({ preventScroll: true });
  };
  const watch = typeof MutationObserver === "undefined" ? null : new MutationObserver(follow);
  watch?.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["role", "tabindex"] });
  root.addEventListener("click", click);
  root.addEventListener("keydown", keydown);
  root.addEventListener("focusin", focusin);
  root.addEventListener("focusout", focusout);
  return () => {
    watch?.disconnect();
    root.removeEventListener("click", click);
    root.removeEventListener("keydown", keydown);
    root.removeEventListener("focusin", focusin);
    root.removeEventListener("focusout", focusout);
  };
}

const BUTTON = '[data-select][role="button"][tabindex]';
