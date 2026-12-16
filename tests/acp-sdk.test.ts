// @vitest-environment node
// The chat store against the REAL ACP SDK at both ends: an agent built with `agent()`, a client built with `client()`
// and wired to `createAcpChat()`, joined by a pair of streams that JSON round-trips every message and records it.
// What is asserted literally is the JSON that crossed the wire. Nothing here sleeps: a scenario waits for the frames,
// state changes and promises it produces.
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PROTOCOL_VERSION,
  RequestError,
  agent,
  client,
  type AgentConnection,
  type AgentRequestHandlersByMethod,
  type AnyMessage,
  type ClientConnection,
  type CreateElicitationRequest,
  type InitializeResponse,
  type NewSessionResponse,
  type RequestPermissionRequest,
  type SessionUpdate,
  type Stream,
} from "@agentclientprotocol/sdk";
import { acpAnswer, acpClientCapabilities, acpElicitation, acpPrompt, acpSetOption } from "../src/core/chat/acp";
import { connectAcpChat, createAcpChat, type AcpChat, type AcpChatLink } from "../src/core/chat/acp-chat";
import {
  createChatState,
  findTool,
  type ChatAsk,
  type ChatFormAsk,
  type ChatItem,
  type ChatMessage,
  type ChatNotice,
  type ChatOption,
  type ChatQuestion,
} from "../src/core/chat/chat-model";
import { readSchemaValues } from "../src/core/ui/schema-fields";

const SESSION = "sess_1";
const PERMISSION = "session/request_permission";
const ELICITATION = "elicitation/create";

/** A message as it crossed the wire, and who sent it. */
interface Frame {
  from: "client" | "agent";
  jsonrpc: "2.0";
  id?: string | number | null;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: unknown;
}

type PromptHandler = AgentRequestHandlersByMethod["session/prompt"];
type AgentClient = Parameters<PromptHandler>[0]["client"];

interface Script {
  /** What the agent does with a prompt. Default: ends the turn. */
  prompt?: PromptHandler;
  /** What `session/new` answers, beside the session id. */
  session?: Partial<NewSessionResponse>;
  setMode?: AgentRequestHandlersByMethod["session/set_mode"];
  setConfigOption?: AgentRequestHandlersByMethod["session/set_config_option"];
  /** Use this chat instead of a new one (a second connection for the same chat). */
  chat?: AcpChat;
  sessionId?: string;
}

interface Harness {
  chat: AcpChat;
  link: AcpChatLink;
  connection: ClientConnection;
  agentConnection: AgentConnection;
  /** The agent's side of the connection, for requests made outside a prompt. */
  agent: AgentClient;
  frames: Frame[];
  /** What the agent's script noted, in order. */
  marks: unknown[];
  mark: (value: unknown) => void;
  /** Resolves once `predicate` holds. It is looked at after every frame, state change and mark. */
  until: (predicate: () => boolean) => Promise<void>;
  /** The frames one side sent for a method, without the `from` tag. */
  sent: (from: Frame["from"], method: string) => Omit<Frame, "from">[];
  /** The response to a request frame, without the `from` tag. */
  reply: (request: Omit<Frame, "from"> | undefined) => Omit<Frame, "from"> | undefined;
  /** The transport goes away under both sides (the agent's process died). */
  cut: () => void;
}

const live: { close: () => void }[] = [];
afterEach(() => {
  for (const connection of live.splice(0)) connection.close();
  vi.restoreAllMocks();
});

async function connect(script: Script = {}): Promise<Harness> {
  const frames: Frame[] = [];
  const marks: unknown[] = [];
  let waiting: { predicate: () => boolean; resolve: () => void }[] = [];
  const check = (): void => {
    const ready = waiting.filter((waiter) => waiter.predicate());
    waiting = waiting.filter((waiter) => !ready.includes(waiter));
    for (const waiter of ready) waiter.resolve();
  };
  const until = (predicate: () => boolean): Promise<void> =>
    predicate() ? Promise.resolve() : new Promise((resolve) => waiting.push({ predicate, resolve }));
  const ends: (() => void)[] = [];
  /** One direction of the wire: every message is serialised, recorded and parsed again. */
  const pipe = (from: Frame["from"]) =>
    new TransformStream<AnyMessage, AnyMessage>({
      start(controller) {
        ends.push(() => controller.terminate());
      },
      transform(message, controller) {
        const json = JSON.stringify(message);
        frames.push({ from, ...(JSON.parse(json) as Omit<Frame, "from">) });
        controller.enqueue(JSON.parse(json) as AnyMessage);
        check();
      },
    });
  const up = pipe("client");
  const down = pipe("agent");
  const clientStream: Stream = { writable: up.writable, readable: down.readable };
  const agentStream: Stream = { writable: down.writable, readable: up.readable };
  const sessionId = script.sessionId ?? SESSION;

  const agentConnection = agent({ name: "test agent" })
    .onRequest("initialize", () => ({
      protocolVersion: PROTOCOL_VERSION,
      agentInfo: { name: "test-agent", title: "Test Agent", version: "1.0.0" },
      agentCapabilities: { promptCapabilities: { image: true, embeddedContext: true } },
    }))
    .onRequest("session/new", () => ({ sessionId, ...script.session }))
    .onRequest("session/prompt", (ctx) => (script.prompt ? script.prompt(ctx) : { stopReason: "end_turn" }))
    .onRequest("session/set_mode", (ctx) => script.setMode?.(ctx))
    .onRequest("session/set_config_option", (ctx) => script.setConfigOption?.(ctx) ?? { configOptions: [] })
    .onNotification("session/cancel", (ctx) => {
      marks.push(["session/cancel", ctx.params]);
      check();
    })
    .connect(agentStream);

  const chat = script.chat ?? createAcpChat();
  chat.subscribe(check);
  const connection = client({ name: "kitbash" })
    .onNotification("session/update", chat.sessionUpdate)
    .onRequest("session/request_permission", chat.requestPermission)
    .onRequest("elicitation/create", chat.elicit)
    .onNotification("elicitation/complete", chat.elicitationComplete)
    .connect(clientStream);
  // the app's part: when the connection goes, the chat is told
  void connection.closed.then(() => chat.close());
  live.push(connection, agentConnection);

  // The response type is named: the SDK's typed overload only takes an inline literal, and anything that is not one
  // (here the capabilities come from a function) falls through to the untyped overload, whose response is `unknown`.
  const init = await connection.agent.request<InitializeResponse>("initialize", {
    protocolVersion: PROTOCOL_VERSION,
    clientCapabilities: acpClientCapabilities(),
  });
  chat.start(await connection.agent.request("session/new", { cwd: "/work", mcpServers: [] }), init);

  const strip = ({ from: _from, ...frame }: Frame): Omit<Frame, "from"> => frame;
  return {
    chat,
    link: connectAcpChat(chat, connection.agent),
    connection,
    agentConnection,
    agent: agentConnection.client,
    frames,
    marks,
    mark: (value) => {
      marks.push(value);
      check();
    },
    until,
    sent: (from, method) => frames.filter((frame) => frame.from === from && frame.method === method).map(strip),
    reply: (request) => {
      if (!request) return undefined;
      const index = frames.findIndex((frame) => frame.method === request.method && frame.id === request.id);
      const asker = frames[index]?.from;
      const found = frames.find(
        (frame, i) => i > index && frame.from !== asker && frame.method === undefined && frame.id === request.id,
      );
      return found && strip(found);
    },
    cut: () => {
      for (const end of ends) end();
    },
  };
}

