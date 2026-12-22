import { describe, expect, it } from "vitest";
import { BACKLOG, changeFor, foremanReply, guessRepo } from "../src/example/content";
import {
  LIMITS,
  STAGES,
  agents,
  approve,
  burnPerHour,
  capIn,
  clockAt,
  floorItems,
  shownStatus,
  costPerPR,
  firstPass,
  stagesFor,
  why,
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

describe("the numbers the control room shows", () => {
  const approveOldest = (s: FactoryState) => {
    const first = waitingOnYou(s)[0];
    return first && s.tick % 6 === 0 ? approve(s, first.n, "12:00:00") : s;
  };
  const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);

  it("bills every dollar to an agent: the agents' spend adds up to the day's at every tick", () => {
    let s = initialState();
    expect(sum(s.spendBy)).toBeCloseTo(s.spend, 2);
    for (let i = 0; i < 300; i++) {
      s = approveOldest(step(s, "12:00:00"));
      expect(Math.abs(sum(s.spendBy) - s.spend)).toBeLessThan(0.01);
    }
  });

  it("keeps today's history consistent with today's figures", () => {
    const s = initialState();
    expect(s.spendByDay.at(-1)).toBe(s.spend);
    expect(s.shippedByDay.at(-1)).toBe(s.shippedToday);
    const later = run(s, 30, approveOldest);
    expect(later.spendByDay.at(-1)).toBe(later.spend);
    for (const h of Object.values(later.tokenHistory)) expect(h.length).toBeLessThanOrEqual(60);
  });

  it("records each order's trail, and reads its minutes per stage from it", () => {
    let s = initialState();
    for (const o of s.orders) expect(o.trail.at(-1)).toEqual({ stage: o.stage, at: o.since });
    s = run(s, 40, approveOldest);
    for (const o of s.orders) {
      expect(o.trail.at(-1)?.stage).toBe(o.stage);
      const stages = stagesFor(o, s.tick);
      expect(stages.map((x) => x.id)).toEqual(STAGES.map((x) => x.id));
      expect(stages.find((x) => x.id === o.stage)?.detail).toMatch(/^\d+(h \d{2})?m( ×\d+)?$/);
    }
    const back = sendBack(initialState(), 418, "t");
    const o = back.orders.find((x) => x.n === 418)!;
    expect(o).toMatchObject({ youSentBack: 1, testFails: 0, rework: 1 });
    expect(o.trail.at(-1)).toEqual({ stage: "build", at: back.tick });
  });

  it("names the agent working each order, and says why every order is where it is", () => {
    const s = run(initialState(), 5);
    for (const a of agents(s)) if (a.status === "running" && a.name !== "scribe") expect(a.order).toBeDefined();
    for (const o of s.orders) expect(why(o, s).length).toBeGreaterThan(3);
    const at = (n: number) => s.orders.find((o) => o.n === n)!;
    expect(why(at(418), s)).toBe("waiting on you");
    const running = s.orders.find((o) => o.status === "running" && o.stage === "build")!;
    expect(why(running, s)).toMatch(/^smith-[ab] working · \d+%$/);
  });

  it("counts station details as n/limit · oldest, and order-minutes per station", () => {
    const s = initialState();
    const build = stations(s).find((x) => x.id === "build")!;
    // the oldest wait, in five-minute steps
    expect(build.detail).toMatch(/^2\/3 · (<5m|\d+m\+)$/);
    expect(stations(s).find((x) => x.id === "review")!.detail).toBe("2/5 · 1h 25m+");
    const next = step(s, "t");
    expect(next.stageMinutes.review - s.stageMinutes.review).toBe(2);
  });

  it("counts merged by you and by policy as they ship, so they add up to what shipped", () => {
    let s = initialState();
    expect(s.byYou + s.byPolicy).toBe(s.shippedToday);
    for (let i = 0; i < 200; i++) {
      s = approveOldest(step(s, "t"));
      expect(s.byYou + s.byPolicy).toBe(s.shippedToday);
    }
    const last = s.shipped.at(-1)!;
    expect(last.cost).toBeGreaterThan(0);
    expect(last.trail?.at(-1)?.stage).toBe("ship");
  });

  it("seeds what each order cost from the minutes it was worked, and shows nothing running while stopped", () => {
    const s = initialState();
    for (const o of s.orders) expect(o.cost).toBeLessThan(0.0048 * (1 - o.born) + 1e-9);
    const paused = { ...s, running: false };
    expect(s.orders.some((o) => o.status === "running")).toBe(true);
    expect(s.orders.some((o) => shownStatus(o, paused) === "running")).toBe(false);
    expect(floorItems({ ...s, spend: s.budget }).some((i) => i.status === "running")).toBe(false);
    expect(clockAt(0)).toBe("07:45");
    expect(clockAt(-85)).toBe("06:20");
  });

  it("follows first-pass flow as orders ship, and only ever narrows", () => {
    const s = run({ ...initialState(), budget: 1e6 }, 400, approveOldest);
    const f = s.flowToday;
    expect(f.built).toBeGreaterThan(7);
    expect(f.built).toBeGreaterThanOrEqual(f.passedFirst);
    expect(f.passedFirst).toBeGreaterThanOrEqual(f.approvedFirst);
    expect(f.shipped).toBe(s.shippedToday);
  });

  it("derives burn, the cap and cost per pull request from the state", () => {
    const s = initialState();
    expect(burnPerHour(s)).toBeCloseTo(0.0048 * 4 * 60, 5);
    expect(capIn(s)).toMatch(/^in \d+h \d{2}m$/);
    expect(capIn({ ...s, spend: 20 })).toBe("reached");
    expect(capIn({ ...s, running: false })).toBe("paused");
    // the burn is the last hour's spend: steady from minute to minute, and it falls off while paused
    const later = run(s, 20);
    const burns = [later, step(later, "t"), step(step(later, "t"), "t")].map(burnPerHour);
    for (const b of burns) expect(Math.abs(b - burns[0])).toBeLessThan(0.1);
    expect(burnPerHour(run({ ...s, running: false }, 30))).toBeLessThan(burnPerHour(s) * 0.6);
    expect(costPerPR(s)).toBeCloseTo(6.4 / 7, 5);
    expect(firstPass([])).toBe(0);
    expect(firstPass(s.runs.slice(-60))).toBeGreaterThan(0.5);
    expect(file(s, { repo: "blog", kind: "feat", title: "x" }, "t").lastFiled).toBe(s.next);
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
