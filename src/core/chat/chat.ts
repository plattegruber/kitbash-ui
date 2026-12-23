// The frame around a transcript: the views a `Chat` shell puts in a Panel's header, body and footer from what a
// whole chat says about itself (`chatSummary`, in chat-summary.ts), the two jump buttons, and what is said aloud
// when something happens.
// Nothing here draws the transcript itself: that is `chatThread`.

import { cn } from "../cn";
import { formatNumber } from "../format";
import { TONE_TEXT, type Status, type Tone } from "../status";
import { buttonClass } from "../ui/button";
import { followClass, scrollIntoViewWithin, scrollToEnd } from "../ui/follow";
import { icon } from "../ui/icon";
import { markdown } from "../ui/markdown";
import { showMarks } from "../ui/marks";
import type { MenuItem } from "../ui/menu";
import { meter } from "../ui/meter";
import { statusGlyph, statusLamp } from "../ui/status-lamp";
import type { SlashCommand } from "../ui/commands";
import { h, type VChild, type VNode } from "../vnode";
import { isOpenQuestion, type ChatAnswer, type ChatItem, type ChatOption, type ChatState } from "./chat-model";
import { chatSummary, type ChatSummary } from "./chat-summary";
import { chatContinues, questionCard, questionControl } from "./chat-thread";

// chatSummary lives in its own small file; the frame that draws it hands it on
export { chatSummary, type ChatSummary, type ChatSummaryUsage } from "./chat-summary";

/* ── the shells' props ── */

/**
 * What the `Chat` shells take. `Slot` is the shell's content: `ReactNode` in React, a string or `Snippet` in
 * Svelte.
 *
 * The composer's text works as a form control's does (`ChatComposer`'s `value` and `defaultValue`): `draft` is the
 * text when your app holds it, and a new value replaces what is in the box; `defaultDraft` is only the text the box
 * starts with. Leave both out and the box holds the text.
 */
export interface ChatOptions<Slot = unknown> {
  /** The chat to show: the store's state (`useChat(store)`, `chatState(store).current`), or a `ChatState` you keep yourself. */
  state: ChatState;
  /** Names this chat: the transcript's accessible name, and the title until the session has one. Unique among the chats on a page. */
  label: string;
  /** Heading level of the title, to fit the page outline. Default 3. A `#` heading in the agent's Markdown is one deeper. */
  level?: 2 | 3 | 4 | 5;
  /** Who the agent's rows are attributed to, in place of `state.agent`. */
  agent?: { name: string };
  /**
   * The composer's text, when your app holds it (Svelte: bindable): the box shows it, and a new value replaces the
   * text (write a transcript into it, and the caret stays where the reader had it). Every change comes back through
   * `onDraftChange`. Leave it out and the box holds the text. In Svelte, bind it (`bind:draft`): passed one way, a
   * parent that works it out again on a re-render puts its value back over what the reader has typed since.
   */
  draft?: string;
  /** The text the composer starts with, when the box holds the text itself. Read once: a new value later changes nothing. */
  defaultDraft?: string;
  /** Called with the composer's text when the reader changes it, and with "" once it has been sent. */
  onDraftChange?: (text: string) => void;
  /** Send this text to the agent. Return `false`, or a promise that rejects or resolves to `false`: not sent, the text stays or comes back. */
  onSubmit: (text: string) => unknown;
  /** The reader pressed Stop while a turn runs. Without it there is no Stop: Send waits for the turn to end. */
  onStop?: () => void;
  /** The reader answered a question. Hand it to the store (`chat.answer(id, answer)`). Leave it out only where nothing asks. */
  onAnswer?: (questionId: string, answer: ChatAnswer) => void;
  /** The reader chose another mode or model in the header. Without it the header offers no menus. */
  onOptionChange?: (optionId: string, value: string) => void;
  /** Opens a link or a question's page for the reader, in place of the browser. Throw or reject: not opened. */
  onOpen?: (href: string) => void | Promise<void>;
  /** Copies text for the reader, in place of the page's clipboard. Throw or reject: not copied. */
  onCopy?: (text: string) => void | Promise<void>;
  /** Shown in the composer's frame before the text: a context chip, an attach button (`ChatComposer`'s `start`). */
  composerStart?: Slot;
  /** Shown in the composer's frame after the text: a second action, such as Dictate (`ChatComposer`'s `end`). */
  composerEnd?: Slot;
  /** The line under the composer, in the app's own words while it owns the state (`ChatComposer`'s `hint`). */
  composerHint?: string;
  /**
   * Commands offered in the composer when the reader types "/" (`ChatComposer`'s `commands`). Left out: the
   * ones the agent advertises (`chatCommands(state)`); `[]` offers none.
   */
  commands?: SlashCommand[];
  /** A command was taken from the composer's list: its `/label ` is in the box already. */
  onCommand?: (id: string) => void;
  class?: string;
}

