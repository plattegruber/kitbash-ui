// A deterministic little simulation of one engineer's software factory. Framework-free and pure: the app keeps
// the state in a reducer and calls `step` on a timer. Every action a visitor takes (approve, send back, file a
// new ask, change a policy) is a pure update here too, so the page behaves like a real tool without a server.
import type { FloorItem, FloorStation, LogLine, Run, Status, WorkOrder } from "@/core";
import { AGENTS, BACKLOG, PROJECTS, TOOL_LINES, type Task } from "./content";

export const STAGES = [
  { id: "inbox", label: "Inbox" },
  { id: "spec", label: "Spec" },
  { id: "build", label: "Build" },
  { id: "test", label: "Test" },
  { id: "review", label: "You" },
  { id: "ship", label: "Ship" },
] as const;
export type StageId = (typeof STAGES)[number]["id"];

/** Work slots per station: how many orders are worked on at once. */
const SLOTS: Partial<Record<StageId, number>> = { spec: 1, build: 2, test: 1 };
/** WIP limits: an order is held where it is while the next station is full. */
export const LIMITS: Partial<Record<StageId, number>> = { spec: 2, build: 3, test: 2, review: 5 };
/** How much work each station is, relative to one spec. */
const WORK: Partial<Record<StageId, number>> = { spec: 1, build: 1.7, test: 0.8 };

export type Tier = "frugal" | "balanced" | "max";
export const TIERS: Record<Tier, { label: string; speed: number; rate: number; detail: string }> = {
  frugal: { label: "Frugal", speed: 0.16, rate: 0.0022, detail: "Small models, one try" },
  balanced: { label: "Balanced", speed: 0.25, rate: 0.0048, detail: "Big model for build only" },
  max: { label: "Max", speed: 0.4, rate: 0.011, detail: "Big models everywhere" },
};

export interface Order {
  n: number;
  task: Task;
  stage: StageId;
  status: Status;
  /** Tick it arrived at its current stage. */
  since: number;
  born: number;
  /** 0–1 through the current stage's work. */
  progress: number;
  /** Times it has been sent back to build. */
  rework: number;
  /** Dollars spent on it so far. */
  cost: number;
}

export interface Agent {
  name: string;
  role: string;
  station: string;
  status: Status;
  task?: string;
  progress?: number;
  tokens: number;
}

export interface Shipped {
  n: number;
  title: string;
  repo: string;
  by: "you" | "policy";
  tick: number;
}

export interface Policies {
  /** Dependency bumps that pass tests merge without you. */
  deps: boolean;
  /** Docs changes that pass merge without you. */
  docs: boolean;
  /** The janitor sweeps dependencies at night. */
  night: boolean;
}