const questions = (chat: AcpChat) => chat.get().items.filter((item): item is ChatQuestion => item.kind === "question");
const open = (chat: AcpChat) => questions(chat).filter((question) => question.outcome === undefined);
const notices = (chat: AcpChat) => chat.get().items.filter((item): item is ChatNotice => item.kind === "notice");
const said = (item: ChatItem): string =>
  item.kind === "message"
    ? item.parts.map((part) => (part.type === "text" ? part.text : `[${part.type}]`)).join("")
    : "";
const update = (value: SessionUpdate, sessionId = SESSION) => ({ sessionId, update: value });
const chunk = (text: string): SessionUpdate => ({
  sessionUpdate: "agent_message_chunk",
  content: { type: "text", text },
});

const permission = (toolCallId: string, title: string, sessionId = SESSION): RequestPermissionRequest => ({
  sessionId,
  toolCall: { toolCallId, title, kind: "execute", status: "pending", rawInput: { command: title } },
  options: [
    { optionId: "allow", name: "Allow", kind: "allow_once" },
    { optionId: "allow_always", name: "Always allow", kind: "allow_always" },
    { optionId: "reject", name: "Reject", kind: "reject_once" },
  ],
});
const PERMISSION_FRAME = (id: number, toolCallId: string, title: string) => ({
  jsonrpc: "2.0",
  id,
  method: "session/request_permission",
  params: permission(toolCallId, title),
});

