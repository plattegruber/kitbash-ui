/**
 * The composer of a chat: the box the reader writes in and the one button beside it, which sends while the agent is
 * idle and stops it while it works. This file holds what is not markup: the classes (`CHAT_COMPOSER`), what the
 * button is (`composerState`), which key sends (`attachComposer`, `composerHint`) and what happens to the text once
 * it is sent (`sendComposer`). The few lines of markup live in each shell.
 */
import { cn } from "../cn";
import type { Status } from "../status";
import { buttonClass } from "../ui/button";
import type { SlashCommand } from "../ui/commands";
import type { IconName } from "../ui/icon";
import { inputGroupControlClass } from "../ui/input-group";
import { showMarks } from "../ui/marks";

/* ── what the button is ── */

export interface ComposerStateOptions {
  /** `ChatState.turn`: `running` while the agent works. */
  turn: Status;
  /** How many questions are open (`chatSummary(state).questions`). */
  questions?: number;
  /** Whether a running turn can be stopped from here (there is an `onStop`). Default true. */
  stop?: boolean;
}

export interface ComposerState {
  /** What the button does. */
  action: "send" | "stop";
  /** `primary` only while nothing else in the view is: an open question holds the primary action. */
  variant: "primary" | "secondary";
  /** Whether text can be sent now. False while a turn runs: Enter then does nothing and the draft stays. */
  submit: boolean;
  /** The button does nothing now (Send while a turn runs that cannot be stopped): mark it `aria-disabled`, so it keeps focus. */
  disabled: boolean;
  /** The button's name. */
  label: string;
  icon: IconName;
}

/**
 * What the composer's one button is: "Send" (primary) while the agent is idle or its last turn failed, "Send"
 * (secondary) while a question is open, "Stop" (secondary, and nothing can be sent) while a turn runs. Signal
 * orange is on the work while it runs, never on Stop. A turn that cannot be stopped from here (`stop: false`) shows
 * no Stop: the button stays "Send" (secondary), and does nothing until the turn ends.
 */
export function composerState({ turn, questions = 0, stop = true }: ComposerStateOptions): ComposerState {
  if (turn === "running")
    return stop
      ? { action: "stop", variant: "secondary", submit: false, disabled: false, label: "Stop", icon: "stop" }
      : { action: "send", variant: "secondary", submit: false, disabled: true, label: "Send", icon: "send" };
  return {
    action: "send",
    variant: questions > 0 ? "secondary" : "primary",
    submit: true,
    disabled: false,
    label: "Send",
    icon: "send",
  };
}

/** The longest an agent's name is written out in the box's own name, in characters. */
const NAME_MAX = 40;

/**
 * The name of a chat's message box, for its `label` and its `placeholder`: "Message Claude", or "Message" when the
 * agent has no name. The name is the agent's own word: it is kept to one short line, with direction marks written out.
 */
export function composerLabel(agent?: { name?: unknown } | null): string {
  const name = typeof agent?.name === "string" ? showMarks(agent.name).replace(/\s+/g, " ").trim() : "";
  if (name === "") return "Message";
  const letters = [...name];
  return `Message ${letters.length > NAME_MAX ? `${letters.slice(0, NAME_MAX).join("").trimEnd()}…` : name}`;
}

/* ── the shells' props ── */

/**
 * What the `ChatComposer` shells take, besides what a `<textarea>` takes (that goes to the text area). `Slot` is the
 * shell's content: `ReactNode` in React, a string or `Snippet` in Svelte. The button's `stop` is not a prop: it is
 * whether there is an `onStop`.
 *
 * The text works as a form control's does: `value` is the text when you hold it, `defaultValue` the text the box
 * starts with when it holds the text itself.
 */
