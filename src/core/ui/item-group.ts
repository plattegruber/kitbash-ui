import { cn } from "../cn";
import { buttonClass } from "./button";

/**
 * An ItemGroup's props, for items of type `T`. `Content` is what the heading accepts and `Draw` is how one item is
 * drawn; each shell narrows them (React `ReactNode` and `(item, index) => ReactNode`, Svelte `string | Snippet` and
 * `Snippet<[item, index]>`).
 */
export interface ItemGroupOptions<T = unknown, Content = unknown, Draw = unknown> {
  /** The heading. */
  title: Content;
  /** Everything in the group; only the first `limit` are drawn while it is folded. */
  items: T[];
  /** Draws one item, given the item and its index; it is placed in the group's `<li>`. */
  item: Draw;
  /** A stable key for each item. Default: its index. */
  itemKey?: (item: T, index: number) => string | number;
  /** Called with the state the reader asked for. When `expanded` is set, apply it there: the component follows the prop. */
  onExpandedChange?: (expanded: boolean) => void;
  /** The number beside the heading. Default: the number of items; pass the server's total when it knows of more than it sent. */
  count?: number;
  /** Items shown while the group is folded. Default 3. */
  limit?: number;
  /** Whether every item is shown. Pass it with `onExpandedChange` to control it; leave it out and the component keeps its own state. */
  expanded?: boolean;
  /** Unfolded at first, then left to the reader. Ignored when `expanded` is set. Default false. */
  defaultExpanded?: boolean;
  /** Heading level of the title, to fit the page outline. Default 3. */
  level?: 2 | 3 | 4 | 5;
  /** The one line shown in place of the list when there are no items. Default "Nothing here." */
  empty?: string;
  class?: string;
}

export interface ItemGroupFold {
  /** How many items, from the start, are drawn. */
  shown: number;
  /** How many items the fold keeps back right now (0 when unfolded). */
  hidden: number;
  /** What the fold button says ("Show 4 more", "Show fewer"), or null when there is nothing to fold. */
  more: string | null;
}

/**
 * What a group draws: the first `limit` items while folded, all of them unfolded, and the words of the button
 * between the two. The button only ever counts items the group was given, never `count`: it cannot show what it
 * does not have.
 */
export function itemGroupFold({
  total,
  limit = 3,
  expanded = false,
}: {
  total: number;
  limit?: number;
  expanded?: boolean;
}): ItemGroupFold {
  const cap = Math.max(0, Math.floor(limit));
  const extra = Math.max(0, total - cap);
  if (extra === 0) return { shown: total, hidden: 0, more: null };
  return expanded
    ? { shown: total, hidden: 0, more: "Show fewer" }
    : { shown: cap, hidden: extra, more: `Show ${extra} more` };
}

/**
 * Classes for a heading with a count over a list that folds after a few items ("Needs you: 25, three shown, Show 22
 * more"). The items are the app's own markup, each in an `<li>`. Unfolding moves focus to the first item it revealed
 * (`focusRevealed`), so a keyboard or screen reader carries on reading where the new items begin, and the button
 * (now "Show fewer") follows them; folding leaves focus on the button. With no items the group says so in one line
 * (`empty`) rather than vanishing, so a cleared group reads as clear, not as missing.
 */
export const ITEM_GROUP = {
  root: (className?: string) => cn("flex min-w-0 flex-col gap-2", className),
  /** The heading: the title and its count on one line. */
  heading: "flex min-w-0 items-baseline gap-2 text-sm leading-5 font-medium text-ink",
  title: "min-w-0 wrap-anywhere",
  count: "num shrink-0 text-xs font-normal text-ink-3",
  list: "flex min-w-0 flex-col gap-2",
  /** Each item's `<li>`. The first revealed one takes focus, so it can show where reading resumes. */
  item: "min-w-0 rounded-xs outline-none focus-visible:focus-ring",
  /** The fold button: a ghost button under the list, lined up with the items. */
  more: buttonClass({ variant: "ghost", size: "sm", class: "-ml-2.5 self-start text-ink-2" }),
  empty: "text-sm leading-5 text-ink-3",
};

export interface ItemGroupIds {
  title: string;
  list: string;
}
/** The ids that tie the heading, the list and the fold button together, from one unique base (React `useId()`, Svelte `$props.id()`). */
export function itemGroupIds(base: string): ItemGroupIds {
  return { title: `${base}-title`, list: `${base}-list` };
}

/**
 * After unfolding, move focus to the item at `index` (the first one revealed, which is `limit`). The item's `<li>`
 * takes focus without becoming a tab stop. Does nothing if that item is not there (the app refused to unfold).
 */
export function focusRevealed(list: HTMLElement | null | undefined, index: number) {
  const item = list?.children[index];
  if (!(item instanceof HTMLElement)) return;
  item.tabIndex = -1;
  item.focus({ preventScroll: true });
  // focusable only this once: leaving it drops the attribute, so a later click inside the item does not focus the item
  item.addEventListener("blur", () => item.removeAttribute("tabindex"), { once: true });
}
