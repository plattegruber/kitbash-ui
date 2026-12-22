import type { Status } from "../status";
import type { SchemaField, SchemaValue } from "../ui/schema-fields";

/* ── transcript ── */

export interface ChatTextPart {
  type: "text";
  text: string;
}

export interface ChatImagePart {
  type: "image";
  /** Checked by the edge: something an `<img>` may load. */
  src: string;
  alt?: string;
}

export interface ChatLinkPart {
  type: "link";
  href: string;
  label: string;
  detail?: string;
}

export interface ChatFilePart {
  type: "file";
  name: string;
  /** The file's text, when it was sent along. */
  text?: string;
  mime?: string;
}

/** Content this chat cannot show (audio, something from the future): only a word for it. */
export interface ChatOtherPart {
  type: "other";
  label: string;
}

export type ChatPart = ChatTextPart | ChatImagePart | ChatLinkPart | ChatFilePart | ChatOtherPart;

export interface ChatMessage {
  kind: "message";
  /** Generated (`m12`), unique in the state, never a protocol id. */
  id: string;
  from: "user" | "agent";
  parts: ChatPart[];
  /** Text is still arriving here. At most one item is live at a time. */
  live?: boolean;
  /** Added by `startTurn` before the agent confirmed it. Cleared when that turn ends. */
  local?: boolean;
  /** Not kept in the conversation: the agent refused the turn this belongs to. */
  dropped?: boolean;
  /** The protocol's message id, when the agent sent one. */
  messageId?: string;
  /** The id of the tool this belongs to (a subagent's output). */
  parentId?: string;
  /** The turn this prompt started. Set by `startTurn` only. */
  turn?: number;
}

export interface ChatThought {
  kind: "thought";
  /** Generated (`th13`). */
  id: string;
  text: string;
  live?: boolean;
  dropped?: boolean;
  messageId?: string;
  parentId?: string;
}

export interface ChatToolParts {
  type: "parts";
  parts: ChatPart[];
}

export interface ChatToolDiff {
  type: "diff";
  path: string;
  /** `null` for a file that did not exist. */
  oldText: string | null;
  newText: string;
}

export type ChatToolContent = ChatToolParts | ChatToolDiff;

export interface ChatToolLocation {
  path: string;
  line?: number;
}

export interface ChatTool {
  kind: "tool";
  /** Generated (`t7`). `parentId` and `toolId` of other items point at this, not at `toolCallId`. */
  id: string;
  /** The protocol's id for this call. */
  toolCallId: string;
  title: string;
  /** An open word from the agent: `read`, `edit`, `execute`, … `other`. */
  toolKind: string;
  /** What is shown: `blocked` while this tool or one inside it has an open question, else `reported`. */
  status: Status;
  /** What the agent last said. */
  reported: Status;
  content: ChatToolContent[];
  locations: ChatToolLocation[];
  input?: unknown;
  output?: unknown;
  /** The id of the tool this one runs inside (a subagent's call). */
  parentId?: string;
  /** Replaces the status word, for example "Stopped". Cleared when the agent reports a status again. */
  note?: string;
  dropped?: boolean;
}

/** A change to a tool call. Omitted or `null` leaves a field as it is; `content` and `locations` replace. */
export interface ChatToolPatch {
  toolCallId: string;
  title?: string | null;
  /** The tool's programmatic name: used as the title until a title arrives. */
  name?: string | null;
  toolKind?: string | null;
  status?: Status | null;
  content?: ChatToolContent[] | null;
  locations?: ChatToolLocation[] | null;
  input?: unknown;
  output?: unknown;
  /** The generated id of the parent tool. */
  parentId?: string | null;
}

export interface ChatPlanEntry {
  title: string;
  status: Status;
  priority?: "high" | "medium" | "low";
}

/* ── questions ── */

export interface ChatAskOption {
  id: string;
  label: string;
  intent: "allow" | "reject" | "neutral";
  /** The choice is remembered ("always"). */
  lasting?: boolean;
  /** One line on what choosing it leads to, drawn under it. With any, the options are full-width rows. */
  detail?: string;
  /** The option the asker recommends: marked "Recommended", and the card's primary button when the card holds one. */
  recommended?: boolean;
}

/** An answer in the reader's own words, beside the options. */
export interface ChatOtherOption {
  /** Names the text box ("Something else"). */
  label: string;
  placeholder?: string;
}

/** Pick one of the agent's options (a permission request). No options: it can only be dismissed. */
export interface ChatOptionsAsk {
  type: "options";
  options: ChatAskOption[];
  /** Also take an answer in words (`{ type: "text" }`). ACP never asks this way. */
  other?: ChatOtherOption;
}

export interface ChatFormAsk {
  type: "form";
  fields: SchemaField[];
}

/** Open a page in the browser and come back. */
export interface ChatUrlAsk {
  type: "url";
  url: string;
  host: string;
}

/** A question this chat cannot put to the reader. It can only be dismissed. */
export interface ChatUnsupportedAsk {
  type: "unsupported";
  reason: string;
}

