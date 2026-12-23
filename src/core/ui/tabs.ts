import { cn } from "../cn";

/**
 * The props Tabs takes in every shell. The React shell also passes any other React Aria Components `Tabs` prop
 * through (`orientation`, `keyboardActivation` …); those are React's alone and not part of the shared surface.
 */
export interface TabsOptions {
  /** The id of the tab that is shown. Leave it out (or use `defaultSelected`) to let the tabs keep their own state. Svelte: bindable. */
  selected?: string;
  /** The tab to start on when `selected` is not given. Default: the first enabled tab. */
  defaultSelected?: string;
  /** Called with the id of the tab that becomes current. */
  onChange?: (id: string) => void;
  class?: string;
}

/** The props of the row of tabs inside `Tabs`. */
export interface TabListOptions {
  /** Names the set of tabs for assistive technology. */
  label?: string;
  class?: string;
}

/** The props of one tab. */
export interface TabOptions {
  /** Matches the `id` of the `TabPanel` it shows. */
  id: string;
  /** Cannot be chosen, and arrow keys skip it. */
  disabled?: boolean;
  class?: string;
}

/** The props of the panel a tab shows. */
export interface TabPanelOptions {
  /** Matches the `id` of its `Tab`. */
  id: string;
  class?: string;
}

/**
 * Classes for tabs. The selected tab carries `data-selected`; its marker grows from the centre.
 * A list wider than its container scrolls sideways, so the rule under it is drawn inside the list and the focus
 * ring inside the tab: neither can be clipped by the scroll box.
 */
export const TABS = {
  root: (className?: string) => cn("flex min-w-0 flex-col", className),
  list: (className?: string) =>
    cn(
      "relative flex gap-0 overflow-x-auto shadow-[inset_0_-1px_0_0_var(--color-line)] [scrollbar-width:none]",
      className,
    ),
  tab: (className?: string) =>
    cn(
      "label group relative shrink-0 cursor-default px-3 py-2.5 whitespace-nowrap text-ink-3 outline-none transition-colors duration-150",
      "hover:text-ink data-selected:text-ink focus-visible:focus-ring focus-visible:-outline-offset-2 data-focus-visible:focus-ring data-focus-visible:-outline-offset-2 disabled:opacity-40 data-disabled:opacity-40",
      className,
    ),
  marker:
    "absolute inset-x-2 bottom-0 h-0.5 origin-center scale-x-0 bg-signal transition-transform duration-200 ease-snap group-data-selected:scale-x-100",
  panel: (className?: string) => cn("pt-3.5 outline-none focus-visible:focus-ring", className),
};

/** Roving-focus arithmetic for a tab list: which index a key press moves to (or null to ignore the key). */
export function nextTabIndex(key: string, current: number, count: number) {
  if (key === "ArrowRight") return (current + 1) % count;
  if (key === "ArrowLeft") return (current - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

/**
 * Which tab is current: the wanted one if it exists and is enabled, otherwise the first enabled tab, so the
 * list always has a keyboard entry point. `undefined` only when every tab is disabled or there are none.
 */
export function resolveTab(wanted: string | undefined, tabs: { id: string; disabled?: boolean }[]) {
  const enabled = tabs.filter((t) => !t.disabled);
  return (enabled.find((t) => t.id === wanted) ?? enabled[0])?.id;
}
