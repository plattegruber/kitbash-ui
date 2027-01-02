// The ACP edge: what an agent sends becomes the neutral model, and what the reader answers becomes the exact JSON
// the protocol expects. Payload shapes are the SDK's (the fixtures are typed with its types); the JSON of the answers
// is compared literally.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type {
  CreateElicitationRequest,
  RequestPermissionRequest,
  SessionNotification,
  SessionUpdate,
} from "@agentclientprotocol/sdk";
import {
  acpAnswer,
  acpChunk,
  acpClientCapabilities,
  acpElicitation,
  acpEnd,
  acpOptions,
  acpPart,
  acpPermission,
  acpPrompt,
  acpSession,
  acpSetOption,
  acpToolPatch,
  acpUpdate,
  foldOther,
  unfoldOther,
  type AcpElicitationRequest,
  type AcpPermissionRequest,
  type AcpSessionUpdate,
} from "../src/core/chat/acp";
import { connectAcpChat, createAcpChat, type AcpChat, type AcpPort } from "../src/core/chat/acp-chat";
import {
  appendChunk,
  createChatState,
  findTool,
  openQuestion,
  startTurn,
  type ChatAsk,
  type ChatFormAsk,
  type ChatItem,
  type ChatMessage,
  type ChatNotice,
  type ChatOption,
  type ChatPart,
  type ChatQuestion,
  type ChatState,
  type ChatThought,
  type ChatTool,
} from "../src/core/chat/chat-model";
import { readSchemaValues, schemaFields, type SchemaField, type SchemaRaw } from "../src/core/ui/schema-fields";

const SESSION = "sess_1";

/** Any mutation of a frozen state throws, so every call below also proves the edge is pure. */
function freeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const inner of Object.values(value)) freeze(inner);
  }
  return value;
}

const note = (update: AcpSessionUpdate) => ({ sessionId: SESSION, update });
/** Applies updates in order to a frozen state. */
const apply = (state: ChatState, ...updates: AcpSessionUpdate[]): ChatState =>
  updates.reduce((s, update) => acpUpdate(freeze(s), freeze(note(update))), state);
const fresh = (...updates: AcpSessionUpdate[]) => apply(createChatState(), ...updates);

const text = (value: string) => ({ type: "text" as const, text: value });
const agentText = (value: string, extra: Record<string, unknown> = {}): AcpSessionUpdate => ({
  sessionUpdate: "agent_message_chunk",
  content: text(value),
  ...extra,
});
const thought = (value: string, extra: Record<string, unknown> = {}): AcpSessionUpdate => ({
  sessionUpdate: "agent_thought_chunk",
  content: text(value),
  ...extra,
});
const userText = (value: string, extra: Record<string, unknown> = {}): AcpSessionUpdate => ({
  sessionUpdate: "user_message_chunk",
  content: text(value),
  ...extra,
});
const toolCall = (toolCallId: string, extra: Record<string, unknown> = {}): AcpSessionUpdate => ({
  sessionUpdate: "tool_call",
  toolCallId,
  title: `Run ${toolCallId}`,
  ...extra,
});
const toolUpdate = (toolCallId: string, extra: Record<string, unknown> = {}): AcpSessionUpdate => ({
  sessionUpdate: "tool_call_update",
  toolCallId,
  ...extra,
});
const under = (parentToolUseId: string) => ({ _meta: { claudeCode: { parentToolUseId } } });

const tools = (state: ChatState) => state.items.filter((item): item is ChatTool => item.kind === "tool");
const tool = (state: ChatState, toolCallId: string): ChatTool => {
  const found = findTool(state, toolCallId);
  if (!found) throw new Error(`no tool ${toolCallId}`);
  return found;
};
const kinds = (state: ChatState) => state.items.map((item) => item.kind);
const said = (item: ChatItem): string =>
  item.kind === "thought"
    ? item.text
    : item.kind === "message"
      ? item.parts.map((part) => (part.type === "text" ? part.text : `[${part.type}]`)).join("")
      : "";

/* ── every variant of the protocol's union ── */

const MODE_OPTION: ChatOption = {
  id: "mode",
  label: "Mode",
  category: "mode",
  kind: "select",
  value: "default",
  choices: [
    { value: "default", label: "Manual" },
    { value: "plan", label: "Plan" },
  ],
};

/** One realistic payload per variant. The mapped type makes this fail to compile when the SDK's union changes. */
const VARIANTS: { [K in SessionUpdate["sessionUpdate"]]: Extract<SessionUpdate, { sessionUpdate: K }> } = {
  user_message_chunk: {
    sessionUpdate: "user_message_chunk",
    content: { type: "text", text: "Add a date picker" },
    messageId: "msg_u1",
  },
  agent_message_chunk: {
    sessionUpdate: "agent_message_chunk",
    content: { type: "text", text: "I'll start with the " },
    messageId: "msg_01",
  },
  agent_thought_chunk: {
    sessionUpdate: "agent_thought_chunk",
    content: { type: "text", text: "The form has no date field yet." },
    messageId: "msg_01",
  },
  tool_call: {
    sessionUpdate: "tool_call",
    toolCallId: "toolu_01",
    title: "Read src/form.tsx",
    name: "Read",
    kind: "read",
    status: "pending",
    locations: [{ path: "/work/src/form.tsx", line: 12 }],
    rawInput: { file_path: "/work/src/form.tsx" },
    _meta: { claudeCode: { toolName: "Read" } },
  },
  tool_call_update: {
    sessionUpdate: "tool_call_update",
    toolCallId: "toolu_01",
    status: "completed",
    content: [{ type: "content", content: { type: "text", text: "```\n1\texport function Form() {}\n```" } }],
    rawOutput: "export function Form() {}",
    _meta: { claudeCode: { toolName: "Read" } },
  },
  plan: {
    sessionUpdate: "plan",
    entries: [
      { content: "Read the form", priority: "medium", status: "completed" },
      { content: "Adding the date field", priority: "high", status: "in_progress" },
      { content: "Run the tests", priority: "low", status: "pending" },
    ],
  },
  plan_update: {
    sessionUpdate: "plan_update",
    plan: {
      type: "items",
      planId: "plan",
      entries: [{ content: "Read the form", priority: "medium", status: "pending" }],
    },
  },
  plan_removed: { sessionUpdate: "plan_removed", planId: "plan" },
  available_commands_update: {
    sessionUpdate: "available_commands_update",
    availableCommands: [
      { name: "compact", description: "Summarise the conversation so far", input: null },
      { name: "review", description: "Review a pull request", input: { hint: "pull request number" } },
    ],
  },
  current_mode_update: { sessionUpdate: "current_mode_update", currentModeId: "plan" },
  config_option_update: {
    sessionUpdate: "config_option_update",
    configOptions: [
      {
        id: "mode",
        name: "Mode",
        category: "mode",
        type: "select",
        currentValue: "acceptEdits",
        options: [
          { value: "default", name: "Manual" },
          { value: "acceptEdits", name: "Accept edits", description: "Edits are applied without asking" },
        ],
      },
      {
        id: "model",
        name: "Model",
        description: "Which model answers",
        category: "model",
        type: "select",
        currentValue: "opus",
        options: [
          { group: "latest", name: "Latest", options: [{ value: "opus", name: "Opus" }] },
          { group: "fast", name: "Fast", options: [{ value: "haiku", name: "Haiku" }] },
        ],
      },
      { id: "fast", name: "Fast mode", category: "speed", type: "boolean", currentValue: false },
    ],
  },
  session_info_update: {
    sessionUpdate: "session_info_update",
    title: "Date picker for the form",
    updatedAt: "2026-12-13T10:30:00Z",
  },
  usage_update: { sessionUpdate: "usage_update", used: 53000, size: 200000, cost: { amount: 0.4213, currency: "USD" } },
  notice: {
    sessionUpdate: "notice",
    severity: "warning",
    title: "Auto mode is not available",
    description: "The session continues in **Accept edits**.",
  },
  compaction_update: { sessionUpdate: "compaction_update", compactionId: "cmp_1", status: "in_progress" },
  compaction_summary_chunk: {
    sessionUpdate: "compaction_summary_chunk",
    compactionId: "cmp_1",
    content: { type: "text", text: "Earlier: the form was read." },
  },
  subagent_update: {
    sessionUpdate: "subagent_update",
    sessionId: "sess_child",
    title: "Explore",
    state: { state: "running" },
  },
  session_message: {
    sessionUpdate: "session_message",
    messageId: "msg_s1",
    senderSessionId: "sess_child",
    content: [{ type: "text", text: "Done exploring." }],
  },
  session_message_chunk: {
    sessionUpdate: "session_message_chunk",
    messageId: "msg_s1",
    content: { type: "text", text: "Done" },
  },
};

const usd = (amount: number) => new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(amount);

describe("acpUpdate: all 19 variants of session/update", () => {
  const withTool = fresh(VARIANTS.tool_call);
  const withMode: ChatState = { ...createChatState(), options: [MODE_OPTION] };

  /** variant → [state before, what must be true after]. `null` = the SAME state object comes back. */
  const CASES: { [K in SessionUpdate["sessionUpdate"]]: [ChatState, ((after: ChatState) => void) | null] } = {
    user_message_chunk: [
      createChatState(),
      (after) =>
        expect(after.items).toEqual([
          { kind: "message", id: "m1", from: "user", parts: [text("Add a date picker")], messageId: "msg_u1" },
        ]),
    ],
    agent_message_chunk: [
      createChatState(),
      (after) =>
        expect(after.items).toEqual([
          { kind: "message", id: "m1", from: "agent", parts: [text("I'll start with the ")], messageId: "msg_01" },
        ]),
    ],
    agent_thought_chunk: [
      createChatState(),
      (after) =>
        expect(after.items).toEqual([
          { kind: "thought", id: "th1", text: "The form has no date field yet.", messageId: "msg_01" },
        ]),
    ],
    tool_call: [
      createChatState(),
      (after) =>
        expect(after.items).toEqual([
          {
            kind: "tool",
            id: "t1",
            toolCallId: "toolu_01",
            title: "Read src/form.tsx",
            toolKind: "read",
            status: "queued",
            reported: "queued",
            content: [],
            locations: [{ path: "/work/src/form.tsx", line: 12 }],
            input: { file_path: "/work/src/form.tsx" },
          },
        ]),
    ],
    tool_call_update: [
      withTool,
      (after) =>
        expect(after.items).toEqual([
          {
            kind: "tool",
            id: "t1",
            toolCallId: "toolu_01",
            title: "Read src/form.tsx",
            toolKind: "read",
            status: "done",
            reported: "done",
            content: [{ type: "parts", parts: [text("```\n1\texport function Form() {}\n```")] }],
            locations: [{ path: "/work/src/form.tsx", line: 12 }],
            input: { file_path: "/work/src/form.tsx" },
            output: "export function Form() {}",
          },
        ]),
    ],
    plan: [
      createChatState(),
      (after) =>
        expect(after.plan).toEqual([
          { title: "Read the form", status: "done", priority: "medium" },
          { title: "Adding the date field", status: "running", priority: "high" },
          { title: "Run the tests", status: "queued", priority: "low" },
        ]),
    ],
    plan_update: [createChatState(), null],
    plan_removed: [fresh(VARIANTS.plan), null],
    available_commands_update: [
      createChatState(),
      (after) =>
        expect(after.commands).toEqual([
          { name: "compact", detail: "Summarise the conversation so far" },
          { name: "review", detail: "Review a pull request", hint: "pull request number" },
        ]),
    ],
    current_mode_update: [withMode, (after) => expect(after.options).toEqual([{ ...MODE_OPTION, value: "plan" }])],
    config_option_update: [
      withMode,
      (after) =>
        expect(after.options).toEqual([
          {
            id: "mode",
            label: "Mode",
            category: "mode",
            kind: "select",
            value: "acceptEdits",
            choices: [
              { value: "default", label: "Manual" },
              { value: "acceptEdits", label: "Accept edits", detail: "Edits are applied without asking" },
            ],
          },
          {
            id: "model",
            label: "Model",
            detail: "Which model answers",
            category: "model",
            kind: "select",
            value: "opus",
            choices: [
              { value: "opus", label: "Opus", group: "Latest" },
              { value: "haiku", label: "Haiku", group: "Fast" },
            ],
          },
          { id: "fast", label: "Fast mode", category: "speed", kind: "toggle", value: false },
        ]),
    ],
    session_info_update: [createChatState(), (after) => expect(after.title).toBe("Date picker for the form")],
    usage_update: [
      createChatState(),
      (after) => {
        expect(after.usage).toEqual({ used: 53000, size: 200000, cost: usd(0.4213) });
        expect(after.usage?.cost).toContain("0.42");
      },
    ],
    notice: [
      createChatState(),
      (after) =>
        expect(after.items).toEqual([
          {
            kind: "notice",
            id: "n1",
            status: "blocked",
            title: "Auto mode is not available",
            detail: "The session continues in **Accept edits**.",
          },
        ]),
    ],
    compaction_update: [createChatState(), null],
    compaction_summary_chunk: [createChatState(), null],
    subagent_update: [createChatState(), null],
    session_message: [createChatState(), null],
    session_message_chunk: [createChatState(), null],
  };

  it("covers the whole union", () => {
    expect(Object.keys(CASES)).toHaveLength(19);
    expect(Object.keys(VARIANTS).sort()).toEqual(Object.keys(CASES).sort());
  });

  for (const name of Object.keys(CASES) as SessionUpdate["sessionUpdate"][]) {
    const [before, check] = CASES[name];
    it(`${name}: ${check ? "changes exactly what it says" : "is ignored (the same state object)"}`, () => {
      const notification: SessionNotification = { sessionId: SESSION, update: VARIANTS[name] };
      const after = acpUpdate(freeze(before), freeze(notification));
      if (check === null) return expect(after).toBe(before);
      expect(after).not.toBe(before);
      check(after);
      // nothing but what the variant is about changed
      const untouched = { ...after, items: before.items, plan: before.plan, commands: before.commands } as ChatState;
      expect({
        ...untouched,
        options: before.options,
        title: before.title,
        usage: before.usage,
        seq: before.seq,
      }).toEqual(before);
    });
  }

  it("returns the same state object for a variant it has never heard of", () => {
    const state = fresh(agentText("hello"));
    expect(apply(state, { sessionUpdate: "prompt_suggestions_update", suggestions: [] })).toBe(state);
    expect(apply(state, { sessionUpdate: "toString" })).toBe(state);
    expect(apply(state, { sessionUpdate: "__proto__" })).toBe(state);
  });

  it("never throws on something that is not an update, and changes nothing", () => {
    const state = fresh(agentText("hello"));
    const junk: unknown[] = [
      undefined,
      null,
      7,
      "session/update",
      [],
      {},
      { sessionId: SESSION },
      { sessionId: SESSION, update: null },
      { sessionId: SESSION, update: "plan" },
      { sessionId: SESSION, update: { sessionUpdate: 4 } },
      { sessionId: SESSION, update: { sessionUpdate: "agent_message_chunk" } },
      { sessionId: SESSION, update: { sessionUpdate: "agent_message_chunk", content: "text" } },
      { sessionId: SESSION, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: 4 } } },
      { sessionId: SESSION, update: { sessionUpdate: "tool_call" } },
      { sessionId: SESSION, update: { sessionUpdate: "tool_call", toolCallId: 5 } },
      { sessionId: SESSION, update: { sessionUpdate: "tool_call_update", toolCallId: "" } },
      { sessionId: SESSION, update: { sessionUpdate: "plan", entries: "none" } },
      { sessionId: SESSION, update: { sessionUpdate: "plan", entries: [null, 3, { content: 9 }] } },
      { sessionId: SESSION, update: { sessionUpdate: "available_commands_update", availableCommands: {} } },
      { sessionId: SESSION, update: { sessionUpdate: "current_mode_update", currentModeId: null } },
      { sessionId: SESSION, update: { sessionUpdate: "config_option_update", configOptions: "x" } },
      { sessionId: SESSION, update: { sessionUpdate: "session_info_update" } },
      { sessionId: SESSION, update: { sessionUpdate: "usage_update", used: "many", size: 1 } },
      { sessionId: SESSION, update: { sessionUpdate: "usage_update", used: 1, size: Number.NaN } },
      { sessionId: SESSION, update: { sessionUpdate: "notice", severity: "error" } },
      { sessionId: SESSION, update: { sessionUpdate: "notice", title: "   " } },
    ];
    for (const value of junk) expect(acpUpdate(freeze(state), value as never), JSON.stringify(value)).toBe(state);
  });

  it("does not filter by session: that is the store's job", () => {
    const state = acpUpdate(createChatState(), { sessionId: "another", update: agentText("hello") });
    expect(state.items).toHaveLength(1);
  });
});

/* ── chunks ── */

describe("acpUpdate: message and thought chunks", () => {
  it("joins chunks of one message and keeps the protocol id as a field, never as the item id", () => {
    const state = fresh(agentText("Hel", { messageId: "msg_01" }), agentText("lo", { messageId: "msg_01" }));
    expect(state.items).toEqual([
      { kind: "message", id: "m1", from: "agent", parts: [text("Hello")], messageId: "msg_01" },
    ]);
  });

  it("treats a null messageId as no id", () => {
    const state = fresh(agentText("a", { messageId: null }), agentText("b"));
    expect(state.items).toEqual([{ kind: "message", id: "m1", from: "agent", parts: [text("ab")] }]);
  });

  it("gives a thought and its answer, which share one messageId, two items with different ids", () => {
    const state = fresh(thought("hm", { messageId: "msg_01" }), agentText("Yes", { messageId: "msg_01" }));
    expect(state.items.map((item) => [item.kind, item.id])).toEqual([
      ["thought", "th1"],
      ["message", "m2"],
    ]);
    expect(new Set(state.items.map((item) => item.id)).size).toBe(2);
  });

  it("opens a new item, at the end, for text of the same message that follows a tool call", () => {
    const state = fresh(
      thought("hm", { messageId: "msg_01" }),
      agentText("Let me look. ", { messageId: "msg_01" }),
      toolCall("toolu_01"),
      agentText("Found it.", { messageId: "msg_01" }),
    );
    expect(kinds(state)).toEqual(["thought", "message", "tool", "message"]);
    expect(state.items.map(said)).toEqual(["hm", "Let me look. ", "", "Found it."]);
    expect(new Set(state.items.map((item) => item.id)).size).toBe(4);
  });

  it("ignores a thought chunk that is not text", () => {
    const state = fresh(thought("hm"));
    const image = { type: "image", mimeType: "image/png", data: "AAAA" };
    expect(apply(state, { sessionUpdate: "agent_thought_chunk", content: image })).toBe(state);
  });

  it("marks output live only while a turn is in flight", () => {
    expect((fresh(agentText("idle output")).items[0] as ChatMessage).live).toBeUndefined();
    const running = apply(startTurn(createChatState(), 1, [text("go")]), agentText("working"));
    expect((running.items[1] as ChatMessage).live).toBe(true);
  });

  it("puts a subagent's text, thoughts and user messages inside the tool that runs it", () => {
    const state = fresh(
      toolCall("toolu_agent", { kind: "think" }),
      agentText("child says", under("toolu_agent")),
      thought("child thinks", under("toolu_agent")),
      userText("child was told", under("toolu_agent")),
    );
    const parent = tool(state, "toolu_agent").id;
    expect(state.items.slice(1).map((item) => (item as ChatMessage | ChatThought).parentId)).toEqual([
      parent,
      parent,
      parent,
    ]);
  });

  it("keeps two subagent streams that alternate apart, and apart from the main answer", () => {
    const state = fresh(
      toolCall("toolu_a"),
      toolCall("toolu_b"),
      agentText("A1 ", under("toolu_a")),
      agentText("B1 ", under("toolu_b")),
      agentText("main "),
      agentText("A2", under("toolu_a")),
      agentText("B2", under("toolu_b")),
      agentText("answer"),
    );
    const messages = state.items.filter((item): item is ChatMessage => item.kind === "message");
    expect(messages.map((message) => [said(message), message.parentId])).toEqual([
      ["A1 A2", tool(state, "toolu_a").id],
      ["B1 B2", tool(state, "toolu_b").id],
      ["main answer", undefined],
    ]);
  });

  it("puts output that names a parent it has never seen at the top level", () => {
    const state = fresh(agentText("orphan", under("toolu_gone")));
    expect((state.items[0] as ChatMessage).parentId).toBeUndefined();
  });

  it("acpChunk reads a chunk without applying it, and is null for anything else", () => {
    expect(acpChunk(note(userText("hi", { messageId: "msg_u1", ...under("toolu_a") })))).toEqual({
      kind: "user",
      part: text("hi"),
      messageId: "msg_u1",
      parentToolCallId: "toolu_a",
    });
    expect(acpChunk(note(thought("hm")))).toEqual({ kind: "thought", part: text("hm") });
    expect(acpChunk(note(toolCall("toolu_01")))).toBeNull();
    expect(acpChunk(note({ sessionUpdate: "agent_message_chunk", content: 3 }))).toBeNull();
    expect(acpChunk(undefined as never)).toBeNull();
  });
});

