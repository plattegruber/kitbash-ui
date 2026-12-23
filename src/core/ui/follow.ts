import { cn } from "../cn";
import { isPinnedToBottom } from "./log-stream";

export interface FollowOptions {
  /** Called when the reader leaves the end (false) or comes back to it (true). Not called for the initial state. */
  onPinnedChange?: (pinned: boolean) => void;
  /** How many pixels from the end still count as "at the end". Default 24, at least 1. Read at every check, so it may be a getter. */
  threshold?: number;
  /** While this returns true, new content does not move the reader (they are answering a question, say). Following resumes at the next change after it returns false. */
  hold?: () => boolean;
}

/** The `ScrollFollow` component's props: the controller's, and the region's name. */
export interface ScrollFollowOptions extends FollowOptions {
  /** Names the region for assistive technology. Left out, it is a plain scroll container (still focusable, to scroll). */
  label?: string;
  class?: string;
}

/** The slack `isPinnedToBottom` allows; a different `threshold` shifts the measurement by the difference. */
const PIN_SLACK = 24;
/** What a follower lets the helpers below tell it. */
interface Follower {
  /** The reader asked to come back to the end. */
  pin: () => void;
  /** The position was moved on the reader's behalf: pinned if that is the end, not pinned if it is not. */
  moved: () => void;
}
/** Controllers by element, so `scrollToEnd` and `scrollIntoViewWithin` can tell a follower what they did. */
const followers = new WeakMap<Element, Follower>();

/** Classes for a scroll container that follows its end (`attachFollow`): focusable, so the keyboard can scroll it. */
export const followClass = (className?: string) =>
  cn(
    "relative min-h-0 overflow-y-auto outline-none focus-visible:focus-ring focus-visible:-outline-offset-2",
    className,
  );

/**
 * Scroll a container to its end. `smooth` glides there, unless the reader asked for reduced motion.
 * A container that `attachFollow` looks after is pinned again at once, so it keeps following while it glides.
 */
export function scrollToEnd(el: HTMLElement, { smooth }: { smooth?: boolean } = {}) {
  const calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (smooth && !calm && typeof el.scrollTo === "function") el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  else el.scrollTop = el.scrollHeight;
  followers.get(el)?.pin();
}

/**
 * Bring `target` into view inside the scroll container `el` with the least movement: nothing moves if it is already
 * in view, and something taller than the container shows its start. It never glides. A container that
 * `attachFollow` looks after stops following if this leaves its end, so new output does not pull the reader away.
 */
export function scrollIntoViewWithin(el: HTMLElement, target: Element) {
  if (!el.contains(target) || target === el) return;
  const box = el.getBoundingClientRect();
  const rect = target.getBoundingClientRect();
  // Where the target sits in the part of the container that shows content (inside its border).
  const top = rect.top - box.top - el.clientTop;
  const bottom = rect.bottom - box.top - el.clientTop;
  let delta = 0;
  if (top < 0) delta = top;
  else if (bottom > el.clientHeight) delta = Math.min(top, bottom - el.clientHeight);
  if (Number.isFinite(delta) && delta !== 0) el.scrollTop += delta;
  followers.get(el)?.moved();
}

/**
 * Keep a scroll container at its end while the reader is at the end: a transcript or a log that follows new output.
 * It starts pinned and scrolled to the end, and follows new children, text that grows inside an existing child and
 * late layout changes (an image loading). A reader who scrolls up is left alone until they return to the end, the
 * content shrinks back to where they are, or `scrollToEnd` is called. A reader who opens or closes a disclosure
 * (`<details>`) inside it is not carried to the end of what they opened. Returns a cleanup function.
 */