/** The request the Claude adapter builds for AskUserQuestion, with two ordinary fields added. */
const FORM: CreateElicitationRequest = {
  mode: "form",
  sessionId: SESSION,
  message: "Please answer the following questions.",
  requestedSchema: {
    type: "object",
    properties: {
      question_0: {
        type: "string",
        title: "Library",
        description: "Which date library should the form use?",
        oneOf: [
          { const: "date-fns", title: "date-fns" },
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
      retries: { type: "integer", title: "Retries", minimum: 0, maximum: 5 },
      ratio: { type: "number", title: "Sample ratio" },
      dryRun: { type: "boolean", title: "Dry run", default: true },
      notes: { type: "string", title: "Notes" },
    },
  },
};
const PAGE: CreateElicitationRequest = {
  mode: "url",
  sessionId: SESSION,
  elicitationId: "elic_42",
  url: "https://example.com/authorize?state=abc",
  message: "Sign in to continue.",
};

describe("ACP over the real SDK: answering the agent's questions", () => {
  it("allow: the option the reader chose is what the agent receives", async () => {
    const t = await connect({
      prompt: async (ctx) => {
        t.mark(await ctx.client.request("session/request_permission", permission("call_1", "npm test")));
        return { stopReason: "end_turn" };
      },
    });
    const done = t.link.send("Run the tests");
    await t.until(() => open(t.chat).length === 1);
    const [question] = open(t.chat);
    expect(question).toMatchObject({ title: "npm test", status: "blocked", turn: 1 });
    expect(findTool(t.chat.get(), "call_1")).toMatchObject({
      id: question.toolId,
      status: "blocked",
      reported: "queued",
    });
    expect(t.chat.get().turn).toBe("running");

    expect(t.chat.answer(question.id, { type: "option", optionId: "allow" })).toBe(true);
    await done;

    const [request] = t.sent("agent", "session/request_permission");
    expect(request).toEqual(PERMISSION_FRAME(0, "call_1", "npm test"));
    expect(t.reply(request)).toEqual({
      jsonrpc: "2.0",
      id: 0,
      result: { outcome: { outcome: "selected", optionId: "allow" } },
    });
    expect(t.marks).toEqual([{ outcome: { outcome: "selected", optionId: "allow" } }]);
    expect(questions(t.chat)[0]).toMatchObject({ outcome: "answered", answerLabel: "Allow", status: "done" });
    expect(t.chat.get()).toMatchObject({ turn: "idle", turns: [] });
    // the prompt itself, as it went out
    expect(t.sent("client", "session/prompt")).toEqual([
      {
        jsonrpc: "2.0",
        id: 2,
        method: "session/prompt",
        params: { sessionId: SESSION, prompt: [{ type: "text", text: "Run the tests" }] },
      },
    ]);
  });

  it("reject: a rejecting option is a selected outcome too, never a cancellation", async () => {
    const t = await connect({
      prompt: async (ctx) => {
        t.mark(await ctx.client.request("session/request_permission", permission("call_1", "rm -rf build")));
        return { stopReason: "end_turn" };
      },
    });
    const done = t.link.send("Clean up");
    await t.until(() => open(t.chat).length === 1);
    t.chat.answer(open(t.chat)[0].id, { type: "option", optionId: "reject" });
    await done;
    expect(t.reply(t.sent("agent", "session/request_permission")[0])).toEqual({
      jsonrpc: "2.0",
      id: 0,
      result: { outcome: { outcome: "selected", optionId: "reject" } },
    });
    expect(t.marks).toEqual([{ outcome: { outcome: "selected", optionId: "reject" } }]);
    expect(questions(t.chat)[0]).toMatchObject({ outcome: "answered", answerLabel: "Reject" });
  });

  it("form: accept sends coerced values, and Other under the companion key", async () => {
    const t = await connect({
      prompt: async (ctx) => {
        t.mark(await ctx.client.request("elicitation/create", FORM));
        return { stopReason: "end_turn" };
      },
    });
    const done = t.link.send("Add a date picker");
    await t.until(() => open(t.chat).length === 1);
    const [question] = open(t.chat);
    expect(question.title).toBe("Please answer the following questions.");
    const { fields } = question.ask as ChatFormAsk;
    expect(fields.map((field) => [field.key, field.type])).toEqual([
      ["question_0", "select"],
      ["question_1", "multiselect"],
      ["retries", "number"],
      ["ratio", "number"],
      ["dryRun", "boolean"],
      ["notes", "text"],
    ]);
    // what the reader typed, as the controls hold it: text in the number fields
    const read = readSchemaValues(fields, {
      question_0: { value: "", other: "Temporal, no library", otherChosen: true },
      question_1: { value: ["Safari", "Chrome"], other: "Ladybird", otherChosen: true },
      retries: { value: "3" },
      ratio: { value: "0.25" },
      dryRun: { value: false },
      notes: { value: "" },
    });
    expect(read.errors).toEqual({});
    expect(t.chat.answer(question.id, { type: "form", values: read.values })).toBe(true);
    await done;

    const [request] = t.sent("agent", "elicitation/create");
    expect(request).toEqual({ jsonrpc: "2.0", id: 0, method: "elicitation/create", params: FORM });
    const content = {
      question_0_custom: "Temporal, no library",
      question_1: ["Chrome", "Safari"],
      question_1_custom: "Ladybird",
      retries: 3,
      ratio: 0.25,
      dryRun: false,
    };
    expect(t.reply(request)).toEqual({ jsonrpc: "2.0", id: 0, result: { action: "accept", content } });
    expect(t.marks).toEqual([{ action: "accept", content }]);
    expect(questions(t.chat)[0].outcome).toBe("answered");
  });

  it("form: an option chosen and nothing else sends just that, and an empty form sends empty content", async () => {
    const t = await connect({
      prompt: async (ctx) => {
        t.mark(await ctx.client.request("elicitation/create", FORM));
        t.mark(await ctx.client.request("elicitation/create", { ...FORM, message: "Once more." }));
        return { stopReason: "end_turn" };
      },
    });
    const done = t.link.send("Ask me");
    await t.until(() => open(t.chat).length === 1);
    let [question] = open(t.chat);
    // what the drawn form holds: one option picked, and the checkbox still showing its default (checked)
    const picked = readSchemaValues((question.ask as ChatFormAsk).fields, {
      question_0: { value: "dayjs" },
      dryRun: { value: true },
    });
    t.chat.answer(question.id, { type: "form", values: picked.values });
    await t.until(() => t.marks.length === 1 && open(t.chat).length === 1);
    [question] = open(t.chat);
    t.chat.answer(question.id, { type: "form", values: {} });
    await done;
    const [first, second] = t.sent("agent", "elicitation/create");
    // the boolean has a default the reader left alone: a control with a value is sent, an empty one is not
    expect(t.reply(first)).toEqual({
      jsonrpc: "2.0",
      id: 0,
      result: { action: "accept", content: { question_0: "dayjs", dryRun: true } },
    });
    expect(t.reply(second)).toEqual({ jsonrpc: "2.0", id: 1, result: { action: "accept", content: {} } });
    // and that is what the agent's own code was handed, through the SDK's validation of the response
    expect(t.marks).toEqual([
      { action: "accept", content: { question_0: "dayjs", dryRun: true } },
      { action: "accept", content: {} },
    ]);
  });

  it("decline: the agent is told the reader declined, with no content", async () => {
    const t = await connect({
      prompt: async (ctx) => {
        t.mark(await ctx.client.request("elicitation/create", FORM));
        return { stopReason: "end_turn" };
      },
    });
    const done = t.link.send("Ask me");
    await t.until(() => open(t.chat).length === 1);
    t.chat.answer(open(t.chat)[0].id, { type: "decline" });
    await done;
    expect(t.reply(t.sent("agent", "elicitation/create")[0])).toEqual({
      jsonrpc: "2.0",
      id: 0,
      result: { action: "decline" },
    });
    expect(t.marks).toEqual([{ action: "decline" }]);
    expect(questions(t.chat)[0]).toMatchObject({ outcome: "declined", status: "done" });
    expect(t.chat.get().turn).toBe("idle");
  });

  it("Stop with a permission open: the agent receives cancelled and session/cancel, and ends the turn", async () => {
    const t = await connect({
      prompt: async (ctx) => {
        const answer = await ctx.client.request("session/request_permission", permission("call_1", "npm test"));
        t.mark(answer);
        return { stopReason: answer.outcome.outcome === "cancelled" ? "cancelled" : "end_turn" };
      },
    });
    const done = t.link.send("Run the tests");
    await t.until(() => open(t.chat).length === 1);
    t.link.stop();
    expect(open(t.chat), "the card closes at once").toEqual([]);
    expect(t.chat.get().turn, "the turn ends when the agent says so").toBe("running");
    await done;

    expect(t.reply(t.sent("agent", "session/request_permission")[0])).toEqual({
      jsonrpc: "2.0",
      id: 0,
      result: { outcome: { outcome: "cancelled" } },
    });
    expect(t.sent("client", "session/cancel")).toEqual([
      { jsonrpc: "2.0", method: "session/cancel", params: { sessionId: SESSION } },
    ]);
    expect(t.marks).toContainEqual(["session/cancel", { sessionId: SESSION }]);
    expect(t.marks).toContainEqual({ outcome: { outcome: "cancelled" } });
    expect(t.reply(t.sent("client", "session/prompt")[0])).toEqual({
      jsonrpc: "2.0",
      id: 2,
      result: { stopReason: "cancelled" },
    });
    expect(questions(t.chat)[0]).toMatchObject({ outcome: "cancelled", status: "idle" });
    expect(t.chat.get()).toMatchObject({ turn: "idle", turns: [] });
    expect(notices(t.chat).at(-1)).toMatchObject({ reason: "cancelled" });
    expect(findTool(t.chat.get(), "call_1")).toMatchObject({ status: "idle", note: "Stopped" });
    // the protocol's order: the pending permission is answered before the prompt's own answer comes back
    const order = t.frames.map((frame) => `${frame.from} ${frame.method ?? `reply ${String(frame.id)}`}`);
    expect(order.slice(order.indexOf("agent session/request_permission"))).toEqual([
      "agent session/request_permission",
      "client session/cancel",
      "client reply 0",
      "agent reply 2",
    ]);
  });

  it("Stop with a permission open, and an agent that ends the turn at once: the permission is answered all the same", async () => {
    const t = await connect({
      prompt: async (ctx) => {
        const asked = ctx.client.request("session/request_permission", permission("call_1", "npm test"));
        void asked.then(
          (answer) => t.mark(answer),
          (error: RequestError) => t.mark(["rejected", error.code]),
        );
        // this agent does not wait for the answer: the cancellation alone ends its turn
        await t.until(() => t.marks.some((mark) => Array.isArray(mark) && mark[0] === "session/cancel"));
        return { stopReason: "cancelled" };
      },
    });
    const done = t.link.send("Run the tests");
    await t.until(() => open(t.chat).length === 1);
    t.link.stop();
    expect(open(t.chat), "the answer is given in the same step, before anything comes back").toEqual([]);
    await done;
    expect(t.chat.get()).toMatchObject({ turn: "idle", turns: [] });
    // The agent answered the prompt without waiting, so on the wire its answer may pass the client's (the SDK writes
    // one message at a time, and the notification went first). The MUST is that the request is answered `cancelled`:
    // it is, exactly once, and the agent's own code receives it, not a rejection, though its turn is over.
    await t.until(() => t.marks.length === 2);
    const [request] = t.sent("agent", "session/request_permission");
    expect(t.reply(request)).toEqual({ jsonrpc: "2.0", id: 0, result: { outcome: { outcome: "cancelled" } } });
    expect(t.marks).toEqual([["session/cancel", { sessionId: SESSION }], { outcome: { outcome: "cancelled" } }]);
    expect(t.sent("client", "session/cancel")).toHaveLength(1);
    expect(t.frames.filter((frame) => frame.from === "client" && frame.method === undefined)).toHaveLength(1);
    expect(t.reply(t.sent("client", "session/prompt")[0])).toMatchObject({ result: { stopReason: "cancelled" } });
    expect(questions(t.chat)[0]).toMatchObject({ outcome: "cancelled", status: "idle" });
    expect(notices(t.chat).filter((notice) => notice.status === "failed")).toEqual([]);
  });

  it("the agent withdraws a permission with a cancellation signal: the question closes, the answer is cancelled", async () => {
    const abort = new AbortController();
    const t = await connect({
      prompt: async (ctx) => {
        const answer = await ctx.client.request("session/request_permission", permission("call_1", "npm test"), {
          cancellationSignal: abort.signal,
        });
        t.mark(answer);
        return { stopReason: "end_turn" };
      },
    });
    const done = t.link.send("Run the tests");
    await t.until(() => open(t.chat).length === 1);
    const { id } = open(t.chat)[0];
    abort.abort();
    await done;
    expect(t.sent("agent", "$/cancel_request")).toEqual([
      { jsonrpc: "2.0", method: "$/cancel_request", params: { requestId: 0 } },
    ]);
    expect(t.reply(t.sent("agent", "session/request_permission")[0])).toEqual({
      jsonrpc: "2.0",
      id: 0,
      result: { outcome: { outcome: "cancelled" } },
    });
    expect(t.marks).toEqual([{ outcome: { outcome: "cancelled" } }]);
    expect(questions(t.chat)[0]).toMatchObject({ id, outcome: "withdrawn", status: "idle" });
    // too late now: the reader's click on a card that is gone does nothing
    expect(t.chat.answer(id, { type: "option", optionId: "allow" })).toBe(false);
    expect(t.chat.get().turn).toBe("idle");
  });

  it("the agent stops waiting for a form it withdrew: the client still answers, with cancel", async () => {
    const abort = new AbortController();
    const t = await connect({
      prompt: async (ctx) => {
        const asked = ctx.client.request("elicitation/create", FORM, {
          cancellationSignal: abort.signal,
          stopWaitingOnCancel: true,
        });
        t.mark(await asked.catch((error: RequestError) => ["rejected", error.code]));
        return { stopReason: "end_turn" };
      },
    });
    const done = t.link.send("Ask me");
    await t.until(() => open(t.chat).length === 1);
    abort.abort();
    await done;
    const [request] = t.sent("agent", "elicitation/create");
    await t.until(() => t.reply(request) !== undefined);
    expect(t.reply(request)).toEqual({ jsonrpc: "2.0", id: 0, result: { action: "cancel" } });
    expect(t.marks).toEqual([["rejected", -32800]]);
    expect(questions(t.chat)[0]).toMatchObject({ outcome: "withdrawn" });
    expect(open(t.chat)).toEqual([]);
  });

  it("page: accept answers the request, the card waits, and elicitation/complete finishes it", async () => {
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => (finish = resolve));
    const t = await connect({
      prompt: async (ctx) => {
        t.mark(await ctx.client.request("elicitation/create", PAGE));
        await gate;
        await ctx.client.notify("elicitation/complete", { elicitationId: "elic_42" });
        return { stopReason: "end_turn" };
      },
    });
    const done = t.link.send("Deploy");
    await t.until(() => open(t.chat).length === 1);
    const [question] = open(t.chat);
    expect(question.ask).toEqual({ type: "url", url: "https://example.com/authorize?state=abc", host: "example.com" });
    t.chat.answer(question.id, { type: "accept" });
    await t.until(() => t.marks.length === 1);
    expect(t.reply(t.sent("agent", "elicitation/create")[0])).toEqual({
      jsonrpc: "2.0",
      id: 0,
      result: { action: "accept" },
    });
    expect(t.marks).toEqual([{ action: "accept" }]);
    expect(questions(t.chat)[0]).toMatchObject({ outcome: "awaiting", status: "queued" });
    finish();
    await done;
    await t.until(() => questions(t.chat)[0].outcome === "answered");
    expect(t.sent("agent", "elicitation/complete")).toEqual([
      { jsonrpc: "2.0", method: "elicitation/complete", params: { elicitationId: "elic_42" } },
    ]);
    expect(questions(t.chat)[0]).toMatchObject({
      outcome: "answered",
      status: "done",
      answerLabel: "The page reported it is finished",
    });
  });

  it("page: complete before the reader answered settles the request with accept", async () => {
    const t = await connect({
      prompt: async (ctx) => {
        const asked = ctx.client.request("elicitation/create", PAGE);
        await ctx.client.notify("elicitation/complete", { elicitationId: "elic_42" });
        t.mark(await asked);
        return { stopReason: "end_turn" };
      },
    });
    await t.link.send("Deploy");
    expect(t.reply(t.sent("agent", "elicitation/create")[0])).toEqual({
      jsonrpc: "2.0",
      id: 0,
      result: { action: "accept" },
    });
    expect(t.marks).toEqual([{ action: "accept" }]);
    expect(questions(t.chat)).toHaveLength(1);
    expect(questions(t.chat)[0]).toMatchObject({
      outcome: "answered",
      answerLabel: "The page reported it is finished",
    });
  });

  it("a question outside a turn survives Stop and the end of the turn, and is answered afterwards", async () => {
    let scoped!: Promise<unknown>;
    const t = await connect({
      prompt: async (ctx) => {
        // it belongs to the prompt request, not to the session's turn
        scoped = ctx.client.request("elicitation/create", {
          mode: "form",
          requestId: ctx.requestId,
          message: "Send anonymous usage data?",
          requestedSchema: { type: "object", properties: { share: { type: "boolean", title: "Share" } } },
        });
        const answer = await ctx.client.request("elicitation/create", { ...FORM, message: "In the turn." });
        t.mark(answer);
        return { stopReason: answer.action === "cancel" ? "cancelled" : "end_turn" };
      },
    });
    // and one the agent asks before any turn
    const early = t.agent.request("elicitation/create", { ...FORM, message: "Before the turn." });
    await t.until(() => open(t.chat).length === 1);
    const done = t.link.send("Go");
    await t.until(() => open(t.chat).length === 3);
    expect(open(t.chat).map((question) => [question.title, question.turn])).toEqual([
      ["Before the turn.", undefined],
      ["Send anonymous usage data?", undefined],
      ["In the turn.", 1],
    ]);
    t.link.stop();
    await done;
    expect(t.marks).toContainEqual({ action: "cancel" });
    expect(t.chat.get()).toMatchObject({ turn: "idle", turns: [] });
    expect(questions(t.chat).map((question) => [question.title, question.outcome])).toEqual([
      ["Before the turn.", undefined],
      ["Send anonymous usage data?", undefined],
      ["In the turn.", "cancelled"],
    ]);

    const [before, usage] = open(t.chat);
    t.chat.answer(usage.id, { type: "form", values: { share: false } });
    t.chat.answer(before.id, { type: "decline" });
    await expect(scoped).resolves.toEqual({ action: "accept", content: { share: false } });
    await expect(early).resolves.toEqual({ action: "decline" });
    const requests = t.sent("agent", "elicitation/create");
    expect(requests.map((request) => t.reply(request))).toEqual([
      { jsonrpc: "2.0", id: 0, result: { action: "decline" } },
      { jsonrpc: "2.0", id: 1, result: { action: "accept", content: { share: false } } },
      { jsonrpc: "2.0", id: 2, result: { action: "cancel" } },
    ]);
  });

  it("two questions open and Stop: both are answered cancelled, and the agent is told once", async () => {
    const t = await connect({
      prompt: async (ctx) => {
        const answers = await Promise.all([
          ctx.client.request("session/request_permission", permission("call_1", "npm test")),
          ctx.client.request("session/request_permission", permission("call_2", "npm run lint")),
        ]);
        t.mark(answers);
        return { stopReason: "cancelled" };
      },
    });
    const done = t.link.send("Check everything");
    await t.until(() => open(t.chat).length === 2);
    expect(open(t.chat).map((question) => question.title)).toEqual(["npm test", "npm run lint"]);
    t.link.stop();
    await done;
    const requests = t.sent("agent", "session/request_permission");
    expect(requests).toEqual([
      PERMISSION_FRAME(0, "call_1", "npm test"),
      PERMISSION_FRAME(1, "call_2", "npm run lint"),
    ]);
    expect(requests.map((request) => t.reply(request))).toEqual([
      { jsonrpc: "2.0", id: 0, result: { outcome: { outcome: "cancelled" } } },
      { jsonrpc: "2.0", id: 1, result: { outcome: { outcome: "cancelled" } } },
    ]);
    expect(t.sent("client", "session/cancel")).toHaveLength(1);
    expect(t.marks).toContainEqual([{ outcome: { outcome: "cancelled" } }, { outcome: { outcome: "cancelled" } }]);
    expect(questions(t.chat).map((question) => question.outcome)).toEqual(["cancelled", "cancelled"]);
    expect(t.chat.get().turn).toBe("idle");
  });

  it("a permission asked after Stop, in the turn that is stopping, is answered cancelled at once", async () => {
    let proceed!: () => void;
    const gate = new Promise<void>((resolve) => (proceed = resolve));
    const t = await connect({
      prompt: async (ctx) => {
        await ctx.client.notify("session/update", update(chunk("Working")));
        await gate;
        t.mark(await ctx.client.request("session/request_permission", permission("call_late", "npm publish")));
        return { stopReason: "cancelled" };
      },
    });
    const done = t.link.send("Publish");
    await t.until(() => t.chat.get().items.length === 2);
    t.link.stop();
    await t.until(() => t.marks.length === 1);
    proceed();
    await done;
    expect(t.reply(t.sent("agent", "session/request_permission")[0])).toEqual({
      jsonrpc: "2.0",
      id: 0,
      result: { outcome: { outcome: "cancelled" } },
    });
    expect(questions(t.chat)).toHaveLength(1);
    expect(questions(t.chat)[0].outcome).toBe("cancelled");
    expect(t.marks).toEqual([["session/cancel", { sessionId: SESSION }], { outcome: { outcome: "cancelled" } }]);
    // the reader never saw a card to answer: it was closed in the same step it was opened
    expect(t.sent("client", "session/cancel")).toHaveLength(1);
    expect(t.chat.get()).toMatchObject({ turn: "idle", turns: [] });
  });

  for (const how of ["the transport ends", "the client closes the connection"] as const)
    it(`connection closed with a question open (${how}): the question is withdrawn and the turn fails, quietly`, async () => {
      const t = await connect({
        prompt: async (ctx) => {
          await ctx.client.request("session/request_permission", permission("call_1", "npm test")).catch(() => null);
          return { stopReason: "end_turn" };
        },
      });
      const page = t.agent.request("elicitation/create", PAGE).catch(() => null);
      await t.until(() => open(t.chat).length === 1);
      t.chat.answer(open(t.chat)[0].id, { type: "accept" });
      await page;
      const done = t.link.send("Run the tests");
      await t.until(() => open(t.chat).length === 1);
      const framesBefore = t.frames.length;

      if (how === "the transport ends") t.cut();
      else t.connection.close();
      await t.connection.closed;
      await expect(done).resolves.toBeUndefined();

      expect(open(t.chat)).toEqual([]);
      expect(questions(t.chat).map((question) => [question.title, question.outcome])).toEqual([
        ["Sign in to continue.", "cancelled"],
        ["npm test", "withdrawn"],
      ]);
      expect(t.chat.get()).toMatchObject({ turn: "failed", turns: [] });
      const failed = notices(t.chat).filter((notice) => notice.status === "failed");
      expect(failed).toHaveLength(1);
      expect(failed[0].title).toBe("Connection lost");
      expect(findTool(t.chat.get(), "call_1")).toMatchObject({ status: "idle", note: "Stopped" });
      // nobody is left to answer: nothing more is written
      expect(t.frames.slice(framesBefore).filter((frame) => frame.from === "client")).toEqual([]);
      // and the chat still works for whoever reads the transcript
      expect(t.chat.answer(questions(t.chat)[1].id, { type: "option", optionId: "allow" })).toBe(false);
    });
});

describe("ACP over the real SDK: the stream", () => {
  it("a realistic turn arrives through the SDK's own schemas unchanged", async () => {
    const t = await connect({
      prompt: async (ctx) => {
        const send = (value: SessionUpdate) => ctx.client.notify("session/update", update(value));
        await send({
          sessionUpdate: "agent_thought_chunk",
          content: { type: "text", text: "Read first." },
          messageId: "msg_1",
        });
        await send({
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "I'll edit the form." },
          messageId: "msg_1",
        });
        await send({
          sessionUpdate: "tool_call",
          toolCallId: "toolu_1",
          title: "Edit src/form.tsx",
          kind: "edit",
          status: "pending",
          locations: [{ path: "/work/src/form.tsx", line: 12 }],
          _meta: { claudeCode: { toolName: "Edit" } },
        });
        await send({
          sessionUpdate: "tool_call_update",
          toolCallId: "toolu_1",
          status: "completed",
          content: [{ type: "diff", path: "/work/src/form.tsx", oldText: "a", newText: "b" }],
        });
        await send({
          sessionUpdate: "plan",
          entries: [{ content: "Edit the form", priority: "high", status: "completed" }],
        });
        await send({ sessionUpdate: "notice", severity: "warning", title: "Auto mode is not available" });
        await send({ sessionUpdate: "usage_update", used: 1200, size: 200000 });
        await send({ sessionUpdate: "session_info_update", title: "Date picker" });
        await send({
          sessionUpdate: "available_commands_update",
          availableCommands: [{ name: "compact", description: "Summarise the conversation" }],
        });
        return { stopReason: "end_turn" };
      },
    });
    await t.link.send("Add a date picker");
    const state = t.chat.get();
    expect(state.items.map((item) => item.kind)).toEqual(["message", "thought", "message", "tool", "notice"]);
    expect(findTool(state, "toolu_1")).toMatchObject({
      title: "Edit src/form.tsx",
      toolKind: "edit",
      status: "done",
      content: [{ type: "diff", path: "/work/src/form.tsx", oldText: "a", newText: "b" }],
      locations: [{ path: "/work/src/form.tsx", line: 12 }],
    });
    expect(state.plan).toEqual([{ title: "Edit the form", status: "done", priority: "high" }]);
    expect(notices(t.chat)).toMatchObject([{ status: "blocked", title: "Auto mode is not available" }]);
    expect(state).toMatchObject({
      title: "Date picker",
      usage: { used: 1200, size: 200000 },
      commands: [{ name: "compact", detail: "Summarise the conversation" }],
      agent: { name: "Test Agent" },
      turn: "idle",
    });
  });

  it("the SDK drops a session/update variant it does not know, and the stream goes on", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const t = await connect({
      prompt: async (ctx) => {
        await ctx.client.notify("session/update", update(chunk("before ")));
        await ctx.client.notify<unknown>("session/update", {
          sessionId: SESSION,
          update: { sessionUpdate: "hologram_update", depth: 3 },
        });
        await ctx.client.notify("session/update", update(chunk("after")));
        return { stopReason: "end_turn" };
      },
    });
    await t.link.send("Go");
    // it crossed the wire …
    expect(t.sent("agent", "session/update")).toHaveLength(3);
    // … and the client's SDK refused it before any handler ran, reporting it on the console
    expect(errors).toHaveBeenCalledTimes(1);
    expect(errors.mock.calls[0][0]).toBe("Error handling notification");
    expect(errors.mock.calls[0][1]).toMatchObject({ method: "session/update", code: -32602 });
    expect(t.chat.get().items.map(said)).toEqual(["Go", "before after"]);
    expect(t.chat.get().turn).toBe("idle");
    // handed the same notification directly (an app with its own transport), the chat ignores it
    const before = t.chat.get();
    t.chat.sessionUpdate({ sessionId: SESSION, update: { sessionUpdate: "hologram_update", depth: 3 } });
    expect(t.chat.get()).toBe(before);
  });

  it("500 chunks sent in one tick arrive in order and make one message", async () => {
    const pieces = Array.from({ length: 500 }, (_, i) => `${i} `);
    const t = await connect({
      prompt: async (ctx) => {
        // no await between them: all 500 are written in the same tick
        await Promise.all(pieces.map((piece) => ctx.client.notify("session/update", update(chunk(piece)))));
        return { stopReason: "end_turn" };
      },
    });
    const lengths: number[] = [];
    t.chat.subscribe((state) => {
      const message = state.items[1];
      if (message) lengths.push(said(message).length);
    });
    await t.link.send("Count");
    const items = t.chat.get().items;
    expect(items).toHaveLength(2);
    expect(said(items[1])).toBe(pieces.join(""));
    expect((items[1] as ChatMessage).parts).toHaveLength(1);
    expect(
      lengths.every((length, i) => i === 0 || length >= lengths[i - 1]),
      "text only ever grows",
    ).toBe(true);
    expect(t.sent("agent", "session/update")).toHaveLength(500);
  });

  it("updates and requests for another session are not this chat's", async () => {
    const t = await connect({
      prompt: async (ctx) => {
        await ctx.client.notify("session/update", update(chunk("someone else's"), "sess_other"));
        await ctx.client.notify("session/update", update(chunk("ours")));
        const refused = (error: RequestError) => ({ code: error.code, message: error.message, data: error.data });
        t.mark(
          await ctx.client
            .request("session/request_permission", permission("call_x", "npm test", "sess_other"))
            .catch(refused),
        );
        t.mark(await ctx.client.request("elicitation/create", { ...FORM, sessionId: "sess_other" }).catch(refused));
        return { stopReason: "end_turn" };
      },
    });
    await t.link.send("Go");
    expect(t.chat.get().items.map(said)).toEqual(["Go", "ours"]);
    expect(questions(t.chat)).toEqual([]);
    // the chat rejects with { code: -32602 }. The SDK only keeps the code of its own RequestError, so by default the
    // agent is told "Internal error" with the chat's message in `data.details`:
    const error = {
      code: -32603,
      message: "Internal error",
      data: { details: "Invalid params: this client is not showing that session" },
    };
    expect(t.reply(t.sent("agent", "session/request_permission")[0])).toEqual({ jsonrpc: "2.0", id: 0, error });
    expect(t.reply(t.sent("agent", "elicitation/create")[0])).toEqual({ jsonrpc: "2.0", id: 1, error });
    expect(t.marks).toEqual([error, error]);
  });

  it("with requestError building the SDK's RequestError, the agent receives -32602 itself", async () => {
    const chat = createAcpChat({ requestError: (code, message) => new RequestError(code, message) });
    const t = await connect({
      chat,
      prompt: async (ctx) => {
        await ctx.client
          .request("session/request_permission", permission("call_x", "npm test", "sess_other"))
          .catch((error: RequestError) => t.mark([error.code, error.message]));
        return { stopReason: "end_turn" };
      },
    });
    await t.link.send("Go");
    expect(t.reply(t.sent("agent", "session/request_permission")[0])).toEqual({
      jsonrpc: "2.0",
      id: 0,
      error: { code: -32602, message: "Invalid params: this client is not showing that session" },
    });
    expect(t.marks).toEqual([[-32602, "Invalid params: this client is not showing that session"]]);
    expect(questions(chat)).toEqual([]);
  });

  it("request ids restart at 0 on a second connection, and nothing in the chat collides", async () => {
    const script = (tool: string, title: string): Script["prompt"] =>
      async function prompt(ctx) {
        await ctx.client.request("session/request_permission", permission(tool, title)).catch(() => null);
        return { stopReason: "end_turn" };
      };
    const first = await connect({ prompt: script("call_a", "npm test") });
    const { chat } = first;
    const lost = first.link.send("First connection");
    await first.until(() => open(chat).length === 1);
    const stale = open(chat)[0].id;
    first.cut();
    await lost;
    expect(questions(chat).map((question) => question.outcome)).toEqual(["withdrawn"]);

    const second = await connect({
      chat,
      sessionId: "sess_2",
      prompt: script("call_b", "npm run build"),
      session: {},
    });
    expect(chat.sessionId()).toBe("sess_2");
    // the reconnected agent asks under the same JSON-RPC id as the request that was lost
    const again = second.link.send("Second connection");
    // (the permission helper names SESSION, which is no longer this chat's session: use the new one)
    await second.until(() => second.sent("agent", "session/request_permission").length === 1);
    await again;
    expect(first.sent("agent", "session/request_permission")[0].id).toBe(0);
    expect(second.sent("agent", "session/request_permission")[0].id).toBe(0);
    expect(questions(chat).map((question) => question.outcome)).toEqual(["withdrawn"]);

    const third = await connect({
      chat,
      prompt: async (ctx) => {
        third.mark(await ctx.client.request("session/request_permission", permission("call_c", "npm run deploy")));
        return { stopReason: "end_turn" };
      },
    });
    const done = third.link.send("Third connection");
    await third.until(() => open(chat).length === 1);
    const fresh = open(chat)[0];
    expect(third.sent("agent", "session/request_permission")[0].id).toBe(0);
    expect(fresh.id).not.toBe(stale);
    // the old card cannot answer the new request, and withdrawing by the shared id touches only what is in flight
    expect(chat.answer(stale, { type: "option", optionId: "allow" })).toBe(false);
    expect(open(chat)).toHaveLength(1);
    chat.answer(fresh.id, { type: "option", optionId: "allow_always" });
    await done;
    expect(third.marks).toEqual([{ outcome: { outcome: "selected", optionId: "allow_always" } }]);
    expect(questions(chat).map((question) => [question.title, question.outcome])).toEqual([
      ["npm test", "withdrawn"],
      ["npm run deploy", "answered"],
    ]);
    const ids = chat.get().items.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    const turns = chat
      .get()
      .items.flatMap((item) => (item.kind === "message" && item.turn !== undefined ? [item.turn] : []));
    expect(turns).toEqual([1, 2, 3]);
  });
});

