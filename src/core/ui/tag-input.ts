import { cn } from "../cn";
import { h, type VNode } from "../vnode";
import { CONTROL_BARE, type InputOptions } from "./field";
import { icon } from "./icon";
import { INPUT_GROUP } from "./input-group";
import { showMarks } from "./marks";

/** Why a value may not join the list, in a sentence the reader sees ("No repository called kitbsh."), or nothing when it may. */
export type TagCheck = (value: string, values: readonly string[]) => string | null | undefined | false;

export interface TagInputOptions extends InputOptions {
  /** The list. Pass it with `onChange` to control it (Svelte: or bind it); leave it out and the field keeps its own, from `defaultValue`. */
  value?: readonly string[];
  /** The list the field starts with, when it keeps its own. */
  defaultValue?: readonly string[];
  /** Called with the whole list whenever a value joins or leaves it. */
  onChange?: (values: string[]) => void;
  /** Called for each value before it joins the list. Return a sentence to refuse it: it stays in the box, with the sentence under it. */
  check?: TagCheck;
}

/** The values written in a piece of text: split at commas and line ends, trimmed, the empty ones left out. */
export function splitTags(text: string): string[] {
  return text
    .split(/[,\r\n]+/)
    .map((tag) => tag.trim())
    .filter(Boolean);
}

export interface TagsAdded {
  /** The list with every value that was taken at its end. */
  values: string[];
  /** What was refused, as text to leave in the box: a typo is there to correct, never dropped. */
  rest: string;
  /** Why the first of them was refused, or null when nothing was. */
  problem: string | null;
}

/** Add what `text` holds to a list. A value already in the list is not added twice; one that `check` refuses is handed back. */
export function addTags(values: readonly string[], text: string, check?: TagCheck): TagsAdded {
  const next = [...values];
  const rest: string[] = [];
  let problem: string | null = null;
  for (const tag of splitTags(text)) {
    if (next.includes(tag)) continue;
    const why = check?.(tag, next);
    if (why) {
      if (!rest.includes(tag)) rest.push(tag);
      problem ??= why;
    } else next.push(tag);
  }
  return { values: next, rest: rest.join(", "), problem };
}

/**
 * Classes for a field that holds a short list of values: a frame with one chip per value and a bare `<input>` after
 * them. Mark that input `data-tag-draft` and the live region `data-tag-status`, and attach `attachTagInput`.
 */
export const TAG_INPUT = {
  root: ({ width, class: className }: Pick<InputOptions, "width" | "class"> = {}) =>
    cn("flex min-w-0 flex-col gap-1.5", width === "auto" ? "w-fit max-w-full" : "w-full", className),
  frame: ({ invalid, size = "md" }: Pick<InputOptions, "invalid" | "size"> = {}) =>
    INPUT_GROUP.root({ invalid, size, class: cn("relative flex-wrap gap-1 px-1", size === "sm" ? "py-0.5" : "py-1") }),
  /** The box you type the next value in. It takes the room left in its row, and a row of its own when that is too little. */
  draft: (size: "sm" | "md" = "md") =>
    cn("min-w-24 flex-1 bg-transparent", size === "sm" ? "h-5.5 px-1" : "h-6.5 px-1.5", CONTROL_BARE),
  problem: "text-xs leading-4 text-fail",
  status: "sr-only",
};

/** The chips: one per value, each with a button (`data-tag-remove`) that takes it out, unless the field is `locked`. */
export function tagChips(
  values: readonly string[],
  { size = "md", locked }: { size?: "sm" | "md"; locked?: boolean } = {},
): VNode | null {
  if (values.length === 0) return null;
  return h(
    "ul",
    { "data-part": "tags", class: "contents" },
    values.map((value, i) => {
      const shown = showMarks(value);
      return h(
        "li",
        {
          key: `${value}:${values.indexOf(value) === i ? "" : i}`,
          "data-part": "tag",
          class: cn(
            "inline-flex max-w-full min-w-0 items-center rounded-xs border border-line bg-sunk text-xs text-ink",
            size === "sm" ? "min-h-5.5" : "min-h-6.5",
          ),
        },
        h("span", { "data-part": "label", class: cn("min-w-0 pl-1.5 wrap-anywhere", locked && "pr-1.5") }, shown),
        !locked &&
          h(
            "button",
            {
              key: "remove",
              type: "button",
              "data-tag-remove": i,
              "aria-label": `Remove ${shown}`,
              class:
                "grid size-5.5 shrink-0 cursor-default place-items-center rounded-xs text-ink-3 outline-none hover:text-ink focus-visible:focus-ring focus-visible:-outline-offset-2",
            },
            icon({ name: "close", class: "size-2.5" }),
          ),
      );
    }),
  );
}

