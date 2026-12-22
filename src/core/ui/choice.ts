import { cn } from "../cn";
import { CHECKBOX } from "./field";
import { RADIO } from "./radio";

export interface ChoiceOptions {
  /** `radio` (default): one of the cards sharing a `name`. `checkbox`: any number of them. */
  type?: "radio" | "checkbox";
  title: string;
  /** A line under the title saying what choosing this means. */
  description?: string;
  class?: string;
}

/**
 * Classes for an option card: a whole bordered row you can press, built on `<label>` around a native radio or
 * checkbox. Chosen is the drawn mark (the radio's square or the checkbox's tick) plus an ink border on a well.
 */
export const CHOICE = {
  root: (className?: string) =>
    cn(
      "relative flex cursor-default items-start gap-2.5 rounded-sm border border-line bg-surface px-3 py-2.5 text-sm text-ink transition-colors duration-150",
      "has-enabled:not-has-checked:hover:border-ink-3 has-checked:border-ink has-checked:bg-sunk has-focus-visible:focus-ring has-disabled:opacity-45",
      className,
    ),
  /** The native input, unseen, over the whole card: a press anywhere on the card is a press on the input. */
  input: "peer absolute inset-0 z-10 m-0 size-full cursor-default appearance-none opacity-0",
  /** The radio or checkbox frame, lined up with the title. The card carries the focus ring, so the frame gives its own up. */
  mark: (type: "radio" | "checkbox" = "radio") =>
    cn(type === "radio" ? RADIO.box : CHECKBOX.box, "mt-0.5 peer-focus-visible:outline-none!"),
  body: "flex min-w-0 flex-1 flex-col",
  title: "text-sm leading-5 font-medium text-ink",
  description: "text-xs leading-5 text-ink-2",
};