/* ── classes ── */

/**
 * Classes for a chat built on a `Panel` with `fill`, `flush` and a `footer`. `root` goes on the Panel; the Panel's
 * header takes the title and, as its actions, `chatHeader(…)` and the option menus. Inside the Panel's body:
 * `scroll` on the `ScrollFollow` (which holds the `chatThread`, with `thread` as its class) and, after it, a
 * `<div>` with `jump` that holds `chatJump(…)`. Inside the Panel's footer: one `<div>` with `footer` that stacks
 * `chatAttention(…)`, the plan strip and the composer.
 */
export const CHAT = {
  /** For the Panel: it fills the height its parent gives it, and its body becomes the column the transcript scrolls in. */
  root: (className?: string) =>
    cn(
      "@container h-full [&>[data-part=body]]:flex [&>[data-part=body]]:flex-col",
      // the footer is a stack here, not the Panel's row of totals
      "[&>[data-part=footer]]:items-stretch [&>[data-part=footer]]:py-2.5",
      // a narrow panel: the title keeps the first line, and what stands beside it wraps under it
      "[&>[data-part=header]]:flex-wrap [&>[data-part=header]]:gap-y-1",
      // the title is the agent's to choose: one line of it, cut short rather than let out of the panel
      "[&>[data-part=header]>[data-part=title]]:min-w-0 [&>[data-part=header]>[data-part=title]]:truncate",
      "[&>[data-part=header]>[data-part=actions]]:min-w-0 [&>[data-part=header]>[data-part=actions]]:flex-wrap",
      "[&>[data-part=header]>[data-part=actions]]:justify-end [&>[data-part=header]>[data-part=actions]]:gap-y-1",
      // a narrow panel with menus: that line is the whole width, the status starts where the title does and the menus end it
      "@max-md:[&>[data-part=header]>[data-part=actions]:has(>[role=group])]:basis-full",
      "@max-md:[&>[data-part=header]>[data-part=actions]:has(>[role=group])>[data-chat-header]]:mr-auto",
      className,
    ),
  /** For `chatHeader`'s own root (it already carries it): the lamp, the plan count and the usage in one row. */
  header: "flex min-w-0 items-center gap-x-3 gap-y-1",
  /** For the `ScrollFollow` around the transcript. */
  scroll: followClass("min-w-0 flex-1 overscroll-contain"),
  /** For `chatThread`'s `class`: the transcript's own margins inside the scroller. */
  thread: "px-3.5 py-3",
  /**
   * For the `<div>` after the scroller that holds `chatJump(…)`: the button stands over the end of the transcript,
   * at the side where lines end, so it covers as little text as it can.
   */
  jump: "pointer-events-none absolute inset-x-0 bottom-3 z-1 flex justify-end px-3.5 *:pointer-events-auto",
  /** For `chatAttention`'s own root (it already carries it). */
  attention: "flex min-w-0 items-center gap-2.5 rounded-sm border border-warn bg-surface py-1.5 pr-1.5 pl-2.5",
  /** For the one `<div>` inside the Panel's footer. */
  footer: "flex min-w-0 flex-1 flex-col gap-2",
};

/* ── what a chat says about itself: chatSummary, in chat-summary.ts ── */

/** One line of someone else's words: marks that reorder letters written out, line breaks and runs of spaces closed up. */
const line = (value: unknown): string =>
  typeof value === "string" ? showMarks(value).replace(/\s+/g, " ").trim() : "";
/** Words kept to `max` characters and marked as cut: at a space where one is near, never inside a character. */
function cut(words: string, max: number): string {
  if (words.length <= max) return words;
  const head = words.slice(0, max);
  const whole = /[\uD800-\uDBFF]$/.test(head) ? head.slice(0, -1) : head;
  const space = whole.lastIndexOf(" ");
  return `${(space >= max / 2 ? whole.slice(0, space) : whole).trimEnd()}…`;
}

/**
 * The commands the agent advertises (`state.commands`), as the composer lists them when the reader types "/":
 * `Chat` offers these when the app passes no `commands` of its own. Undefined while the agent advertises none, so
 * the box does not announce a list that cannot open. Choosing one types `/name ` into the box; sending it is
 * sending a prompt, which is how an agent receives a command.
 */
export function chatCommands(state: ChatState): SlashCommand[] | undefined {
  const advertised = Array.isArray(state.commands) ? state.commands : [];
  if (advertised.length === 0) return undefined;
  return advertised.map((c) => ({ id: c.name, label: c.name, detail: c.detail ?? c.hint }));
}