describe("ACP over the real SDK: connectAcpChat", () => {
  const MODES = {
    currentModeId: "default",
    availableModes: [
      { id: "default", name: "Manual" },
      { id: "plan", name: "Plan" },
    ],
  };
  const model = (currentValue: string) => ({
    id: "model",
    name: "Model",
    category: "model" as const,
    type: "select" as const,
    currentValue,
    options: [
      { value: "opus", name: "Opus" },
      { value: "haiku", name: "Haiku" },
    ],
  });

  it("send: text and attachments go out as the blocks the agent said it takes, and its errors end the turn", async () => {
    const t = await connect({
      prompt: (ctx) => {
        if (ctx.params.prompt.length === 1) throw new RequestError(-32000, "Authentication required");
        return { stopReason: "max_tokens" };
      },
    });
    await t.link.send("Look at this", [
      { type: "file", name: "/work/a.ts", text: "export {}", mime: "text/typescript" },
      { type: "image", src: "data:image/png;base64,iVBORw0KGgo=" },
      { type: "link", href: "https://example.com/spec", label: "The spec" },
    ]);
    expect(t.sent("client", "session/prompt")).toEqual([
      {
        jsonrpc: "2.0",
        id: 2,
        method: "session/prompt",
        params: {
          sessionId: SESSION,
          prompt: [
            { type: "text", text: "Look at this" },
            {
              type: "resource",
              resource: { uri: "file:///work/a.ts", text: "export {}", mimeType: "text/typescript" },
            },
            { type: "image", mimeType: "image/png", data: "iVBORw0KGgo=" },
            { type: "resource_link", uri: "https://example.com/spec", name: "The spec" },
          ],
        },
      },
    ]);
    expect(notices(t.chat)).toMatchObject([{ reason: "max_tokens" }]);
    expect(t.chat.get().turn).toBe("idle");

    await t.link.send("Again");
    expect(t.reply(t.sent("client", "session/prompt")[1])).toEqual({
      jsonrpc: "2.0",
      id: 3,
      error: { code: -32000, message: "Authentication required" },
    });
    expect(notices(t.chat).at(-1)).toMatchObject({
      status: "failed",
      title: "Sign-in required",
      code: -32000,
      retryable: false,
    });
    expect(t.chat.get().turn).toBe("failed");
  });

  it("setOption: a config option and an older mode each go out with their own method", async () => {
    const t = await connect({
      session: { modes: MODES, configOptions: [model("opus")] },
      setConfigOption: (ctx) => {
        t.mark(ctx.params);
        return { configOptions: [model("haiku")] };
      },
      setMode: (ctx) => {
        t.mark(ctx.params);
        return {};
      },
    });
    expect(t.chat.get().options.map((option) => [option.id, option.value])).toEqual([
      ["mode", "default"],
      ["model", "opus"],
    ]);
    const change = t.link.setOption("model", "haiku");
    expect(t.chat.get().options[1].value, "at once").toBe("haiku");
    await change;
    await t.link.setOption("mode", "plan");
    expect(t.sent("client", "session/set_config_option")).toEqual([
      {
        jsonrpc: "2.0",
        id: 2,
        method: "session/set_config_option",
        params: { sessionId: SESSION, configId: "model", value: "haiku" },
      },
    ]);
    expect(t.sent("client", "session/set_mode")).toEqual([
      { jsonrpc: "2.0", id: 3, method: "session/set_mode", params: { sessionId: SESSION, modeId: "plan" } },
    ]);
    expect(t.marks).toEqual([
      { sessionId: SESSION, configId: "model", value: "haiku" },
      { sessionId: SESSION, modeId: "plan" },
    ]);
    expect(t.chat.get().options.map((option) => [option.id, option.value])).toEqual([
      ["mode", "plan"],
      ["model", "haiku"],
    ]);
    expect(notices(t.chat)).toEqual([]);
    // the agent confirms a mode with a notification, which wins over what the chat assumed
    await t.agent.notify("session/update", update({ sessionUpdate: "current_mode_update", currentModeId: "default" }));
    await t.until(() => t.chat.get().options[0].value === "default");
  });

  it("setOption: a toggle is sent as a boolean, and a refusal puts the old value back with a notice", async () => {
    const t = await connect({
      session: {
        configOptions: [model("opus"), { id: "fast", name: "Fast mode", type: "boolean", currentValue: false }],
      },
      setConfigOption: (ctx) => {
        if (ctx.params.configId === "model") throw RequestError.invalidParams(undefined, "That model is not available");
        return {
          configOptions: [model("opus"), { id: "fast", name: "Fast mode", type: "boolean", currentValue: true }],
        };
      },
    });
    await t.link.setOption("fast", true);
    expect(t.sent("client", "session/set_config_option")[0]).toEqual({
      jsonrpc: "2.0",
      id: 2,
      method: "session/set_config_option",
      params: { sessionId: SESSION, configId: "fast", type: "boolean", value: true },
    });
    expect(t.chat.get().options[1]).toMatchObject({ id: "fast", kind: "toggle", value: true });

    const refused = t.link.setOption("model", "haiku");
    expect(t.chat.get().options[0].value).toBe("haiku");
    await refused;
    expect(t.chat.get().options[0].value).toBe("opus");
    expect(notices(t.chat)).toMatchObject([{ status: "failed", title: "Model could not be changed" }]);
    expect(notices(t.chat)[0].detail).toContain("That model is not available");
    expect(t.chat.get().turn).toBe("idle");
  });
});

