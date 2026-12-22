import type { Status } from "../status";
import { schemaFields, type SchemaField, type SchemaValue } from "../ui/schema-fields";
import { addNotice, answerOutcome, appendChunk, findTool, setPlan, upsertTool, type ChatAsk, type ChatAskOption, type ChatAnswer, type ChatChunkKind, type ChatCommand, type ChatEnd, type ChatOption, type ChatOptionChoice, type ChatPart, type ChatPlanEntry, type ChatQuestionInput, type ChatState, type ChatToolContent, type ChatToolLocation, type ChatToolPatch, type ChatUsage } from "./chat-model";
import type { ChatWithdrawn } from "./chat-store";

/* ── what arrives ── */

/** The protocol's free-form extension field. */
export type AcpMeta = Record<string, unknown> | null;

/** The payload of an embedded `resource` block: text, or bytes as base64. */
export interface AcpEmbeddedResource {
  uri: string;
  text?: string | null;
  blob?: string | null;
  mimeType?: string | null;
}

/** One block of content as an agent sends it: `text`, `image`, `audio`, `resource_link`, `resource`, or something newer. */
export interface AcpContentBlock {
  type: string;
  text?: string | null;
  /** Base64, for `image` and `audio`. */
  data?: string | null;
  mimeType?: string | null;
  uri?: string | null;
  name?: string | null;
  title?: string | null;
  description?: string | null;
  resource?: AcpEmbeddedResource | null;
  _meta?: AcpMeta;
}

/** One item of a tool call's content: `content`, `diff`, `terminal`, `session`, or something newer. */
export interface AcpToolCallContent {
  type: string;
  content?: AcpContentBlock | null;
  path?: string | null;
  oldText?: string | null;
  newText?: string | null;
  terminalId?: string | null;
  sessionId?: string | null;
  _meta?: AcpMeta;
}

export interface AcpToolCallLocation {
  path: string;
  line?: number | null;
  _meta?: AcpMeta;
}

/** A tool call or a change to one (`tool_call`, `tool_call_update`, and the `toolCall` of a permission request). */
export interface AcpToolCallUpdate {
  toolCallId: string;
  title?: string | null;
  name?: string | null;
  kind?: string | null;
  /** `pending`, `in_progress`, `completed`, `failed`, or something newer. */
  status?: string | null;
  content?: AcpToolCallContent[] | null;
  locations?: AcpToolCallLocation[] | null;
  rawInput?: unknown;
  rawOutput?: unknown;
  _meta?: AcpMeta;
}

/** A choice of a select option, or a group of choices (then `options` holds them and `name` is the group's label). */
export interface AcpConfigChoice {
  value?: string | null;
  name: string;
  description?: string | null;
  group?: string | null;
  options?: AcpConfigChoice[] | null;
  _meta?: AcpMeta;
}

/** A session configuration option: `type` is `select` or `boolean`. */
export interface AcpConfigOption {
  id: string;
  name: string;
  description?: string | null;
  category?: string | null;
  type: string;
  currentValue?: string | boolean | null;
  options?: AcpConfigChoice[] | null;
  _meta?: AcpMeta;
}

export interface AcpSessionMode {
  id: string;
  name: string;
  description?: string | null;
  _meta?: AcpMeta;
}

/** The older way to offer modes: the list comes once, with the session. */
export interface AcpSessionModeState {
  currentModeId: string;
  availableModes: AcpSessionMode[];
  _meta?: AcpMeta;
}

/** One `session/update`: `sessionUpdate` names the variant and its fields sit beside it. */
export interface AcpSessionUpdate {
  sessionUpdate: string;
  _meta?: AcpMeta;
  [key: string]: unknown;
}

/** The params of `session/update`. */
export interface AcpSessionNotification {
  sessionId: string;
  update: AcpSessionUpdate;
  _meta?: AcpMeta;
}

/** What `session/new`, `session/load` and `session/resume` answer with, as far as the chat uses it. */
export interface AcpSessionStart {
  sessionId?: string | null;
  modes?: AcpSessionModeState | null;
  configOptions?: AcpConfigOption[] | null;
  _meta?: AcpMeta;
}

/** Which blocks the agent accepts in a prompt beyond text and links. */
export interface AcpPromptCapabilities {
  image?: boolean | null;
  audio?: boolean | null;
  embeddedContext?: boolean | null;
}

/** The part of the `initialize` response the chat uses. */
export interface AcpInitialize {
  agentInfo?: { name: string; title?: string | null; version?: string | null } | null;
  agentCapabilities?: { promptCapabilities?: AcpPromptCapabilities | null } | null;
}

export interface AcpPermissionOption {
  optionId: string;
  name: string;
  /** `allow_once`, `allow_always`, `reject_once`, `reject_always`, or something newer. */
  kind?: string | null;
  _meta?: AcpMeta;
}

/** The params of `session/request_permission`. */
export interface AcpPermissionRequest {
  sessionId: string;
  toolCall: AcpToolCallUpdate;
  options: AcpPermissionOption[];
  _meta?: AcpMeta;
}

/** The params of `elicitation/create`: `mode` is `form` (with `requestedSchema`), `url` (with `url`, `elicitationId`), or something newer. */
export interface AcpElicitationRequest {
  mode: string;
  message?: string | null;
  /** Absent for an elicitation that belongs to a request rather than a session. */
  sessionId?: string | null;
  toolCallId?: string | null;
  _meta?: AcpMeta;
  [key: string]: unknown;
}

/** The params of `elicitation/complete`. */
export interface AcpElicitationComplete {
  elicitationId: string;
  _meta?: AcpMeta;
}

