// chatActivity: what an agent is doing right now, read from a chat's state, ready for a critter's pose.
import { describe, expect, it } from "vitest";
import { chatActivity } from "../src/core/chat/chat-activity";
import { chatSummary } from "../src/core/chat/chat-summary";
import {
  appendChunk,
  createChatState,
  endTurn,
  openQuestion,
  setPlan,
  startTurn,
  upsertTool,
  type ChatState,
} from "../src/core/chat/chat-model";
import { critterPose } from "../src/core/critter/critter-poses";

const allow = [
  { id: "yes", label: "Allow", intent: "allow" as const },
  { id: "no", label: "Reject", intent: "reject" as const },
];
const running = () => startTurn(createChatState(), 1, [{ type: "text", text: "Go" }]);
const ask = (state: ChatState, title: string) =>
  openQuestion(state, { title, ask: { type: "options", options: allow } });
const tool = (state: ChatState, id: string, toolKind: string, title = id, parentId?: string) => {
  let next = upsertTool(state, { toolCallId: id, title, toolKind, status: "running" });
  if (parentId) {
    const parent = next.items.find((i) => i.kind === "tool" && i.toolCallId === parentId)!;
    next = upsertTool(next, { toolCallId: id, parentId: parent.id });
  }
  return next;
};
const think = (state: ChatState) => appendChunk(state, "thought", { type: "text", text: "Hm." }, { messageId: "th" });
const say = (state: ChatState) => appendChunk(state, "agent", { type: "text", text: "Here." }, { messageId: "m" });
const finish = (state: ChatState) => endTurn(state, 1, { kind: "stop", reason: "end_turn" });
const BIDI = "‮";

describe("chatActivity", () => {
  it("an open question comes first: blocked, asking, with its title", () => {
    const state = ask(tool(think(running()), "c1", "read"), "Allow the deploy?");
    expect(chatActivity(state)).toEqual({ status: "blocked", pose: "ask", detail: "Allow the deploy?" });
  });

  it("then the running tool: its kind is the pose and its title the detail", () => {
    const state = tool(running(), "c1", "execute", "npm   test\n--run");
    expect(chatActivity(state)).toEqual({ status: "running", pose: "execute", detail: "npm test --run" });
  });

  it("then a live thought", () => {
    expect(chatActivity(think(running()))).toEqual({ status: "running", pose: "think" });
  });

  it("then a live agent message", () => {
    expect(chatActivity(say(running()))).toEqual({ status: "running", pose: "speak" });
  });

  it("then a running turn: work, with the plan step", () => {
    const plain = running();
    expect(chatActivity(plain)).toEqual({ status: "running", pose: "work" });
    const planned = setPlan(running(), [
      { title: "Read the code", status: "done" },
      { title: "Write the fix", status: "running" },
    ]);
    expect(chatActivity(planned)).toEqual({ status: "running", pose: "work", detail: "Write the fix" });
  });

  it("otherwise the summary's status, with no pose: the status picks", () => {
    expect(chatActivity(createChatState())).toEqual({ status: "idle" });
    const failed = endTurn(running(), 1, { kind: "error", message: "boom" });
    expect(chatActivity(failed)).toEqual({ status: "failed" });
    expect(chatActivity(finish(say(running())))).toEqual({ status: "idle" });
  });

  it("agrees with chatSummary once the turn is over, even after a late update marks a tool running", () => {
    let state = tool(running(), "c1", "execute", "npm test");
    state = endTurn(state, 1, { kind: "stop", reason: "cancelled" });
    expect(chatActivity(state)).toEqual({ status: "idle" });
    // an agent's tool_call_update can arrive after a cancel and set the tool running again
    state = upsertTool(state, { toolCallId: "c1", status: "running" });
    expect(chatSummary(state).status).toBe("idle");
    expect(chatActivity(state)).toEqual({ status: "idle" });
    expect(chatActivity(finish(think(running())))).toEqual({ status: "idle" });
  });

  it("gives the status chatSummary gives, for every state here", () => {
    const states = [
      createChatState(),
      running(),
      think(running()),
      say(running()),
      tool(running(), "c1", "read"),
      ask(running(), "Q"),
      finish(tool(running(), "c1", "read")),
      endTurn(tool(running(), "c1", "read"), 1, { kind: "error", message: "boom" }),
    ];
    for (const state of states) expect(chatActivity(state).status).toBe(chatSummary(state).status);
  });

  it("a finished tool does not count", () => {
    let state = tool(running(), "c1", "edit");
    state = upsertTool(state, { toolCallId: "c1", status: "done" });
    expect(chatActivity(state)).toEqual({ status: "running", pose: "work" });
  });

  it("the innermost running tool wins over the tool it runs inside", () => {
    let state = tool(running(), "outer", "agent", "Delegate the review");
    state = tool(state, "inner", "search", "grep TODO", "outer");
    expect(chatActivity(state)).toMatchObject({ pose: "search", detail: "grep TODO" });
    state = upsertTool(state, { toolCallId: "inner", status: "done" });
    expect(chatActivity(state)).toMatchObject({ pose: "agent", detail: "Delegate the review" });
  });

  it("is memoised per state", () => {
    const state = tool(running(), "c1", "read");
    expect(chatActivity(state)).toBe(chatActivity(state));
    expect(chatActivity({ ...state })).not.toBe(chatActivity(state));
  });

  it("writes out marks that reorder letters, in a tool's title and a question's", () => {
    expect(chatActivity(tool(running(), "c1", "edit", `a${BIDI}gnp.exe`)).detail).toBe("a<U+202E>gnp.exe");
    expect(chatActivity(ask(running(), `ok${BIDI}?`)).detail).toBe("ok<U+202E>?");
  });

  it("survives odd states", () => {
    const odd = { ...createChatState(), items: [null, 7, { kind: "tool" }] } as unknown as ChatState;
    expect(() => chatActivity(odd)).not.toThrow();
    expect(() => chatActivity({ ...createChatState(), items: undefined } as unknown as ChatState)).not.toThrow();
  });

  it("a tool kind named after an Object member is no pose: the status picks", () => {
    for (const kind of ["constructor", "toString", "valueOf", "hasOwnProperty", "__proto__"]) {
      const { pose, status } = chatActivity(tool(running(), "c1", kind));
      expect(critterPose(pose, status)).toMatchObject({ known: false, name: "work" });
    }
  });

  it("every pose it gives resolves to a built-in critter pose", () => {
    for (const kind of [
      "read",
      "edit",
      "delete",
      "move",
      "search",
      "execute",
      "think",
      "fetch",
      "switch_mode",
      "other",
    ]) {
      const { pose, status } = chatActivity(tool(running(), "c1", kind));
      expect(critterPose(pose, status).known, kind).toBe(true);
    }
    for (const state of [think(running()), say(running()), running(), ask(running(), "Q")]) {
      const { pose, status } = chatActivity(state);
      expect(critterPose(pose, status).known).toBe(true);
    }
  });
});
