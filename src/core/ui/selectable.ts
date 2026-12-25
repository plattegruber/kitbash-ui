/**
 * Selection inside a drawing (a chart, a scene), framework-free: the view marks what selects what with
 * `selectButton()` and `selectTarget()`, and `attachSelect()` makes the rendered DOM answer the pointer and the keys.
 * A drawing is one image to assistive technology until something in it can be selected; then it is a group of
 * buttons, each named with what it is and its status, and one stop for the keyboard, moved through with the arrows.
 *
 * Why a group of buttons with a roving tabindex, and not a composite role: `listbox` and `grid` would make each thing an
 * `option` or a `gridcell` (no links among them, `aria-selected` for what is chosen, rows a scene does not have), and
 * `toolbar` promises keys along one line. `application` takes a screen reader's own keys away. An `img` cannot hold
 * focusable things, so `aria-activedescendant` on it would point at what assistive technology does not see. A group
 * keeps every button and link in the accessibility tree, where a screen reader reads each in turn and presses it with
 * its own keys (a click), while the keyboard alone meets the drawing once.
 */
import { cn } from "../cn";
import { h, type VNode } from "../vnode";

export interface SelectHandlers {
  /** A node, station or item was clicked, or activated with Enter or Space. Show it with the `selected` prop. */
  onSelect?: (id: string) => void;
}

/** Classes for the element a reader focuses to select something. Its focus ring is drawn by `SELECTABLE_RING_CLASS`. */
export const SELECTABLE_CLASS = "group/select cursor-pointer outline-none";
/**
 * Classes for the focus ring drawn inside a selectable element: shown while it has keyboard focus. Draw it in
 * `var(--color-info)`, 2px on screen (`screenStroke(2)`), just outside the shape, as `focus-ring` does for HTML. In a
 * `PanZoom`, keep the gap on screen too (divide it by `var(--pan-zoom-scale, 1)` in CSS, as `selectArea` does).
 */
export const SELECTABLE_RING_CLASS = "pointer-events-none opacity-0 group-focus-visible/select:opacity-100";

/**
 * Attributes for a line `px` pixels wide on screen however large the drawing is shown: a scene fitted to its box
 * (`vector-effect`) or enlarged in a `PanZoom` (which gives its content `--pan-zoom-scale`). For a focus ring or a
 * selection mark, which must read the same at every zoom; what is drawn grows and shrinks as it should.
 */
export function screenStroke(px: number) {
  return {
    "stroke-width": px,
    "vector-effect": "non-scaling-stroke",
    style: { "stroke-width": `calc(${px}px / var(--pan-zoom-scale, 1))` },
  };
}

/**
 * Attributes for the one element a reader focuses and activates to select `id`: a button named `label`, marked
 * `aria-current` while it is the selected one. Give each selectable thing exactly one. It is drawn a stop for the
 * keyboard (tabindex 0); `attachSelect` leaves only one stop per drawing.
 */
export function selectButton(id: string, label: string, selected = false, className?: string) {
  return {
    "data-select": id,
    role: "button",
    tabindex: 0,
    "aria-label": label,
    "aria-current": selected ? "true" : undefined,
    class: cn(SELECTABLE_CLASS, className),
  };
}

/**
 * What a reader presses in a drawing: an invisible rectangle over the thing (`x`, `y`, `width`, `height` in the
 * drawing's pixels) that takes the pointer, and the focus ring 3px outside it. In a `PanZoom` the ring stays as close
 * on screen at any zoom: one of the drawing's pixels out (for the shape's own outline, enlarged with it) and two of the
 * screen's (a scene fitted to its box keeps it 3 of the drawing's pixels out). Make these the only children of the
 * element made with `selectButton` (or of a link), drawn over the thing, and mark the thing's own text
 * `aria-hidden`: a button that holds no text is named by its label alone, which the visible words are part of.
 */
export function selectArea(x: number, y: number, width: number, height: number): VNode[] {
  const ring = screenStroke(2);
  // a pixel of the drawing, for the shape's own outline (which grows as it is enlarged), and two on screen
  const gap = "(1px + 2px / var(--pan-zoom-scale, 1))";
  return [
    h("rect", { key: "hit", x, y, width, height, fill: "none", "pointer-events": "all" }),
    h("rect", {
      key: "ring",
      // where it is at the drawing's own size; the style below moves it with a PanZoom's scale
      x: x - 3,
      y: y - 3,
      width: width + 6,
      height: height + 6,
      rx: 3,
      fill: "none",
      stroke: "var(--color-info)",
      ...ring,
      // the gap on screen, as the line's width is: SVG geometry as CSS, which overrides the attributes above
      style: {
        ...ring.style,
        x: `calc(${x}px - ${gap})`,
        y: `calc(${y}px - ${gap})`,
        width: `calc(${width}px + 2 * ${gap})`,
        height: `calc(${height}px + 2 * ${gap})`,
        rx: `calc(${gap})`,
      },
      class: SELECTABLE_RING_CLASS,
    }),
  ];
}