/** The result of `session/prompt`. */
export interface AcpPromptResponse {
  stopReason?: string | null;
  _meta?: AcpMeta;
}

/* ── what is sent ── */

export interface AcpPermissionSelected {
  outcome: "selected";
  optionId: string;
}

export interface AcpPermissionCancelled {
  outcome: "cancelled";
}

/** The result of `session/request_permission`. */
export interface AcpPermissionResponse {
  outcome: AcpPermissionSelected | AcpPermissionCancelled;
}

export type AcpContentValue = string | number | boolean | string[];

export interface AcpElicitationAccept {
  action: "accept";
  /** Always present for a form (`{}` when nothing was filled in), absent for a page. */
  content?: Record<string, AcpContentValue>;
}

export interface AcpElicitationDecline {
  action: "decline";
}

export interface AcpElicitationCancel {
  action: "cancel";
}

/** The result of `elicitation/create`. */
export type AcpElicitationResponse = AcpElicitationAccept | AcpElicitationDecline | AcpElicitationCancel;

export interface AcpTextBlock {
  type: "text";
  text: string;
}

export interface AcpImageBlock {
  type: "image";
  data: string;
  mimeType: string;
}

export interface AcpResourceLinkBlock {
  type: "resource_link";
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
}

export interface AcpResourceBlock {
  type: "resource";
  resource: { uri: string; text: string; mimeType?: string };
}

/** A block of a prompt as it is sent to the agent. */
export type AcpPromptBlock = AcpTextBlock | AcpImageBlock | AcpResourceLinkBlock | AcpResourceBlock;

export interface AcpSetModeRequest {
  method: "session/set_mode";
  params: { sessionId: string; modeId: string };
}

export interface AcpSetSelectRequest {
  method: "session/set_config_option";
  params: { sessionId: string; configId: string; value: string };
}

export interface AcpSetToggleRequest {
  method: "session/set_config_option";
  params: { sessionId: string; configId: string; type: "boolean"; value: boolean };
}

/** The request that changes an option on the agent. */
export type AcpOptionRequest = AcpSetModeRequest | AcpSetSelectRequest | AcpSetToggleRequest;

/** One streamed chunk, read: which stream, the content, and the protocol ids it carried. */
export interface AcpChunk {
  kind: ChatChunkKind;
  part: ChatPart;
  messageId?: string;
  /** The `toolCallId` of the tool this output belongs to (a subagent's), as the agent named it. */
  parentToolCallId?: string;
}

/** What `acpPermission` gives: the state with the request's tool call merged in, and the question to `ask`. */
export interface AcpAsked {
  state: ChatState;
  question: ChatQuestionInput;
}

export interface AcpElicitationOptions {
  /** Fold a `<key>_custom` text field into its choice field as "Other" (see `foldOther`). Default true. */
  otherField?: boolean;
}

/* ── tables: every enum is open, so each is a lookup keyed on the protocol's word ── */

const CHUNK_KIND: Record<string, ChatChunkKind> = {
  user_message_chunk: "user",
  agent_message_chunk: "agent",
  agent_thought_chunk: "thought",
};

/** A status the table does not know reads `idle`; no status at all leaves the tool as it is (`queued` when new). */
const TOOL_STATUS: Record<string, Status> = {
  pending: "queued",
  in_progress: "running",
  completed: "done",
  failed: "failed",
};

const PLAN_STATUS: Record<string, Status> = { pending: "queued", in_progress: "running", completed: "done" };
const PLAN_PRIORITY: Record<string, ChatPlanEntry["priority"]> = { high: "high", medium: "medium", low: "low" };
const NOTICE_STATUS: Record<string, Status> = { info: "idle", warning: "blocked", error: "failed" };

const OPTION_KIND: Record<string, Pick<ChatAskOption, "intent" | "lasting">> = {
  allow_once: { intent: "allow" },
  allow_always: { intent: "allow", lasting: true },
  reject_once: { intent: "reject" },
  reject_always: { intent: "reject", lasting: true },
};

/** The image types every browser draws. Anything else is named, not shown. */
const IMAGE_MIME: Record<string, string> = {
  "image/png": "image/png",
  "image/jpeg": "image/jpeg",
  "image/gif": "image/gif",
  "image/webp": "image/webp",
};

/** Where a link in the transcript may point. Anything else is shown as a file name, not as a link. */
const LINK_SCHEME: Record<string, true> = { "http:": true, "https:": true, "file:": true, "mailto:": true };
/** Where a page the agent asks the reader to open may be. */
const PAGE_SCHEME: Record<string, true> = { "http:": true, "https:": true };

const OTHER_LABEL: Record<string, string> = { audio: "Audio", image: "Image" };
const TOOL_CONTENT_LABEL: Record<string, string> = { terminal: "Terminal output", session: "Subagent" };
const UNSUPPORTED_CONTENT = "Unsupported content";

/** What an error code of a failed turn means to the reader. Other codes show the agent's own message. */
const ERROR_TEXT: Record<string, { message: string; retryable?: boolean }> = {
  "-32000": { message: "Sign-in required", retryable: false },
  "-32002": { message: "Session not found", retryable: false },
};
const ERROR_KIND: Record<string, { message: string; retryable?: boolean }> = {
  rate_limit: { message: "Rate limited", retryable: true },
};
const REQUEST_CANCELLED = -32800;
const STOP_REASON: Record<string, true> = {
  end_turn: true,
  max_tokens: true,
  max_turn_requests: true,
  refusal: true,
  cancelled: true,
};

const PERMISSION = "session/request_permission";
const ELICITATION = "elicitation/create";
const MESSAGE_MAX = 300;

/* ── small tools ── */

