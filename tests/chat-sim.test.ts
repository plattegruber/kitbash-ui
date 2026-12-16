// @vitest-environment node
// The scripted agent behind the chat on the docs pages (src/docs/chat-sim.ts and chat-sim.json). The script is
// documentation of the wire format, so every message in it is checked against the SDK's own validators; the agent is
// what the end-to-end script trusts, so its behaviour is pinned here: it waits at each question, takes the branch the
// answer chose, stops the way an agent stops, and leaves nothing behind. Time is handed in: no test waits.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ChatFormAsk, ChatItem, ChatNotice, ChatQuestion } from "../src/core/chat/chat-model";
import { readSchemaValues } from "../src/core/ui/schema-fields";
import { CHAT_WIRING } from "../src/docs/chat-samples";
import {
  CHAT_SIM_SCRIPT,
  createChatSim,
  type ChatSim,
  type ChatSimFrame,
  type ChatSimStep,
  type ChatSimTimer,
} from "../src/docs/chat-sim";

const SESSION = CHAT_SIM_SCRIPT.session.sessionId;

/** A clock the test turns by hand: pauses run when asked to, in the order they are due. */
function clock() {
  let now = 0;
  let seq = 0;
  const due = new Map<number, { at: number; fn: () => void }>();
  const timer: ChatSimTimer = {
    set: (fn, ms) => {
      due.set(++seq, { at: now + ms, fn });
      return seq;
    },
    clear: (handle) => void due.delete(handle as number),
  };
  /** Lets every promise that is ready run. */
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  /** Runs pauses, earliest first, until `done()` holds or none is left. Returns whether it held. */
  const run = async (done: () => boolean = () => false): Promise<boolean> => {
    for (let guard = 0; guard < 10_000; guard++) {
      await settle();
      if (done()) return true;
      const next = [...due].sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!next) return done();
      due.delete(next[0]);
      now = Math.max(now, next[1].at);
      next[1].fn();
    }
    throw new Error("the script did not come to rest");
  };
  return { timer, run, settle, pending: () => due.size, now: () => now };
}

const questions = (sim: ChatSim) =>
  sim.chat.get().items.filter((item): item is ChatQuestion => item.kind === "question");
const open = (sim: ChatSim) => questions(sim).filter((question) => question.outcome === undefined);
const notices = (sim: ChatSim) => sim.chat.get().items.filter((item): item is ChatNotice => item.kind === "notice");
const said = (item: ChatItem): string =>
  item.kind === "message" ? item.parts.map((part) => (part.type === "text" ? part.text : "")).join("") : "";
const responses = (sim: ChatSim): ChatSimFrame[] => sim.received.get().filter((frame) => frame.kind === "response");

function start(pace = 1) {
  const time = clock();
  const sim = createChatSim({ timer: time.timer, pace });
  const done = sim.restart();
  let ended = false;
  void done.then(() => (ended = true));
  /** Plays until a question is open (or the turn has ended) and returns that question. */
  const toQuestion = async (): Promise<ChatQuestion> => {
    await time.run(() => open(sim).length > 0 || ended);
    const [question] = open(sim);
    if (!question) throw new Error("the turn ended without another question");
    return question;
  };
  const toEnd = async (): Promise<void> => {
    await time.run(() => ended);
    expect(ended, "the turn ended").toBe(true);
  };
  return { sim, time, done, toQuestion, toEnd, ended: () => ended };
}

/** What a reader would fill in: Other for the first question, two events, five attempts. */
const FILLED = {
  question_0: { value: "", other: "Fibonacci, capped at 10 min", otherChosen: true },
  question_1: { value: ["run.failed", "order.created"] },
  attempts: { value: "5" },
};
const CONTENT = {
  question_0_custom: "Fibonacci, capped at 10 min",
  question_1: ["order.created", "run.failed"],
  attempts: 5,
};
function fill(sim: ChatSim, question: ChatQuestion, raw: Parameters<typeof readSchemaValues>[1] = FILLED) {
  const read = readSchemaValues((question.ask as ChatFormAsk).fields, raw);
  expect(read.errors).toEqual({});
  expect(sim.chat.answer(question.id, { type: "form", values: read.values })).toBe(true);
}

