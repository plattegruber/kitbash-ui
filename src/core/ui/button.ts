import { cn } from "../cn";

export interface ButtonOptions {
  /** `primary` = the one action that moves work forward. Use at most one per view. */
  variant?: "primary" | "secondary" | "ghost" | "danger";
  /** `icon` and `icon-sm` are square, for a single icon: such a button needs an `aria-label`. */
  size?: "sm" | "md" | "icon" | "icon-sm";
  /** Shows a moving hatch (work in progress) and blocks presses. */
  pending?: boolean;
  class?: string;
}

const BUTTON_VARIANT = {
  primary: "bg-signal text-on-signal border-edge shadow-plate",
  secondary: "bg-surface text-ink border-edge shadow-plate",
  danger: "bg-surface text-fail border-fail shadow-[2px_2px_0_0_var(--color-fail)]",
  ghost: "bg-transparent text-ink border-transparent not-disabled:hover:border-line not-disabled:hover:bg-surface",
} as const;
const BUTTON_SIZE = {
  sm: "h-7 px-2.5 text-xs gap-1.5",
  md: "h-9 px-3.5 text-sm gap-2",
  "icon-sm": "size-7 shrink-0 text-xs",
  icon: "size-9 shrink-0 text-sm",
} as const;

/**
 * Classes for a native `<button>` (or an `<a>` that should look like one). A plate you press: the hard shadow is its
 * travel and compresses on press.
 */
export function buttonClass({ variant = "secondary", size = "md", pending, class: className }: ButtonOptions = {}) {
  return cn(
    "relative inline-flex cursor-default select-none items-center justify-center overflow-hidden rounded-sm border font-medium whitespace-nowrap",
    "transition-[transform,box-shadow,background-color] duration-100 ease-snap outline-none",
    "focus-visible:focus-ring disabled:opacity-45 disabled:shadow-none",
    variant !== "ghost" &&
      !pending &&
      "not-disabled:active:translate-x-0.5 not-disabled:active:translate-y-0.5 not-disabled:active:shadow-none",
    variant !== "ghost" &&
      !pending &&
      "not-disabled:hover:not-active:-translate-x-px not-disabled:hover:not-active:-translate-y-px not-disabled:hover:not-active:shadow-[3px_3px_0_0_var(--color-ink)]",
    BUTTON_VARIANT[variant],
    BUTTON_SIZE[size],
    className,
  );
}
/** The moving-hatch overlay shown inside a pending button. */
export const BUTTON_PENDING_CLASS = "tx-belt absolute inset-0 opacity-35";
/** Wraps a button's children: it sits above the pending hatch and keeps the button's gap between icon and words. */
export const BUTTON_CONTENT_CLASS = "relative inline-flex items-center gap-[inherit]";

/**
 * What a pending button must do with a press: nothing, including the browser's own action. Cancelling the click
 * is what stops a `type="submit"` button from submitting the form again. The button stays focusable (it is
 * `aria-disabled`, not `disabled`), so focus is not thrown away while the work runs. Returns true if it blocked.
 */
export function blockWhilePending(pending: boolean | undefined, e: { preventDefault(): void }) {
  if (!pending) return false;
  e.preventDefault();
  return true;
}
