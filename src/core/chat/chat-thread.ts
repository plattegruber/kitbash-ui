/**
 * The transcript of a chat: every item of the model in order, each drawn by its own view (`chatMessage`,
 * `chatThought`, `chatTool`, `chatQuestion`, a notice as a `callout`). `chatThread()` decides where things go: what a
 * subagent did stands inside its tool, a question about a tool stands under that tool's evidence, the agent's name
 * stands above what it says. `attachChat()` makes the whole transcript answer: questions, links, copy buttons,
 * "Show all", and where focus goes when the control that held it is taken away.
 *
 * A transcript is drawn again for every piece of text that arrives, so `chatThread` remembers what it drew: give it a
 * `cache` (`createThreadCache()`, one per thread on the page) and a row whose item did not change is the IDENTICAL
 * VNode as last time, which both renderers skip.
 */
import { cn } from "../cn";
import { STATUS_META, type Status } from "../status";
import { callout } from "../ui/callout";
import { attachCopy } from "../ui/code-block";
import { cursor } from "../ui/cursor";
import { emptyState } from "../ui/empty-state";
import { identityPlate } from "../ui/identity-plate";
import { showMarks } from "../ui/marks";
import { schemaFieldAt } from "../ui/schema-form";
import { h, type VNode } from "../vnode";
import { chatMessage, chatThought } from "./chat-message";
import {
  isOpenQuestion,
  type ChatAnswer,
  type ChatItem,
  type ChatMessage,
  type ChatNotice,
  type ChatQuestion,
  type ChatThought,
  type ChatTool,
} from "./chat-model";
import { attachQuestion, chatQuestion, findQuestion, OTHER_ANSWER_KEY } from "./chat-question";
import { chatTool, toolNeedsAttention } from "./chat-tool";

/* ── classes ── */

const THREAD = "flex min-w-0 list-none flex-col gap-3";
const ROW = "min-w-0";
/** The reader's message opens an exchange: it stands a little further from what came before. */
const ROW_USER = "min-w-0 not-first:pt-2";
const ROW_AUTHOR = "flex min-w-0 items-center gap-2 pt-2 first:pt-0";
/** A notice's words are the agent's or an error's: kept whole, broken rather than let out of the column. */
const NOTICE = "[&_[data-part=title]]:wrap-anywhere [&_[data-part=detail]]:wrap-anywhere";
const AGENT = "Agent";
/** How many rows may arrive in one step and still each enter (`animate-enter`): more than this is not a row arriving. */
const ENTER_MAX = 12;

/** Form mistakes of a thread: by question id, then by field key. What `chatThread` takes as `errors`. */
export type ChatErrors = Record<string, Record<string, string>>;

/* ── what one thread remembers ── */

/** What one thread drew last time. Make one per thread on the page (`createThreadCache()`) and pass it on every call. */
export interface ChatThreadCache {
  /** Forget everything: the next call draws every row anew, and nothing in it counts as having just arrived. */
  clear(): void;
}

interface Row {
  /** What the row was drawn from: its item (the name, for the agent's row) and the few things around it that it reads. */
  item: unknown;
  a: unknown;
  b: unknown;
  /** For a tool: everything that stands inside it and every question about it, with what each of those reads. */
  deps: unknown[] | undefined;
  node: VNode;
  /** The row arrived after the thread was first drawn: it enters, once. */
  enter: boolean;
  /** The call that last used the row, so rows of items that are gone can be let go. */
  used: number;
  /** The settings (`idPrefix`, `level`, the agent's name) it was drawn under. */
  epoch: number;
}

interface Memory {
  /** A call has been made: what comes after it is new to the reader. */
  drawn: boolean;
  calls: number;
  epoch: number;
  settings: unknown[];
  rows: Map<string, Row>;
  /** The props of the last call and what it returned: the same props give the same root. */
  last?: { props: unknown[]; rows: VNode[]; label: string | undefined; class: string | undefined; root: VNode };
}

const memories = new WeakMap<ChatThreadCache, Memory>();
const newMemory = (): Memory => ({ drawn: false, calls: 0, epoch: 0, settings: [], rows: new Map() });

/**
 * The memory of one thread: which VNode it drew for which item, so `chatThread` can hand back the identical one while
 * the item, and the few things around it that its drawing reads, are unchanged. One per mounted thread: two threads
 * that shared one would take turns throwing each other's rows away. It also knows which rows the reader has already
 * seen, so only a row that arrives later enters with `animate-enter`.
 */
export function createThreadCache(): ChatThreadCache {
  const cache: ChatThreadCache = { clear: () => void memories.set(cache, newMemory()) };
  cache.clear();
  return cache;
}