/* ── header ── */

export interface ChatHeaderOptions {
  class?: string;
}

const USAGE_WORD: Partial<Record<Tone, string>> = { warn: "Context nearly full", fail: "Context full" };
const part = (node: VNode, name: string, key: string): VNode => ({
  ...node,
  key,
  attrs: { ...node.attrs, "data-part": name },
});

/**
 * What a chat's header shows beside its title: the status lamp with its word, how far the plan is ("Plan 2 / 5")
 * and how full the context is. It goes in the Panel's actions, before the option menus (`chatOptionMenus`). Only
 * a running turn moves the lamp; the usage gauge never moves. In a narrow panel the plan count, the gauge's bar and
 * the cost step aside (the plan strip and the percentage say the rest).
 */
export function chatHeader(summary: ChatSummary, { class: className }: ChatHeaderOptions = {}): VNode {
  const { usage, plan } = summary;
  return h(
    "div",
    { "data-chat-header": "", class: cn(CHAT.header, className) },
    part(
      statusLamp({ status: summary.status, label: summary.label, size: "sm", class: "shrink-0 whitespace-nowrap" }),
      "status",
      "status",
    ),
    plan &&
      h(
        "span",
        { key: "plan", "data-part": "plan", class: "flex items-baseline gap-1.5 whitespace-nowrap @max-md:hidden" },
        h("span", { class: "label text-ink-2" }, "Plan"),
        h("span", { "aria-hidden": "true", class: "num text-xs text-ink" }, `${plan.done} / ${plan.total}`),
        h("span", { class: "sr-only" }, `${plan.done} of ${plan.total} steps done`),
      ),
    usage &&
      h(
        "span",
        { key: "usage", "data-part": "usage", class: "flex items-center gap-1.5 whitespace-nowrap" },
        meter({
          value: usage.value,
          label: "Context used",
          hideLabel: true,
          tone: usage.tone,
          size: "sm",
          class: "w-14 @max-md:hidden",
        }),
        // from 80 % the gauge changes colour: the mark beside it says so without colour
        usage.tone !== "neutral" && icon({ name: "warning", class: TONE_TEXT[usage.tone] }),
        h("span", { "aria-hidden": "true", "data-part": "value", class: "num text-xs text-ink-2" }, usage.valueLabel),
        h(
          "span",
          { class: "sr-only" },
          [USAGE_WORD[usage.tone], `${usage.valueLabel} of the context used`, usage.detail].filter(Boolean).join(": "),
        ),
        usage.cost !== undefined &&
          h("span", { key: "cost", "data-part": "cost", class: "num text-xs text-ink-2 @max-md:hidden" }, usage.cost),
      ),
  );
}

export interface ChatOptionMenu {
  /** The option's id: what `onOptionChange(id, value)` is called with. */
  id: string;
  /** The option's name ("Mode"): the menu's accessible context. */
  name: string;
  /** The trigger's text: the current choice ("Code"), or the option's name when nothing is chosen. Cut short when long. */
  label: string;
  /** One item per choice; an item's `id` is the choice's value. The current one is `checked`. */
  items: MenuItem[];
}

/** The longest a menu's trigger reads, in characters. */
const TRIGGER_MAX = 28;

/**
 * Pure helper: the session options a header offers as menus (the select options whose category is `mode` or
 * `model`), as props for the shell's `Menu`. Choosing an item is `onOptionChange(menu.id, item.id)`.
 */
export function chatOptionMenus(options: ChatOption[]): ChatOptionMenu[] {
  const menus: ChatOptionMenu[] = [];
  for (const option of Array.isArray(options) ? options : []) {
    if (typeof option !== "object" || option === null || option.kind !== "select") continue;
    if (option.category !== "mode" && option.category !== "model") continue;
    if (typeof option.id !== "string" || !Array.isArray(option.choices) || option.choices.length === 0) continue;
    const seen = new Set<string>();
    const items: MenuItem[] = [];
    let group: unknown;
    let current = "";
    for (const choice of option.choices) {
      if (typeof choice !== "object" || choice === null || typeof choice.value !== "string") continue;
      if (seen.has(choice.value)) continue;
      seen.add(choice.value);
      const label = line(choice.label) || choice.value;
      const checked = choice.value === option.value;
      if (checked) current = label;
      items.push({
        id: choice.value,
        label,
        checked,
        ...(items.length > 0 && choice.group !== group && { separator: true }),
      });
      group = choice.group;
    }
    if (items.length === 0) continue;
    const name = line(option.label) || option.id;
    // the header has one line for it; the whole name stands in the menu, beside its tick
    menus.push({ id: option.id, name, label: cut(current || name, TRIGGER_MAX), items });
  }
  return menus;
}

