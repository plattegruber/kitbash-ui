import { cn } from "../cn";
import type { FieldsetOptions } from "./fieldset";

/**
 * Classes for a radio built on `<label><input type="radio">`. The frame is square like the checkbox (nothing in
 * Kitbash is round); what tells them apart is the mark: an inner square here, a tick there.
 */
export const RADIO = {
  root: (className?: string) =>
    cn(
      "group relative inline-flex cursor-default items-start gap-2 text-sm text-ink has-disabled:opacity-45",
      className,
    ),
  /** The native input, unseen, laid exactly over the frame, so a press on the frame is a press on the input. */
  input: "peer absolute top-0.5 left-0 z-10 m-0 size-4 cursor-default appearance-none opacity-0",
  /** The frame. It sits 2px down so it centres on the first line of a label that wraps. */
  box: "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-xs border border-edge bg-surface peer-checked:*:scale-100 peer-focus-visible:focus-ring",
  /**
   * The mark inside `box`: an 8px ink square that lands when the radio is chosen. It is drawn with borders, not a
   * background, because a forced-colours mode repaints backgrounds and the mark is the only sign of the choice.
   */
  dot: "size-0 scale-0 border-4 border-ink transition-transform duration-150 ease-snap",
  /** A column for an option's label and its detail line. */
  text: "flex min-w-0 flex-col",
  detail: "text-xs leading-4 text-ink-3",
};

export interface RadioOption {
  /** What the form submits and `onChange` reports. */
  value: string;
  label: string;
  /** A second, quieter line under the label. */
  detail?: string;
  disabled?: boolean;
}

export interface RadioGroupOptions extends FieldsetOptions {
  /** The form field name the radios share; it is also what makes them one group for the arrow keys. */
  name: string;
  options: RadioOption[];
  /** The chosen value. Leave it out and the group keeps its own state, starting from `defaultValue`. */
  value?: string;
  defaultValue?: string;
  /** Called with the value of the radio the reader chose. */
  onChange?: (value: string) => void;
}
