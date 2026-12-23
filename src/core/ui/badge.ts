import { cn } from "../cn";
import { TONE_TEXT, type Tone } from "../status";

export interface BadgeOptions {
  tone?: Tone;
  /** `outline` for metadata, `solid` for counts that need attention, `hatch` for provisional values. */
  variant?: "outline" | "solid" | "hatch";
  class?: string;
}

/** Classes for a small metadata tag: branch names, model ids, counts. Wrap the text in `badgeTextClass`. */
export function badgeClass({ tone = "neutral", variant = "outline", class: className }: BadgeOptions = {}) {
  return cn(
    "label inline-flex h-5 items-center rounded-xs border border-current whitespace-nowrap",
    TONE_TEXT[tone],
    variant === "solid" && "bg-current",
    variant === "hatch" && "tx-hatch",
    className,
  );
}
/** Classes for the text inside a badge: its padding, and ink that reads on the badge's `variant` (surface on solid). */
export function badgeTextClass(variant: BadgeOptions["variant"] = "outline") {
  return cn("inline-flex items-center gap-1 px-1.5", variant === "solid" ? "text-surface" : "text-ink");
}
