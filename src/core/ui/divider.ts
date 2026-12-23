import { cn } from "../cn";

/** A Divider's props. */
export interface DividerOptions {
  /** A caption in the middle of the rule ("Today"), which also names the separator. Without one it is a plain `<hr>`. */
  label?: string;
  class?: string;
}

/**
 * Classes for a rule: `rule` is a plain hairline on a native `<hr>`; `root` and `label` are a rule with a caption in
 * the middle ("Today", "Earlier"), on an element with `role="separator"`.
 */
export const DIVIDER = {
  rule: (className?: string) => cn("h-px w-full shrink-0 border-0 bg-line", className),
  root: (className?: string) =>
    cn(
      "flex w-full items-center gap-3 before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line",
      className,
    ),
  label: "label shrink-0 text-ink-3",
};