/* ── the script is the protocol ── */

describe("chat-sim.json: every message is one the protocol has", () => {
  // The validators are not part of the SDK's public entry points: they are read from where the package keeps them.
  const ZOD = "../node_modules/@agentclientprotocol/sdk/dist/v1/schema/zod.gen.js";
  interface Validator {
    safeParse: (value: unknown) => { success: boolean; data?: unknown; error?: unknown };
  }
  const load = async () => (await import(/* @vite-ignore */ ZOD)) as Record<string, Validator>;
  /** The validator of each kind of step. They forgive a field they cannot read by dropping it, so what comes out is compared with what went in. */
  const STEP: Record<string, [validator: string, of: (step: ChatSimStep) => unknown]> = {
    "session/update": ["zSessionNotification", (step) => step.params],
    "session/request_permission": ["zRequestPermissionRequest", (step) => step.params],
    "elicitation/create": ["zCreateElicitationRequest", (step) => step.params],
    "elicitation/complete": ["zCompleteElicitationNotification", (step) => step.params],
    "session/prompt": ["zPromptResponse", (step) => step.result],
  };
  const steps = [...CHAT_SIM_SCRIPT.turn, ...CHAT_SIM_SCRIPT.reply];

  it("each step passes the SDK's validator for its method, with nothing dropped", async () => {
    const z = await load();
    expect(steps.length).toBeGreaterThan(60);
    steps.forEach((step, index) => {
      const at = `step ${index} (${step.method})`;
      expect(Object.keys(STEP), at).toContain(step.method);
      const [validator, of] = STEP[step.method];
      const value = of(step);
      expect(value, at).toBeDefined();
      const parsed = z[validator].safeParse(value);
      expect(parsed.success, `${at}: ${String(parsed.error)}`).toBe(true);
      expect(parsed.data, at).toMatchObject(value as object);
    });
  });

  it("so do the session, the agent's introduction and the opening prompt", async () => {
    const z = await load();
    const parts: [string, unknown][] = [
      ["zInitializeResponse", CHAT_SIM_SCRIPT.initialize],
      ["zNewSessionResponse", CHAT_SIM_SCRIPT.session],
      ["zPromptRequest", CHAT_SIM_SCRIPT.prompt.params],
    ];
    for (const [validator, value] of parts) {
      const parsed = z[validator].safeParse(value);
      expect(parsed.success, `${validator}: ${String(parsed.error)}`).toBe(true);
      expect(parsed.data, validator).toMatchObject(value as object);
    }
    expect(CHAT_SIM_SCRIPT.prompt.method).toBe("session/prompt");
  });

  it("the comparison does catch a misspelt word (the validators alone would let it through)", async () => {
    const z = await load();
    const tool = steps.find(
      (step) => (step.params as { update?: { sessionUpdate?: string } }).update?.sessionUpdate === "tool_call",
    )!;
    const broken = JSON.parse(JSON.stringify(tool.params)) as { update: { status: string } };
    broken.update.status = "queued";
    const parsed = z.zSessionNotification.safeParse(broken);
    expect(parsed.success).toBe(true);
    expect(() => expect(parsed.data).toMatchObject(broken)).toThrow();
    // and a variant the protocol does not have is refused outright
    expect(
      z.zSessionNotification.safeParse({ sessionId: SESSION, update: { sessionUpdate: "hologram" } }).success,
    ).toBe(false);
  });

  it("the session shows what the brief names: every kind of update, question and ending", () => {
    const variants = new Set(
      steps
        .filter((step) => step.method === "session/update")
        .map((step) => (step.params as { update: { sessionUpdate: string } }).update.sessionUpdate),
    );
    expect([...variants].sort()).toEqual([
      "agent_message_chunk",
      "agent_thought_chunk",
      "available_commands_update",
      "current_mode_update",
      "plan",
      "session_info_update",
      "tool_call",
      "tool_call_update",
      "usage_update",
    ]);
    const asked = steps.filter((step) => step.as !== undefined).map((step) => [step.as, step.method]);
    expect(asked).toEqual([
      ["ask", "elicitation/create"],
      ["edit", "session/request_permission"],
      ["page", "elicitation/create"],
    ]);
    const statuses = steps
      .map((step) => (step.params as { update?: { sessionUpdate?: string; status?: string } } | undefined)?.update)
      .filter((update) => update?.sessionUpdate === "tool_call_update")
      .map((update) => update?.status);
    expect(new Set(statuses)).toEqual(new Set(["in_progress", "completed", "failed"]));
    // every name a `when` asks about is a question asked earlier in the same list
    for (const list of [CHAT_SIM_SCRIPT.turn, CHAT_SIM_SCRIPT.reply]) {
      const known = new Set<string>();
      for (const step of list) {
        for (const name of Object.keys(step.when ?? {})) expect(known.has(name), `when: ${name}`).toBe(true);
        if (step.as !== undefined) known.add(step.as);
      }
      expect(list.at(-1)).toMatchObject({ method: "session/prompt", result: { stopReason: "end_turn" } });
    }
    // every message for a session is for this one
    for (const step of steps) {
      const params = step.params as { sessionId?: string } | undefined;
      if (params && "sessionId" in params) expect(params.sessionId).toBe(SESSION);
    }
  });

  it("the form is Claude's AskUserQuestion shape: a choice and a multiple choice, each with its `_custom` companion", () => {
    const form = CHAT_SIM_SCRIPT.turn.find((step) => step.as === "ask")!.params as {
      toolCallId: string;
      requestedSchema: {
        properties: Record<string, { type: string; oneOf?: unknown[]; items?: unknown }>;
        required: string[];
      };
    };
    expect(Object.keys(form.requestedSchema.properties)).toEqual([
      "question_0",
      "question_0_custom",
      "question_1",
      "question_1_custom",
      "attempts",
    ]);
    expect(form.requestedSchema.properties.question_0.oneOf).toHaveLength(3);
    expect(form.requestedSchema.properties.question_1.type).toBe("array");
    // the one field that is not Claude's: without something required, an empty form would be a valid answer
    expect(form.requestedSchema.required).toEqual(["attempts"]);
    // the tool call the question names was announced before it
    const before = CHAT_SIM_SCRIPT.turn.slice(
      0,
      CHAT_SIM_SCRIPT.turn.findIndex((step) => step.as === "ask"),
    );
    expect(
      before.some(
        (step) => (step.params as { update?: { toolCallId?: string } }).update?.toolCallId === form.toolCallId,
      ),
    ).toBe(true);
  });
});