const same = (a: readonly unknown[], b: readonly unknown[]): boolean => {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

/* ── one transcript, or another in its place ── */

/** The reader's words as a message opens with them. They are never rewritten: a message only ever adds to them. */
function opening(item: ChatMessage): string | undefined {
  const first = Array.isArray(item.parts) ? item.parts[0] : undefined;
  return first?.type === "text" && typeof first.text === "string" ? first.text : undefined;
}

/**
 * Pure helper: whether `next` is the transcript `prev` a step later, rather than another transcript put in its place
 * (the chat was reset, a stored session was loaded, another store was handed in). A transcript only grows: every item
 * of `prev` is still in its place and is the same thing (a message from the same side, the reader's own words
 * unchanged; the same tool call; the same question; the same notice). Ids alone do not tell: every session counts
 * its ids from one. When it is another transcript, nothing in it has just happened: forget what was held for the old
 * one (`errors`, `expanded`), and mount the thread anew or draw it under another `idPrefix`, so no field is reused.
 */
export function chatContinues(prev: ChatItem[], next: ChatItem[]): boolean {
  if (!Array.isArray(prev) || !Array.isArray(next) || next.length < prev.length) return false;
  for (let i = 0; i < prev.length; i++) {
    const was = prev[i];
    const now = next[i];
    if (was === now) continue;
    if (typeof was !== "object" || was === null || typeof now !== "object" || now === null) return false;
    if (was.id !== now.id || was.kind !== now.kind) return false;
    if (was.kind === "message") {
      const to = now as ChatMessage;
      if (was.from !== to.from) return false;
      const words = was.from === "user" ? opening(was) : undefined;
      if (words !== undefined && opening(to)?.startsWith(words) !== true) return false;
    } else if (was.kind === "tool") {
      if (was.toolCallId !== (now as ChatTool).toolCallId) return false;
    } else if (was.kind !== "thought" && was.title !== (now as ChatQuestion | ChatNotice).title) return false;
  }
  return true;
}

/* ── where each item goes ── */

const KINDS: Record<string, true> = { message: true, thought: true, tool: true, question: true, notice: true };
const isStatus = (value: unknown): value is Status => typeof value === "string" && Object.hasOwn(STATUS_META, value);
/** Whether a tool draws its moving mark (see `chatTool`). */
const isWorking = (tool: ChatTool): boolean =>
  isStatus(tool.status) && STATUS_META[tool.status].active && tool.dropped !== true;

/**
 * A chain of tools that runs in a circle (a restored transcript can hold anything) has no outermost tool, so nothing
 * in it would ever be drawn. Each circle is opened at its first tool in the list: that one stands at the top level
 * and the others inside it. Returns the ids of the tools whose `parentId` is not followed.
 */
function openCircles(tools: Map<string, ChatTool>): Set<string> {
  const cut = new Set<string>();
  const done = new Set<string>();
  for (const start of tools.values()) {
    if (done.has(start.id)) continue;
    const path: string[] = [];
    const walked = new Set<string>();
    let tool: ChatTool | undefined = start;
    while (tool && !done.has(tool.id) && !walked.has(tool.id)) {
      walked.add(tool.id);
      path.push(tool.id);
      const up: unknown = tool.parentId;
      tool = typeof up === "string" && up !== tool.id ? tools.get(up) : undefined;
    }
    if (tool && walked.has(tool.id)) {
      const circle = new Set(path.slice(path.indexOf(tool.id)));
      for (const id of tools.keys()) {
        if (!circle.has(id)) continue;
        cut.add(id);
        break;
      }
    }
    for (const id of path) done.add(id);
  }
  return cut;
}

interface Layout {
  /** The items that get a row of their own, in order. */
  top: ChatItem[];
  /** What stands inside each tool, by the tool's id. */
  inside: Map<string, ChatItem[]>;
  /** The questions drawn in each top-level tool's block, by that tool's id. */
  asked: Map<string, ChatQuestion[]>;
  tools: Map<string, ChatTool>;
  ids: Set<string>;
  /** The oldest question that is still open: the one that may hold the primary button. */
  oldest: string | undefined;
  /** Something already shows that work is going on: a live item, or a tool with its belt. */
  moving: boolean;
}

/** One pass over the items: what is sound, what stands inside what, and where each question is drawn. */
function arrange(items: ChatItem[]): Layout {
  const ids = new Set<string>();
  const list = Array.isArray(items) ? items : [];
  /** `list` without what cannot be drawn: a copy only once something is left out. */
  let sound = list;
  const tools = new Map<string, ChatTool>();
  let nested = false;
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    // a restored transcript is only checked item by item: what is not an item, or repeats an id, is not drawn
    const drawable =
      typeof item === "object" &&
      item !== null &&
      typeof item.id === "string" &&
      Object.hasOwn(KINDS, item.kind) &&
      !ids.has(item.id);
    if (!drawable) {
      if (sound === list) sound = list.slice(0, i);
      continue;
    }
    ids.add(item.id);
    if (sound !== list) sound.push(item);
    if (item.kind === "tool") {
      tools.set(item.id, item);
      if (item.parentId !== undefined) nested = true;
    }
  }
  const cut = nested ? openCircles(tools) : undefined;
  /** The tool an item stands in. An item whose parent is not in the list, or is not a tool, stands at the top level. */
  const parentOf = (item: ChatMessage | ChatThought | ChatTool): string | undefined => {
    const up: unknown = item.parentId;
    if (typeof up !== "string" || up === item.id || !tools.has(up)) return undefined;
    return cut !== undefined && cut.has(item.id) ? undefined : up;
  };
  const outermost = (id: string): string => {
    for (let up = parentOf(tools.get(id)!); up !== undefined; up = parentOf(tools.get(id)!)) id = up;
    return id;
  };
  const add = <T>(map: Map<string, T[]>, key: string, value: T) => {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
  };

  const layout: Layout = { top: [], inside: new Map(), asked: new Map(), tools, ids, oldest: undefined, moving: false };
  for (const item of sound) {
    if (item.kind === "question") {
      if (layout.oldest === undefined && isOpenQuestion(item)) layout.oldest = item.id;
      // a question about a tool is drawn in the block of the outermost tool around it, where it can always be seen
      if (typeof item.toolId === "string" && tools.has(item.toolId)) add(layout.asked, outermost(item.toolId), item);
      else layout.top.push(item);
      continue;
    }
    if (item.kind === "notice") {
      layout.top.push(item);
      continue;
    }
    if (item.kind === "tool" ? isWorking(item) : item.live === true) layout.moving = true;
    const up = parentOf(item);
    if (up === undefined) layout.top.push(item);
    else add(layout.inside, up, item);
  }
  return layout;
}

