import { cn } from "../cn";

export interface PanelOptions {
  /** Remove body padding (for tables, logs and full-bleed charts). */
  flush?: boolean;
  /** Adds paper grain to the surface. */
  grain?: boolean;
  /** The body takes the height the header and footer leave, so a panel stretched by a grid has no dead space. */
  fill?: boolean;
  /** The body scrolls and the header and footer stay put. Give the panel a height (`class="h-64"`). Implies `fill`. */
  scroll?: boolean;
  class?: string;
}
/** What decides a panel's layout: its options, and whether it has a footer (which is kept on the bottom edge). */
type PanelLayout = PanelOptions & { footer?: boolean };
const column = ({ fill, scroll, footer }: PanelLayout) => fill || scroll || footer;

/** Classes for the parts of a Panel: a hairline sheet with registration ticks in the corners. */
export const PANEL = {
  root: ({ grain, class: className, ...layout }: PanelLayout = {}) =>
    cn(
      "relative min-w-0 rounded-sm border border-line bg-surface",
      column(layout) && "flex min-h-0 flex-col",
      grain && "tx-grain",
      className,
    ),
  // above the body, which comes after it: a menu opened from the header drops over the body, not under it
  header: "relative z-2 flex min-h-10 shrink-0 items-center gap-2 border-b border-line px-3.5 py-2",
  code: "num text-[11px] text-ink-3",
  title: "label text-ink",
  /** Free to shrink, so a link or a `Select` in it gives way before the header overflows. */
  actions: "ml-auto flex min-w-0 items-center gap-2",
  body: (layout: PanelLayout = {}) =>
    cn(
      "relative z-1",
      !layout.flush && "p-3.5",
      column(layout) && "min-h-0 flex-1",
      layout.scroll && "relative overflow-y-auto outline-none focus-visible:focus-ring focus-visible:-outline-offset-2",
    ),
  /** Bottom edge for totals, a legend or the panel's own actions. */
  footer: "relative z-1 flex min-h-10 shrink-0 items-center gap-2 border-t border-line px-3.5 py-2",
  ticks: [
    "pointer-events-none absolute size-2 border-edge -top-px -left-px border-t border-l",
    "pointer-events-none absolute size-2 border-edge -top-px -right-px border-t border-r",
    "pointer-events-none absolute size-2 border-edge -bottom-px -left-px border-b border-l",
    "pointer-events-none absolute size-2 border-edge -right-px -bottom-px border-r border-b",
  ],
};