/** A box on screen, in a drawing's pixels: [left, top, right, bottom]. */
export type HitBox = [left: number, top: number, right: number, bottom: number];

/** The least a pointer target measures each way, in CSS pixels at a drawing's natural size (WCAG 2.5.8). */
export const HIT_MIN = 24;

/**
 * Where a small thing in a drawing takes the pointer: its own box grown to `min` each way about its middle, but never
 * over `under` (the boxes of things drawn before it, which it would cover: a crate further back in a queue) past
 * where its own box reaches, so each keeps the clicks on what is seen of it. Draw it with `selectHit` as the thing's
 * first child, under its drawing, so that what is drawn after it keeps its own clicks too.
 */
export function hitBox(own: HitBox, under: HitBox[] = [], min = HIT_MIN): HitBox {
  const [l, t, r, b] = own;
  const [cx, cy] = [(l + r) / 2, (t + b) / 2];
  const box: HitBox = [
    Math.min(l, cx - min / 2),
    Math.min(t, cy - min / 2),
    Math.max(r, cx + min / 2),
    Math.max(b, cy + min / 2),
  ];
  const area = ([x0, y0, x1, y1]: HitBox) => (x1 - x0) * (y1 - y0);
  for (const u of under) {
    const [ul, ut, ur, ub] = u;
    if (ul >= box[2] || ur <= box[0] || ut >= box[3] || ub <= box[1]) continue;
    // a side the other lies wholly beyond: stop short of it there, on the side that gives up least
    const cuts: HitBox[] = [];
    if (ur <= l) cuts.push([Math.max(box[0], ur), box[1], box[2], box[3]]);
    if (ub <= t) cuts.push([box[0], Math.max(box[1], ub), box[2], box[3]]);
    if (ul >= r) cuts.push([box[0], box[1], Math.min(box[2], ul), box[3]]);
    if (ut >= b) cuts.push([box[0], box[1], box[2], Math.min(box[3], ut)]);
    if (cuts.length > 0) box.splice(0, 4, ...cuts.reduce((x, y) => (area(y) > area(x) ? y : x)));
    else {
      // it overlaps the thing's own box: grow on no side it reaches past
      if (ul < l) box[0] = l;
      if (ut < t) box[1] = t;
      if (ur > r) box[2] = r;
      if (ub > b) box[3] = b;
    }
  }
  return box;
}

/**
 * The invisible rectangle that takes the pointer over `box` (see `hitBox`): give it to the element that selects. It
 * takes none while the thing is hidden (`visibility`), as its drawing does.
 */