/* ── content blocks ── */

describe("acpPart: content blocks", () => {
  const CASES: [string, unknown, unknown][] = [
    ["text", { type: "text", text: "**bold**" }, { type: "text", text: "**bold**" }],
    ["text that is not a string", { type: "text", text: 4 }, null],
    [
      "a png image",
      { type: "image", mimeType: "image/png", data: "iVBORw0KGgo=" },
      { type: "image", src: "data:image/png;base64,iVBORw0KGgo=" },
    ],
    [
      "a jpeg image, whatever the case of its type",
      { type: "image", mimeType: "IMAGE/JPEG", data: "/9j/4AAQ" },
      { type: "image", src: "data:image/jpeg;base64,/9j/4AAQ" },
    ],
    [
      "a gif with line breaks in its data",
      { type: "image", mimeType: "image/gif", data: "R0lG\nODlh" },
      { type: "image", src: "data:image/gif;base64,R0lGODlh" },
    ],
    [
      "a webp image",
      { type: "image", mimeType: "image/webp", data: "UklGRg==" },
      { type: "image", src: "data:image/webp;base64,UklGRg==" },
    ],
    [
      "an svg image (it can carry script)",
      { type: "image", mimeType: "image/svg+xml", data: "PHN2Zz4=" },
      { type: "other", label: "Image" },
    ],
    [
      "an image whose data is not base64",
      { type: "image", mimeType: "image/png", data: '"><script>' },
      { type: "other", label: "Image" },
    ],
    [
      "an image in the URL-safe alphabet, rewritten to the one a data address is read in",
      { type: "image", mimeType: "image/png", data: "iVBO-w_K" },
      { type: "image", src: "data:image/png;base64,iVBO+w/K" },
    ],
    [
      "an image that mixes padding into its data",
      { type: "image", mimeType: "image/png", data: "iVBO=w==" },
      { type: "other", label: "Image" },
    ],
    ["an image with no data", { type: "image", mimeType: "image/png", data: "" }, { type: "other", label: "Image" }],
    ["audio", { type: "audio", mimeType: "audio/wav", data: "UklGRg==" }, { type: "other", label: "Audio" }],
    [
      "a resource link, labelled by its title",
      {
        type: "resource_link",
        uri: "https://example.com/spec.pdf",
        name: "spec.pdf",
        title: "The spec",
        description: "12 pages",
      },
      { type: "link", href: "https://example.com/spec.pdf", label: "The spec", detail: "12 pages" },
    ],
    [
      "a resource link, labelled by its name when it has no title",
      { type: "resource_link", uri: "file:///work/src/form.tsx", name: "form.tsx", title: null },
      { type: "link", href: "file:///work/src/form.tsx", label: "form.tsx" },
    ],
    [
      "a resource link to a script address: a name, never a link",
      { type: "resource_link", uri: "javascript:alert(1)", name: "click me", mimeType: "text/html" },
      { type: "file", name: "click me", mime: "text/html" },
    ],
    [
      "a resource link to a data address",
      { type: "resource_link", uri: "data:text/html,<script>alert(1)</script>", name: "page" },
      { type: "file", name: "page" },
    ],
    [
      "a resource link with a relative address",
      { type: "resource_link", uri: "src/form.tsx", name: "form.tsx" },
      { type: "file", name: "form.tsx" },
    ],
    [
      "a resource link with nothing to show",
      { type: "resource_link" },
      { type: "other", label: "Unsupported content" },
    ],
    [
      "an embedded text resource",
      {
        type: "resource",
        resource: { uri: "file:///work/src/a%20b.ts", text: "export {}", mimeType: "text/typescript" },
      },
      { type: "file", name: "/work/src/a b.ts", text: "export {}", mime: "text/typescript" },
    ],
    [
      "an embedded resource on a Windows drive, named the way that system writes it",
      { type: "resource", resource: { uri: "file:///C:/Users/a/b%20c.ts", text: "export {}" } },
      { type: "file", name: "C:/Users/a/b c.ts", text: "export {}" },
    ],
    [
      "an embedded binary resource",
      { type: "resource", resource: { uri: "https://example.com/logo.bin", blob: "AAAA" } },
      { type: "file", name: "https://example.com/logo.bin" },
    ],
    ["a resource with no payload", { type: "resource" }, { type: "other", label: "Unsupported content" }],
    ["a block type from the future", { type: "hologram", depth: 3 }, { type: "other", label: "Unsupported content" }],
    [
      "a block type that is a property of every object",
      { type: "constructor" },
      { type: "other", label: "Unsupported content" },
    ],
    ["something that is not a block", "text", null],
    ["nothing", null, null],
  ];
  for (const [name, block, expected] of CASES) it(name, () => expect(acpPart(freeze(block))).toEqual(expected));

  it("appends a non-text block to a message as its own part", () => {
    const state = fresh(agentText("See "), {
      sessionUpdate: "agent_message_chunk",
      content: { type: "resource_link", uri: "https://example.com", name: "example" },
    });
    expect((state.items[0] as ChatMessage).parts).toEqual([
      text("See "),
      { type: "link", href: "https://example.com", label: "example" },
    ]);
  });
});

/* ── tool calls ── */

describe("acpUpdate: tool calls are patches", () => {
  it("takes input that holds itself, or is nested without end, without throwing", () => {
    const loop = (): unknown => {
      const input: Record<string, unknown> = { command: "ls" };
      input.self = input;
      return input;
    };
    const deep = (): unknown => {
      let input: unknown = "end";
      for (let i = 0; i < 20_000; i++) input = { next: input };
      return input;
    };
    for (const make of [loop, deep]) {
      const call = (rawInput: unknown) => ({ sessionId: SESSION, update: toolCall("call_1", { rawInput }) }) as never;
      const first = acpUpdate(createChatState(), call(make()));
      // the same report again, as another object, cannot be told from a new one by looking that deep: it is taken
      const again = make();
      let second = first;
      expect(() => (second = acpUpdate(first, call(again)))).not.toThrow();
      expect(tools(second)).toHaveLength(1);
      expect(tool(second, "call_1").input).toBe(again);
    }
  });
  it("defaults a new tool: no status is queued, no kind is other, and the title is never empty", () => {
    const state = fresh({ sessionUpdate: "tool_call", toolCallId: "toolu_01" });
    expect(tools(state)).toEqual([
      {
        kind: "tool",
        id: "t1",
        toolCallId: "toolu_01",
        title: "Tool call",
        toolKind: "other",
        status: "queued",
        reported: "queued",
        content: [],
        locations: [],
      },
    ]);
  });

  it("maps each status word through the table; a word it does not know reads idle", () => {
    const words: [string, string][] = [
      ["pending", "queued"],
      ["in_progress", "running"],
      ["completed", "done"],
      ["failed", "failed"],
      ["cancelled", "idle"],
      ["hasOwnProperty", "idle"],
    ];
    for (const [word, status] of words) {
      expect(tool(fresh(toolCall("toolu_01", { status: word })), "toolu_01").reported, word).toBe(status);
      expect(tool(fresh(toolCall("toolu_01"), toolUpdate("toolu_01", { status: word })), "toolu_01").reported).toBe(
        status,
      );
    }
  });

  it("creates the tool when an update arrives before the call", () => {
    const state = fresh(toolUpdate("toolu_09", { status: "in_progress", title: "Run npm test" }));
    expect(tool(state, "toolu_09")).toMatchObject({ title: "Run npm test", reported: "running", toolKind: "other" });
  });

  it("titles a tool by its name, then by the adapter's tool name, until a title arrives", () => {
    expect(tool(fresh(toolUpdate("a", { name: "Bash" })), "a").title).toBe("Bash");
    expect(tool(fresh(toolUpdate("a", { _meta: { claudeCode: { toolName: "Grep" } } })), "a").title).toBe("Grep");
    const named = fresh(toolUpdate("a", { name: "Bash" }), toolUpdate("a", { title: "npm test" }));
    expect(tool(named, "a").title).toBe("npm test");
    // a name that arrives later does not replace a real title
    expect(tool(apply(named, toolUpdate("a", { name: "PowerShell" })), "a").title).toBe("npm test");
  });

  it("uses the adapter's tool name as the kind only for a new tool that came without one", () => {
    const meta = { _meta: { claudeCode: { toolName: "NotebookEdit" } } };
    expect(tool(fresh(toolUpdate("a", meta)), "a").toolKind).toBe("NotebookEdit");
    expect(tool(fresh(toolCall("a", { kind: "edit", ...meta })), "a").toolKind).toBe("edit");
    // every later update carries the tool name too: it must not overwrite the kind
    expect(
      tool(fresh(toolCall("a", { kind: "edit" }), toolUpdate("a", { status: "completed", ...meta })), "a").toolKind,
    ).toBe("edit");
  });

  it("leaves a field alone when the update omits it or sends null", () => {
    const first = fresh(
      toolCall("toolu_01", {
        title: "Edit src/form.tsx",
        kind: "edit",
        status: "in_progress",
        content: [{ type: "diff", path: "/work/src/form.tsx", oldText: "a", newText: "b" }],
        locations: [{ path: "/work/src/form.tsx" }],
        rawInput: { file_path: "/work/src/form.tsx" },
      }),
    );
    const before = tool(first, "toolu_01");
    const nulls = { kind: null, status: null, title: null, name: null, content: null, locations: null, rawInput: null };
    expect(apply(first, toolUpdate("toolu_01", nulls))).toBe(first);
    expect(apply(first, toolUpdate("toolu_01"))).toBe(first);
    const after = tool(apply(first, toolUpdate("toolu_01", { rawOutput: "ok" })), "toolu_01");
    expect(after).toEqual({ ...before, output: "ok" });
  });

  it("replaces content and locations wholesale, and an empty list clears them", () => {
    const first = fresh(
      toolCall("toolu_01", {
        content: [
          { type: "content", content: text("one") },
          { type: "content", content: text("two") },
        ],
        locations: [{ path: "/a" }, { path: "/b", line: 4 }],
      }),
    );
    const next = apply(
      first,
      toolUpdate("toolu_01", { content: [{ type: "content", content: text("three") }], locations: [] }),
    );
    expect(tool(next, "toolu_01").content).toEqual([{ type: "parts", parts: [text("three")] }]);
    expect(tool(next, "toolu_01").locations).toEqual([]);
    expect(tool(apply(next, toolUpdate("toolu_01", { content: [] })), "toolu_01").content).toEqual([]);
  });

  it("treats a second tool_call for a known id as a patch, and never moves the tool", () => {
    const first = fresh(toolCall("toolu_01", { kind: "read", status: "completed" }), agentText("after"));
    const again = apply(first, toolCall("toolu_01", { title: "Read again", status: "pending" }));
    expect(kinds(again)).toEqual(["tool", "message"]);
    expect(tools(again)).toHaveLength(1);
    expect(tool(again, "toolu_01")).toMatchObject({
      id: "t1",
      title: "Read again",
      toolKind: "read",
      reported: "queued",
    });
  });

  it("returns the same state when an update says what the tool already holds", () => {
    const update = toolCall("toolu_01", {
      kind: "edit",
      status: "completed",
      content: [{ type: "diff", path: "/a", oldText: null, newText: "x" }],
      locations: [{ path: "/a", line: 1 }],
      rawInput: { path: "/a", nested: { deep: [1, 2, { three: 3 }] } },
      rawOutput: ["ok"],
    });
    const state = fresh(update);
    expect(apply(state, update)).toBe(state);
    expect(
      apply(state, toolUpdate("toolu_01", { rawInput: { path: "/a", nested: { deep: [1, 2, { three: 4 }] } } })),
    ).not.toBe(state);
  });

  it("keeps one diff per hunk, in order, even for one path", () => {
    const state = fresh(
      toolCall("toolu_01", {
        content: [
          { type: "diff", path: "/work/a.ts", oldText: "const a = 1", newText: "const a = 2" },
          { type: "diff", path: "/work/a.ts", oldText: "const z = 1", newText: "const z = 2" },
          { type: "diff", path: "/work/new.ts", newText: "export {}" },
          { type: "diff", path: "/work/null.ts", oldText: null, newText: "" },
        ],
        locations: [
          { path: "/work/a.ts", line: 3 },
          { path: "/work/a.ts", line: 40 },
        ],
      }),
    );
    expect(tool(state, "toolu_01").content).toEqual([
      { type: "diff", path: "/work/a.ts", oldText: "const a = 1", newText: "const a = 2" },
      { type: "diff", path: "/work/a.ts", oldText: "const z = 1", newText: "const z = 2" },
      { type: "diff", path: "/work/new.ts", oldText: null, newText: "export {}" },
      { type: "diff", path: "/work/null.ts", oldText: null, newText: "" },
    ]);
    expect(tool(state, "toolu_01").locations).toEqual([
      { path: "/work/a.ts", line: 3 },
      { path: "/work/a.ts", line: 40 },
    ]);
  });

  it("names terminal, session and unknown tool content instead of dropping it", () => {
    const state = fresh(
      toolCall("toolu_01", {
        content: [
          { type: "terminal", terminalId: "term_1" },
          { type: "session", sessionId: "sess_child" },
          { type: "hologram" },
          { type: "content", content: { type: "audio", mimeType: "audio/wav", data: "AAAA" } },
          "junk",
          { type: "diff", path: "/a" },
        ],
      }),
    );
    expect(tool(state, "toolu_01").content).toEqual([
      { type: "parts", parts: [{ type: "other", label: "Terminal output" }] },
      { type: "parts", parts: [{ type: "other", label: "Subagent" }] },
      { type: "parts", parts: [{ type: "other", label: "Unsupported content" }] },
      { type: "parts", parts: [{ type: "other", label: "Audio" }] },
      { type: "parts", parts: [{ type: "other", label: "Unsupported content" }] },
    ]);
  });

  it("drops locations it cannot use and keeps the rest", () => {
    const state = fresh(
      toolCall("toolu_01", { locations: [{ path: "/a", line: null }, { line: 3 }, null, { path: "/b", line: 7 }] }),
    );
    expect(tool(state, "toolu_01").locations).toEqual([{ path: "/a" }, { path: "/b", line: 7 }]);
  });

  it("nests a subagent's tool under the generated id of its parent, at any depth", () => {
    const state = fresh(
      toolCall("toolu_agent", { kind: "think" }),
      toolCall("toolu_inner", { kind: "think", ...under("toolu_agent") }),
      toolCall("toolu_leaf", { kind: "read", ...under("toolu_inner") }),
      toolCall("toolu_lost", under("toolu_never_seen")),
    );
    expect(tool(state, "toolu_inner").parentId).toBe(tool(state, "toolu_agent").id);
    expect(tool(state, "toolu_leaf").parentId).toBe(tool(state, "toolu_inner").id);
    expect(tool(state, "toolu_lost").parentId).toBeUndefined();
    expect(tool(state, "toolu_agent").id).not.toBe("toolu_agent");
  });

  it("clears a Stopped note when the agent reports a status after all", () => {
    const stopped: ChatState = {
      ...fresh(toolCall("toolu_01", { status: "in_progress" })),
    };
    const item = { ...tool(stopped, "toolu_01"), reported: "idle" as const, status: "idle" as const, note: "Stopped" };
    const state = apply({ ...stopped, items: [item] }, toolUpdate("toolu_01", { status: "completed" }));
    expect(tool(state, "toolu_01")).toMatchObject({ reported: "done", status: "done" });
    expect(tool(state, "toolu_01").note).toBeUndefined();
  });

  it("acpToolPatch leaves out null fields and whatever the tool already holds", () => {
    const call = {
      toolCallId: "toolu_01",
      title: "Edit a.ts",
      kind: "edit",
      status: "in_progress",
      content: [{ type: "diff", path: "/a.ts", oldText: "a", newText: "b" }],
      locations: [{ path: "/a.ts", line: 2 }],
      rawInput: { path: "/a.ts", edits: [{ old: "a", new: "b" }] },
      rawOutput: { ok: true },
    };
    const state = fresh({ sessionUpdate: "tool_call", ...call });
    expect(acpToolPatch(state, structuredClone(call))).toEqual({
      toolCallId: "toolu_01",
      title: "Edit a.ts",
      toolKind: "edit",
      status: "running",
    });
    expect(
      acpToolPatch(state, {
        toolCallId: "toolu_01",
        title: null,
        kind: null,
        status: null,
        content: null,
        locations: null,
        rawInput: null,
        rawOutput: null,
      }),
    ).toEqual({ toolCallId: "toolu_01" });
    // for a tool the chat has not seen, everything that was sent is in the patch
    expect(acpToolPatch(createChatState(), { toolCallId: "new", rawInput: null, rawOutput: 0, content: [] })).toEqual({
      toolCallId: "new",
      content: [],
      output: 0,
    });
    expect(
      acpToolPatch(state, { toolCallId: "toolu_01", rawInput: { path: "/b.ts" }, rawOutput: { ok: false } }),
    ).toEqual({
      toolCallId: "toolu_01",
      input: { path: "/b.ts" },
      output: { ok: false },
    });
  });

  it("acpToolPatch is null for something that names no tool", () => {
    const state = createChatState();
    expect(acpToolPatch(state, {} as never)).toBeNull();
    expect(acpToolPatch(state, { toolCallId: "" })).toBeNull();
    expect(acpToolPatch(state, null as never)).toBeNull();
    expect(acpToolPatch(state, { toolCallId: "a", status: "in_progress" })).toEqual({
      toolCallId: "a",
      status: "running",
    });
  });
});

/* ── plan, commands, title, usage, notices ── */

