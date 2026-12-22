import { addNotice, answerOutcome, chatRestore, createChatState, endTurn as endTurnIn, openQuestion, openQuestions, settleQuestion, startTurn as startTurnIn, stopWork, type ChatAnswer, type ChatEnd, type ChatOutcome, type ChatPart, type ChatQuestion, type ChatQuestionInput, type ChatState } from "./chat-model";

/** What `ask` resolves with when the asker took the question back, or the connection went away. */
export interface ChatWithdrawn {
  type: "withdrawn";
}

/** How a question ended, for whoever asked: the reader's answer (Stop gives `{ type: "cancel" }`), or withdrawn. */
export type ChatAskResult = ChatAnswer | ChatWithdrawn;

/** The part of an `AbortSignal` the store uses. */
export interface ChatAbortSignal {
  readonly aborted: boolean;
  addEventListener(type: "abort", listener: () => void, options?: { once?: boolean }): void;
  removeEventListener(type: "abort", listener: () => void): void;
}

export interface ChatAskOptions {
  /** Aborting it while the question is open withdraws the question. */
  signal?: ChatAbortSignal | null;
  /** The turn the question belongs to. Default: the oldest turn in flight. `null`: none, whatever is in flight. */
  turn?: number | null;
}

/** What `ask` returns: the promise of the answer, carrying the id of the question it opened. It never rejects. */
export interface ChatAsked extends Promise<ChatAskResult> {
  readonly id: string;
}

export interface ChatStoreOptions {
  /** A persisted state to start from. It goes through `chatRestore`: nothing in it is waiting on anyone. */
  initial?: ChatState;
}

export interface ChatStore {
  /** The current state. The same object until something changes. */
  get: () => ChatState;
  /** Calls `listener` synchronously with the new state after every change, once per state. Returns the unsubscribe function. */
  subscribe: (listener: (state: ChatState) => void) => () => void;
  /** Applies a pure change, for example a helper of `chat-model`. Questions are opened with `ask`, not here. */
  update: (fn: (state: ChatState) => ChatState) => void;
  /** Opens a question and resolves when it ends. Asked in a turn the reader already stopped, it is cancelled at once. */
  ask: (question: ChatQuestionInput, options?: ChatAskOptions) => ChatAsked;
  /** The reader's answer. False (and nothing happens) when it does not fit the question or the question has ended. */
  answer: (questionId: string, answer: ChatAnswer) => boolean;
  /** The asker takes an open question back (what an aborted `signal` does). False when it is not open. */
  withdraw: (questionId: string) => boolean;
  /** The page of a URL question reported it is finished: the question becomes answered. */
  complete: (questionId: string) => boolean;
  /** Ends a URL question that is still waiting for its page, without a claim about what happened there. */
  dismiss: (questionId: string) => boolean;
  /** Starts a turn with what the reader sent and returns its number, unique for the life of the store. */
  startTurn: (parts: ChatPart[]) => number;
  /** Ends a turn. `cancelled` and an error also cancel the questions opened during that turn. */
  endTurn: (turn: number, end: ChatEnd) => void;
  /** The reader pressed Stop: cancels every open options question, and the other questions of turns in flight. */
  stop: () => void;
  /** The connection is gone: withdraws every open question, stops what was running and says so in a failed notice. */
  close: (reason?: string) => void;
  /** Starts over, from `initial` or empty. Pending questions are withdrawn first. */
  reset: (initial?: ChatState) => void;
}

interface Pending {
  resolve: (result: ChatAskResult) => void;
  /** Stops listening to the asker's signal. */
  release: () => void;
}

interface Settlement {
  id: string;
  outcome: ChatOutcome;
  /** What the asker's promise resolves with. */
  result: ChatAskResult;
  /** Recorded on the question when the reader gave it. */
  answer?: ChatAnswer;
  label?: string;
}

interface Listener {
  fn: (state: ChatState) => void;
  active: boolean;
  /** The state it was last told about, so it never hears of one twice. */
  told: ChatState;
}

const PAGE_DONE = "The page reported it is finished";
const CONNECTION_LOST = "Connection lost";

const cancelled = (id: string): Settlement => ({ id, outcome: "cancelled", result: { type: "cancel" } });
const withdrawn = (id: string): Settlement => ({ id, outcome: "withdrawn", result: { type: "withdrawn" } });

/** A listener's error must not break the store or the other listeners, and must not vanish either. */
function report(error: unknown): void {
  const scope = globalThis as {
    reportError?: (error: unknown) => void;
    console?: { error: (...args: unknown[]) => void };
  };
  if (typeof scope.reportError === "function") scope.reportError(error);
  else scope.console?.error(error);
}

/** The reader's answer as the store keeps it: its own copy, holding only what an answer has. */
function ownAnswer(answer: ChatAnswer): ChatAnswer {
  if (answer.type === "option") return { type: "option", optionId: answer.optionId };
  if (answer.type === "text") return { type: "text", text: answer.text };
  if (answer.type !== "form") return { type: answer.type };
  const values = Object.entries(answer.values).map(([key, value]) => [key, Array.isArray(value) ? [...value] : value]);
  return { type: "form", values: Object.fromEntries(values) };
}