export function selectHit([x0, y0, x1, y1]: HitBox): VNode {
  return h("rect", {
    key: "hit",
    x: x0,
    y: y0,
    width: x1 - x0,
    height: y1 - y0,
    fill: "none",
    "pointer-events": "visible",
  });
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
 * so a shell can attach once and keep the handler current.
 *
 * The drawing is one stop for the keyboard, however much it holds: Tab comes in on the selected thing (the one marked
 * `aria-current`), else on the first, and goes on out of the drawing. Inside it the arrow keys move to the nearest
 * thing on screen that way, and Home and End to the first and the last, in the order a screen reader meets them.
 * Escape is left to the app. Every button and link stays in the accessibility tree, so a screen reader still reads
 * each one. Focus stays on a thing when the drawing moves it, and goes to the thing nearest it on screen when it leaves
 * the drawing.
 * Call on an element that contains the drawing; returns a cleanup function, which puts every stop back.
 */
export function attachSelect(root: Element, on: SelectHandlers): () => void {
  const owner = (t: EventTarget | null) => {
    const el = t instanceof Element ? t.closest("[data-select]") : null;
    return el && root.contains(el) ? el : null;
  };
  const items = () => [...root.querySelectorAll(ITEM)];
  const isItem = (el: Element) => el.isConnected && root.contains(el) && el.matches(ITEM);
  const focus = (el: Element | undefined, preventScroll = false) =>
    (el as HTMLElement | SVGElement | undefined)?.focus({ preventScroll });

  // Roving focus: the one thing a Tab comes in on holds tabindex 0, every other -1
  const settle = () => {
    const all = items();
    const active = document.activeElement;
    const stop =
      (active && all.includes(active) ? active : null) ??
      all.find((el) => el.getAttribute("aria-current") === "true") ??
      all[0];
    for (const el of all) {
      const want = el === stop ? "0" : "-1";
      if (el.getAttribute("tabindex") !== want) el.setAttribute("tabindex", want);
    }
  };

  // What a press went down on, and where. The drawing can move under a press that stays put (a cart on its route, a
  // crate gliding), or show another copy of the same thing there (a mover's copies take turns), so its click lands on
  // what holds both: a press that stayed put selects what it went down on.
  let down: { id: string; x: number; y: number } | null = null;
  const pointerdown = (e: Event) => {
    const p = e as PointerEvent;
    const el = p.isPrimary !== false && p.button === 0 ? owner(p.target) : null;
    down = el ? { id: el.getAttribute("data-select")!, x: p.clientX, y: p.clientY } : null;
  };
  const click = (e: Event) => {
    const [was, m] = [down, e as MouseEvent];
    down = null;
    const el = owner(e.target);
    if (el) on.onSelect?.(el.getAttribute("data-select")!);
    // a click from that press (not a key's, nor a script's), the hand where it went down
    else if (was && m.detail > 0 && Math.hypot(m.clientX - was.x, m.clientY - was.y) <= PRESS_SLOP)
      on.onSelect?.(was.id);
  };
  const keydown = (e: Event) => {
    const event = e as KeyboardEvent;
    const { key, target } = event;
    if (!(target instanceof Element)) return;
    // the drawing holding focus for a thing that could not take it: an arrow, Home or End goes to the drawing's stop
    if (target === lent && key in MOVES && !(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)) {
      e.preventDefault();
      focus(items().find((el) => el.getAttribute("tabindex") === "0" && drawn(el)) ?? items().find(drawn));
      return;
    }
    if (!isItem(target)) return;
    if (key === "Enter" || key === " ") {
      // only the button itself: a link, or a control inside something selectable, keeps its own keys
      if (!target.matches(BUTTON) || owner(target) !== target) return;
      e.preventDefault();
      on.onSelect?.(target.getAttribute("data-select")!);
      return;
    }
    if (!(key in MOVES) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    e.preventDefault();
    const all = items();
    // Home and End to the first and the last that are drawn: a crate hidden in a machine cannot take focus
    const shown = key === "Home" || key === "End" ? all.filter(drawn) : all;
    const next =
      key === "Home" ? shown[0] : key === "End" ? shown[shown.length - 1] : nearest(target, all, MOVES[key as Move]);
    if (next && next !== target) focus(next);
  };

  // the drawing itself, made focusable to hold focus when the last thing in it went
  let lent: Element | null = null;
  // A thing can move: a crate is a button only in the lane it rests in, so when its item goes to another station
  // the focused element stops being one. Focus then follows the id to its new button instead of falling to the page.
  // `held`: the thing that has focus, by id. Kept when focus falls to the page because a renderer moved its element,
  // it stopped being a button or it was hidden; dropped when the reader takes focus elsewhere. A browser may report the
  // blur of a moved element only once it is back, so a blur that goes nowhere is judged a moment later, after the
  // mutations.
  // `around`: the ids of the things in order when it took focus, and `spot`: where it was last drawn, so that focus goes
  // to a neighbour when its own leaves the drawing altogether (an order shipped), instead of to the start of the page.
  // The neighbour is the thing nearest that spot on screen: the order of the markup is the order things are drawn in,
  // and a selected label is drawn last, wherever it stands.
  let held: { id: string | null; el: Element; around: (string | null)[]; spot: Spot | null } | null = null;
  let live = true;
  // the latest wait for a thing to take focus back from the drawing: an earlier one stops
  let waits = 0;
  /** Whether focus cannot stay on `el`: it left the drawing, stopped being a stop, or is hidden. */
  const unfocusable = (el: Element) =>
    !isItem(el) ||
    getComputedStyle(el).visibility === "hidden" ||
    !!el.closest("[inert]") ||
    (el as Element & { checkVisibility?: (o: object) => boolean }).checkVisibility?.({ visibilityProperty: true }) ===
      false;
  const idOf = (el: Element) => el.getAttribute("data-select") ?? el.getAttribute("href");
  const focusin = (e: Event) => {
    const t = e.target;
    held = t instanceof Element && isItem(t) ? { id: idOf(t), el: t, around: items().map(idOf), spot: spot(t) } : null;
    settle();
  };
  const focusout = (e: Event) => {
    const to = (e as FocusEvent).relatedTarget;
    if (to) held = null;
    if (to instanceof Node && root.contains(to)) return;
    // The thing lost focus because it cannot keep it (hidden as a crate passes through a machine, or gone): back into
    // the drawing before anything else runs, so the page never holds it, not even for a frame
    const lost = !to && held && unfocusable(held.el) ? held : null;
    queueMicrotask(() => {
      const active = document.activeElement;
      if (live && lost && held === lost && !(active && root.contains(active))) recover(null);
    });
    setTimeout(() => {
      if (!live) return;
      const active = document.activeElement;
      if (active && root.contains(active)) return;
      // Focus fell to the page with no mutation to say why: if the thing can no longer take it (it was hidden, as a
      // crate is while it passes through a machine), it goes back to the drawing. If the thing still could, the reader
      // or the app sent it away (a press elsewhere, `blur()` on Escape), and it stays where it went.
      if (held && (!active || active === document.body) && unfocusable(held.el)) recover(null);
      else held = null;
      // out of the drawing: the next Tab comes back in on the selected thing
      if (!(document.activeElement && root.contains(document.activeElement))) settle();
    });
  };
  /**
   * The middle of `el` on screen, in widths of the drawing from its top left corner, so the same however a PanZoom
   * pans or zooms it or the page scrolls; none when it is not drawn. (The drawing, not `root`: a shell's element may
   * draw no box of its own, `display: contents`.)
   */
  const spot = (el: Element): Spot | null => {
    if (!drawn(el)) return null;
    const [b, f] = [el.getBoundingClientRect(), (root.querySelector("svg") ?? root).getBoundingClientRect()];
    const s = f.width || 1;
    return [(b.left + b.width / 2 - f.left) / s, (b.top + b.height / 2 - f.top) / s];
  };
  const follow = (changes: MutationRecord[]) => {
    if (!held) return;
    const { el } = held;
    // a crate moves on: where it is now is where its neighbours are, should it leave
    if (el.isConnected) held.spot = spot(el) ?? held.spot;
    const active = document.activeElement;
    const moved = changes.some((c) => [...c.removedNodes].some((n) => n === el || n.contains(el)));
    const dropped = !active || active === document.body ? moved || !isItem(el) : active === el && !isItem(el);
    if (dropped) recover(active); // else focus is somewhere on purpose, or still where it was
  };
  /**
   * Focus back in the drawing, on the held thing's own element, else on the one drawn nearest where it was (ties to the
   * next one that was after it, then the one before), else, when it was not drawn, on the next one after it or the one
   * before.
   */
  const recover = (active: Element | null) => {
    if (!held) return;
    const { id, around, spot: was } = held;
    const pick = () => {
      const all = items();
      const by = (want: string | null) => all.find((b) => idOf(b) === want);
      const own = by(id);
      if (own) return own;
      const at = around.indexOf(id);
      const near = [...around.slice(at + 1), ...around.slice(0, Math.max(0, at)).reverse()]
        .map(by)
        .filter((b): b is Element => !!b);
      if (was) {
        let best: { el: Element; dist: number } | undefined;
        for (const el of [...near, ...all.filter((b) => !near.includes(b))]) {
          const there = spot(el);
          const dist = there && Math.hypot(there[0] - was[0], there[1] - was[1]);
          if (dist !== null && (!best || dist < best.dist - 1e-6)) best = { el, dist };
        }
        if (best) return best.el;
      }
      return near[0] ?? all[0];
    };
    const next = pick();
    if (next === active) return;
    if (next) focus(next, true);
    if (next && document.activeElement === next) return;
    // Nothing left, or what is next cannot take focus yet (a crate stays hidden on its new lane until it comes into
    // view there): the drawing itself holds it meanwhile, and the thing takes it as soon as it can, never the page.
    const drawing = root.querySelector("svg");
    if (!drawing) return;
    if (!drawing.hasAttribute("tabindex")) {
      drawing.setAttribute("tabindex", "-1");
      lent = drawing;
    }
    // A wait of a moment shows no ring round the whole drawing (the browser's own, which would flash); with nothing
    // left to wait for, the drawing keeps it, as where focus is
    if (next && drawing === lent) drawing.style.setProperty("outline-style", "none");
    focus(drawing, true);
    if (!next) return;
    let tries = 0;
    const turn = ++waits;
    const again = () => {
      if (turn !== waits) return; // a later wait took over
      const waiting = live && document.activeElement === drawing && ++tries <= WAIT_FRAMES;
      // looked up again each frame: the thing may have moved on once more while it was waited for
      const want = waiting ? pick() : undefined;
      if (want) focus(want, true);
      if (want && document.activeElement !== want) frame(again);
      else if (drawing === lent) drawing.style.removeProperty("outline-style");
    };
    frame(again);
  };
  const watch =
    typeof MutationObserver === "undefined"
      ? null
      : new MutationObserver((changes) => {
          follow(changes);
          settle();
        });
  watch?.observe(root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["role", "tabindex", "href", "aria-current"],
  });
  settle();
  root.addEventListener("pointerdown", pointerdown);
  root.addEventListener("click", click);
  root.addEventListener("keydown", keydown);
  root.addEventListener("focusin", focusin);
  root.addEventListener("focusout", focusout);
  return () => {
    watch?.disconnect();
    root.removeEventListener("pointerdown", pointerdown);
    root.removeEventListener("click", click);
    root.removeEventListener("keydown", keydown);
    root.removeEventListener("focusin", focusin);
    root.removeEventListener("focusout", focusout);
    live = false;
    lent?.removeAttribute("tabindex");
    (lent as SVGElement | null)?.style.removeProperty("outline-style");
    // every stop as the view drew it: a button is one, a link is the browser's
    for (const el of items())
      if (el.matches(BUTTON)) el.setAttribute("tabindex", "0");
      else el.removeAttribute("tabindex");
  };
}

const BUTTON = '[data-select][role="button"][tabindex]';
/** How far, in CSS pixels, a hand may move between a press and its click and still select what it went down on. */
const PRESS_SLOP = 8;
/** How long a thing that cannot take focus yet is waited for: about two seconds of frames. */
const WAIT_FRAMES = 120;
const frame = (fn: () => void) =>
  typeof requestAnimationFrame === "function" ? requestAnimationFrame(fn) : setTimeout(fn, 16);
/** What the keyboard stops on in a drawing: its buttons and its links. */
const ITEM = `${BUTTON}, svg a[href]`;

/** A point on screen, in widths of the drawing from its top left corner. */
type Spot = [x: number, y: number];

type Move = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown" | "Home" | "End";
/** Each arrow key as a screen direction: [x, y]. */
const MOVES: Record<Move, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  Home: [0, 0],
  End: [0, 0],
};

