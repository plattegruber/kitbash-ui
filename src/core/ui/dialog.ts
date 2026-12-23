import { cn } from "../cn";

/** Where a dialog sits: centred, a full-height sheet on the right edge, or a sheet rising from the bottom edge. */
export type DialogSide = "center" | "right" | "bottom";

/**
 * A Dialog's props. `Content` is what the footer accepts; each shell narrows it (React `ReactNode`, Svelte
 * `string | Snippet`).
 */
export interface DialogOptions<Content = unknown> {
  /** Whether the dialog is shown (modal). */
  open: boolean;
  /** Called on Escape, a backdrop click or the close button. Set `open` to false in response. */
  onClose: () => void;
  /** The heading, which also names the dialog. */
  title: string;
  /** Buttons for the bottom edge, primary action last. */
  footer?: Content;
  /** `right` = a full-height sheet (full width on a phone); `bottom` = a phone sheet. Default "center". */
  side?: DialogSide;
  class?: string;
}

const DIALOG_SIDE: Record<DialogSide, string> = {
  center: "m-auto max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100vw-2rem))] rounded-sm border",
  right:
    "mr-0 ml-auto h-dvh max-h-none w-full pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] sm:w-[min(26rem,calc(100vw-3rem))] sm:border-l",
  bottom:
    "mx-auto mt-auto mb-0 max-h-[calc(100dvh-3rem)] w-full rounded-t-sm border-t pb-[env(safe-area-inset-bottom)] sm:w-[min(32rem,calc(100vw-2rem))] sm:border-x",
};

/**
 * Classes for a modal built on the native `<dialog>` element (focus trap, Escape and inertness come with it).
 * The header and footer stay in view and the body scrolls. `root` takes `{ side, class }`, or a class string.
 */
export const DIALOG = {
  root: (options?: Pick<DialogOptions, "side" | "class"> | string) => {
    const { side = "center", class: className } = typeof options === "string" ? { class: options } : (options ?? {});
    return cn(
      "max-w-none flex-col overflow-hidden border-edge bg-surface p-0 text-ink shadow-plate backdrop:bg-ink/45 open:flex open:animate-enter",
      DIALOG_SIDE[side],
      className,
    );
  },
  header: "flex min-h-11 shrink-0 items-center gap-2 border-b border-line px-4 py-2",
  title: "label text-ink",
  close: "ml-auto",
  body: "relative min-h-0 flex-auto overflow-y-auto p-4 text-sm leading-6 text-ink-2",
  footer: "flex shrink-0 justify-end gap-2 border-t border-line px-4 py-3",
};

/** True when a click on the dialog element landed on its backdrop, not its content. */
export function isBackdropClick(e: {
  target: EventTarget | null;
  currentTarget: EventTarget | null;
  clientX: number;
  clientY: number;
}) {
  if (e.target !== e.currentTarget || !(e.currentTarget instanceof Element)) return false;
  const r = e.currentTarget.getBoundingClientRect();
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
}