type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const own = (record: Json, key: string): unknown => (Object.hasOwn(record, key) ? record[key] : undefined);
/** A string with something in it, else undefined. */
const words = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value : undefined;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** How deep `same` looks. Anything nested deeper (or looping back on itself) counts as different, which is always safe. */
const SAME_DEPTH = 64;

/** True when two JSON values say the same thing. */
function same(a: unknown, b: unknown, depth = 0): boolean {
  if (a === b) return true;
  if (depth >= SAME_DEPTH) return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => same(v, b[i], depth + 1));
  if (!isRecord(a) || !isRecord(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && same(a[key], b[key], depth + 1))
  );
}

function scheme(uri: string): string | undefined {
  try {
    return new URL(uri).protocol;
  } catch {
    return undefined;
  }
}

/** The Claude adapter's own notes on an update or a tool call. */
function claudeMeta(value: Json): Json {
  const meta = value._meta;
  const claude = isRecord(meta) ? meta.claudeCode : undefined;
  return isRecord(claude) ? claude : {};
}

/* ── content ── */

/** What a file is called in the transcript: the path of a `file:` address (`C:/…` for a Windows one), else the address itself. */
function fileName(uri: string): string {
  if (scheme(uri) !== "file:") return uri;
  try {
    return decodeURIComponent(new URL(uri).pathname).replace(/^\/(?=[A-Za-z]:\/)/, "") || uri;
  } catch {
    return uri;
  }
}

/**
 * One content block as a transcript part, or null for something that is not a block. Images become `data:` addresses
 * (png, jpeg, gif and webp only); a `resource_link` becomes a link when it points somewhere a link may go (http,
 * https, file, mailto) and a file name otherwise; an embedded `resource` becomes a file; audio and anything unknown
 * become a word.
 */
export function acpPart(block: unknown): ChatPart | null {
  if (!isRecord(block)) return null;
  const type = block.type;
  if (type === "text") return typeof block.text === "string" ? { type: "text", text: block.text } : null;
  if (type === "image") {
    const mime = typeof block.mimeType === "string" ? own(IMAGE_MIME, block.mimeType.trim().toLowerCase()) : undefined;
    // a `data:` address takes the standard alphabet only: the URL-safe one is rewritten, anything else is refused
    const data =
      typeof block.data === "string" ? block.data.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/") : "";
    if (typeof mime !== "string" || data === "" || !/^[A-Za-z0-9+/]+={0,2}$/.test(data))
      return { type: "other", label: OTHER_LABEL.image };
    return { type: "image", src: `data:${mime};base64,${data}` };
  }
  if (type === "resource_link") {
    const uri = words(block.uri);
    const label = words(block.title) ?? words(block.name) ?? uri;
    if (label === undefined) return { type: "other", label: UNSUPPORTED_CONTENT };
    const mime = words(block.mimeType);
    if (uri === undefined || own(LINK_SCHEME, scheme(uri) ?? "") !== true)
      return { type: "file", name: label, ...(mime !== undefined && { mime }) };
    const detail = words(block.description);
    return { type: "link", href: uri, label, ...(detail !== undefined && { detail }) };
  }
  if (type === "resource") {
    const resource = block.resource;
    if (!isRecord(resource) || words(resource.uri) === undefined) return { type: "other", label: UNSUPPORTED_CONTENT };
    const mime = words(resource.mimeType);
    return {
      type: "file",
      name: fileName(resource.uri as string),
      ...(typeof resource.text === "string" && { text: resource.text }),
      ...(mime !== undefined && { mime }),
    };
  }
  const label = typeof type === "string" ? own(OTHER_LABEL, type) : undefined;
  return { type: "other", label: typeof label === "string" ? label : UNSUPPORTED_CONTENT };
}

/** A chunk update, read; null for any other update. Used by `acpUpdate`, and by a store that must look at a chunk first. */
export function acpChunk(notification: AcpSessionNotification): AcpChunk | null {
  const update = isRecord(notification) ? notification.update : undefined;
  if (!isRecord(update) || typeof update.sessionUpdate !== "string") return null;
  const kind = own(CHUNK_KIND, update.sessionUpdate) as ChatChunkKind | undefined;
  const part = kind === undefined ? null : acpPart(update.content);
  if (kind === undefined || part === null) return null;
  const messageId = words(update.messageId);
  const parentToolCallId = words(claudeMeta(update).parentToolUseId);
  return {
    kind,
    part,
    ...(messageId !== undefined && { messageId }),
    ...(parentToolCallId !== undefined && { parentToolCallId }),
  };
}

/** The generated id of the tool an update says it belongs to, when the transcript has that tool. */
function parentOf(state: ChatState, value: Json): string | undefined {
  const parent = words(claudeMeta(value).parentToolUseId);
  return parent === undefined ? undefined : findTool(state, parent)?.id;
}

function toolContent(items: unknown): ChatToolContent[] {
  const out: ChatToolContent[] = [];
  for (const item of list(items)) {
    if (!isRecord(item)) continue;
    if (item.type === "content") {
      const part = acpPart(item.content);
      if (part) out.push({ type: "parts", parts: [part] });
    } else if (item.type === "diff" && typeof item.path === "string" && typeof item.newText === "string") {
      out.push({
        type: "diff",
        path: item.path,
        oldText: typeof item.oldText === "string" ? item.oldText : null,
        newText: item.newText,
      });
    } else {
      const label = typeof item.type === "string" ? own(TOOL_CONTENT_LABEL, item.type) : undefined;
      out.push({ type: "parts", parts: [{ type: "other", label: (label as string) ?? UNSUPPORTED_CONTENT }] });
    }
  }
  return out;
}

