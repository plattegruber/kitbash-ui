/**
 * A question the agent asks and waits on: permission to run a tool (pick one of its options), a form to fill in, a
 * page to open in the browser, or something this chat cannot show. `chatQuestion()` draws the card while it is open
 * and the one-line record once it has ended; `attachQuestion()` makes every card inside an element answer. What is
 * answered goes to the app (`onAnswer`): the store decides what it means.
 */
import { cn } from "../cn";
import { buttonClass } from "../ui/button";
import { FIELD, inputClass } from "../ui/field";
import { icon, type IconName } from "../ui/icon";
import { showMarks } from "../ui/marks";
import type { SchemaField } from "../ui/schema-fields";
import { firstInvalid, readSchemaForm, schemaForm } from "../ui/schema-form";
import { statusLamp } from "../ui/status-lamp";
import { h, type VNode } from "../vnode";
import type {
  ChatAnswer,
  ChatAskOption,
  ChatItem,
  ChatOtherOption,
  ChatOutcome,
  ChatQuestion,
  ChatTool,
} from "./chat-model";
import { TOOL_ICON } from "./tool-icon";

/* ── tables ── */

type Intent = ChatAskOption["intent"];

/** The icon that leads an option. A neutral one has none: a gap keeps the words of a stack in line. */
const INTENT_ICON: Record<Intent, IconName | null> = { allow: "check", reject: "close", neutral: null };

interface Mark {
  word: string;
  icon: IconName;
}

/** How a settled permission reads, by what the chosen option meant. */
const DECIDED: Record<Intent, Mark> = {
  allow: { word: "Allowed", icon: "check" },
  reject: { word: "Rejected", icon: "close" },
  neutral: { word: "Answered", icon: "check" },
};

/** How any other ended question reads. */
const ENDED: Record<Exclude<ChatOutcome, "awaiting">, Mark> = {
  answered: { word: "Answered", icon: "check" },
  declined: { word: "Skipped", icon: "minus" },
  cancelled: { word: "Cancelled", icon: "minus" },
  withdrawn: { word: "Withdrawn", icon: "minus" },
};
/** A form with nothing to fill in is a plain yes or no. */
const CONFIRMED: Mark = { word: "Confirmed", icon: "check" };
const REFUSED: Mark = { word: "Declined", icon: "minus" };
const OPENED: Mark = { word: "Opened", icon: "check" };

/** What a question that cannot be read is told as. */
const UNREADABLE = "This question cannot be shown here.";
const NO_PAGE = "This link cannot be opened from here.";
/** The only addresses a card offers to open, and its controller opens: pages. */
const OPENS: Record<string, true> = { "http:": true, "https:": true };

/* ── classes ── */

/** The one plate in the transcript: a question that waits on the reader. */
const CARD_OPEN = "relative rounded-sm border border-edge bg-surface py-3 pr-3 pl-4 shadow-plate";
/** A page that was opened waits on the page, not on the reader: a quiet frame, its words where the plate had them. */
const CARD_QUIET = "rounded-sm border border-line bg-surface py-3 pr-3 pl-4";
/** Inside a tool's block the block is the frame: the question is a section under a hairline. */
const CARD_IN_TOOL = "border-t border-line p-3";
const RECORD_IN_TOOL = "border-t border-line px-3 py-2";
const EDGE = "absolute inset-y-0 left-0 w-1 bg-current text-warn";
/** Agent text: kept whole, with its line breaks, and broken rather than let out of the card. */
const WORDS = "wrap-anywhere whitespace-pre-wrap";
/** An action with a fixed, short name. 44 px tall where the pointer is a finger. */
const TARGET = "shrink-0 pointer-coarse:min-h-11";
/** An action named by the agent: as tall as its words need, never clipped. */
const WRAPPING =
  "h-auto min-h-9 max-w-full items-start justify-start py-1.75 text-left whitespace-normal pointer-coarse:min-h-11 pointer-coarse:py-2.75";

/** The mark on a recommended option: a small stamp in the button's own ink, so it reads on a primary one too. */
const RECOMMENDED = "label mt-0.5 shrink-0 rounded-xs border border-current px-1 py-px text-[10px] leading-3";
/** The line of consequence under an option. */
const OPTION_DETAIL = "pl-2 text-xs leading-5 text-ink-2";

/* ── small tools ── */

