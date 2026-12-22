// What the reader has selected in the control room, and how every panel shows it. One selection runs through the
// floor, the yard, the crew, the queue and the table; it lives in the address (#control-room/order/418), so Back
// undoes it and a link opens it. Pure: the tab reads it, the tests check it.
import type { ChatActivity } from "@/core";
import { STAGES, agents, shownStatus, type Agent, type FactoryState, type StageId } from "./sim";

/** The yard's buildings a reader can open: the night-shift hall, the budget tank, the artifact store, production. */
export const YARD_IDS = ["hall", "budget", "store", "prod"] as const;
export type YardId = (typeof YARD_IDS)[number];

export type Selection =
  | { kind: "order"; n: number }
  | { kind: "agent"; id: string }
  | { kind: "station"; id: StageId }
  | { kind: "yard"; id: YardId };

const AGENT_NAMES = new Set(["foreman", "smith-a", "smith-b", "inspector", "scribe", "janitor"]);
const isStage = (id: string): id is StageId => STAGES.some((s) => s.id === id);
const isYard = (id: string): id is YardId => (YARD_IDS as readonly string[]).includes(id);

/** A selection from what follows the tab in the address: "order/418", "agent/smith-a", "station/test", "yard/budget". */
export function parseSel(arg?: string): Selection | undefined {
  const [kind, id, ...rest] = (arg ?? "").split("/");
  if (!id || rest.length) return undefined;
  if (kind === "order" && /^\d+$/.test(id)) return { kind, n: Number(id) };
  if (kind === "agent" && AGENT_NAMES.has(id)) return { kind, id };
  if (kind === "station" && isStage(id)) return { kind, id };
  if (kind === "yard" && isYard(id)) return { kind, id };
  return undefined;
}

/** The inverse of `parseSel`: what goes after the tab in the address. */
export function selArg(sel?: Selection): string | undefined {
  if (!sel) return undefined;
  return sel.kind === "order" ? `order/${sel.n}` : `${sel.kind}/${sel.id}`;
}

/**
 * An id a drawing or a list reported, as a selection: "#418" is an order, a stage id a station, "yard:budget" a
 * building in the yard ("yard:tower" is the foreman's tower, so the foreman), and anything else an agent.
 */
export function picked(id: string): Selection {
  if (id.startsWith("#")) return { kind: "order", n: Number(id.slice(1)) };
  if (id.startsWith("yard:")) {
    const y = id.slice(5);
    return isYard(y) ? { kind: "yard", id: y } : { kind: "agent", id: "foreman" };
  }
  if (isStage(id)) return { kind: "station", id };
  return { kind: "agent", id };
}

export interface Focus {
  /** The order the selection is about, as "#418". */
  order?: string;
  station?: StageId;
  /** Agents to outline in the crew. */
  agents: string[];
  yard?: YardId;
  /** What the floor frames in ink, raising its label: the station the selection is at. */
  floorSelected?: string;
  /** The crate the floor follows in signal: only work that is moving now. */
  highlight?: string;
}

/** How every panel shows a selection. Panels highlight what it touches; none of them filters. */
export function focusOf(sel: Selection | undefined, sim: FactoryState, crew: Agent[] = agents(sim)): Focus {
  if (!sel) return { agents: [] };
  if (sel.kind === "yard") return { agents: [], yard: sel.id };
  if (sel.kind === "station")
    return {
      station: sel.id,
      agents: crew.filter((a) => a.station === sel.id).map((a) => a.name),
      floorSelected: sel.id,
    };
  if (sel.kind === "order") {
    const o = sim.orders.find((x) => x.n === sel.n);
    const ref = `#${sel.n}`;
    if (!o) return { order: ref, agents: [] };
    // a crate is a few pixels across, and one being worked is inside its machine: the station shows where it is, and
    // the crate itself carries the pennant while it is moving
    return {
      order: ref,
      station: o.stage,
      agents: crew.filter((a) => a.order === sel.n).map((a) => a.name),
      floorSelected: o.stage,
      highlight: shownStatus(o, sim) === "running" ? ref : undefined,
    };
  }
  const a = crew.find((x) => x.name === sel.id);
  if (!a) return { agents: [] };
  const station = isStage(a.station) ? a.station : undefined;
  const order = a.order !== undefined && sim.orders.some((o) => o.n === a.order) ? `#${a.order}` : undefined;
  return {
    order,
    station,
    agents: [a.name],
    floorSelected: station,
    highlight: a.status === "running" ? order : undefined,
  };
}

/**
 * The pose a crew member's critter takes: the foreman follows the chat while a turn runs, the others what their
 * station does. Shape only; the critter's colour and motion come from its status.
 */
export function crewPose(a: Agent, activity?: ChatActivity): string | undefined {
  if (a.name === "foreman" && activity && activity.status === "running") return activity.pose ?? "think";
  if (a.status === "blocked") return "wait";
  if (a.status === "idle") return undefined;
  if (a.name === "foreman") return "think";
  if (a.name.startsWith("smith")) return "build";
  if (a.name === "inspector") return "test";
  if (a.name === "scribe") return "ship";
  if (a.name === "janitor") return a.status === "queued" ? "sleep" : undefined;
  return undefined;
}