export interface ChatComposerOptions<Slot = unknown> extends Omit<ComposerStateOptions, "stop"> {
  /**
   * The text, when you hold it yourself (Svelte: bindable): `onChange` is how it changes. A new value replaces the
   * text, with the caret kept where it was while the reader is in the box. Leave it out and the box holds the text.
   * In Svelte, bind it (`bind:value`): passed one way, a parent that works it out again on a re-render puts its value
   * back over what the reader has typed since.
   */
  value?: string;
  /** The text the box starts with, when it holds the text itself. Read once: a new value later changes nothing. */
  defaultValue?: string;
  /** Called with the text when the reader changes it, and with "" once it has been sent. */
  onChange?: (text: string) => void;
  /** Send this text (never blank). Return `false`, or a promise that rejects or resolves to `false`: not sent, the text stays or comes back. */
  onSubmit: (text: string) => unknown;
  /** The reader pressed Stop while a turn runs. Without it there is no Stop: Send waits for the turn to end. */
  onStop?: () => void;
  /** The accessible name of the box. */
  label: string;
  /** Which key sends. Default `auto`: Enter, except where the pointer is a finger. */
  submitOn?: ComposerSubmitOn;
  /** Shown inside the frame before the text: an attach button, a mode menu (`side="top"`). */
  start?: Slot;
  /** Shown inside the frame after the text: a second action, such as Dictate. */
  end?: Slot;
  /** The line under the box, in the app's own words while it owns the state ("Recording · 0:12"). Leave it out: which key sends. */
  hint?: string;
  /** Commands offered when the reader types "/" at the start or after a space: a list above the box. Enter then takes one, and does not send. */
  commands?: SlashCommand[];
  /** A command was taken from the list: its `/label ` is in the box already. */
  onCommand?: (id: string) => void;
  /** Turns off the box and its button, for a chat with no session. */
  disabled?: boolean;
  class?: string;
}

/* ── classes ── */

/**
 * Classes for the composer. `root` stacks the row and the hint; `row` holds the `group` (an `InputGroup` around the
 * `control`, a `<textarea rows="1">`) and beside it the `action` button, level with the last line of text. Where
 * the pointer is a finger, the box and the button are 44 px tall.
 */
export const CHAT_COMPOSER = {
  root: (className?: string) => cn("flex min-w-0 flex-col gap-1.5", className),
  row: "flex min-w-0 items-end gap-2",
  /**
   * For the `InputGroup`: addons stay on the last line of a growing text area. Where the addons leave the text too
   * little room (a chip and a second action in a narrow chat), the text goes to a line of its own under what is before it.
   */
  group: "min-w-0 flex-1 flex-wrap items-end pointer-coarse:min-h-11 pointer-coarse:[--group-row:--spacing(10.5)]",
  /** For the `<textarea>`: bare, one line tall, growing with its text, and never narrower than 10 rem while there is room. */
  control: inputGroupControlClass({ autosize: true, class: "min-w-[min(10rem,100%)] pointer-coarse:py-2.75" }),
  /**
   * For the one button, from `composerState(…).variant`. The same element sends and stops, so focus stays on it; it
   * is as wide for "Stop" as for "Send", so the box beside it does not move when the word changes.
   */
  action: (variant: ComposerState["variant"] = "primary") =>
    buttonClass({
      variant,
      size: "md",
      // `aria-disabled` (`composerState(…).disabled`) looks as `disabled` does, and keeps focus
      class:
        "min-w-22 shrink-0 pointer-coarse:min-h-11 aria-disabled:pointer-events-none aria-disabled:opacity-45 aria-disabled:shadow-none",
    }),
  /**
   * The line under the box (`composerHint`, or the app's own words while it owns the state). Point the text area's
   * `aria-describedby` at it. It is not a live region: it is read with the box, and a timer in it does not chatter.
   */
  hint: "text-xs leading-4 text-ink-3",
};

/* ── which key sends ── */

/** `auto`: Enter sends, except where the pointer is a finger (there Enter adds a line and the button sends). */
export type ComposerSubmitOn = "auto" | "enter" | "mod-enter";

/** Whether the main pointer is a finger. False where that cannot be known (a server). */
export function isCoarsePointer(): boolean {
  return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches === true;
}

