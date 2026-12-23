import { cn } from "../cn";
import { h, type VNode } from "../vnode";
import { buttonClass, type ButtonOptions } from "./button";
import { CHECKBOX } from "./field";
import { KBD_CLASS } from "./kbd";

export interface MenuItem {
  id: string;
  label: string;
  /** Shortcut hint shown on the right, e.g. "⌘K". */
  kbd?: string;
  /** A destructive action: fail tone. */
  danger?: boolean;
  disabled?: boolean;
  /** A choice rather than an action (the current mode or model): true draws a tick, false keeps its place empty. */
  checked?: boolean;
  /** Start a new group: a rule is drawn before this item. */
  separator?: boolean;
}

export interface MenuProps extends Pick<ButtonOptions, "variant" | "size"> {
  /** Text of the trigger button. */
  label: string;
  items: MenuItem[];
  /** Which edge of the trigger the menu lines up with. Default "start". */
  align?: "start" | "end";
  /** Which way the menu opens. Use "top" when the trigger sits in a bottom dock. Default "bottom". */
  side?: "bottom" | "top";
  class?: string;
}

export interface MenuHandlers {
  /** An item was chosen (click, Enter or Space): its id. */
  onSelect?: (id: string) => void;
}

const MENU_SIDE = { bottom: "top-full mt-1.5", top: "bottom-full mb-1.5" } as const;

/** A button that opens a list of actions. Call `attachMenu` on the rendered element to make it work. */
export function menu({
  label,
  items,
  align = "start",
  side = "bottom",
  variant,
  size,
  class: className,
}: MenuProps): VNode {
  // one item that can be ticked gives every item the same leading slot, so the labels stay in one column
  const marks = items.some((item) => item.checked !== undefined);
  return h(
    "div",
    { "data-menu": "", class: cn("relative inline-flex", className) },
    h(
      "button",
      {
        type: "button",
        "data-menu-trigger": "",
        "aria-haspopup": "menu",
        "aria-expanded": "false",
        class: buttonClass({ variant, size }),
      },
      h(
        "span",
        { class: "relative inline-flex items-center gap-[inherit]" },
        label,
        h(
          "svg",
          { viewBox: "0 0 12 12", "aria-hidden": "true", class: "size-2.5" },
          h("path", { d: "M2.5 4.5 6 8l3.5-3.5", fill: "none", stroke: "currentColor", "stroke-width": 1.5 }),
        ),
      ),
    ),
    h(
      "div",
      {
        role: "menu",
        "aria-label": label,
        class: cn(
          // as wide as its longest item, up to what a narrow screen has: past that an item wraps rather than leaving the page
          "absolute z-30 hidden w-max max-w-[min(24rem,calc(100vw-1rem))] min-w-44 animate-enter data-open:block rounded-sm border border-edge bg-surface p-1 shadow-plate",
          MENU_SIDE[side],
          align === "end" ? "right-0" : "left-0",
        ),
      },
      items.map((item, i) => [
        item.separator &&
          i > 0 &&
          h("div", { key: `${item.id}:separator`, role: "separator", class: "-mx-1 my-1 border-t border-line" }),
        h(
          "button",
          {
            key: item.id,
            type: "button",
            role: item.checked === undefined ? "menuitem" : "menuitemradio",
            "aria-checked": item.checked === undefined ? undefined : String(item.checked),
            tabindex: -1,
            "data-id": item.id,
            disabled: item.disabled || undefined,
            class: cn(
              "flex w-full cursor-default items-center gap-3 rounded-xs px-2 py-1.5 text-left text-sm outline-none hover:bg-sunk focus-visible:bg-sunk focus-visible:focus-ring disabled:opacity-40",
              item.danger ? "text-fail" : "text-ink",
            ),
          },
          marks &&
            h(
              "svg",
              { key: "mark", viewBox: "0 0 12 12", "aria-hidden": "true", class: "-mr-1 size-3 shrink-0" },
              item.checked &&
                h("path", {
                  key: "tick",
                  d: CHECKBOX.markPath,
                  fill: "none",
                  stroke: "currentColor",
                  "stroke-width": 1.5,
                }),
            ),
          h("span", { class: "min-w-0 flex-1 break-words" }, item.label),
          item.kbd && h("kbd", { key: "kbd", class: KBD_CLASS }, item.kbd),
        ),
      ]),
    ),
  );
}

/** Roving-focus arithmetic for a vertical menu: which item a key press moves to (or null to ignore the key). */
export function nextItemIndex(key: string, current: number, count: number) {
  if (count === 0) return null;
  if (key === "ArrowDown") return (current + 1) % count;
  if (key === "ArrowUp") return (current - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

/**
 * Make a rendered `menu` interactive (open state lives on the element as `data-open`, so re-renders do not close it): click or ArrowDown opens it, arrows / Home / End move, Enter or click
 * chooses, Escape or a click outside closes and returns focus to the trigger. Returns a cleanup function.
 */
export function attachMenu(root: HTMLElement, on: MenuHandlers): () => void {
  const trigger = () => root.querySelector<HTMLElement>("[data-menu-trigger]");
  const list = () => root.querySelector<HTMLElement>("[role=menu]");
  const items = () => [...root.querySelectorAll<HTMLButtonElement>("[role^=menuitem]:not(:disabled)")];
  const isOpen = () => !!list()?.hasAttribute("data-open");
  const open = (focusLast = false) => {
    const l = list();
    if (!l) return;
    l.setAttribute("data-open", "");
    trigger()?.setAttribute("aria-expanded", "true");
    const all = items();
    all[focusLast ? all.length - 1 : 0]?.focus();
  };
  const close = (refocus = true) => {
    const l = list();
    if (!l || !l.hasAttribute("data-open")) return;
    l.removeAttribute("data-open");
    trigger()?.setAttribute("aria-expanded", "false");
    if (refocus) trigger()?.focus();
  };
  const click = (e: MouseEvent) => {
    const t = e.target as Element;
    if (t.closest("[data-menu-trigger]")) return isOpen() ? close() : open();
    const item = t.closest<HTMLElement>("[role^=menuitem]");
    if (item) {
      close();
      on.onSelect?.(item.dataset.id!);
    }
  };
  const keydown = (e: KeyboardEvent) => {
    if (!isOpen()) {
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && (e.target as Element).closest("[data-menu-trigger]")) {
        e.preventDefault();
        open(e.key === "ArrowUp");
      }
      return;
    }
    const all = items();
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    const to = nextItemIndex(e.key, i, all.length);
    if (to !== null) {
      e.preventDefault();
      all[to]?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") close(false);
  };
  const outside = (e: PointerEvent) => {
    if (!root.contains(e.target as Node)) close(false);
  };
  root.addEventListener("click", click);
  root.addEventListener("keydown", keydown);
  document.addEventListener("pointerdown", outside);
  return () => {
    root.removeEventListener("click", click);
    root.removeEventListener("keydown", keydown);
    document.removeEventListener("pointerdown", outside);
  };
}
