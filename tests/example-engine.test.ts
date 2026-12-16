import { describe, expect, it } from "vitest";
import { createChat, openQuestions, type ChatTool } from "../src/core";
import { beatsFor, createRunner, pieces, type Script } from "../src/example/engine";

const script: Script = {
  history: [{ user: "hello", beats: [{ say: "Morning." }] }],
  replies: [
    {
      match: /merge/i,
      beats: [
        { tool: { id: "t", title: "Ran tests", output: "ok" } },
        {
          ask: { title: "Merge?", options: [{ id: "yes", label: "Merge", intent: "allow" }] },
          then: { yes: [{ say: "Merged." }] },
        },
      ],
    },
  ],
  fallback: (text) => [{ say: `Noted: ${text}` }],
};

const text = (s: ReturnType<ReturnType<typeof createChat>["get"]>) =>
  s.items
    .filter((i) => i.kind === "message")
    .flatMap((m) => ("parts" in m ? m.parts : []))
    .map((p) => ("text" in p ? p.text : ""))
    .join("");

describe("example engine", () => {
  it("splits text into pieces that join back to the text", () => {
    const t = "Shipped **9** changes,\n\nspent $6.80.";
    expect(pieces(t).join("")).toBe(t);
    expect(pieces(t).length).toBeGreaterThan(1);
    expect(pieces("")).toEqual([""]);
  });

  it("picks the matching reply, else the fallback", () => {
    expect(beatsFor(script, "please merge it")).toBe(script.replies[0].beats);
    expect(beatsFor(script, "something else")).toEqual([{ say: "Noted: something else" }]);
  });

  it("replays history into the store at once", async () => {
    const store = createChat();
    await createRunner(store, script, { pace: 0 }).replay();
    expect(text(store.get())).toContain("hello");
    expect(text(store.get())).toContain("Morning.");
    expect(store.get().turn).not.toBe("running");
  });

  it("plays a tool, waits on a question and follows the answer", async () => {
    const store = createChat();
    const runner = createRunner(store, script, { pace: 0 });
    const turn = runner.send("merge");
    await new Promise((r) => setTimeout(r, 0));
    const tool = store.get().items.find((i): i is ChatTool => i.kind === "tool");
    expect(tool?.status).toBe("done");
    const [q] = openQuestions(store.get());
    expect(q.title).toBe("Merge?");
    store.answer(q.id, { type: "option", optionId: "yes" });
    await turn;
    expect(text(store.get())).toContain("Merged.");
    expect(openQuestions(store.get())).toHaveLength(0);
  });

  it("hands every answer to an asks beat, in order", async () => {
    const store = createChat();
    const runner = createRunner(store, script, { pace: 0 });
    let got: (string | undefined)[] = [];
    const opt = (id: string) => [{ id, label: id, intent: "neutral" as const }];
    const turn = runner.push([
      {
        asks: [
          { title: "A", options: opt("a") },
          { title: "B", options: opt("b") },
        ],
        then: (picks) => {
          got = picks;
          return [];
        },
      },
    ]);
    await new Promise((r) => setTimeout(r, 0));
    const [a, b] = openQuestions(store.get());
    store.answer(b.id, { type: "option", optionId: "b" });
    store.answer(a.id, { type: "option", optionId: "a" });
    await turn;
    expect(got).toEqual(["a", "b"]);
  });

  it("stop cancels an open question and ends the turn", async () => {
    const store = createChat();
    const runner = createRunner(store, script, { pace: 0 });
    const turn = runner.send("merge");
    await new Promise((r) => setTimeout(r, 0));
    runner.stop();
    await turn;
    expect(openQuestions(store.get())).toHaveLength(0);
    expect(store.get().turn).not.toBe("running");
    expect(text(store.get())).not.toContain("Merged.");
  });
});
