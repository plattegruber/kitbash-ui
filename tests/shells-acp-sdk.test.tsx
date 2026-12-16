// @vitest-environment jsdom
// The wiring of docs/acp-chat.md, run as written: a real ACP agent (the SDK's `agent()`) at one end of a pair of
// streams, its `agentSession()` at the other, and its component mounted in each shell. The reader acts through
// the page (types, clicks, sends a form), and what is asserted is what the AGENT received: the params its handlers
// were called with, what its own requests were answered with, and the JSON that crossed the wire.
//
// The three samples are files (tests/fixtures/readme-session.ts, ReadmeAgentChat.tsx, ReadmeAgentChat.svelte), so
// `npm run typecheck` compiles them, and the first tests here hold docs/acp-chat.md and the docs pages to those files.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import {
  PROTOCOL_VERSION,
  RequestError,
  agent,
  type AgentConnection,
  type AgentRequestHandlersByMethod,
  type AnyMessage,
  type CreateElicitationRequest,
  type NewSessionResponse,
  type RequestPermissionRequest,
  type SessionUpdate,
  type Stream,
} from "@agentclientprotocol/sdk";
import type { AcpChat } from "../src/core/chat/acp-chat";
import type { ChatQuestion } from "../src/core/chat/chat-model";
import { CHAT_WIRING, CHAT_WIRING_REACT, CHAT_WIRING_SVELTE } from "../src/docs/chat-samples";
import { AgentChat } from "./fixtures/ReadmeAgentChat";
import SvelteAgentChat from "./fixtures/ReadmeAgentChat.svelte";
import { agentSession } from "./fixtures/readme-session";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SHELLS = ["react", "svelte"] as const;
type Shell = (typeof SHELLS)[number];

/* ── the samples are the files that run here ── */

describe("the wiring samples", () => {
  // by path: under jsdom `URL` is the page's, which `readFileSync` does not take
  const here = dirname(fileURLToPath(import.meta.url));
  const file = (name: string) => readFileSync(join(here, "fixtures", name), "utf8").trimEnd();
  const readme = readFileSync(join(here, "..", "docs", "acp-chat.md"), "utf8");
  const wiring = readme.slice(readme.indexOf("## Wiring"), readme.indexOf("## How a question reaches"));
  const blocks = [...wiring.matchAll(/```(\w+)\n([\s\S]*?)\n```/g)].map((match) => [match[1], match[2]]);

  it("the two snippets of docs/acp-chat.md are the fixtures the type checker compiles and these tests run", () => {
    expect(blocks.map(([language]) => language)).toEqual(["ts", "tsx"]);
    expect(blocks[0][1]).toBe(file("readme-session.ts"));
    expect(blocks[1][1]).toBe(file("ReadmeAgentChat.tsx"));
  });

  it("the docs pages show the same three files", () => {
    expect(CHAT_WIRING).toBe(file("readme-session.ts"));
    expect(CHAT_WIRING_REACT).toBe(file("ReadmeAgentChat.tsx"));
    expect(CHAT_WIRING_SVELTE).toBe(file("ReadmeAgentChat.svelte"));
  });
});

/* ── the page: a clock the test turns, and real turns of the event loop for the connection ── */

/** A real turn of the event loop: the SDK moves each message in a task of its own, which no fake clock holds up. */
const realTask = globalThis.setImmediate;
let errors: MockInstance<typeof console.error>;
let warnings: MockInstance<typeof console.warn>;
let opened: MockInstance<typeof window.open>;
const cleanups: (() => void)[] = [];

beforeEach(() => {
  // the clock of the page (frames, the guard against presses nobody meant) is turned by hand
  vi.useFakeTimers({
    toFake: [
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "Date",
    ],
  });
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
  warnings = vi.spyOn(console, "warn").mockImplementation(() => {});
  opened = vi.spyOn(window, "open").mockImplementation(() => null);
});
afterEach(() => {
  cleanups.splice(0).forEach((fn) => fn());
  document.body.innerHTML = "";
  const said = [...errors.mock.calls, ...warnings.mock.calls].map((call) => String(call[0]).slice(0, 300));
  vi.restoreAllMocks();
  vi.useRealTimers();
  // neither framework, nor the SDK, had anything to say
  expect(said).toEqual([]);
});