/** The highest turn number a state mentions, so new turns never reuse one. */
function lastTurn(state: ChatState): number {
  let max = 0;
  for (const turn of state.turns) max = Math.max(max, turn);
  for (const item of state.items)
    if ((item.kind === "message" || item.kind === "question") && typeof item.turn === "number")
      max = Math.max(max, item.turn);
  return Number.isFinite(max) ? Math.ceil(max) : 0;
}

/** What a promise resolves with when the record was ended by someone else's change (see `update`). */
function resultOf(question: ChatQuestion | undefined): ChatAskResult {
  if (question?.outcome === "answered" && question.answer) return question.answer;
  if (question?.outcome === "awaiting") return { type: "accept" };
  if (question?.outcome === "declined") return { type: "decline" };
  if (question?.outcome === "cancelled") return { type: "cancel" };
  return { type: "withdrawn" };
}

/** A protocol-neutral chat store: the state, its subscribers, and the pending questions. */
export function createChat(options: ChatStoreOptions = {}): ChatStore {
  let state = chatRestore(options.initial ?? createChatState());
  let turnSeq = lastTurn(state);
  let listeners: Listener[] = []; // replaced, never mutated: a notification walks the list it started with
  /** One entry per OPEN question, and nothing else. */
  const pending = new Map<string, Pending>();
  /** Turns that were in flight when the reader pressed Stop and have not ended yet. */
  const stopping = new Set<number>();

  let notifying = false;

  /**
   * Makes `next` the state and tells the listeners. A listener that changes the store is not called again from inside
   * its own call: the walk in progress goes on with the newest state, and a further round tells whoever has not heard
   * of it yet. So a listener always gets the current state, and never the same one twice.
   */
  const commit = (next: ChatState): void => {
    if (next === state) return;
    state = next;
    if (notifying) return;
    notifying = true;
    try {
      for (let walked: ChatState | undefined; walked !== state;) {
        walked = state;
        for (const listener of listeners) {
          if (!listener.active || listener.told === state) continue;
          listener.told = state;
          try {
            listener.fn(state);
          } catch (error) {
            report(error);
          }
        }
      }
    } finally {
      notifying = false;
    }
  };

  /**
   * The only code that ends an open question: the record and the promise change together, and only for a question
   * that is still pending, so the first settlement wins and nothing settles twice.
   */
  const settle = (from: ChatState, list: Settlement[]): ChatState => {
    let next = from;
    for (const { id, outcome, result, answer, label } of list) {
      const entry = pending.get(id);
      if (!entry) continue;
      pending.delete(id);
      next = settleQuestion(next, id, outcome, answer, label);
      entry.resolve(result);
      try {
        entry.release();
      } catch (error) {
        report(error); // a signal that cannot be let go of must not undo the settlement
      }
    }
    return next;
  };

  const find = (id: string): ChatQuestion | undefined => {
    for (let i = state.items.length - 1; i >= 0; i--) {
      const item = state.items[i];
      if (item.kind === "question" && item.id === id) return item;
    }
    return undefined;
  };

  /** After a change from outside: whatever it did to questions, the invariant holds again. */
  const reconcile = (next: ChatState): ChatState => {
    if (next.items === state.items) return next;
    let out = next;
    const open = new Map<string, ChatQuestion>();
    const seen = new Map<string, ChatQuestion>();
    for (const item of next.items) {
      if (item.kind !== "question") continue;
      seen.set(item.id, item);
      if (item.outcome !== undefined) continue;
      if (pending.has(item.id)) open.set(item.id, item);
      else out = settleQuestion(out, item.id, "cancelled"); // nobody is waiting for its answer
    }
    for (const id of [...pending.keys()]) {
      if (open.has(id)) continue;
      const record = seen.get(id);
      // the record already ended (or is gone), so this only lets the asker know how
      out = settle(out, [{ id, outcome: record?.outcome ?? "withdrawn", result: resultOf(record) }]);
    }
    return out;
  };

  const ask = (question: ChatQuestionInput, asked: ChatAskOptions = {}): ChatAsked => {
    const turn = asked.turn === null ? undefined : (asked.turn ?? question.turn ?? state.turns[0]);
    const signal = asked.signal ?? undefined;
    let next = openQuestion(state, { ...question, turn });
    const id = next.items[next.items.length - 1].id;
    let resolve!: (result: ChatAskResult) => void;
    const promise = new Promise<ChatAskResult>((done) => {
      resolve = done;
    });
    const onAbort = (): void => void withdraw(id);
    pending.set(id, { resolve, release: () => signal?.removeEventListener("abort", onAbort) });
    if (signal?.aborted) next = settle(next, [withdrawn(id)]);
    else if (turn !== undefined && stopping.has(turn)) next = settle(next, [cancelled(id)]);
    else if (signal) {
      try {
        signal.addEventListener("abort", onAbort, { once: true });
      } catch (error) {
        report(error); // the question stays open; only the asker's abort cannot reach it
      }
    }
    commit(next);
    return Object.assign(promise, { id });
  };

  const dismiss = (questionId: string): boolean => {
    if (find(questionId)?.outcome !== "awaiting") return false;
    commit(settleQuestion(state, questionId, "cancelled"));
    return true;
  };

  const answer = (questionId: string, given: ChatAnswer): boolean => {
    const question = find(questionId);
    if (!question) return false;
    // the card of an awaited page has one way out for the reader: its Dismiss, which is a cancel
    if (question.outcome === "awaiting") return given?.type === "cancel" ? dismiss(questionId) : false;
    if (!pending.has(questionId)) return false;
    const outcome = answerOutcome(question.ask, given);
    if (outcome === null) return false;
    // from here on the answer is the store's: what the caller does with its object afterwards changes nothing
    const kept = ownAnswer(given);
    commit(settle(state, [{ id: questionId, outcome, result: kept, answer: kept }]));
    return true;
  };

  const withdraw = (questionId: string): boolean => {
    if (!pending.has(questionId)) return false;
    commit(settle(state, [withdrawn(questionId)]));
    return true;
  };

  const complete = (questionId: string): boolean => {
    const question = find(questionId);
    if (!question || question.ask.type !== "url") return false;
    if (question.outcome === "awaiting") {
      commit(settleQuestion(state, questionId, "answered", undefined, PAGE_DONE));
      return true;
    }
    if (!pending.has(questionId)) return false;
    // the page finished before the reader said they would open it: the asker gets its accept now
    const accept: ChatAnswer = { type: "accept" };
    commit(settle(state, [{ id: questionId, outcome: "answered", result: accept, answer: accept, label: PAGE_DONE }]));
    return true;
  };

  const startTurn = (parts: ChatPart[]): number => {
    // past every number the state mentions too: `update` may have put turns there
    const turn = (turnSeq = Math.max(turnSeq, lastTurn(state)) + 1);
    commit(startTurnIn(state, turn, parts));
    return turn;
  };

  const endTurn = (turn: number, end: ChatEnd): void => {
    if (!state.turns.includes(turn)) return;
    stopping.delete(turn);
    const hard = end.kind === "error" || end.reason === "cancelled";
    const ended = hard ? openQuestions(state).filter((question) => question.turn === turn) : [];
    commit(
      settle(
        endTurnIn(state, turn, end),
        ended.map((question) => cancelled(question.id)),
      ),
    );
  };

  const stop = (): void => {
    const inFlight = new Set(state.turns);
    for (const turn of inFlight) stopping.add(turn);
    const stopped = openQuestions(state).filter(
      (question) => question.ask.type === "options" || (question.turn !== undefined && inFlight.has(question.turn)),
    );
    commit(
      settle(
        state,
        stopped.map((question) => cancelled(question.id)),
      ),
    );
  };

  const close = (reason?: string): void => {
    stopping.clear();
    let next = settle(
      state,
      openQuestions(state).map((question) => withdrawn(question.id)),
    );
    for (const item of next.items)
      if (item.kind === "question" && item.outcome === "awaiting") next = settleQuestion(next, item.id, "cancelled");
    const message = typeof reason === "string" && reason.trim() !== "" ? reason : CONNECTION_LOST;
    const turns = next.turns;
    // one notice for the lot: the last turn to end carries it and stops what was still running
    turns.forEach((turn, i) => {
      next = endTurnIn(
        next,
        turn,
        i < turns.length - 1 ? { kind: "stop", reason: "end_turn" } : { kind: "error", message },
      );
    });
    if (turns.length === 0) {
      // no turn to end, but a question, a page or a tool may have been waiting on the agent all the same
      next = stopWork(next);
      // a turn that has just failed with an error already told the reader; closing after it adds no second notice
      const last = next.items[next.items.length - 1];
      const told = last?.kind === "notice" && last.status === "failed" && last.reason === "error";
      if (next !== state)
        next = told
          ? { ...next, turn: "failed" }
          : { ...addNotice(next, { status: "failed", title: message, reason: "error" }), turn: "failed" };
    }
    commit(next);
  };

  const reset = (initial?: ChatState): void => {
    // a question that is pending here and still open in `initial` is recorded the way its asker hears it
    const from = settle(initial ?? createChatState(), [...pending.keys()].map(withdrawn));
    stopping.clear();
    const next = chatRestore(from);
    turnSeq = Math.max(turnSeq, lastTurn(next));
    // ids keep counting from where they were: an id from before the reset never names something new
    commit(next.seq < state.seq ? { ...next, seq: state.seq } : next);
  };

  return {
    get: () => state,
    subscribe: (fn) => {
      const listener: Listener = { fn, active: true, told: state };
      listeners = [...listeners, listener];
      return () => {
        listener.active = false;
        listeners = listeners.filter((other) => other !== listener);
      };
    },
    update: (fn) => commit(reconcile(fn(state))),
    ask,
    answer,
    withdraw,
    complete,
    dismiss,
    startTurn,
    endTurn,
    stop,
    close,
    reset,
  };
}