/* ── the reader is waited on ── */

const glyph = (status: Status, className: string): VNode =>
  h(
    "svg",
    { viewBox: "0 0 12 12", "aria-hidden": "true", class: cn("size-3 shrink-0", className) },
    statusGlyph(status),
  );

/**
 * The row above the composer while questions are open: "Waiting on you", the oldest question's title, and a button
 * that takes the reader to it (`data-jump-question`, answered by `attachJump`). `null` when nobody is waited on.
 */
export function chatAttention(summary: ChatSummary): VNode | null {
  if (summary.questions <= 0 || summary.oldestQuestionId === null) return null;
  const more = summary.questions - 1;
  return h(
    "div",
    { key: "attention", "data-chat-attention": "", class: CHAT.attention },
    glyph("blocked", "text-warn"),
    h(
      "p",
      { class: "flex min-w-0 flex-1 flex-col" },
      h(
        "span",
        { "data-part": "label", class: "label text-ink-2" },
        "Waiting on you",
        more > 0 && " ",
        more > 0 &&
          h(
            "span",
            { key: "more", "data-part": "value", class: "num whitespace-nowrap" },
            `+${formatNumber(more)} more`,
          ),
        h("span", { class: "sr-only" }, ": "),
      ),
      h("span", { "data-part": "title", class: "truncate text-sm text-ink" }, summary.oldestQuestionTitle ?? ""),
    ),
    h(
      "button",
      {
        type: "button",
        "data-jump-question": summary.oldestQuestionId,
        class: buttonClass({ size: "sm", class: "shrink-0 pointer-coarse:min-h-11" }),
      },
      "Show",
      h("span", { class: "sr-only" }, " the question"),
    ),
  );
}

/**
 * The button that stands over the end of the transcript while the reader is somewhere else in it (`pinned` false,
 * from the scroller's `onPinnedChange`): "Latest" (`data-jump-end`), or "Needs you" while a question is open
 * (`data-jump-question`: it goes to the oldest one). `null` while the reader is at the end. `attachJump` answers it.
 * `seen` says the reader already has that question in front of them (`questionInView`): the button then reads
 * "Latest" again, so it does not stand over the answer it would lead to.
 */
export function chatJump(summary: ChatSummary, pinned: boolean, seen = false): VNode | null {
  if (pinned) return null;
  const waiting = summary.questions > 0 && summary.oldestQuestionId !== null && !seen;
  const children: VChild[] = waiting
    ? [glyph("blocked", "text-warn"), "Needs you"]
    : [icon({ name: "arrow-down" }), "Latest"];
  return h(
    "button",
    {
      // one button for both: the word changes under a reader who has it focused, the button stays
      key: "jump",
      type: "button",
      "data-chat-jump": "",
      ...(waiting ? { "data-jump-question": summary.oldestQuestionId } : { "data-jump-end": "" }),
      class: buttonClass({ size: "md", class: "animate-enter pointer-coarse:min-h-11" }),
    },
    ...children,
  );
}

export interface JumpHandlers {
  /** The element the transcript scrolls in (the `ScrollFollow`), when it is there. */
  scroller(): HTMLElement | null;
}

/**
 * Make the jump buttons inside `root` work (`chatJump` and the button of `chatAttention`; attach it to the chat's
 * own root, once). `data-jump-end` scrolls the transcript to its end, where it follows again; `data-jump-question`
 * brings that question's card into view and puts focus on its first control, so the reader can answer from where
 * they land. Focus is never left on a button that is about to go away: after "Latest" it is on the scroller.
 * Returns a cleanup function.
 */
export function attachJump(root: HTMLElement, on: JumpHandlers): () => void {
  const click = (e: MouseEvent) => {
    const target =
      e.target instanceof Element ? e.target.closest<HTMLElement>("[data-jump-question], [data-jump-end]") : null;
    if (!target || !root.contains(target)) return;
    const scroller = on.scroller();
    if (!scroller) return;
    const id = target.getAttribute("data-jump-question");
    if (id === null) {
      // the button goes away once the end is reached: focus waits on what it scrolled
      if (root.ownerDocument.activeElement === target) scroller.focus({ preventScroll: true });
      return scrollToEnd(scroller);
    }
    // the question may have been answered since the button was drawn: the oldest one still open is what was meant
    let card = questionCard(scroller, id);
    if (!card || card.hasAttribute("data-outcome"))
      card = scroller.querySelector<HTMLElement>("[data-question]:not([data-outcome])") ?? card;
    if (!card) return;
    scrollIntoViewWithin(scroller, card);
    const control = card.hasAttribute("data-outcome")
      ? card.querySelector<HTMLElement>("[data-part=outcome]")
      : questionControl(card);
    control?.focus({ preventScroll: true });
    // the control may sit below the fold of a card taller than the view
    if (control && root.ownerDocument.activeElement === control) scrollIntoViewWithin(scroller, control);
  };
  root.addEventListener("click", click);
  return () => root.removeEventListener("click", click);
}