export type ChatAsk = ChatOptionsAsk | ChatFormAsk | ChatUrlAsk | ChatUnsupportedAsk;

export interface ChatOptionAnswer {
  type: "option";
  optionId: string;
}

export interface ChatFormAnswer {
  type: "form";
  /** As `readSchemaValues` returns them: only the fields that were answered. */
  values: Record<string, SchemaValue>;
}

/** For a URL ask: the reader agreed to open the page. */
export interface ChatAcceptAnswer {
  type: "accept";
}

export interface ChatDeclineAnswer {
  type: "decline";
}

export interface ChatCancelAnswer {
  type: "cancel";
}

/** For an options ask with `other`: the reader's own words, never blank. */
export interface ChatTextAnswer {
  type: "text";
  text: string;
}

export type ChatAnswer =
  ChatOptionAnswer | ChatFormAnswer | ChatAcceptAnswer | ChatDeclineAnswer | ChatCancelAnswer | ChatTextAnswer;

/** How a question ended. `awaiting`: the page was opened and has not reported back; nothing is waiting on the reader. */
export type ChatOutcome = "answered" | "declined" | "cancelled" | "withdrawn" | "awaiting";

export interface ChatQuestion {
  kind: "question";
  /** Generated (`q3`), never a protocol request id. */
  id: string;
  title: string;
  detail?: string;
  ask: ChatAsk;
  /** The generated id of the tool this question is about. */
  toolId?: string;
  /** Derived from `QUESTION_STATUS`: `blocked` while open. */
  status: Status;
  /** Absent while the question is open. */
  outcome?: ChatOutcome;
  answer?: ChatAnswer;
  /** What was chosen, as one line of text. */
  answerLabel?: string;
  /** The turn in flight when it opened. Absent: asked outside a turn. */
  turn?: number;
}

/** What `openQuestion` takes: the question without the fields the model owns. */
export interface ChatQuestionInput {
  title: string;
  detail?: string;
  ask: ChatAsk;
  toolId?: string;
  turn?: number;
}

export interface ChatNotice {
  kind: "notice";
  /** Generated (`n4`). */
  id: string;
  status: Status;
  title: string;
  detail?: string;
  /** Why a turn ended: the stop reason (`max_tokens`, `refusal`, …) or `error`. */
  reason?: string;
  /** The error code of a failed turn, when there was one. */
  code?: number;
  /** A failed turn can be sent again. */
  retryable?: boolean;
}

/** What `addNotice` takes. */
export type ChatNoticeInput = Omit<ChatNotice, "kind" | "id">;

export type ChatItem = ChatMessage | ChatThought | ChatTool | ChatQuestion | ChatNotice;

/* ── session ── */

export interface ChatOptionChoice {
  value: string;
  label: string;
  detail?: string;
  group?: string;
}

export interface ChatSelectOption {
  id: string;
  label: string;
  detail?: string;
  /** An open word: `mode`, `model`, … */
  category?: string;
  kind: "select";
  value: string;
  choices: ChatOptionChoice[];
}

export interface ChatToggleOption {
  id: string;
  label: string;
  detail?: string;
  category?: string;
  kind: "toggle";
  value: boolean;
}

export type ChatOption = ChatSelectOption | ChatToggleOption;

export interface ChatCommand {
  name: string;
  detail?: string;
  /** What to type after the command. */
  hint?: string;
}

export interface ChatUsage {
  /** Tokens in the context now. */
  used: number;
  /** The context's size. 0 when unknown. */
  size: number;
  /** Already formatted, for example "$0.42". */
  cost?: string;
}

export interface ChatState {
  version: 1;
  /** The counter behind every generated id. Only grows. */
  seq: number;
  items: ChatItem[];
  /** `running` while a turn is in flight, `failed` after one ended in an error (until the next turn), else `idle`. */
  turn: Status;
  /** The turns in flight, oldest first. */
  turns: number[];
  plan: ChatPlanEntry[] | null;
  title?: string;
  agent?: { name: string };
  options: ChatOption[];
  commands: ChatCommand[];
  usage?: ChatUsage;
  /** History is being replayed: nothing that arrives is new to the reader. */
  loading?: boolean;
}

/** Which stream a chunk belongs to. */
export type ChatChunkKind = "user" | "agent" | "thought";

export interface ChatChunkOptions {
  /** The protocol's message id. `null` and `""` mean none. */
  messageId?: string | null;
  /** The generated id of the tool this output belongs to. */
  parentId?: string | null;
}

export interface ChatStopEnd {
  kind: "stop";
  /** `end_turn`, `max_tokens`, `max_turn_requests`, `refusal`, `cancelled`, or anything else. */
  reason: string;
  /** The agent's own word for a reason this model does not know. */
  raw?: string;
}

export interface ChatErrorEnd {
  kind: "error";
  message: string;
  code?: number;
  retryable?: boolean;
}

/** How a turn ended. */
export type ChatEnd = ChatStopEnd | ChatErrorEnd;

/* ── tables ── */