describe("acpUpdate: plan and session facts", () => {
  it("replaces the whole plan, and an empty list removes it", () => {
    const first = fresh(VARIANTS.plan);
    const second = apply(first, {
      sessionUpdate: "plan",
      entries: [{ content: "Only this", priority: "medium", status: "pending" }],
    });
    expect(second.plan).toEqual([{ title: "Only this", status: "queued", priority: "medium" }]);
    expect(apply(second, { sessionUpdate: "plan", entries: [] }).plan).toBeNull();
    expect(apply(createChatState(), { sessionUpdate: "plan", entries: [] })).toEqual(createChatState());
  });

  it("returns the same state for a plan that says what the plan already says", () => {
    const first = fresh(VARIANTS.plan);
    expect(apply(first, VARIANTS.plan)).toBe(first);
  });

  it("reads an entry status or priority it does not know as idle and no priority", () => {
    const state = fresh({
      sessionUpdate: "plan",
      entries: [{ content: "Skipped", priority: "urgent", status: "skipped" }, { content: "No words" }],
    });
    expect(state.plan).toEqual([
      { title: "Skipped", status: "idle" },
      { title: "No words", status: "idle" },
    ]);
  });

  it("replaces the commands, and keeps the state when they are the same", () => {
    const first = fresh(VARIANTS.available_commands_update);
    expect(apply(first, VARIANTS.available_commands_update)).toBe(first);
    expect(apply(first, { sessionUpdate: "available_commands_update", availableCommands: [] }).commands).toEqual([]);
  });

  it("sets the title, clears it on null and leaves it alone when absent", () => {
    const titled = fresh({ sessionUpdate: "session_info_update", title: "First" });
    expect(apply(titled, { sessionUpdate: "session_info_update", updatedAt: "2026-12-13T10:30:00Z" })).toBe(titled);
    expect(apply(titled, { sessionUpdate: "session_info_update", title: "First" })).toBe(titled);
    const cleared = apply(titled, { sessionUpdate: "session_info_update", title: null });
    expect(cleared.title).toBeUndefined();
    expect("title" in cleared).toBe(false);
    expect(apply(cleared, { sessionUpdate: "session_info_update", title: null })).toBe(cleared);
  });

  it("takes only a string for a title: anything else that is not null leaves the title alone", () => {
    const titled = fresh({ sessionUpdate: "session_info_update", title: "First" });
    for (const title of [42, {}, [], true, undefined])
      expect(apply(titled, { sessionUpdate: "session_info_update", title } as never), String(title)).toBe(titled);
    // a blank title is one the agent sent: it clears, like null
    expect("title" in apply(titled, { sessionUpdate: "session_info_update", title: "  " })).toBe(false);
  });

  it("lists a command once, however often the agent names it", () => {
    const state = fresh({
      sessionUpdate: "available_commands_update",
      availableCommands: [
        { name: "review", description: "Review the changes" },
        { name: "test", description: "Run the tests" },
        { name: "review", description: "Again" },
      ],
    });
    expect(state.commands).toEqual([
      { name: "review", detail: "Review the changes" },
      { name: "test", detail: "Run the tests" },
    ]);
  });

  it("keeps the last known cost when an update has none, and accepts a context size of 0", () => {
    const first = fresh({ sessionUpdate: "usage_update", used: 10, size: 100, cost: { amount: 1.5, currency: "USD" } });
    const second = apply(first, { sessionUpdate: "usage_update", used: 20, size: 100 });
    expect(second.usage).toEqual({ used: 20, size: 100, cost: usd(1.5) });
    expect(apply(second, { sessionUpdate: "usage_update", used: 20, size: 100, cost: null })).toBe(second);
    expect(fresh({ sessionUpdate: "usage_update", used: 5, size: 0 }).usage).toEqual({ used: 5, size: 0 });
  });

  it("writes a cost that is not money as an amount and its unit, without throwing", () => {
    const cost = (amount: unknown, currency: unknown) =>
      fresh({ sessionUpdate: "usage_update", used: 1, size: 2, cost: { amount, currency } }).usage?.cost;
    expect(cost(12.5, "credits")).toBe("12.5 credits");
    expect(cost(3, "")).toBe("3");
    expect(cost(3, "US$")).toBe("3 US$");
    expect(cost(Number.NaN, "USD")).toBeUndefined();
    expect(cost("3", "USD")).toBeUndefined();
    expect(typeof cost(2, "XXQ")).toBe("string"); // three letters that may not be a currency: still text, no throw
  });

  it("maps notice severities through the table and keeps the text plain", () => {
    const severities: [unknown, string][] = [
      ["info", "idle"],
      ["warning", "blocked"],
      ["error", "failed"],
      ["_custom", "idle"],
      [undefined, "idle"],
    ];
    for (const [severity, status] of severities) {
      const state = fresh({ sessionUpdate: "notice", severity, title: "**Heads up**" });
      expect(state.items).toEqual([{ kind: "notice", id: "n1", status, title: "**Heads up**" }]);
    }
  });

  it("a notice closes the message that was streaming", () => {
    const state = apply(startTurn(createChatState(), 1, [text("go")]), agentText("a"), VARIANTS.notice, agentText("b"));
    expect(kinds(state)).toEqual(["message", "message", "notice", "message"]);
    expect((state.items[2] as ChatNotice).status).toBe("blocked");
  });
});

/* ── options and modes ── */

describe("options: config options and the older modes", () => {
  const MODES = {
    currentModeId: "default",
    availableModes: [
      { id: "default", name: "Manual", description: "Asks before every edit" },
      { id: "plan", name: "Plan" },
    ],
  };
  const MODEL = {
    id: "model",
    name: "Model",
    category: "model",
    type: "select",
    currentValue: "opus",
    options: [
      { value: "opus", name: "Opus" },
      { value: "haiku", name: "Haiku" },
    ],
  };
  const MODE_CONFIG = {
    id: "mode",
    name: "Permission mode",
    category: "mode",
    type: "select",
    currentValue: "plan",
    options: [
      { value: "default", name: "Manual" },
      { value: "plan", name: "Plan" },
    ],
  };
  const ADAPTED: ChatOption = {
    id: "mode",
    label: "Mode",
    category: "mode",
    kind: "select",
    value: "default",
    choices: [
      { value: "default", label: "Manual", detail: "Asks before every edit" },
      { value: "plan", label: "Plan" },
    ],
  };

  it("adapts modes to one select option when no config option is a mode selector", () => {
    expect(acpOptions(null, MODES)).toEqual([ADAPTED]);
    expect(acpOptions([MODEL], MODES).map((option) => option.id)).toEqual(["mode", "model"]);
  });

  it("does not adapt modes when a config option of category mode exists", () => {
    const options = acpOptions([MODE_CONFIG, MODEL], MODES);
    expect(options.map((option) => [option.id, option.label, option.value])).toEqual([
      ["mode", "Permission mode", "plan"],
      ["model", "Model", "opus"],
    ]);
  });

  it("leaves out what it cannot offer: an unknown type, a value of the wrong type, a repeated id", () => {
    const options = acpOptions([
      MODEL,
      { ...MODEL, name: "Model again" },
      { id: "temperature", name: "Temperature", type: "number", currentValue: "0.5" },
      { id: "broken", name: "Broken", type: "select", currentValue: true },
      { id: "flag", name: "Flag", type: "boolean", currentValue: "yes" },
      { id: "fast", name: "Fast mode", type: "boolean", currentValue: true },
      null,
    ] as never);
    expect(options.map((option) => [option.id, option.label, option.kind])).toEqual([
      ["model", "Model", "select"],
      ["fast", "Fast mode", "toggle"],
    ]);
  });

  it("acpSession takes options from the session response and the agent's name from initialize", () => {
    const state = acpSession(
      freeze(createChatState()),
      freeze({ sessionId: SESSION, modes: MODES, configOptions: [MODEL] }),
      freeze({ agentInfo: { name: "claude-agent-acp", title: "Claude Code", version: "0.117.1" } }),
    );
    expect(state.options.map((option) => option.id)).toEqual(["mode", "model"]);
    expect(state.agent).toEqual({ name: "Claude Code" });
    expect(acpSession(createChatState(), null, { agentInfo: { name: "gemini", title: null } }).agent).toEqual({
      name: "gemini",
    });
  });

  it("acpSession changes nothing when there is nothing new", () => {
    const state = acpSession(createChatState(), { sessionId: SESSION, modes: MODES }, { agentInfo: { name: "a" } });
    expect(acpSession(state, { sessionId: SESSION, modes: MODES }, { agentInfo: { name: "a" } })).toBe(state);
    // a response with neither modes nor config options (session/resume) keeps what is there
    expect(acpSession(state, { sessionId: SESSION })).toBe(state);
    expect(acpSession(state, undefined, { agentInfo: null })).toBe(state);
    expect(acpSession(state)).toBe(state);
  });

  it("current_mode_update sets the value of the mode option, adapted or not, and nothing else", () => {
    const adapted = acpSession(createChatState(), { modes: MODES, configOptions: [MODEL] });
    const next = apply(adapted, { sessionUpdate: "current_mode_update", currentModeId: "plan" });
    expect(next.options[0]).toEqual({ ...ADAPTED, value: "plan" });
    expect(next.options[1]).toBe(adapted.options[1]);
    expect(apply(next, { sessionUpdate: "current_mode_update", currentModeId: "plan" })).toBe(next);
    const config = acpSession(createChatState(), { configOptions: [MODE_CONFIG] });
    expect(apply(config, { sessionUpdate: "current_mode_update", currentModeId: "default" }).options[0].value).toBe(
      "default",
    );
    // no mode option to set: nothing happens
    const none = acpSession(createChatState(), { configOptions: [MODEL] });
    expect(apply(none, { sessionUpdate: "current_mode_update", currentModeId: "plan" })).toBe(none);
  });

  it("config_option_update replaces the list; modes that are not config options stay", () => {
    const adapted = apply(acpSession(createChatState(), { modes: MODES, configOptions: [MODEL] }), {
      sessionUpdate: "current_mode_update",
      currentModeId: "plan",
    });
    const next = apply(adapted, {
      sessionUpdate: "config_option_update",
      configOptions: [{ ...MODEL, currentValue: "haiku" }],
    });
    expect(next.options.map((option) => [option.id, option.value])).toEqual([
      ["mode", "plan"],
      ["model", "haiku"],
    ]);
    // once the agent sends its own mode option, that one replaces the adapted modes
    const own = apply(next, { sessionUpdate: "config_option_update", configOptions: [MODE_CONFIG, MODEL] });
    expect(own.options.map((option) => [option.id, option.label])).toEqual([
      ["mode", "Permission mode"],
      ["model", "Model"],
    ]);
    expect(apply(own, { sessionUpdate: "config_option_update", configOptions: [MODE_CONFIG, MODEL] })).toBe(own);
  });

  it("acpSetOption builds the request for each kind of option, or null", () => {
    const [mode, model] = acpOptions([MODEL], MODES);
    const toggle = acpOptions([{ id: "fast", name: "Fast mode", type: "boolean", currentValue: false }])[0];
    expect(acpSetOption(mode, "plan", SESSION, true)).toEqual({
      method: "session/set_mode",
      params: { sessionId: SESSION, modeId: "plan" },
    });
    expect(acpSetOption(model, "haiku", SESSION)).toEqual({
      method: "session/set_config_option",
      params: { sessionId: SESSION, configId: "model", value: "haiku" },
    });
    expect(acpSetOption(toggle, true, SESSION)).toEqual({
      method: "session/set_config_option",
      params: { sessionId: SESSION, configId: "fast", type: "boolean", value: true },
    });
    expect(acpSetOption(model, "opus", SESSION), "already the value").toBeNull();
    expect(acpSetOption(model, "gpt", SESSION), "not a choice").toBeNull();
    expect(acpSetOption(model, true, SESSION), "wrong type").toBeNull();
    expect(acpSetOption(toggle, "true", SESSION), "wrong type").toBeNull();
    expect(acpSetOption(undefined as never, "x", SESSION)).toBeNull();
  });
});

/* ── permission requests ── */

describe("acpPermission", () => {
  // the request of notes 02 §5.1
  const REQUEST: RequestPermissionRequest = {
    sessionId: SESSION,
    toolCall: {
      toolCallId: "call_7",
      title: "Run npm test",
      kind: "execute",
      status: "pending",
      rawInput: { command: "npm test" },
    },
    options: [
      { optionId: "allow", name: "Allow", kind: "allow_once" },
      { optionId: "allow_always", name: "Always allow", kind: "allow_always" },
      { optionId: "reject", name: "Reject", kind: "reject_once" },
    ],
  };

  it("creates the tool when the request is the first the chat hears of it, and asks about it", () => {
    const { state, question } = acpPermission(freeze(createChatState()), freeze(REQUEST));
    expect(tool(state, "call_7")).toMatchObject({
      id: "t1",
      title: "Run npm test",
      toolKind: "execute",
      reported: "queued",
      input: { command: "npm test" },
    });
    expect(question).toEqual({
      title: "Run npm test",
      toolId: "t1",
      ask: {
        type: "options",
        options: [
          { id: "allow", label: "Allow", intent: "allow" },
          { id: "allow_always", label: "Always allow", intent: "allow", lasting: true },
          { id: "reject", label: "Reject", intent: "reject" },
        ],
      },
    });
  });

  it("merges a partial toolCall into the tool it already has and titles the question with the result", () => {
    const before = fresh(toolCall("call_7", { title: "Edit src/form.tsx", kind: "edit", status: "pending" }));
    const partial = acpPermission(before, { sessionId: SESSION, toolCall: { toolCallId: "call_7" }, options: [] });
    expect(partial.state).toBe(before);
    expect(partial.question.title).toBe("Edit src/form.tsx");
    expect(partial.question.toolId).toBe("t1");
    const retitled = acpPermission(before, {
      sessionId: SESSION,
      toolCall: {
        toolCallId: "call_7",
        title: "Edit src/form.tsx (3 hunks)",
        content: [{ type: "diff", path: "/a", newText: "x" }],
      },
      options: [],
    });
    expect(retitled.question.title).toBe("Edit src/form.tsx (3 hunks)");
    expect(tool(retitled.state, "call_7").content).toEqual([{ type: "diff", path: "/a", oldText: null, newText: "x" }]);
    expect(tool(retitled.state, "call_7").toolKind).toBe("edit");
  });

  it("keeps the agent's order and reads every kind through the table", () => {
    const { question } = acpPermission(createChatState(), {
      sessionId: SESSION,
      toolCall: { toolCallId: "call_1", title: "Approve Plan", kind: "switch_mode" },
      options: [
        { optionId: "reject", name: "No, keep planning", kind: "reject_once" },
        { optionId: "never", name: "Never", kind: "reject_always" },
        { optionId: "exit-plan-default", name: "Yes, manually approve edits", kind: "allow_once" },
        { optionId: "exit-plan-auto", name: "Yes, and use auto mode", kind: "allow_always" },
        { optionId: "later", name: "Ask me later", kind: "defer" },
        { optionId: "bare", name: "", kind: null },
      ],
    });
    expect((question.ask as Extract<ChatAsk, { type: "options" }>).options).toEqual([
      { id: "reject", label: "No, keep planning", intent: "reject" },
      { id: "never", label: "Never", intent: "reject", lasting: true },
      { id: "exit-plan-default", label: "Yes, manually approve edits", intent: "allow" },
      { id: "exit-plan-auto", label: "Yes, and use auto mode", intent: "allow", lasting: true },
      { id: "later", label: "Ask me later", intent: "neutral" },
      { id: "bare", label: "bare", intent: "neutral" },
    ]);
  });

  it("leaves out an option without an id or repeating one, and accepts no options at all", () => {
    const { question } = acpPermission(createChatState(), {
      sessionId: SESSION,
      toolCall: { toolCallId: "call_1" },
      options: [
        { optionId: "a", name: "A", kind: "allow_once" },
        { name: "No id" },
        { optionId: "a", name: "A again" },
        null,
      ] as never,
    });
    expect((question.ask as Extract<ChatAsk, { type: "options" }>).options).toEqual([
      { id: "a", label: "A", intent: "allow" },
    ]);
    const none = acpPermission(createChatState(), {
      sessionId: SESSION,
      toolCall: { toolCallId: "call_2" },
      options: [],
    });
    expect(none.question).toEqual({ title: "Tool call", toolId: "t1", ask: { type: "options", options: [] } });
  });

  it("puts a subagent's request under its parent tool", () => {
    const before = fresh(toolCall("toolu_agent", { kind: "think" }));
    const { state, question } = acpPermission(before, {
      sessionId: SESSION,
      toolCall: {
        toolCallId: "toolu_inner",
        title: "rm -rf build",
        kind: "execute",
        _meta: { claudeCode: { toolName: "Bash", parentToolUseId: "toolu_agent" } },
      },
      options: [{ optionId: "allow-once", name: "Yes", kind: "allow_once" }],
    });
    expect(tool(state, "toolu_inner").parentId).toBe(tool(state, "toolu_agent").id);
    expect(question.toolId).toBe(tool(state, "toolu_inner").id);
  });

  it("still asks when the request names no tool, and never throws on a broken request", () => {
    const broken = acpPermission(createChatState(), { sessionId: SESSION } as AcpPermissionRequest);
    expect(broken.question).toEqual({ title: "Permission requested", ask: { type: "options", options: [] } });
    expect(acpPermission(createChatState(), null as never).question.ask).toEqual({ type: "options", options: [] });
  });
});

/* ── the free-text companion ("Other") ── */

// The request the Claude adapter builds for AskUserQuestion (notes 04 §1.3): one single-select and one multi-select
// question, each followed by its free-text companion. Nothing is required.
const ASK_USER_QUESTION: CreateElicitationRequest = {
  mode: "form",
  sessionId: SESSION,
  toolCallId: "toolu_ask",
  message: "Please answer the following questions.",
  requestedSchema: {
    type: "object",
    properties: {
      question_0: {
        type: "string",
        title: "Library",
        description: "Which date library should the form use?",
        oneOf: [
          { const: "date-fns", title: "date-fns", description: "Small, tree-shakeable" },
          { const: "dayjs", title: "dayjs" },
        ],
      },
      question_0_custom: {
        type: "string",
        title: "Other",
        description: "Type your own answer, or add a note to the option you chose above (optional).",
      },
      question_1: {
        type: "array",
        title: "Targets",
        description: "Which browsers must it support?",
        items: {
          anyOf: [
            { const: "Chrome", title: "Chrome" },
            { const: "Firefox", title: "Firefox" },
            { const: "Safari", title: "Safari" },
          ],
        },
      },
      question_1_custom: {
        type: "string",
        title: "Other",
        description: "Type your own answer to add to your selection above (optional).",
      },
    },
  },
};

describe("foldOther", () => {
  const schema = ASK_USER_QUESTION.mode === "form" ? ASK_USER_QUESTION.requestedSchema : {};
  const fields = schemaFields(schema);

  it("folds Claude's companions into their questions and removes them from the form", () => {
    const folded = foldOther(freeze(fields), freeze(schema));
    expect(folded).toEqual([
      {
        type: "select",
        key: "question_0",
        label: "Library",
        detail: "Which date library should the form use?",
        required: false,
        options: [
          { value: "date-fns", label: "date-fns", detail: "Small, tree-shakeable" },
          { value: "dayjs", label: "dayjs" },
        ],
        other: {
          key: "question_0_custom",
          label: "Other",
          detail: "Type your own answer, or add a note to the option you chose above (optional).",
        },
      },
      {
        type: "multiselect",
        key: "question_1",
        label: "Targets",
        detail: "Which browsers must it support?",
        required: false,
        options: [
          { value: "Chrome", label: "Chrome" },
          { value: "Firefox", label: "Firefox" },
          { value: "Safari", label: "Safari" },
        ],
        other: {
          key: "question_1_custom",
          label: "Other",
          detail: "Type your own answer to add to your selection above (optional).",
        },
      },
    ]);
  });

  it("takes the label and hint from the companion, not from invented text", () => {
    const own = {
      properties: {
        size: { type: "string", enum: ["S", "M"] },
        size_custom: { type: "string", title: "Another size", description: "In centimetres" },
        tone: { type: "string", enum: ["warm", "cool"] },
        tone_custom: { type: "string" },
      },
    };
    const folded = foldOther(schemaFields(own), own);
    expect(folded.map((field) => (field.type === "select" ? field.other : null))).toEqual([
      { key: "size_custom", label: "Another size", detail: "In centimetres" },
      { key: "tone_custom", label: "Other" },
    ]);
  });

  /** The counter-examples of the critique: every one stays two ordinary fields. */
  const NEGATIVE: [string, Record<string, unknown>][] = [
    [
      "the choice field is required",
      {
        properties: { color: { type: "string", enum: ["red", "blue"] }, color_custom: { type: "string" } },
        required: ["color"],
      },
    ],
    [
      "the companion is required",
      {
        properties: { color: { type: "string", enum: ["red", "blue"] }, color_custom: { type: "string" } },
        required: ["color_custom"],
      },
    ],
    [
      "the companion has a pattern",
      {
        properties: {
          color: { type: "string", enum: ["red"] },
          color_custom: { type: "string", pattern: "^#[0-9a-f]{6}$" },
        },
      },
    ],
    [
      "the companion has a format",
      { properties: { color: { type: "string", enum: ["red"] }, color_custom: { type: "string", format: "email" } } },
    ],
    [
      "the companion has a length rule the form reader could not use",
      { properties: { color: { type: "string", enum: ["red"] }, color_custom: { type: "string", minLength: "3" } } },
    ],
    [
      "the companion has a minimum length",
      { properties: { color: { type: "string", enum: ["red"] }, color_custom: { type: "string", minLength: 0 } } },
    ],
    [
      "the companion has a maximum length",
      { properties: { color: { type: "string", enum: ["red"] }, color_custom: { type: "string", maxLength: 40 } } },
    ],
    [
      "the companion has a default",
      { properties: { color: { type: "string", enum: ["red"] }, color_custom: { type: "string", default: "" } } },
    ],
    [
      "the companion has an (empty) enum",
      { properties: { color: { type: "string", enum: ["red"] }, color_custom: { type: "string", enum: [] } } },
    ],
    [
      "the companion offers choices itself",
      {
        properties: {
          color: { type: "string", enum: ["red"] },
          color_custom: { type: "string", oneOf: [{ const: "x", title: "X" }] },
        },
      },
    ],
    [
      "the companion is not a string",
      { properties: { color: { type: "string", enum: ["red"] }, color_custom: { type: "boolean" } } },
    ],
    [
      "the companion does not come directly after",
      {
        properties: {
          color: { type: "string", enum: ["red"] },
          size: { type: "string" },
          color_custom: { type: "string" },
        },
      },
    ],
    [
      "the companion comes first",
      { properties: { color_custom: { type: "string" }, color: { type: "string", enum: ["red"] } } },
    ],
    [
      "the key only looks alike",
      { properties: { color: { type: "string", enum: ["red"] }, colorCustom: { type: "string" } } },
    ],
    [
      "the key has another suffix",
      { properties: { color: { type: "string", enum: ["red"] }, color_custom_2: { type: "string" } } },
    ],
    [
      "the companion belongs to another key",
      { properties: { color: { type: "string", enum: ["red"] }, size_custom: { type: "string" } } },
    ],
    [
      "the companion's key is the choice field's key with a prefix",
      { properties: { color: { type: "string", enum: ["red"] }, my_color_custom: { type: "string" } } },
    ],
    ["the field before is plain text", { properties: { color: { type: "string" }, color_custom: { type: "string" } } }],
    ["the field before is a number", { properties: { color: { type: "integer" }, color_custom: { type: "string" } } }],
  ];
  for (const [name, counter] of NEGATIVE)
    it(`does not fold when ${name}`, () => {
      const plain = schemaFields(counter);
      expect(foldOther(plain, counter)).toBe(plain);
      expect(plain.some((field) => "other" in field)).toBe(false);
    });

  it("checks the fields alone when no schema is given", () => {
    const loose = {
      properties: { color: { type: "string", enum: ["red"] }, color_custom: { type: "string", enum: [] } },
    };
    // with the schema the empty enum is seen and blocks the fold; the fields alone cannot show it
    expect(foldOther(schemaFields(loose), loose).length).toBe(2);
    expect(foldOther(schemaFields(loose)).length).toBe(1);
    const limited = {
      properties: { color: { type: "string", enum: ["red"] }, color_custom: { type: "string", maxLength: 3 } },
    };
    expect(foldOther(schemaFields(limited)).length).toBe(2);
  });

  it("sees every rule of a companion in the fields alone, when the fields carry it", () => {
    const rules: Record<string, unknown>[] = [
      { format: "email" },
      { pattern: "^[a-z]+$" },
      { minLength: 2 },
      { maxLength: 3 },
      { default: "teal" },
    ];
    for (const rule of rules) {
      const ruled = {
        properties: { color: { type: "string", enum: ["red"] }, color_custom: { type: "string", ...rule } },
      };
      const drawn = schemaFields(ruled);
      expect(drawn[1], JSON.stringify(rule)).toMatchObject(rule);
      expect(foldOther(drawn), JSON.stringify(rule)).toBe(drawn);
      expect(foldOther(drawn, ruled), JSON.stringify(rule)).toBe(drawn);
    }
    const required = {
      properties: { color: { type: "string", enum: ["red"] }, color_custom: { type: "string" } },
      required: ["color_custom"],
    };
    expect(foldOther(schemaFields(required)).length).toBe(2);
  });

  it("does not fold twice, or fold a companion onto a field that has one", () => {
    const once = foldOther(fields, schema);
    expect(foldOther(once, schema)).toBe(once);
    const taken: SchemaField[] = [
      {
        type: "select",
        key: "a",
        label: "A",
        required: false,
        options: [{ value: "x", label: "x" }],
        other: { key: "elsewhere", label: "Other" },
      },
      { type: "text", key: "a_custom", label: "a_custom", required: false },
    ];
    expect(foldOther(taken)).toBe(taken);
  });
});