export interface FactoryState {
  tick: number;
  running: boolean;
  tier: Tier;
  policies: Policies;
  /** Dollars per day. */
  budget: number;
  spend: number;
  orders: Order[];
  shipped: Shipped[];
  shippedToday: number;
  byYou: number;
  byPolicy: number;
  sentBack: number;
  next: number;
  backlog: number;
  tokens: Record<string, number>;
  log: LogLine[];
  runs: Run[];
  /** Minutes from inbox to ship, per shipped order. */
  cycle: number[];
  /** Last 30 days, today last. */
  spendByDay: number[];
  shippedByDay: number[];
  /** The last decision made by you, to stamp it. */
  verdict?: { n: number; verdict: "pass" | "rework"; tick: number };
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const task = (title: string) => BACKLOG.find((t) => t.title.startsWith(title))!;
const STARTERS = [
  "Skip watering",
  "Split transactions",
  "Bump k3s",
  "Write up the garden",
  "Bump clap",
  "Page me",
  "Document the recipe",
  "Update the neovim",
];
const isAuto = (t: Task) => t.kind === "deps" || t.kind === "docs";
const later = BACKLOG.filter((t) => !STARTERS.some((s) => t.title.startsWith(s)));
/** What arrives after the starting orders: two that can merge on their own for each one that needs you, so a
 * visitor who only watches sees the line run for a while before it waits on them. */
const ARRIVALS = later
  .filter((t) => !isAuto(t))
  .flatMap((t, i) => [...later.filter(isAuto).slice(i * 2, i * 2 + 2), t]);

const order = (n: number, task: Task, stage: StageId, status: Status, progress = 0, born = -40): Order => ({
  n,
  task,
  stage,
  status,
  since: born + 10,
  born,
  progress,
  rework: 0,
  cost: 0.2 + ((n * 37) % 90) / 100,
});

export function initialState(): FactoryState {
  const rnd = mulberry32(42);
  const days = (lo: number, hi: number) => Array.from({ length: 30 }, () => lo + rnd() * (hi - lo));
  const spendByDay = days(3, 13).map((v, i) => (i % 7 === 5 || i % 7 === 6 ? v * 1.5 : v));
  const shippedByDay = spendByDay.map((v) => Math.round(v * 1.6 + rnd() * 4));
  return {
    tick: 0,
    running: true,
    tier: "balanced",
    policies: { deps: true, docs: true, night: true },
    budget: 20,
    spend: 6.4,
    orders: [
      order(418, task("Skip watering"), "review", "queued", 0, -95),
      order(419, task("Split transactions"), "review", "queued", 0, -60),
      order(420, task("Bump k3s"), "test", "running", 0.45, -50),
      order(421, task("Write up the garden"), "build", "running", 0.7, -30),
      order(422, task("Bump clap"), "build", "running", 0.15, -22),
      order(423, task("Page me"), "spec", "running", 0.4, -12),
      order(424, task("Document the recipe"), "inbox", "queued", 0, -6),
      order(425, task("Update the neovim"), "inbox", "queued", 0, -2),
    ],
    shipped: [
      { n: 411, title: "Lower the soil target for the tomatoes", repo: "garden-pi", by: "you", tick: -300 },
      { n: 414, title: "Bump astro 5.14 → 5.15", repo: "blog", by: "policy", tick: -200 },
      { n: 415, title: "Monthly report: group by envelope", repo: "ledger", by: "you", tick: -150 },
      { n: 417, title: "Write up the k3s upgrade notes", repo: "homelab", by: "policy", tick: -80 },
    ],
    shippedToday: 7,
    byYou: 3,
    byPolicy: 4,
    sentBack: 1,
    next: 426,
    backlog: 0,
    tokens: {
      foreman: 182_400,
      "smith-a": 1_204_000,
      "smith-b": 866_300,
      inspector: 312_900,
      scribe: 48_100,
      janitor: 97_700,
    },
    log: [
      {
        id: "l0",
        time: "06:58:02",
        level: "ok",
        source: "janitor",
        text: "night sweep done: 4 repos, 6 bumps, 1 sent back",
      },
      { id: "l1", time: "07:12:40", level: "info", source: "foreman", text: "morning brief written" },
      {
        id: "l2",
        time: "07:31:09",
        level: "warn",
        source: "inspector",
        text: "order 418 held for you: touches the valve schedule",
      },
    ],
    runs: Array.from({ length: 70 }, (_, i) => {
      const r = rnd();
      return {
        id: `r${i}`,
        label: `#${340 + i}`,
        status: r > 0.88 ? "failed" : r > 0.8 ? "blocked" : "done",
        duration: 40 + rnd() * 200 + (r > 0.88 ? 120 : 0),
      } satisfies Run;
    }),
    cycle: Array.from({ length: 80 }, () => Math.round(18 + Math.pow(rnd(), 2.2) * 240 + rnd() * 20)),
    spendByDay,
    shippedByDay,
  };
}

const label = (id: StageId) => STAGES.find((s) => s.id === id)!.label;
const ref = (o: Order) => `#${o.n}`;
const autoMerges = (o: Order, p: Policies) => (o.task.kind === "deps" && p.deps) || (o.task.kind === "docs" && p.docs);
const count = (orders: Order[], stage: StageId) => orders.filter((o) => o.stage === stage).length;

/** One minute of factory time. `time` is the wall-clock stamp for any log lines it writes. */
export function step(s: FactoryState, time: string): FactoryState {
  const capped = s.spend >= s.budget;
  if (!s.running || capped) return { ...s, tick: s.tick + 1 };
  const tick = s.tick + 1;
  const rnd = mulberry32(tick * 7919 + 13);
  const tier = TIERS[s.tier];
  const log = [...s.log];
  const runs = [...s.runs];
  const cycle = [...s.cycle];
  const shipped = [...s.shipped];
  let { shippedToday, byPolicy, next, backlog } = s;
  const say = (level: LogLine["level"], source: string, text: string) =>
    log.push({ id: `${tick}-${log.length}`, time, level, source, text });
  let orders = s.orders.map((o) => ({ ...o }));
  const move = (o: Order, stage: StageId, status: Status) =>
    Object.assign(o, { stage, status, since: tick, progress: 0 });

  // Ship: gone from the floor two minutes after it lands, with a changelog line from the scribe.
  for (const o of orders.filter((o) => o.stage === "ship" && tick - o.since >= 2)) {
    shippedToday++;
    cycle.push(Math.max(8, (tick - o.born) * 3));
    shipped.push({ n: o.n, title: o.task.title, repo: o.task.repo, by: o.status === "done" ? "you" : "policy", tick });
    say("ok", "scribe", `${ref(o)} shipped to ${o.task.repo} · changelog updated`);
  }
  orders = orders.filter((o) => !(o.stage === "ship" && tick - o.since >= 2));

  // Test: a failing order goes back to build; a passing one goes to you, or straight out under a policy.
  for (const o of orders.filter((o) => o.stage === "test")) {
    if (o.status === "failed" && tick - o.since >= 2) {
      move(o, "build", "queued");
      o.rework++;
      continue;
    }
    if (o.status === "blocked" || (o.status === "running" && o.progress >= 1)) {
      const auto = autoMerges(o, s.policies);
      if (o.status === "running") {
        const fails = rnd() < 0.16 && o.rework < 1;
        const p = PROJECTS.find((x) => x.id === o.task.repo)?.tests ?? 40;
        runs.push({ id: `t${tick}`, label: ref(o), status: fails ? "failed" : "done", duration: 40 + rnd() * 160 });
        if (fails) {
          Object.assign(o, { status: "failed", since: tick });
          say("fail", "inspector", `${ref(o)} ${p - 1} passed, 1 failed · sending back to build`);
          continue;
        }
        say("ok", "inspector", `${ref(o)} ${p} passed, 0 failed (${20 + Math.floor(rnd() * 40)}s)`);
      }
      if (auto) {
        move(o, "ship", "running");
        byPolicy++;
        say("info", "inspector", `${ref(o)} merged under policy (${o.task.kind})`);
      } else if (count(orders, "review") < (LIMITS.review ?? 5)) {
        move(o, "review", "queued");
        say("warn", "inspector", `${ref(o)} ready for you: ${o.task.title}`);
      } else if (o.status !== "blocked") {
        o.status = "blocked";
        say("warn", "inspector", `${ref(o)} held: your review queue is full`);
      }
    }
  }

  // Spec and build hand on when done, if the next station has room.
  for (const [from, to] of [
    ["build", "test"],
    ["spec", "build"],
  ] as const) {
    for (const o of orders.filter((o) => o.stage === from && (o.progress >= 1 || o.status === "blocked"))) {
      if (count(orders, to) < (LIMITS[to] ?? 9)) {
        move(o, to, "queued");
        if (from === "build") say("tool", "smith", `${ref(o)} opened PR on ${o.task.repo}`);
        else say("info", "foreman", `${ref(o)} spec'd: ${2 + (o.n % 3)} steps, ${1 + (o.n % 4)} files`);
      } else o.status = "blocked";
    }
  }

  // Inbox → spec, one at a time.
  const waiting = orders.filter((o) => o.stage === "inbox").sort((a, b) => a.since - b.since)[0];
  if (waiting && count(orders, "spec") < (LIMITS.spec ?? 2) && rnd() < 0.5) move(waiting, "spec", "queued");

  // New work arrives: the janitor files bumps, the backlog trickles in.
  if (count(orders, "inbox") < 3 && rnd() < 0.1) {
    const task = ARRIVALS[backlog % ARRIVALS.length];
    backlog++;
    orders.push({ ...order(next, task, "inbox", "queued", 0, tick), since: tick });
    say("info", task.kind === "deps" ? "janitor" : "foreman", `#${next} filed: ${task.title}`);
    next++;
  }

  // Fill the work slots, oldest first, and do a minute of work in each.
  let spend = s.spend;
  for (const [stage, slots] of Object.entries(SLOTS) as [StageId, number][]) {
    const here = orders.filter((o) => o.stage === stage && o.status !== "failed").sort((a, b) => a.since - b.since);
    here.forEach((o, i) => {
      if (o.status === "blocked" && o.progress >= 1) return;
      o.status = i < slots ? "running" : "queued";
      if (o.status !== "running") return;
      o.progress = Math.min(1, o.progress + (tier.speed * (0.6 + rnd() * 0.8)) / (WORK[stage] ?? 1));
      o.cost += tier.rate * 30;
      spend += tier.rate;
    });
  }

  const tokens = { ...s.tokens };
  for (const a of agents({ ...s, orders }))
    if (a.status === "running") tokens[a.name] += Math.round(800 + rnd() * 3000);
  if (rnd() < 0.4) {
    const busy = orders.filter((o) => o.status === "running" && o.stage !== "ship");
    const o = busy[Math.floor(rnd() * busy.length)];
    if (o) {
      const who = o.stage === "spec" ? "foreman" : o.stage === "test" ? "inspector" : "smith";
      say("tool", who, TOOL_LINES[Math.floor(rnd() * TOOL_LINES.length)].replace("{n}", String(o.n)));
    }
  }

  const spendByDay = [...s.spendByDay.slice(0, -1), spend];
  const shippedByDay = [...s.shippedByDay.slice(0, -1), shippedToday];
  return {
    ...s,
    tick,
    orders,
    shipped: shipped.slice(-20),
    shippedToday,
    byPolicy,
    next,
    backlog,
    spend,
    tokens,
    log: log.slice(-80),
    runs: runs.slice(-120),
    cycle: cycle.slice(-120),
    spendByDay,
    shippedByDay,
  };
}

/** You approved a pull request: it ships. */
export function approve(s: FactoryState, n: number, time: string): FactoryState {
  const o = s.orders.find((o) => o.n === n && o.stage === "review");
  if (!o) return s;
  return {
    ...s,
    orders: s.orders.map((x) => (x === o ? { ...x, stage: "ship", status: "done", since: s.tick, progress: 0 } : x)),
    byYou: s.byYou + 1,
    verdict: { n, verdict: "pass", tick: s.tick },
    log: [...s.log, { id: `a${n}-${s.tick}`, time, level: "ok", source: "you", text: `approved #${n} · merging` }],
  };
}

/** You asked for changes: it goes back to build with your note. */
export function sendBack(s: FactoryState, n: number, time: string, note = "changes requested"): FactoryState {
  const o = s.orders.find((o) => o.n === n && o.stage === "review");
  if (!o) return s;
  return {
    ...s,
    orders: s.orders.map((x) =>
      x === o ? { ...x, stage: "build", status: "queued", since: s.tick, progress: 0, rework: x.rework + 1 } : x,
    ),
    sentBack: s.sentBack + 1,
    verdict: { n, verdict: "rework", tick: s.tick },
    log: [...s.log, { id: `b${n}-${s.tick}`, time, level: "warn", source: "you", text: `sent back #${n}: ${note}` }],
  };
}

/** The foreman filed a new ask. */
export function file(s: FactoryState, task: Task, time: string): FactoryState {
  return {
    ...s,
    next: s.next + 1,
    orders: [...s.orders, { ...order(s.next, task, "inbox", "queued", 0, s.tick), since: s.tick - 1 }],
    log: [
      ...s.log,
      { id: `f${s.next}`, time, level: "info", source: "foreman", text: `#${s.next} filed: ${task.title}` },
    ],
  };
}

export const setRunning = (s: FactoryState, running: boolean): FactoryState => ({ ...s, running });
export const setTier = (s: FactoryState, tier: Tier): FactoryState => ({ ...s, tier });
export const setPolicy = (s: FactoryState, key: keyof Policies, on: boolean): FactoryState => ({
  ...s,
  policies: { ...s.policies, [key]: on },
});
export const raiseBudget = (s: FactoryState, by: number): FactoryState => ({ ...s, budget: s.budget + by });

// —— Views of the state ——

export const capped = (s: FactoryState) => s.spend >= s.budget;
export const waitingOnYou = (s: FactoryState) =>
  s.orders.filter((o) => o.stage === "review").sort((a, b) => a.since - b.since);

/** The whole line's state, for the lamp in the top bar. */
export function lineStatus(s: FactoryState): Status {
  if (capped(s)) return "blocked";
  if (!s.running) return "idle";
  if (s.orders.some((o) => o.status === "blocked")) return "blocked";
  return "running";
}

export function stations(s: FactoryState): FloorStation[] {
  const live = s.running && !capped(s);
  return STAGES.map(({ id, label }) => {
    const here = s.orders.filter((o) => o.stage === id);
    const has = (st: Status) => here.some((o) => o.status === st);
    if (id === "inbox")
      return { id, label, variant: "dock", status: here.length ? "queued" : "idle", detail: `${here.length} new` };
    if (id === "ship") return { id, label, variant: "dock", status: "done", detail: `${s.shippedToday} today` };
    if (id === "review") {
      const full = here.length >= (LIMITS.review ?? 5);
      return {
        id,
        label,
        // a human checkpoint: work waits at a gate for you
        variant: "gate",
        status: full ? "blocked" : here.length ? "queued" : "idle",
        load: here.length / (LIMITS.review ?? 5),
        agents: 0,
        detail: full ? "full · line held" : `${here.length} for you`,
      };
    }
    const slots = SLOTS[id] ?? 1;
    const working = here.filter((o) => o.status === "running").length;
    const status: Status = has("failed")
      ? "failed"
      : has("blocked")
        ? "blocked"
        : !live
          ? capped(s)
            ? "blocked"
            : "idle"
          : working
            ? "running"
            : "idle";
    return {
      id,
      label,
      status,
      variant: id === "build" ? "arm" : id === "test" ? "scanner" : "machine",
      load: working / slots,
      agents: slots,
      detail: here.length ? `${here.length} here` : "empty",
    };
  });
}

export const floorItems = (s: FactoryState): FloorItem[] =>
  s.orders.map((o) => ({ id: ref(o), at: o.stage, status: o.status }));

export function workOrders(s: FactoryState): WorkOrder[] {
  const rank = (o: Order) => STAGES.findIndex((x) => x.id === o.stage);
  return [...s.orders]
    .sort((a, b) => rank(b) - rank(a) || a.since - b.since)
    .map((o) => ({
      id: ref(o),
      title: o.task.title,
      status: o.status,
      stage: label(o.stage),
      age: `${Math.max(1, s.tick - o.born)}m`,
      assignee: o.task.repo,
    }));
}

export function agents(s: FactoryState): Agent[] {
  const live = s.running && !capped(s);
  const at = (stage: StageId) =>
    s.orders.filter((o) => o.stage === stage && o.status === "running").sort((a, b) => a.since - b.since);
  const held = (stage: StageId) => s.orders.find((o) => o.stage === stage && o.status === "blocked");
  return AGENTS.map((a) => {
    const base = { name: a.name, role: a.role, station: a.station, tokens: s.tokens[a.name] ?? 0 };
    if (!live)
      return { ...base, status: capped(s) ? "blocked" : "idle", task: capped(s) ? "Daily budget reached" : "Paused" };
    let o: Order | undefined;
    if (a.name === "foreman") o = at("spec")[0];
    if (a.name === "smith-a") o = at("build")[0];
    if (a.name === "smith-b") o = at("build")[1];
    if (a.name === "inspector") o = at("test")[0];
    if (o) return { ...base, status: "running", task: `#${o.n} ${o.task.title}`, progress: o.progress };
    if (a.name === "scribe") {
      const out = s.orders.find((x) => x.stage === "ship");
      return out
        ? { ...base, status: "running", task: `Changelog for #${out.n}` }
        : { ...base, status: "idle", task: "Waiting for something to ship" };
    }
    if (a.name === "janitor")
      return {
        ...base,
        status: s.policies.night ? "queued" : "idle",
        task: s.policies.night ? "Next sweep at 02:00" : "Night shift off",
      };
    const h = held(a.station as StageId);
    if (h) return { ...base, status: "blocked", task: `#${h.n} held: next station is full` };
    return { ...base, status: "idle", task: "Nothing to pick up" };
  });
}