/** The status a question shows, by where it stands. `status` on a question always comes from here. */
export const QUESTION_STATUS: Record<"open" | ChatOutcome, Status> = {
  open: "blocked",
  awaiting: "queued",
  answered: "done",
  declined: "done",
  cancelled: "idle",
  withdrawn: "idle",
};

/** The notice a stop reason leaves in the transcript; `null` leaves none. An unknown reason reads "Stopped: <reason>". */
const STOP_NOTICE: Record<string, { status: Status; title: string } | null> = {
  end_turn: null,
  max_tokens: { status: "blocked", title: "Stopped: output limit reached" },
  max_turn_requests: { status: "blocked", title: "Stopped: too many steps" },
  refusal: { status: "failed", title: "The agent declined this request" },
  cancelled: { status: "idle", title: "Stopped" },
};

const TOOL_TITLE = "Tool call";
const STOPPED = "Stopped";
const LABEL_MAX = 120;
/** A tool in one of these states is waiting on the agent: when the agent goes away, so does the tool's future. */
const UNFINISHED: ReadonlySet<Status> = new Set<Status>(["queued", "running"]);

/* ── small tools ── */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const words = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value : undefined;

/** A copy without the given optional keys. */
function drop<T extends object>(value: T, ...keys: (keyof T)[]): T {
  const out = { ...value };
  for (const key of keys) delete out[key];
  return out;
}

function replaceAt(items: ChatItem[], index: number, item: ChatItem): ChatItem[] {
  const out = items.slice();
  out[index] = item;
  return out;
}

/** The items with `live` cleared everywhere. The same array when nothing was live. */
function settleLive(items: ChatItem[]): ChatItem[] {
  let out = items;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if ((item.kind !== "message" && item.kind !== "thought") || !item.live) continue;
    if (out === items) out = items.slice();
    out[i] = drop(item, "live");
  }
  return out;
}

/** The container an item is drawn in: its parent tool, or the top level. A question about a tool sits in no flow. */
function scopeOf(item: ChatItem): string | undefined | null {
  if (item.kind === "question") return item.toolId === undefined ? undefined : null;
  return item.kind === "notice" ? undefined : item.parentId;
}

const sameStream = (item: ChatMessage | ChatThought, kind: ChatChunkKind): boolean =>
  item.kind === "thought" ? kind === "thought" : item.from === kind;

/**
 * The item a chunk continues, or -1 when it starts a new one. Only what was appended after an item in the same
 * container can close it: output under another parent is drawn somewhere else and comes between nothing.
 */
function openItem(items: ChatItem[], kind: ChatChunkKind, messageId: string | undefined, parentId: string | undefined) {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (scopeOf(item) !== parentId) continue;
    if (item.kind !== "message" && item.kind !== "thought") return -1;
    if (item.kind === "message" && item.local) return -1; // the reader's own copy of a prompt is not a stream
    if (messageId === undefined) return sameStream(item, kind) ? i : -1;
    if (item.messageId !== messageId) return -1;
    if (sameStream(item, kind)) return i;
    // the other half of the same message (a thought next to its answer): keep looking
  }
  return -1;
}

function joinParts(parts: ChatPart[], part: ChatPart): ChatPart[] {
  const last = parts[parts.length - 1];
  if (part.type === "text" && last?.type === "text")
    return [...parts.slice(0, -1), { type: "text", text: last.text + part.text }];
  return [...parts, part];
}

/** The ids of the tools that have an open question, on themselves or on anything inside them. */
function blockedTools(items: ChatItem[]): Set<string> {
  const blocked = new Set<string>();
  let parents: Map<string, string | undefined> | undefined;
  for (const item of items) {
    if (item.kind !== "question" || item.outcome !== undefined || item.toolId === undefined) continue;
    if (!parents) {
      parents = new Map();
      for (const other of items) if (other.kind === "tool") parents.set(other.id, other.parentId);
    }
    // stops at a tool already marked, which also ends a parent chain that loops
    for (let id: string | undefined = item.toolId; id !== undefined && parents.has(id) && !blocked.has(id);) {
      blocked.add(id);
      id = parents.get(id);
    }
  }
  return blocked;
}

/** Every tool's shown status, derived again. The same array when nothing changes. */
function syncTools(items: ChatItem[]): ChatItem[] {
  const blocked = blockedTools(items);
  let out = items;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.kind !== "tool") continue;
    const status: Status = blocked.has(item.id) ? "blocked" : item.reported;
    if (item.status === status) continue;
    if (out === items) out = items.slice();
    out[i] = { ...item, status };
  }
  return out;
}

/** Tools that were waiting on the agent become idle and say "Stopped". The same array when there are none. */
function stopTools(items: ChatItem[]): ChatItem[] {
  let out = items;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.kind !== "tool" || !UNFINISHED.has(item.reported)) continue;
    if (out === items) out = items.slice();
    out[i] = { ...item, reported: "idle", note: STOPPED };
  }
  return out;
}

function stopPlan(plan: ChatPlanEntry[] | null): ChatPlanEntry[] | null {
  if (!plan || !plan.some((entry) => entry.status === "running")) return plan;
  return plan.map((entry) => (entry.status === "running" ? { ...entry, status: "idle" } : entry));
}

