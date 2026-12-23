import { cn } from "../cn";

/** What the shells' `Switch` takes besides a native checkbox's own attributes. */
export interface SwitchOptions {
  /** On. Leave it out and the switch keeps its own state, starting from `defaultChecked`. */
  checked?: boolean;
  /** Called with whether the switch is now on, each time the reader flips it. */
  onChange?: (checked: boolean) => void;
  class?: string;
}

/** Classes for a breaker switch built on `<label><input type="checkbox" role="switch">`. */
export const SWITCH = {
  root: (className?: string) =>
    cn(
      "group relative inline-flex cursor-default items-center gap-2 text-sm text-ink has-disabled:opacity-45",
      className,
    ),
  /** The native input, unseen, laid exactly over the track, so a press on the track is a press on the input. */
  input: "peer absolute top-1/2 left-0 z-10 m-0 h-5 w-9 -translate-y-1/2 cursor-default appearance-none opacity-0",
  track:
    "tx-hatch relative h-5 w-9 shrink-0 rounded-xs border border-edge bg-sunk text-ink-3 transition-colors duration-150 peer-checked:bg-signal peer-checked:bg-none peer-focus-visible:focus-ring peer-checked:*:translate-x-4 group-active:*:scale-x-125",
  handle:
    "absolute top-0.5 left-0.5 size-3.5 rounded-xs border border-edge bg-surface transition-transform duration-200 ease-settle",
};
