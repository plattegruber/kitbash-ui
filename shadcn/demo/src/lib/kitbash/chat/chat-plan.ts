import type { ChatPlanEntry } from "./chat-model";

/** The entries that are entries: a plan read back from storage may hold anything. */
const entriesOf = (entries: unknown): ChatPlanEntry[] =>
  Array.isArray(entries) ? entries.filter((entry) => typeof entry === "object" && entry !== null) : [];

/** Pure helper: how far a plan has come, and the entry to show for it (the one running, else the next unfinished). */
export function planProgress(entries: ChatPlanEntry[]): { done: number; total: number; current: ChatPlanEntry | null } {
  const list = entriesOf(entries);
  return {
    done: list.filter((entry) => entry.status === "done").length,
    total: list.length,
    current: list.find((entry) => entry.status === "running") ?? list.find((entry) => entry.status !== "done") ?? null,
  };
}