function questionIndex(items: ChatItem[], id: string): number {
  for (let i = items.length - 1; i >= 0; i--) if (items[i].kind === "question" && items[i].id === id) return i;
  return -1;
}

/* ── selectors ── */

/** True for a question nobody has answered yet. An `awaiting` question is not open. */
export function isOpenQuestion(item: ChatItem): item is ChatQuestion {
  return item.kind === "question" && item.outcome === undefined;
}

/** The questions waiting on the reader, oldest first. */
export function openQuestions(state: ChatState): ChatQuestion[] {
  return state.items.filter(isOpenQuestion);
}

/** The tool call with this protocol id, if the transcript has it. */
export function findTool(state: ChatState, toolCallId: string): ChatTool | undefined {
  for (let i = state.items.length - 1; i >= 0; i--) {
    const item = state.items[i];
    if (item.kind === "tool" && item.toolCallId === toolCallId) return item;
  }
  return undefined;
}

/** The items drawn inside the tool with this generated id, in order. */
export function childrenOf(items: ChatItem[], parentId: string): ChatItem[] {
  return items.filter((item) => item.kind !== "question" && item.kind !== "notice" && item.parentId === parentId);
}

function clip(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  const points = [...line];
  return points.length > LABEL_MAX ? `${points.slice(0, LABEL_MAX - 1).join("")}…` : line;
}

/** What one field of a form was answered with, as text; undefined when it was left out. */
function fieldAnswer(field: SchemaField, values: Record<string, SchemaValue>): string | undefined {
  const held = (key: string): SchemaValue | undefined => (Object.hasOwn(values, key) ? values[key] : undefined);
  const value = held(field.key);
  if (field.type === "select" || field.type === "multiselect") {
    const other = field.other ? held(field.other.key) : undefined;
    const picked = (Array.isArray(value) ? value : value === undefined ? [] : [String(value)]).map(
      (v) => field.options.find((option) => option.value === v)?.label ?? v,
    );
    if (typeof other === "string" && other.trim() !== "") picked.push(other);
    return picked.length > 0 ? picked.join(", ") : undefined;
  }
  if (value === undefined) return undefined;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return Array.isArray(value) ? value.join(", ") : String(value);
}

/**
 * What was chosen, as one line for the record of a settled question: the option's label; for a form the answered
 * fields as "Label: value" joined with "; " (a one-field form gives the value alone), at most 120 characters; for a
 * page the host. Undefined when there is nothing to say (declined, cancelled, an empty form).
 */
export function answerLabel(question: Pick<ChatQuestion, "ask">, answer: ChatAnswer): string | undefined {
  const ask = question.ask;
  if (answer.type === "option") {
    const option = ask.type === "options" ? ask.options.find((o) => o.id === answer.optionId) : undefined;
    return clip(option?.label ?? answer.optionId);
  }
  if (answer.type === "accept") return ask.type === "url" ? ask.host : undefined;
  if (answer.type === "text") return typeof answer.text === "string" ? clip(answer.text) || undefined : undefined;
  if (answer.type !== "form" || ask.type !== "form" || !isRecord(answer.values)) return undefined;
  const pairs: string[] = [];
  for (const field of ask.fields) {
    const text = fieldAnswer(field, answer.values);
    if (text !== undefined) pairs.push(ask.fields.length === 1 ? text : `${field.label}: ${text}`);
  }
  return pairs.length > 0 ? clip(pairs.join("; ")) : undefined;
}

/** True when `values` could be the answer to these fields: known keys, the right types, offered choices, nothing required missing. */
function formFits(fields: SchemaField[], values: unknown): boolean {
  if (!isRecord(values)) return false;
  const has = (key: string) => Object.hasOwn(values, key);
  const checks = new Map<string, (value: unknown) => boolean>();
  const text = (value: unknown) => typeof value === "string";
  for (const field of fields) {
    if (field.type === "unsupported") {
      if (field.required) return false;
      continue;
    }
    if (field.type === "text") checks.set(field.key, text);
    else if (field.type === "boolean") checks.set(field.key, (v) => typeof v === "boolean");
    else if (field.type === "number")
      checks.set(
        field.key,
        (v) => typeof v === "number" && Number.isFinite(v) && (!field.integer || Number.isInteger(v)),
      );
    else {
      const offered = (v: unknown) => typeof v === "string" && field.options.some((option) => option.value === v);
      checks.set(field.key, field.type === "select" ? offered : (v) => Array.isArray(v) && v.every(offered));
      if (field.other) checks.set(field.other.key, text);
      const other = field.other !== undefined && has(field.other.key);
      if (field.required && field.type === "select" && !has(field.key) && !other) return false;
      if (field.required && field.type === "multiselect") {
        const picked = has(field.key) ? values[field.key] : undefined;
        if (!Array.isArray(picked) || (picked.length === 0 && !other)) return false;
      }
      continue;
    }
    if (field.required && !has(field.key)) return false;
  }
  return Object.keys(values).every((key) => checks.get(key)?.(values[key]) === true);
}