/* ── elicitations ── */

describe("acpElicitation", () => {
  const formAsk = (params: AcpElicitationRequest, state = createChatState()) =>
    acpElicitation(freeze(state), freeze(params)).ask as ChatFormAsk;

  it("turns a form into fields, in the schema's order, titled by the schema or else the message", () => {
    // the request of notes 02 §5.2
    const request: CreateElicitationRequest = {
      mode: "form",
      sessionId: SESSION,
      toolCallId: "call_8",
      message: "How should the release be cut?",
      requestedSchema: {
        type: "object",
        title: "Release options",
        description: "These apply to this release only.",
        properties: {
          channel: {
            type: "string",
            title: "Channel",
            oneOf: [
              { const: "stable", title: "Stable" },
              { const: "beta", title: "Beta", description: "Pre-release" },
            ],
            default: "stable",
          },
          branch: { type: "string", title: "Branch", enum: ["main", "release"] },
          notes: { type: "string", title: "Release notes", maxLength: 500 },
          contact: { type: "string", format: "email" },
          retries: { type: "integer", minimum: 0, maximum: 5, default: 1 },
          ratio: { type: "number", minimum: 0, maximum: 1 },
          dryRun: { type: "boolean", title: "Dry run", default: true },
          targets: {
            type: "array",
            title: "Targets",
            minItems: 1,
            items: {
              anyOf: [
                { const: "npm", title: "npm" },
                { const: "docker", title: "Docker" },
              ],
            },
            default: ["npm"],
          },
          labels: { type: "array", items: { type: "string", enum: ["bug", "feature"] } },
        },
        required: ["channel", "targets"],
      },
    };
    const state = fresh(toolCall("call_8"));
    const question = acpElicitation(freeze(state), freeze(request));
    expect(question.title).toBe("Release options");
    expect(question.detail).toBe("How should the release be cut?\n\nThese apply to this release only.");
    expect(question.toolId).toBe(tool(state, "call_8").id);
    const ask = question.ask as ChatFormAsk;
    expect(ask.type).toBe("form");
    expect(ask.fields.map((field) => [field.key, field.type, field.required])).toEqual([
      ["channel", "select", true],
      ["branch", "select", false],
      ["notes", "text", false],
      ["contact", "text", false],
      ["retries", "number", false],
      ["ratio", "number", false],
      ["dryRun", "boolean", false],
      ["targets", "multiselect", true],
      ["labels", "multiselect", false],
    ]);
    expect(ask.fields).toEqual(schemaFields(request.mode === "form" ? request.requestedSchema : null));
  });

  it("uses the message as the title when the schema has none, with no detail", () => {
    const question = acpElicitation(createChatState(), ASK_USER_QUESTION);
    expect(question.title).toBe("Please answer the following questions.");
    expect(question.detail).toBeUndefined();
    expect(question.toolId, "the tool is not in the transcript").toBeUndefined();
  });

  it("folds the free-text companions by default, and leaves two plain fields when the convention is off", () => {
    expect(formAsk(ASK_USER_QUESTION).fields.map((field) => field.key)).toEqual(["question_0", "question_1"]);
    const plain = acpElicitation(createChatState(), ASK_USER_QUESTION, { otherField: false }).ask as ChatFormAsk;
    expect(plain.fields.map((field) => [field.key, field.type])).toEqual([
      ["question_0", "select"],
      ["question_0_custom", "text"],
      ["question_1", "multiselect"],
      ["question_1_custom", "text"],
    ]);
    expect(plain.fields.some((field) => "other" in field)).toBe(false);
  });

  it("labels the one untitled field of a single question with the question itself", () => {
    const single: AcpElicitationRequest = {
      mode: "form",
      sessionId: SESSION,
      message: "Which date library should the form use?",
      requestedSchema: {
        type: "object",
        properties: {
          question_0: { type: "string", oneOf: [{ const: "dayjs", title: "dayjs" }] },
          question_0_custom: { type: "string", title: "Other" },
        },
      },
    };
    const [field] = formAsk(single).fields;
    expect(field.label).toBe("Which date library should the form use?");
    expect(field.key).toBe("question_0");
    // a field that has a title keeps it
    const titled = structuredClone(single);
    (titled.requestedSchema as { properties: Record<string, { title?: string }> }).properties.question_0.title =
      "Library";
    expect(formAsk(titled).fields[0].label).toBe("Library");
  });

  it("makes a schema with no fields a plain confirm", () => {
    const question = acpElicitation(createChatState(), {
      mode: "form",
      sessionId: SESSION,
      message: "Delete the branch?",
      requestedSchema: {},
    });
    expect(question).toEqual({ title: "Delete the branch?", ask: { type: "form", fields: [] } });
  });

  it("cannot show a form whose schema is not an object schema: it is never a confirm that answers {}", () => {
    const schemas: unknown[] = [
      { type: "array", items: { type: "string" } },
      { type: "string" },
      { type: "object", properties: [1, 2] },
      { properties: "name" },
      { type: ["object", "null"], properties: {} },
    ];
    for (const requestedSchema of schemas) {
      const question = acpElicitation(createChatState(), { mode: "form", message: "Pick", requestedSchema });
      expect(question, JSON.stringify(requestedSchema)).toEqual({
        title: "Pick",
        ask: { type: "unsupported", reason: "This form cannot be shown here." },
      });
      // and what cannot be shown can only be cancelled
      expect(acpAnswer(ELICITATION, question.ask, { type: "form", values: {} })).toBeNull();
      expect(acpAnswer(ELICITATION, question.ask, { type: "cancel" })).toEqual({ action: "cancel" });
    }
    // an object schema that only leaves its type or its fields out is still one
    for (const requestedSchema of [{ type: "object" }, { properties: {} }, { type: null, properties: null }])
      expect(
        acpElicitation(createChatState(), { mode: "form", message: "Sure?", requestedSchema }).ask,
        JSON.stringify(requestedSchema),
      ).toEqual({ type: "form", fields: [] });
  });

  it("does not draw a form for a mode it does not know, even when that mode brings a schema", () => {
    const question = acpElicitation(createChatState(), {
      mode: "_wizard",
      message: "Set up",
      requestedSchema: { type: "object", properties: { name: { type: "string" } } },
      url: "https://example.com/setup",
      elicitationId: "e1",
    });
    expect(question.ask).toEqual({ type: "unsupported", reason: "This kind of question cannot be shown here." });
  });

  it("keeps a field it cannot draw as an unsupported field of the form", () => {
    const fields = formAsk({
      mode: "form",
      message: "Pick",
      requestedSchema: { properties: { when: { type: "object" }, name: { type: "string" } }, required: ["when"] },
    }).fields;
    expect(fields.map((field) => [field.key, field.type, field.required])).toEqual([
      ["when", "unsupported", true],
      ["name", "text", false],
    ]);
  });

  it("offers a page only for an http or https address, with the host a reader should check", () => {
    // the request of notes 02 §5.3
    const request: CreateElicitationRequest = {
      mode: "url",
      sessionId: SESSION,
      elicitationId: "elic_42",
      url: "https://example.com/authorize?state=abc",
      message: "Sign in to continue.",
    };
    expect(acpElicitation(createChatState(), request)).toEqual({
      title: "Sign in to continue.",
      ask: { type: "url", url: "https://example.com/authorize?state=abc", host: "example.com" },
    });
    const hosts: [string, string][] = [
      ["http://localhost:8080/cb", "localhost:8080"],
      ["https://user:pw@evil.example/login", "evil.example"],
      ["https://EXAMPLE.com", "example.com"],
      ["https://exаmple.com/x", "xn--exmple-4nf.com"], // a Cyrillic "а": the host shows what it really is
    ];
    for (const [url, host] of hosts) {
      const ask = acpElicitation(createChatState(), { ...request, url }).ask;
      expect(ask.type === "url" && ask.host, url).toBe(host);
    }
  });

  it("does not offer a page for any other address", () => {
    const urls: unknown[] = [
      "javascript:alert(1)",
      "file:///etc/passwd",
      "data:text/html,<script>alert(1)</script>",
      "myapp://callback",
      "//example.com/x",
      "example.com",
      "",
      null,
      undefined,
      42,
    ];
    for (const url of urls) {
      const question = acpElicitation(createChatState(), { mode: "url", message: "Sign in", elicitationId: "e", url });
      expect(question.ask, String(url)).toEqual({
        type: "unsupported",
        reason: "This link cannot be opened from here.",
      });
    }
  });

  it("cannot show a mode it does not know, a form without a schema, or a request that is not one", () => {
    const unknown = acpElicitation(createChatState(), { mode: "_voice", message: "Say yes", sessionId: SESSION });
    expect(unknown).toEqual({
      title: "Say yes",
      ask: { type: "unsupported", reason: "This kind of question cannot be shown here." },
    });
    expect(acpElicitation(createChatState(), { mode: "form", message: "Fill in" }).ask).toEqual({
      type: "unsupported",
      reason: "This question came without a form.",
    });
    const nothing = acpElicitation(createChatState(), undefined as never);
    expect(nothing.title).toBe("The agent asks for your input");
    expect(nothing.ask.type).toBe("unsupported");
  });
});

/* ── answers ── */

const PERMISSION = "session/request_permission";
const ELICITATION = "elicitation/create";

describe("acpAnswer: the exact JSON of every answer", () => {
  const options: ChatAsk = {
    type: "options",
    options: [
      { id: "allow", label: "Allow", intent: "allow" },
      { id: "reject", label: "Reject", intent: "reject" },
    ],
  };
  const form = acpElicitation(createChatState(), ASK_USER_QUESTION).ask as ChatFormAsk;
  const page: ChatAsk = { type: "url", url: "https://example.com/authorize?state=abc", host: "example.com" };
  const unsupported: ChatAsk = { type: "unsupported", reason: "This kind of question cannot be shown here." };
  const json = (value: unknown) => JSON.parse(JSON.stringify(value));

  it("permission: an offered option is selected, cancel is cancelled", () => {
    expect(json(acpAnswer(PERMISSION, options, { type: "option", optionId: "allow" }))).toEqual({
      outcome: { outcome: "selected", optionId: "allow" },
    });
    expect(json(acpAnswer(PERMISSION, options, { type: "option", optionId: "reject" }))).toEqual({
      outcome: { outcome: "selected", optionId: "reject" },
    });
    expect(json(acpAnswer(PERMISSION, options, { type: "cancel" }))).toEqual({ outcome: { outcome: "cancelled" } });
    expect(json(acpAnswer(PERMISSION, options, { type: "withdrawn" }))).toEqual({ outcome: { outcome: "cancelled" } });
    expect(JSON.stringify(acpAnswer(PERMISSION, options, { type: "option", optionId: "allow" }))).toBe(
      '{"outcome":{"outcome":"selected","optionId":"allow"}}',
    );
  });

  it("permission: anything else is not an answer", () => {
    expect(acpAnswer(PERMISSION, options, { type: "option", optionId: "allow_always" }), "not offered").toBeNull();
    expect(acpAnswer(PERMISSION, options, { type: "decline" })).toBeNull();
    expect(acpAnswer(PERMISSION, options, { type: "accept" })).toBeNull();
    expect(acpAnswer(PERMISSION, options, { type: "form", values: {} })).toBeNull();
    expect(acpAnswer(PERMISSION, form, { type: "form", values: {} }), "a form is never a permission").toBeNull();
    expect(acpAnswer(PERMISSION, form, { type: "cancel" }), "a form is never a permission").toBeNull();
    expect(acpAnswer(PERMISSION, page, { type: "withdrawn" }), "a page is never a permission").toBeNull();
    expect(acpAnswer(PERMISSION, page, { type: "accept" })).toBeNull();
    expect(acpAnswer(PERMISSION, { type: "options", options: [] }, { type: "cancel" })).toEqual({
      outcome: { outcome: "cancelled" },
    });
  });

  it("form: accept always carries content, decline and cancel carry nothing", () => {
    expect(json(acpAnswer(ELICITATION, form, { type: "form", values: { question_0: "dayjs" } }))).toEqual({
      action: "accept",
      content: { question_0: "dayjs" },
    });
    expect(JSON.stringify(acpAnswer(ELICITATION, form, { type: "form", values: {} }))).toBe(
      '{"action":"accept","content":{}}',
    );
    expect(JSON.stringify(acpAnswer(ELICITATION, form, { type: "decline" }))).toBe('{"action":"decline"}');
    expect(JSON.stringify(acpAnswer(ELICITATION, form, { type: "cancel" }))).toBe('{"action":"cancel"}');
    expect(JSON.stringify(acpAnswer(ELICITATION, form, { type: "withdrawn" }))).toBe('{"action":"cancel"}');
    expect(JSON.stringify(acpAnswer(ELICITATION, { type: "form", fields: [] }, { type: "form", values: {} }))).toBe(
      '{"action":"accept","content":{}}',
    );
  });

  it("form: an answer that does not fit the fields is not an answer", () => {
    expect(acpAnswer(ELICITATION, form, { type: "form", values: { question_0: "moment" } }), "not offered").toBeNull();
    expect(acpAnswer(ELICITATION, form, { type: "form", values: { stray: "x" } }), "unknown key").toBeNull();
    expect(acpAnswer(ELICITATION, form, { type: "accept" })).toBeNull();
    expect(acpAnswer(ELICITATION, form, { type: "option", optionId: "allow" })).toBeNull();
  });

  it("page: accept has no content", () => {
    expect(JSON.stringify(acpAnswer(ELICITATION, page, { type: "accept" }))).toBe('{"action":"accept"}');
    expect(JSON.stringify(acpAnswer(ELICITATION, page, { type: "decline" }))).toBe('{"action":"decline"}');
    expect(JSON.stringify(acpAnswer(ELICITATION, page, { type: "cancel" }))).toBe('{"action":"cancel"}');
    expect(JSON.stringify(acpAnswer(ELICITATION, page, { type: "withdrawn" }))).toBe('{"action":"cancel"}');
    expect(acpAnswer(ELICITATION, page, { type: "form", values: {} })).toBeNull();
  });

  it("a question that could not be shown can only be cancelled, in the vocabulary of where it came from", () => {
    expect(json(acpAnswer(ELICITATION, unsupported, { type: "cancel" }))).toEqual({ action: "cancel" });
    expect(json(acpAnswer(ELICITATION, unsupported, { type: "withdrawn" }))).toEqual({ action: "cancel" });
    expect(json(acpAnswer(PERMISSION, unsupported, { type: "cancel" }))).toEqual({ outcome: { outcome: "cancelled" } });
    expect(acpAnswer(ELICITATION, unsupported, { type: "decline" })).toBeNull();
    expect(acpAnswer(ELICITATION, unsupported, { type: "accept" })).toBeNull();
    expect(
      acpAnswer(ELICITATION, options, { type: "option", optionId: "allow" }),
      "options are never an elicitation",
    ).toBeNull();
  });

  it("knows only the two methods that ask, and survives junk", () => {
    expect(acpAnswer(ELICITATION, options, { type: "cancel" }), "options are never an elicitation").toBeNull();
    expect(acpAnswer(ELICITATION, options, { type: "withdrawn" })).toBeNull();
    expect(acpAnswer("fs/read_text_file", form, { type: "cancel" })).toBeNull();
    expect(acpAnswer("", page, { type: "accept" })).toBeNull();
    expect(acpAnswer("fs/read_text_file", options, { type: "cancel" })).toBeNull();
    expect(acpAnswer(PERMISSION, options, null as never)).toBeNull();
    expect(acpAnswer(PERMISSION, null as never, { type: "cancel" })).toBeNull();
    expect(acpAnswer(PERMISSION, options, { type: "toString" } as never)).toBeNull();
    expect(acpAnswer(ELICITATION, form, { type: "constructor" } as never)).toBeNull();
  });

  /** What the reader did in the form → the content Claude's adapter reads (notes 04 §1.4). */
  const send = (raw: Record<string, SchemaRaw>) => {
    const read = readSchemaValues(form.fields, raw);
    expect(read.errors).toEqual({});
    return json(acpAnswer(ELICITATION, form, { type: "form", values: read.values }));
  };

  it("content: an option chosen", () => {
    expect(send({ question_0: { value: "date-fns" }, question_1: { value: [] } })).toEqual({
      action: "accept",
      content: { question_0: "date-fns" },
    });
  });

  it("content: Other chosen on a single-select sends only the companion key", () => {
    expect(send({ question_0: { value: "", other: "Temporal, no library", otherChosen: true } })).toEqual({
      action: "accept",
      content: { question_0_custom: "Temporal, no library" },
    });
  });

  it("content: a multi-select with two options and Other sends the picks and the companion", () => {
    expect(send({ question_1: { value: ["Safari", "Chrome"], other: "Ladybird", otherChosen: true } })).toEqual({
      action: "accept",
      content: { question_1: ["Chrome", "Safari"], question_1_custom: "Ladybird" },
    });
    // Other alone on a multi-select: the list is sent empty next to it
    expect(send({ question_1: { value: [], other: "Ladybird", otherChosen: true } })).toEqual({
      action: "accept",
      content: { question_1: [], question_1_custom: "Ladybird" },
    });
  });

  it("content: nothing answered is an accept with empty content, and text typed next to an unchosen Other is not sent", () => {
    expect(send({})).toEqual({ action: "accept", content: {} });
    expect(send({ question_0: { value: "dayjs", other: "ignored", otherChosen: false } })).toEqual({
      action: "accept",
      content: { question_0: "dayjs" },
    });
  });

  it("content: every kind of value in the form's order, booleans always, empty optional fields never", () => {
    const schema = {
      properties: {
        name: { type: "string" },
        retries: { type: "integer" },
        ratio: { type: "number" },
        dryRun: { type: "boolean" },
        notes: { type: "string" },
        targets: { type: "array", items: { type: "string", enum: ["npm", "docker"] } },
        labels: { type: "array", items: { type: "string", enum: ["bug"] } },
      },
      required: ["targets"],
    };
    const ask: ChatFormAsk = { type: "form", fields: schemaFields(schema) };
    const read = readSchemaValues(ask.fields, {
      targets: { value: ["npm"] },
      ratio: { value: "0.5" },
      retries: { value: "2" },
      name: { value: " Ada " },
      dryRun: { value: false },
    });
    expect(JSON.stringify(acpAnswer(ELICITATION, ask, { type: "form", values: read.values }))).toBe(
      '{"action":"accept","content":{"name":" Ada ","retries":2,"ratio":0.5,"dryRun":false,"targets":["npm"]}}',
    );
  });
});

