import { cn } from "../cn";
import { CONTROL_AUTOSIZE, CONTROL_BARE, CONTROL_FRAME, controlBorder } from "./field";

/**
 * An InputGroup's props. `Content` is what an addon accepts; each shell narrows it (React `ReactNode`, Svelte
 * `string | Snippet`).
 */
export interface InputGroupOptions<Content = unknown> {
  /** Shown before the control: an icon, a prefix. */
  start?: Content;
  /** Shown after the control: a unit, a `Kbd`, a button. */
  end?: Content;
  /** Draws the frame in the fail tone. Also set `aria-invalid` on the control inside. */
  invalid?: boolean;
  /** `md` (default) is as tall as an Input, 36px; `sm` is 28px, as a small Input. */
  size?: "sm" | "md";
  /** `full` (default) fills its container; `auto` is as wide as what it holds, for several in one wrapping row. */
  width?: "full" | "auto";
  class?: string;
}

export interface InputGroupControlOptions {
  /**
   * For a `<textarea>`, as on `Textarea`: one line tall, growing with its text to about nine lines, then scrolling.
   * Give the text area `rows={1}`.
   */
  autosize?: boolean;
  class?: string;
}

/**
 * Classes for the control inside an input group: a bare `<input>` or `<textarea>` with no frame of its own,
 * because the group draws it. `<input className={inputGroupControlClass()} />`.
 */
export function inputGroupControlClass({ autosize, class: className }: InputGroupControlOptions = {}) {
  return cn(
    // the side padding belongs to the control, not the frame, so a press anywhere beside the text lands in it
    "min-w-0 flex-1 self-stretch bg-transparent px-(--group-pad)",
    CONTROL_BARE,
    // 7px + one 20px line + 7px fills the 34px inside a 36px frame
    autosize && cn(CONTROL_AUTOSIZE, "py-1.75 leading-5"),
    className,
  );
}

/** What takes a press by itself, so a press on it is not one for the group's control. */
const OWN_PRESS = "input, textarea, select, button, a[href], label, summary, [tabindex], [contenteditable]";

/** The part of a `mousedown` this reads: a DOM `MouseEvent` fits, and so does a framework's wrapper around one. */
export interface InputGroupPress {
  target: EventTarget | null;
  currentTarget: EventTarget | null;
  button: number;
  defaultPrevented: boolean;
  preventDefault(): void;
}

/**
 * Send a press on the frame or on a plain addon (an icon, a unit) to the control, as a press on the padding of a
 * real input puts the caret in it. Something in an addon that takes a press itself (a button, a link) is left
 * alone, and so is a press a handler before this one has cancelled. The shells call it from the root's `mousedown`.
 */
export function pressInputGroup(e: InputGroupPress): void {
  const root = e.currentTarget;
  const target = e.target;
  if (e.defaultPrevented || e.button !== 0 || !(root instanceof Element) || !(target instanceof Element)) return;
  const own = target.closest(OWN_PRESS);
  if (own && root.contains(own)) return;
  const control = root.querySelector<HTMLElement>('input:not([type="hidden"]), textarea, select');
  if (!control || control.matches(":disabled")) return;
  // without this the press goes on to take focus away again, to the page
  e.preventDefault();
  control.focus();
}

/**
 * Classes for an input group: one frame around a bare control and the things attached to it (a leading icon, a
 * unit, a trailing button). The frame takes the focus ring when the control has focus, dims when the control is
 * disabled and turns into a well when it is `readonly`; a button in an addon keeps its own ring and disabled look.
 * A press anywhere else in the frame goes to the control (`pressInputGroup`).
 */
export const INPUT_GROUP = {
  root: ({ invalid, size = "md", width, class: className }: Omit<InputGroupOptions, "start" | "end"> = {}) =>
    cn(
      "flex min-w-0 items-center",
      width === "auto" ? "w-fit max-w-full" : "w-full",
      CONTROL_FRAME,
      "has-[:is(input,textarea,select):focus-visible]:border-ink has-[:is(input,textarea,select):focus-visible]:focus-ring has-[:is(input,textarea,select):disabled]:opacity-45",
      // a read-only control sits in a well, as a read-only Input does; here the well is the whole frame, and like
      // that Input it does not answer the pointer. That rule outranks the focus one, so focus is said again for it.
      "has-[[readonly]]:bg-sunk has-[[readonly]]:has-[:is(input,textarea,select):focus-visible]:border-ink",
      invalid ? "has-[[readonly]]:hover:border-fail" : "has-[[readonly]]:hover:border-line",
      // --group-row is one row inside the hairlines: an addon is that tall, so it lines up with a text area's last line
      size === "sm"
        ? "min-h-7 text-xs [--group-pad:--spacing(2)] [--group-row:--spacing(6.5)]"
        : "min-h-9 text-sm [--group-pad:--spacing(2.5)] [--group-row:--spacing(8.5)]",
      controlBorder(invalid),
      className,
    ),
  /** The bare control, single line. For a text area use `inputGroupControlClass({ autosize: true })`. */
  control: inputGroupControlClass(),
  /**
   * A slot before or after the control. It does not shrink, and it is one row tall whatever it holds, so in a group
   * with `items-end` it stays level with the last line of a growing text area. A button in it sits 3px inside the frame.
   */
  addon:
    "flex min-h-(--group-row) shrink-0 items-center gap-1 text-ink-3 first:pl-(--group-pad) last:pr-(--group-pad) has-[button]:py-0.75 has-[button]:first:pl-0.75 has-[button]:last:pr-0.75",
};