function toolLocations(items: unknown): ChatToolLocation[] {
  const out: ChatToolLocation[] = [];
  for (const item of list(items)) {
    if (!isRecord(item) || typeof item.path !== "string" || item.path === "") continue;
    const line = typeof item.line === "number" && Number.isFinite(item.line) ? item.line : undefined;
    out.push({ path: item.path, ...(line !== undefined && { line }) });
  }
  return out;
}

/**
 * A `tool_call`, `tool_call_update` or the `toolCall` of a permission request as a patch for `upsertTool`; null when
 * it names no tool. Absent and `null` fields are left out (unchanged), and so is `content`, `locations`, input or
 * output that says what the tool already holds, so a repeated update changes nothing.
 */
export function acpToolPatch(state: ChatState, toolCall: AcpToolCallUpdate): ChatToolPatch | null {
  if (!isRecord(toolCall) || typeof toolCall.toolCallId !== "string" || toolCall.toolCallId === "") return null;
  const known = findTool(state, toolCall.toolCallId);
  const claude = claudeMeta(toolCall);
  const patch: ChatToolPatch = { toolCallId: toolCall.toolCallId };
  const title = words(toolCall.title);
  const name = words(toolCall.name) ?? words(claude.toolName);
  const toolKind = words(toolCall.kind) ?? (known ? undefined : words(claude.toolName));
  const parentId = parentOf(state, toolCall);
  if (title !== undefined) patch.title = title;
  if (name !== undefined) patch.name = name;
  if (toolKind !== undefined) patch.toolKind = toolKind;
  if (typeof toolCall.status === "string") patch.status = (own(TOOL_STATUS, toolCall.status) as Status) ?? "idle";
  if (Array.isArray(toolCall.content)) {
    const content = toolContent(toolCall.content);
    if (!known || !same(known.content, content)) patch.content = content;
  }
  if (Array.isArray(toolCall.locations)) {
    const locations = toolLocations(toolCall.locations);
    if (!known || !same(known.locations, locations)) patch.locations = locations;
  }
  if (toolCall.rawInput != null && !(known && same(known.input, toolCall.rawInput))) patch.input = toolCall.rawInput;
  if (toolCall.rawOutput != null && !(known && same(known.output, toolCall.rawOutput)))
    patch.output = toolCall.rawOutput;
  if (parentId !== undefined) patch.parentId = parentId;
  return patch;
}

/* ── session/update ── */

type UpdateHandler = (state: ChatState, update: Json) => ChatState;

function chunkUpdate(state: ChatState, update: Json): ChatState {
  // only the update matters to `acpChunk`: the session it came for was checked by whoever called
  const chunk = acpChunk({ sessionId: "", update: update as AcpSessionUpdate });
  if (!chunk) return state;
  const parent = chunk.parentToolCallId === undefined ? undefined : findTool(state, chunk.parentToolCallId)?.id;
  return appendChunk(state, chunk.kind, chunk.part, { messageId: chunk.messageId, parentId: parent });
}

function toolUpdate(state: ChatState, update: Json): ChatState {
  const patch = acpToolPatch(state, update as unknown as AcpToolCallUpdate);
  return patch ? upsertTool(state, patch) : state;
}

function planUpdate(state: ChatState, update: Json): ChatState {
  const entries: ChatPlanEntry[] = [];
  for (const entry of list(update.entries)) {
    if (!isRecord(entry) || typeof entry.content !== "string") continue;
    const status = typeof entry.status === "string" ? own(PLAN_STATUS, entry.status) : undefined;
    const priority = typeof entry.priority === "string" ? own(PLAN_PRIORITY, entry.priority) : undefined;
    entries.push({
      title: entry.content,
      status: (status as Status) ?? "idle",
      ...(priority !== undefined && { priority: priority as ChatPlanEntry["priority"] }),
    });
  }
  return setPlan(state, entries.length > 0 ? entries : null);
}

function commandsUpdate(state: ChatState, update: Json): ChatState {
  if (!Array.isArray(update.availableCommands)) return state;
  const commands: ChatCommand[] = [];
  for (const command of update.availableCommands) {
    if (!isRecord(command) || words(command.name) === undefined) continue;
    if (commands.some((known) => known.name === command.name)) continue; // a name is listed once
    const detail = words(command.description);
    const hint = isRecord(command.input) ? words(command.input.hint) : undefined;
    commands.push({
      name: command.name as string,
      ...(detail !== undefined && { detail }),
      ...(hint !== undefined && { hint }),
    });
  }
  return same(state.commands, commands) ? state : { ...state, commands };
}

const isModeOption = (option: ChatOption): boolean => option.category === "mode" && option.kind === "select";

function modeUpdate(state: ChatState, update: Json): ChatState {
  const value = words(update.currentModeId);
  const index = state.options.findIndex(isModeOption);
  if (value === undefined || index < 0 || state.options[index].value === value) return state;
  const options = state.options.slice();
  options[index] = { ...options[index], value } as ChatOption;
  return { ...state, options };
}

function configUpdate(state: ChatState, update: Json): ChatState {
  if (!Array.isArray(update.configOptions)) return state;
  let options = acpOptions(update.configOptions as AcpConfigOption[]);
  // modes the session came with are not config options: a list without a mode leaves them where they are
  if (!options.some(isModeOption)) {
    const taken = new Set(options.map((option) => option.id));
    options = [...state.options.filter((option) => isModeOption(option) && !taken.has(option.id)), ...options];
  }
  return same(state.options, options) ? state : { ...state, options };
}

