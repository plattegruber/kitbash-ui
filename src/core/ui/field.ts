import { cn } from "../cn";
import { h, type VNode } from "../vnode";
import type { SlashCommand } from "./commands";
import { showMarks } from "./marks";
import { describeWith } from "./tooltip";

export interface InputOptions {
  /** Marks the control as failing validation: fail-tone border, and `aria-invalid` in the shells. */
  invalid?: boolean;
  /** `md` (default) is 36px tall, the height of a Button; `sm` is 28px, as a small Button. */
  size?: "sm" | "md";
  /**
   * `full` (default) fills its container. `auto` is as wide as a native control, for several in one wrapping row; for
   * another width in that row, add a width class (`w-20`).
   */
  width?: "full" | "auto";
  class?: string;
}

export interface InputSuggestOptions {
  /**
   * Values offered as the reader types, from a native `<datalist>`: the browser filters them and the keyboard picks
   * one. They suggest and do not restrict: any text is still a value, so check it yourself when it must be one of
   * them (and set `invalid`).
   */
  suggestions?: readonly string[];
}

export interface TextareaOptions extends Omit<InputOptions, "size" | "width"> {
  /** Grows with its text, from one line (the height of an Input) to about nine, then scrolls. No drag handle. */
  autosize?: boolean;
  /** Commands offered when the reader types "/" at the start or after a space: a list above the box. */
  commands?: SlashCommand[];
  /** A command was taken from the list: its `/label ` is in the box already. */
  onCommand?: (id: string) => void;
}

/** The frame every text control draws: radius, hairline, surface, and the hairline answering the pointer. */
export const CONTROL_FRAME =
  "rounded-sm border bg-surface text-ink transition-[border-color] duration-150 hover:border-ink-3";
/** What the element you type in needs once something else draws its frame: no outline of its own, a muted placeholder. */
export const CONTROL_BARE = "outline-none placeholder:text-ink-3 disabled:cursor-not-allowed";
/** A text area that sizes itself to its content, up to a limit. Where `field-sizing` is not supported it stays at its `rows`. */
export const CONTROL_AUTOSIZE = "field-sizing-content max-h-48 resize-none";

/**
 * The hairline's tone. A failing control keeps the fail tone under the pointer: hovering must not take the one
 * mark of the failure away.
 */
export const controlBorder = (invalid?: boolean) => (invalid ? "border-fail hover:border-fail" : "border-line");
// The read-only hover rule is the more specific one, so a failing read-only control says the fail tone again for it.
const readonlyBorder = (invalid?: boolean) => (invalid ? "[&[readonly]]:hover:border-fail" : undefined);

// Read-only is keyed on the attribute: `:read-only` also matches a disabled control and every `<select>`.
// Its rules are more specific than the plain ones, so focus is said again for it or hover would take the ink away.
const CONTROL = cn(
  "w-full",
  CONTROL_FRAME,
  CONTROL_BARE,
  "focus-visible:border-ink focus-visible:focus-ring disabled:opacity-45",
  "[&[readonly]]:bg-sunk [&[readonly]]:hover:border-line [&[readonly]]:focus-visible:border-ink",
);

/** Classes for a native `<input>`. A `readonly` one sits in a well: you can copy from it, not type in it. */
export function inputClass({ invalid, size = "md", width, class: className }: InputOptions = {}) {
  return cn(
    CONTROL,
    width === "auto" && "w-auto max-w-full",
    size === "sm" ? "h-7 px-2 text-xs" : "h-9 px-2.5 text-sm",
    controlBorder(invalid),
    readonlyBorder(invalid),
    className,
  );
}

/**
 * The `<datalist>` an input's `list` attribute points at (`id`), one option per value, each value once. A value
 * someone else wrote is offered as it is; where it holds marks that reorder letters, the option's label writes
 * them out (`showMarks`), so the list shows what will be typed.
 */