/* ── drawing ── */

export interface ChatThreadProps {
  /** The transcript (`state.items`), as the model holds it: pass the array itself, not a copy. */
  items: ChatItem[];
  /** `state.turn`: `running` while the agent works. Nothing is shown as arriving while it is not. */
  turn: Status;
  /** Who the agent's rows are attributed to. Default "Agent". */
  agent?: { name: string };
  /** Accessible name of the list. Leave it out when the scroll container around it is already named. */
  label?: string;
  /** Heading level a `#` heading in the agent's Markdown gets. Default 3. */
  level?: number;
  /** A base unique in the page: every id in the thread is made of it, so two threads never share one. */
  idPrefix: string;
  /** Form mistakes by question id, then by field key, as `onInvalid` reported them. Keep each question's object until it changes. */
  errors?: ChatErrors;
  /** Ids of the items whose size limits are lifted ("Show all" was pressed). Replace the set to change it. */
  expanded?: ReadonlySet<string>;
  /** What an empty transcript says. Default "No messages yet". */
  empty?: string;
  /** `state.loading`: history is being replayed, so no row counts as having just arrived. */
  loading?: boolean;
  /** `createThreadCache()`, one per thread: unchanged rows are then the identical VNodes as on the last call. */
  cache?: ChatThreadCache;
  class?: string;
}

/**
 * The `ChatThread` component's props: the thread's, less what the component keeps itself (its ids, the forms'
 * mistakes, what the reader expanded, the cache), and the handlers that make it answer.
 */
export interface ChatThreadOptions extends Omit<ChatThreadProps, "idPrefix" | "errors" | "expanded" | "cache"> {
  /** The reader answered a question. Hand it to the store (`chat.answer(id, answer)`). Leave it out only where nothing asks. */
  onAnswer?: (questionId: string, answer: ChatAnswer) => void;
  /** Opens a link or a question's page for the reader, in place of the browser. Throw or reject: not opened. */
  onOpen?: (href: string) => void | Promise<void>;
  /** Copies text for the reader, in place of the page's clipboard. Throw or reject: not copied. */
  onCopy?: (text: string) => void | Promise<void>;
  /** The composer's text area, if there is one: where focus goes after the last question is answered. */
  composer?: () => HTMLElement | null;
}

interface Drawing {
  props: ChatThreadProps;
  layout: Layout;
  running: boolean;
}

const keyed = (node: VNode, key: string): VNode => ({ ...node, key });
const text = (value: unknown): string => (typeof value === "string" ? showMarks(value) : "");

/** Text is shown as arriving only while a turn runs: a cursor never blinks on a chat where nothing is under way. */
const isLive = (at: Drawing, item: ChatMessage | ChatThought) => item.live === true && at.running;
const calm = <T extends ChatMessage | ChatThought>(at: Drawing, item: T): T =>
  item.live === true && !at.running ? { ...item, live: false } : item;
const isExpanded = (at: Drawing, id: string) => at.props.expanded?.has(id) === true;

/** Everything the drawing of a tool reads, itself and what stands inside it: when none of it changed, neither did the drawing. */
function toolDeps(at: Drawing, tool: ChatTool, out: unknown[]): unknown[] {
  out.push(tool, isExpanded(at, tool.id), toolNeedsAttention(tool, at.props.items));
  for (const item of at.layout.inside.get(tool.id) ?? []) {
    if (item.kind === "tool") toolDeps(at, item, out);
    else if (item.kind === "message") out.push(item, isLive(at, item), isExpanded(at, item.id));
    else if (item.kind === "thought") out.push(item, isLive(at, item));
  }
  return out;
}

/** A question's own mistakes. Ids are the transcript's: one that names something every object has finds nothing. */
const errorsOf = (at: Drawing, id: string): Record<string, string> | undefined => questionErrors(at.props.errors, id);

function drawQuestion(at: Drawing, question: ChatQuestion, tool?: ChatTool): VNode {
  return chatQuestion({
    question,
    idPrefix: at.props.idPrefix,
    primary: question.id === at.layout.oldest,
    errors: errorsOf(at, question.id),
    tool,
  });
}

