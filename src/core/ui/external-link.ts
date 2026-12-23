import { cn } from "../cn";
import { safeHref } from "./markdown";
import { showMarks } from "./marks";
import { LINK_CLASS } from "./prose";

export interface ExternalLinkOptions {
  /** Where it goes. Checked with `safeHref`: a target it refuses is shown as plain text, not as a link. */
  href: string;
  /** The app's own link schemes to keep as links (`["tower"]` keeps `tower://run/42`), passed to `safeHref`. */
  schemes?: readonly string[];
  /**
   * Opens the link in the app's own way (Electron's `shell.openExternal`, Tauri's opener) instead of the browser:
   * called with the checked target on an ordinary click. It stays a link, so a middle click or a new-tab click and
   * assistive technology still treat it as one. Throw or reject: not opened, and nothing else happens.
   */
  onOpen?: (href: string) => void | Promise<void>;
  class?: string;
}

/**
 * Classes for a text link that leaves the page, the `external` icon after its text. It gives way in a row that is
 * short of room (a header beside a `Select`): in prose its text wraps, and styled as chrome (`label`, on the link or
 * around it) it stays one line and is cut short with an ellipsis.
 */
export const EXTERNAL_LINK = {
  root: (className?: string) =>
    cn(LINK_CLASS, "relative inline-flex max-w-full min-w-0 items-baseline gap-1", className),
  text: "min-w-0 wrap-anywhere in-[.label]:truncate",
  icon: "shrink-0 self-center text-ink-3",
  /** The hint for screen readers. */
  hint: "sr-only",
  /** A target `safeHref` refused: the text, and nothing to press. */
  refused: (className?: string) => cn("text-ink-2 wrap-anywhere", className),
};

export interface ExternalLinkParts {
  /** The target to put on the `<a>`, or null when it must not be a link. */
  href: string | null;
  /** What the link says when it has no text of its own: the address, its reordering marks written out. */
  text: string;
  /** Said after the text to screen readers, for the icon: where it opens. */
  hint: string;
}

/**
 * What an external link is made of. `handled` is true when the app opens it itself (`onOpen`): it then opens
 * outside the page, not in a tab of this browser.
 */
export function externalLinkParts({ href, schemes }: ExternalLinkOptions, handled = false): ExternalLinkParts {
  return {
    href: safeHref(href, schemes ?? []),
    text: showMarks(String(href)),
    hint: handled ? "(opens outside this page)" : "(opens in a new tab)",
  };
}

/**
 * Whether a click on a link is an ordinary one (the main button, no modifier key, not already cancelled): the one
 * an `onOpen` handler takes over. Any other (a new-tab or new-window click, a download) stays the browser's.
 */
export function isPlainClick(e: {
  button: number;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  defaultPrevented: boolean;
}): boolean {
  return e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && !e.defaultPrevented;
}

export interface LinkHandlers {
  /**
   * Opens a link in the app's own way (Electron's `shell.openExternal`, Tauri's opener) instead of the browser:
   * called on an ordinary click with the link's target as written, which `safeHref` already checked. Without it,
   * links are the browser's. Throw or reject: not opened, and nothing else happens.
   */
  onOpen?: (href: string) => void | Promise<void>;
}

/**
 * Hand `href` to an app's link opener (`onOpen`). One that throws or rejects means not opened: it goes no further, so
 * a click handler that calls this never throws and leaves no rejection unhandled.
 */
export function openLink(open: (href: string) => void | Promise<void>, href: string): void {
  try {
    const opened = open(href);
    if (opened && typeof opened.then === "function") opened.then(undefined, () => {});
  } catch {
    // not opened: the app said why, if it had a reason to
  }
}

/**
 * Make the links inside `root` (rendered Markdown) open through `on.onOpen`, so an app needs no click handler of
 * its own at the document. It takes an ordinary click (`isPlainClick`) on a link inside `root` and nothing else: a
 * click someone already cancelled, a new-tab click and a link inside the page (`#…`) stay as they are. When it opens
 * a link it cancels the click, so a handler further out that skips `defaultPrevented` clicks does not open it again.
 * Reads `on.onOpen` when the click happens, so a shell attaches once and keeps the handler current. Returns a
 * cleanup function.
 */
export function attachLinks(root: Element, on: LinkHandlers): () => void {
  const click = (e: Event) => {
    const open = on.onOpen;
    if (!open || !(e instanceof MouseEvent) || !isPlainClick(e) || !(e.target instanceof Element)) return;
    const link = e.target.closest("a[href]");
    if (!link || !root.contains(link)) return;
    const href = link.getAttribute("href") ?? "";
    if (href.startsWith("#")) return;
    e.preventDefault();
    openLink(open, href);
  };
  root.addEventListener("click", click);
  return () => root.removeEventListener("click", click);
}