/**
 * Where an answer takes a question, or null when it is not an answer to that ask: an option must be one that was
 * offered (or words that are not blank, where the ask takes `other`), a form answer must fit the fields, a URL ask
 * takes accept (→ `awaiting`), and a question that cannot be shown can only be cancelled.
 */
export function answerOutcome(ask: ChatAsk, answer: ChatAnswer): ChatOutcome | null {
  if (!isRecord(answer) || !isRecord(ask)) return null;
  if (answer.type === "cancel") return "cancelled";
  if (ask.type === "options") {
    if (answer.type === "text")
      return isRecord(ask.other) && typeof answer.text === "string" && answer.text.trim() !== "" ? "answered" : null;
    return answer.type === "option" && ask.options.some((option) => option.id === answer.optionId) ? "answered" : null;
  }
  if (ask.type === "unsupported") return null;
  if (answer.type === "decline") return "declined";
  if (ask.type === "form") return answer.type === "form" && formFits(ask.fields, answer.values) ? "answered" : null;
  if (ask.type === "url") return answer.type === "accept" ? "awaiting" : null;
  return null;
}

/* ── helpers ── */

/** An empty conversation. */
export function createChatState(): ChatState {
  return { version: 1, seq: 0, items: [], turn: "idle", turns: [], plan: null, options: [], commands: [] };
}

/**
 * Adds one piece of streamed output. A chunk with a `messageId` continues the item of the same stream, id and parent
 * as long as nothing else was appended after it in the same container (the two halves of one message, a thought and
 * its answer, do not close each other); a chunk without an id continues the last item of its container when that is
 * the same stream. Anything else starts a new item at the end; a `local` message is never continued. Adjacent text
 * is concatenated; a thought takes text only. The item written to becomes the one live item while a turn is in flight
 * (a user message is never live).
 */
export function appendChunk(
  state: ChatState,
  kind: ChatChunkKind,
  part: ChatPart,
  options: ChatChunkOptions = {},
): ChatState {
  if (kind === "thought" && part.type !== "text") return state;
  if (part.type === "text" && part.text === "") return state;
  const messageId = words(options.messageId);
  const parentId = words(options.parentId);
  const live = kind !== "user" && state.turns.length > 0;
  const index = openItem(state.items, kind, messageId, parentId);
  if (index >= 0) {
    const item = state.items[index] as ChatMessage | ChatThought;
    const grown: ChatMessage | ChatThought =
      item.kind === "thought"
        ? { ...item, text: item.text + (part as ChatTextPart).text }
        : { ...item, parts: joinParts(item.parts, part) };
    if (live) grown.live = true;
    else delete grown.live;
    return { ...state, items: replaceAt(settleLive(state.items), index, grown) };
  }
  const seq = state.seq + 1;
  const rest = {
    ...(live && { live: true }),
    ...(messageId !== undefined && { messageId }),
    ...(parentId !== undefined && { parentId }),
  };
  const item: ChatMessage | ChatThought =
    kind === "thought"
      ? { kind: "thought", id: `th${seq}`, text: (part as ChatTextPart).text, ...rest }
      : { kind: "message", id: `m${seq}`, from: kind, parts: [part], ...rest };
  return { ...state, seq, items: [...settleLive(state.items), item] };
}

/** A whole message, as an app that is handed messages (by polling, say) has it: what `upsertMessage` takes. */
export interface ChatMessageInput {
  /** Your id for the message (a backend's, a protocol's): the same id again is the same message. Kept as `messageId`. */
  messageId: string;
  /** Who it is from: `user` (the reader), `agent`, or `thought` (the agent's thinking, drawn as a thought). */
  from: ChatChunkKind;
  /** The message as text. Ignored when `parts` is given. */
  text?: string;
  /** The message as parts (text, an image, a link, a file); a thought keeps only their text. */
  parts?: ChatPart[];
}

/** The parts a message input carries, adjacent text joined. Empty when it carries nothing. */
function inputParts(input: ChatMessageInput): ChatPart[] {
  if (Array.isArray(input.parts)) return input.parts.filter((part) => isRecord(part)).reduce<ChatPart[]>(joinParts, []);
  return typeof input.text === "string" && input.text !== "" ? [{ type: "text", text: input.text }] : [];
}

const textOf = (parts: ChatPart[]): string => parts.map((part) => (part.type === "text" ? part.text : "")).join("");