/* ── the agent ── */

describe("createChatSim: the session plays", () => {
  it("nothing happens before restart; then it runs to the first question and waits there", async () => {
    const time = clock();
    const sim = createChatSim({ timer: time.timer });
    await time.run();
    expect(sim.chat.get().items).toEqual([]);
    expect(time.pending()).toBe(0);

    void sim.restart();
    expect(sim.chat.get()).toMatchObject({ turn: "running", agent: { name: "Build agent" } });
    expect(sim.chat.get().options.map((option) => [option.id, option.value])).toEqual([
      ["mode", "default"],
      ["model", "sonnet"],
    ]);
    // the opening prompt went out the way a typed one does
    expect(sim.received.get()).toEqual([
      { kind: "request", method: "session/prompt", body: CHAT_SIM_SCRIPT.prompt.params },
    ]);

    await time.run(() => open(sim).length === 1);
    const state = sim.chat.get();
    expect(state.items.map((item) => item.kind)).toEqual([
      "message",
      "thought",
      "message",
      "tool",
      "message",
      "tool",
      "question",
    ]);
    expect(said(state.items[0])).toBe(CHAT_SIM_SCRIPT.prompt.params.prompt[0].text);
    expect(said(state.items[2])).toBe("I'll read the sender first, then change how it retries.");
    expect(state.title).toBe("Retry webhooks with backoff");
    expect(state.usage).toEqual({ used: 18200, size: 200000 });
    expect(state.commands.map((command) => command.name)).toEqual(["compact", "review"]);
    expect(state.plan?.map((entry) => entry.status)).toEqual(["done", "running", "queued", "queued"]);
    expect(open(sim)[0]).toMatchObject({ title: "Please answer the following questions.", status: "blocked" });
    // it waits: no pause is running while the reader decides, however long the clock is turned
    expect(time.pending()).toBe(0);
    await time.run();
    expect(open(sim)).toHaveLength(1);
    expect(state.turn).toBe("running");
  });

  it("with each question answered it reaches the end, and the agent received exactly those answers", async () => {
    const { sim, time, toQuestion, toEnd } = start();

    const form = await toQuestion();
    expect((form.ask as ChatFormAsk).fields.map((field) => [field.key, field.type, field.required])).toEqual([
      ["question_0", "select", false],
      ["question_1", "multiselect", false],
      ["attempts", "number", true],
    ]);
    fill(sim, form);

    const permission = await toQuestion();
    expect(permission).toMatchObject({ title: "Edit src/webhooks/send.ts", ask: { type: "options" } });
    expect(permission.ask.type === "options" && permission.ask.options.map((option) => option.id)).toEqual([
      "allow-once",
      "allow-with-updates",
      "reject",
    ]);
    sim.chat.answer(permission.id, { type: "option", optionId: "allow-once" });

    const page = await toQuestion();
    expect(page.ask).toMatchObject({ type: "url", host: "example.com" });
    sim.chat.answer(page.id, { type: "accept" });
    await time.settle();
    expect(questions(sim).at(-1)).toMatchObject({ outcome: "awaiting" });

    await toEnd();
    expect(responses(sim)).toEqual([
      { kind: "response", method: "elicitation/create", body: { action: "accept", content: CONTENT } },
      {
        kind: "response",
        method: "session/request_permission",
        body: { outcome: { outcome: "selected", optionId: "allow-once" } },
      },
      { kind: "response", method: "elicitation/create", body: { action: "accept" } },
    ]);
    const state = sim.chat.get();
    expect(state).toMatchObject({ turn: "idle", turns: [], usage: { used: 31400, size: 200000 } });
    expect(state.plan?.map((entry) => entry.status)).toEqual(["done", "done", "done", "done"]);
    expect(questions(sim).map((question) => question.outcome)).toEqual(["answered", "answered", "answered"]);
    expect(questions(sim).at(-1)?.answerLabel).toBe("The page reported it is finished");
    const tools = state.items.filter((item) => item.kind === "tool");
    expect(tools.map((tool) => [tool.title, tool.status])).toEqual([
      ["Read src/webhooks/send.ts", "done"],
      ["Asking for your input", "done"],
      ["Edit src/webhooks/send.ts", "done"],
      ["npm test -- webhooks", "failed"],
      ["deliveries: last_failed", "done"],
    ]);
    expect(tools[2].content[0]).toMatchObject({ type: "diff", path: "/work/hooks/src/webhooks/send.ts" });
    expect(said(state.items.at(-1)!)).toContain("Shall I rewrite that test for the new schedule?");
    expect(state.options[0]).toMatchObject({ id: "mode", value: "default" });
    expect(notices(sim)).toEqual([]);
    expect(time.pending()).toBe(0);
  });

  it("the answers choose what happens next: skip, allow always, not now", async () => {
    const { sim, toQuestion, toEnd } = start();
    const form = await toQuestion();
    sim.chat.answer(form.id, { type: "decline" });
    const permission = await toQuestion();
    expect(sim.chat.get().items.map(said)).toContain(
      "No answer, so I'll use exponential backoff with jitter and five attempts, for every event.",
    );
    sim.chat.answer(permission.id, { type: "option", optionId: "allow-with-updates" });
    const page = await toQuestion();
    // "allow all edits during this session" is a mode, and the agent says so
    expect(sim.chat.get().options[0]).toMatchObject({ id: "mode", value: "acceptEdits" });
    sim.chat.answer(page.id, { type: "decline" });
    await toEnd();
    expect(responses(sim).map((frame) => frame.body)).toEqual([
      { action: "decline" },
      { outcome: { outcome: "selected", optionId: "allow-with-updates" } },
      { action: "decline" },
    ]);
    const texts = sim.chat.get().items.map(said);
    expect(texts).toContain("Without the log I'll go by the code alone.");
    expect(
      sim.chat
        .get()
        .items.filter((item) => item.kind === "tool")
        .map((tool) => tool.title),
    ).not.toContain("deliveries: last_failed");
    expect(sim.chat.get().turn).toBe("idle");
  });

  it("a rejected edit fails its tool and ends the turn there", async () => {
    const { sim, toQuestion, toEnd } = start();
    fill(sim, await toQuestion());
    const permission = await toQuestion();
    sim.chat.answer(permission.id, { type: "option", optionId: "reject" });
    await toEnd();
    expect(responses(sim).at(-1)?.body).toEqual({ outcome: { outcome: "selected", optionId: "reject" } });
    const tools = sim.chat.get().items.filter((item) => item.kind === "tool");
    expect(tools.at(-1)).toMatchObject({ title: "Edit src/webhooks/send.ts", status: "failed" });
    expect(said(sim.chat.get().items.at(-1)!)).toBe(
      "Understood: `send.ts` stays as it is. Tell me what you would like changed instead.",
    );
    expect(questions(sim)).toHaveLength(2);
    expect(sim.chat.get().turn).toBe("idle");
  });

  it("a second prompt gets the script's reply, and each later one too", async () => {
    const { sim, time, toQuestion, toEnd } = start();
    sim.chat.answer((await toQuestion()).id, { type: "decline" });
    sim.chat.answer((await toQuestion()).id, { type: "option", optionId: "reject" });
    await toEnd();
    const before = sim.chat.get().items.length;

    for (const text of ["Yes, rewrite it.", "And again?"]) {
      let ended = false;
      void sim.link.send(text).then(() => (ended = true));
      expect(sim.chat.get().turn).toBe("running");
      await time.run(() => ended);
      expect(sim.chat.get().turn).toBe("idle");
      const [prompt, reply] = sim.chat.get().items.slice(-2);
      expect(said(prompt)).toBe(text);
      expect(said(reply)).toBe(
        "This agent is a script: the session above is all it knows, so it cannot act on that. Press Replay to run it again.",
      );
    }
    expect(sim.chat.get().items).toHaveLength(before + 4);
    expect(sim.received.get().filter((frame) => frame.method === "session/prompt")).toHaveLength(3);
    expect(time.pending()).toBe(0);
  });

  it("an option set in the header reaches the agent and comes back as the agent's own list", async () => {
    const { sim, time, toQuestion } = start();
    await toQuestion();
    const changed = sim.link.setOption("model", "haiku");
    await time.settle();
    await changed;
    expect(sim.received.get().at(-1)).toEqual({
      kind: "request",
      method: "session/set_config_option",
      body: { sessionId: SESSION, configId: "model", value: "haiku" },
    });
    expect(sim.chat.get().options.map((option) => [option.id, option.value])).toEqual([
      ["mode", "default"],
      ["model", "haiku"],
    ]);
    await sim.link.setOption("mode", "plan");
    expect(sim.chat.get().options[0]).toMatchObject({ id: "mode", value: "plan" });
    expect(notices(sim)).toEqual([]);
  });

  it("the agent's own list follows the mode it announced: changing the model later does not put the old mode back", async () => {
    const { sim, toQuestion } = start();
    sim.chat.answer((await toQuestion()).id, { type: "decline" });
    sim.chat.answer((await toQuestion()).id, { type: "option", optionId: "allow-with-updates" });
    await toQuestion();
    expect(sim.chat.get().options[0]).toMatchObject({ id: "mode", value: "acceptEdits" });
    await sim.link.setOption("model", "opus");
    expect(sim.chat.get().options.map((option) => [option.id, option.value])).toEqual([
      ["mode", "acceptEdits"],
      ["model", "opus"],
    ]);
    expect(notices(sim)).toEqual([]);
  });
});