export interface TagInputHandlers {
  /** The list as it is now. Read whenever something happens. */
  values: readonly string[];
  /** The list the reader asked for. */
  onChange: (values: string[]) => void;
  /** Called for each value before it joins the list, as `TagInputOptions.check`: a sentence refuses it. */
  check?: TagCheck;
  /** Why a value was refused, to show under the field; null once it is corrected or changed. */
  onProblem?: (problem: string | null) => void;
  /** Nothing can be added or taken out (`disabled`, `readonly`). */
  locked?: boolean;
}

/**
 * Makes a tag field work. Enter, a comma, a pasted list and leaving the field add what is typed; Backspace in an empty
 * box takes the last value out, and a chip's button takes out its own, then hands focus back to the box. A refused value
 * stays in the box to be corrected. Enter in an empty box still submits the form. `on` is read when something happens,
 * so a shell attaches once and keeps it current. Returns a cleanup function.
 */
export function attachTagInput(root: HTMLElement, on: TagInputHandlers): () => void {
  const draft = () => root.querySelector<HTMLInputElement>("input[data-tag-draft]");
  const isDraft = (target: EventTarget | null): target is HTMLInputElement => !!target && target === draft();
  const say = (words: string) => {
    const status = root.querySelector("[data-tag-status]");
    if (status) status.textContent = words;
  };
  const commit = (box: HTMLInputElement, text = box.value) => {
    if (on.locked || !text.trim()) return;
    const had = on.values.length;
    const { values, rest, problem } = addTags(on.values, text, on.check);
    box.value = rest;
    on.onProblem?.(problem);
    if (values.length === had) return;
    say(`Added ${values.slice(had).map(showMarks).join(", ")}`);
    on.onChange(values);
  };
  const remove = (index: number) => {
    const value = on.values[index];
    if (on.locked || value === undefined) return;
    say(`Removed ${showMarks(value)}`);
    on.onChange(on.values.filter((_, i) => i !== index));
  };
  const keydown = (e: KeyboardEvent) => {
    // Enter while an input method is composing picks a word, it does not end the value
    if (!isDraft(e.target) || e.isComposing || e.defaultPrevented) return;
    if (e.key === "Enter" && e.target.value.trim()) {
      e.preventDefault();
      commit(e.target);
    } else if (e.key === "Backspace" && e.target.value === "" && !e.repeat) {
      // not on repeat: holding the key to clear a word must not go on to clear the list
      remove(on.values.length - 1);
    }
  };
  const input = (e: Event) => {
    if (!isDraft(e.target)) return;
    on.onProblem?.(null);
    // the comma just typed ends a value; one left standing between two refused values does not
    if ((e as InputEvent).data?.includes(",")) commit(e.target);
  };
  const paste = (e: ClipboardEvent) => {
    if (!isDraft(e.target) || on.locked) return;
    const text = e.clipboardData?.getData("text/plain") ?? "";
    // one value is typed text like any other; a list is taken here, because an input drops the line ends between values
    if (!/[,\r\n]/.test(text.trim())) return;
    e.preventDefault();
    const { value, selectionStart, selectionEnd } = e.target;
    const start = selectionStart ?? value.length;
    commit(e.target, value.slice(0, start) + text + value.slice(selectionEnd ?? start));
  };
  const focusout = (e: FocusEvent) => {
    if (isDraft(e.target)) commit(e.target);
  };
  const click = (e: MouseEvent) => {
    const button = e.target instanceof Element ? e.target.closest("[data-tag-remove]") : null;
    if (!button || !root.contains(button)) return;
    remove(Number(button.getAttribute("data-tag-remove")));
    draft()?.focus();
  };
  root.addEventListener("keydown", keydown);
  root.addEventListener("input", input);
  root.addEventListener("paste", paste);
  root.addEventListener("focusout", focusout);
  root.addEventListener("click", click);
  return () => {
    root.removeEventListener("keydown", keydown);
    root.removeEventListener("input", input);
    root.removeEventListener("paste", paste);
    root.removeEventListener("focusout", focusout);
    root.removeEventListener("click", click);
  };
}
