// What a whole chat says about itself (`chatSummary`): its status and the word for it, its title, the plan, the
// context gauge and the questions waiting. Pure and small, apart from the frame that draws it (`chat.ts`), so a view
// that only reads a chat (a lamp, a critter's pose) does not install the chat.

import { formatNumber, formatPercent } from "../format";
import { STATUS_META, type Status, type Tone } from "../status";
import { showMarks } from "../ui/marks";
import { isOpenQuestion, type ChatItem, type ChatQuestion, type ChatState } from "./chat-model";
import { planProgress } from "./chat-plan";

export interface ChatSummaryUsage {
  /** How full the context is, 0–1. */
  value: number;
  /** The same as text: "42%". */
  valueLabel: string;
  /** `warn` from 80 %, `fail` from 95 %, else `neutral`. */
  tone: Tone;
  /** In words, for a tooltip or a screen reader: "84,000 of 200,000 tokens". */
  detail: string;
  /** What the session has cost so far, when the agent says ("$0.42"). */
  cost?: string;
}

export interface ChatSummary {
  /** `blocked` while a question is open, else the turn's status. */
  status: Status;
  /** The word for it: "Ready", "Working", "Needs you", "Failed". */
  label: string;
  /** The session's title, when it has one. */
  title?: string;
  /** Null when the agent has not said how large its context is. */
  usage: ChatSummaryUsage | null;
  /** Null when there is no plan. `current` is the title of the entry being worked on. */
  plan: { done: number; total: number; current?: string } | null;
  /** How many questions are waiting on the reader. */
  questions: number;
  /** The question that has waited longest: the one the jump buttons go to. */
  oldestQuestionId: string | null;
  /** Its title on one line, as the row above the composer shows it. */
  oldestQuestionTitle: string | null;
}

const WORDS: Partial<Record<Status, string>> = {
  idle: "Ready",
  running: "Working",
  blocked: "Needs you",
  failed: "Failed",
};
const isStatus = (value: unknown): value is Status => typeof value === "string" && Object.hasOwn(STATUS_META, value);
/** One line of someone else's words: marks that reorder letters written out, line breaks and runs of spaces closed up. */
const line = (value: unknown): string =>
  typeof value === "string" ? showMarks(value).replace(/\s+/g, " ").trim() : "";
const amount = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;

const summaries = new WeakMap<ChatState, ChatSummary>();

/**
 * Pure helper: the few facts the frame around a transcript shows, read from the state. The same state gives the
 * same object, so views drawn from it are the same too. Words the agent supplied (titles, the cost) come back with
 * direction marks written out (`showMarks`).
 */
export function chatSummary(state: ChatState): ChatSummary {
  const known = summaries.get(state);
  if (known) return known;
  const items: ChatItem[] = Array.isArray(state.items) ? state.items : [];
  let questions = 0;
  let oldest: ChatQuestion | null = null;
  for (const item of items) {
    if (typeof item !== "object" || item === null || !isOpenQuestion(item)) continue;
    questions++;
    oldest ??= item;
  }
  const status: Status = questions > 0 ? "blocked" : isStatus(state.turn) ? state.turn : "idle";

  let usage: ChatSummaryUsage | null = null;
  const size = amount(state.usage?.size);
  if (state.usage && size > 0) {
    const used = amount(state.usage.used);
    const value = Math.min(1, used / size);
    const cost = line(state.usage.cost);
    usage = {
      value,
      valueLabel: formatPercent(value),
      tone: value >= 0.95 ? "fail" : value >= 0.8 ? "warn" : "neutral",
      detail: `${formatNumber(used)} of ${formatNumber(size)} tokens`,
      ...(cost !== "" && { cost }),
    };
  }

  let plan: ChatSummary["plan"] = null;
  if (Array.isArray(state.plan) && state.plan.length > 0) {
    const { done, total, current } = planProgress(state.plan);
    const title = line(current?.title);
    if (total > 0) plan = { done, total, ...(title !== "" && { current: title }) };
  }

  const title = line(state.title);
  const summary: ChatSummary = {
    status,
    label: WORDS[status] ?? STATUS_META[status].label,
    ...(title !== "" && { title }),
    usage,
    plan,
    questions,
    oldestQuestionId: oldest ? oldest.id : null,
    oldestQuestionTitle: oldest ? line(oldest.title) || "Question" : null,
  };
  summaries.set(state, summary);
  return summary;
}