export function suggestionList(id: string, values: readonly string[]): VNode {
  const seen = new Set<string>();
  const options: VNode[] = [];
  for (const raw of values) {
    const value = String(raw);
    if (seen.has(value)) continue;
    seen.add(value);
    const shown = showMarks(value);
    options.push(h("option", { key: value, value, label: shown === value ? undefined : shown }));
  }
  return h("datalist", { id, "data-part": "suggestions" }, options);
}

/** The id of an input's suggestion list, from one unique base (React `useId()`, Svelte `$props.id()`). */
export const suggestionsId = (base: string) => `${base}-suggestions`;

/** Classes for a native `<textarea>`. With `autosize` give it `rows={1}`, which is what it falls back to. */
export function textareaClass({
  invalid,
  autosize,
  class: className,
}: Pick<TextareaOptions, "invalid" | "autosize" | "class"> = {}) {
  return cn(
    CONTROL,
    "px-2.5 text-sm leading-5",
    // 7px + one 20px line + 7px + the hairlines = the 36px of an Input, so a composer lines up with its button
    autosize ? cn(CONTROL_AUTOSIZE, "min-h-9 py-1.75") : "min-h-20 py-2",
    controlBorder(invalid),
    readonlyBorder(invalid),
    className,
  );
}

/** Classes for a native `<select>`: wrap it in `root` and put the `chevron` after it. */
export const SELECT = {
  /** Never wider than its container, and free to shrink in a row: a long option is cut short, not let out of the row. */
  root: (className?: string, width?: InputOptions["width"]) =>
    cn("relative inline-flex max-w-full min-w-0", width === "auto" ? "w-auto" : "w-full", className),
  select: (o: InputOptions = {}) =>
    inputClass({ ...o, class: cn("min-w-0 cursor-default appearance-none pr-8", o.class) }),
  chevron: "pointer-events-none absolute top-1/2 right-2.5 size-3 -translate-y-1/2 text-ink-2",
  /** Path for the chevron, in a 12×12 viewBox. */
  chevronPath: "M2.5 4.5 6 8l3.5-3.5",
};

/** What the shells' `Checkbox` takes besides a native checkbox's own attributes. */
export interface CheckboxOptions {
  /** Ticked. Leave it out and the checkbox keeps its own state, starting from `defaultChecked`. */
  checked?: boolean;
  /** Called with whether the box is now ticked, each time the reader changes it. */
  onChange?: (checked: boolean) => void;
  class?: string;
}

/** Classes for a checkbox built on `<label><input type="checkbox">`. The mark is a drawn tick, not a colour change alone. */
export const CHECKBOX = {
  root: (className?: string) =>
    cn(
      "group relative inline-flex cursor-default items-center gap-2 text-sm text-ink has-disabled:opacity-45",
      className,
    ),
  /**
   * The native input, unseen, laid exactly over the drawn box: a press on the box is a press on the input, so a test's
   * `check()` and a screen reader's pointer find the real control.
   */
  input: "peer absolute top-1/2 left-0 z-10 m-0 size-4 -translate-y-1/2 cursor-default appearance-none opacity-0",
  box: "flex size-4 shrink-0 items-center justify-center rounded-xs border border-edge bg-surface text-surface transition-colors duration-150 peer-checked:bg-ink peer-focus-visible:focus-ring",
  /** Path for the tick, in a 12×12 viewBox. */
  markPath: "M2.5 6.2 5 8.7 9.5 3.6",
};

export interface FieldOptions {
  label: string;
  /** Helper text under the control. It describes the control (`aria-describedby`); it is not part of its name. */
  hint?: string;
  /** Validation message; replaces the hint and is announced. Also set `invalid` on the control. */
  error?: string;
  /** Shows the required mark after the label. It does not set `required` on the control: do that yourself. */
  required?: boolean;
  class?: string;
}

/**
 * Classes for a labelled form row: label, one control, then a hint or an error. A single Checkbox or Switch carries
 * its own label and does not need a Field; a set of them, or of radios, goes in a `Fieldset`.
 */