/** One animation frame for both frameworks. */
const frame = (times = 1) => {
  for (let i = 0; i < times; i++) {
    act(() => void vi.advanceTimersByTime(16));
    flushSync();
  }
};
/** Lets the connection move: messages in flight arrive, and the page draws what they changed. */
async function turn(times = 1) {
  for (let i = 0; i < times; i++) {
    await act(async () => void (await new Promise<void>((resolve) => realTask(resolve))));
    frame();
  }
}
/** Waits, in turns of the event loop, for something to hold. */
async function until(what: string, holds: () => boolean) {
  for (let i = 0; i < 300 && !holds(); i++) await turn();
  if (!holds()) throw new Error(`never happened: ${what}`);
}
/** Past the guard that drops a press too soon after a card appeared, an answer, or a send. */
const wait = (ms = 450) => {
  act(() => void vi.advanceTimersByTime(ms));
  flushSync();
};

const $ = <T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string): T => {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`nothing matches ${selector}`);
  return found;
};
const textOf = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
/** Types into a control the way a reader does: the value, then the event both frameworks listen for. */
function type(control: HTMLInputElement | HTMLTextAreaElement, text: string) {
  const proto = control instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  act(() => {
    control.focus();
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(control, control.value + text);
    control.dispatchEvent(new InputEvent("input", { bubbles: true, data: text, inputType: "insertText" }));
  });
  flushSync();
}
/** A press of the mouse on a control, once the guard's moment has passed: it takes focus, then clicks once. */
function click(target: HTMLElement) {
  wait();
  act(() => {
    target.focus();
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
  });
  flushSync();
}

/* ── the agent: the SDK's own, scripted ── */

const SESSION = "sess_readme";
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
  error?: { code: number; message: string };
}
type PromptContext = Parameters<AgentRequestHandlersByMethod["session/prompt"]>[0];
type AgentClient = PromptContext["client"];

interface Script {
  /** What the agent does with a prompt. Default: ends the turn. */
  prompt?: (ctx: PromptContext, at: Session) => ReturnType<AgentRequestHandlersByMethod["session/prompt"]>;
  /** What `session/new` answers, beside the session id. */
  session?: Partial<NewSessionResponse>;
}

/** Everything the agent's own code was handed, in the order it came. */
interface Received {
  initialize: unknown[];
  newSession: unknown[];
  prompts: unknown[];
  cancels: unknown[];
  setConfigOption: unknown[];
  setMode: unknown[];
  /** What the agent's requests to the client were answered with, or `["rejected", code]`. */
  answers: unknown[];
}

interface Session {
  shell: Shell;
  el: HTMLElement;
  chat: AcpChat;
  got: Received;
  frames: Frame[];
  /** The agent's side of the connection, for what it sends outside a prompt. */
  agent: AgentClient;
  agentConnection: AgentConnection;
  /** The agent asks, and what it is answered is kept in `got.answers`. */
  ask: (method: typeof PERMISSION | typeof ELICITATION, params: unknown, options?: object) => Promise<void>;
  /** What the client wrote in answer to the agent's request of this method, if it has. */
  reply: (method: string) => Omit<Frame, "from"> | undefined;
  /** What one side sent for a method. */
  sent: (from: Frame["from"], method: string) => Omit<Frame, "from">[];
  /** The transport goes away under both sides (the agent's process died). */
  cut: () => void;
  /** The reader types a prompt and presses Send. */
  send: (text: string) => void;
  box: HTMLTextAreaElement;
  action: HTMLButtonElement;
  /** The open question cards, oldest first. */
  cards: () => HTMLElement[];
  /** Waits for a question to be on the page and returns its card. */
  card: (containing?: string) => Promise<HTMLElement>;
}

