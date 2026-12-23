import { cn } from "../cn";

/** Which edge the aside sits on. */
export type FrameSide = "left" | "right";
/** `prose` = a reading column (a transcript, a form); `page` = the full working width. */
export type FrameContainer = "prose" | "page";

/**
 * An AppFrame's props. `Content` is what a region that takes markup accepts; each shell narrows it (React
 * `ReactNode`, Svelte `string | Snippet`). The children are the region that scrolls.
 */
export interface AppFrameOptions<Content = unknown> {
  /** Top bar: the title, a status lamp, a menu. */
  bar?: Content;
  /** Side column, shown from `md:` up (a session list). On a phone put the same content in a `Dialog` sheet. */
  aside?: Content;
  /** Which edge the aside sits on. Default "left". */
  side?: FrameSide;
  /** Pinned under the content: a composer, a save bar. */
  dock?: Content;
  /** The content region scrolls. Default true; false when the child brings its own scroller (a `ScrollFollow`) and should fill the region. */
  scroll?: boolean;
  /** Draw the bar, the aside and the main column as page landmarks. Default true; false for a frame shown inside another page. */
  landmarks?: boolean;
  class?: string;
}

const FRAME_ASIDE: Record<FrameSide, string> = { left: "border-r", right: "order-last border-l" };
const FRAME_CONTAINER: Record<FrameContainer, string> = { prose: "max-w-3xl px-4", page: "max-w-[1180px] px-5" };

/**
 * Classes for a full-height app layout in which exactly one region scrolls: a bar on top, an optional aside, and a
 * main column made of a scrolling region with a dock pinned under it (a transcript above a composer).
 * The safe-area paddings take effect when the page's viewport meta tag has `viewport-fit=cover`.
 */
export const APP_FRAME = {
  root: (className?: string) => cn("relative flex h-dvh min-h-0 flex-col overflow-hidden bg-paper text-ink", className),
  /** Top bar: a toolbar row with a rule below, clear of a phone's status bar. */
  bar: "flex min-h-[calc(3rem+env(safe-area-inset-top))] shrink-0 items-center gap-3 border-b border-edge bg-paper px-4 pt-[env(safe-area-inset-top)]",
  /** The row under the bar: aside and main side by side. */
  body: "flex min-h-0 flex-1",
  /** Side column, shown from `md:` up. On a phone put the same content in a `Dialog` with `side="right"`. */
  aside: (side: FrameSide = "left") =>
    cn("relative hidden w-64 shrink-0 overflow-y-auto border-line md:block", FRAME_ASIDE[side]),
  main: "flex min-h-0 min-w-0 flex-1 flex-col",
  /** The one region that scrolls. */
  scroll:
    "relative min-h-0 flex-1 overflow-y-auto outline-none focus-visible:focus-ring focus-visible:-outline-offset-2",
  /** In place of `scroll` when the content brings its own scroller (a `ScrollFollow`): one cell that its child fills. */
  fill: "grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)]",
  /** Pinned under the scrolling region, with a rule above, clear of a phone's home indicator. */
  dock: "shrink-0 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)]",
  /** A centred column for the content of a region, so the transcript and the composer under it line up. */
  container: (size: FrameContainer = "page", className?: string) =>
    cn("mx-auto w-full", FRAME_CONTAINER[size], className),
};