/** Whether the keyboard is Apple's, where the key that sends with Enter is ⌘. False where that cannot be known. */
export function isAppleKeyboard(): boolean {
  if (typeof navigator === "undefined") return false;
  const data = (navigator as { userAgentData?: { platform?: unknown } }).userAgentData;
  const platform = typeof data?.platform === "string" ? data.platform : navigator.platform;
  return /mac|iphone|ipad|ipod/i.test(String(platform ?? ""));
}

/** Pure helper: whether a plain Enter sends. Ctrl+Enter and ⌘+Enter always do. */
export function sendsOnEnter(submitOn: ComposerSubmitOn = "auto", coarse = false): boolean {
  return submitOn === "enter" || (submitOn !== "mod-enter" && !coarse);
}

/** The `enterkeyhint` for the text area: what a touch keyboard writes on its Enter key. */
export function composerEnterKey(submitOn: ComposerSubmitOn = "auto", coarse = false): "send" | "enter" {
  return sendsOnEnter(submitOn, coarse) ? "send" : "enter";
}

export interface ComposerHintOptions {
  /** `composerState(…).submit`. False: the hint says the draft is kept, because no key sends now. */
  submit?: boolean;
  /** Name ⌘ in place of Ctrl (`isAppleKeyboard()`). */
  apple?: boolean;
  /** The app's own words for a state it owns ("Recording · 0:12. Press Dictate to finish."): the line says them instead. Blank: not given. */
  hint?: string;
}

/**
 * The one line under the composer: which key sends, or the app's own `hint` while it gives one. `coarse` is
 * `isCoarsePointer()`; read it after mount, a server cannot know it.
 */
export function composerHint(
  submitOn: ComposerSubmitOn = "auto",
  coarse = false,
  { submit = true, apple = false, hint }: ComposerHintOptions = {},
): string {
  if (typeof hint === "string" && hint.trim() !== "") return hint;
  if (!submit) return "The agent is working. Your message stays here until it is done.";
  if (sendsOnEnter(submitOn, coarse)) return "Enter sends. Shift+Enter adds a line.";
  // a touch keyboard has no key to hold: the button is how it is sent
  if (submitOn !== "mod-enter" && coarse) return "Enter adds a line. The button sends.";
  return `Enter adds a line. ${apple ? "⌘" : "Ctrl"}+Enter sends.`;
}

export interface ComposerHandlers {
  /** The reader asked to send this text (never blank). Clearing the box is yours: see `sendComposer`. */
  onSubmit(text: string): void;
  /** Whether text can be sent now (`composerState(…).submit`). False: the key does nothing and the text stays. */
  canSubmit?(): boolean;
  /** Which key sends. Default `auto`. */
  submitOn?: ComposerSubmitOn;
}

/** Whether the browser sizes a text area to its text by itself. */
const sizesItself = () =>
  typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("field-sizing", "content");

/**
 * Size a text area to its text where the browser cannot (`field-sizing`): its height becomes what its text needs,
 * and the `max-h-*` of its class still caps it. Call it after you change the value yourself; `attachComposer` calls
 * it when the reader types. Does nothing where the browser does it, or while the text area is not laid out.
 */
export function fitComposer(textarea: HTMLTextAreaElement): void {
  if (sizesItself()) return;
  textarea.style.height = "auto";
  const height = textarea.scrollHeight + (textarea.offsetHeight - textarea.clientHeight);
  // not laid out (hidden, or no layout at all): leave the height to the style sheet
  if (textarea.scrollHeight > 0) textarea.style.height = `${height}px`;
  else textarea.style.removeProperty("height");
}

/**
 * Make a text area send on the right key. Enter sends (`onSubmit(text)`) unless Shift or Alt is held, an input
 * method is composing, the text is blank or `canSubmit()` says no; then nothing happens and the text stays. With
 * `submitOn: "mod-enter"`, and with `"auto"` where the pointer is a finger, Enter adds a line instead. Ctrl+Enter
 * and ⌘+Enter send in every mode. A held key sends once. An Enter whose default something before it prevented (an
 * open command menu, `attachCommands`) is left alone.
 *
 * It never changes the value: what is sent is reported, and the text is cleared by whoever owns it
 * (`sendComposer`). It also keeps the box as tall as its text where the browser cannot (`fitComposer`). Handlers
 * are read at each key press, so the object may change. Returns a cleanup function.
 */