/** Parts that say the same thing: the same kinds with the same fields, in the same order. */
function sameParts(a: ChatPart[], b: ChatPart[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((part, i) => {
    const other = b[i] as unknown as Record<string, unknown>;
    const keys = Object.keys(part) as (keyof ChatPart)[];
    return keys.length === Object.keys(other).length && keys.every((key) => part[key] === other[key]);
  });
}

/**
 * Adds a whole message, or replaces the one with the same `messageId` (and the same stream: a thought and the answer
 * after it may share an id) where it stands: text that grew, or was edited. The replaced item keeps its generated id
 * and its place; a new message is appended. A reader's message that the app put in itself with `startTurn` (still
 * `local`, with no `messageId`) is the one a `user` message with the same parts confirms: it takes the `messageId`
 * instead of being added twice. While a turn is in flight the agent's message written to becomes the one live item,
 * as with `appendChunk`. A new message with nothing in it, and a message that says what it already says, change
 * nothing: the same state comes back. Messages are never removed.
 */
export function upsertMessage(state: ChatState, input: ChatMessageInput): ChatState {
  const messageId = isRecord(input) ? words(input.messageId) : undefined;
  if (messageId === undefined || (input.from !== "user" && input.from !== "agent" && input.from !== "thought"))
    return state;
  const kind = input.from;
  const parts = inputParts(input);
  const text = textOf(parts);
  const live = kind !== "user" && state.turns.length > 0;
  let index = -1;
  for (let i = state.items.length - 1; i >= 0 && index < 0; i--) {
    const item = state.items[i];
    if ((item.kind === "message" || item.kind === "thought") && item.messageId === messageId && sameStream(item, kind))
      index = i;
  }
  if (index < 0 && kind === "user")
    index = state.items.findIndex(
      (item) =>
        item.kind === "message" &&
        item.from === "user" &&
        item.local === true &&
        item.messageId === undefined &&
        sameParts(item.parts, parts),
    );
  if (index < 0) {
    if (kind === "thought" ? text === "" : parts.length === 0) return state;
    const seq = state.seq + 1;
    const rest = { ...(live && { live: true }), messageId };
    const item: ChatMessage | ChatThought =
      kind === "thought"
        ? { kind: "thought", id: `th${seq}`, text, ...rest }
        : { kind: "message", id: `m${seq}`, from: kind, parts, ...rest };
    return { ...state, seq, items: [...settleLive(state.items), item] };
  }
  const item = state.items[index] as ChatMessage | ChatThought;
  // a message that says what it said is not written to: it neither takes nor gives up being the live one
  const same =
    item.messageId === messageId && (item.kind === "thought" ? item.text === text : sameParts(item.parts, parts));
  if (same) return state;
  const next: ChatMessage | ChatThought =
    item.kind === "thought" ? { ...item, text, messageId } : { ...item, parts, messageId };
  if (live) next.live = true;
  else delete next.live;
  return { ...state, items: replaceAt(live ? settleLive(state.items) : state.items, index, next) };
}

/**
 * `upsertMessage` for each message of a list, in order: for an app that is handed the whole list (or its last page)
 * each time. Messages missing from the list are kept, so a list that is a window slides without losing what scrolled
 * out of it. The same list again gives the same state, and so does a list that arrives one message at a time.
 */
export function upsertMessages(state: ChatState, messages: readonly ChatMessageInput[]): ChatState {
  return Array.isArray(messages) ? messages.reduce(upsertMessage, state) : state;
}

/**
 * Creates or patches a tool call, found by `toolCallId`. A patch changes only the fields it carries (`content` and
 * `locations` replace) and never moves the tool. A new tool with no status is `queued`, with no kind `other`, and is
 * titled by its name, then "Tool call", until a title arrives. A status from the agent clears a "Stopped" note.
 */
export function upsertTool(state: ChatState, patch: ChatToolPatch): ChatState {
  const title = words(patch.title);
  const name = words(patch.name);
  const toolKind = words(patch.toolKind);
  const parentId = words(patch.parentId);
  let index = -1;
  for (let i = state.items.length - 1; i >= 0 && index < 0; i--) {
    const item = state.items[i];
    if (item.kind === "tool" && item.toolCallId === patch.toolCallId) index = i;
  }
  if (index < 0) {
    const seq = state.seq + 1;
    const reported = patch.status ?? "queued";
    const tool: ChatTool = {
      kind: "tool",
      id: `t${seq}`,
      toolCallId: patch.toolCallId,
      title: title ?? name ?? TOOL_TITLE,
      toolKind: toolKind ?? "other",
      status: reported,
      reported,
      content: patch.content ?? [],
      locations: patch.locations ?? [],
      ...(patch.input != null && { input: patch.input }),
      ...(patch.output != null && { output: patch.output }),
      ...(parentId !== undefined && { parentId }),
    };
    return { ...state, seq, items: [...settleLive(state.items), tool] };
  }
  const tool = state.items[index] as ChatTool;
  const next = { ...tool };
  if (title !== undefined) next.title = title;
  else if (name !== undefined && tool.title === TOOL_TITLE) next.title = name;
  if (toolKind !== undefined) next.toolKind = toolKind;
  if (patch.status != null) {
    next.reported = patch.status;
    delete next.note;
  }
  if (patch.content != null) next.content = patch.content;
  if (patch.locations != null) next.locations = patch.locations;
  if (patch.input != null) next.input = patch.input;
  if (patch.output != null) next.output = patch.output;
  if (parentId !== undefined && parentId !== tool.id) next.parentId = parentId;
  const keys = Object.keys(next) as (keyof ChatTool)[];
  if (keys.length === Object.keys(tool).length && keys.every((key) => next[key] === tool[key])) return state;
  return { ...state, items: syncTools(replaceAt(state.items, index, next)) };
}

/** Replaces the plan (`null` removes it). The same state when the entries say what the plan already says. */
export function setPlan(state: ChatState, entries: ChatPlanEntry[] | null): ChatState {
  const plan = state.plan;
  if (entries === plan) return state;
  const same =
    entries !== null &&
    plan !== null &&
    entries.length === plan.length &&
    entries.every(
      (entry, i) =>
        entry.title === plan[i].title && entry.status === plan[i].status && entry.priority === plan[i].priority,
    );
  return same ? state : { ...state, plan: entries };
}

/**
 * Opens a question at the end of the transcript (the new item is the last one). While it is open, the tool it names
 * and every tool that one runs inside read `blocked`.
 */
export function openQuestion(state: ChatState, question: ChatQuestionInput): ChatState {
  const seq = state.seq + 1;
  const item: ChatQuestion = {
    kind: "question",
    id: `q${seq}`,
    title: question.title,
    ...(question.detail !== undefined && { detail: question.detail }),
    ask: question.ask,
    ...(question.toolId !== undefined && { toolId: question.toolId }),
    status: QUESTION_STATUS.open,
    ...(question.turn !== undefined && { turn: question.turn }),
  };
  return { ...state, seq, items: syncTools([...settleLive(state.items), item]) };
}

/**
 * Ends a question. The first settlement wins: a question that already has an outcome is left alone, except that an
 * `awaiting` one can still end. `label` replaces the text `answerLabel` would give. Tools the question blocked go
 * back to what the agent reported.
 */
export function settleQuestion(
  state: ChatState,
  id: string,
  outcome: ChatOutcome,
  answer?: ChatAnswer,
  label?: string,
): ChatState {
  const index = questionIndex(state.items, id);
  if (index < 0 || !Object.hasOwn(QUESTION_STATUS, outcome) || (outcome as string) === "open") return state;
  const question = state.items[index] as ChatQuestion;
  if (question.outcome !== undefined && (question.outcome !== "awaiting" || outcome === "awaiting")) return state;
  const kept = answer ?? question.answer;
  const text = label ?? (answer ? answerLabel(question, answer) : question.answerLabel);
  const next: ChatQuestion = {
    ...drop(question, "answer", "answerLabel"),
    status: QUESTION_STATUS[outcome],
    outcome,
    ...(kept !== undefined && { answer: kept }),
    ...(text !== undefined && { answerLabel: text }),
  };
  return { ...state, items: syncTools(replaceAt(state.items, index, next)) };
}

/** Adds a line the reader should see (a turn that stopped early, something the agent reports). */
export function addNotice(state: ChatState, notice: ChatNoticeInput): ChatState {
  const seq = state.seq + 1;
  const item: ChatNotice = { ...notice, kind: "notice", id: `n${seq}` };
  return { ...state, seq, items: [...settleLive(state.items), item] };
}

/**
 * Starts a turn: `state.turn` is `running` while any turn is in flight. `parts` is what the reader sent; it is added
 * as their message, marked `local` until the turn ends. A turn number that is already in flight changes nothing.
 */
export function startTurn(state: ChatState, turn: number, parts: ChatPart[]): ChatState {
  if (state.turns.includes(turn)) return state;
  const next: ChatState = { ...state, turn: "running", turns: [...state.turns, turn] };
  if (parts.length === 0) return next;
  next.seq = state.seq + 1;
  const message: ChatMessage = {
    kind: "message",
    id: `m${next.seq}`,
    from: "user",
    parts: parts.reduce<ChatPart[]>(joinParts, []),
    local: true,
    turn,
  };
  next.items = [...settleLive(state.items), message];
  return next;
}

/** The reader's message that started `turn`, and what the agent said after it, marked as not kept. */
function dropTurn(items: ChatItem[], turn: number): ChatItem[] {
  let start = items.length - 1;
  while (start >= 0) {
    const item = items[start];
    if (item.kind === "message" && item.from === "user" && item.turn === turn) break;
    start--;
  }
  if (start < 0) return items;
  let out = items;
  for (let i = start; i < items.length; i++) {
    const item = items[i];
    if (item.kind === "question" || item.kind === "notice" || item.dropped) continue;
    if (item.kind === "message" && item.turn !== undefined && item.turn !== turn) continue; // a later turn's prompt
    if (out === items) out = items.slice();
    out[i] = { ...item, dropped: true };
  }
  return out;
}

/**
 * Ends a turn that is in flight (any other number changes nothing). `end_turn` leaves no trace; the other stop
 * reasons and an error leave a notice. `refusal` marks the turn's prompt and what followed as `dropped`. `cancelled`,
 * an error, and any end that leaves no turn in flight turn tools that were still queued or running, and running plan
 * entries, to `idle` ("Stopped"): nothing is working on them now, and if the agent does report again the note goes.
 * Questions are not settled here: the store decides. `state.turn` is `failed` after an error once no other turn is in
 * flight.
 */
export function endTurn(state: ChatState, turn: number, end: ChatEnd): ChatState {
  if (!state.turns.includes(turn)) return state;
  const turns = state.turns.filter((t) => t !== turn);
  const failure = end.kind === "error";
  const hard = end.kind === "error" || end.reason === "cancelled";
  let items = state.items;
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (item.kind !== "message" || item.turn !== turn || !item.local) continue;
    items = replaceAt(items, i, drop(item, "local"));
    break;
  }
  if (end.kind === "stop" && end.reason === "refusal") items = dropTurn(items, turn);
  // nothing stays "running" on a chat where nothing runs: the last turn to end stops what the agent left unfinished
  const over = hard || turns.length === 0;
  if (over) items = stopTools(items);
  if (turns.length === 0) items = settleLive(items);
  let notice: ChatNoticeInput | null;
  if (end.kind === "error") {
    notice = {
      status: "failed",
      title: words(end.message) ?? "The turn failed",
      reason: "error",
      ...(typeof end.code === "number" && { code: end.code }),
      ...(end.retryable !== undefined && { retryable: end.retryable }),
    };
  } else {
    const known = Object.hasOwn(STOP_NOTICE, end.reason);
    const reason = known ? end.reason : (words(end.raw) ?? words(end.reason));
    const title = reason === undefined ? STOPPED : `${STOPPED}: ${reason}`;
    const shown = known ? STOP_NOTICE[end.reason] : { status: "idle" as const, title };
    notice = shown && { ...shown, ...(reason !== undefined && { reason }) };
  }
  const next: ChatState = {
    ...state,
    items: over ? syncTools(items) : items,
    turns,
    turn: turns.length > 0 ? "running" : failure ? "failed" : "idle",
    plan: over ? stopPlan(state.plan) : state.plan,
  };
  return notice ? addNotice(next, notice) : next;
}

