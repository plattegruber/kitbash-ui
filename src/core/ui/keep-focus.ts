/**
 * Keyboard focus that stays with an item of a list while a renderer moves, re-inserts or removes it: the plumbing
 * behind `attachBoard` and `attachWorkOrderList`. Not in the barrel.
 */

export interface KeepFocusOptions<P> {
  /** The attribute that marks an item and holds its id (`data-card`). Focus on an item, or inside one, is held. */
  attr: string;
  /** Where the item `id` stands now (its neighbours, its column), remembered while focus is on it. */
  where: (id: string) => P;
  /**
   * Where focus goes once the item `id` was moved or left: the item itself if it is still there, else a neighbour
   * found from `was`, else a container. One that cannot take focus is lent `tabindex="-1"` until cleanup.
   */
  next: (id: string, was: P) => HTMLElement | null | undefined;
}

/**
 * Keep focus inside `root` when the item that has it is moved or leaves: on the same element if the renderer put it
 * back in its item, else where `next` says (the same item wherever it went, else a neighbour), never on the page. Focus the reader or the app sends away stays away, and a recovery that did
 * not land is not tried again later. Returns a cleanup function.
 */
export function keepFocus<P>(root: HTMLElement, { attr, where, next }: KeepFocusOptions<P>): () => void {
  const sel = `[${attr}]`;
  const itemOf = (el: Element) => {
    const item = el.closest<HTMLElement>(sel);
    return item && root.contains(item) ? item : null;
  };
  // What has focus, the item it is in, and where that item stood while it had it, to find its place should it leave
  let held: { el: HTMLElement; id: string; was: P } | null = null;
  const hold = (el: HTMLElement) => {
    const item = itemOf(el);
    const id = item?.getAttribute(attr);
    held = id ? { el, id, was: where(id) } : null;
  };
  const lent = new Set<HTMLElement>();
  let live = true;
  const fell = () => !document.activeElement || document.activeElement === document.body;
  /** Whether focus cannot stay where it was: it left the root, is in no item, or was moved (which drops focus). */
  const gone = (el: HTMLElement, changes: MutationRecord[]) =>
    !root.contains(el) ||
    !itemOf(el) ||
    changes.some((c) => [...c.removedNodes].some((n) => n === el || n.contains(el)));
  const recover = () => {
    if (!live || !held) return;
    const { el, id, was } = held;
    // Let go first: if focus lands on an item, `focusin` holds it again; if it does not (the target is hidden or
    // inert), nothing is held, so nothing takes focus back from the page later.
    held = null;
    // The very element, if the renderer put it back in its item (a keyed each re-inserts the items it moves): focus on
    // a button inside an item stays on that button, as it does when a renderer moves the other items instead.
    if (root.contains(el) && itemOf(el)?.getAttribute(attr) === id) {
      el.focus({ preventScroll: true });
      if (document.activeElement === el) return;
    }
    const to = next(id, was);
    if (!to) return;
    if (to.tabIndex < 0 && !to.hasAttribute("tabindex")) {
      to.setAttribute("tabindex", "-1");
      lent.add(to);
    }
    to.focus({ preventScroll: true });
  };
  const follow = (changes: MutationRecord[]) => {
    if (!held) return;
    if (fell()) {
      if (gone(held.el, changes)) recover();
    } else if (document.activeElement !== held.el)
      held = null; // focus is somewhere else, on purpose
    // still on it: its place is where it is now
    else hold(held.el);
  };
  const watch = typeof MutationObserver === "undefined" ? null : new MutationObserver(follow);
  watch?.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: [attr] });
  const focusin = (e: FocusEvent) => {
    if (e.target instanceof HTMLElement) hold(e.target);
    else held = null;
  };
  const focusout = (e: FocusEvent) => {
    if (e.relatedTarget) return void (held = null);
    // Focus went nowhere: the reader or the app sent it away (`blur()`), or a renderer removed or moved the item (which
    // Chromium reports as a blur while the element is still in place). Judged once the change is done, before anything
    // else runs: what the renderer did is waiting in the observer's queue.
    const was = held;
    queueMicrotask(() => {
      if (!live || !was || held !== was || document.activeElement === was.el) return; // (the window lost focus)
      if (!fell()) return void (held = null); // to a frame
      const changes = watch?.takeRecords() ?? [];
      if (gone(was.el, changes)) recover();
      else held = null;
    });
  };
  root.addEventListener("focusin", focusin);
  root.addEventListener("focusout", focusout);
  return () => {
    live = false;
    watch?.disconnect();
    root.removeEventListener("focusin", focusin);
    root.removeEventListener("focusout", focusout);
    lent.forEach((el) => el.removeAttribute("tabindex"));
  };
}