function infoUpdate(state: ChatState, update: Json): ChatState {
  // only `null` clears and only a string sets: anything else is not a title, and is treated as absent
  if (update.title !== null && typeof update.title !== "string") return state;
  const title = words(update.title);
  if (title === state.title) return state;
  if (title !== undefined) return { ...state, title };
  const next = { ...state };
  delete next.title;
  return next;
}

/** A session's running cost as text. Money is written the way the reader's locale writes it. */
function costText(cost: unknown): string | undefined {
  if (!isRecord(cost) || typeof cost.amount !== "number" || !Number.isFinite(cost.amount)) return undefined;
  const unit = words(cost.currency)?.trim();
  if (unit !== undefined && /^[A-Za-z]{3}$/.test(unit)) {
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency: unit.toUpperCase() }).format(cost.amount);
    } catch {
      // three letters that are not a currency: written as a plain amount below
    }
  }
  const amount = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(cost.amount);
  return unit === undefined ? amount : `${amount} ${unit}`;
}

function usageUpdate(state: ChatState, update: Json): ChatState {
  const count = (value: unknown): number | undefined =>
    typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
  const used = count(update.used);
  const size = count(update.size);
  if (used === undefined || size === undefined) return state;
  // the cost only comes with some updates and only ever grows: one without it keeps the last one known
  const cost = costText(update.cost) ?? state.usage?.cost;
  const usage: ChatUsage = { used, size, ...(cost !== undefined && { cost }) };
  return same(state.usage, usage) ? state : { ...state, usage };
}

function noticeUpdate(state: ChatState, update: Json): ChatState {
  const title = words(update.title);
  if (title === undefined) return state;
  const status = typeof update.severity === "string" ? own(NOTICE_STATUS, update.severity) : undefined;
  const detail = words(update.description);
  return addNotice(state, { status: (status as Status) ?? "idle", title, ...(detail !== undefined && { detail }) });
}

const UPDATES: Record<string, UpdateHandler> = {
  user_message_chunk: chunkUpdate,
  agent_message_chunk: chunkUpdate,
  agent_thought_chunk: chunkUpdate,
  tool_call: toolUpdate,
  tool_call_update: toolUpdate,
  plan: planUpdate,
  available_commands_update: commandsUpdate,
  current_mode_update: modeUpdate,
  config_option_update: configUpdate,
  session_info_update: infoUpdate,
  usage_update: usageUpdate,
  notice: noticeUpdate,
};

/**
 * Applies one `session/update` notification to the state (the table of variants is at the top of this file). A
 * variant this chat does not handle, an unknown one, or an update that says nothing new returns the SAME state
 * object. It does not look at `sessionId`: filtering by session is the store's job. It never throws.
 */
export function acpUpdate(state: ChatState, notification: AcpSessionNotification): ChatState {
  const update = isRecord(notification) ? notification.update : undefined;
  if (!isRecord(update) || typeof update.sessionUpdate !== "string") return state;
  const handler = own(UPDATES, update.sessionUpdate) as UpdateHandler | undefined;
  return handler ? handler(state, update) : state;
}

/* ── session start ── */

function configChoices(options: unknown): ChatOptionChoice[] {
  const out: ChatOptionChoice[] = [];
  const add = (entry: unknown, group?: string): void => {
    if (!isRecord(entry)) return;
    if (Array.isArray(entry.options)) {
      // a group: its choices carry the group's label
      if (group === undefined) for (const inner of entry.options) add(inner, words(entry.name) ?? words(entry.group));
      return;
    }
    if (typeof entry.value !== "string" || out.some((choice) => choice.value === entry.value)) return;
    const detail = words(entry.description);
    out.push({
      value: entry.value,
      label: words(entry.name) ?? entry.value,
      ...(detail !== undefined && { detail }),
      ...(group !== undefined && { group }),
    });
  };
  for (const entry of list(options)) add(entry);
  return out;
}

/**
 * The session's options for `state.options`: each config option (`select` → a select option, `boolean` → a toggle;
 * other types and repeated ids are left out), and, only when none of them has category `mode`, the older `modes` as
 * one select option `{ id: "mode", category: "mode" }`.
 */
export function acpOptions(configOptions?: AcpConfigOption[] | null, modes?: AcpSessionModeState | null): ChatOption[] {
  const out: ChatOption[] = [];
  for (const option of list(configOptions)) {
    if (!isRecord(option) || typeof option.id !== "string" || out.some((o) => o.id === option.id)) continue;
    const detail = words(option.description);
    const category = words(option.category);
    const base = {
      id: option.id,
      label: words(option.name) ?? option.id,
      ...(detail !== undefined && { detail }),
      ...(category !== undefined && { category }),
    };
    if (option.type === "select" && typeof option.currentValue === "string")
      out.push({ ...base, kind: "select", value: option.currentValue, choices: configChoices(option.options) });
    else if (option.type === "boolean" && typeof option.currentValue === "boolean")
      out.push({ ...base, kind: "toggle", value: option.currentValue });
  }
  if (
    isRecord(modes) &&
    typeof modes.currentModeId === "string" &&
    !out.some((o) => o.category === "mode" || o.id === "mode")
  ) {
    const choices: ChatOptionChoice[] = [];
    for (const mode of list(modes.availableModes)) {
      if (!isRecord(mode) || typeof mode.id !== "string" || choices.some((choice) => choice.value === mode.id))
        continue;
      const detail = words(mode.description);
      choices.push({ value: mode.id, label: words(mode.name) ?? mode.id, ...(detail !== undefined && { detail }) });
    }
    out.unshift({ id: "mode", label: "Mode", category: "mode", kind: "select", value: modes.currentModeId, choices });
  }
  return out;
}