function drawTool(at: Drawing, tool: ChatTool, nested: boolean): VNode {
  const { level } = at.props;
  const children = (at.layout.inside.get(tool.id) ?? []).map((item): VNode | false => {
    if (item.kind === "tool") return keyed(drawTool(at, item, true), item.id);
    if (item.kind === "message")
      return keyed(chatMessage({ message: calm(at, item), level, expanded: isExpanded(at, item.id) }), item.id);
    return item.kind === "thought" && keyed(chatThought({ thought: calm(at, item), level }), item.id);
  });
  // the cards stand in the outermost tool's block only: inside a tool they would be behind its disclosure
  const questions = nested
    ? []
    : (at.layout.asked.get(tool.id) ?? []).map((question) =>
        keyed(drawQuestion(at, question, at.layout.tools.get(question.toolId!)), question.id),
      );
  return chatTool(
    { tool, nested, expanded: isExpanded(at, tool.id), level },
    { children, questions, open: toolNeedsAttention(tool, at.props.items) },
  );
}

function drawNotice(notice: ChatNotice): VNode {
  return callout({
    status: isStatus(notice.status) ? notice.status : "idle",
    title: text(notice.title).trim() || "Notice",
    detail: text(notice.detail).trim() || undefined,
    // what happened is announced once, by the announcer: a transcript full of alerts would speak all at once
    live: false,
    class: NOTICE,
  });
}

/** What the row of a top-level tool reads besides the tool: all that stands inside it, and the questions under it. */
function blockDeps(at: Drawing, tool: ChatTool): unknown[] {
  const deps = toolDeps(at, tool, []);
  for (const question of at.layout.asked.get(tool.id) ?? [])
    deps.push(question, question.id === at.layout.oldest, errorsOf(at, question.id));
  return deps;
}

/** How a row is drawn: from what it shows, whether it has just arrived, and its key. */
type Draw<T> = (at: Drawing, item: T, enter: boolean, key: string) => VNode;

function drawRow(at: Drawing, item: ChatItem, enter: boolean): VNode {
  const { level } = at.props;
  let view: VNode;
  let className = ROW;
  if (item.kind === "message") {
    view = chatMessage({ message: calm(at, item), level, expanded: isExpanded(at, item.id) });
    if (item.from === "user") className = ROW_USER;
  } else if (item.kind === "thought") view = chatThought({ thought: calm(at, item), level });
  else if (item.kind === "tool") view = drawTool(at, item, false);
  else if (item.kind === "question") view = drawQuestion(at, item);
  else view = drawNotice(item);
  return h(
    "li",
    { key: item.id, "data-item": item.kind, "data-id": item.id, class: cn(className, enter && "animate-enter") },
    view,
  );
}

function drawAuthor(_at: Drawing, name: string, enter: boolean, key: string): VNode {
  return h(
    "li",
    { key, "data-item": "author", class: cn(ROW_AUTHOR, enter && "animate-enter") },
    // the plate is drawn from the name as it was sent; the name is read with its marks written out
    identityPlate({ name, size: "sm" }),
    h("span", { "data-part": "name", class: "num min-w-0 truncate text-xs font-medium text-ink" }, showMarks(name)),
  );
}

function drawEmpty(_at: Drawing, title: string): VNode {
  return h("li", { key: "empty", "data-item": "empty", class: ROW }, emptyState({ title }));
}

/** The agent is working and nothing in the transcript shows it yet: the cursor marks where its output will appear. */
const ACTIVITY = h(
  "li",
  { key: "activity", "data-item": "activity", class: "min-w-0 leading-5" },
  cursor(),
  h("span", { class: "sr-only" }, "Working"),
);

/**
 * The transcript as one list: `<ol data-chat data-part="items">`, a keyed `<li data-item="<kind>" data-id="<id>">`
 * per top-level item. It has no role, no tab stop and is not a live region: the scroll container around it is the
 * one named, focusable thing, and what happens is announced by `attachAnnouncer`.
 *
 * - An item with a `parentId` stands inside that tool; one whose parent is missing stands at the top level.
 * - A question that names a tool is drawn in the block of the outermost tool around it, after the evidence and never
 *   inside a `<details>`; any other question has its own row. Only the oldest open question is `primary`.
 * - The agent's name (`data-item="author"`) stands before its first row after the reader's message, and at the start.
 * - While `turn` is `running` and nothing else shows work (no live text, no running tool) and nothing waits on the
 *   reader, a last row `data-item="activity"` holds the cursor. With no items and no turn: the `empty` state.
 * - With a `cache`, a row whose item and surroundings did not change is the identical VNode as last time, the same
 *   props give the identical root, and rows that arrive after the first call enter once (`animate-enter`): a few at
 *   a time, in the transcript that was there (`chatContinues`). Another transcript in its place is drawn from nothing.
 */