export function attachComposer(textarea: HTMLTextAreaElement, on: ComposerHandlers): () => void {
  const keydown = (e: KeyboardEvent) => {
    // a key something before it took (a command menu that is open) is not a send
    if (e.key !== "Enter" || e.defaultPrevented) return;
    // an input method uses Enter to take a word; 229 is what browsers send while one is composing
    if (e.isComposing || e.keyCode === 229) return;
    if (e.shiftKey || e.altKey) return;
    const chord = e.ctrlKey || e.metaKey;
    if (!chord && !sendsOnEnter(on.submitOn, isCoarsePointer())) return;
    // from here the key means "send": it never also adds a line
    e.preventDefault();
    if (e.repeat) return;
    const text = textarea.value;
    if (text.trim() === "" || on.canSubmit?.() === false) return;
    on.onSubmit(text);
  };
  const input = () => fitComposer(textarea);
  textarea.addEventListener("keydown", keydown);
  textarea.addEventListener("input", input);
  fitComposer(textarea);
  return () => {
    textarea.removeEventListener("keydown", keydown);
    textarea.removeEventListener("input", input);
  };
}

/* ── what happens to the text ── */

/**
 * Write a text area's value as the reader would have: through the element's own setter, followed by an `input`
 * event that bubbles. A framework that watches the value (React's `onChange`, Svelte's `bind:value`) hears it, and
 * the box is sized again. For an uncontrolled composer; a controlled one changes its own state instead.
 */
export function setComposerText(textarea: HTMLTextAreaElement, text: string): void {
  // React puts its own `value` on the element to watch it: only the prototype's setter looks like typing to it
  const own = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(textarea), "value");
  if (own?.set) own.set.call(textarea, text);
  else textarea.value = text;
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Pure helper: where one end of the caret goes when the text changes under it (`before` → `after`). At the end it
 * stays at the end; where the text before it is unchanged (words added after it) it stays where it was; where the text
 * after it is unchanged (words added before it) it keeps its distance from the end; otherwise it goes to the end.
 */
export function caretAfter(before: string, after: string, at: number): number {
  const p = Math.min(Math.max(0, Number.isFinite(at) ? Math.trunc(at) : before.length), before.length);
  if (p === before.length) return after.length;
  if (after.startsWith(before.slice(0, p))) return p;
  const tail = before.length - p;
  if (after.length >= tail && after.endsWith(before.slice(p))) return after.length - tail;
  return after.length;
}

/**
 * Write a text the app holds into a text area, as the app's change and not the reader's: no `input` event, so whoever
 * holds the text is not told of what it did itself. While the box has focus the caret is kept where it makes sense
 * (`caretAfter`): a dictation added at the end leaves a reader who was at the end at the new end, and one who was in
 * the middle where they were. The box is sized again (`fitComposer`). Does nothing when the text is already there.
 */
export function writeComposerText(textarea: HTMLTextAreaElement, text: string): void {
  if (typeof text !== "string" || textarea.value === text) return;
  const before = textarea.value;
  const focused = textarea.ownerDocument.activeElement === textarea;
  const { selectionStart, selectionEnd, selectionDirection } = textarea;
  textarea.value = text;
  if (focused) {
    const start = caretAfter(before, text, selectionStart);
    const end = Math.max(start, caretAfter(before, text, selectionEnd));
    textarea.setSelectionRange(start, end, selectionDirection ?? undefined);
  }
  fitComposer(textarea);
}

/**
 * Pure helper: the draft after a send failed. The text that was not sent comes back; what the reader has typed since
 * is kept under it.
 */
export function restoredDraft(sent: string, current: string): string {
  return current.trim() === "" ? sent : `${sent}\n${current}`;
}

export interface ComposerDraft {
  /** Empty the box. */
  clear(): void;
  /** Put a text that could not be sent back (`restoredDraft(text, current)`). */
  restore(text: string): void;
}

