import { cn } from "../cn";
import { buttonClass } from "./button";
import { numberTicker } from "./number-ticker";
import { h, type VNode } from "../vnode";

export interface StatOptions {
  label: string;
  /** Formatted value. Digits animate when it changes. */
  value: string;
  /** What the figure counts, after it in the label's type: "PRs", "%", "orders". */
  unit?: string;
  /** Signed change vs the comparison period, as a ratio: 0.12 = +12%. */
  delta?: number;
  /** Set when a *decrease* is the good direction (cycle time, cost, failures). */
  lowerIsBetter?: boolean;
  /** A short line under the figure, in its type: the window it covers or a second figure ("last 30 · p95 4h 04m"). */
  note?: string;
  /** How the figure is counted. The shells put an info button beside the label that shows it in a `Tooltip`. */
  how?: string;
  class?: string;
}

/** The pieces of a Stat's head, for a shell that puts something of its own beside the label (the `how` button). */
export interface StatParts {
  /** The label, `data-part="label"`. */
  label: VNode;
  /** The rolling value, its unit and the direction of travel, in one row: `data-part="figure"`. */
  figure: VNode;
  /** The note under the figure, `data-part="note"`, when there is one. */
  note?: VNode;
}

/** The label, the figure row and the note of a Stat, apart. `statHead` is the same three in order. */
export function statParts({ label, value, unit, delta, lowerIsBetter, note }: StatOptions): StatParts {
  const good = delta === undefined || delta === 0 ? null : delta > 0 !== !!lowerIsBetter;
  const figure = numberTicker({ value, class: "text-3xl leading-9 font-medium text-ink" });
  figure.attrs["data-part"] = "value";
  return {
    label: h("div", { "data-part": "label", class: "label min-w-0 text-ink-3" }, label),
    figure: h(
      "div",
      { "data-part": "figure", class: "flex flex-wrap items-baseline gap-x-1.5" },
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
    note: note
      ? h("div", { "data-part": "note", class: "num -mt-0.5 truncate text-xs leading-4 text-ink-3" }, note)
      : undefined,
  };
}

/**
 * The label, rolling value, unit, direction-of-travel row and note of a Stat. Shells append a slot (e.g. a sparkline)
 * after it. With `how`, the shells draw the label themselves, from `statParts`, so the info button stands beside it.
 */
export function statHead(options: StatOptions): VNode[] {
  const { label, figure, note } = statParts(options);
  return note ? [label, figure, note] : [label, figure];
}

/** Classes for the Stat's root: its label, figure and note in a column. */
export const statClass = (className?: string) => cn("flex min-w-0 flex-col gap-1", className);

/**
 * The label row of a Stat that says how it is counted: the label, then a small info button that opens a `Tooltip`
 * with `how` (`data-part="how"`). The button is 24px square and takes no more height than the label's own line.
 */
export const STAT_HOW = {
  /** The row: the label, then the button. */
  row: "flex min-w-0 items-center gap-1",
  /** The info button: ghost, icon-only, in the label's colour. */
  button: buttonClass({ variant: "ghost", size: "icon-sm", class: "-my-1 size-6 text-ink-3 hover:text-ink" }),
  /** The button's accessible name: what it explains. */
  name: (label: string) => `How ${label} is counted`,
};