export function chatThread(props: ChatThreadProps): VNode {
  const { items, turn, agent, label, level, idPrefix, errors, expanded, empty, loading, cache } = props;
  const memory = cache ? memories.get(cache) : undefined;
  const name = typeof agent?.name === "string" && agent.name.trim() !== "" ? agent.name : AGENT;
  const all = [items, turn, name, label, level, idPrefix, errors, expanded, empty, loading === true, props.class];
  if (memory?.last && same(memory.last.props, all)) return memory.last.root;

  if (memory) {
    memory.calls++;
    // what every row reads: when one of these changes, every row is drawn again (and none of them is new)
    const settings = [idPrefix, level, name];
    if (!same(memory.settings, settings)) {
      memory.settings = settings;
      memory.epoch++;
    }
  }
  const at: Drawing = { props, layout: arrange(items), running: turn === "running" };
  const { layout } = at;
  let fresh = memory !== undefined && memory.drawn && loading !== true;
  // another transcript in place of the one drawn last time: none of its rows has just arrived, and a row that
  // happens to have the id of an old one is not that row
  const before = memory?.last?.props[0] as ChatItem[] | undefined;
  const replaced = before !== undefined && before !== items && !chatContinues(before, items);
  if (replaced) fresh = false;
  if (memory && fresh) {
    // rows arrive a few at a time; a screenful at once is a transcript being put in place, and does not enter
    let arriving = 0;
    for (const item of layout.top) if (!memory.rows.has(item.id) && ++arriving > ENTER_MAX) break;
    if (arriving > ENTER_MAX) fresh = false;
  }
  let remembered = 0;
  /**
   * The row for `key`: the one drawn last time while what it reads is unchanged. `item` is what it is drawn from, `a`
   * and `b` the two things around it that its drawing reads, `deps` the rest (a tool's block).
   */
  const row = <T>(key: string, item: T, a: unknown, b: unknown, deps: unknown[] | undefined, draw: Draw<T>): VNode => {
    if (!memory) return draw(at, item, false, key);
    remembered++;
    const known = memory.rows.get(key);
    if (
      known !== undefined &&
      known.item === item &&
      known.a === a &&
      known.b === b &&
      known.epoch === memory.epoch &&
      (deps === undefined ? known.deps === undefined : known.deps !== undefined && same(known.deps, deps))
    ) {
      known.used = memory.calls;
      return known.node;
    }
    // a row keeps how it arrived: drawn again, it is still the same element
    const enter = known && !replaced ? known.enter : fresh;
    const node = draw(at, item, enter, key);
    memory.rows.set(key, { item, a, b, deps, node, enter, used: memory.calls, epoch: memory.epoch });
    return node;
  };

  const rows: VNode[] = [];
  // whether the agent's name already stands above what it is saying
  let named = false;
  for (const item of layout.top) {
    if (item.kind === "message" && item.from === "user") named = false;
    else if (item.kind !== "notice" && !named) {
      named = true;
      const key = `author:${item.id}`;
      // an id that reads like one of these keys (only a hand-made transcript has one) keeps the key
      if (!layout.ids.has(key)) rows.push(row(key, name, undefined, undefined, undefined, drawAuthor));
    }
    // beside the item itself, a row reads only this much of what is around it
    if (item.kind === "message")
      rows.push(row(item.id, item, isLive(at, item), isExpanded(at, item.id), undefined, drawRow));
    else if (item.kind === "thought") rows.push(row(item.id, item, isLive(at, item), undefined, undefined, drawRow));
    else if (item.kind === "question")
      rows.push(row(item.id, item, item.id === layout.oldest, errorsOf(at, item.id), undefined, drawRow));
    else if (item.kind === "tool") rows.push(row(item.id, item, undefined, undefined, blockDeps(at, item), drawRow));
    else rows.push(row(item.id, item, undefined, undefined, undefined, drawRow));
  }
  if (rows.length === 0 && !at.running) {
    const title = typeof empty === "string" && empty.trim() !== "" ? empty : "No messages yet";
    if (!layout.ids.has("empty")) rows.push(row("empty", title, undefined, undefined, undefined, drawEmpty));
  } else if (at.running && !layout.moving && layout.oldest === undefined && !layout.ids.has("activity"))
    rows.push(ACTIVITY);

  if (memory) {
    memory.drawn = true;
    // rows of items that are gone are let go
    if (memory.rows.size > remembered)
      for (const [key, known] of memory.rows) if (known.used !== memory.calls) memory.rows.delete(key);
    // the same rows under the same list: the list itself is the one drawn last time
    const last = memory.last;
    if (last && last.label === label && last.class === props.class && same(last.rows, rows)) {
      last.props = all;
      return last.root;
    }
  }
  const root = h(
    "ol",
    { "data-chat": "", "data-part": "items", "aria-label": label || undefined, class: cn(THREAD, props.class) },
    rows,
  );
  if (memory) memory.last = { props: all, rows, label, class: props.class, root };
  return root;
}

/* ── the controller ── */