async function connect(shell: Shell, script: Script = {}): Promise<Session> {
  const frames: Frame[] = [];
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
      },
    });
  const up = pipe("client");
  const down = pipe("agent");
  const clientStream: Stream = { writable: up.writable, readable: down.readable };
  const agentStream: Stream = { writable: down.writable, readable: up.readable };

  const got: Received = {
    initialize: [],
    newSession: [],
    prompts: [],
    cancels: [],
    setConfigOption: [],
    setMode: [],
    answers: [],
  };
  let at!: Session;
  const agentConnection = agent({ name: "test agent" })
    .onRequest("initialize", (ctx) => {
      got.initialize.push(ctx.params);
      return {
        protocolVersion: PROTOCOL_VERSION,
        agentInfo: { name: "test-agent", title: "Test Agent", version: "1.0.0" },
      };
    })
    .onRequest("session/new", (ctx) => {
      got.newSession.push(ctx.params);
      return { sessionId: SESSION, ...script.session };
    })
    .onRequest("session/prompt", (ctx) => {
      got.prompts.push(ctx.params);
      return script.prompt ? script.prompt(ctx, at) : { stopReason: "end_turn" };
    })
    .onRequest("session/set_config_option", (ctx) => {
      got.setConfigOption.push(ctx.params);
      return { configOptions: [] };
    })
    .onRequest("session/set_mode", (ctx) => {
      got.setMode.push(ctx.params);
      return {};
    })
    .onNotification("session/cancel", (ctx) => void got.cancels.push(ctx.params))
    .connect(agentStream);

  // `agentSession()` of docs/acp-chat.md, as written: the handshake runs over the wire while the event loop turns
  let ready: Awaited<ReturnType<typeof agentSession>> | undefined;
  let failed: unknown;
  agentSession(clientStream, "/work").then(
    (session) => void (ready = session),
    (error: unknown) => void (failed = error ?? new Error("agentSession rejected")),
  );
  for (let i = 0; i < 300 && !ready && !failed; i++) await new Promise<void>((resolve) => realTask(resolve));
  if (!ready) throw failed ?? new Error("the session never started");
  const { chat, link } = ready;
  cleanups.push(() => {
    agentConnection.close();
    for (const end of ends) end();
  });

  // the component of docs/acp-chat.md, as written, in each shell
  const el = document.body.appendChild(document.createElement("div"));
  if (shell === "react") {
    let root!: Root;
    act(() => void (root = createRoot(el)));
    act(() => root.render(<AgentChat chat={chat} link={link} />));
    cleanups.push(() => act(() => root.unmount()));
  } else {
    const instance = mount(SvelteAgentChat, { target: el, props: { chat, link } });
    flushSync();
    cleanups.push(() => {
      void unmount(instance);
      flushSync();
    });
  }
  frame();

  const strip = ({ from: _from, ...rest }: Frame): Omit<Frame, "from"> => rest;
  const box = $<HTMLTextAreaElement>(el, "textarea");
  const action = $<HTMLButtonElement>(el, "[data-part=action]");
  const cards = () => [...el.querySelectorAll<HTMLElement>('[data-question][data-status="blocked"]')];
  at = {
    shell,
    el,
    chat,
    got,
    frames,
    agent: agentConnection.client,
    agentConnection,
    ask: (method, params, options) =>
      agentConnection.client.request<unknown>(method, params, options).then(
        (answer) => void got.answers.push(answer),
        // a request that ends with the connection rejects with an error that has no code
        (error: Partial<RequestError>) => void got.answers.push(["rejected", error.code]),
      ),
    reply: (method) => {
      const index = frames.findIndex((f) => f.from === "agent" && f.method === method);
      const request = frames[index];
      const found = frames.find(
        (f, i) => i > index && f.from === "client" && f.method === undefined && f.id === request?.id,
      );
      return found && strip(found);
    },
    sent: (from, method) => frames.filter((f) => f.from === from && f.method === method).map(strip),
    cut: () => {
      for (const end of ends) end();
    },
    send: (text) => {
      type(box, text);
      click(action);
    },
    box,
    action,
    cards,
    card: async (containing) => {
      const wanted = () => cards().find((c) => containing === undefined || textOf(c).includes(containing));
      await until(`a question on the page${containing ? ` about ${containing}` : ""}`, () => wanted() !== undefined);
      return wanted()!;
    },
  };
  return at;
}

