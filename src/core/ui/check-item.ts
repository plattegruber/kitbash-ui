import { cn } from "../cn";
import { safeHref } from "./markdown";
import { LINK_CLASS } from "./prose";

export interface CheckItemOptions {
  /** What there is to do, in one line. It names the checkbox. */
  title: string;
  /** Makes the title a link. Checked with `safeHref`: a target it refuses leaves the title as text. */
  href?: string;
  /** The app's own link schemes to keep as links (`["tower"]` keeps `tower://run/42`). */
  schemes?: readonly string[];
  /** A second, quieter line: where it came from, why it is here. */
  detail?: string;
  /** A figure at the end of the row, already formatted: "25m", "$4.10". */
  value?: string;
  /** Ticked. Leave it out and the checkbox keeps its own state, starting from `defaultChecked`. */
  checked?: boolean;
  /** Called with whether the row is now ticked, each time the reader changes it. */
  onChange?: (checked: boolean) => void;
  /**
   * Opens the title's link in the app's own way (a router): called with the target on an ordinary click. Throw or
   * reject: not opened, and nothing else happens.
   */
  onOpen?: (href: string) => void | Promise<void>;
  class?: string;
}

/**
 * Classes for one row of a checklist: a checkbox, a title, a detail line, a figure and one action. Ticked, the title is
 * struck through as well as muted. Put rows in an `ItemGroup`, or in the `<li>`s of a list of your own.
 */
export const CHECK_ITEM = {
  root: (className?: string) =>
    cn("group/check-item flex min-w-0 items-start gap-2.5 py-1.5 text-sm leading-5 text-ink", className),
  /** Around the checkbox and its drawn box, on the title's line. */
  check: "relative mt-0.5 flex shrink-0 has-disabled:opacity-45",
  body: "flex min-w-0 flex-1 flex-col",
  /** The title: a `<label>` for the checkbox, or a link. */
  title: (link: boolean) =>
    cn(
      "w-fit max-w-full wrap-anywhere",
      link ? LINK_CLASS : "cursor-default",
      "group-has-[[data-part=check]:checked]/check-item:text-ink-3 group-has-[[data-part=check]:checked]/check-item:line-through",
    ),
  detail: "text-xs leading-4 text-ink-3 wrap-anywhere",
  value: "num shrink-0 text-xs leading-5 text-ink-2",
  /** The action's slot. It is one line tall, so a small button does not push the row apart. */
  action: "-my-1 flex min-h-7 shrink-0 items-center gap-1",
};

export interface CheckItemIds {
  control: string;
  title: string;
  detail: string;
}
/** The ids that tie the checkbox to its title and detail, from one unique base (React `useId()`, Svelte `$props.id()`). */
export function checkItemIds(base: string): CheckItemIds {
  return { control: `${base}-check`, title: `${base}-title`, detail: `${base}-detail` };
}

/** The target to put on the title's `<a>`, or null when the title is not a link. */
export function checkItemHref({ href, schemes }: Pick<CheckItemOptions, "href" | "schemes">): string | null {
  return href === undefined ? null : safeHref(href, schemes ?? []);
}