describe("unfoldOther", () => {
  const fields = (acpElicitation(createChatState(), ASK_USER_QUESTION).ask as ChatFormAsk).fields;

  it("is the identity on what the form reader returns", () => {
    const raws: Record<string, SchemaRaw>[] = [
      {},
      { question_0: { value: "dayjs" } },
      { question_0: { value: "", other: "own", otherChosen: true }, question_1: { value: ["Firefox"] } },
      { question_1: { value: ["Firefox", "Chrome"], other: "Ladybird", otherChosen: true } },
    ];
    for (const raw of raws) {
      const { values } = readSchemaValues(fields, raw);
      expect(unfoldOther(freeze(values), freeze(fields))).toEqual(values);
    }
  });

  it("passes a pick together with its note (Claude reads the text as a note on the pick)", () => {
    expect(unfoldOther({ question_0: "dayjs", question_0_custom: "but pin the version" }, fields)).toEqual({
      question_0: "dayjs",
      question_0_custom: "but pin the version",
    });
  });

  it("never sends blank Other text, a key the form does not have, or a value the protocol cannot carry", () => {
    const values = {
      question_0: "dayjs",
      question_0_custom: "   ",
      question_1: ["Chrome", 4, null],
      stray: "x",
      __proto__: "y",
    } as never;
    expect(unfoldOther(values, fields)).toEqual({ question_0: "dayjs", question_1: ["Chrome"] });
    const numbers: SchemaField[] = [
      { type: "number", key: "n", label: "n", required: false, integer: false },
      { type: "number", key: "zero", label: "zero", required: false, integer: false },
      { type: "text", key: "__proto__", label: "odd", required: false },
      { type: "unsupported", key: "u", label: "u", required: false, reason: "no" },
    ];
    const sent = unfoldOther(
      Object.fromEntries([
        ["n", Number.NaN],
        ["zero", -0],
        ["__proto__", "kept"],
        ["u", "x"],
      ]),
      numbers,
    );
    expect(Object.keys(sent)).toEqual(["zero", "__proto__"]);
    expect(Object.is(sent.zero, 0)).toBe(true);
    expect(JSON.stringify(sent)).toBe('{"zero":0,"__proto__":"kept"}');
    expect(unfoldOther(null as never, fields)).toEqual({});
  });
});

/* ── the end of a turn ── */

describe("acpEnd", () => {
  it("passes the five stop reasons through", () => {
    for (const stopReason of ["end_turn", "max_tokens", "max_turn_requests", "refusal", "cancelled"])
      expect(acpEnd({ stopReason })).toEqual({ kind: "stop", reason: stopReason });
  });

  it("keeps a reason it does not know as raw text, and reads a result with none as a plain stop", () => {
    expect(acpEnd({ stopReason: "budget_exhausted" })).toEqual({
      kind: "stop",
      reason: "other",
      raw: "budget_exhausted",
    });
    expect(acpEnd({ stopReason: "toString" })).toEqual({ kind: "stop", reason: "other", raw: "toString" });
    for (const result of [{}, { stopReason: null }, { stopReason: 3 }, null, undefined, "end_turn"])
      expect(acpEnd(result as never), JSON.stringify(result)).toEqual({ kind: "stop", reason: "" });
  });

  it("reads the code and the message of an error from any shape, and never its data", () => {
    expect(acpEnd({ error: { code: -32603, message: "Internal error", data: { secret: "token" } } })).toEqual({
      kind: "error",
      message: "Internal error",
      code: -32603,
    });
    expect(acpEnd({ error: new Error("ACP connection closed") })).toEqual({
      kind: "error",
      message: "ACP connection closed",
    });
    expect(acpEnd({ error: Object.assign(new Error("boom"), { code: -32099, data: "x" }) })).toEqual({
      kind: "error",
      message: "boom",
      code: -32099,
    });
    expect(acpEnd({ error: "the pipe broke" })).toEqual({ kind: "error", message: "the pipe broke" });
    for (const error of [undefined, null, 7, {}, { message: 5 }, { code: "E_FAIL" }])
      expect(acpEnd({ error }), JSON.stringify(error)).toEqual({ kind: "error", message: "" });
  });

  it("says what the reader can do for the codes it knows", () => {
    expect(acpEnd({ error: { code: -32000, message: "Authentication required" } })).toEqual({
      kind: "error",
      message: "Sign-in required",
      code: -32000,
      retryable: false,
    });
    expect(acpEnd({ error: { code: -32002, message: "Resource not found" } })).toEqual({
      kind: "error",
      message: "Session not found",
      code: -32002,
      retryable: false,
    });
    expect(
      acpEnd({ error: { code: -32603, message: "Internal error", data: { errorKind: "rate_limit", rateLimit: {} } } }),
    ).toEqual({
      kind: "error",
      message: "Rate limited",
      code: -32603,
      retryable: true,
    });
    expect(acpEnd({ error: { code: -32603, message: "Overloaded", data: { errorKind: "valueOf" } } })).toEqual({
      kind: "error",
      message: "Overloaded",
      code: -32603,
    });
  });

  it("treats a cancelled request as a cancelled turn", () => {
    expect(acpEnd({ error: { code: -32800, message: "Request cancelled" } })).toEqual({
      kind: "stop",
      reason: "cancelled",
    });
  });

  it("keeps a long message to one line of at most 300 characters", () => {
    const end = acpEnd({ error: { message: `first line\n  second ${"x".repeat(400)}` } });
    expect(end.kind === "error" && end.message.startsWith("first line second xxx")).toBe(true);
    expect(end.kind === "error" && [...end.message].length).toBe(300);
    expect(end.kind === "error" && end.message.endsWith("…")).toBe(true);
  });
});

/* ── what is sent ── */

describe("acpPrompt and acpClientCapabilities", () => {
  it("sends text as one text block", () => {
    expect(acpPrompt("Add a date picker")).toEqual([{ type: "text", text: "Add a date picker" }]);
    expect(acpPrompt("")).toEqual([]);
  });

  it("sends links and files as resource links, which every agent takes", () => {
    expect(
      acpPrompt("Look", [
        { type: "link", href: "https://example.com/spec", label: "The spec", detail: "v2" },
        { type: "file", name: "/work/src/a b.ts", text: "export {}", mime: "text/typescript" },
        { type: "file", name: "notes.md" },
        { type: "file", name: "zed://file/x", text: "y" },
        { type: "text", text: "and this" },
      ]),
    ).toEqual([
      { type: "text", text: "Look" },
      { type: "resource_link", uri: "https://example.com/spec", name: "The spec", description: "v2" },
      {
        type: "resource_link",
        uri: "file:///work/src/a%20b.ts",
        name: "/work/src/a b.ts",
        mimeType: "text/typescript",
      },
      { type: "resource_link", uri: "file:///notes.md", name: "notes.md" },
      { type: "resource_link", uri: "zed://file/x", name: "zed://file/x" },
      { type: "text", text: "and this" },
    ]);
  });

  it("writes a file's path as an address that names that file and nothing else", () => {
    const uri = (name: string) => (acpPrompt("", [{ type: "file", name }])[0] as { uri: string }).uri;
    const paths: [string, string][] = [
      ["C:\\Users\\a\\b c.ts", "file:///C:/Users/a/b%20c.ts"],
      ["c:/Users/a/b.ts", "file:///c:/Users/a/b.ts"],
      ["/work/a#b?.ts", "file:///work/a%23b%3F.ts"],
      ["/work/100%.md", "file:///work/100%25.md"],
      ["/work/é.md", "file:///work/%C3%A9.md"],
      ["/work/\uD83D\uDE00.md", "file:///work/%F0%9F%98%80.md"],
      ["/work/half\uD83D.md", "file:///work/half%EF%BF%BD.md"],
      ["src/a.ts", "file:///src/a.ts"],
      ["https://example.com/a b", "https://example.com/a b"],
    ];
    for (const [name, expected] of paths) {
      expect(uri(name), name).toBe(expected);
      // every one of them is an address the standard parser reads back
      expect(() => new URL(uri(name)), name).not.toThrow();
    }
    expect(new URL(uri("/work/a#b?.ts")).hash + new URL(uri("/work/a#b?.ts")).search).toBe("");
    // and the name the reader sees stays the one they attached
    expect(acpPrompt("", [{ type: "file", name: "C:\\Users\\a\\b.ts" }])[0]).toMatchObject({
      name: "C:\\Users\\a\\b.ts",
    });
  });

  it("leaves out a part that lacks what its kind needs, without throwing, and never sends a nameless link", () => {
    const broken = [
      { type: "file" },
      { type: "file", name: "" },
      { type: "file", name: 4 },
      { type: "link" },
      { type: "link", label: "No address" },
      { type: "link", href: "  ", label: "Blank" },
      { type: "image" },
      { type: "image", src: 7 },
      { type: "text" },
      { type: "text", text: 9 },
      { type: "hologram" },
      {},
      "file",
      4,
      undefined,
    ];
    for (const part of broken)
      expect(acpPrompt("", [part as never], { image: true, embeddedContext: true }), JSON.stringify(part)).toEqual([]);
    expect(acpPrompt("go", broken as never)).toEqual([{ type: "text", text: "go" }]);
    expect(
      acpPrompt("", [
        { type: "link", href: "https://example.com/spec", label: "" },
        { type: "link", href: "https://example.com/b", label: 3 as never, detail: 4 as never },
        { type: "image", src: "https://example.com/a.png", alt: " " },
        { type: "file", name: "a.md", text: 5 as never, mime: 6 as never },
      ]),
    ).toEqual([
      { type: "resource_link", uri: "https://example.com/spec", name: "https://example.com/spec" },
      { type: "resource_link", uri: "https://example.com/b", name: "https://example.com/b" },
      { type: "resource_link", uri: "https://example.com/a.png", name: "Image" },
      { type: "resource_link", uri: "file:///a.md", name: "a.md" },
    ]);
  });

  it("embeds a file's text only for an agent that takes embedded context", () => {
    const file = { type: "file" as const, name: "/work/a.ts", text: "export {}", mime: "text/typescript" };
    expect(acpPrompt("", [file], { embeddedContext: true })).toEqual([
      { type: "resource", resource: { uri: "file:///work/a.ts", text: "export {}", mimeType: "text/typescript" } },
    ]);
    expect(acpPrompt("", [file], { embeddedContext: false })[0].type).toBe("resource_link");
    expect(acpPrompt("", [file], { image: true })[0].type).toBe("resource_link");
    expect(acpPrompt("", [{ type: "file", name: "/work/b.ts" }], { embeddedContext: true })[0].type).toBe(
      "resource_link",
    );
  });

  it("sends an image only to an agent that takes images, and leaves out what has no protocol form", () => {
    const image = { type: "image" as const, src: "data:image/png;base64,iVBORw0KGgo=", alt: "A screenshot" };
    expect(acpPrompt("See", [image], { image: true })).toEqual([
      { type: "text", text: "See" },
      { type: "image", mimeType: "image/png", data: "iVBORw0KGgo=" },
    ]);
    expect(acpPrompt("See", [image])).toEqual([{ type: "text", text: "See" }]);
    expect(acpPrompt("See", [image], { image: null })).toHaveLength(1);
    // an image that is an address, not data, can go as a link
    expect(acpPrompt("", [{ type: "image", src: "https://example.com/a.png", alt: "Chart" }], { image: true })).toEqual(
      [{ type: "resource_link", uri: "https://example.com/a.png", name: "Chart" }],
    );
    expect(acpPrompt("", [{ type: "other", label: "Audio" }, null as never], { image: true })).toEqual([]);
  });

  it("advertises exactly what the chat handles", () => {
    expect(JSON.stringify(acpClientCapabilities())).toBe(
      '{"elicitation":{"form":{},"url":{}},"session":{"notices":{}}}',
    );
    expect(JSON.stringify(acpClientCapabilities({ url: false }))).toBe(
      '{"elicitation":{"form":{}},"session":{"notices":{}}}',
    );
    expect(acpClientCapabilities({ url: true })).toEqual(acpClientCapabilities());
  });
});

/* ── a replayed session ── */

describe("acpUpdate: session/load replays history as ordinary updates", () => {
  it("builds the same transcript as the live run did, with nothing live and nothing local", () => {
    const recorded: AcpSessionUpdate[] = [
      userText("Add a date picker", { messageId: "msg_u1" }),
      thought("The form has no date field.", { messageId: "msg_01" }),
      agentText("I'll read the form. ", { messageId: "msg_01" }),
      toolCall("toolu_01", { title: "Read src/form.tsx", kind: "read", status: "pending" }),
      toolUpdate("toolu_01", { status: "completed", content: [{ type: "content", content: text("…") }] }),
      agentText("Done.", { messageId: "msg_02" }),
      userText("Thanks", { messageId: "msg_u2" }),
    ];
    const state = fresh(...recorded);
    expect(state.items.map((item) => [item.kind, said(item)])).toEqual([
      ["message", "Add a date picker"],
      ["thought", "The form has no date field."],
      ["message", "I'll read the form. "],
      ["tool", ""],
      ["message", "Done."],
      ["message", "Thanks"],
    ]);
    expect(state.items.some((item) => "live" in item || "local" in item)).toBe(false);
    expect(state.turn).toBe("idle");
    // a tool call the client already holds is an upsert, so replaying over it does not add a second one
    expect(tools(apply(state, recorded[3], recorded[4]))).toHaveLength(1);
  });

  it("applies updates while a question is open without touching the question", () => {
    const asked = openQuestion(fresh(toolCall("toolu_01")), {
      title: "Run toolu_01",
      toolId: "t1",
      ask: { type: "options", options: [] },
    });
    const next = apply(asked, toolUpdate("toolu_01", { status: "in_progress" }), agentText("meanwhile"));
    expect(next.items[1]).toBe(asked.items[1]);
    expect(tool(next, "toolu_01")).toMatchObject({ reported: "running", status: "blocked" });
    expect(appendChunk(next, "agent", text("!")).items).toHaveLength(3);
  });
});

/* ── the store: createAcpChat ── */

const PERMISSION_REQUEST: RequestPermissionRequest = {
  sessionId: SESSION,
  toolCall: { toolCallId: "call_7", title: "Run npm test", kind: "execute", status: "pending" },
  options: [
    { optionId: "allow", name: "Allow", kind: "allow_once" },
    { optionId: "reject", name: "Reject", kind: "reject_once" },
  ],
};
const URL_REQUEST: CreateElicitationRequest = {
  mode: "url",
  sessionId: SESSION,
  elicitationId: "elic_42",
  url: "https://example.com/authorize?state=abc",
  message: "Sign in to continue.",
};
const CONFIRM_REQUEST: AcpElicitationRequest = { mode: "form", message: "Delete the branch?", requestedSchema: {} };

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}
function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

const started = (options?: Parameters<typeof createAcpChat>[0]): AcpChat => {
  const chat = createAcpChat(options);
  chat.start({ sessionId: SESSION });
  return chat;
};
const questions = (chat: AcpChat) => chat.get().items.filter((item): item is ChatQuestion => item.kind === "question");
const lastQuestion = (chat: AcpChat): ChatQuestion => {
  const all = questions(chat);
  if (all.length === 0) throw new Error("no question");
  return all[all.length - 1];
};
const userMessages = (chat: AcpChat) =>
  chat
    .get()
    .items.filter((item): item is ChatMessage => item.kind === "message" && item.from === "user")
    .map(said);
/** A turn that stays in flight until the test ends it. */
const openTurn = (chat: AcpChat, words: string, attachments?: Parameters<AcpChat["prompt"]>[2]) => {
  const sent = deferred<{ stopReason: string }>();
  const blocks: unknown[] = [];
  const done = chat.prompt(
    words,
    (prompt) => {
      blocks.push(...prompt);
      return sent.promise;
    },
    attachments,
  );
  return { ...sent, done, blocks, end: (stopReason = "end_turn") => (sent.resolve({ stopReason }), done) };
};

describe("createAcpChat: wiring", () => {
  it("is a chat store with the ACP handlers on top, every one of them usable detached", async () => {
    const { get, start, sessionUpdate, requestPermission, elicit, elicitationComplete, answer, sessionId } =
      createAcpChat();
    expect(sessionId()).toBeUndefined();
    start({ sessionId: SESSION });
    expect(sessionId()).toBe(SESSION);
    sessionUpdate(note(agentText("hello")));
    const permission = requestPermission(PERMISSION_REQUEST);
    const page = elicit(URL_REQUEST);
    const [first, second] = get().items.filter((item) => item.kind === "question");
    expect(answer(first.id, { type: "option", optionId: "allow" })).toBe(true);
    expect(answer(second.id, { type: "accept" })).toBe(true);
    await expect(permission).resolves.toEqual({ outcome: { outcome: "selected", optionId: "allow" } });
    await expect(page).resolves.toEqual({ action: "accept" });
    elicitationComplete({ elicitationId: "elic_42" });
    expect(get().items.map((item) => item.kind)).toEqual(["message", "tool", "question", "question"]);
    expect((get().items[3] as ChatQuestion).outcome).toBe("answered");
  });

  it("takes the SDK's handler context or the bare params, and does the same with both", async () => {
    const signal = new AbortController().signal;
    const bare = started();
    const wrapped = started();
    bare.sessionUpdate(note(agentText("hello")));
    wrapped.sessionUpdate({ method: "session/update", params: note(agentText("hello")), signal, agent: {} } as never);
    const a = bare.requestPermission(PERMISSION_REQUEST);
    const b = wrapped.requestPermission({ params: PERMISSION_REQUEST, requestId: 1, signal });
    const c = bare.elicit(URL_REQUEST);
    const d = wrapped.elicit({ params: URL_REQUEST, requestId: 2, signal });
    expect(wrapped.get()).toEqual(bare.get());
    for (const chat of [bare, wrapped]) {
      const [permission, page] = questions(chat);
      chat.answer(permission.id, { type: "option", optionId: "reject" });
      chat.answer(page.id, { type: "accept" });
    }
    bare.elicitationComplete({ elicitationId: "elic_42" });
    wrapped.elicitationComplete({ params: { elicitationId: "elic_42" }, signal });
    expect(await a).toEqual(await b);
    expect(await c).toEqual(await d);
    expect(wrapped.get()).toEqual(bare.get());
    expect(lastQuestion(wrapped).answerLabel).toBe("The page reported it is finished");
  });

  it("reads a bare payload as the payload even when it has a field called params", async () => {
    const chat = started();
    chat.sessionUpdate({
      ...note(agentText("hello")),
      params: { sessionId: SESSION, update: agentText("wrong") },
    } as never);
    expect(chat.get().items.map(said)).toEqual(["hello"]);
    const form = chat.elicit({
      ...CONFIRM_REQUEST,
      params: { mode: "url", url: "https://example.com", message: "wrong" },
    });
    expect(lastQuestion(chat)).toMatchObject({ title: "Delete the branch?", ask: { type: "form" } });
    const permission = chat.requestPermission({
      ...PERMISSION_REQUEST,
      params: { toolCall: { toolCallId: "wrong" } },
    } as never);
    expect(lastQuestion(chat).title).toBe("Run npm test");
    chat.close();
    await Promise.all([form, permission]);
    chat.elicitationComplete({ elicitationId: "elic_42", params: { elicitationId: "wrong" } } as never);
  });

  it("never throws on a notification that is not one", () => {
    const chat = started();
    const before = chat.get();
    for (const junk of [undefined, null, 4, "x", [], {}, { params: null }, { params: {} }, { sessionId: SESSION }])
      expect(() => chat.sessionUpdate(junk as never)).not.toThrow();
    for (const junk of [undefined, null, {}, { params: {} }, { elicitationId: 7 }])
      expect(() => chat.elicitationComplete(junk as never)).not.toThrow();
    expect(chat.get()).toBe(before);
  });

  it("applies each update as one change and tells subscribers once", () => {
    const chat = started();
    const seen: ChatState[] = [];
    chat.subscribe((state) => seen.push(state));
    chat.sessionUpdate(note(agentText("a")));
    chat.sessionUpdate(note(agentText("b")));
    chat.sessionUpdate(note({ sessionUpdate: "plan_removed", planId: "x" }));
    chat.sessionUpdate(note({ sessionUpdate: "from_the_future" }));
    expect(seen).toHaveLength(2);
    expect(seen[1]).toBe(chat.get());
  });
});