export interface ChatHandlers {
  /** The transcript's items as they are now (`() => state.items`): a form is read against its question's fields. */
  items(): ChatItem[];
  /** The reader answered a question. Hand it to the store (`chat.answer(id, answer)`). */
  onAnswer(questionId: string, answer: ChatAnswer): void;
  /** A form was sent with mistakes in it: messages by field key, to pass back as `errors[questionId]`. */
  onInvalid?(questionId: string, errors: Record<string, string>): void;
  /** The reader changed a field of a question's form: the message under that field has had its say. */
  onEdit?(questionId: string, fieldKey: string): void;
  /** Opens a link or a question's page for the reader, in place of the browser (a webview has its own way). Throw or reject: not opened. */
  onOpen?(href: string): void | Promise<void>;
  /** Copies text for the reader, in place of the clipboard of the page (a webview may refuse it). Throw or reject: not copied. */
  onCopy?(text: string): void | Promise<void>;
  /** "Show all" was pressed on an item: add its id to `expanded`. */
  onExpand?(itemId: string): void;
  /** The composer's text area, if there is one: where focus goes after the last question is answered. */
  composer?(): HTMLElement | null;
}

const CONTROL =
  "button:not(:disabled), input:not(:disabled):not([type=hidden]), select:not(:disabled), textarea:not(:disabled), a[href], summary, [tabindex]:not([tabindex='-1'])";

/** The first thing in a question card that takes focus: its first field, or its first button. Null when it has none. */
export function questionControl(card: Element): HTMLElement | null {
  return card.querySelector<HTMLElement>(CONTROL);
}

/** The card of a question inside `root`, open or ended. Ids are compared as text, so any id is safe to ask for. */
export function questionCard(root: ParentNode, questionId: string): HTMLElement | null {
  for (const card of root.querySelectorAll<HTMLElement>("[data-question]"))
    if (card.dataset.question === questionId) return card;
  return null;
}

const isCoarse = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches === true;
/** A control text is typed into: focus on it raises the keyboard of a phone over what the reader is looking at. */
const TYPED =
  "textarea, input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=reset])";

/**
 * Make a transcript drawn by `chatThread` work. One call serves everything inside `root`, including what is drawn
 * later, and survives the transcript being drawn again; attach it once and keep the handlers object (it is read when
 * something happens, so its members may change, and `onOpen` / `onCopy` may come and go).
 *
 * - Questions answer (`attachQuestion`): `onAnswer`, `onInvalid`, the guard against presses nobody meant.
 * - A change in a question's form reports `onEdit(questionId, fieldKey)`; in its answer in words,
 *   `onEdit(questionId, "other")`.
 * - With `onOpen`, a press on a link calls it with the address instead of following the link; without it the browser
 *   follows the link. Links inside the page (`#…`) are always the browser's.
 * - Copy buttons copy (`attachCopy`). With `onCopy`, the text is handed to it instead of the page's clipboard.
 * - "Show all" (`[data-expand]`) reports `onExpand(itemId)`.
 * - Focus is never left on nothing. After the reader answers from inside a card, it goes to the first control of
 *   the next open question, else to the `composer`, else to the line the question left behind (where the pointer is a
 *   finger, a field or the composer is passed over: focus there would raise the keyboard). When the card that holds
 *   focus ends some other way (the agent withdrew it, the turn ended), focus goes to that line. When "Show all" goes
 *   away under it, focus goes to the row it opened from. Focus is never moved because a question appeared, and never
 *   while it is somewhere else.
 *
 * Returns a cleanup function.
 */
