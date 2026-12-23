import { cn } from "../cn";

/**
 * A Collapsible's props. `Content` is what a slot that takes markup accepts; each shell narrows it (React
 * `ReactNode`, Svelte `string | Snippet`).
 */
export interface CollapsibleOptions<Content = unknown> {
  /** The heading: what the toggle says. */
  title: Content;
  /** Under the header, shown closed or open: a line of context, badges. */
  detail?: Content;
  /** Beside the title, outside the toggle: they stay visible and pressable while the body is closed. */
  actions?: Content;
  /** Called with the state the reader asked for. When `open` is set, a press is a request: apply it here, and the component follows the prop. */
  onOpenChange?: (open: boolean) => void;
  /**
   * Whether the body is shown. Pass it with `onOpenChange` to control it (Svelte: or bind it, `bind:open`); leave it out
   * and the component keeps its own state.
   */
  open?: boolean;
  /** Open at first, then left to the reader. Ignored when `open` is set. Default false. */
  defaultOpen?: boolean;
  /** Heading level of the title, to fit the page outline. Default 3. */
  level?: 2 | 3 | 4 | 5;
  class?: string;
}

/**
 * Classes for a section that opens and closes whose header row also holds actions that stay visible and pressable
 * while it is closed (a to-do with "Chat about this", a queue item with "Approve"). The title is a heading that
 * holds the toggle: a native `<button>` with `aria-expanded` and `aria-controls`, the chevron first inside it. The
 * actions sit beside the heading, outside the button. This is not a `Disclosure`: a `<summary>` is one big control,
 * and a button placed inside it is not reachable as a button of its own. With nothing in the body there is nothing to
 * open: the title is shown without a toggle, in the same place.
 */
export const COLLAPSIBLE = {
  root: (className?: string) => cn("min-w-0", className),
  /** The row that is always visible: the heading, then the actions; the actions wrap under it when space runs out. */
  // The chevron hangs in the header's left padding, so actions that wrap under the title line up with its text.
  header: "flex min-w-0 flex-wrap items-start gap-x-3 gap-y-1.5 pl-5",
  heading: "min-w-[min(100%,12rem)] flex-1 text-sm leading-5 font-medium text-ink",
  /** The button: the press target and the focus ring, as wide as the heading. */
  toggle:
    "group/toggle -ml-5 flex w-[calc(100%+1.25rem)] min-w-0 cursor-default items-start gap-2 rounded-xs py-1 text-left outline-none select-none focus-visible:focus-ring pointer-coarse:min-h-11",
  /** The title shown without a toggle, lined up with the toggle's text. Put the `gap` where the chevron would be. */
  still: "-ml-5 flex min-w-0 items-start gap-2 py-1",
  /** Holds the chevron's place in a title without a toggle, so titles in a list line up. */
  gap: "size-3 shrink-0",
  /** Points right when closed and turns down when open. */
  chevron: "mt-1 text-ink-2 transition-transform duration-150 ease-snap group-aria-expanded/toggle:rotate-90",
  title: "min-w-0 flex-1 wrap-anywhere",
  actions: "flex shrink-0 flex-wrap items-center gap-2",
  /** Under the header, closed or open: a line of context, badges. Indented to line up with the title. */
  detail: "flex min-w-0 flex-col gap-1.5 pt-1 pl-5",
  /** Indented to line up with the title. Not drawn while closed (`hidden`). */
  body: "pt-2 pb-1 pl-5",
};

export interface CollapsibleIds {
  title: string;
  body: string;
}
/** The ids that tie a collapsible's toggle to its body, from one unique base (React `useId()`, Svelte `$props.id()`). */
export function collapsibleIds(base: string): CollapsibleIds {
  return { title: `${base}-title`, body: `${base}-body` };
}
