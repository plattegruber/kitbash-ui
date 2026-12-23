import { cn } from "../cn";
import { h, type VInput, type VNode } from "../vnode";
import { icon } from "./icon";

/**
 * Classes for a section that opens and closes, on native `<details>` and `<summary>` (the browser provides the
 * keyboard, the state and find-in-page). Put the `chevron` (the `chevron-right` icon) first inside the summary.
 */
export const DISCLOSURE = {
  root: (className?: string) => cn("min-w-0", className),
  /** The row you press: the focus target. Hides the browser's own marker. */
  summary:
    "flex cursor-default list-none items-center gap-2 rounded-xs py-1 text-sm leading-5 text-ink outline-none select-none focus-visible:focus-ring [&::-webkit-details-marker]:hidden",
  /** Points right when closed and turns down when its own `<details>` is open. */
  chevron: "text-ink-2 transition-transform duration-150 ease-snap [details[open]>summary>&]:rotate-90",
  /** Around the summary text: `data-part="summary"`, named for the prop, as a `Panel`'s title is `title`. */
  label: "min-w-0 flex-1",
  /** Indented to line up with the summary text. */
  body: "pt-1.5 pb-1 pl-5",
};

/**
 * The Disclosure component's props (for the view function, see `DisclosureProps`). `Content` is what the summary
 * accepts; each shell narrows it (React `ReactNode`, Svelte `string | Snippet`).
 */
export interface DisclosureOptions<Content = unknown> {
  /** The row that is always visible. */
  summary: Content;
  /**
   * Called with the new state when the reader (or the browser: find-in-page, a `name` group) opens or closes it. When
   * `open` is set, a press is a request: apply it here, and the element follows the prop.
   */
  onOpenChange?: (open: boolean) => void;
  /**
   * Whether it is open. Pass it with `onOpenChange` to control it (Svelte: or bind it, `bind:open`); leave it out and
   * the element keeps its own state.
   */
  open?: boolean;
  /** Open at first, then left to the reader. Ignored when `open` is set. */
  defaultOpen?: boolean;
  class?: string;
}

export interface DisclosureProps {
  /** The row that is always visible: text, or drawn content. */
  summary: VInput;
  /** Open it now. Left out, the element keeps the state the reader gave it: nothing here ever closes it. */
  open?: boolean;
  class?: string;
}

/**
 * A section that opens and closes, drawn by a view: native `<details>`, the chevron first in the summary, then the
 * `summary` (`data-part="summary"`, as in the shells), then the children in the body (`data-part="body"`). `open: true` is a request,
 * not a state: the renderers open the element when it appears and never close it, so a reader who opened or closed
 * it keeps what they chose while the view is drawn again. For a disclosure an app controls, use the shell component.
 * Restyle the parts from `class`: `[&_[data-part=body]]:pl-0`.
 */
export function disclosure({ summary, open, class: className }: DisclosureProps, ...children: VInput[]): VNode {
  return h(
    "details",
    { class: DISCLOSURE.root(className), open: open === true },
    h(
      "summary",
      { class: DISCLOSURE.summary },
      icon({ name: "chevron-right", class: DISCLOSURE.chevron }),
      h("span", { "data-part": "summary", class: DISCLOSURE.label }, summary),
    ),
    h("div", { "data-part": "body", class: DISCLOSURE.body }, children),
  );
}

/** What keeps its own press when it sits inside a summary: the browser gives the click to it, not to the row. */
const OWN_PRESS = "a[href], button, input, select, textarea, label";

/**
 * Whether a click that reached a `<summary>` is a press on the row itself. It is not when it landed on a control
 * placed inside the summary (a link, a button), or when a handler has already cancelled it. A shell that answers
 * the press itself, instead of leaving it to the browser, asks this first.
 */
export function isSummaryPress(e: {
  target: EventTarget | null;
  currentTarget: EventTarget | null;
  defaultPrevented: boolean;
}): boolean {
  const summary = e.currentTarget;
  if (e.defaultPrevented || !(summary instanceof Element) || !(e.target instanceof Element)) return false;
  if (!summary.contains(e.target)) return false;
  const control = e.target.closest(OWN_PRESS);
  return !control || control === summary || !summary.contains(control);
}
