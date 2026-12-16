// The app's one state: the simulated factory, changed by actions. Every tab reads it and sends actions; the pure
// updates live in sim.ts. Plain TypeScript, so the same state could drive a Svelte page.
import type { Status } from "@/core";
import type { Task } from "./content";
import {
  approve,
  file,
  initialState,
  raiseBudget,
  sendBack,
  setPolicy,
  setRunning,
  setTier,
  step,
  type FactoryState,
  type Order,
  type Policies,
  type Tier,
} from "./sim";

export type Action =
  | { type: "tick" }
  | { type: "approve"; n: number }
  | { type: "back"; n: number; note?: string }
  | { type: "file"; task: Task }
  | { type: "run"; on: boolean }
  | { type: "tier"; tier: Tier }
  | { type: "policy"; key: keyof Policies; on: boolean }
  | { type: "budget"; by: number }
  | { type: "reset" };

export const clock = () => new Date().toLocaleTimeString("en-GB", { hour12: false });
export const money = (v: number) => `$${v.toFixed(2)}`;
/** One minute of factory time, in real milliseconds. */
export const TICK_MS = 1500;

export function reduce(s: FactoryState, a: Action): FactoryState {
  switch (a.type) {
    case "tick":
      return step(s, clock());
    case "approve":
      return approve(s, a.n, clock());
    case "back":
      return sendBack(s, a.n, clock(), a.note);
    case "file":
      return file(s, a.task, clock());
    case "run":
      return setRunning(s, a.on);
    case "tier":
      return setTier(s, a.tier);
    case "policy":
      return setPolicy(s, a.key, a.on);
    case "budget":
      return raiseBudget(s, a.by);
    case "reset":
      return initialState();
  }
}

export const ref = (o: Order) => `#${o.n}`;

/** How a project stands, from its open orders: the worst of them, with "needs you" for review. */
export function projectStatus(orders: Order[]): Status {
  if (orders.some((o) => o.status === "failed")) return "failed";
  if (orders.some((o) => o.stage === "review" || o.status === "blocked")) return "blocked";
  if (orders.some((o) => o.status === "running")) return "running";
  return orders.length ? "queued" : "idle";
}

export const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);
export const DAYS = Array.from({ length: 30 }, (_, i) => (i === 29 ? "Today" : `${29 - i}d ago`));

/** When each agent works, by hour: the builders follow their owner's evenings, the janitor works nights. */
export const ACTIVITY = [
  { id: "foreman", peak: [7, 8, 19, 20, 21] },
  { id: "smith-a", peak: [9, 10, 11, 20, 21, 22, 23] },
  { id: "smith-b", peak: [0, 1, 2, 21, 22, 23] },
  { id: "inspector", peak: [1, 2, 3, 10, 11, 22, 23] },
  { id: "scribe", peak: [4, 5, 12] },
  { id: "janitor", peak: [2, 3, 4, 5] },
].map(({ id, peak }, r) => ({
  id,
  label: id,
  values: HOURS.map((_, h) => {
    const near = Math.min(...peak.map((p) => Math.min(Math.abs(p - h), 24 - Math.abs(p - h))));
    return Math.max(0, Math.min(1, 1 - near * 0.28 + (((h * 7 + r * 13) % 10) - 5) / 40));
  }),
}));