/**
 * Nobody will finish what was under way (the connection went away): tools still queued or running become idle and say
 * "Stopped", running plan entries become idle, nothing is live. The same state when nothing was under way.
 */
export function stopWork(state: ChatState): ChatState {
  const items = syncTools(settleLive(stopTools(state.items)));
  const plan = stopPlan(state.plan);
  return items === state.items && plan === state.plan ? state : { ...state, items, plan };
}

const KINDS: ReadonlySet<unknown> = new Set(["message", "thought", "tool", "question", "notice"]);
/** The counter inside a generated id (`th13` gives 13); 0 for an id that was not generated here. */
const idNumber = (id: string): number => Number(/^[a-z]+(\d{1,15})$/.exec(id)?.[1] ?? 0);

/** What of a stored transcript can be shown: entries that are items, each id once. The same array when all are. */
function soundItems(list: unknown[]): ChatItem[] {
  const ids = new Set<unknown>();
  const sound = (entry: unknown): entry is ChatItem => {
    if (!isRecord(entry) || !KINDS.has(entry.kind) || typeof entry.id !== "string" || ids.has(entry.id)) return false;
    ids.add(entry.id);
    return true;
  };
  const kept = list.filter(sound);
  return kept.length === list.length ? (list as ChatItem[]) : kept;
}