/* ── the SDK's own validators ── */

describe("ACP over the real SDK: what the edge produces passes the SDK's validators", () => {
  // The validators are not part of the SDK's public entry points: they are read from where the package keeps them.
  const ZOD = "../node_modules/@agentclientprotocol/sdk/dist/v1/schema/zod.gen.js";
  interface Validator {
    safeParse: (value: unknown) => { success: boolean; data?: unknown; error?: unknown };
  }
  const load = async () => (await import(/* @vite-ignore */ ZOD)) as Record<string, Validator>;
  const wire = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

  it("every answer to a question is one the protocol has, with nothing the validator would strip", async () => {
    const z = await load();
    const options: ChatAsk = { type: "options", options: [{ id: "allow", label: "Allow", intent: "allow" }] };
    const form = acpElicitation(createChatState(), FORM).ask as ChatFormAsk;
    const page = acpElicitation(createChatState(), PAGE).ask;
    const filled = readSchemaValues(form.fields, {
      question_0: { value: "", other: "Temporal", otherChosen: true },
      question_1: { value: ["Chrome"], other: "Ladybird", otherChosen: true },
      retries: { value: "3" },
      ratio: { value: "0.25" },
      dryRun: { value: false },
      notes: { value: "none" },
    });
    expect(filled.errors).toEqual({});
    const answers: [string, string, unknown][] = [
      ["zRequestPermissionResponse", "selected", acpAnswer(PERMISSION, options, { type: "option", optionId: "allow" })],
      ["zRequestPermissionResponse", "cancelled", acpAnswer(PERMISSION, options, { type: "cancel" })],
      ["zRequestPermissionResponse", "withdrawn", acpAnswer(PERMISSION, options, { type: "withdrawn" })],
      ["zCreateElicitationResponse", "form", acpAnswer(ELICITATION, form, { type: "form", values: filled.values })],
      ["zCreateElicitationResponse", "empty form", acpAnswer(ELICITATION, form, { type: "form", values: {} })],
      ["zCreateElicitationResponse", "page", acpAnswer(ELICITATION, page, { type: "accept" })],
      ["zCreateElicitationResponse", "decline", acpAnswer(ELICITATION, form, { type: "decline" })],
      ["zCreateElicitationResponse", "cancel", acpAnswer(ELICITATION, form, { type: "cancel" })],
      ["zCreateElicitationResponse", "withdrawn", acpAnswer(ELICITATION, page, { type: "withdrawn" })],
    ];
    for (const [schema, name, answer] of answers) {
      expect(answer, name).not.toBeNull();
      const parsed = z[schema].safeParse(wire(answer));
      expect(parsed.success, `${name}: ${String(parsed.error)}`).toBe(true);
      expect(parsed.data, name).toEqual(wire(answer));
    }
    expect(wire(answers[3][2])).toEqual({
      action: "accept",
      content: {
        question_0_custom: "Temporal",
        question_1: ["Chrome"],
        question_1_custom: "Ladybird",
        retries: 3,
        ratio: 0.25,
        dryRun: false,
        notes: "none",
      },
    });
    // the validators do refuse what the protocol does not have
    expect(z.zRequestPermissionResponse.safeParse({ outcome: { outcome: "approved" } }).success).toBe(false);
    expect(z.zRequestPermissionResponse.safeParse({ outcome: { outcome: "selected" } }).success).toBe(false);
    expect(z.zCreateElicitationResponse.safeParse({ decision: "accept" }).success).toBe(false);
    expect(z.zCreateElicitationResponse.safeParse({ action: "accept", content: { a: { b: 1 } } }).success).toBe(false);
  });

  it("every request and notification the edge builds is one the protocol has", async () => {
    const z = await load();
    const select: ChatOption = {
      id: "model",
      label: "Model",
      kind: "select",
      value: "opus",
      choices: [
        { value: "opus", label: "Opus" },
        { value: "haiku", label: "Haiku" },
      ],
    };
    const toggle: ChatOption = { id: "fast", label: "Fast mode", kind: "toggle", value: false };
    const prompt = acpPrompt(
      "See",
      [
        { type: "file", name: "C:\\work\\a b.ts", text: "export {}", mime: "text/typescript" },
        { type: "file", name: "/work/b#1.ts" },
        { type: "image", src: "data:image/png;base64,iVBORw0KGgo=" },
        { type: "image", src: "https://example.com/a.png" },
        { type: "link", href: "https://example.com/spec", label: "The spec", detail: "v2" },
        { type: "text", text: "and this" },
      ],
      { image: true, embeddedContext: true },
    );
    expect(prompt.map((block) => block.type)).toEqual([
      "text",
      "resource",
      "resource_link",
      "image",
      "resource_link",
      "resource_link",
      "text",
    ]);
    const built: [string, unknown][] = [
      ["zPromptRequest", { sessionId: SESSION, prompt }],
      ["zPromptRequest", { sessionId: SESSION, prompt: acpPrompt("See", [{ type: "file", name: "a.md", text: "x" }]) }],
      ...prompt.map((block): [string, unknown] => ["zContentBlock", block]),
      ["zSetSessionConfigOptionRequest", acpSetOption(select, "haiku", SESSION)?.params],
      ["zSetSessionConfigOptionRequest", acpSetOption(toggle, true, SESSION)?.params],
      ["zSetSessionModeRequest", acpSetOption(select, "haiku", SESSION, true)?.params],
      ["zCancelNotification", { sessionId: SESSION }],
      ["zInitializeRequest", { protocolVersion: PROTOCOL_VERSION, clientCapabilities: acpClientCapabilities() }],
    ];
    for (const [schema, value] of built) {
      expect(value, schema).toBeDefined();
      const parsed = z[schema].safeParse(wire(value));
      expect(parsed.success, `${schema} ${JSON.stringify(value)}: ${String(parsed.error)}`).toBe(true);
      expect(parsed.data, schema).toMatchObject(wire(value) as object);
    }
    // the capabilities claim forms, pages and notices, and nothing the chat does not do (files, terminals)
    for (const capabilities of [acpClientCapabilities(), acpClientCapabilities({ url: false })]) {
      const parsed = z.zClientCapabilities.safeParse(wire(capabilities));
      expect(parsed.success).toBe(true);
      expect(parsed.data).toMatchObject({
        ...(wire(capabilities) as object),
        fs: { readTextFile: false, writeTextFile: false },
        terminal: false,
      });
    }
    expect(z.zContentBlock.safeParse({ type: "resource_link" }).success).toBe(false);
  });
});