describe("createAcpChat: one session", () => {
  it("accepts any session until start names one, then only that one", () => {
    const chat = createAcpChat();
    chat.sessionUpdate({ sessionId: "sess_a", update: agentText("a") });
    chat.start({ sessionId: "sess_b" });
    const before = chat.get();
    chat.sessionUpdate({ sessionId: "sess_a", update: agentText(" more") });
    chat.sessionUpdate({ params: { sessionId: "sess_a", update: toolCall("toolu_x") } });
    expect(chat.get()).toBe(before);
    chat.sessionUpdate({ sessionId: "sess_b", update: agentText("b") });
    expect(chat.get().items.map(said)).toEqual(["ab"]);
    // an update that names no session is taken
    chat.sessionUpdate({ update: agentText("c") } as never);
    expect(chat.get().items.map(said)).toEqual(["abc"]);
  });

  it("rejects a request for another session with an error shaped like JSON-RPC's, and opens nothing", async () => {
    const chat = started();
    const before = chat.get();
    const permission = chat.requestPermission({
      params: { ...PERMISSION_REQUEST, sessionId: "another" },
      requestId: 9,
    });
    const form = chat.elicit({ ...CONFIRM_REQUEST, sessionId: "another" });
    for (const request of [permission, form]) {
      const error = await request.then(
        () => null,
        (reason: unknown) => reason as { code: number; message: string },
      );
      expect(error).toBeInstanceOf(Error);
      expect(error?.code).toBe(-32602);
      expect(error?.message).toBe("Invalid params: this client is not showing that session");
    }
    expect(chat.get()).toBe(before);
    expect(chat.withdrawRequest(9)).toBe(false);
  });

  it("builds the rejection with requestError when the app gives one", async () => {
    class RpcError extends Error {
      constructor(
        readonly code: number,
        message: string,
      ) {
        super(message);
      }
    }
    const chat = started({ requestError: (code, message) => new RpcError(code, message) });
    const error = await chat
      .requestPermission({ ...PERMISSION_REQUEST, sessionId: "another" })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RpcError);
    expect((error as RpcError).code).toBe(-32602);
  });

  it("accepts a request that names no session, and every request before start", async () => {
    const early = createAcpChat();
    const first = early.requestPermission({ ...PERMISSION_REQUEST, sessionId: "whichever" });
    expect(questions(early)).toHaveLength(1);
    early.close();
    await expect(first).resolves.toEqual({ outcome: { outcome: "cancelled" } });

    const chat = started();
    const form = chat.elicit(CONFIRM_REQUEST);
    expect(questions(chat)).toHaveLength(1);
    chat.answer(lastQuestion(chat).id, { type: "decline" });
    await expect(form).resolves.toEqual({ action: "decline" });
  });

  it("forgets the session on reset, so a replay that starts before start is not dropped", () => {
    const chat = started();
    chat.reset();
    expect(chat.sessionId()).toBeUndefined();
    chat.sessionUpdate({ sessionId: "sess_loaded", update: userText("Earlier prompt") });
    expect(userMessages(chat)).toEqual(["Earlier prompt"]);
    chat.start({ sessionId: "sess_loaded" });
    chat.sessionUpdate({ sessionId: SESSION, update: agentText("stale") });
    expect(chat.get().items).toHaveLength(1);
    // a start without an id keeps the one it has
    chat.start({ modes: { currentModeId: "a", availableModes: [{ id: "a", name: "A" }] } } as never);
    expect(chat.sessionId()).toBe("sess_loaded");
    expect(chat.get().options).toHaveLength(1);
  });
});

describe("createAcpChat: permission requests", () => {
  it("merges the request's tool call, asks about it, and answers with the option the reader chose", async () => {
    const chat = started();
    const response = chat.requestPermission({ params: PERMISSION_REQUEST, requestId: 4 });
    const question = lastQuestion(chat);
    expect(question).toMatchObject({ title: "Run npm test", status: "blocked", toolId: tool(chat.get(), "call_7").id });
    expect(tool(chat.get(), "call_7").status).toBe("blocked");
    expect(chat.answer(question.id, { type: "option", optionId: "nope" })).toBe(false);
    expect(chat.answer(question.id, { type: "decline" })).toBe(false);
    expect(lastQuestion(chat).outcome).toBeUndefined();
    expect(chat.answer(question.id, { type: "option", optionId: "allow" })).toBe(true);
    expect(JSON.stringify(await response)).toBe('{"outcome":{"outcome":"selected","optionId":"allow"}}');
    expect(lastQuestion(chat)).toMatchObject({ outcome: "answered", answerLabel: "Allow" });
    expect(tool(chat.get(), "call_7").status).toBe("queued");
    // the request is over: nothing is left to withdraw, and a second answer changes nothing
    expect(chat.withdrawRequest(4)).toBe(false);
    expect(chat.answer(question.id, { type: "option", optionId: "reject" })).toBe(false);
  });

  /** Every way a permission can end without the reader choosing: the agent still gets a response. */
  const ENDINGS: [string, (chat: AcpChat, abort: AbortController) => void, string][] = [
    ["the reader dismisses it", (chat) => chat.answer(lastQuestion(chat).id, { type: "cancel" }), "cancelled"],
    ["the reader presses Stop", (chat) => chat.stop(), "cancelled"],
    ["the agent cancels the request (signal)", (_chat, abort) => abort.abort(), "withdrawn"],
    ["the app forwards $/cancel_request", (chat) => chat.withdrawRequest(4), "withdrawn"],
    ["the question is withdrawn by id", (chat) => chat.withdraw(lastQuestion(chat).id), "withdrawn"],
    ["the connection closes", (chat) => chat.close(), "withdrawn"],
    ["the chat is reset", (chat) => chat.reset(chat.get()), "withdrawn"],
    [
      "the turn is cancelled",
      (chat) => chat.endTurn(chat.get().turns[0], { kind: "stop", reason: "cancelled" }),
      "cancelled",
    ],
    ["the turn fails", (chat) => chat.endTurn(chat.get().turns[0], { kind: "error", message: "boom" }), "cancelled"],
  ];
  for (const [name, end, outcome] of ENDINGS)
    it(`answers cancelled, and never rejects, when ${name}`, async () => {
      const chat = started();
      chat.startTurn([text("go")]);
      const abort = new AbortController();
      const response = chat.requestPermission({ params: PERMISSION_REQUEST, requestId: 4, signal: abort.signal });
      const id = lastQuestion(chat).id;
      end(chat, abort);
      expect(JSON.stringify(await response)).toBe('{"outcome":{"outcome":"cancelled"}}');
      expect(questions(chat).find((question) => question.id === id)?.outcome).toBe(outcome);
      expect(chat.withdrawRequest(4)).toBe(false);
    });

  it("answers at once when the request was already cancelled, or its turn already stopped", async () => {
    const chat = started();
    const abort = new AbortController();
    abort.abort();
    await expect(chat.requestPermission({ params: PERMISSION_REQUEST, signal: abort.signal })).resolves.toEqual({
      outcome: { outcome: "cancelled" },
    });
    expect(lastQuestion(chat).outcome).toBe("withdrawn");
    chat.startTurn([text("go")]);
    chat.stop();
    await expect(chat.requestPermission(PERMISSION_REQUEST)).resolves.toEqual({ outcome: { outcome: "cancelled" } });
    expect(lastQuestion(chat).outcome).toBe("cancelled");
    expect(openQuestionCount(chat)).toBe(0);
  });

  it("withdraws by request id with strict equality, and only requests that are in flight", async () => {
    const chat = started();
    const one = chat.requestPermission({ params: PERMISSION_REQUEST, requestId: 1 });
    const text1 = chat.requestPermission({
      params: { ...PERMISSION_REQUEST, toolCall: { toolCallId: "call_8", title: "Run lint" } },
      requestId: "1",
    });
    const zero = chat.requestPermission({
      params: { ...PERMISSION_REQUEST, toolCall: { toolCallId: "call_9", title: "Run build" } },
      requestId: 0,
    });
    const [first, second, third] = questions(chat);
    expect(chat.withdrawRequest("01")).toBe(false);
    expect(chat.withdrawRequest(2)).toBe(false);
    expect(chat.withdrawRequest(first.id)).toBe(false); // a question id is not a request id
    expect(openQuestionCount(chat)).toBe(3);

    expect(chat.withdrawRequest("1")).toBe(true);
    expect(questions(chat).map((question) => question.outcome)).toEqual([undefined, "withdrawn", undefined]);
    await expect(text1).resolves.toEqual({ outcome: { outcome: "cancelled" } });
    expect(chat.withdrawRequest("1")).toBe(false);

    expect(chat.withdrawRequest(0)).toBe(true);
    await expect(zero).resolves.toEqual({ outcome: { outcome: "cancelled" } });
    expect(questions(chat).map((question) => question.outcome)).toEqual([undefined, "withdrawn", "withdrawn"]);

    chat.answer(first.id, { type: "option", optionId: "allow" });
    await expect(one).resolves.toEqual({ outcome: { outcome: "selected", optionId: "allow" } });
    expect(chat.withdrawRequest(1)).toBe(false);
    expect(questions(chat).map((question) => question.outcome)).toEqual(["answered", "withdrawn", "withdrawn"]);
    expect([second.id, third.id]).not.toContain(first.id);
  });

  it("keeps a request id of an ended request from withdrawing a later one that reuses it", async () => {
    const chat = started();
    const first = chat.requestPermission({ params: PERMISSION_REQUEST, requestId: 0 });
    chat.close();
    await first;
    // a second connection counts from 0 again
    const second = chat.requestPermission({ params: PERMISSION_REQUEST, requestId: 0 });
    expect(openQuestionCount(chat)).toBe(1);
    expect(new Set(chat.get().items.map((item) => item.id)).size).toBe(chat.get().items.length);
    expect(chat.withdrawRequest(0)).toBe(true);
    await expect(second).resolves.toEqual({ outcome: { outcome: "cancelled" } });
    expect(questions(chat).map((question) => question.outcome)).toEqual(["withdrawn", "withdrawn"]);
  });

  it("shows a request without options as a question that can only be dismissed", async () => {
    const chat = started();
    const response = chat.requestPermission({ ...PERMISSION_REQUEST, options: [] });
    const { id } = lastQuestion(chat);
    expect(chat.answer(id, { type: "option", optionId: "allow" })).toBe(false);
    expect(chat.answer(id, { type: "cancel" })).toBe(true);
    await expect(response).resolves.toEqual({ outcome: { outcome: "cancelled" } });
  });
});

const openQuestionCount = (chat: AcpChat) =>
  questions(chat).filter((question) => question.outcome === undefined).length;

describe("createAcpChat: elicitations", () => {
  it("asks Claude's questions with Other folded in, and answers with the content its adapter reads", async () => {
    const chat = started();
    chat.sessionUpdate(note(toolCall("toolu_ask", { title: "Ask the user" })));
    const response = chat.elicit({ params: ASK_USER_QUESTION, requestId: 12 });
    const question = lastQuestion(chat);
    expect(question.toolId).toBe(tool(chat.get(), "toolu_ask").id);
    const { fields } = question.ask as ChatFormAsk;
    expect(fields.map((field) => field.key)).toEqual(["question_0", "question_1"]);
    const read = readSchemaValues(fields, {
      question_0: { value: "", other: "Temporal, no library", otherChosen: true },
      question_1: { value: ["Firefox", "Chrome"], other: "Ladybird", otherChosen: true },
    });
    expect(chat.answer(question.id, { type: "form", values: { question_0: "moment" } })).toBe(false);
    expect(chat.answer(question.id, { type: "form", values: read.values })).toBe(true);
    expect(JSON.stringify(await response)).toBe(
      '{"action":"accept","content":{"question_0_custom":"Temporal, no library","question_1":["Chrome","Firefox"],"question_1_custom":"Ladybird"}}',
    );
    expect(lastQuestion(chat).outcome).toBe("answered");
  });

  it("leaves the companions as plain fields when the convention is turned off", async () => {
    const chat = started({ conventions: { otherField: false } });
    const response = chat.elicit(ASK_USER_QUESTION);
    const question = lastQuestion(chat);
    expect((question.ask as ChatFormAsk).fields.map((field) => field.key)).toEqual([
      "question_0",
      "question_0_custom",
      "question_1",
      "question_1_custom",
    ]);
    chat.answer(question.id, { type: "form", values: { question_0: "dayjs", question_0_custom: "pinned" } });
    await expect(response).resolves.toEqual({
      action: "accept",
      content: { question_0: "dayjs", question_0_custom: "pinned" },
    });
  });

  const FORM_ENDINGS: [string, (chat: AcpChat, abort: AbortController) => void, string][] = [
    [
      "the reader submits it empty",
      (chat) => chat.answer(lastQuestion(chat).id, { type: "form", values: {} }),
      '{"action":"accept","content":{}}',
    ],
    ["the reader declines", (chat) => chat.answer(lastQuestion(chat).id, { type: "decline" }), '{"action":"decline"}'],
    ["the reader cancels", (chat) => chat.answer(lastQuestion(chat).id, { type: "cancel" }), '{"action":"cancel"}'],
    ["the reader presses Stop", (chat) => chat.stop(), '{"action":"cancel"}'],
    ["the agent cancels the request", (_chat, abort) => abort.abort(), '{"action":"cancel"}'],
    ["the app forwards $/cancel_request", (chat) => chat.withdrawRequest("r1"), '{"action":"cancel"}'],
    ["the connection closes", (chat) => chat.close("Agent exited"), '{"action":"cancel"}'],
    [
      "the turn fails",
      (chat) => chat.endTurn(chat.get().turns[0], { kind: "error", message: "boom" }),
      '{"action":"cancel"}',
    ],
  ];
  for (const [name, end, json] of FORM_ENDINGS)
    it(`a form answers ${json} when ${name}`, async () => {
      const chat = started();
      chat.startTurn([text("go")]);
      const abort = new AbortController();
      const response = chat.elicit({
        params: { ...CONFIRM_REQUEST, sessionId: SESSION },
        requestId: "r1",
        signal: abort.signal,
      });
      end(chat, abort);
      expect(JSON.stringify(await response)).toBe(json);
      expect(openQuestionCount(chat)).toBe(0);
    });

  it("lets a question that belongs to no session outlive Stop and the end of the turn", async () => {
    const chat = started();
    const turn = openTurn(chat, "go");
    const scoped = chat.elicit({ params: CONFIRM_REQUEST, requestId: 5 });
    const inTurn = chat.elicit({ params: { ...CONFIRM_REQUEST, sessionId: SESSION }, requestId: 6 });
    const [outside, inside] = questions(chat);
    expect(outside.turn).toBeUndefined();
    expect(inside.turn).toBe(chat.get().turns[0]);
    chat.stop();
    await expect(inTurn).resolves.toEqual({ action: "cancel" });
    await turn.end("cancelled");
    expect(questions(chat).map((question) => question.outcome)).toEqual([undefined, "cancelled"]);
    chat.answer(outside.id, { type: "form", values: {} });
    await expect(scoped).resolves.toEqual({ action: "accept", content: {} });
  });

  it("shows what it cannot ask as a question that can only be dismissed, and answers cancel", async () => {
    const chat = started();
    const response = chat.elicit({ mode: "_voice", message: "Say yes", sessionId: SESSION });
    const question = lastQuestion(chat);
    expect(question.ask).toEqual({ type: "unsupported", reason: "This kind of question cannot be shown here." });
    expect(chat.answer(question.id, { type: "accept" })).toBe(false);
    expect(chat.answer(question.id, { type: "decline" })).toBe(false);
    expect(chat.answer(question.id, { type: "cancel" })).toBe(true);
    await expect(response).resolves.toEqual({ action: "cancel" });
  });

  it("page: accept answers the request and waits for the page; complete finishes it", async () => {
    const chat = started();
    const response = chat.elicit({ params: URL_REQUEST, requestId: 3 });
    const { id } = lastQuestion(chat);
    chat.answer(id, { type: "accept" });
    expect(JSON.stringify(await response)).toBe('{"action":"accept"}');
    expect(lastQuestion(chat)).toMatchObject({ outcome: "awaiting", status: "queued" });
    const before = chat.get();
    chat.elicitationComplete({ elicitationId: "elic_unknown" });
    expect(chat.get()).toBe(before);
    chat.elicitationComplete({ params: { elicitationId: "elic_42" } });
    expect(lastQuestion(chat)).toMatchObject({
      outcome: "answered",
      status: "done",
      answerLabel: "The page reported it is finished",
    });
    const after = chat.get();
    chat.elicitationComplete({ elicitationId: "elic_42" });
    expect(chat.get()).toBe(after);
  });

  it("page: complete before the reader answered settles the request with accept", async () => {
    const chat = started();
    const response = chat.elicit(URL_REQUEST);
    chat.elicitationComplete({ elicitationId: "elic_42" });
    expect(JSON.stringify(await response)).toBe('{"action":"accept"}');
    expect(lastQuestion(chat)).toMatchObject({ outcome: "answered", answerLabel: "The page reported it is finished" });
    expect(chat.answer(lastQuestion(chat).id, { type: "decline" })).toBe(false);
  });

  it("page: complete does nothing for a page that was declined, dismissed, or belongs to an earlier connection", async () => {
    const chat = started();
    const declined = chat.elicit(URL_REQUEST);
    chat.answer(lastQuestion(chat).id, { type: "decline" });
    await expect(declined).resolves.toEqual({ action: "decline" });
    let before = chat.get();
    chat.elicitationComplete({ elicitationId: "elic_42" });
    expect(chat.get()).toBe(before);

    const dismissed = chat.elicit({ ...URL_REQUEST, elicitationId: "elic_43" });
    const { id } = lastQuestion(chat);
    chat.answer(id, { type: "accept" });
    await dismissed;
    expect(chat.dismiss(id)).toBe(true);
    before = chat.get();
    chat.elicitationComplete({ elicitationId: "elic_43" });
    expect(chat.get()).toBe(before);
    expect(lastQuestion(chat).outcome).toBe("cancelled");

    const lost = chat.elicit({ ...URL_REQUEST, elicitationId: "elic_44" });
    chat.answer(lastQuestion(chat).id, { type: "accept" });
    await lost;
    chat.close();
    expect(lastQuestion(chat).outcome).toBe("cancelled");
    before = chat.get();
    chat.elicitationComplete({ elicitationId: "elic_44" });
    expect(chat.get()).toBe(before);
  });

  it("page: the same elicitation id asked again is a new question, and complete finishes the new one", async () => {
    const chat = started();
    const first = chat.elicit(URL_REQUEST);
    chat.answer(lastQuestion(chat).id, { type: "cancel" });
    await expect(first).resolves.toEqual({ action: "cancel" });
    const second = chat.elicit(URL_REQUEST);
    chat.answer(lastQuestion(chat).id, { type: "accept" });
    await second;
    chat.elicitationComplete({ elicitationId: "elic_42" });
    expect(questions(chat).map((question) => question.outcome)).toEqual(["cancelled", "answered"]);
  });

  it("page: an elicitation id asked again at once still belongs to the new question", async () => {
    const chat = started();
    const first = chat.elicit(URL_REQUEST);
    chat.answer(lastQuestion(chat).id, { type: "decline" });
    // no pause here: the first request has not been answered yet when the second arrives
    const second = chat.elicit(URL_REQUEST);
    chat.answer(lastQuestion(chat).id, { type: "accept" });
    await Promise.all([first, second]);
    chat.elicitationComplete({ elicitationId: "elic_42" });
    expect(questions(chat).map((question) => question.outcome)).toEqual(["declined", "answered"]);
  });

  it("page: an address that is not http(s) is never offered to open", async () => {
    const chat = started();
    const response = chat.elicit({ ...URL_REQUEST, url: "javascript:alert(1)" });
    expect(lastQuestion(chat).ask.type).toBe("unsupported");
    expect(chat.answer(lastQuestion(chat).id, { type: "accept" })).toBe(false);
    chat.close();
    await expect(response).resolves.toEqual({ action: "cancel" });
  });
});