/**
 * Makes a persisted state safe to show again: nobody is waiting behind it any more. Open and awaiting questions
 * become cancelled, nothing is live or local, tools that were queued or running are idle ("Stopped"), no turn is in
 * flight. It never throws: anything that is not a version 1 state gives an empty one, entries that are not items (or
 * repeat an id) are left out, and `seq` is put past every id in use. The same object when nothing needed changing.
 */
export function chatRestore(state: ChatState): ChatState {
  if (!isRecord(state) || state.version !== 1 || !Array.isArray(state.items)) return createChatState();
  const stored = soundItems(state.items);
  let items = stopTools(stored);
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    let next: ChatItem = item;
    if (item.kind === "question" && (item.outcome === undefined || item.outcome === "awaiting"))
      next = { ...item, status: QUESTION_STATUS.cancelled, outcome: "cancelled" };
    else if (item.kind === "message" && (item.live || item.local)) next = drop(item, "live", "local");
    else if (item.kind === "thought" && item.live) next = drop(item, "live");
    if (next === item) continue;
    if (items === stored) items = items.slice();
    items[i] = next;
  }
  items = syncTools(items);
  const plan = Array.isArray(state.plan) ? stopPlan(state.plan) : null;
  const used = items.reduce((max, item) => Math.max(max, idNumber(item.id)), 0);
  const seq = Number.isSafeInteger(state.seq) && state.seq >= used ? state.seq : used;
  const options = Array.isArray(state.options) ? state.options : [];
  const commands = Array.isArray(state.commands) ? state.commands : [];
  const settled =
    items === state.items &&
    plan === state.plan &&
    seq === state.seq &&
    options === state.options &&
    commands === state.commands &&
    state.turn === "idle" &&
    Array.isArray(state.turns) &&
    state.turns.length === 0 &&
    state.loading === undefined;
  if (settled) return state;
  return { ...drop(state, "loading"), seq, items, plan, turn: "idle", turns: [], options, commands };
}
