import { cn } from "../cn";
import { type StyleMap } from "../vnode";

export interface PanesOptions {
  /**
   * Column widths once the panes sit side by side, as a CSS grid track list: `"20rem minmax(0,1fr) 24rem"`. Left
   * out, the panes share the width equally. Tracks wider than the panes' box scroll sideways; nothing is cut off.
   * Give one track per pane (no `repeat()`) and a collapsed pane's track leaves with it.
   */
  columns?: string;
  class?: string;
}

export interface PaneOptions {
  /** Names the pane: it becomes a region landmark (`<section>`). Left out, it is a plain `<div>`. */
  label?: string;
  /** The pane scrolls on its own. Default true; false when its child brings its own scroller (a `ScrollFollow`) and should fill the pane. */
  scroll?: boolean;
  /**
   * The pane is not drawn (`hidden`) and its column leaves the grid, so the others take the room. The state is the
   * app's; give the pane an `id` and spread `paneToggle()` on the button that hides and shows it.
   */
  collapsed?: boolean;
  class?: string;
}

/**
 * Classes for regions side by side that each scroll on their own (chat, canvas, queue), inside a parent that gives
 * them a height: an `AppFrame` with `scroll={false}`, a `Panel` with `fill`, a box with a height. The root is a size
 * container; the panes sit side by side once it is `@3xl` (48rem) wide. Narrower (a phone, a small window), they
 * stack in order with a rule between them and the whole set scrolls as one, so nothing is trapped off-screen.
 * The `minmax(0,1fr)` rows and `min-h-0` / `min-w-0` on every level are here so no app writes them again.
 */
export const PANES = {
  /** The outer box: a size container, the scroller while the panes are stacked or wider than it. */
  root: (className?: string) =>
    cn("@container relative h-full min-h-0 min-w-0 overflow-auto overscroll-contain", className),
  /** The grid inside: one column while stacked, the `columns` tracks (or equal ones) side by side. */
  grid: (columns?: string) =>
    cn(
      "grid min-h-full grid-cols-[minmax(0,1fr)] @3xl:h-full @3xl:min-h-0 @3xl:grid-rows-[minmax(0,1fr)]",
      columns === undefined ? "@3xl:grid-flow-col @3xl:auto-cols-[minmax(0,1fr)]" : "@3xl:grid-cols-[var(--panes)]",
    ),
  /** The custom property the grid reads its tracks from, for the root's `style`. */
  style: (columns?: string): StyleMap => (columns === undefined ? {} : { "--panes": columns }),
  /**
   * One region: a hairline before every pane that follows a shown one (above it while stacked, beside it side by
   * side), so a collapsed first pane leaves no rule at the edge.
   */
  pane: ({ scroll = true, class: className }: PaneOptions = {}) =>
    cn(
      "relative min-w-0 border-line @max-3xl:[:not([hidden])~&]:border-t @3xl:min-h-0 @3xl:[:not([hidden])~&]:border-l",
      scroll
        ? "relative outline-none focus-visible:focus-ring focus-visible:-outline-offset-2 @3xl:overflow-y-auto"
        : "@3xl:grid @3xl:grid-cols-[minmax(0,1fr)] @3xl:grid-rows-[minmax(0,1fr)]",
      className,
    ),
};

/** A CSS grid track list split into its tracks; spaces inside `minmax( … )` or `[name]` stay in their track. */
export function splitTracks(columns: string): string[] {
  const tracks: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of columns.trim()) {
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    if (/\s/.test(ch) && depth === 0) {
      if (current) tracks.push(current);
      current = "";
    } else current += ch;
  }
  if (current) tracks.push(current);
  return tracks;
}

/**
 * The track list once collapsed panes have left: `collapsed[i]` says whether the i-th pane is hidden. `columns`
 * must name one track per pane; when the counts differ (a `repeat()`, a pane added), it is returned as given, since
 * which track belongs to which pane cannot be known. Undefined columns stay undefined: equal columns need no list.
 */
export function panesColumns(columns: string | undefined, collapsed: boolean[]): string | undefined {
  if (columns === undefined) return undefined;
  const tracks = splitTracks(columns);
  if (tracks.length !== collapsed.length) return columns;
  const kept = tracks.filter((_, i) => !collapsed[i]);
  return kept.length ? kept.join(" ") : "none";
}

/**
 * Keep a `Panes` grid's tracks in step with which of its panes are collapsed (`hidden`). Shells call it from an
 * effect with the grid element and `columns`; it sets the grid's own `--panes` and follows panes as they are hidden,
 * shown, added or removed. Returns a cleanup function.
 */
export function attachPanes(grid: HTMLElement, columns: string | undefined): () => void {
  const apply = () => {
    const tracks = panesColumns(
      columns,
      [...grid.children].map((pane) => pane.hasAttribute("hidden")),
    );
    if (tracks === undefined) grid.style.removeProperty("--panes");
    else grid.style.setProperty("--panes", tracks);
  };
  apply();
  // the panes are the grid's children: what happens deeper inside them (a chat growing) is not this controller's
  const watch = new MutationObserver((records) => {
    if (records.some((r) => r.target === grid || r.target.parentNode === grid)) apply();
  });
  watch.observe(grid, { childList: true, subtree: true, attributeFilter: ["hidden"] });
  return () => {
    watch.disconnect();
    grid.style.removeProperty("--panes");
  };
}

/**
 * Attributes for the button that hides and shows panes ("Hide side panels"), to spread on it: `aria-controls` names
 * the panes by id, `aria-expanded` is true while they are shown. The label and the state stay with the app.
 */
export function paneToggle({ controls, collapsed }: { controls: string | string[]; collapsed: boolean }): {
  "aria-controls": string;
  "aria-expanded": boolean;
} {
  return { "aria-controls": ([] as string[]).concat(controls).join(" "), "aria-expanded": !collapsed };
}