/**
 * Takes what the session started with: the options from a `session/new`, `session/load` or `session/resume` response
 * (a response with neither `modes` nor `configOptions` leaves the options alone) and the agent's display name from
 * the `initialize` response. The same state object when nothing is new.
 */
export function acpSession(state: ChatState, session?: AcpSessionStart | null, init?: AcpInitialize | null): ChatState {
  let next = state;
  if (session != null && (session.configOptions != null || session.modes != null)) {
    const options = acpOptions(session.configOptions, session.modes);
    if (!same(state.options, options)) next = { ...next, options };
  }
  const info = init != null ? init.agentInfo : undefined;
  const name = isRecord(info) ? (words(info.title) ?? words(info.name)) : undefined;
  if (name !== undefined && next.agent?.name !== name) next = { ...next, agent: { name } };
  return next;
}

/**
 * The request that sets an option on the agent, or null when `value` is not something this option can take (or is
 * what it already holds). `modes` says the option is the older `modes` of the session rather than a config option:
 * those are set with `session/set_mode`.
 */
export function acpSetOption(
  option: ChatOption,
  value: string | boolean,
  sessionId: string,
  modes = false,
): AcpOptionRequest | null {
  if (!isRecord(option) || option.value === value) return null;
  if (option.kind === "toggle")
    return typeof value === "boolean"
      ? { method: "session/set_config_option", params: { sessionId, configId: option.id, type: "boolean", value } }
      : null;
  if (typeof value !== "string" || !option.choices.some((choice) => choice.value === value)) return null;
  return modes
    ? { method: "session/set_mode", params: { sessionId, modeId: value } }
    : { method: "session/set_config_option", params: { sessionId, configId: option.id, value } };
}

/* ── questions in ── */

/**
 * A permission request as a question. The request's `toolCall` is a patch: it is merged into the transcript first
 * (the tool is created when the request is the first the chat hears of it), and the question is titled with the
 * tool's title after that. Options keep the agent's order; `allow_*` and `reject_*` give the intent, `*_always` is
 * `lasting`, any other kind is neutral. An option without an id, or repeating one, is left out. With no options the
 * question can only be dismissed.
 */
export function acpPermission(state: ChatState, params: AcpPermissionRequest): AcpAsked {
  const request: Json = isRecord(params) ? params : {};
  const patch = acpToolPatch(state, request.toolCall as AcpToolCallUpdate);
  const next = patch ? upsertTool(state, patch) : state;
  const tool = patch ? findTool(next, patch.toolCallId) : undefined;
  const options: ChatAskOption[] = [];
  for (const option of list(request.options)) {
    if (!isRecord(option) || typeof option.optionId !== "string" || option.optionId === "") continue;
    if (options.some((o) => o.id === option.optionId)) continue;
    const kind = typeof option.kind === "string" ? own(OPTION_KIND, option.kind) : undefined;
    options.push({
      id: option.optionId,
      label: words(option.name) ?? option.optionId,
      ...((kind as Pick<ChatAskOption, "intent" | "lasting"> | undefined) ?? { intent: "neutral" }),
    });
  }
  return {
    state: next,
    question: {
      title: tool?.title ?? "Permission requested",
      ask: { type: "options", options },
      ...(tool && { toolId: tool.id }),
    },
  };
}

const TEXT_RULES = ["enum", "oneOf", "format", "pattern", "minLength", "maxLength", "default"] as const;

/**
 * Folds a free-text companion into its choice field as "Other", under strict conditions: the companion's key is
 * exactly `<key>_custom` and it comes directly after `<key>`; it is a plain string with no enum, format, pattern,
 * lengths or default; neither key is required. The folded field gets `other: { key, label, detail }` from the
 * companion's title and description ("Other" when it has no title) and the companion is removed. Pass the schema the
 * fields came from so the companion's own definition is checked too. The same array when nothing folds.
 */
export function foldOther(fields: SchemaField[], schema?: unknown): SchemaField[] {
  const properties = isRecord(schema) && isRecord(schema.properties) ? schema.properties : undefined;
  const out: SchemaField[] = [];
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    const next = fields[i + 1];
    const plain =
      (field.type === "select" || field.type === "multiselect") &&
      !field.required &&
      field.other === undefined &&
      next?.type === "text" &&
      next.key === `${field.key}_custom` &&
      !next.required &&
      next.format === undefined &&
      next.minLength === undefined &&
      next.maxLength === undefined &&
      next.pattern === undefined &&
      next.default === undefined;
    const raw = plain && properties ? own(properties, next.key) : undefined;
    const fits =
      plain &&
      (schema === undefined || (isRecord(raw) && raw.type === "string" && TEXT_RULES.every((k) => raw[k] == null)));
    if (!fits) {
      out.push(field);
      continue;
    }
    const label = (isRecord(raw) ? words(raw.title) : next.label !== next.key ? next.label : undefined) ?? "Other";
    out.push({ ...field, other: { key: next.key, label, ...(next.detail !== undefined && { detail: next.detail }) } });
    i++;
  }
  return out.length === fields.length ? fields : out;
}

/**
 * An elicitation as a question. `form` → a form ask from `schemaFields(requestedSchema)`, with `foldOther` unless
 * `otherField` is false; a schema with no fields is a plain confirm, and one that is not an object schema is
 * unsupported. `url` → a url ask for an http(s) address, else unsupported. Any other mode → unsupported. The title
 * is the schema's title, else the message; the message (when a title took its place) and the schema's description
 * are the detail. A form with one untitled field labels that field with the message. `toolCallId` becomes `toolId`
 * when the transcript has that tool.
 */
