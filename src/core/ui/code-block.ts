import { cn } from "../cn";
import { h, type VNode } from "../vnode";
import { buttonClass } from "./button";
import { icon, type IconName } from "./icon";
import { showMarks } from "./marks";

/** Classes for code inside a sentence: the mono face on a sunk chip. */
export const CODE_INLINE_CLASS = "num rounded-xs bg-sunk px-1 py-px text-[0.93em] text-ink";

export interface CodeBlockProps {
  /** The text, shown exactly as given: nothing is highlighted, trimmed or parsed. */
  code: string;
  /** Shown in the header, usually a file path or a command name. */
  title?: string;
  /** Shown in the header as a tag: "ts", "bash". */
  language?: string;
  /** Accessible name of the code region. Defaults to `title`. */
  label?: string;
  /** Wrap long lines instead of scrolling sideways. */
  wrap?: boolean;
  /** Adds a copy button to the header. Call `attachCopy` on a parent element to make it work (the shells do). */
  copy?: boolean;
  /**
   * Buttons in the header, before the copy button: "Run", "Apply". Each carries `data-code-action` with its place in
   * this list. For the fences of a Markdown text use its `codeActions`.
   */
  actions?: readonly CodeActionButton[];
  class?: string;
}

/** The `CodeBlock` component's props: the block's, and what the shell's copy button reports. */
export interface CodeBlockOptions extends CodeBlockProps, Pick<CopyHandlers, "onCopy"> {}

/** What a button on a code block says. */
export interface CodeActionButton {
  label: string;
  icon?: IconName;
  disabled?: boolean;
}

/**
 * A block of code or command output in a sunk well. It scrolls sideways, and takes focus so the keyboard can scroll
 * it, unless `wrap`. With `copy` and nothing else for a header, the button stands beside the code. A mark that would
 * show the letters in another order is written out (`<U+202E>`): what is read is what is there.
 */
export function codeBlock({
  code,
  title: named,
  language,
  label,
  wrap,
  copy,
  actions = [],
  class: className,
}: CodeBlockProps): VNode {
  const title = named && showMarks(named);
  const name = label ?? title;
  const header = !!(title || language || actions.length);
  const button =
    copy &&
    h(
      "button",
      {
        key: "copy",
        type: "button",
        "data-copy": "",
        "aria-label": "Copy",
        class: buttonClass({
          variant: "ghost",
          size: "icon-sm",
          // the well clips what leaves it, so the ring is drawn inside the button
          class: cn(
            "group/copy text-ink-2 focus-visible:-outline-offset-2",
            header ? actions.length === 0 && "ml-auto" : "m-0.5",
          ),
        }),
      },
      icon({ name: "copy", class: "group-data-copied/copy:hidden" }),
      icon({ name: "check", class: "hidden text-ok group-data-copied/copy:block" }),
    );
  return h(
    "div",
    {
      class: cn(
        "relative min-w-0 overflow-hidden rounded-sm border border-line bg-sunk",
        !header && copy && "flex items-start",
        className,
      ),
    },
    header &&
      h(
        "div",
        {
          key: "header",
          "data-part": "header",
          class: "flex min-h-8 items-center gap-2 border-b border-line pr-0.5 pl-3",
        },
        title &&
          h("span", { key: "title", "data-part": "title", class: "num min-w-0 truncate text-xs text-ink" }, title),
        language && h("span", { key: "language", "data-part": "language", class: "label text-ink-3" }, language),
        actions.length > 0 &&
          h(
            "span",
            { key: "actions", "data-part": "actions", class: "ml-auto flex shrink-0 items-center gap-0.5" },
            actions.map((action, i) =>
              h(
                "button",
                {
                  key: action.label,
                  type: "button",
                  "data-code-action": i,
                  disabled: action.disabled,
                  class: buttonClass({
                    variant: "ghost",
                    size: "sm",
                    class: "text-ink-2 focus-visible:-outline-offset-2",
                  }),
                },
                action.icon && icon({ name: action.icon }),
                action.label,
              ),
            ),
          ),
        button,
      ),
    h(
      "pre",
      {
        key: "code",
        "data-copy-source": "",
        "data-part": "code",
        role: name ? "group" : undefined,
        "aria-label": name || undefined,
        tabindex: wrap ? undefined : 0,
        class: cn(
          // the ring is inset: the well clips anything drawn outside it
          "num min-w-0 flex-1 px-3 py-2.5 text-xs leading-5 text-ink-2 outline-none [tab-size:4] focus-visible:focus-ring focus-visible:-outline-offset-2",
          wrap ? "break-words whitespace-pre-wrap" : "relative overflow-x-auto",
        ),
      },
      h("code", null, showMarks(code)),
    ),
    !header && button,
  );
}