/**
 * Whether the reader can answer a question from where they are: the first control of its card (the card itself when
 * it has none) lies inside the visible part of `scroller`. Read it when the scroller scrolls and after the
 * transcript is drawn, and pass it to `chatJump` as `seen`. False for a question that is not there.
 */
export function questionInView(scroller: HTMLElement | null, questionId: string | null): boolean {
  if (!scroller || questionId === null) return false;
  const card = questionCard(scroller, questionId);
  if (!card) return false;
  const rect = (questionControl(card) ?? card).getBoundingClientRect();
  const top = scroller.getBoundingClientRect().top + scroller.clientTop;
  // something that has no size is not laid out, so it is not in front of anyone
  return rect.bottom > rect.top && rect.top >= top - 1 && rect.bottom <= top + scroller.clientHeight + 1;
}

/**
 * For the scroller's `hold`: true while the reader is inside a question in `scroller` (choosing, or filling in its
 * form), so text that arrives meanwhile does not move the card away under them.
 */
export function chatHold(scroller: HTMLElement | null): boolean {
  const active = scroller?.ownerDocument.activeElement;
  if (!scroller || !active || !scroller.contains(active)) return false;
  // the line a settled question leaves holds focus only until the reader moves on: it holds nothing back
  return active.closest("[data-question]") !== null && !active.matches("[data-part=outcome]");
}

/**
 * Pure helper: the question to put in front of a reader who is following the transcript, for the step from one
 * state to the next (`prev` null: the chat has just been mounted). When a question opened in that step, it is the
 * oldest one still open: the one every jump goes to, and the one that may hold the primary button. Null when no
 * question opened, and while history is replayed.
 */
export function chatOpened(prev: ChatState | null | undefined, next: ChatState): string | null {
  if (prev === next || next.loading === true || !Array.isArray(next.items)) return null;
  const now = chatSummary(next);
  if (now.questions === 0) return null;
  // nothing was waiting before (or there was no before, or it was history): whatever waits now has just opened
  if (!prev || prev.loading === true || !Array.isArray(prev.items) || chatSummary(prev).questions === 0)
    return now.oldestQuestionId;
  if (prev.items === next.items) return null;
  // another transcript in its place: ids say nothing about what was there
  if (!chatContinues(prev.items, next.items)) return now.oldestQuestionId;
  const waited = new Set<string>();
  for (const item of prev.items)
    if (typeof item === "object" && item !== null && isOpenQuestion(item)) waited.add(item.id);
  for (const item of next.items)
    if (typeof item === "object" && item !== null && isOpenQuestion(item) && !waited.has(item.id))
      return now.oldestQuestionId;
  return null;
}

/**
 * Keep a question in front of a reader who is following the transcript. Call it after the transcript is drawn for
 * each new state, with the state before it (null the first time) and whether the reader is at the end (`pinned`,
 * from the scroller's `onPinnedChange`). When a question opened in that step (`chatOpened`), its card is brought
 * into view with the least movement: all of it when it fits, its start when it is taller than the view. If that is
 * not the end of the transcript, the scroller stops following, so what arrives next does not carry the question
 * away. Nothing moves for a reader who has scrolled away, or who is inside a question (`chatHold`); focus is never
 * moved.
 */
export function followQuestion(
  scroller: HTMLElement | null,
  prev: ChatState | null | undefined,
  next: ChatState,
  pinned: boolean,
): void {
  if (!scroller || !pinned || chatHold(scroller)) return;
  const id = chatOpened(prev, next);
  const card = id === null ? null : questionCard(scroller, id);
  if (card) scrollIntoViewWithin(scroller, card);
}

/**
 * Pure helper: whether the reader sent a message in the step from one state to the next: a prompt of theirs stands
 * in the transcript that was not there before. False the first time (`prev` null), while history is replayed, and
 * when another transcript stands in place of the last one.
 */