export function attachChat(root: HTMLElement, on: ChatHandlers): () => void {
  const doc = root.ownerDocument;
  let live = true;
  /** The question whose card holds focus, and the control in it that does. */
  let held: { id: string; el: Element } | null = null;
  /** The question the reader has just answered from inside its card: where focus goes next is theirs to expect. */
  let answered: string | null = null;

  const hasFrames = typeof requestAnimationFrame === "function";
  const frames = new Set<number>();
  const frame = (fn: () => void) => {
    const handle: number = hasFrames ? requestAnimationFrame(run) : (setTimeout(run, 16) as unknown as number);
    function run() {
      frames.delete(handle);
      if (live) fn();
    }
    frames.add(handle);
  };
  /** Focus is on nothing: the page itself is all that has it. */
  const adrift = () => {
    const active = doc.activeElement;
    return active === null || active === doc.body || active === doc.documentElement || !active.isConnected;
  };

  /* focus */

  const hold = (next: typeof held) => {
    held = next;
    if (next?.id !== answered) answered = null;
  };
  const within = (node: unknown): typeof held => {
    if (!(node instanceof Element) || !root.contains(node)) return null;
    const card = node.closest<HTMLElement>("[data-question]");
    const id = card && root.contains(card) ? card.dataset.question : undefined;
    return id === undefined ? null : { id, el: node };
  };
  const focusin = (e: FocusEvent) => hold(within(e.target));
  const focusout = (e: FocusEvent) => {
    if (e.relatedTarget instanceof Node) return hold(within(e.relatedTarget));
    // Nothing takes the focus over. Either the reader put it down (the control is still there afterwards), or the
    // control is being taken away, which is what `mend` is for.
    const left = e.target;
    queueMicrotask(() => {
      if (held && held.el === left && held.el.isConnected && doc.activeElement !== left) hold(null);
    });
  };

  /** The control that held focus is gone and nothing has it now: put it where the reader would look for it. */
  const mend = () => {
    if (!live || !held) return;
    if (!adrift()) {
      // focus is somewhere real. Outside the transcript, the reader has moved on.
      if (!root.contains(doc.activeElement)) hold(null);
      return;
    }
    // the control is still there: nothing was taken away (the reader let go of it, or nothing has been drawn yet)
    if (held.el.isConnected) return;
    const { id } = held;
    const mine = answered === id;
    hold(null);
    answered = null;
    const card = questionCard(root, id);
    let target: HTMLElement | null = null;
    if (mine) {
      const coarse = isCoarse();
      const next = on.items().find((item) => isOpenQuestion(item) && item.id !== id);
      const nextCard = next && questionCard(root, next.id);
      const control = nextCard ? questionControl(nextCard) : null;
      // under a finger, nothing that takes typed text is focused for the reader: not a field, not the composer
      target = coarse ? (control && !control.matches(TYPED) ? control : null) : control || (on.composer?.() ?? null);
    }
    target ??= card && (card.querySelector<HTMLElement>("[data-part=outcome]") ?? questionControl(card));
    target?.focus();
  };
  const observer = typeof MutationObserver === "undefined" ? null : new MutationObserver(() => void (held && mend()));
  observer?.observe(root, { childList: true, subtree: true });

  /* questions */

  const offQuestions = attachQuestion(root, {
    onAnswer: (id, answer) => {
      const card = questionCard(root, id);
      const active = doc.activeElement;
      const inside = held?.id === id || (card !== null && active !== null && card.contains(active));
      if (inside) {
        if (held?.id !== id) held = { id, el: active! };
        answered = id;
      }
      on.onAnswer(id, answer);
      // two frames: the shell draws the answer first, then focus is looked for
      if (inside)
        frame(() =>
          frame(() => {
            mend();
            // drawn or not by now, what happens to this card later is no longer the reader's doing
            if (answered === id) answered = null;
          }),
        );
    },
    question: (id) => findQuestion(on.items(), id),
    onInvalid: (id, errors) => on.onInvalid?.(id, errors),
    // read when a page is opened: without one, the card opens a window itself
    get onOpen() {
      return on.onOpen ? (href: string) => on.onOpen!(href) : undefined;
    },
  });

  /* presses */

  const click = (e: MouseEvent) => {
    if (!(e.target instanceof Element)) return;
    const inRoot = <T extends Element>(selector: string) => {
      const found = (e.target as Element).closest<T>(selector);
      return found && root.contains(found) ? found : null;
    };
    const more = inRoot<HTMLElement>("[data-expand]");
    if (more) {
      // the button goes away with the limit it lifts: focus returns to the row it was opened from
      const back = doc.activeElement === more ? more.closest("details")?.querySelector<HTMLElement>("summary") : null;
      on.onExpand?.(more.getAttribute("data-expand") ?? "");
      if (back) frame(() => frame(() => void (!more.isConnected && adrift() && back.isConnected && back.focus())));
      return;
    }
    // a copy button is `attachCopy`'s, below
    if (inRoot("[data-copy]")) return;
    const link = inRoot<HTMLAnchorElement>("a[href]");
    if (!link || !on.onOpen || e.defaultPrevented || e.button !== 0) return;
    if ((link.getAttribute("href") ?? "").startsWith("#")) return;
    e.preventDefault();
    try {
      const opened = on.onOpen(link.href);
      if (opened && typeof opened.then === "function") opened.then(undefined, () => {});
    } catch {
      // not opened: there is nothing to put right in a transcript
    }
  };

  const edit = (e: Event) => {
    if (!on.onEdit || !(e.target instanceof Element)) return;
    const card = e.target.closest("form[data-question-form]")?.closest<HTMLElement>("[data-question]");
    const id = card && root.contains(card) ? card.dataset.question : undefined;
    if (id === undefined) return;
    const ask = findQuestion(on.items(), id)?.ask;
    // the answer in words beside a question's options has one message of its own
    if (ask?.type === "options" && e.target.matches("[data-other]")) return on.onEdit(id, OTHER_ANSWER_KEY);
    if (ask?.type !== "form" || !Array.isArray(ask.fields)) return;
    // the fields as the card drew them: a control answers to its field's place among these
    const field = schemaFieldAt(e.target, ask.fields.filter(Boolean));
    if (field) on.onEdit(id, field.key);
  };

  root.addEventListener("click", click);
  root.addEventListener("input", edit);
  root.addEventListener("change", edit);
  root.addEventListener("focusin", focusin);
  root.addEventListener("focusout", focusout);
  const offCopy = attachCopy(root, {
    // read when a button is pressed: without one, the page's clipboard is used
    get write() {
      return on.onCopy ? (text: string) => on.onCopy!(text) : undefined;
    },
  });
  return () => {
    live = false;
    observer?.disconnect();
    for (const handle of frames) {
      if (hasFrames) cancelAnimationFrame(handle);
      else clearTimeout(handle);
    }
    frames.clear();
    offQuestions();
    offCopy();
    root.removeEventListener("click", click);
    root.removeEventListener("input", edit);
    root.removeEventListener("change", edit);
    root.removeEventListener("focusin", focusin);
    root.removeEventListener("focusout", focusout);
  };
}

/* ── the mistakes a thread holds ── */

