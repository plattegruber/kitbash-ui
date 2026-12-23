import { cn } from "../cn";

export interface SegmentedOption {
  /** What the form submits and `onChange` reports. */
  value: string;
  label: string;
  /** A count shown after the label ("25"), already formatted: in tabular figures, so a ticking count keeps the cell's width. */
  count?: string;
  disabled?: boolean;
}

export interface SegmentedOptions {
  /** Names the group for screen readers; it is not shown. */
  label: string;
  /** The form field name the cells share. */
  name: string;
  options: SegmentedOption[];
  /** The chosen value. Leave it out and the control keeps its own state, starting from `defaultValue`. */
  value?: string;
  defaultValue?: string;
  /** Called with the value of the cell the reader chose, from a radio or from the "More" select. */
  onChange?: (value: string) => void;
  /**
   * How many options are cells. The rest go into one last cell, a native select ("More", then the rest), which shows
   * the chosen option's name and is drawn chosen while the value is one of them. Leave it out: every option is a cell.
   */
  max?: number;
  /** `md` (default) cells are 36px tall, as an Input; `sm` cells 28px, as a small one. */
  size?: "sm" | "md";
  /** Disables every cell, natively. */
  disabled?: boolean;
  class?: string;
}

/** What the last cell says while the value is not one of the options it holds. */
export const SEGMENTED_MORE = "More";

/**
 * Pure helper: which options are cells (`shown`) and which go into the "More" select (`more`). With no `max`, or no
 * more options than `max`, every option is a cell; a `max` under 1 counts as 1.
 */
export function splitSegments(
  options: readonly SegmentedOption[],
  max?: number,
): { shown: SegmentedOption[]; more: SegmentedOption[] } {
  const all = Array.isArray(options) ? options.filter(Boolean) : [];
  if (max === undefined || !Number.isFinite(max) || all.length <= Math.max(1, Math.floor(max)))
    return { shown: all, more: [] };
  const at = Math.max(1, Math.floor(max));
  return { shown: all.slice(0, at), more: all.slice(at) };
}

/** An option's name as one line of text, count included ("Needs you · 25"): what an `<option>` of the select shows. */
export function segmentText(option: SegmentedOption): string {
  return option.count !== undefined && option.count !== "" ? `${option.label} · ${option.count}` : option.label;
}

const CELL = cn(
  "label relative -ml-px inline-flex shrink-0 cursor-default items-center justify-center border border-line bg-surface whitespace-nowrap text-ink-2 transition-colors duration-150 select-none",
  "first-of-type:ml-0 first-of-type:rounded-l-sm last-of-type:rounded-r-sm",
  "has-focus-visible:z-20 has-focus-visible:focus-ring",
);
const CELL_SIZE = { sm: "h-7 px-2.5", md: "h-9 px-3" } as const;

/**
 * Classes for a segmented control: native radios in a `<fieldset>`, drawn as joined hairline cells. The chosen
 * cell is inverted, ink with surface text, so the whole cell changes shape and colour is not the only signal.
 * A forced-colours mode repaints every cell alike, so there the chosen one is underlined.
 */
export const SEGMENTED = {
  root: (className?: string) => cn("inline-flex", className),
  /** One cell: a `<label>` around its radio. Neighbours share a hairline; a cell never shrinks under its text. */
  item: (size: "sm" | "md" = "md") =>
    cn(
      CELL,
      "has-disabled:opacity-45 has-enabled:not-has-checked:hover:text-ink",
      "has-checked:z-10 has-checked:border-ink has-checked:bg-ink has-checked:text-surface",
      "forced-colors:has-checked:underline forced-colors:has-checked:underline-offset-4",
      CELL_SIZE[size],
    ),
  /** The native radio, unseen, over the whole cell: a press anywhere on the cell is a press on the radio. */
  input: "absolute inset-0 z-10 m-0 size-full cursor-default appearance-none opacity-0",
  legend: "sr-only",
  /**
   * The count after a label, written "· 25": tabular figures, room for two digits, so a count that ticks does not move
   * the cells. It is a box of its own, because a cell lays out its words as flex items, which drop the spaces at their ends.
   */
  count: "num ml-1 inline-block min-w-[4ch] text-left",
  /**
   * The last cell, a `<label>` around the "More" select: chosen (`checked`) while the value is one of its options. The select
   * fills it and draws nothing of its own, so the cell is what is seen; the chevron follows the text.
   */
  more: (size: "sm" | "md" = "md", checked = false) =>
    cn(
      CELL,
      CELL_SIZE[size],
      // the chevron needs less room after it than words do; the select's own placeholder option is disabled, so
      // whether the cell is disabled or enabled is asked of the select alone
      "gap-1.5 pr-2 has-[select:disabled]:opacity-45",
      checked
        ? "z-10 border-ink bg-ink text-surface forced-colors:underline forced-colors:underline-offset-4"
        : "border-line bg-surface text-ink-2 has-[select:enabled]:hover:text-ink",
    ),
  /** The select itself: it spans the whole cell, so a press anywhere on it opens the list. */
  select:
    "absolute inset-0 cursor-default appearance-none opacity-0 disabled:cursor-not-allowed [&>option]:bg-surface [&>option]:text-ink",
  /** What the cell shows: the chosen option's name, or "More". */
  shown: "pointer-events-none",
  chevron: "pointer-events-none size-2.5 shrink-0",
  /** Path for the chevron, in a 12×12 viewBox. */
  chevronPath: "M2.5 4.5 6 8l3.5-3.5",
};