/** Whether a thing is drawn where it can take focus: it has a box on screen and is not hidden. */
function drawn(el: Element) {
  const b = el.getBoundingClientRect();
  return !(b.width === 0 && b.height === 0) && getComputedStyle(el).visibility !== "hidden";
}

/**
 * The thing nearest `from` on screen in direction `[dx, dy]`: of those that lie that way (their middle at least as far
 * along it as across it, or their boxes in line: sharing a row, or a column), the one with the least distance along it
 * plus twice the distance across it (none across when in line), ties going to the nearer. When nothing lies that way,
 * the same of those whose middle is merely on that side, so an arrow with anything on its side still moves. That does
 * not promise every thing an arrow in: one that lies diagonally from each of its neighbours, each time behind a better
 * one, can be no arrow's target (as it could under the half-plane rule alone). Things not drawn (no box, or hidden) are
 * passed over.
 */
function nearest(from: Element, all: Element[], [dx, dy]: [number, number]): Element | undefined {
  const a = from.getBoundingClientRect();
  const ax = a.left + a.width / 2;
  const ay = a.top + a.height / 2;
  type Best = { el: Element; score: number; dist: number } | undefined;
  const better = (best: Best, el: Element, score: number, dist: number): Best =>
    !best || score < best.score - 0.5 || (Math.abs(score - best.score) <= 0.5 && dist < best.dist)
      ? { el, score, dist }
      : best;
  // the best that lies that way, and the best merely on that side
  let ahead: Best;
  let aside: Best;
  for (const el of all) {
    if (el === from) continue;
    if (!drawn(el)) continue;
    const b = el.getBoundingClientRect();
    const bx = b.left + b.width / 2;
    const by = b.top + b.height / 2;
    const along = (bx - ax) * dx + (by - ay) * dy;
    if (along < 1) continue;
    // in line when the boxes overlap across the direction of travel
    const inLine = dx !== 0 ? b.top < a.bottom && b.bottom > a.top : b.left < a.right && b.right > a.left;
    const off = Math.abs(dx !== 0 ? by - ay : bx - ax);
    const score = along + 2 * (inLine ? 0 : off);
    const dist = Math.hypot(bx - ax, by - ay);
    if (inLine || along >= off) ahead = better(ahead, el, score, dist);
    else aside = better(aside, el, score, dist);
  }
  return (ahead ?? aside)?.el;
}