export function chatSent(prev: ChatState | null | undefined, next: ChatState): boolean {
  if (!prev || prev === next || next.loading === true || prev.loading === true) return false;
  if (!Array.isArray(prev.items) || !Array.isArray(next.items) || prev.items === next.items) return false;
  if (!chatContinues(prev.items, next.items)) return false;
  // what a step adds is at the end: look back from there, as far as the last row that was there before
  const known = new Set<string>();
  for (const item of prev.items) if (typeof item === "object" && item !== null) known.add(item.id);
  for (let i = next.items.length - 1; i >= 0; i--) {
    const item = next.items[i];
    if (typeof item !== "object" || item === null) continue;
    if (known.has(item.id)) return false;
    if (item.kind === "message" && item.from === "user" && item.turn !== undefined) return true;
  }
  return false;
}

/**
 * Pure helper: whether the reader answered the last question that waited on them, in the step from one state to the
 * next: a question that was open has their answer on record (a choice, a form, a page they agreed to open, a "no",
 * their own Dismiss), and nothing waits on them any more. False while another question is still open, for a question
 * that was taken from them (the agent withdrew it, Stop or the end of the turn cancelled it), the first time (`prev`
 * null), while history is replayed, and when another transcript stands in place of the last one.
 */
export function chatAnswered(prev: ChatState | null | undefined, next: ChatState): boolean {
  if (!prev || prev === next || next.loading === true || prev.loading === true) return false;
  if (!Array.isArray(prev.items) || !Array.isArray(next.items) || prev.items === next.items) return false;
  if (chatSummary(prev).questions === 0 || chatSummary(next).questions > 0) return false;
  if (!chatContinues(prev.items, next.items)) return false;
  const waited = new Set<string>();
  for (const item of prev.items)
    if (typeof item === "object" && item !== null && isOpenQuestion(item)) waited.add(item.id);
  for (const item of next.items) {
    if (typeof item !== "object" || item === null || item.kind !== "question" || !waited.has(item.id)) continue;
    if (typeof item.answer === "object" && item.answer !== null) return true;
  }
  return false;
}

/**
 * Keep the transcript where the reader expects it, for each new state. Call it after the transcript is drawn, with
 * the state before it (null the first time) and whether the reader is at the end (`pinned`, from the scroller's
 * `onPinnedChange`). When the reader sent a message in that step (`chatSent`), or answered the last question that
 * waited on them (`chatAnswered`), the transcript goes to its end and follows again, wherever they had scrolled to:
 * what they sent, and what the agent does with their answer, is what they look for. Otherwise a question that opened
 * is kept in front of a reader who is following (`followQuestion`).
 */
export function followChat(
  scroller: HTMLElement | null,
  prev: ChatState | null | undefined,
  next: ChatState,
  pinned: boolean,
): void {
  if (!scroller) return;
  if (chatSent(prev, next) || chatAnswered(prev, next)) return scrollToEnd(scroller);
  followQuestion(scroller, prev, next, pinned);
}

/* ── a store, as a view reads it ── */

/** Anything a chat is read from: `createChat()`, `createAcpChat()`, or a store of your own with these two methods. */
export interface ChatSource<T = ChatState> {
  /** The current state: the same object until something changes. */
  get(): T;
  /** Calls `listener` after every change. Returns the unsubscribe function. */
  subscribe(listener: (state: T) => void): () => void;
}

/** How long a change waits to be shown while the page is hidden, where no frame comes (ms). */
export const HIDDEN_FRAME_MS = 100;
/** How long it waits where there are no frames at all (ms). */
const NO_FRAME_MS = 16;

/**
 * A store as a view should read it: however often the store changes, what `get` returns changes at most once per
 * animation frame, and `subscribe` is told then. A transcript that takes a hundred pieces of text a second is drawn
 * sixty times, and the state shown last is always the store's last. While the page is hidden no frame comes, so a
 * timer (`HIDDEN_FRAME_MS`) takes its place. The shells' bindings (`useChat`, `chatState`) are this plus their
 * framework's way to subscribe.
 *
 * It listens to the store only while something is subscribed to it: with nobody subscribed `get` is the store's own
 * state, and after the last unsubscribe no listener, frame or timer is left. A store that calls its listener from
 * inside `subscribe` is fine.
 */