const COPIED_MS = 1500;
/** Clicks a controller has already answered, so one further out (a page-wide one around a shell's own) leaves them. */
const answered = new WeakSet<Event>();

export interface CopyHandlers {
  /** Called with the text once it has been copied. */
  onCopy?: (text: string) => void;
  /** Copies the text, in place of the page's clipboard (a webview may refuse that one). Throw or reject: not copied. */
  write?: (text: string) => void | Promise<void>;
}

/**
 * Make every copy button inside `root` work (one call can serve a whole page or transcript). A click on `[data-copy]`
 * copies the text of the nearest `[data-copy-source]`, then marks the button `data-copied` and names it "Copied" for
 * a moment. The text goes to the page's clipboard, or to `write` when there is one (read at every press, so it may
 * come and go). Where the clipboard is unavailable or refuses, nothing happens. When roots are nested, the nearest
 * one answers the click and the others stay out of it. Returns a cleanup function.
 */
export function attachCopy(root: HTMLElement, on: CopyHandlers = {}): () => void {
  const pending = new Map<Element, { timer: ReturnType<typeof setTimeout>; label: string | null }>();
  let live = true;
  const restore = (button: Element) => {
    const was = pending.get(button);
    if (!was) return;
    clearTimeout(was.timer);
    pending.delete(button);
    button.removeAttribute("data-copied");
    if (was.label === null) button.removeAttribute("aria-label");
    else button.setAttribute("aria-label", was.label);
  };
  const sourceOf = (button: Element) => {
    // the closest ancestor that holds a source: the button's own block, not the first one in the page
    for (let scope = button.parentElement; scope; scope = scope.parentElement) {
      const source = scope.matches("[data-copy-source]") ? scope : scope.querySelector("[data-copy-source]");
      if (source || scope === root) return source;
    }
    return null;
  };
  const click = (e: MouseEvent) => {
    const button = e.target instanceof Element ? e.target.closest("[data-copy]") : null;
    if (!button || !root.contains(button) || answered.has(e)) return;
    answered.add(e);
    const text = sourceOf(button)?.textContent;
    const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard;
    const write =
      on.write ?? (typeof clipboard?.writeText === "function" ? (t: string) => clipboard.writeText(t) : null);
    if (text === null || text === undefined || !write) return;
    let written: Promise<void>;
    try {
      written = Promise.resolve(write(text));
    } catch {
      return;
    }
    written.then(
      () => {
        if (!live) return;
        // a second press while it still says "Copied" restarts the clock and keeps the original name
        const label = pending.has(button) ? pending.get(button)!.label : button.getAttribute("aria-label");
        clearTimeout(pending.get(button)?.timer);
        button.setAttribute("data-copied", "");
        button.setAttribute("aria-label", "Copied");
        pending.set(button, { label, timer: setTimeout(() => restore(button), COPIED_MS) });
        on.onCopy?.(text);
      },
      () => {},
    );
  };
  root.addEventListener("click", click);
  return () => {
    live = false;
    root.removeEventListener("click", click);
    [...pending.keys()].forEach(restore);
  };
}
