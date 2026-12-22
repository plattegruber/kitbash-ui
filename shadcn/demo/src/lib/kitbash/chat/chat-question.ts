import { type IconName } from "../ui/icon";
import type { ChatAskOption } from "./chat-model";

/* ── tables ── */

type Intent = ChatAskOption["intent"];

/** The icon that leads an option. A neutral one has none: a gap keeps the words of a stack in line. */
const INTENT_ICON: Record<Intent, IconName | null> = { allow: "check", reject: "close", neutral: null };
const intentOf = (option: ChatAskOption | undefined): Intent =>
  option && Object.hasOwn(INTENT_ICON, option.intent) ? option.intent : "neutral";

/**
 * The option that moves the work forward, if a card has one: the one marked `recommended` (the first such), else the
 * first option, unless it rejects or is remembered ("always"). Order is the agent's and may lead with either; then
 * no option is primary and order alone carries the agent's default. Returns the option's id, or null.
 */
export function primaryOption(options: ChatAskOption[]): string | null {
  const all = Array.isArray(options) ? options.filter(Boolean) : [];
  const recommended = all.find((option) => option.recommended === true && typeof option.id === "string");
  if (recommended) return recommended.id;
  const first = all[0];
  if (!first || typeof first.id !== "string") return null;
  return intentOf(first) !== "reject" && first.lasting !== true ? first.id : null;
}

/* ── the guard against answers nobody meant ── */

/** How long after an answer, or after a question's controls appeared, a press is taken for an accident (ms). */
export const ANSWER_GUARD_MS = 400;

/** The part of a click or key event the guard reads. */
export interface AnswerEvent {
  /** A click's count: 2 for the second click of a double click. */
  detail?: number;
  /** A key held down. */
  repeat?: boolean;
}

export interface AnswerGuardState {
  /** The time of the press (ms). */
  now: number;
  /** When an answer was last reported or a question's controls last appeared, on the same clock; null: never. */
  changed: number | null;
}

/**
 * Pure helper: whether a press on an answer control should be dropped. A second click of a double click, a held
 * key, and anything within `ANSWER_GUARD_MS` of the last change are accidents: after an answer the next question
 * moves up under the pointer, and a question that has just appeared has not been read.
 */
export function shouldIgnoreAnswer(event: AnswerEvent, state: AnswerGuardState): boolean {
  if ((event.detail ?? 0) > 1 || event.repeat === true) return true;
  if (state.changed === null) return false;
  const since = state.now - state.changed;
  // a clock that went backwards says nothing about how long ago it was
  return since >= 0 && since < ANSWER_GUARD_MS;
}

export interface AnswerGuard {
  /** An answer was reported, or controls appeared: presses are dropped for a moment. */
  touch(): void;
  /** Whether this press should be dropped. */
  ignore(event: AnswerEvent): boolean;
}

/** The guard's memory: when things last changed. `now` is the clock (default `Date.now`). */
export function createAnswerGuard(now: () => number = Date.now): AnswerGuard {
  let changed: number | null = null;
  return {
    touch: () => void (changed = now()),
    ignore: (event) => shouldIgnoreAnswer(event, { now: now(), changed }),
  };
}