export function chatFrames<T>(store: ChatSource<T>): ChatSource<T> {
  const listeners = new Set<{ tell: (state: T) => void }>();
  /** What the subscribers have been shown. Only meaningful while there are any. */
  let shown: T;
  let off: (() => void) | undefined;
  let frame: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const page = typeof document === "undefined" ? undefined : document;

  const flush = () => {
    frame = timer = undefined;
    const next = store.get();
    if (next === shown) return;
    shown = next;
    // a listener may leave, or take another one with it, while this goes round
    for (const listener of [...listeners]) if (listeners.has(listener)) listener.tell(next);
  };
  const schedule = () => {
    if (frame !== undefined || timer !== undefined || listeners.size === 0) return;
    const hidden = page?.hidden === true;
    if (!hidden && typeof requestAnimationFrame === "function") frame = requestAnimationFrame(flush);
    else timer = setTimeout(flush, hidden ? HIDDEN_FRAME_MS : NO_FRAME_MS);
  };
  const cancel = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    if (timer !== undefined) clearTimeout(timer);
    frame = timer = undefined;
  };
  // a page that goes out of sight gets no more frames: what was waiting for one waits for the clock instead
  const sight = () => {
    if (frame === undefined || page?.hidden !== true) return;
    cancel();
    schedule();
  };

  return {
    get: () => (listeners.size > 0 ? shown : store.get()),
    subscribe(tell) {
      const listener = { tell };
      if (listeners.size === 0) {
        shown = store.get();
        listeners.add(listener);
        page?.addEventListener("visibilitychange", sight);
        off = store.subscribe(schedule);
        // the store may have moved on while it was being subscribed to
        if (store.get() !== shown) schedule();
      } else listeners.add(listener);
      return () => {
        if (!listeners.delete(listener) || listeners.size > 0) return;
        cancel();
        page?.removeEventListener("visibilitychange", sight);
        off?.();
        off = undefined;
      };
    },
  };
}

/* ── what is said aloud ── */

export interface ChatAnnouncement {
  text: string;
  /** `assertive` interrupts what is being read: a question, a failure. */
  level: "polite" | "assertive";
}

const SENTENCE_MAX = 160;
/** Someone else's words at a length that can be listened to. */
const brief = (words: string): string => cut(words, SENTENCE_MAX);
/** What a question, a tool or a notice is called when it is said aloud. */
const named = (value: unknown, fallback: string): string => brief(line(value)) || fallback;
const flat = (node: VChild): string => (typeof node === "string" ? node : node.children.map(flat).join(""));
/** The first paragraph, heading or list entry in drawn prose. */
function firstProse(node: VChild): string | null {
  if (typeof node === "string") return null;
  if (/^(p|li|h[1-6])$/.test(node.tag)) return flat(node);
  for (const child of node.children) {
    const found = firstProse(child);
    if (found !== null && found.trim() !== "") return found;
  }
  return null;
}
/** The first sentence of what the agent last said to the reader, as plain text of a length that can be listened to. */
function lastReply(items: ChatItem[]): string {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (typeof item !== "object" || item === null || item.kind !== "message") continue;
    if (item.from === "user") return "";
    if (item.parentId !== undefined || item.dropped === true || !Array.isArray(item.parts)) continue;
    const written = item.parts.map((p) => (p?.type === "text" && typeof p.text === "string" ? p.text : "")).join("");
    if (written.trim() === "") continue;
    // through the same reader as the transcript, so what is said is what is shown, without the markup
    const prose = line(firstProse(markdown({ text: written })) ?? "");
    const end = /[.!?](?=\s|$)/.exec(prose);
    return brief(end ? prose.slice(0, end.index + 1) : prose);
  }
  return "";
}

/** The questions that wait on the reader now, each said as it would have been when it opened. */
const asking = (items: ChatItem[]): ChatAnnouncement[] =>
  items
    .filter((item) => typeof item === "object" && item !== null && isOpenQuestion(item))
    .map((item) => ({ text: `Agent asks: ${named(item.title, "Question")}`, level: "assertive" as const }));

/**
 * Pure helper: what to say aloud for the step from one state to the next. A question that opened ("Agent asks: …",
 * assertive, one message each), a question the agent withdrew or that was cancelled under the reader, a page that
 * reported back, tools that failed (together, in one message), a notice (a turn that stopped early or failed), and a
 * turn that finished: "Agent finished." and the first sentence of its reply. Nothing for text as it arrives, for a
 * tool starting, for the plan, or for what the reader did themselves; nothing on the first state. While history is
 * replayed nothing is said, and when the replay ends, or another transcript stands in place of the last one
 * (`chatContinues`), only the questions still open are. Agent-supplied words have direction marks written out and
 * are cut to a length that can be listened to.
 */