export function acpElicitation(
  state: ChatState,
  params: AcpElicitationRequest,
  options: AcpElicitationOptions = {},
): ChatQuestionInput {
  const request: Json = isRecord(params) ? params : {};
  const message = words(request.message);
  const toolCallId = words(request.toolCallId);
  const tool = toolCallId === undefined ? undefined : findTool(state, toolCallId);
  let title = message;
  const detail: string[] = [];
  let ask: ChatAsk;
  const asked = request.requestedSchema;
  // a form answers with an object: a schema of anything else, or whose fields are not a map, cannot be filled in
  const drawable =
    isRecord(asked) &&
    (asked.type == null || asked.type === "object") &&
    (asked.properties == null || isRecord(asked.properties));
  if (request.mode === "form" && isRecord(asked) && drawable) {
    const schema = asked;
    let fields = schemaFields(schema);
    if (options.otherField !== false) fields = foldOther(fields, schema);
    const only = fields.length === 1 ? fields[0] : undefined;
    const untitled = only && isRecord(schema.properties) && isRecord(own(schema.properties, only.key));
    if (
      only &&
      message !== undefined &&
      untitled &&
      words((own(schema.properties as Json, only.key) as Json).title) === undefined
    )
      fields = [{ ...only, label: message }];
    ask = { type: "form", fields };
    const heading = words(schema.title);
    if (heading !== undefined) {
      title = heading;
      if (message !== undefined) detail.push(message);
    }
    const description = words(schema.description);
    if (description !== undefined) detail.push(description);
  } else if (request.mode === "form") {
    ask = {
      type: "unsupported",
      reason: isRecord(asked) ? "This form cannot be shown here." : "This question came without a form.",
    };
  } else if (request.mode === "url") {
    const url = words(request.url)?.trim();
    let page: URL | undefined;
    try {
      page = url === undefined ? undefined : new URL(url);
    } catch {
      page = undefined;
    }
    ask =
      page && own(PAGE_SCHEME, page.protocol) === true && page.host !== ""
        ? { type: "url", url: page.href, host: page.host }
        : { type: "unsupported", reason: "This link cannot be opened from here." };
  } else {
    ask = { type: "unsupported", reason: "This kind of question cannot be shown here." };
  }
  return {
    title: title ?? "The agent asks for your input",
    ...(detail.length > 0 && { detail: detail.join("\n\n") }),
    ask,
    ...(tool && { toolId: tool.id }),
  };
}

/* ── answers out ── */

/**
 * The `content` of an accepted form: the answered fields in the form's order, under their own keys. A field with
 * "Other" answers under its companion key (`<key>_custom`) as well as, or instead of, its own, exactly as
 * `readSchemaValues` returned it; blank Other text is not sent. Keys the form does not have are left out.
 */
export function unfoldOther(
  values: Record<string, SchemaValue>,
  fields: SchemaField[],
): Record<string, AcpContentValue> {
  const held: Json = isRecord(values) ? values : {};
  const entries: [string, AcpContentValue][] = [];
  const put = (key: string, textOnly = false): void => {
    const value = own(held, key);
    if (entries.some(([taken]) => taken === key)) return;
    if (typeof value === "string") {
      if (!textOnly || value.trim() !== "") entries.push([key, value]);
    } else if (textOnly) return;
    else if (typeof value === "boolean") entries.push([key, value]);
    else if (typeof value === "number" && Number.isFinite(value)) entries.push([key, value === 0 ? 0 : value]);
    else if (Array.isArray(value)) entries.push([key, value.filter((v): v is string => typeof v === "string")]);
  };
  for (const field of list(fields) as SchemaField[]) {
    if (!isRecord(field) || field.type === "unsupported") continue;
    put(field.key);
    if ((field.type === "select" || field.type === "multiselect") && field.other) put(field.other.key, true);
  }
  return Object.fromEntries(entries);
}

type Answered = ChatAnswer | ChatWithdrawn;

const PERMISSION_ANSWER: Record<string, (answer: Answered) => AcpPermissionResponse> = {
  option: (answer) => ({ outcome: { outcome: "selected", optionId: (answer as { optionId: string }).optionId } }),
  cancel: () => ({ outcome: { outcome: "cancelled" } }),
  withdrawn: () => ({ outcome: { outcome: "cancelled" } }),
};

const ELICITATION_ANSWER: Record<string, (answer: Answered, ask: ChatAsk) => AcpElicitationResponse> = {
  form: (answer, ask) => ({
    action: "accept",
    content: unfoldOther(
      (answer as { values: Record<string, SchemaValue> }).values,
      ask.type === "form" ? ask.fields : [],
    ),
  }),
  accept: () => ({ action: "accept" }),
  decline: () => ({ action: "decline" }),
  cancel: () => ({ action: "cancel" }),
  withdrawn: () => ({ action: "cancel" }),
};

/**
 * The result to send for a question that ended, or null when `answer` is not an answer to that ask.
 * `session/request_permission`: an offered option → `selected`; cancel (and a withdrawn question) → `cancelled`.
 * `elicitation/create`: a form answer → `accept` with `content`; a page → `accept` without; decline → `decline`;
 * cancel (and withdrawn) → `cancel`. A question that could not be shown can only be cancelled. An answer in words
 * (`{ type: "text" }`) is never one: the protocol has no place for it, so it gives null.
 */