const questions = (chat: AcpChat) => chat.get().items.filter((item): item is ChatQuestion => item.kind === "question");
const update = (value: SessionUpdate) => ({ sessionId: SESSION, update: value });
const says = (text: string): SessionUpdate => ({
  sessionUpdate: "agent_message_chunk",
  content: { type: "text", text },
});

const permission = (toolCallId: string, title: string): RequestPermissionRequest => ({
  sessionId: SESSION,
  toolCall: { toolCallId, title, kind: "execute", status: "pending", rawInput: { command: title } },
  options: [
    { optionId: "allow", name: "Allow", kind: "allow_once" },
    { optionId: "allow_always", name: "Always allow", kind: "allow_always" },
    { optionId: "reject", name: "Reject", kind: "reject_once" },
  ],
});

/** One field of each type the form language has; only the title is required, and the notes are left empty. */
const FORM: CreateElicitationRequest = {
  mode: "form",
  sessionId: SESSION,
  message: "How should the release go out?",
  requestedSchema: {
    type: "object",
    properties: {
      title: { type: "string", title: "Release title" },
      notes: { type: "string", title: "Notes" },
      percent: { type: "integer", title: "Rollout", minimum: 1, maximum: 100 },
      ratio: { type: "number", title: "Sampling ratio" },
      notify: {
        type: "array",
        title: "Notify",
        items: { type: "string", enum: ["oncall", "owners", "release"] },
      },
      dryRun: { type: "boolean", title: "Dry run" },
    },
    required: ["title"],
  },
};
const PAGE: CreateElicitationRequest = {
  mode: "url",
  sessionId: SESSION,
  elicitationId: "elic_42",
  url: "https://example.com/authorize?state=abc",
  message: "Sign in to the registry",
};
const BRANCH: CreateElicitationRequest = {
  mode: "form",
  sessionId: SESSION,
  message: "Which branch?",
  requestedSchema: { type: "object", properties: { branch: { type: "string", title: "Branch" } } },
};
/** The agent asks one thing in its turn, and ends the turn the way the answer calls for. */
const asks =
  (method: typeof PERMISSION | typeof ELICITATION, params: unknown, options?: object): NonNullable<Script["prompt"]> =>
  async (_ctx, at) => {
    await at.ask(method, params, options);
    const [answer] = at.got.answers.slice(-1) as [{ outcome?: { outcome?: string }; action?: string }];
    const stopped = answer?.outcome?.outcome === "cancelled" || answer?.action === "cancel";
    return { stopReason: stopped ? "cancelled" : "end_turn" };
  };
const idle = (at: Session) => until("the turn to end", () => at.chat.get().turn !== "running");

/* ── what the reader does, and what the agent then holds ── */