describe("createChatSim: Stop", () => {
  const CANCELLED: Record<string, unknown> = {
    "session/request_permission": { outcome: { outcome: "cancelled" } },
    "elicitation/create": { action: "cancel" },
  };
  const ANSWERS: ((sim: ChatSim, question: ChatQuestion) => void)[] = [
    (sim, question) => fill(sim, question),
    (sim, question) => void sim.chat.answer(question.id, { type: "option", optionId: "allow-once" }),
  ];

  it.each([
    [0, "the form", "elicitation/create"],
    [1, "the permission", "session/request_permission"],
    [2, "the page", "elicitation/create"],
  ])(
    "at question %i (%s): it comes back cancelled, the agent is told, and the turn ends cancelled",
    async (index, _name, method) => {
      const { sim, time, toQuestion, toEnd } = start();
      for (let i = 0; i < index; i++) ANSWERS[i](sim, await toQuestion());
      const question = await toQuestion();
      const before = sim.received.get().length;

      sim.link.stop();
      expect(open(sim), "the card closes at once").toEqual([]);
      await toEnd();

      const after = sim.received.get().slice(before);
      expect(after).toContainEqual({ kind: "notification", method: "session/cancel", body: { sessionId: SESSION } });
      expect(after).toContainEqual({ kind: "response", method, body: CANCELLED[method] });
      expect(after).toHaveLength(2);
      expect(questions(sim).find((item) => item.id === question.id)).toMatchObject({
        outcome: "cancelled",
        status: "idle",
      });
      expect(sim.chat.get()).toMatchObject({ turn: "idle", turns: [] });
      expect(notices(sim).at(-1)).toMatchObject({ title: "Stopped", reason: "cancelled" });
      // nothing is running, nothing is left to run, and no later step of the script arrives
      expect(
        sim.chat
          .get()
          .items.filter((item) => item.kind === "tool")
          .map((tool) => tool.status),
      ).not.toContain("running");
      expect(time.pending()).toBe(0);
      const rest = sim.chat.get();
      await time.run();
      expect(sim.chat.get()).toBe(rest);
    },
  );

  it("while the agent is writing: the pause is cut short and the turn ends cancelled", async () => {
    const { sim, time, toEnd } = start();
    await time.run(() => sim.chat.get().items.length === 3);
    expect(time.pending()).toBe(1);
    sim.link.stop();
    expect(time.pending(), "no timer is left behind by Stop").toBe(0);
    await toEnd();
    expect(sim.chat.get()).toMatchObject({ turn: "idle", turns: [] });
    expect(notices(sim).at(-1)).toMatchObject({ reason: "cancelled" });
    expect(open(sim)).toEqual([]);
    // and the reader can go on: the next prompt is the script's reply
    let ended = false;
    void sim.link.send("Carry on").then(() => (ended = true));
    await time.run(() => ended);
    expect(said(sim.chat.get().items.at(-1)!)).toContain("This agent is a script");
  });

  it("a question cancelled without session/cancel (the store's own stop) ends the turn all the same", async () => {
    const { sim, time, toQuestion, toEnd } = start();
    fill(sim, await toQuestion());
    await toQuestion();
    sim.chat.stop();
    await toEnd();
    expect(sim.received.get().map((frame) => frame.method)).not.toContain("session/cancel");
    expect(sim.chat.get().turn).toBe("idle");
    expect(notices(sim).at(-1)).toMatchObject({ reason: "cancelled" });
    expect(time.pending()).toBe(0);
  });

  it("with the page opened and not yet finished: the card keeps waiting and no completion arrives", async () => {
    const { sim, time, toQuestion, toEnd } = start();
    ANSWERS[0](sim, await toQuestion());
    ANSWERS[1](sim, await toQuestion());
    const page = await toQuestion();
    sim.chat.answer(page.id, { type: "accept" });
    await time.settle();
    expect(time.pending(), "the agent waits for the page").toBe(1);
    sim.link.stop();
    await toEnd();
    await time.run();
    expect(questions(sim).at(-1)).toMatchObject({ id: page.id, outcome: "awaiting" });
    expect(time.pending()).toBe(0);
  });
});

