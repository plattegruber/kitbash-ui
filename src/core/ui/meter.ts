import { cn } from "../cn";
import { TONE_TEXT, type Tone } from "../status";
import { h, type VNode } from "../vnode";

export interface MeterProps {
  /** 0–1. */
  value: number;
  /** Names the meter: shown on the left of the row above the bar, and its accessible name. */
  label?: string;
  /**
   * The `label` names the meter for assistive technology only: the row above the bar is not drawn, unless a
   * `valueLabel` needs it. For a meter whose name stands next to it already (inside a `Stat`).
   */
  hideLabel?: boolean;
  /** Text at the right of the label row, e.g. "42 / 60". Defaults to a percentage. */
  valueLabel?: string;
  /**
   * Accessible name when there is no visible `label`.
   * @deprecated Use `label` with `hideLabel`. Still works: without a `label` it names the meter, as before.
   */
  ariaLabel?: string;
  tone?: Tone;
  /** Work is in flight: the filled part gets a moving hatch. */
  active?: boolean;
  /** 0–1 position of a target/limit tick. */
  target?: number;
  size?: "sm" | "md";
  class?: string;
}

/** A level gauge for progress, budget and capacity. Solid = settled, moving hatch = still changing. */
export function meter({
  value,
  label,
  hideLabel,
  valueLabel,
  ariaLabel,
  tone = "signal",
  active,
  target,
  size = "md",
  class: className,
}: MeterProps): VNode {
  const v = Math.min(1, Math.max(0, value));
  const shown = !hideLabel;
  return h(
    "div",
    { class: cn("flex flex-col gap-1", className) },
    ((shown && label) || valueLabel !== undefined) &&
      h(
        "div",
        { key: "row", class: "flex items-baseline justify-between gap-2" },
        shown && h("span", { key: "label", "data-part": "label", class: "label text-ink-2" }, label),
        h(
          "span",
          // alone in the row, the value keeps to the right
          { key: "value", "data-part": "value", class: cn("num text-xs text-ink-2", !shown && "ml-auto") },
          valueLabel ?? `${Math.round(v * 100)}%`,
        ),
      ),
    h(
      "div",
      {
        role: "meter",
        "aria-valuemin": 0,
        "aria-valuemax": 100,
        "aria-valuenow": Math.round(v * 100),
        "aria-label": ariaLabel ?? label,
        class: cn("relative rounded-xs border border-edge bg-sunk", size === "sm" ? "h-2" : "h-3", TONE_TEXT[tone]),
      },
      h(
        "div",
        {
          class: "absolute inset-y-0 left-0 bg-current transition-[width] duration-500 ease-snap",
          style: { width: `${v * 100}%` },
        },
        active && h("div", { key: "belt", class: "tx-belt absolute inset-0 text-surface opacity-60" }),
        v > 0 && v < 1 && h("div", { key: "edge", class: "absolute inset-y-0 -right-px w-px bg-ink" }),
      ),
      target !== undefined &&
        h("div", {
          "aria-hidden": "true",
          class: "absolute -inset-y-1 w-0.5 -translate-x-1/2 bg-ink",
          style: { left: `${target * 100}%` },
        }),
    ),
  );
}
