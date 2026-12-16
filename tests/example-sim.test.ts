import { describe, expect, it } from "vitest";
import { BACKLOG, changeFor, foremanReply, guessRepo } from "../src/example/content";
import {
  LIMITS,
  STAGES,
  agents,
  approve,
  file,
  initialState,
  sendBack,
  stations,
  step,
  waitingOnYou,
  type FactoryState,
} from "../src/example/sim";

const run = (s: FactoryState, ticks: number, onTick?: (s: FactoryState) => FactoryState) => {
  for (let i = 0; i < ticks; i++) s = onTick ? onTick(step(s, "12:00:00")) : step(s, "12:00:00");
  return s;
};

describe("personal factory simulation", () => {
  it("keeps every station within its WIP limit and never emits NaN", () => {
    let s = initialState();
    for (let i = 0; i < 600; i++) {
      s = step(s, "12:00:00");
      for (const { id } of STAGES) {
        const limit = LIMITS[id];
        if (limit) expect(s.orders.filter((o) => o.stage === id).length).toBeLessThanOrEqual(limit);
      }
      expect(Number.isFinite(s.spend)).toBe(true);
      for (const st of stations(s)) expect(Number.isFinite(st.load ?? 0)).toBe(true);
    }
  });

  it("holds the line when you never review, and ships when you do", () => {
    const idle = run({ ...initialState(), budget: 1e6 }, 400);
    expect(waitingOnYou(idle).length).toBe(LIMITS.review);
    const busy = run({ ...initialState(), budget: 1e6 }, 400, (s) => {
      const first = waitingOnYou(s)[0];
      return first && s.tick % 5 === 0 ? approve(s, first.n, "12:00:00") : s;
    });
    expect(busy.shippedToday).toBeGreaterThan(idle.shippedToday + 10);
  });

  it("stops spending at the daily cap", () => {
    const s = run({ ...initialState(), budget: 7 }, 2000, (s) => {
      const first = waitingOnYou(s)[0];
      return first ? approve(s, first.n, "12:00:00") : s;
    });
    expect(s.spend).toBeLessThan(7.1);
    expect(agents(s).every((a) => a.status === "blocked")).toBe(true);
  });

  it("approves, sends back and files work orders", () => {
    const s = initialState();
    const [a, b] = waitingOnYou(s);
    const approved = approve(s, a.n, "t");
    expect(approved.orders.find((o) => o.n === a.n)?.stage).toBe("ship");
    expect(approve(approved, a.n, "t")).toBe(approved);
    const back = sendBack(s, b.n, "t", "tighten it");
    expect(back.orders.find((o) => o.n === b.n)).toMatchObject({ stage: "build", rework: 1 });
    const filed = file(s, { repo: "blog", kind: "feat", title: "Dark mode" }, "t");
    expect(filed.orders.at(-1)).toMatchObject({ n: s.next, stage: "inbox" });
    expect(filed.next).toBe(s.next + 1);
  });
});

describe("foreman", () => {
  it("routes asks by their words", () => {
    expect(guessRepo("Add a dark mode to the blog")).toBe("blog");
    expect(guessRepo("water less when it rains")).toBe("garden-pi");
    expect(foremanReply("Pause everything until Monday", 1, 0).kind).toBe("pause");
    expect(foremanReply("Why did garden-pi fail last night?", 1, 0).kind).toBe("answer");
    expect(foremanReply("add tags to recipes", 430, 2)).toMatchObject({ kind: "file", repo: "recipe-box" });
  });

  it("has a change to show for every task", () => {
    for (const t of BACKLOG) expect(changeFor(t).next.length).toBeGreaterThan(0);
  });
});