export function chatAnnouncements(prev: ChatState | null | undefined, next: ChatState): ChatAnnouncement[] {
  if (!prev || prev === next || next.loading === true) return [];
  if (!Array.isArray(prev.items) || !Array.isArray(next.items)) return [];
  // The replay is over. What it brought is history, except a question that is still open: that one waits on the
  // reader now, and was not said while it was replayed.
  if (prev.loading === true) return asking(next.items);
  if (prev.items === next.items && prev.turn === next.turn) return [];
  // another transcript altogether (the chat was reset, another session loaded): nothing in it just happened
  if (next.seq < prev.seq || !chatContinues(prev.items, next.items)) return asking(next.items);
  const before = new Map<string, ChatItem>();
  for (const item of prev.items) if (typeof item === "object" && item !== null) before.set(item.id, item);

  const out: ChatAnnouncement[] = [];
  const failed: string[] = [];
  let noticed = false;
  // a turn that began and ended since the last state was read (a shell reads once a frame) has finished all the same
  let began = false;
  for (const item of next.items) {
    if (typeof item !== "object" || item === null) continue;
    const was = before.get(item.id);
    if (was === item) continue;
    if (item.kind === "question") {
      const title = named(item.title, "Question");
      const old = was?.kind === "question" ? was : undefined;
      if (!old) {
        if (isOpenQuestion(item)) out.push({ text: `Agent asks: ${title}`, level: "assertive" });
        continue;
      }
      if (old.outcome === item.outcome) continue;
      if (item.outcome === "withdrawn") out.push({ text: `Question withdrawn: ${title}`, level: "polite" });
      // the reader's own Dismiss is on record as their answer: only a question taken away from them is news
      else if (item.outcome === "cancelled" && item.answer?.type !== "cancel")
        out.push({ text: `Question cancelled: ${title}`, level: "polite" });
      else if (old.outcome === "awaiting" && (item.outcome === "answered" || item.outcome === "declined"))
        out.push({ text: `Page finished: ${title}`, level: "polite" });
    } else if (item.kind === "tool") {
      if (item.status === "failed" && !(was?.kind === "tool" && was.status === "failed"))
        failed.push(named(item.title, "Tool call"));
    } else if (item.kind === "notice" && !was) {
      const title = named(item.title, "Notice");
      const detail = brief(line(item.detail));
      noticed = true;
      out.push({
        text: detail === "" ? title : `${title}. ${detail}`,
        level: item.status === "failed" ? "assertive" : "polite",
      });
    } else if (item.kind === "message" && !was && item.from === "user" && typeof item.turn === "number") began = true;
  }
  if (failed.length === 1) out.push({ text: `Tool failed: ${failed[0]}`, level: "polite" });
  else if (failed.length > 1) out.push({ text: `${formatNumber(failed.length)} tools failed`, level: "polite" });
  // a turn that stopped early or failed has left a notice, which has just been said
  if ((prev.turn === "running" || began) && next.turn !== "running" && !noticed) {
    const reply = lastReply(next.items);
    out.push({ text: reply === "" ? "Agent finished." : `Agent finished. ${reply}`, level: "polite" });
  }
  return out;
}

/** How long a message stays in its region (ms): long enough to be read out, short enough not to be found later. */
export const ANNOUNCE_MS = 10_000;

export interface ChatAnnouncer {
  /** Say these, in order. The same text twice is said twice. */
  announce(messages: ChatAnnouncement[]): void;
  cleanup(): void;
}

/**
 * Two visually hidden live regions inside `root`, one polite and one assertive, there from the moment this is
 * called (a region that arrives together with its first message is not read). `announce` adds each message as a new
 * element and takes it out again after `ANNOUNCE_MS`. Give it an empty element of its own (`<div>`) that the shell
 * draws nothing else into; `cleanup` removes the regions.
 */
export function attachAnnouncer(root: HTMLElement): ChatAnnouncer {
  const doc = root.ownerDocument;
  const timers = new Map<Element, ReturnType<typeof setTimeout>>();
  let live = true;
  const region = (level: ChatAnnouncement["level"]) => {
    const el = doc.createElement("div");
    el.className = "sr-only";
    el.setAttribute("data-chat-announcer", level);
    el.setAttribute("aria-live", level);
    // each message is its own: adding one does not read the others again
    el.setAttribute("aria-atomic", "false");
    el.setAttribute("aria-relevant", "additions");
    root.append(el);
    return el;
  };
  const regions = { polite: region("polite"), assertive: region("assertive") };
  return {
    announce(messages) {
      if (!live || !Array.isArray(messages)) return;
      for (const message of messages) {
        if (typeof message?.text !== "string" || message.text.trim() === "") continue;
        const into = message.level === "assertive" ? regions.assertive : regions.polite;
        // a region that was taken out of the page (the shell drew over it) is put back before it is used
        if (into.parentNode !== root) root.append(into);
        const said = doc.createElement("div");
        said.textContent = message.text;
        into.append(said);
        timers.set(
          said,
          setTimeout(() => {
            timers.delete(said);
            said.remove();
          }, ANNOUNCE_MS),
        );
      }
    },
    cleanup() {
      live = false;
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      regions.polite.remove();
      regions.assertive.remove();
    },
  };
}
