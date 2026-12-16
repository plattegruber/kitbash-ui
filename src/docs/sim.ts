import type { FloorItem, FloorStation, LogLine, Run, Status, WorkOrder } from "@/core";

/** A small deterministic simulation of a software factory, used only to drive the docs. Framework-free: both docs apps share it. */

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

export interface SimAgent {
  name: string;
  role: string;
  status: Status;
  task?: string;
  progress?: number;
  tokens: number;
  station: string;
}

const FLOW = ["Intake", "Plan", "Build", "Test", "Review", "Ship"];

/** Work orders as tracked items for the floor: each sits at the station named by its stage. */
export const floorItems = (orders: WorkOrder[]): FloorItem[] =>
  orders.map((o) => ({ id: o.id, at: (o.stage ?? "Intake").toLowerCase(), status: o.status }));

export interface SimState {
  tick: number;
  seed: number;
  stations: FloorStation[];
  agents: SimAgent[];
  orders: WorkOrder[];
  runs: Run[];
  log: LogLine[];
  throughput: number[];
  rework: number[];
  shipped: number;
  entered: number;
  cycle: number[];
  incident: { station: string; kind: "failed" | "blocked"; until: number } | null;
}

const TASKS = [
  "Add retry with backoff to webhook dispatcher",
  "Migrate billing tables to partitioned schema",
  "Fix flaky test in session refresh flow",
  "Extract rate limiter into shared middleware",
  "Generate OpenAPI client for inventory service",
  "Refactor feature flag evaluation to be pure",
  "Add p95 latency alert for checkout path",
  "Remove dead code behind legacy_export flag",
  "Backfill audit log for role changes",
  "Upgrade ORM and fix N+1 in order list",
];

const clock = (tick: number) => {
  const s = 14 * 3600 + 2 * 60 + tick * 7;
  return [Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, "0")).join(":");
};

export function initialState(): SimState {
  const rnd = mulberry32(7);
  const runs: Run[] = Array.from({ length: 90 }, (_, i) => {
    const r = rnd();
    return {
      id: `r${i}`,
      label: `WO-${1000 + i}`,
      status: r > 0.9 ? "failed" : r > 0.82 ? "blocked" : "done",
      duration: 120 + rnd() * 500 + (r > 0.9 ? 300 : 0),
    };
  });
  return {
    tick: 0,
    seed: 1,
    stations: [
      { id: "intake", label: "Intake", status: "done", variant: "dock", queue: 7, detail: "7 waiting" },
      { id: "plan", label: "Plan", status: "running", load: 0.46, agents: 1 },
      {
        id: "build",
        label: "Build",
        status: "running",
        variant: "press",
        load: 0.83,
        queue: 5,
        agents: 2,
        detail: "83% load",
      },
      { id: "test", label: "Test", status: "running", variant: "scanner", load: 0.71, queue: 3, agents: 1 },
      { id: "review", label: "Review", status: "queued", variant: "gate", load: 0.2, queue: 9, agents: 1 },
      { id: "ship", label: "Ship", status: "done", variant: "dock", detail: "412 today" },
    ],
    agents: [
      {
        name: "planner-01",
        role: "Planner",
        status: "running",
        task: TASKS[4],
        progress: 0.35,
        tokens: 48_200,
        station: "plan",
      },
      {
        name: "builder-07",
        role: "Implementer",
        status: "running",
        task: TASKS[0],
        progress: 0.62,
        tokens: 212_900,
        station: "build",
      },
      {
        name: "builder-12",
        role: "Implementer",
        status: "running",
        task: TASKS[1],
        progress: 0.18,
        tokens: 97_400,
        station: "build",
      },
      {
        name: "tester-03",
        role: "Verifier",
        status: "running",
        task: TASKS[2],
        progress: 0.8,
        tokens: 64_100,
        station: "test",
      },
      { name: "reviewer-02", role: "Reviewer", status: "queued", task: undefined, tokens: 31_000, station: "review" },
      { name: "human-ana", role: "Approver", status: "idle", task: undefined, tokens: 0, station: "review" },
    ],
    orders: TASKS.slice(0, 7).map((title, i) => ({
      id: `WO-${1091 + i}`,
      title,
      status: (["running", "running", "running", "queued", "blocked", "queued", "done"] as Status[])[i],
      stage: ["Build", "Build", "Test", "Review", "Review", "Plan", "Ship"][i],
      age: ["4m 12s", "1m 48s", "6m 03s", "9m 30s", "22m 10s", "0m 41s", "12m 55s"][i],
      assignee: ["builder-07", "builder-12", "tester-03", "—", "human-ana", "planner-01", "—"][i],
    })),
    runs,
    log: [
      { id: 0, time: clock(-3), level: "info", source: "planner-01", text: "split WO-1095 into 3 tasks" },
      { id: 1, time: clock(-2), level: "tool", source: "builder-07", text: "edit src/webhooks/dispatch.ts (+48 −12)" },
      { id: 2, time: clock(-1), level: "ok", source: "tester-03", text: "214 passed, 0 failed (38s)" },
    ],
    throughput: Array.from({ length: 24 }, (_, i) => Math.round(11 + Math.sin(i / 3) * 4 + rnd() * 5 + i * 0.25)),
    rework: Array.from({ length: 24 }, (_, i) => Math.round(2 + Math.cos(i / 4) * 1.2 + rnd() * 2)),
    shipped: 412,
    entered: 441,
    cycle: Array.from({ length: 140 }, () => {
      const u = rnd();
      return Math.round(150 + Math.pow(u, 2.4) * 900 + rnd() * 120);
    }),
    incident: null,
  };
}