/** Pure helper: `errors` with one question's messages replaced (what `onInvalid` reported). No messages: the question is left out. */
export function withErrors(errors: ChatErrors, questionId: string, messages: Record<string, string>): ChatErrors {
  // ids and keys are the transcript's: entries are written as entries, so no name is special
  const entries = Object.entries(errors).filter(([id]) => id !== questionId);
  if (Object.keys(messages).length > 0) entries.push([questionId, messages]);
  return Object.fromEntries(entries);
}

/** Pure helper: `errors` without the message of one field (the reader changed it: `onEdit`). The same object when there was none. */
export function withoutError(errors: ChatErrors, questionId: string, fieldKey: string): ChatErrors {
  if (!Object.hasOwn(errors, questionId) || !Object.hasOwn(errors[questionId], fieldKey)) return errors;
  const messages = Object.fromEntries(Object.entries(errors[questionId]).filter(([key]) => key !== fieldKey));
  return withErrors(errors, questionId, messages);
}

/** Pure helper: `errors` of the questions that are still open. The same object when every one of them is. */
export function openErrors(errors: ChatErrors, items: ChatItem[]): ChatErrors {
  const ids = Object.keys(errors);
  if (ids.length === 0) return errors;
  const open = new Set<string>();
  for (const item of items) if (isOpenQuestion(item)) open.add(item.id);
  if (ids.every((id) => open.has(id))) return errors;
  return Object.fromEntries(ids.filter((id) => open.has(id)).map((id) => [id, errors[id]]));
}

/** Pure helper: one question's messages out of `errors`, for a card drawn on its own (`chatQuestion`'s `errors`). Undefined when it has none. */
export function questionErrors(errors: ChatErrors | undefined, questionId: string): Record<string, string> | undefined {
  // ids are the transcript's: one that names something every object has finds nothing
  return errors && Object.hasOwn(errors, questionId) ? errors[questionId] : undefined;
}

/* ── what a mounted thread holds ── */

/** What a shell keeps for one mounted thread, beside its cache. Start it and follow the transcript with `threadHeld`. */
export interface ChatThreadHeld {
  /** The transcript it was last drawn from. */
  items: ChatItem[];
  /** Form mistakes of the questions that are still open: `chatThread`'s `errors`. */
  errors: ChatErrors;
  /** The items whose limits the reader lifted: `chatThread`'s `expanded`. */
  expanded: ReadonlySet<string>;
  /** How many transcripts have stood here before this one. Make it part of `idPrefix` and of the thread's key. */
  epoch: number;
}

const NOTHING_EXPANDED: ReadonlySet<string> = new Set();

/**
 * Pure helper: what a mounted thread holds, for the transcript it is about to draw. Call it with what was held last
 * time (nothing, the first time) and the items now. The same items give the same object. While the transcript
 * continues (`chatContinues`), the mistakes of questions that have ended are let go (`openErrors`). When another
 * transcript stands in its place, nothing is carried over and `epoch` goes up by one: draw the thread under an
 * `idPrefix` and a key that include it, so no field, no id and no open disclosure of the old one is reused.
 */
export function threadHeld(held: ChatThreadHeld | undefined, items: ChatItem[]): ChatThreadHeld {
  if (!held) return { items, errors: {}, expanded: NOTHING_EXPANDED, epoch: 0 };
  if (held.items === items) return held;
  if (!chatContinues(held.items, items))
    return { items, errors: {}, expanded: NOTHING_EXPANDED, epoch: held.epoch + 1 };
  return { ...held, items, errors: openErrors(held.errors, Array.isArray(items) ? items : []) };
}

/**
 * Pure helper: what a card on its own holds for the question it is about to draw (a shell's `ChatQuestion`): `threadHeld`
 * for a transcript of that one question. `errors` holds its form's mistakes (read them with `questionErrors`), and
 * `epoch` goes up when another question stands in its place, also under the same id. The same question handed in as
 * a new object, with nothing to let go of, gives back what was held.
 */
export function questionHeld(held: ChatThreadHeld | undefined, question: ChatQuestion): ChatThreadHeld {
  if (!held) return threadHeld(undefined, [question]);
  if (held.items.length === 1 && held.items[0] === question) return held;
  const next = threadHeld(held, [question]);
  return next.epoch === held.epoch && next.errors === held.errors ? held : next;
}

/** Pure helper: what is held after a form was sent with mistakes (`onInvalid`): that question's messages are replaced. */
export function heldInvalid(
  held: ChatThreadHeld,
  questionId: string,
  messages: Record<string, string>,
): ChatThreadHeld {
  return { ...held, errors: withErrors(held.errors, questionId, messages) };
}

/** Pure helper: what is held after the reader changed a field (`onEdit`). The same object when that field had no message. */
export function heldEdited(held: ChatThreadHeld, questionId: string, fieldKey: string): ChatThreadHeld {
  const errors = withoutError(held.errors, questionId, fieldKey);
  return errors === held.errors ? held : { ...held, errors };
}

/** Pure helper: what is held after "Show all" on an item (`onExpand`). The same object when its limits were lifted already. */
export function heldExpanded(held: ChatThreadHeld, itemId: string): ChatThreadHeld {
  return held.expanded.has(itemId) ? held : { ...held, expanded: new Set([...held.expanded, itemId]) };
}