describe("createChatSim: starting over", () => {
  it("restart with a question open: the old session is gone, the new one plays from the top", async () => {
    const { sim, time, done, toQuestion } = start();
    fill(sim, await toQuestion());
    const permission = await toQuestion();
    const seen = sim.received.get();

    let ended = false;
    void sim.restart().then(() => (ended = true));
    // the old turn's promise settles: nothing waits on a session that is over
    await done;
    expect(sim.received.get()).not.toBe(seen);
    expect(sim.received.get().map((frame) => frame.method)).toEqual(["session/prompt"]);
    expect(sim.chat.answer(permission.id, { type: "option", optionId: "allow-once" })).toBe(false);
    expect(open(sim)).toEqual([]);
    expect(time.pending(), "only the new session's pause").toBeLessThanOrEqual(1);

    await time.run(() => open(sim).length === 1);
    expect(open(sim)[0].title).toBe("Please answer the following questions.");
    expect(sim.chat.get().items.filter((item) => item.kind === "message" && item.from === "user")).toHaveLength(1);
    expect(sim.chat.get().items.map((item) => item.kind)).toEqual([
      "message",
      "thought",
      "message",
      "tool",
      "message",
      "tool",
      "question",
    ]);
    // the old turn left no answer of its own in the new session's record
    expect(responses(sim)).toEqual([]);
    expect(ended).toBe(false);
    expect(time.pending()).toBe(0);
  });

  it("restart while the agent is writing leaves no timer of the old session", async () => {
    const { sim, time } = start();
    await time.run(() => sim.chat.get().items.length === 2);
    expect(time.pending()).toBe(1);
    void sim.restart();
    await time.settle();
    expect(time.pending()).toBe(1);
    await time.run(() => open(sim).length === 1);
    // one user message, one thought: nothing of the first run was written twice
    expect(sim.chat.get().items.filter((item) => item.kind === "thought")).toHaveLength(1);
    expect(time.pending()).toBe(0);
  });

  it("dispose leaves nothing: no timer, no question, an empty chat, every promise settled", async () => {
    const { sim, time, done } = start();
    await time.run(() => sim.chat.get().items.length === 3);
    expect(time.pending()).toBe(1);
    sim.dispose();
    expect(time.pending()).toBe(0);
    await done;
    expect(sim.chat.get()).toMatchObject({ items: [], turn: "idle", turns: [], plan: null, options: [] });
    expect(sim.received.get()).toEqual([]);

    const again = start();
    await again.toQuestion();
    again.sim.dispose();
    await again.done;
    expect(open(again.sim)).toEqual([]);
    expect(again.sim.chat.get().items).toEqual([]);
    expect(again.time.pending()).toBe(0);
    // a disposed agent can be started again
    void again.sim.restart();
    await again.time.run(() => open(again.sim).length === 1);
    expect(again.sim.chat.get().turn).toBe("running");
  });

  it("listeners hear of each thing the agent received, and of the record being cleared", async () => {
    const { sim, toQuestion } = start();
    const heard: number[] = [];
    const off = sim.received.subscribe((frames) => heard.push(frames.length));
    const question = await toQuestion();
    sim.chat.answer(question.id, { type: "decline" });
    await toQuestion();
    expect(heard).toEqual([2]);
    sim.dispose();
    expect(heard).toEqual([2, 0]);
    off();
    void sim.restart();
    expect(heard).toEqual([2, 0]);
  });
});