export function step(s: SimState): SimState {
  const rnd = mulberry32(s.seed * 7919 + s.tick);
  const tick = s.tick + 1;
  const log = [...s.log];
  const runs = [...s.runs];
  const cycle = [...s.cycle];
  let { shipped, entered, incident } = s;
  const say = (level: LogLine["level"], source: string, text: string) =>
    log.push({ id: `${tick}-${log.length}`, time: clock(tick), level, source, text });

  if (incident && tick >= incident.until) {
    say(
      "ok",
      incident.station === "test" ? "tester-03" : "human-ana",
      incident.station === "test" ? "suite green after retry — resuming" : "approval granted — resuming",
    );
    incident = null;
  } else if (!incident && tick > 4 && rnd() < 0.09) {
    incident =
      rnd() < 0.55
        ? { station: "test", kind: "failed", until: tick + 5 }
        : { station: "review", kind: "blocked", until: tick + 5 };
    say(
      incident.kind === "failed" ? "fail" : "warn",
      incident.station === "test" ? "tester-03" : "reviewer-02",
      incident.kind === "failed"
        ? "3 failed: session.refresh › rotates token (timeout)"
        : "waiting on human approval for schema migration",
    );
  }

  const agents = s.agents.map((a) => {
    if (incident?.station === a.station && a.role !== "Approver") return { ...a, status: incident.kind as Status };
    if (a.role === "Approver")
      return {
        ...a,
        status: (incident?.station === "review" ? "running" : "idle") as Status,
        task: incident?.station === "review" ? "Reviewing migration plan for WO-1095" : undefined,
      };
    let progress = (a.progress ?? 0) + 0.04 + rnd() * 0.09;
    let task = a.task ?? TASKS[Math.floor(rnd() * TASKS.length)];
    let tokens = a.tokens + Math.round(900 + rnd() * 2600);
    if (progress >= 1) {
      progress = 0.02;
      const dur = 140 + rnd() * 520;
      if (a.station === "test") {
        runs.push({
          id: `t${tick}${a.name}`,
          label: `WO-${1100 + tick}`,
          status: rnd() < 0.1 ? "blocked" : "done",
          duration: dur,
        });
        cycle.push(Math.round(dur + 80));
        cycle.shift();
        shipped += 1;
        entered += 1;
        say("ok", a.name, `${180 + Math.floor(rnd() * 60)} passed, 0 failed (${20 + Math.floor(rnd() * 30)}s)`);
      } else {
        say(
          "tool",
          a.name,
          a.station === "build"
            ? `open PR #${3800 + tick} · ${task.toLowerCase().slice(0, 34)}…`
            : `handoff → next station`,
        );
      }
      task = TASKS[Math.floor(rnd() * TASKS.length)];
      tokens = Math.round(tokens * 0.2);
    } else if (rnd() < 0.3) {
      say(
        "tool",
        a.name,
        [
          "read src/billing/ledger.ts",
          "run pnpm test --filter api",
          'grep -r "legacy_export" src/',
          "edit src/middleware/limit.ts (+22 −4)",
          "plan: 4 steps, 2 files",
        ][Math.floor(rnd() * 5)],
      );
    }
    return { ...a, status: "running" as Status, progress, task, tokens };
  });

  const stations = s.stations.map((st) => {
    if (st.variant === "dock") {
      if (st.id === "ship") return { ...st, detail: `${shipped} today`, status: "done" as Status };
      const waiting = Math.max(2, Math.min(12, (st.queue ?? 0) + (rnd() < 0.45 ? 1 : rnd() < 0.6 ? -1 : 0)));
      return { ...st, queue: waiting, detail: `${waiting} waiting` };
    }
    const load = Math.max(0.12, Math.min(0.98, (st.load ?? 0.5) + (rnd() - 0.48) * 0.12));
    let queue = Math.max(0, Math.min(14, (st.queue ?? 0) + (rnd() < 0.35 ? 1 : rnd() < 0.6 ? -1 : 0)));
    let status: Status = st.id === "review" && queue < 2 ? "queued" : "running";
    if (incident?.station === st.id) {
      status = incident.kind;
      queue = Math.min(14, queue + 1);
    }
    return { ...st, load, queue, status, detail: st.id === "build" ? `${Math.round(load * 100)}% load` : undefined };
  });

  const throughput =
    tick % 3 === 0
      ? [...s.throughput.slice(1), Math.max(4, Math.round(s.throughput[23] + (rnd() - 0.45) * 5))]
      : s.throughput;
  const rework =
    tick % 3 === 0
      ? [...s.rework.slice(1), Math.max(0, Math.round(s.rework[23] + (rnd() - 0.5) * 2 + (incident ? 1 : 0)))]
      : s.rework;

  if (incident?.kind === "failed" && rnd() < 0.5) {
    runs.push({ id: `f${tick}`, label: `WO-${1100 + tick}`, status: "failed", duration: 380 + rnd() * 300 });
    entered += 1;
  }

  const orders = s.orders.map((o, i) => {
    const st = stations.find((x) => x.label === o.stage);
    if (i < 5 && st && incident?.station === st.id) return { ...o, status: incident.kind as Status };
    if (o.status === "failed" || (o.status === "blocked" && i !== 4)) return { ...o, status: "running" as Status };
    if (i === 4) return { ...o, status: (incident?.station === "review" ? "blocked" : "queued") as Status };
    return o;
  });

  // Every few ticks one order moves on: forward a stage, back to Build when Test has failed, or out the door
  // (a shipped order is replaced by a fresh one at Intake).
  if (tick % 3 === 0) {
    const i = Math.floor(tick / 3) % orders.length;
    const o = orders[i];
    const at = FLOW.indexOf(o.stage ?? "Intake");
    const held = stations.find((x) => x.label === o.stage)?.status;
    if (at === FLOW.length - 1)
      orders[i] = {
        ...o,
        id: `WO-${1098 + Math.floor(tick / 3)}`,
        title: TASKS[tick % TASKS.length],
        stage: "Intake",
        status: "queued",
        age: "0m 05s",
        assignee: "—",
      };
    else if (held === "failed") orders[i] = { ...o, stage: "Build", status: "running" };
    else if (held !== "blocked") {
      const stage = FLOW[at + 1];
      orders[i] = { ...o, stage, status: stage === "Ship" ? "done" : stage === "Review" ? "queued" : "running" };
    }
  }

  return {
    ...s,
    tick,
    stations,
    agents,
    orders,
    runs: runs.slice(-140),
    log: log.slice(-60),
    throughput,
    rework,
    shipped,
    entered,
    cycle,
    incident,
  };
}