describe("createAcpChat: the echo of the reader's own prompt", () => {
  it("swallows the agent's copy of the prompt, however it is cut into chunks", async () => {
    const chat = started();
    const turn = openTurn(chat, "Hello world");
    expect(turn.blocks).toEqual([{ type: "text", text: "Hello world" }]);
    const shown = chat.get();
    expect(shown.items).toEqual([
      { kind: "message", id: "m1", from: "user", parts: [text("Hello world")], local: true, turn: 1 },
    ]);
    chat.sessionUpdate(note(userText("Hel", { messageId: "msg_u1" })));
    chat.sessionUpdate(note(userText("lo ", { messageId: "msg_u1" })));
    chat.sessionUpdate(note(userText("world", { messageId: "msg_u1" })));
    expect(chat.get()).toBe(shown);
    chat.sessionUpdate(note(agentText("Hi!")));
    await turn.end();
    expect(chat.get().items).toEqual([
      { kind: "message", id: "m1", from: "user", parts: [text("Hello world")], turn: 1 },
      { kind: "message", id: "m2", from: "agent", parts: [text("Hi!")] },
    ]);
    expect(chat.get().turn).toBe("idle");
  });

  it("takes only one copy: the same words again are a new message", async () => {
    const chat = started();
    const turn = openTurn(chat, "Again");
    chat.sessionUpdate(note(userText("Again")));
    expect(userMessages(chat)).toEqual(["Again"]);
    chat.sessionUpdate(note(userText("Again")));
    expect(userMessages(chat)).toEqual(["Again", "Again"]);
    await turn.end();
  });

  it("shows a user message that is not the prompt as a new message", async () => {
    const chat = started();
    const turn = openTurn(chat, "Hello world");
    chat.sessionUpdate(note(userText("Something else", { messageId: "msg_x" })));
    expect(chat.get().items.slice(1)).toEqual([
      { kind: "message", id: "m2", from: "user", parts: [text("Something else")], messageId: "msg_x" },
    ]);
    // and from then on nothing is taken for an echo
    chat.sessionUpdate(note(userText("Hello world", { messageId: "msg_y" })));
    expect(userMessages(chat)).toEqual(["Hello world", "Something else", "Hello world"]);
    await turn.end();
  });

  it("gives back what it held when the rest turns out to be something else", async () => {
    const chat = started();
    const turn = openTurn(chat, "Hello world");
    chat.sessionUpdate(note(userText("Hello ", { messageId: "msg_x" })));
    expect(userMessages(chat)).toEqual(["Hello world"]);
    chat.sessionUpdate(note(userText("there", { messageId: "msg_x" })));
    expect(chat.get().items.slice(1)).toEqual([
      { kind: "message", id: "m2", from: "user", parts: [text("Hello there")], messageId: "msg_x" },
    ]);
    await turn.end();
  });

  it("does not take a chunk of another message for the rest of the echo", async () => {
    const chat = started();
    const turn = openTurn(chat, "Hello world");
    chat.sessionUpdate(note(userText("Hello ", { messageId: "msg_a" })));
    chat.sessionUpdate(note(userText("world", { messageId: "msg_b" })));
    expect(
      chat
        .get()
        .items.slice(1)
        .map((item) => [said(item), (item as ChatMessage).messageId]),
    ).toEqual([
      ["Hello ", "msg_a"],
      ["world", "msg_b"],
    ]);
    await turn.end();
  });

  it("drops a copy that stopped half way once the agent starts to answer", async () => {
    const chat = started();
    const turn = openTurn(chat, "Hello world");
    chat.sessionUpdate(note(userText("Hello ")));
    chat.sessionUpdate(note(agentText("Hi!")));
    chat.sessionUpdate(note(userText("world")));
    expect(chat.get().items.map(said)).toEqual(["Hello world", "Hi!", "world"]);
    await turn.end();
  });

  /** What ends the wait for an echo: the agent's first output or question of the turn. */
  const ENDS: [string, (chat: AcpChat) => void][] = [
    ["an agent chunk", (chat) => chat.sessionUpdate(note(agentText("Hi")))],
    ["a thought", (chat) => chat.sessionUpdate(note(thought("hm")))],
    ["a tool call", (chat) => chat.sessionUpdate(note(toolCall("toolu_01")))],
    ["a tool call update", (chat) => chat.sessionUpdate(note(toolUpdate("toolu_01", { status: "in_progress" })))],
    ["a permission request", (chat) => void chat.requestPermission(PERMISSION_REQUEST)],
    ["a question in the session", (chat) => void chat.elicit({ ...CONFIRM_REQUEST, sessionId: SESSION })],
    ["a subagent's message", (chat) => chat.sessionUpdate(note(userText("Do the thing", under("toolu_never_seen"))))],
  ];
  for (const [name, act] of ENDS)
    it(`after ${name}, a user message with the prompt's words is a message`, async () => {
      const chat = started();
      const turn = openTurn(chat, "Hello world");
      act(chat);
      chat.sessionUpdate(note(userText("Hello world", { messageId: "msg_late" })));
      expect(userMessages(chat).filter((words) => words === "Hello world")).toHaveLength(2);
      chat.close();
      await turn.end();
    });

  it("never takes a subagent's message for the echo, even with the same words", async () => {
    const chat = started();
    chat.sessionUpdate(note(toolCall("toolu_agent", { kind: "think" })));
    const turn = openTurn(chat, "Hello world");
    chat.sessionUpdate(note(userText("Hello world", under("toolu_agent"))));
    const inside = chat.get().items.at(-1) as ChatMessage;
    expect([said(inside), inside.parentId]).toEqual(["Hello world", tool(chat.get(), "toolu_agent").id]);
    await turn.end();
  });

  it("keeps waiting through updates that are not the agent's output", async () => {
    const chat = started();
    const turn = openTurn(chat, "Hello world");
    chat.sessionUpdate(note(VARIANTS.usage_update));
    chat.sessionUpdate(note(VARIANTS.available_commands_update));
    chat.sessionUpdate(note(VARIANTS.session_info_update));
    chat.sessionUpdate(note(VARIANTS.notice));
    chat.sessionUpdate(note(VARIANTS.plan));
    void chat.elicit(CONFIRM_REQUEST); // belongs to no session, so to no turn
    chat.sessionUpdate(note(userText("Hello world")));
    expect(userMessages(chat)).toEqual(["Hello world"]);
    chat.close();
    await turn.end();
  });

  it("matches attachments too, each as one block", async () => {
    const chat = started();
    const link = { type: "link" as const, href: "https://example.com/spec", label: "The spec" };
    const turn = openTurn(chat, "See ", [text("this: "), link]);
    expect(turn.blocks).toEqual([
      { type: "text", text: "See " },
      { type: "text", text: "this: " },
      { type: "resource_link", uri: "https://example.com/spec", name: "The spec" },
    ]);
    const shown = chat.get();
    expect((shown.items[0] as ChatMessage).parts).toEqual([text("See this: "), link]);
    chat.sessionUpdate(note(userText("See ")));
    chat.sessionUpdate(note(userText("this: ")));
    chat.sessionUpdate(
      note({
        sessionUpdate: "user_message_chunk",
        content: { type: "resource_link", uri: "https://example.com/spec", name: "The spec" },
      }),
    );
    expect(chat.get()).toBe(shown);
    chat.sessionUpdate(note(userText("See ")));
    expect(userMessages(chat)).toEqual(["See this: [link]", "See "]);
    await turn.end();
  });

  it("does not take a block for text or text for a block", async () => {
    const chat = started();
    const link = { type: "link" as const, href: "https://example.com/spec", label: "The spec" };
    const turn = openTurn(chat, "See", [link]);
    chat.sessionUpdate(
      note({
        sessionUpdate: "user_message_chunk",
        content: { type: "resource_link", uri: "https://x.test", name: "x" },
      }),
    );
    expect(userMessages(chat)).toEqual(["See[link]", "[link]"]);
    await turn.end();
  });

  it("applies user messages as they come when no turn is in flight (a replayed session)", () => {
    const chat = started();
    chat.sessionUpdate(note(userText("Earlier prompt", { messageId: "msg_u1" })));
    chat.sessionUpdate(note(agentText("Earlier answer", { messageId: "msg_01" })));
    chat.sessionUpdate(note(userText("Second prompt", { messageId: "msg_u2" })));
    expect(chat.get().items.map(said)).toEqual(["Earlier prompt", "Earlier answer", "Second prompt"]);
  });

  it("waits for the echo of a queued prompt until the turn before it has ended", async () => {
    const chat = started();
    const first = openTurn(chat, "First");
    const second = openTurn(chat, "Second");
    chat.sessionUpdate(note(userText("First")));
    chat.sessionUpdate(note(agentText("Working on the first.", { messageId: "msg_01" })));
    // the agent is still in the first turn: this is not the echo of the second prompt's turn yet
    expect(userMessages(chat)).toEqual(["First", "Second"]);
    await first.end();
    chat.sessionUpdate(note(userText("Second")));
    expect(userMessages(chat)).toEqual(["First", "Second"]);
    chat.sessionUpdate(note(agentText("Now the second.", { messageId: "msg_02" })));
    await second.end();
    expect(chat.get().items.map(said)).toEqual(["First", "Second", "Working on the first.", "Now the second."]);
  });

  it("forgets the echo when the turn ends, the chat is reset, or the connection closes", async () => {
    const ended = started();
    await openTurn(ended, "Hello").end();
    ended.sessionUpdate(note(userText("Hello", { messageId: "msg_late" })));
    expect(userMessages(ended)).toEqual(["Hello", "Hello"]);

    for (const forget of [(chat: AcpChat) => chat.close(), (chat: AcpChat) => chat.reset(chat.get())]) {
      const chat = started();
      const turn = openTurn(chat, "Hello");
      forget(chat);
      chat.sessionUpdate(note(userText("Hello", { messageId: "msg_late" })));
      expect(userMessages(chat)).toEqual(["Hello", "Hello"]);
      await turn.end();
    }
  });

  it("covers a turn the app runs itself with startTurn and endTurn", () => {
    const chat = started();
    const turn = chat.startTurn([text("Hello")]);
    chat.sessionUpdate(note(userText("Hello")));
    expect(userMessages(chat)).toEqual(["Hello"]);
    chat.endTurn(turn, { kind: "stop", reason: "end_turn" });
    expect((chat.get().items[0] as ChatMessage).local).toBeUndefined();
    // a turn that showed nothing of the reader's has nothing to be echoed
    chat.sessionUpdate(note(agentText("Hello")));
    const silent = chat.startTurn([]);
    chat.sessionUpdate(note(userText("Hello", { messageId: "msg_same" })));
    expect(userMessages(chat)).toEqual(["Hello", "Hello"]);
    chat.sessionUpdate(note(userText("Injected", { messageId: "msg_other" })));
    expect(userMessages(chat)).toEqual(["Hello", "Hello", "Injected"]);
    chat.endTurn(silent, { kind: "stop", reason: "end_turn" });
  });
});

describe("createAcpChat: prompt", () => {
  const lastNotice = (chat: AcpChat) =>
    chat
      .get()
      .items.filter((item): item is ChatNotice => item.kind === "notice")
      .at(-1);

  it("runs one turn: the message shows at once, the turn is running until send settles", async () => {
    const chat = started();
    const turn = openTurn(chat, "Add a date picker");
    expect(chat.get().turn).toBe("running");
    expect(chat.get().turns).toHaveLength(1);
    chat.sessionUpdate(note(agentText("On it.")));
    expect((chat.get().items[1] as ChatMessage).live).toBe(true);
    await turn.end();
    expect(chat.get()).toMatchObject({ turn: "idle", turns: [] });
    expect(chat.get().items.map((item) => [item.kind, said(item), "live" in item || "local" in item])).toEqual([
      ["message", "Add a date picker", false],
      ["message", "On it.", false],
    ]);
  });

  it("ends the turn with what send resolved, whatever that was", async () => {
    const reasons: [unknown, string | undefined, string][] = [
      [{ stopReason: "end_turn" }, undefined, "idle"],
      [{ stopReason: "max_tokens" }, "max_tokens", "idle"],
      [{ stopReason: "refusal" }, "refusal", "idle"],
      [{ stopReason: "cancelled" }, "cancelled", "idle"],
      [{ stopReason: "budget_exhausted" }, "budget_exhausted", "idle"],
      [undefined, undefined, "idle"],
    ];
    for (const [result, reason, status] of reasons) {
      const chat = started();
      await chat.prompt("go", () => Promise.resolve(result as never));
      expect(chat.get().turns, JSON.stringify(result)).toEqual([]);
      expect(chat.get().turn).toBe(status);
      expect(lastNotice(chat)?.reason).toBe(reason);
    }
  });

  it("never rejects: a send that fails, throws or is not a function ends the turn as failed", async () => {
    const failures: [Parameters<AcpChat["prompt"]>[1], Partial<ChatNotice>][] = [
      [
        () => Promise.reject({ code: -32603, message: "Internal error", data: { secret: "x" } }),
        { title: "Internal error", code: -32603 },
      ],
      [() => Promise.reject(new Error("ACP connection closed")), { title: "ACP connection closed" }],
      [
        () => {
          throw new Error("not connected");
        },
        { title: "not connected" },
      ],
      [
        () => Promise.reject({ code: -32000, message: "Authentication required" }),
        { title: "Sign-in required", code: -32000, retryable: false },
      ],
      [() => Promise.reject(undefined), { title: "The turn failed" }],
      [undefined as never, {}],
    ];
    for (const [send, notice] of failures) {
      const chat = started();
      await expect(chat.prompt("go", send)).resolves.toBeUndefined();
      expect(chat.get()).toMatchObject({ turn: "failed", turns: [] });
      expect(lastNotice(chat)).toMatchObject({ status: "failed", reason: "error", ...notice });
      expect(JSON.stringify(chat.get())).not.toContain("secret");
    }
  });

  it("reads a cancelled request as a cancelled turn, not a failure", async () => {
    const chat = started();
    await chat.prompt("go", () => Promise.reject({ code: -32800, message: "Request cancelled" }));
    expect(chat.get().turn).toBe("idle");
    expect(lastNotice(chat)).toMatchObject({ reason: "cancelled" });
  });

  it("does nothing for an empty prompt", async () => {
    const chat = started();
    const before = chat.get();
    let calls = 0;
    const send = () => (calls++, Promise.resolve({ stopReason: "end_turn" }));
    await chat.prompt("", send);
    await chat.prompt("", send, [text("")]);
    await chat.prompt(undefined as never, send, null as never);
    expect(calls).toBe(0);
    expect(chat.get()).toBe(before);
  });

  it("sends what the agent said it takes, and says when an attachment stayed behind", async () => {
    const image = { type: "image" as const, src: "data:image/png;base64,iVBORw0KGgo=" };
    const file = { type: "file" as const, name: "/work/a.ts", text: "export {}" };
    const sent = async (chat: AcpChat, words: string, attachments: ChatPart[]) => {
      const turn = openTurn(chat, words, attachments);
      await turn.end();
      return turn.blocks;
    };

    const plain = started();
    expect(await sent(plain, "See", [image, file])).toEqual([
      { type: "text", text: "See" },
      { type: "resource_link", uri: "file:///work/a.ts", name: "/work/a.ts" },
    ]);
    expect(plain.get().items.map((item) => item.kind)).toEqual(["message", "notice"]);
    expect((plain.get().items[0] as ChatMessage).parts).toEqual([text("See"), image, file]);
    expect(lastNotice(plain)).toMatchObject({
      status: "blocked",
      title: "Some attachments were not sent: this agent does not accept them",
    });

    const rich = createAcpChat();
    rich.start(
      { sessionId: SESSION },
      { agentCapabilities: { promptCapabilities: { image: true, embeddedContext: true } } },
    );
    expect(await sent(rich, "See", [image, file])).toEqual([
      { type: "text", text: "See" },
      { type: "image", mimeType: "image/png", data: "iVBORw0KGgo=" },
      { type: "resource", resource: { uri: "file:///work/a.ts", text: "export {}" } },
    ]);
    expect(lastNotice(rich)).toBeUndefined();
    // a later initialize without capabilities takes them away again
    rich.start({ sessionId: SESSION }, { agentInfo: { name: "other" } });
    expect(await sent(rich, "", [image])).toEqual([]);
    expect(rich.get().turn).toBe("idle");
    expect(lastNotice(rich)?.status).toBe("blocked");
    expect(userMessages(rich)).toEqual(["See[image][file]"]);
  });

  it("never rejects for an attachment that is not one: it is not shown, not sent, and the reader is told", async () => {
    const broken = [
      { type: "file" },
      { type: "link" },
      { type: "link", href: "https://example.com" },
      { type: "image" },
      { type: "other" },
      { type: "hologram" },
      { type: "text" },
      4,
    ];
    const chat = started();
    const turn = openTurn(chat, "See", [...broken, { type: "file", name: "a.md" }] as never);
    await expect(turn.end()).resolves.toBeUndefined();
    expect(turn.blocks).toEqual([
      { type: "text", text: "See" },
      { type: "resource_link", uri: "file:///a.md", name: "a.md" },
    ]);
    expect((chat.get().items[0] as ChatMessage).parts).toEqual([text("See"), { type: "file", name: "a.md" }]);
    expect(lastNotice(chat)).toMatchObject({
      status: "blocked",
      title: "Some attachments were not sent: this agent does not accept them",
    });
    expect(chat.get()).toMatchObject({ turn: "idle", turns: [] });

    // content with no protocol form is a part all the same: the reader sees what they attached, and that it stayed
    const audio = started();
    const heard = openTurn(audio, "Listen", [{ type: "other", label: "Audio" }]);
    await heard.end();
    expect(heard.blocks).toEqual([{ type: "text", text: "Listen" }]);
    expect((audio.get().items[0] as ChatMessage).parts).toEqual([text("Listen"), { type: "other", label: "Audio" }]);
    expect(lastNotice(audio)?.status).toBe("blocked");

    // nothing sound at all: no turn, no call, only the reason
    for (const part of broken) {
      const alone = started();
      let calls = 0;
      await expect(
        alone.prompt("", () => (calls++, Promise.resolve({ stopReason: "end_turn" })), [part as never]),
      ).resolves.toBeUndefined();
      expect(calls, JSON.stringify(part)).toBe(0);
      expect(alone.get().items.map((item) => item.kind)).toEqual(["notice"]);
      expect(alone.get()).toMatchObject({ turn: "idle", turns: [] });
    }
  });

  it("forgets on reset what the last agent said it takes", async () => {
    const image = { type: "image" as const, src: "data:image/png;base64,iVBORw0KGgo=" };
    const chat = createAcpChat();
    chat.start({ sessionId: SESSION }, { agentCapabilities: { promptCapabilities: { image: true } } });
    const first = openTurn(chat, "See", [image]);
    await first.end();
    expect(first.blocks).toHaveLength(2);
    chat.reset();
    chat.start({ sessionId: "sess_2" });
    const second = openTurn(chat, "See", [image]);
    await second.end();
    expect(second.blocks).toEqual([{ type: "text", text: "See" }]);
    expect(lastNotice(chat)?.status).toBe("blocked");
  });

  it("gives each turn its own number, and ends only its own turn", async () => {
    const chat = started();
    const first = openTurn(chat, "one");
    const second = openTurn(chat, "two");
    expect(chat.get().turns).toEqual([1, 2]);
    await second.end();
    expect(chat.get().turns).toEqual([1]);
    expect(chat.get().turn).toBe("running");
    await first.end();
    expect(chat.get().turn).toBe("idle");
  });
});