/** Words from the agent, as the card shows them: a mark that would reorder the letters is written out, not obeyed. */
const words = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? showMarks(value) : undefined;
const list = <T>(value: T[] | undefined): T[] => (Array.isArray(value) ? value.filter(Boolean) : []);
const isRecord = <T extends object>(value: T | undefined | null): value is T =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const intentOf = (option: ChatAskOption | undefined): Intent =>
  option && Object.hasOwn(INTENT_ICON, option.intent) ? option.intent : "neutral";

/**
 * The option that moves the work forward, if a card has one: the one marked `recommended` (the first such), else the
 * first option, unless it rejects or is remembered ("always"). Order is the agent's and may lead with either; then
 * no option is primary and order alone carries the agent's default. Returns the option's id, or null.
 */
export function primaryOption(options: ChatAskOption[]): string | null {
  const all = Array.isArray(options) ? options.filter(Boolean) : [];
  const recommended = all.find((option) => option.recommended === true && typeof option.id === "string");
  if (recommended) return recommended.id;
  const first = all[0];
  if (!first || typeof first.id !== "string") return null;
  return intentOf(first) !== "reject" && first.lasting !== true ? first.id : null;
}

/** The key under which the text box of an answer in words reports its mistake, in `errors` and `onEdit`. */
export const OTHER_ANSWER_KEY = "other";
/** What an answer in words that is blank is told. */
export const OTHER_EMPTY = "Write an answer, or choose one of the options.";

/** The question with this id among a transcript's items: what `attachQuestion` asks its `question` handler for. */
export function findQuestion(items: ChatItem[], id: string): ChatQuestion | undefined {
  if (!Array.isArray(items)) return undefined;
  for (const item of items) if (item?.kind === "question" && item.id === id) return item;
  return undefined;
}

/**
 * An address in three pieces, the middle one its host, so the host can be set apart. What stands before an `@` is a
 * name to sign in with, often written to look like a host: it is not the middle piece. Null when the host is not
 * where an address keeps it.
 */
function aroundHost(url: string, host: string): [string, string, string] | null {
  const scheme = url.indexOf("://");
  if (scheme < 0 || host === "") return null;
  const from = scheme + 3;
  let end = url.length;
  for (const stop of "/?#") {
    const at = url.indexOf(stop, from);
    if (at >= 0 && at < end) end = at;
  }
  const at = url.lastIndexOf("@", end - 1);
  const start = at >= from ? at + 1 : from;
  if (url.slice(start, end).toLowerCase() !== host.toLowerCase()) return null;
  return [url.slice(0, start), url.slice(start, end), url.slice(end)];
}

