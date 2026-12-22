import { cn } from "../cn";
import { numberTicker } from "./number-ticker";
import { h, type VNode } from "../vnode";

export interface StatOptions {
  label: string;
  /** Formatted value. Digits animate when it changes. */
  value: string;
  unit?: string;
  /** Signed change vs the comparison period, as a ratio: 0.12 = +12%. */
  delta?: number;
  /** Set when a *decrease* is the good direction (cycle time, cost, failures). */
  lowerIsBetter?: boolean;
  class?: string;
}

/** The label, rolling value, unit and direction-of-travel row of a Stat. Shells append a slot (e.g. a sparkline) after it. */
export function statHead({ label, value, unit, delta, lowerIsBetter }: StatOptions): VNode[] {
  const good = delta === undefined || delta === 0 ? null : delta > 0 !== !!lowerIsBetter;
  const figure = numberTicker({ value, class: "text-3xl leading-9 font-medium text-ink" });
  figure.attrs["data-part"] = "value";
  return [
    h("div", { "data-part": "label", class: "label text-ink-3" }, label),
    h(
      "div",
      { class: "flex items-baseline gap-1.5" },
      figure,
      unit && h("span", { "data-part": "unit", class: "label text-ink-3" }, unit),
      delta !== undefined &&
        h(
          "span",
          {
            class: cn(
              "num ml-auto inline-flex items-center gap-0.5 text-xs",
              good === null ? "text-ink-3" : good ? "text-ok" : "text-fail",
            ),
          },
          h(
            "svg",
            {
              viewBox: "0 0 8 8",
              "aria-hidden": "true",
              class: cn("size-2 transition-transform duration-300 ease-settle", delta < 0 && "rotate-180"),
            },
            delta === 0
              ? h("path", { d: "M0 4h8", stroke: "currentColor", "stroke-width": 1.5 })
              : h("path", { d: "M4 0.5 8 7.5H0Z", fill: "currentColor" }),
          ),
          `${Math.abs(delta * 100).toFixed(1)}%`,
          h("span", { class: "sr-only" }, delta > 0 ? "increase" : delta < 0 ? "decrease" : "no change"),
        ),
    ),
  ];
}
export const statClass = (className?: string) => cn("flex min-w-0 flex-col gap-1", className);