describe("createAcpChat: options", () => {
  const MODES = {
    currentModeId: "default",
    availableModes: [
      { id: "default", name: "Manual" },
      { id: "plan", name: "Plan" },
    ],
  };
  const select = (id: string, category: string, currentValue: string, values: string[]) => ({
    id,
    name: id,
    category,
    type: "select",
    currentValue,
    options: values.map((value) => ({ value, name: value })),
  });
  const MODEL = select("model", "model", "opus", ["opus", "haiku"]);
  const FAST = { id: "fast", name: "Fast mode", type: "boolean", currentValue: false };
  const value = (chat: AcpChat, id: string) => chat.get().options.find((option) => option.id === id)?.value;

  it("start takes the options and the agent's name", () => {
    const chat = createAcpChat();
    chat.start(
      { sessionId: SESSION, modes: MODES, configOptions: [MODEL, FAST] },
      { agentInfo: { name: "claude-agent-acp", title: "Claude Code" } },
    );
    expect(chat.get().options.map((option) => option.id)).toEqual(["mode", "model", "fast"]);
    expect(chat.get().agent).toEqual({ name: "Claude Code" });
  });

  it("sets the option at once and returns the request for the agent", () => {
    const chat = createAcpChat();
    chat.start({ sessionId: SESSION, modes: MODES, configOptions: [MODEL, FAST] });
    expect(chat.setOption("model", "haiku")).toEqual({
      method: "session/set_config_option",
      params: { sessionId: SESSION, configId: "model", value: "haiku" },
    });
    expect(value(chat, "model")).toBe("haiku");
    expect(chat.setOption("fast", true)).toEqual({
      method: "session/set_config_option",
      params: { sessionId: SESSION, configId: "fast", type: "boolean", value: true },
    });
    expect(value(chat, "fast")).toBe(true);
    // the session's older modes are not config options: they have their own method
    expect(chat.setOption("mode", "plan")).toEqual({
      method: "session/set_mode",
      params: { sessionId: SESSION, modeId: "plan" },
    });
    expect(value(chat, "mode")).toBe("plan");
  });

  it("returns null and changes nothing for a value the option cannot take", () => {
    const chat = createAcpChat();
    chat.start({ sessionId: SESSION, configOptions: [MODEL, FAST] });
    const before = chat.get();
    expect(chat.setOption("model", "gpt")).toBeNull();
    expect(chat.setOption("model", "opus")).toBeNull();
    expect(chat.setOption("model", true)).toBeNull();
    expect(chat.setOption("fast", "yes")).toBeNull();
    expect(chat.setOption("fast", false)).toBeNull();
    expect(chat.setOption("nothing", "x")).toBeNull();
    expect(chat.get()).toBe(before);
  });

  it("uses set_config_option for a mode that is a config option, from the start or once the agent sends one", () => {
    const config = createAcpChat();
    config.start({
      sessionId: SESSION,
      modes: MODES,
      configOptions: [select("mode", "mode", "default", ["default", "plan"])],
    });
    expect(config.setOption("mode", "plan")?.method).toBe("session/set_config_option");

    const chat = createAcpChat();
    chat.start({ sessionId: SESSION, modes: MODES, configOptions: [MODEL] });
    // a config list without a mode leaves the older modes in place, still set the older way
    chat.sessionUpdate(
      note({ sessionUpdate: "config_option_update", configOptions: [{ ...MODEL, currentValue: "haiku" }] }),
    );
    expect(chat.get().options.map((option) => [option.id, option.value])).toEqual([
      ["mode", "default"],
      ["model", "haiku"],
    ]);
    expect(chat.setOption("mode", "plan")?.method).toBe("session/set_mode");
    chat.sessionUpdate(
      note({
        sessionUpdate: "config_option_update",
        configOptions: [select("mode", "mode", "default", ["default", "plan", "auto"]), MODEL],
      }),
    );
    expect(chat.setOption("mode", "auto")).toEqual({
      method: "session/set_config_option",
      params: { sessionId: SESSION, configId: "mode", value: "auto" },
    });
    // an update for another session does not change how this one's options are set
    const other = createAcpChat();
    other.start({ sessionId: SESSION, modes: MODES });
    other.sessionUpdate({
      sessionId: "another",
      update: {
        sessionUpdate: "config_option_update",
        configOptions: [select("mode", "mode", "default", ["default", "plan"])],
      },
    });
    expect(other.setOption("mode", "plan")?.method).toBe("session/set_mode");
  });

  it("does not keep the older mode option when a config option takes its id", () => {
    const chat = createAcpChat();
    chat.start({ sessionId: SESSION, modes: MODES, configOptions: [MODEL] });
    // not a mode option (another category), but under the id the older modes were shown with
    chat.sessionUpdate(
      note({
        sessionUpdate: "config_option_update",
        configOptions: [select("mode", "thought_level", "low", ["low", "high"]), MODEL],
      }),
    );
    expect(chat.get().options.map((option) => [option.id, option.value])).toEqual([
      ["mode", "low"],
      ["model", "opus"],
    ]);
    expect(chat.setOption("mode", "high")?.method).toBe("session/set_config_option");
  });

  it("forgets on reset how the last session's modes were set", () => {
    const chat = createAcpChat();
    chat.start({ sessionId: SESSION, modes: MODES });
    expect(chat.setOption("mode", "plan")?.method).toBe("session/set_mode");
    // options that were kept from before say nothing about where they came from: they are set as config options
    chat.reset(chat.get());
    chat.start({ sessionId: "sess_2" });
    expect(chat.get().options.map((option) => [option.id, option.value])).toEqual([["mode", "plan"]]);
    expect(chat.setOption("mode", "default")).toEqual({
      method: "session/set_config_option",
      params: { sessionId: "sess_2", configId: "mode", value: "default" },
    });
  });

  it("is reconciled by what the agent reports", () => {
    const chat = createAcpChat();
    chat.start({ sessionId: SESSION, modes: MODES, configOptions: [MODEL] });
    chat.setOption("mode", "plan");
    chat.sessionUpdate(note({ sessionUpdate: "current_mode_update", currentModeId: "default" }));
    expect(value(chat, "mode")).toBe("default");
    chat.setOption("model", "haiku");
    chat.sessionUpdate(note({ sessionUpdate: "config_option_update", configOptions: [MODEL] }));
    expect(value(chat, "model")).toBe("opus");
  });

  it("with no session there is nothing to send, but the option still changes", () => {
    const chat = createAcpChat();
    chat.update((state) => ({ ...state, options: acpOptions([MODEL]) }));
    expect(chat.setOption("model", "haiku")).toBeNull();
    expect(value(chat, "model")).toBe("haiku");
  });
});

describe("connectAcpChat", () => {
  /** A port whose methods need their `this`, like the SDK's context class. */
  class Port implements AcpPort {
    calls: [string, string, unknown][] = [];
    answers: Record<string, (params: never) => unknown> = {};
    request(method: string, params?: unknown): Promise<unknown> {
      this.calls.push(["request", method, params]);
      try {
        return Promise.resolve(this.answers[method]?.(params as never));
      } catch (error) {
        return Promise.reject(error);
      }
    }
    notify(method: string, params?: unknown): Promise<void> {
      this.calls.push(["notify", method, params]);
      const answer = this.answers[method]?.(params as never);
      return answer instanceof Promise ? (answer as Promise<void>) : Promise.resolve();
    }
  }
  const MODEL = {
    id: "model",
    name: "Model",
    category: "model",
    type: "select",
    currentValue: "opus",
    options: [
      { value: "opus", name: "Opus" },
      { value: "haiku", name: "Haiku" },
    ],
  };
  const setup = () => {
    const chat = createAcpChat();
    chat.start({
      sessionId: SESSION,
      modes: {
        currentModeId: "default",
        availableModes: [
          { id: "default", name: "Manual" },
          { id: "plan", name: "Plan" },
          { id: "auto", name: "Auto" },
        ],
      },
      configOptions: [MODEL],
    });
    const port = new Port();
    return { chat, port, link: connectAcpChat(chat, port) };
  };
  const notices = (chat: AcpChat) => chat.get().items.filter((item): item is ChatNotice => item.kind === "notice");

  it("send runs a turn over session/prompt", async () => {
    const { chat, port, link } = setup();
    const answer = deferred<{ stopReason: string }>();
    port.answers["session/prompt"] = () => answer.promise;
    const { send } = link;
    const done = send("Add a date picker", [{ type: "link", href: "https://example.com", label: "Example" }]);
    expect(port.calls).toEqual([
      [
        "request",
        "session/prompt",
        {
          sessionId: SESSION,
          prompt: [
            { type: "text", text: "Add a date picker" },
            { type: "resource_link", uri: "https://example.com", name: "Example" },
          ],
        },
      ],
    ]);
    expect(chat.get().turn).toBe("running");
    answer.resolve({ stopReason: "end_turn" });
    await done;
    expect(chat.get().turn).toBe("idle");
    expect(notices(chat)).toEqual([]);
  });

  it("send shows a failed turn when the agent refuses the prompt or no session was started", async () => {
    const { chat, port, link } = setup();
    port.answers["session/prompt"] = () => {
      throw { code: -32002, message: "Resource not found" };
    };
    await link.send("go");
    expect(notices(chat).at(-1)).toMatchObject({ status: "failed", title: "Session not found", code: -32002 });

    const fresh = createAcpChat();
    const idle = new Port();
    await connectAcpChat(fresh, idle).send("go");
    expect(idle.calls).toEqual([]);
    expect(fresh.get().turn).toBe("failed");
    expect(notices(fresh).at(-1)).toMatchObject({ status: "failed", title: "No session has been started" });
  });

  it("stop cancels the open questions and tells the agent, in that order of intent", async () => {
    const { chat, port, link } = setup();
    const answer = deferred<{ stopReason: string }>();
    port.answers["session/prompt"] = () => answer.promise;
    const done = link.send("go");
    const permission = chat.requestPermission({ params: PERMISSION_REQUEST, requestId: 1 });
    const second = chat.requestPermission({
      params: { ...PERMISSION_REQUEST, toolCall: { toolCallId: "call_8", title: "Run lint" } },
      requestId: 2,
    });
    const { stop } = link;
    stop();
    expect(port.calls.at(-1)).toEqual(["notify", "session/cancel", { sessionId: SESSION }]);
    expect(port.calls.filter(([kind]) => kind === "notify")).toHaveLength(1);
    await expect(permission).resolves.toEqual({ outcome: { outcome: "cancelled" } });
    await expect(second).resolves.toEqual({ outcome: { outcome: "cancelled" } });
    expect(chat.get().turn, "the turn ends when the agent answers the prompt").toBe("running");
    answer.resolve({ stopReason: "cancelled" });
    await done;
    expect(chat.get().turn).toBe("idle");
    expect(notices(chat).at(-1)).toMatchObject({ reason: "cancelled" });
  });

  it("stop survives a connection that cannot take the notification", async () => {
    const { port, link } = setup();
    port.answers["session/cancel"] = () => Promise.reject(new Error("ACP connection closed"));
    expect(() => link.stop()).not.toThrow();
    port.answers["session/cancel"] = () => {
      throw new Error("closed");
    };
    expect(() => link.stop()).not.toThrow();
    // without a session there is nobody to tell
    const idle = new Port();
    connectAcpChat(createAcpChat(), idle).stop();
    expect(idle.calls).toEqual([]);
    await Promise.resolve();
  });

  it("setOption sends the request and takes the options the agent answers with", async () => {
    const { chat, port, link } = setup();
    port.answers["session/set_config_option"] = () => ({
      configOptions: [
        { ...MODEL, currentValue: "haiku", options: [...MODEL.options, { value: "sonnet", name: "Sonnet" }] },
      ],
    });
    port.answers["session/set_mode"] = () => ({});
    const { setOption } = link;
    await setOption("model", "haiku");
    await setOption("mode", "plan");
    expect(port.calls).toEqual([
      ["request", "session/set_config_option", { sessionId: SESSION, configId: "model", value: "haiku" }],
      ["request", "session/set_mode", { sessionId: SESSION, modeId: "plan" }],
    ]);
    const [mode, model] = chat.get().options;
    expect(mode).toMatchObject({ id: "mode", value: "plan" });
    expect(model).toMatchObject({ id: "model", value: "haiku" });
    expect(model.kind === "select" && model.choices.map((choice) => choice.value)).toEqual(["opus", "haiku", "sonnet"]);
    expect(notices(chat)).toEqual([]);
  });

  it("setOption sends nothing for a value the option cannot take", async () => {
    const { chat, port, link } = setup();
    const before = chat.get();
    await link.setOption("model", "gpt");
    await link.setOption("model", "opus");
    await link.setOption("nothing", true);
    expect(port.calls).toEqual([]);
    expect(chat.get()).toBe(before);
  });

  it("setOption puts the old value back, with a notice, when the agent refuses", async () => {
    const { chat, port, link } = setup();
    port.answers["session/set_config_option"] = () => {
      throw { code: -32602, message: "Invalid params:\n  unknown model", data: { secret: "x" } };
    };
    const change = link.setOption("model", "haiku");
    expect(chat.get().options[1].value, "optimistic").toBe("haiku");
    await expect(change).resolves.toBeUndefined();
    expect(chat.get().options[1].value).toBe("opus");
    expect(notices(chat)).toEqual([
      {
        kind: "notice",
        id: expect.any(String),
        status: "failed",
        title: "Model could not be changed",
        detail: "Invalid params: unknown model",
      },
    ]);
    expect(chat.get().turn, "a refused option is not a failed turn").toBe("idle");
  });

  it("setOption goes back to the value the agent last agreed to when several changes are refused", async () => {
    const { chat, port, link } = setup();
    const mode = () => chat.get().options[0].value;
    const answers: Deferred<unknown>[] = [];
    port.answers["session/set_mode"] = () => {
      const answer = deferred<unknown>();
      answers.push(answer);
      return answer.promise;
    };

    // default → plan → auto, both refused in the order they were asked
    let first = link.setOption("mode", "plan");
    let second = link.setOption("mode", "auto");
    expect(mode()).toBe("auto");
    answers[0].reject(new Error("no"));
    await first;
    expect(mode(), "the newer change is still in flight").toBe("auto");
    answers[1].reject(new Error("no"));
    await second;
    expect(mode(), "the agent never left default").toBe("default");
    expect(notices(chat)).toHaveLength(2);

    // the first agreed to, the second refused: back to the first, not to where it all started
    first = link.setOption("mode", "plan");
    second = link.setOption("mode", "auto");
    answers[2].resolve({});
    await first;
    answers[3].reject(new Error("no"));
    await second;
    expect(mode()).toBe("plan");

    // refused newest first: the older change is still on its way, so that is what shows
    first = link.setOption("mode", "auto");
    second = link.setOption("mode", "default");
    answers[5].reject(new Error("no"));
    await second;
    expect(mode()).toBe("auto");
    answers[4].reject(new Error("no"));
    await first;
    expect(mode()).toBe("plan");

    // nothing is remembered once every change has settled
    port.answers["session/set_mode"] = () => {
      throw new Error("no");
    };
    chat.sessionUpdate(note({ sessionUpdate: "current_mode_update", currentModeId: "default" }));
    await link.setOption("mode", "auto");
    expect(mode()).toBe("default");

    // and a change still in flight for a session that is gone is not this session's history
    const stale = deferred<unknown>();
    const answer = deferred<unknown>();
    port.answers["session/set_mode"] = (params: { sessionId: string }) =>
      (params.sessionId === SESSION ? stale : answer).promise;
    void link.setOption("mode", "plan");
    chat.reset();
    chat.start({
      sessionId: "sess_2",
      modes: {
        currentModeId: "auto",
        availableModes: [
          { id: "default", name: "Manual" },
          { id: "plan", name: "Plan" },
          { id: "auto", name: "Auto" },
        ],
      },
    });
    const here = link.setOption("mode", "default");
    answer.reject(new Error("no"));
    await here;
    expect(mode()).toBe("auto");
  });

  it("ignores an option reply between reset and the next start", async () => {
    const { chat, port, link } = setup();
    const late = deferred<unknown>();
    port.answers["session/set_config_option"] = () => late.promise;
    const change = link.setOption("model", "haiku");
    chat.reset();
    late.resolve({ configOptions: [{ ...MODEL, currentValue: "haiku" }] });
    await change;
    expect(chat.get().options).toEqual([]);
    chat.start({ sessionId: "sess_2" });
    expect(chat.get().options).toEqual([]);
  });

  it.each(["success", "refusal"])("ignores a late %s after resetting into the same session id", async (result) => {
    const { chat, port, link } = setup();
    const late = deferred<unknown>();
    port.answers["session/set_config_option"] = () => late.promise;
    const change = link.setOption("model", "haiku");
    chat.reset();
    chat.start({ sessionId: SESSION, configOptions: [MODEL] });
    if (result === "success") late.resolve({ configOptions: [{ ...MODEL, currentValue: "haiku" }] });
    else late.reject(new Error("old request"));
    await change;
    expect(chat.get().options.map((option) => option.value)).toEqual(["opus"]);
    expect(notices(chat)).toEqual([]);
  });

  it("keeps pending changes out of the next session's rollback even when the id is reused", async () => {
    const { chat, port, link } = setup();
    const old = deferred<unknown>();
    port.answers["session/set_config_option"] = () => old.promise;
    const first = link.setOption("model", "haiku");
    chat.start({ sessionId: SESSION, configOptions: [MODEL] });
    port.answers["session/set_config_option"] = () => Promise.reject(new Error("no"));
    await link.setOption("model", "haiku");
    expect(chat.get().options[0].value).toBe("opus");
    old.resolve({});
    await first;
  });

  it("setOption does not take back a value the agent has set since", async () => {
    const { chat, port, link } = setup();
    const answer = deferred<unknown>();
    port.answers["session/set_mode"] = () => answer.promise;
    const change = link.setOption("mode", "plan");
    chat.sessionUpdate(note({ sessionUpdate: "current_mode_update", currentModeId: "auto" }));
    answer.reject(new Error("no"));
    await change;
    expect(chat.get().options[0].value).toBe("auto");
    expect(notices(chat)).toHaveLength(1);

    // and a response that arrives after the session changed is not applied to the new one
    const late = deferred<unknown>();
    port.answers["session/set_config_option"] = () => late.promise;
    const second = link.setOption("model", "haiku");
    chat.reset();
    chat.start({ sessionId: "sess_2", configOptions: [MODEL] });
    late.resolve({ configOptions: [{ ...MODEL, currentValue: "haiku" }] });
    await second;
    expect(chat.get().options.map((option) => option.value)).toEqual(["opus"]);

    // nor is a refusal: it is about a session this chat no longer shows, even one with the same option and value
    const refused = deferred<unknown>();
    port.answers["session/set_config_option"] = () => refused.promise;
    const third = link.setOption("model", "haiku");
    chat.reset();
    chat.start({ sessionId: "sess_3", configOptions: [{ ...MODEL, currentValue: "haiku" }] });
    refused.reject({ code: -32602, message: "Invalid params" });
    await expect(third).resolves.toBeUndefined();
    expect(chat.get().options.map((option) => option.value)).toEqual(["haiku"]);
    expect(notices(chat)).toEqual([]);
  });
});

/* ── what the files may import ── */

describe("the ACP edge is framework-free", () => {
  const imports = (file: string): string[] =>
    [...readFileSync(file, "utf8").matchAll(/\bfrom\s+"([^"]+)"|\bimport\s*\(?\s*"([^"]+)"/g)].map(
      (found) => found[1] ?? found[2],
    );

  it("imports only core files by relative path: no SDK, no zod, no barrel", () => {
    for (const file of ["src/core/chat/acp.ts", "src/core/chat/acp-chat.ts"]) {
      const found = imports(file);
      expect(found.length, file).toBeGreaterThan(0);
      for (const path of found) {
        expect(path, file).toMatch(/^\.\.?\//);
        expect(path, file).not.toMatch(/\/index$|\/$|^\.\.?$/);
      }
      expect(readFileSync(file, "utf8"), file).not.toMatch(/@agentclientprotocol|["']zod/);
    }
  });
});

/* ── defaults of a form, as far as this package can see them ── */

describe("a form's defaults on the way to the agent", () => {
  const schema = {
    type: "object",
    properties: {
      dryRun: { type: "boolean", title: "Dry run", default: true },
      channel: { type: "string", enum: ["stable", "beta"], default: "beta" },
    },
  };

  it("hands the renderer the defaults, and sends what the controls held", () => {
    const question = acpElicitation(createChatState(), { mode: "form", message: "Release?", requestedSchema: schema });
    const ask = question.ask as ChatFormAsk;
    expect(ask.fields).toMatchObject([
      { key: "dryRun", type: "boolean", default: true },
      { key: "channel", type: "select", default: "beta" },
    ]);
    // a form drawn with its defaults and sent untouched reads every control: that is what goes out
    const drawn = readSchemaValues(ask.fields, { dryRun: { value: true }, channel: { value: "beta" } });
    expect(acpAnswer(ELICITATION, ask, { type: "form", values: drawn.values })).toEqual({
      action: "accept",
      content: { dryRun: true, channel: "beta" },
    });
    // a control that was never read is an empty one, not its default: the renderer must read them all
    expect(readSchemaValues(ask.fields, {}).values).toEqual({ dryRun: false });
  });
});