describe.each(SHELLS)("a real SDK agent and the mounted chat: %s", (shell) => {
  it("the handshake of docs/acp-chat.md: the agent received these capabilities and this session request", async () => {
    const at = await connect(shell);
    // on the wire: exactly what `acpClientCapabilities()` builds
    expect(at.sent("client", "initialize")).toEqual([
      {
        jsonrpc: "2.0",
        id: expect.anything(),
        method: "initialize",
        params: {
          protocolVersion: PROTOCOL_VERSION,
          clientCapabilities: { elicitation: { form: {}, url: {} }, session: { notices: {} } },
        },
      },
    ]);
    // in the agent's handler, where the SDK has written out what was left unsaid: no files, no terminals
    expect(at.got.initialize).toEqual([
      {
        protocolVersion: PROTOCOL_VERSION,
        clientCapabilities: {
          elicitation: { form: {}, url: {} },
          session: { notices: {} },
          fs: { readTextFile: false, writeTextFile: false },
          terminal: false,
          auth: { terminal: false },
        },
      },
    ]);
    expect(at.got.newSession).toEqual([{ cwd: "/work", mcpServers: [] }]);
    expect(at.chat.sessionId()).toBe(SESSION);
    // the agent's name from `initialize` is where the reader writes to it, and the composer is ready
    expect(at.box.placeholder).toContain("Test Agent");
    expect(textOf(at.action)).toBe("Send");
  });

  it("a prompt typed in the composer and sent: the agent received it as session/prompt", async () => {
    const at = await connect(shell, {
      prompt: async (ctx) => {
        await ctx.client.notify("session/update", update(says("On it.")));
        return { stopReason: "end_turn" };
      },
    });
    at.send("Retry the webhooks with backoff");
    await until("the prompt to reach the agent", () => at.got.prompts.length === 1);
    expect(at.got.prompts).toEqual([
      { sessionId: SESSION, prompt: [{ type: "text", text: "Retry the webhooks with backoff" }] },
    ]);
    expect(at.box.value).toBe("");
    await idle(at);
    // and what the agent said back is on the page
    expect(textOf($(at.el, '[role="region"]'))).toContain("On it.");
    expect(textOf(at.action)).toBe("Send");
    expect(at.sent("client", "session/prompt")).toHaveLength(1);
  });

  it.each([
    ["Allow", "allow"],
    ["Reject", "reject"],
  ])("a permission answered with a click on %s: the agent received that option, selected", async (name, optionId) => {
    const at = await connect(shell, { prompt: asks(PERMISSION, permission("call_1", "npm test")) });
    at.send("Run the tests");
    const card = await at.card("npm test");
    expect(at.got.answers).toEqual([]);
    const option = $(card, `[data-answer-option="${optionId}"]`);
    expect(textOf(option)).toBe(name);
    click(option);
    await until("the answer to reach the agent", () => at.got.answers.length === 1);
    // a rejecting option is a selected outcome too, never a cancellation
    expect(at.got.answers).toEqual([{ outcome: { outcome: "selected", optionId } }]);
    expect(at.reply(PERMISSION)).toMatchObject({ result: { outcome: { outcome: "selected", optionId } } });
    await idle(at);
    expect(at.cards()).toEqual([]);
    expect(at.got.cancels).toEqual([]);
  });

  it("a form sent with a mistake reaches nobody; corrected, the agent received typed values and no empty field", async () => {
    const at = await connect(shell, { prompt: asks(ELICITATION, FORM) });
    at.send("Ship it");
    const card = await at.card("How should the release go out?");
    const field = (n: number, more = "") => $<HTMLInputElement>(card, `[data-field="${n}"]${more}`);
    const submit = $<HTMLButtonElement>(card, 'button[type="submit"]');

    // the title is required and left empty, and the rollout is below its minimum
    type(field(2), "0");
    click(submit);
    await turn(12);
    expect([...card.querySelectorAll('[data-part="error"]')].map(textOf)).toHaveLength(2);
    expect(field(0).getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(field(0));
    // nothing went to the agent: its request is still waiting, and the client has written no answer
    expect(at.got.answers).toEqual([]);
    expect(at.reply(ELICITATION)).toBeUndefined();
    expect(at.cards()).toEqual([card]);

    type(field(0), "2.4.0");
    field(2).value = "";
    type(field(2), "25");
    type(field(3), "0.5");
    click(field(4, '[value="oncall"]'));
    click(field(4, '[value="release"]'));
    click(field(5));
    click(submit);
    await until("the answer to reach the agent", () => at.got.answers.length === 1);
    const [answer] = at.got.answers as [{ action: string; content: Record<string, unknown> }];
    // a number is a number, several choices are an array, a switch is a boolean, and the empty notes are left out
    expect(answer).toEqual({
      action: "accept",
      content: { title: "2.4.0", percent: 25, ratio: 0.5, notify: ["oncall", "release"], dryRun: true },
    });
    expect(Object.keys(answer.content)).not.toContain("notes");
    expect(at.reply(ELICITATION)).toMatchObject({ result: answer });
    await idle(at);
    expect(at.cards()).toEqual([]);
  });

  it("Skip on a form: the agent received decline, with no content", async () => {
    const at = await connect(shell, { prompt: asks(ELICITATION, FORM) });
    at.send("Ship it");
    const card = await at.card("How should the release go out?");
    type($<HTMLInputElement>(card, '[data-field="0"]'), "typed, then skipped");
    const skip = $(card, '[data-answer-action="decline"]');
    expect(textOf(skip)).toBe("Skip");
    click(skip);
    await until("the answer to reach the agent", () => at.got.answers.length === 1);
    expect(at.got.answers).toEqual([{ action: "decline" }]);
    expect(at.reply(ELICITATION)).toEqual({ jsonrpc: "2.0", id: expect.anything(), result: { action: "decline" } });
    await idle(at);
  });

  it("a page: the agent received accept only once Open was pressed, and its elicitation/complete ends the card", async () => {
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => (finish = resolve));
    const at = await connect(shell, {
      prompt: async (ctx, session) => {
        await session.ask(ELICITATION, PAGE);
        await gate;
        await ctx.client.notify("elicitation/complete", { elicitationId: "elic_42" });
        return { stopReason: "end_turn" };
      },
    });
    at.send("Publish");
    const card = await at.card("Sign in to the registry");
    await turn(6);
    // shown, and not answered: nothing was opened, and the agent has heard nothing
    expect(opened).not.toHaveBeenCalled();
    expect(at.got.answers).toEqual([]);
    expect(at.reply(ELICITATION)).toBeUndefined();

    const open = $(card, '[data-answer-action="accept"]');
    expect(textOf(open)).toBe("Open example.com in your browser");
    click(open);
    expect(opened.mock.calls).toEqual([[PAGE.url, "_blank", "noopener,noreferrer"]]);
    await until("the answer to reach the agent", () => at.got.answers.length === 1);
    expect(at.got.answers).toEqual([{ action: "accept" }]);
    // the page is open and the agent has not said it is finished: the card waits, and not on the reader
    const waiting = $(at.el, '[data-question][data-outcome="awaiting"]');
    expect(textOf(waiting)).toContain("Waiting for the page");
    expect(at.cards()).toEqual([]);
    expect(at.chat.get().turn).toBe("running");

    finish();
    await idle(at);
    await until("the card to end", () => at.el.querySelector('[data-question][data-outcome="answered"]') !== null);
    expect(at.sent("agent", "elicitation/complete")).toEqual([
      { jsonrpc: "2.0", method: "elicitation/complete", params: { elicitationId: "elic_42" } },
    ]);
    expect(at.el.querySelector('[data-question][data-outcome="awaiting"]')).toBeNull();
    expect(opened).toHaveBeenCalledTimes(1);
    expect(at.got.answers).toHaveLength(1);
  });

  it("Stop with two questions open: the agent received session/cancel, and both requests cancelled", async () => {
    const at = await connect(shell, {
      prompt: async (_ctx, session) => {
        await Promise.all([
          session.ask(PERMISSION, permission("call_1", "npm test")),
          session.ask(ELICITATION, BRANCH),
        ]);
        return { stopReason: "cancelled" };
      },
    });
    at.send("Run the tests");
    await at.card("npm test");
    await at.card("Which branch?");
    expect(textOf(at.action)).toBe("Stop");
    click(at.action);
    await idle(at);
    expect(at.got.cancels).toEqual([{ sessionId: SESSION }]);
    expect(at.got.answers).toHaveLength(2);
    expect(at.got.answers).toContainEqual({ outcome: { outcome: "cancelled" } });
    expect(at.got.answers).toContainEqual({ action: "cancel" });
    expect(at.reply(PERMISSION)).toMatchObject({ result: { outcome: { outcome: "cancelled" } } });
    expect(at.reply(ELICITATION)).toMatchObject({ result: { action: "cancel" } });
    expect(at.sent("client", "session/cancel")).toEqual([
      { jsonrpc: "2.0", method: "session/cancel", params: { sessionId: SESSION } },
    ]);
    // both cards ended as cancelled, nothing is left to press on them, and the composer sends again
    expect(at.cards()).toEqual([]);
    expect(at.el.querySelectorAll('[data-question][data-outcome="cancelled"]')).toHaveLength(2);
    expect(at.el.querySelectorAll("[data-question] button")).toHaveLength(0);
    expect(textOf(at.action)).toBe("Send");
  });

  it("the agent cancels its own request ($/cancel_request): the card ends as withdrawn, the request cancelled", async () => {
    const abort = new AbortController();
    const at = await connect(shell, {
      prompt: asks(PERMISSION, permission("call_1", "npm test"), { cancellationSignal: abort.signal }),
    });
    at.send("Run the tests");
    const card = await at.card("npm test");
    const id = card.dataset.question!;
    const allow = $(card, '[data-answer-option="allow"]');
    abort.abort();
    await until("the answer to reach the agent", () => at.got.answers.length === 1);
    expect(at.sent("agent", "$/cancel_request")).toEqual([
      { jsonrpc: "2.0", method: "$/cancel_request", params: { requestId: expect.anything() } },
    ]);
    // the reader chose nothing: the agent received cancelled, never an option
    expect(at.got.answers).toEqual([{ outcome: { outcome: "cancelled" } }]);
    await until("the card to end", () => at.cards().length === 0);
    expect($(at.el, `[data-question="${id}"]`).dataset.outcome).toBe("withdrawn");
    expect(at.el.querySelectorAll(`[data-question="${id}"] button`)).toHaveLength(0);
    // a press that was already on its way to the button that is gone changes nothing
    click(allow);
    await turn(6);
    expect(at.got.answers).toHaveLength(1);
    expect(questions(at.chat)[0]).toMatchObject({ id, outcome: "withdrawn" });
    expect(at.got.cancels).toEqual([]);
  });

  it("the connection closes with a question open: the card ends, the agent receives no answer, the page says why", async () => {
    const at = await connect(shell, { prompt: asks(PERMISSION, permission("call_1", "npm test")) });
    at.send("Run the tests");
    const card = await at.card("npm test");
    const id = card.dataset.question!;
    const allow = $(card, '[data-answer-option="allow"]');
    const before = at.frames.length;
    at.cut();
    await until("the chat to hear of it", () => at.chat.get().turn === "failed");
    await until("the card to end", () => at.cards().length === 0);
    // the agent's request ended with the connection, and nothing was written after it went
    await until("the agent's request to end", () => at.got.answers.length === 1);
    expect(at.got.answers).toEqual([["rejected", undefined]]);
    expect(at.frames.slice(before).filter((f) => f.from === "client")).toEqual([]);
    expect(at.reply(PERMISSION)).toBeUndefined();
    expect($(at.el, `[data-question="${id}"]`).dataset.outcome).toBe("withdrawn");
    expect(textOf($(at.el, '[role="region"]'))).toContain("Connection lost");
    // the card is gone from under the pointer: a press changes nothing, and nothing is sent
    click(allow);
    await turn(6);
    expect(questions(at.chat)[0]).toMatchObject({ id, outcome: "withdrawn" });
    expect(at.frames.slice(before).filter((f) => f.from === "client")).toEqual([]);
    expect(textOf(at.action)).toBe("Send");
  });

  it.each([
    [
      "a config option",
      {
        configOptions: [
          {
            id: "mode",
            name: "Mode",
            category: "mode" as const,
            type: "select" as const,
            currentValue: "ask",
            options: [
              { value: "ask", name: "Ask first" },
              { value: "code", name: "Write code" },
            ],
          },
        ],
      },
      { setConfigOption: [{ sessionId: SESSION, configId: "mode", value: "code" }], setMode: [] },
    ],
    [
      "the session's older modes",
      {
        modes: {
          currentModeId: "ask",
          availableModes: [
            { id: "ask", name: "Ask first" },
            { id: "code", name: "Write code" },
          ],
        },
      },
      { setConfigOption: [], setMode: [{ sessionId: SESSION, modeId: "code" }] },
    ],
  ])("a mode picked in the header menu (%s): the agent received the request for it", async (_name, session, sent) => {
    const at = await connect(shell, { session });
    const mode = $(at.el, "[role=group][aria-label=Mode]");
    const trigger = $(mode, "button[aria-haspopup=menu]");
    expect(textOf(trigger)).toBe("Ask first");
    click(trigger);
    click($(mode, "[role=menu] [data-id=code]"));
    await until("the request to reach the agent", () => at.got.setConfigOption.length + at.got.setMode.length === 1);
    expect({ setConfigOption: at.got.setConfigOption, setMode: at.got.setMode }).toEqual(sent);
    frame();
    expect(textOf(trigger)).toBe("Write code");
  });

  it("what this client does not offer is refused by name, and the chat is as it was", async () => {
    const at = await connect(shell, {
      prompt: async (ctx) => {
        await ctx.client.notify("session/update", update(says("Still here.")));
        return { stopReason: "end_turn" };
      },
    });
    const before = at.chat.get();
    // none of these was advertised in `initialize`: an agent that asks all the same is told so, each time
    const asked: [string, unknown][] = [
      ["fs/read_text_file", { sessionId: SESSION, path: "/work/a.ts" }],
      ["fs/write_text_file", { sessionId: SESSION, path: "/work/a.ts", content: "x" }],
      ["terminal/create", { sessionId: SESSION, command: "ls" }],
      ["terminal/output", { sessionId: SESSION, terminalId: "term_1" }],
      ["terminal/wait_for_exit", { sessionId: SESSION, terminalId: "term_1" }],
      ["terminal/kill", { sessionId: SESSION, terminalId: "term_1" }],
      ["terminal/release", { sessionId: SESSION, terminalId: "term_1" }],
      ["_example.com/anything", { any: "thing" }],
    ];
    const refused: [string, unknown][] = [];
    for (const [method, params] of asked)
      void at.agent.request<unknown>(method, params).then(
        () => refused.push([method, "answered"]),
        (error: Partial<RequestError>) => refused.push([method, error.code]),
      );
    await until("every request to be answered", () => refused.length === asked.length);
    // -32601: method not found
    expect(new Map(refused)).toEqual(new Map(asked.map(([method]) => [method, -32601])));
    expect(at.frames.filter((f) => f.from === "client" && f.error !== undefined).map((f) => f.error?.code)).toEqual(
      asked.map(() => -32601),
    );
    // notifications it has no use for are dropped without a word
    await at.agent.notify<unknown>("auth/status_update", { state: "unauthenticated" });
    await at.agent.notify<unknown>("_example.com/progress", { percent: 40 });
    await turn(12);
    expect(at.chat.get()).toBe(before);
    expect(at.cards()).toEqual([]);
    // and the connection goes on: the next turn runs
    at.send("Are you there?");
    await until("the prompt to reach the agent", () => at.got.prompts.length === 1);
    await idle(at);
    expect(textOf($(at.el, '[role="region"]'))).toContain("Still here.");
  });
});