/** Marks that turn the order of letters around, or cannot be seen: in an address they could dress one host as another. */
const UNSEEN = /[\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
/** A piece of an address as it is shown: such marks are written out the way the address is sent. */
const written = (piece: string) => piece.replace(UNSEEN, (mark) => encodeURIComponent(mark));

/**
 * A page's address as a browser reads it, or null: nothing but http and https is a page, whatever a question or a
 * card carries. Its `host` is where the page is, read from the address itself.
 */
function pageOf(address: unknown): URL | null {
  if (typeof address !== "string") return null;
  try {
    const page = new URL(address);
    return Object.hasOwn(OPENS, page.protocol) ? page : null;
  } catch {
    return null;
  }
}

/* ── pieces ── */

interface ActionProps {
  key: string;
  label: string;
  variant: "primary" | "secondary" | "ghost";
  /** `data-*` and `type`: what the controller reads. */
  attrs: Record<string, string>;
  icon?: IconName | null;
  /** The name is the agent's: let it wrap. */
  wrap?: boolean;
  class?: string;
  /** Said after the name, for screen readers only. */
  note?: string;
  trailing?: IconName;
  /** Marked "Recommended", in words that are part of its name. */
  recommended?: boolean;
}

function action({
  key,
  label,
  variant,
  attrs,
  icon: name,
  wrap,
  class: className,
  note,
  trailing,
  recommended,
}: ActionProps) {
  const lead =
    name === null
      ? h("span", { key: "gap", "aria-hidden": "true", class: "size-3 shrink-0" })
      : name !== undefined && { ...icon({ name, class: wrap ? "mt-1" : undefined }), key: "icon" };
  return h(
    "button",
    { key, type: "button", ...attrs, class: buttonClass({ variant, class: cn(wrap ? WRAPPING : TARGET, className) }) },
    lead,
    wrap ? h("span", { key: "name", class: "min-w-0 flex-1 wrap-anywhere" }, label) : label,
    recommended === true &&
      h(
        "span",
        { key: "recommended", "data-part": "recommended", class: RECOMMENDED },
        // read as part of the name, after a pause: "Drop them, recommended"
        h("span", { class: "sr-only" }, ", "),
        "Recommended",
      ),
    trailing !== undefined && { ...icon({ name: trailing, class: "mt-1" }), key: "trailing" },
    note !== undefined && h("span", { key: "note", class: "sr-only" }, note),
  );
}

/** The address of a page, to be read and selected, never pressed: the host stands out, because it is where you go. */
function address(url: string, host: string): VNode {
  const pieces = aroundHost(url, host);
  return h(
    "p",
    { key: "url", "data-part": "url", class: "num mt-2 text-xs leading-5 break-all text-ink-3 select-text" },
    pieces
      ? [
          written(pieces[0]),
          h("span", { "data-part": "value", class: "font-medium text-ink" }, written(pieces[1])),
          written(pieces[2]),
        ]
      : written(url),
  );
}

/** The tool a question is about, when the card does not stand under that tool's own row. */
function about(tool: ChatTool, title: string): VNode | false {
  const named = words(tool.title);
  if (named === undefined || tool.parentId === undefined || named.trim() === title.trim()) return false;
  const kind = typeof tool.toolKind === "string" ? tool.toolKind : "other";
  return h(
    "p",
    { key: "tool", "data-part": "tool", class: "flex min-w-0 items-start gap-2 text-xs leading-5 text-ink-2" },
    Object.hasOwn(TOOL_ICON, kind) && icon({ name: TOOL_ICON[kind], class: "mt-1 text-ink-3" }),
    h("span", { class: cn("min-w-0", WORDS, kind === "execute" && "num") }, named),
  );
}

/**
 * The answer in words under the options: a labelled text box and its own send button, in a form the controller reads.
 * Enter sends it. Its mistake (a blank answer) is drawn under it and describes it.
 */
function otherAnswer(other: ChatOtherOption, base: string, errors: Record<string, string> | undefined): VNode {
  const label = words(other.label) ?? "Other";
  const found: unknown = errors && Object.hasOwn(errors, OTHER_ANSWER_KEY) ? errors[OTHER_ANSWER_KEY] : undefined;
  const error = typeof found === "string" && found !== "" ? found : undefined;
  const controlId = `${base}-text`;
  const errorId = `${base}-error`;
  return h(
    "form",
    {
      key: "other",
      "data-question-form": "",
      "data-part": "other",
      novalidate: true,
      class: cn(FIELD.root(), "mt-3"),
    },
    h("label", { key: "label", for: controlId, "data-part": "label", class: FIELD.label }, label),
    h(
      "div",
      // the button goes under the box when the box would be left too narrow to show what it asks for
      { key: "row", class: "flex min-w-0 flex-wrap items-start gap-2" },
      h("input", {
        key: "text",
        type: "text",
        id: controlId,
        name: controlId,
        "data-other": "",
        autocomplete: "off",
        placeholder: words(other.placeholder),
        "aria-invalid": error ? "true" : undefined,
        "aria-describedby": error ? errorId : undefined,
        class: inputClass({ invalid: !!error, class: "min-w-0 flex-1 basis-48 pointer-coarse:min-h-11" }),
      }),
      h(
        "button",
        { key: "submit", type: "submit", class: buttonClass({ variant: "secondary", class: TARGET }) },
        "Send answer",
      ),
    ),
    error !== undefined && h("p", { key: "error", id: errorId, "data-part": "error", class: FIELD.error }, error),
  );
}

/* ── the card ── */

export interface ChatQuestionProps {
  question: ChatQuestion;
  /** A base unique in the page. The card's ids are made of it and the question's id, so each question has its own. */
  idPrefix: string;
  /** The one card that may hold the view's primary button: in a thread, the oldest open question. */
  primary?: boolean;
  /** Messages by field key, as `onInvalid` reported them for this question: drawn under the fields of its form. */
  errors?: Record<string, string>;
  /** The tool the question is about, when the card stands in a tool's block: it then has no frame of its own. */
  tool?: ChatTool;
  class?: string;
}

/**
 * The `ChatQuestion` component's props: the card's, less what the component keeps itself (its ids and the form's
 * mistakes), and the handlers that make it answer.
 */
export interface ChatQuestionOptions extends Omit<ChatQuestionProps, "idPrefix" | "errors"> {
  /** The reader answered. Hand it to the store (`chat.answer(id, answer)`); the card changes when `question` does. */
  onAnswer: (questionId: string, answer: ChatAnswer) => void;
  /** Opens a question's page for the reader, in place of a new window. Throw or reject: not opened. */
  onOpen?: (href: string) => void | Promise<void>;
}

/** The id of a card's title: what names the card and its form. */
const titleId = (idPrefix: string, id: string) => `${idPrefix}-${id}-title`;

/** The one line a question leaves behind: what happened, to what, and what was chosen. */
function record(question: ChatQuestion, title: string, inTool: boolean, className: string | undefined): VNode {
  const { ask, outcome, answer } = question;
  const ended: Record<string, Mark> = ENDED;
  // an outcome this table does not know (a state written by something newer) still ended the question
  let mark = outcome !== undefined && Object.hasOwn(ended, outcome) ? ended[outcome] : ENDED.cancelled;
  if (outcome === "answered" && ask?.type === "options" && answer?.type === "option")
    mark = DECIDED[intentOf(list(ask.options).find((option) => option.id === answer.optionId))];
  else if (ask?.type === "form" && list(ask.fields).length === 0)
    mark = outcome === "answered" ? CONFIRMED : outcome === "declined" ? REFUSED : mark;
  else if (outcome === "answered" && ask?.type === "url") mark = OPENED;
  const chosen = words(question.answerLabel);
  return h(
    "section",
    {
      "data-question": question.id,
      "data-status": question.status,
      "data-outcome": outcome,
      class: cn("min-w-0", inTool && RECORD_IN_TOOL, className),
    },
    h(
      "p",
      {
        key: "outcome",
        "data-part": "outcome",
        // focus is sent here when the control that held it is gone
        tabindex: -1,
        class: "flex min-w-0 items-start gap-2 rounded-xs text-sm leading-5 outline-none focus-visible:focus-ring",
      },
      icon({ name: mark.icon, class: "mt-1 text-ink-2" }),
      h(
        "span",
        { class: "flex min-w-0 flex-1 flex-wrap gap-x-2" },
        h("span", { key: "label", "data-part": "label", class: "label shrink-0 leading-5 text-ink-2" }, mark.word),
        h("span", { key: "title", "data-part": "title", class: "max-w-full min-w-0 truncate text-ink-2" }, title),
        chosen !== undefined &&
          h("span", { key: "value", "data-part": "value", class: "min-w-0 wrap-anywhere text-ink" }, chosen),
      ),
    ),
  );
}

/**
 * One question. While it is open it is a card: "Needs you", the title, the detail, and the controls of its ask.
 * Options are a stack of buttons in the agent's order, each as tall as its words; a form is its fields with "Send
 * answer" and "Skip" (with no fields: "Confirm" and "Decline"); a page shows its whole address, a button that opens
 * it, and after that waits quietly with "Open again" and "Dismiss"; anything else can only be dismissed. Once it has
 * ended it is one line: what happened and what was chosen. The element is the same `<section data-question>`
 * throughout, so give it a `key` and it stays in place. Nothing in it moves.
 *
 * The host a page card names, on its button and in its address, is read from the address itself (`ask.host` is
 * not used), and an address a browser cannot read as http or https is never offered.
 *
 * Hooks for `attachQuestion`: `data-answer-option`, `data-answer-action` (with `data-href` for a page) and
 * `form[data-question-form]`. With `tool`, the card is a section of that tool's block (pass it as
 * `chatTool(…, { questions })`).
 */
export function chatQuestion({
  question,
  idPrefix,
  primary,
  errors,
  tool,
  class: className,
}: ChatQuestionProps): VNode {
  const { id, outcome } = question;
  const ask = question.ask && typeof question.ask === "object" ? question.ask : undefined;
  const title = words(question.title) ?? "The agent asks for your input";
  const inTool = tool !== undefined;
  // only a page that was opened still has something to press once it has an outcome
  const page = ask?.type === "url" && pageOf(ask.url) ? ask : undefined;
  const waiting = outcome === "awaiting" && page !== undefined;
  // what the card names is where its button goes: the host of the address itself, not one that came beside it
  const host = pageOf(page?.url)?.host ?? "";
  if (outcome !== undefined && !waiting) return record(question, title, inTool, className);

  const labelledBy = titleId(idPrefix, id);
  const lead = primary === true ? "primary" : "secondary";
  const detail = words(question.detail);
  const body: (VNode | false)[] = [];
  const actions = (children: (VNode | false)[], stacked = false) =>
    h(
      "div",
      {
        key: "actions",
        "data-part": "actions",
        class: stacked ? "mt-3 flex min-w-0 flex-col gap-2" : "mt-3 flex min-w-0 flex-wrap items-start gap-2",
      },
      children,
    );
  const dismiss = action({
    key: "cancel",
    label: "Dismiss",
    variant: "secondary",
    attrs: { "data-answer-action": "cancel" },
  });

  if (waiting) {
    body.push(
      address(page.url, host),
      actions([
        action({
          key: "open",
          label: "Open again",
          variant: "secondary",
          icon: "external",
          attrs: { "data-answer-action": "open", "data-href": page.url },
        }),
        action({ key: "cancel", label: "Dismiss", variant: "ghost", attrs: { "data-answer-action": "cancel" } }),
      ]),
    );
  } else if (ask?.type === "options") {
    const options = list(ask.options);
    const pick = primary === true ? primaryOption(options) : null;
    // one button is primary: the first that carries the id, if ids repeat
    const leadAt = pick === null ? -1 : options.findIndex((option) => option.id === pick);
    // a stack where no option has an icon needs no room for one
    const marked = options.some((option) => INTENT_ICON[intentOf(option)] !== null);
    // with a line of consequence under any option, each option is a row: its button, then its line
    const rows = options.some((option) => words(option.detail) !== undefined);
    const other = isRecord(ask.other) ? ask.other : undefined;
    const button = (option: ChatAskOption, n: number, describedBy?: string) =>
      action({
        // ids are the agent's: the place in the list keeps two that are alike apart
        key: rows ? "button" : `${n}:${option.id}`,
        label: words(option.label) ?? String(option.id),
        variant: n === leadAt ? "primary" : "secondary",
        icon: INTENT_ICON[intentOf(option)] ?? (marked ? null : undefined),
        wrap: true,
        class: "w-full",
        attrs: {
          "data-answer-option": String(option.id),
          ...(describedBy !== undefined && { "aria-describedby": describedBy }),
        },
        ...(option.lasting === true && { trailing: "refresh" as const, note: " (remembered)" }),
        recommended: option.recommended === true,
      });
    body.push(
      options.length === 0 && !other
        ? actions([dismiss])
        : actions(
            options.map((option, n) => {
              const detail = rows ? words(option.detail) : undefined;
              if (!rows) return button(option, n);
              const lineId = detail === undefined ? undefined : `${idPrefix}-${id}-o${n}`;
              return h(
                "div",
                { key: `${n}:${option.id}`, "data-part": "option", class: "flex min-w-0 flex-col gap-1" },
                button(option, n, lineId),
                detail !== undefined &&
                  h("p", { key: "detail", id: lineId, "data-part": "detail", class: cn(OPTION_DETAIL, WORDS) }, detail),
              );
            }),
            true,
          ),
      other !== undefined && otherAnswer(other, `${idPrefix}-${id}-other`, errors),
    );
  } else if (ask?.type === "form") {
    const fields = list(ask.fields);
    const plain = fields.length === 0;
    // a field that must be answered and cannot be shown: there is nothing to send
    const stuck = fields.some((field) => field.type === "unsupported" && field.required);
    // A lone field named by the question itself (an agent that sends no title asks this way): the card's title is
    // its label on the page, so the form names it for screen readers only.
    const only = fields.length === 1 && fields[0].type !== "unsupported" ? fields[0] : undefined;
    const shown = only && words(only.label)?.trim() === title.trim() ? [{ ...only, label: only.key }] : fields;
    body.push(
      h(
        "form",
        {
          key: "form",
          "data-question-form": "",
          // the controller checks every rule itself; the browser's own check would stop `submit` from reaching it
          novalidate: true,
          // No name of its own: a named form is a landmark, and a transcript would fill with landmarks, two of them
          // alike whenever two questions share a title. The card around it is the group that carries the name.
          // the actions stand as far from the last field as the fields stand from each other
          class: cn("flex min-w-0 flex-col", !plain && "mt-3 gap-1"),
        },
        !plain && {
          ...schemaForm({ fields: shown, errors, idPrefix: `${idPrefix}-${id}-f`, label: title }),
          key: "fields",
        },
        actions([
          !stuck &&
            h(
              "button",
              { key: "submit", type: "submit", class: buttonClass({ variant: lead, class: TARGET }) },
              plain ? "Confirm" : "Send answer",
            ),
          action({
            key: "decline",
            label: plain ? "Decline" : "Skip",
            variant: stuck ? "secondary" : "ghost",
            attrs: { "data-answer-action": "decline" },
          }),
        ]),
      ),
    );
  } else if (page) {
    body.push(
      address(page.url, host),
      actions([
        action({
          key: "accept",
          label: `Open ${host} in your browser`,
          variant: lead,
          icon: "external",
          wrap: true,
          attrs: { "data-answer-action": "accept", "data-href": page.url },
        }),
        action({ key: "decline", label: "Not now", variant: "ghost", attrs: { "data-answer-action": "decline" } }),
      ]),
    );
  } else {
    const reason = ask?.type === "url" ? NO_PAGE : (ask?.type === "unsupported" && words(ask.reason)) || UNREADABLE;
    body.push(
      h("p", { key: "reason", "data-part": "reason", class: cn("mt-1 text-sm leading-6 text-ink-2", WORDS) }, reason),
      actions([dismiss]),
    );
  }

  const command = tool !== undefined && tool.toolKind === "execute" && words(tool.title)?.trim() === title.trim();
  return h(
    "section",
    {
      role: "group",
      "aria-labelledby": labelledBy,
      "data-question": id,
      "data-status": question.status,
      "data-outcome": outcome,
      class: cn("min-w-0", inTool ? CARD_IN_TOOL : waiting ? CARD_QUIET : CARD_OPEN, className),
    },
    !inTool && !waiting && h("span", { key: "edge", "aria-hidden": "true", class: EDGE }),
    h(
      "div",
      { key: "head", class: "flex min-w-0 flex-col gap-1" },
      waiting
        ? { ...statusLamp({ status: "queued", label: "Waiting for the page", size: "sm" }), key: "lamp" }
        : { ...statusLamp({ status: "blocked", label: "Needs you", size: "sm" }), key: "lamp" },
      tool !== undefined && about(tool, title),
      h(
        "p",
        {
          key: "title",
          id: labelledBy,
          "data-part": "title",
          // a command keeps the mono face it has in the tool's row: it is read character by character
          class: cn("text-sm leading-5 font-medium text-ink", WORDS, command && "num"),
        },
        title,
      ),
      detail !== undefined &&
        h("p", { key: "detail", "data-part": "detail", class: cn("text-sm leading-6 text-ink-2", WORDS) }, detail),
    ),
    body,
  );
}

/* ── the guard against answers nobody meant ── */

/** How long after an answer, or after a question's controls appeared, a press is taken for an accident (ms). */
export const ANSWER_GUARD_MS = 400;

/** The part of a click or key event the guard reads. */
export interface AnswerEvent {
  /** A click's count: 2 for the second click of a double click. */
  detail?: number;
  /** A key held down. */
  repeat?: boolean;
}

export interface AnswerGuardState {
  /** The time of the press (ms). */
  now: number;
  /** When an answer was last reported or a question's controls last appeared, on the same clock; null: never. */
  changed: number | null;
}

/**
 * Pure helper: whether a press on an answer control should be dropped. A second click of a double click, a held
 * key, and anything within `ANSWER_GUARD_MS` of the last change are accidents: after an answer the next question
 * moves up under the pointer, and a question that has just appeared has not been read.
 */
export function shouldIgnoreAnswer(event: AnswerEvent, state: AnswerGuardState): boolean {
  if ((event.detail ?? 0) > 1 || event.repeat === true) return true;
  if (state.changed === null) return false;
  const since = state.now - state.changed;
  // a clock that went backwards says nothing about how long ago it was
  return since >= 0 && since < ANSWER_GUARD_MS;
}

export interface AnswerGuard {
  /** An answer was reported, or controls appeared: presses are dropped for a moment. */
  touch(): void;
  /** Whether this press should be dropped. */
  ignore(event: AnswerEvent): boolean;
}

/** The guard's memory: when things last changed. `now` is the clock (default `Date.now`). */
export function createAnswerGuard(now: () => number = Date.now): AnswerGuard {
  let changed: number | null = null;
  return {
    touch: () => void (changed = now()),
    ignore: (event) => shouldIgnoreAnswer(event, { now: now(), changed }),
  };
}

/* ── the controller ── */

export interface QuestionHandlers {
  /** The reader answered. Hand it to the store (`chat.answer(id, answer)`); the card changes when the state does. */
  onAnswer(questionId: string, answer: ChatAnswer): void;
  /** The question a card shows, by id: a form is read against its fields. `findQuestion(items, id)` in a thread. */
  question(questionId: string): ChatQuestion | undefined;
  /** A form was sent with mistakes in it: messages by field key, to pass back as the card's `errors`. */
  onInvalid?(questionId: string, errors: Record<string, string>): void;
  /** Opens a page for the reader, in place of `window.open` (a webview has its own way). Throw or reject: not opened. */
  onOpen?(href: string): void | Promise<void>;
}

const CONTROLS = "[data-question], [data-answer-option], [data-answer-action], [data-question-form]";
/** Presses a controller has already taken, so one further out (a page-wide one around a shell's own) leaves them. */
const taken = new WeakSet<Event>();

/**
 * Make every question card inside `root` answer, including cards drawn later (one call serves a transcript).
 *
 * - a press on an option reports `{ type: "option", optionId }`; on "Skip", "Not now", "Decline": `decline`; on
 *   "Dismiss": `cancel`
 * - sending a form reads it (`readSchemaForm`, against `question(id)`'s fields): sound, it reports `{ type: "form",
 *   values }`; otherwise `onInvalid(id, errors)` and, two frames later (so the messages are drawn), focus goes to the
 *   first control with a mistake. The browser's own validation is not used
 * - sending an answer in words (an options ask with `other`) reports `{ type: "text", text }`, trimmed; blank, it
 *   reports `onInvalid(id, { other: … })` (`OTHER_ANSWER_KEY`) and focus goes back to the box
 * - "Open … in your browser" opens the page first (`onOpen`, else a new window) and reports `accept` only once that
 *   has not failed; "Open again" only opens
 * - presses nobody meant are dropped: the second click of a double click, a held Enter, and anything within 400 ms
 *   of an answer, of a card appearing, or of a card's controls going away (`shouldIgnoreAnswer`)
 *
 * Handlers are read when they are needed, so the object may change. Returns a cleanup function.
 */
export function attachQuestion(root: HTMLElement, on: QuestionHandlers): () => void {
  const guard = createAnswerGuard();
  const frames = new Set<number>();
  /** The pages being opened, by question: a question answered some other way meanwhile is no longer in it. */
  const opening = new Map<string, object>();
  let live = true;

  const hasFrames = typeof requestAnimationFrame === "function";
  const frame = (fn: () => void) => {
    const handle: number = hasFrames ? requestAnimationFrame(run) : (setTimeout(run, 16) as unknown as number);
    function run() {
      frames.delete(handle);
      fn();
    }
    frames.add(handle);
  };

  const cardOf = (el: Element) => el.closest<HTMLElement>("[data-question]");
  const answer = (id: string, given: ChatAnswer) => {
    guard.touch();
    // whatever page is still being opened for this question, the answer has been given
    opening.delete(id);
    on.onAnswer(id, given);
  };

  /** Opens a page, then tells what to do next: nothing, when it could not be opened or the controller is gone. */
  const open = (id: string, href: string, then?: () => void) => {
    if (opening.has(id)) return;
    const mine = {};
    opening.set(id, mine);
    const done = (opened: boolean) => {
      // "Not now" was pressed while the page was opening: that answer stands, and it is the only one
      if (opening.get(id) !== mine) return;
      opening.delete(id);
      if (opened && live) then?.();
    };
    let result: void | Promise<void> = undefined;
    try {
      if (on.onOpen) result = on.onOpen(href);
      else window.open(href, "_blank", "noopener,noreferrer");
    } catch {
      return done(false);
    }
    if (result && typeof result.then === "function")
      result.then(
        () => done(true),
        () => done(false),
      );
    else done(true);
  };

  const click = (e: MouseEvent) => {
    if (taken.has(e) || !(e.target instanceof Element)) return;
    const control = e.target.closest<HTMLElement>("[data-answer-option], [data-answer-action], [type=submit]");
    const card = control && cardOf(control);
    if (!control || !card) return;
    taken.add(e);
    const id = card.dataset.question!;
    // cancelling the click is what stops a submit button from going on to send its form
    if (control.matches(":disabled, [aria-disabled=true]") || guard.ignore(e)) return e.preventDefault();
    const option = control.getAttribute("data-answer-option");
    if (option !== null) return answer(id, { type: "option", optionId: option });
    const what = control.getAttribute("data-answer-action");
    if (what === "decline" || what === "cancel") return answer(id, { type: what });
    if (what !== "accept" && what !== "open") return;
    const href = control.getAttribute("data-href");
    // nothing but a page is ever opened, whatever a card carries
    if (href === null || pageOf(href) === null) return;
    // "Open again" is no answer: the page was agreed to already
    open(id, href, what === "accept" ? () => answer(id, { type: "accept" }) : undefined);
  };

  const submit = (e: Event) => {
    const form = e.target;
    if (taken.has(e) || !(form instanceof HTMLElement) || !form.matches("form[data-question-form]")) return;
    const card = cardOf(form);
    if (!card) return;
    taken.add(e);
    // the page must never be the one to send it
    e.preventDefault();
    if (guard.ignore({})) return;
    const id = card.dataset.question!;
    const asked = on.question(id);
    // an answer in words, beside the options: anything but blank is an answer
    if (asked?.ask?.type === "options" && form.matches("[data-part=other]")) {
      const box = form.querySelector<HTMLInputElement>("[data-other]");
      const text = box?.value.trim() ?? "";
      if (text !== "") return answer(id, { type: "text", text });
      on.onInvalid?.(id, { [OTHER_ANSWER_KEY]: OTHER_EMPTY });
      frame(() => frame(() => void (live && box?.isConnected && box.focus())));
      return;
    }
    // the fields as the card drew them: a control answers to its field's place among these
    const fields: SchemaField[] | undefined =
      asked?.ask?.type === "form" && Array.isArray(asked.ask.fields) ? list(asked.ask.fields) : undefined;
    if (!fields) return;
    const read = readSchemaForm(form, fields);
    if (read.valid) return answer(id, { type: "form", values: read.values });
    on.onInvalid?.(id, read.errors);
    // two frames: the shell draws the messages first, so the control is read out with what is wrong with it
    frame(() =>
      frame(() => {
        if (live && form.isConnected) firstInvalid(form, fields, read.errors)?.focus();
      }),
    );
  };

  const keydown = (e: KeyboardEvent) => {
    // a held Enter presses a button, or sends a form, again and again; in a text area it is line after line
    if (e.key !== "Enter" || !e.repeat || !(e.target instanceof Element)) return;
    if (e.target.localName !== "textarea" && cardOf(e.target)) e.preventDefault();
  };

  // A card that has just been drawn has not been read: its controls do not answer at once. Nor do the others when
  // a card's controls are taken away (the agent withdrew its question, the turn ended): what stood under them moves
  // up under the pointer, as it does after an answer.
  const holdsControls = (node: Node) =>
    node instanceof Element && (node.matches(CONTROLS) || node.querySelector(CONTROLS) !== null);
  const observer =
    typeof MutationObserver === "undefined"
      ? null
      : new MutationObserver((records) => {
          for (const record of records)
            for (const nodes of [record.addedNodes, record.removedNodes])
              for (const node of nodes) if (holdsControls(node)) return guard.touch();
        });
  observer?.observe(root, { childList: true, subtree: true });
  // nor does one that is drawn together with its controller
  if (holdsControls(root)) guard.touch();

  root.addEventListener("click", click);
  root.addEventListener("submit", submit);
  root.addEventListener("keydown", keydown);
  return () => {
    live = false;
    observer?.disconnect();
    for (const handle of frames) {
      if (hasFrames) cancelAnimationFrame(handle);
      else clearTimeout(handle);
    }
    frames.clear();
    root.removeEventListener("click", click);
    root.removeEventListener("submit", submit);
    root.removeEventListener("keydown", keydown);
  };
}