/**
 * Send a text and look after the draft: the one path for Enter and for the button. Blank text is not sent. The box
 * is cleared as soon as `onSubmit` has returned, unless it returned `false` (not sent: the text stays). When it
 * returns a promise that rejects, or resolves to `false`, the text is put back. An `onSubmit` that throws leaves
 * the text and the error is yours. Returns whether the text was handed over.
 */
export function sendComposer(text: string, onSubmit: (text: string) => unknown, draft: ComposerDraft): boolean {
  if (typeof text !== "string" || text.trim() === "") return false;
  const result = onSubmit(text);
  if (result === false) return false;
  draft.clear();
  if (result !== null && typeof result === "object" && typeof (result as PromiseLike<unknown>).then === "function")
    (result as PromiseLike<unknown>).then(
      (sent) => void (sent === false && draft.restore(text)),
      () => draft.restore(text),
    );
  return true;
}

/* ── the button ── */

/** How long after a send the same button, now "Stop", takes a press for the end of that send (ms). */
export const STOP_GUARD_MS = 400;

/**
 * Pure helper: whether a press on "Stop" should be dropped. The button that sent is the button that stops, so the
 * second click of a double click on "Send", a held Enter, and a press within `STOP_GUARD_MS` of the send would stop
 * the turn that has just begun. `sent`: when this button last sent, on the clock of `now`; null: never.
 */
export function shouldIgnoreStop(
  event: { detail?: number; repeat?: boolean },
  state: { now: number; sent: number | null },
): boolean {
  if ((event.detail ?? 0) > 1 || event.repeat === true) return true;
  if (state.sent === null) return false;
  const since = state.now - state.sent;
  return since >= 0 && since < STOP_GUARD_MS;
}

/**
 * Pure helper: whether a press on "Send" should be dropped: the mirror of `shouldIgnoreStop`. The button that
 * stopped is the button that sends once the turn has ended, so the second click of a double click on "Stop", and a
 * press within `STOP_GUARD_MS` of the stop, would send a draft nobody finished. `stopped`: when this button
 * stopped a turn, if that is the last thing it did, on the clock of `now`; null otherwise.
 */
export function shouldIgnoreSend(
  event: { detail?: number; repeat?: boolean },
  state: { now: number; stopped: number | null },
): boolean {
  if (state.stopped === null) return false;
  if ((event.detail ?? 0) > 1 || event.repeat === true) return true;
  const since = state.now - state.stopped;
  return since >= 0 && since < STOP_GUARD_MS;
}

export interface ComposerButtonHandlers {
  /** What the button is now (`composerState(…).action`), read at each press. */
  action(): ComposerState["action"];
  /** "Send" was pressed. Send the draft (`sendComposer`). */
  onSend(): void;
  /** "Stop" was pressed, and meant. */
  onStop(): void;
}

/**
 * Make the composer's button send or stop, whichever it is when pressed, without ever doing the other by accident:
 * a double click on "Send" does not stop the turn it started (`shouldIgnoreStop`), and a double click on "Stop"
 * does not send the draft (`shouldIgnoreSend`). A button marked `aria-disabled="true"` does nothing. Returns a
 * cleanup function.
 */
export function attachComposerButton(button: HTMLElement, on: ComposerButtonHandlers): () => void {
  let sent: number | null = null;
  let stopped: number | null = null;
  const click = (e: MouseEvent) => {
    if (button.matches(":disabled, [aria-disabled=true]")) return;
    const now = Date.now();
    if (on.action() === "send") {
      if (shouldIgnoreSend(e, { now, stopped })) return;
      sent = now;
      stopped = null;
      on.onSend();
    } else if (!shouldIgnoreStop(e, { now, sent })) {
      stopped = now;
      on.onStop();
    }
  };
  const keydown = (e: KeyboardEvent) => {
    // a held Enter presses a button again and again
    if (e.key === "Enter" && e.repeat) e.preventDefault();
  };
  button.addEventListener("click", click);
  button.addEventListener("keydown", keydown);
  return () => {
    button.removeEventListener("click", click);
    button.removeEventListener("keydown", keydown);
  };
}