export const FIELD = {
  root: (className?: string) => cn("flex min-w-0 flex-col gap-1.5", className),
  label: "label text-ink-2",
  required: "ml-0.5 text-ink",
  hint: "text-xs leading-4 text-ink-3",
  error: "flex items-center gap-1.5 text-xs leading-4 text-fail",
};

/** The mark after the label of a required field: an asterisk to the eye, the word to a screen reader. */
export function requiredMark(): VNode {
  return h(
    "span",
    { "data-part": "required", class: FIELD.required },
    h("span", { "aria-hidden": "true" }, "*"),
    h("span", { class: "sr-only" }, " required"),
  );
}

export interface FieldIds {
  control: string;
  hint: string;
  error: string;
}
/** The ids a field's parts use, from one unique base (React `useId()`, Svelte `$props.id()`). */
export function fieldIds(base: string): FieldIds {
  return { control: `${base}-control`, hint: `${base}-hint`, error: `${base}-error` };
}

export interface FieldNotes {
  hasHint?: boolean;
  hasError?: boolean;
}
/** The id of the message a field shows, to describe its control with: the error replaces the hint. */
export function fieldNoteId(ids: FieldIds, { hasHint, hasError }: FieldNotes): string | undefined {
  return hasError ? ids.error : hasHint ? ids.hint : undefined;
}

/** Join ids into one `aria-describedby` value, skipping the missing ones; `undefined` when none is left. */
export function joinIds(...ids: (string | false | null | undefined)[]): string | undefined {
  return ids.filter(Boolean).join(" ") || undefined;
}

/**
 * The control a field labels: the first input, select, text area or switch inside `root`, else the first button.
 * A `<label>` names only a native control, so a switch built on a `<div>` still needs its own `aria-labelledby`.
 */
export function fieldControl(root: Element): HTMLElement | null {
  return (
    root.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea, [role="switch"]') ??
    root.querySelector<HTMLElement>("button")
  );
}

const describedBy = (el: Element) => (el.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);

/**
 * Connect a field's label and message to the control inside `root`, whoever rendered it: the control gets an `id`
 * if it has none, the field's own `<label>` (a direct child of `root`) points at it, and the hint or error id is
 * added to its `aria-describedby` next to what is already there. Follows the control when it is replaced.
 * The cleanup takes out only what this added.
 */
export function wireField(root: HTMLElement, ids: FieldIds, notes: FieldNotes = {}): () => void {
  const note = fieldNoteId(ids, notes);
  const ownLabel = () => [...root.children].find((c): c is HTMLLabelElement => c.tagName === "LABEL");
  let wired: HTMLElement | null = null;
  let undo: (() => void)[] = [];
  const unwire = () => {
    undo.splice(0).forEach((fn) => fn());
    wired = null;
  };
  const wire = () => {
    unwire();
    const control = fieldControl(root);
    wired = control;
    if (!control) return;
    if (!control.id) {
      control.id = ids.control;
      undo.push(() => control.id === ids.control && control.removeAttribute("id"));
    }
    const label = ownLabel();
    if (label && label.htmlFor !== control.id) {
      const before = label.getAttribute("for");
      label.htmlFor = control.id;
      undo.push(() => (before === null ? label.removeAttribute("for") : label.setAttribute("for", before)));
    }
    if (note && !describedBy(control).includes(note)) undo.push(describeWith(control, note));
  };
  // Still what `wire` left: the same control, carrying an id the label points at and the message id.
  const intact = () => {
    const control = fieldControl(root);
    if (control !== wired) return false;
    if (!control) return true;
    const label = ownLabel();
    return !!control.id && (!label || label.htmlFor === control.id) && (!note || describedBy(control).includes(note));
  };
  wire();
  // A framework may swap the control, or write its own `aria-describedby` over ours, without this effect re-running.
  const observer =
    typeof MutationObserver === "undefined"
      ? null
      : new MutationObserver(() => {
          if (!intact()) wire();
        });
  observer?.observe(root, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["id", "aria-describedby"],
  });
  return () => {
    observer?.disconnect();
    unwire();
  };
}