export function attachFollow(el: HTMLElement, options: FollowOptions = {}) {
  let pinned = true;
  let lastTop = 0;
  const setPinned = (next: boolean) => {
    if (next === pinned) return;
    pinned = next;
    options.onPinnedChange?.(next);
  };
  // Below 1 px nothing would count as the end: scroll positions are fractional on a zoomed or dense display.
  const atEnd = () =>
    isPinnedToBottom({
      scrollHeight: el.scrollHeight,
      scrollTop: el.scrollTop + Math.max(1, options.threshold ?? PIN_SLACK) - PIN_SLACK,
      clientHeight: el.clientHeight,
    });
  const toEnd = () => {
    el.scrollTop = el.scrollHeight;
    lastTop = el.scrollTop;
  };
  // Only a move away from the end unpins: content that grew, or a glide towards the end, leaves the reader
  // short of the end for a moment without them having asked to stop.
  const scroll = () => {
    const top = el.scrollTop;
    if (atEnd()) setPinned(true);
    else if (top < lastTop) setPinned(false);
    lastTop = top;
  };
  const pin = () => {
    lastTop = el.scrollTop;
    setPinned(true);
  };
  const moved = () => {
    lastTop = el.scrollTop;
    if (el.clientHeight > 0) setPinned(atEnd());
  };
  // A disclosure the reader toggles changes the height, and following that would carry them past what they opened.
  // The press is noted here; the browser toggles the element right after the click, before anything below can run.
  let pressed: { details: HTMLDetailsElement; open: boolean } | null = null;
  let forget: ReturnType<typeof setTimeout> | undefined;
  const press = (event: Event) => {
    const summary = event.target instanceof Element ? event.target.closest("summary") : null;
    const details = summary?.parentElement;
    const noted =
      summary && el.contains(summary) && details instanceof HTMLDetailsElement ? { details, open: details.open } : null;
    pressed = noted;
    clearTimeout(forget);
    // The browser toggles straight after the click, and an app that answers the press itself does so in the same
    // turn. A press that has toggled nothing by the next turn never will (it landed on a link inside the summary):
    // it is forgotten, so the same disclosure opened by the app later is not taken for the reader's doing.
    if (noted)
      forget = setTimeout(() => {
        if (pressed === noted && noted.details.open === noted.open) pressed = null;
      });
  };
  /** True if the change being looked at is the reader's own toggle, which is then settled here. */
  const toggled = () => {
    const was = pressed;
    // not toggled yet: the press stays noted, since a change can be seen between the click and the toggle
    if (!was || was.details.open === was.open) return false;
    pressed = null;
    // Opening leaves the reader where they pressed. A browser can jump into what was opened by itself (scroll
    // anchoring puts back the position they had inside it before they closed it), before any scroll event says so.
    if (was.details.open && el.scrollTop > lastTop) el.scrollTop = lastTop;
    moved();
    return true;
  };
  const toggle = (event: Event) => {
    if (pressed && event.target === pressed.details) toggled();
  };
  // A change can also bring the end back to a reader who had left it (the transcript was cleared, a message
  // collapsed) without moving them, so no scroll event says so. A hidden container has no end to be at.
  const follow = () => {
    if (toggled()) return;
    if (!pinned) {
      if (el.clientHeight > 0 && atEnd()) pin();
    } else if (options.hold?.() !== true) toEnd();
  };

  // Size changes that are not DOM changes (an image arriving, a disclosure opening, the container itself resizing).
  const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(follow);
  sizes?.observe(el);
  for (const child of el.children) sizes?.observe(child);
  const changes = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type !== "childList" || r.target !== el) continue;
      for (const n of r.addedNodes) if (n instanceof Element) sizes?.observe(n);
      for (const n of r.removedNodes) if (n instanceof Element) sizes?.unobserve(n);
    }
    follow();
  });
  changes.observe(el, { childList: true, characterData: true, subtree: true });

  el.addEventListener("scroll", scroll, { passive: true });
  // `toggle` does not bubble, so it is caught on the way down.
  el.addEventListener("click", press, true);
  el.addEventListener("toggle", toggle, true);
  const follower: Follower = { pin, moved };
  followers.set(el, follower);
  toEnd();
  return () => {
    el.removeEventListener("scroll", scroll);
    el.removeEventListener("click", press, true);
    el.removeEventListener("toggle", toggle, true);
    clearTimeout(forget);
    changes.disconnect();
    sizes?.disconnect();
    if (followers.get(el) === follower) followers.delete(el);
  };
}