export function acpAnswer(
  method: string,
  ask: ChatAsk,
  answer: ChatAnswer | ChatWithdrawn,
): AcpPermissionResponse | AcpElicitationResponse | null {
  if (!isRecord(answer) || !isRecord(ask) || typeof answer.type !== "string") return null;
  // ACP has no answer in words: neither a permission nor an elicitation can carry one, whatever the ask allows
  if (answer.type === "text") return null;
  if (answer.type !== "withdrawn" && answerOutcome(ask, answer as ChatAnswer) === null) return null;
  if (method === PERMISSION)
    return ask.type === "options" || ask.type === "unsupported"
      ? ((own(PERMISSION_ANSWER, answer.type) as (typeof PERMISSION_ANSWER)[string] | undefined)?.(answer) ?? null)
      : null;
  if (method === ELICITATION)
    return ask.type === "options"
      ? null
      : ((own(ELICITATION_ANSWER, answer.type) as (typeof ELICITATION_ANSWER)[string] | undefined)?.(answer, ask) ??
          null);
  return null;
}

/* ── turns ── */

/**
 * How a turn ended, from what `session/prompt` gave: its result (`{ stopReason }`) or `{ error }` holding whatever
 * the request rejected with. The five known stop reasons pass through; any other is `{ reason: "other", raw }`. An
 * error keeps its code and message (never its `data`): -32000 reads "Sign-in required", -32002 "Session not found",
 * a rate limit "Rate limited" (and can be sent again), and -32800 (request cancelled) is a `cancelled` stop.
 */
export function acpEnd(result: AcpPromptResponse | { error: unknown } | null | undefined): ChatEnd {
  const given: Json = isRecord(result) ? result : {};
  if (Object.hasOwn(given, "error")) {
    const error = given.error;
    const fields: Json = isRecord(error) ? error : {};
    const code = typeof fields.code === "number" && Number.isFinite(fields.code) ? fields.code : undefined;
    if (code === REQUEST_CANCELLED) return { kind: "stop", reason: "cancelled" };
    const data = fields.data;
    const kind = isRecord(data) && typeof data.errorKind === "string" ? own(ERROR_KIND, data.errorKind) : undefined;
    const known = (kind ?? (code === undefined ? undefined : own(ERROR_TEXT, String(code)))) as
      { message: string; retryable?: boolean } | undefined;
    const said = words(typeof error === "string" ? error : fields.message) ?? "";
    const line = [...said.replace(/\s+/g, " ").trim()];
    const message = line.length > MESSAGE_MAX ? `${line.slice(0, MESSAGE_MAX - 1).join("")}…` : line.join("");
    return {
      kind: "error",
      message: known?.message ?? message,
      ...(code !== undefined && { code }),
      ...(known?.retryable !== undefined && { retryable: known.retryable }),
    };
  }
  const reason = words(given.stopReason);
  if (reason === undefined) return { kind: "stop", reason: "" };
  return own(STOP_REASON, reason) === true ? { kind: "stop", reason } : { kind: "stop", reason: "other", raw: reason };
}

/** A `data:` address taken apart, when it holds base64. */
const DATA_URL = /^data:([^;,]+);base64,([A-Za-z0-9+/_=-]+)$/;

/** Half of a character pair on its own, which no address can hold; a whole pair is matched first so it is kept. */
const LONE_SURROGATE = /[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g;

/**
 * A file's name as an address: a name that already is one is kept, a path becomes a `file:` address. One letter
 * before a colon is a Windows drive, not a scheme; `#` and `?` are part of a file's name, not of the address.
 */
function linkUri(name: string): string {
  if (/^[A-Za-z][A-Za-z0-9+.-]+:/.test(name)) return name;
  const path = (/^[A-Za-z]:[\\/]/.test(name) ? name.replace(/\\/g, "/") : name).replace(LONE_SURROGATE, (found) =>
    found.length === 2 ? found : "\uFFFD",
  );
  return `file://${path.startsWith("/") ? "" : "/"}${encodeURI(path).replace(/[#?]/g, encodeURIComponent)}`;
}

/**
 * The content blocks of a prompt. Text and links are what every agent takes; an image is sent only when the agent
 * said it takes images, a file's text only when it takes embedded context, and otherwise the file goes as a link by
 * its name. What cannot be sent at all (an image the agent does not take, content with no protocol form, a part
 * without what its kind needs) is left out: compare the length with what you passed to tell the reader.
 */
export function acpPrompt(
  text: string,
  attachments: ChatPart[] = [],
  capabilities: AcpPromptCapabilities | null = null,
): AcpPromptBlock[] {
  const blocks: AcpPromptBlock[] = [];
  if (typeof text === "string" && text !== "") blocks.push({ type: "text", text });
  for (const part of list(attachments) as ChatPart[]) {
    if (!isRecord(part)) continue;
    if (part.type === "text") {
      if (typeof part.text === "string" && part.text !== "") blocks.push({ type: "text", text: part.text });
    } else if (part.type === "link") {
      const uri = words(part.href);
      if (uri === undefined) continue;
      blocks.push({
        type: "resource_link",
        uri,
        name: words(part.label) ?? uri,
        ...(typeof part.detail === "string" && { description: part.detail }),
      });
    } else if (part.type === "image") {
      if (typeof part.src !== "string") continue;
      const data = DATA_URL.exec(part.src);
      if (data && capabilities?.image === true) blocks.push({ type: "image", mimeType: data[1], data: data[2] });
      else if (!data && scheme(part.src) !== undefined)
        blocks.push({ type: "resource_link", uri: part.src, name: words(part.alt) ?? "Image" });
    } else if (part.type === "file") {
      const name = words(part.name);
      if (name === undefined) continue;
      const mime = typeof part.mime === "string" ? { mimeType: part.mime } : {};
      if (typeof part.text === "string" && capabilities?.embeddedContext === true)
        blocks.push({ type: "resource", resource: { uri: linkUri(name), text: part.text, ...mime } });
      else blocks.push({ type: "resource_link", uri: linkUri(name), name, ...mime });
    }
  }
  return blocks;
}