describe("createChatSim: time", () => {
  it("pace scales every pause, and 0 means none of them waits", async () => {
    const slow = start(1);
    await slow.toQuestion();
    const fast = start(0.25);
    await fast.toQuestion();
    const none = start(0);
    await none.toQuestion();
    expect(slow.time.now()).toBeGreaterThan(4000);
    expect(fast.time.now()).toBeCloseTo(slow.time.now() / 4, 5);
    expect(none.time.now()).toBe(0);
  });

  it("on the real clock, at pace 0, the first question is there in well under a second", async () => {
    const sim = createChatSim({ pace: 0 });
    const started = Date.now();
    void sim.restart();
    await new Promise<void>((resolve) => {
      const off = sim.chat.subscribe(() => {
        if (open(sim).length === 0) return;
        off();
        resolve();
      });
    });
    expect(Date.now() - started).toBeLessThan(1000);
    sim.dispose();
    expect(sim.chat.get().items).toEqual([]);
  });
});

/* ── the wiring sample ── */

describe("the wiring sample on the docs pages", () => {
  it("is the example of docs/acp-chat.md, word for word", () => {
    const readme = readFileSync(new URL("../docs/acp-chat.md", import.meta.url), "utf8");
    expect(readme).toContain("```ts\n" + CHAT_WIRING + "\n```");
  });
});
