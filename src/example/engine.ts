// A scripted foreman. It plays "beats" into a real Kitbash chat store (`createChat`), the same store a live agent
// connection would drive: streamed text, thoughts, tool calls with diffs and output, a plan, questions that wait for
// the reader and branch on their answer, notices. Nothing is sent anywhere; the scripts are canned.
import {
  addNotice,
  appendChunk,
  findTool,
  setPlan,
  upsertTool,
  type ChatAskOption,
  type ChatNoticeInput,
  type ChatPlanEntry,
  type ChatStore,
  type ChatToolContent,
  type Status,
} from "@/core";

export interface ToolStep {
  /** Script-local id. Repeat it in a later beat to finish a tool that was left open. */
  id: string;
  title?: string;
  /** read, edit, execute, search, fetch, agent, … */
  kind?: string;
  /** How long it runs before it finishes, in ms at normal pace. */
  ms?: number;
  input?: unknown;
  diff?: { path: string; old: string | null; next: string };
  /** Text output, shown as the tool's result. */
  output?: string;
  /** How it ends. Default done. */
  status?: Status;
  /** Start it and move on; a later beat with the same id finishes it. */
  open?: boolean;
  /** Script-local id of the tool this one runs inside (a sub-agent's call). */
  in?: string;
}

export interface Ask {
  title: string;
  detail?: string;
  options: ChatAskOption[];
  /** Script-local id of the tool the question is about: it reads blocked until the question ends. */
  about?: string;
}

export type Beat =
  /** Streamed agent text (Markdown). `in` puts it inside a sub-agent's tool. */
  | { say: string; in?: string }
  | { think: string }
  | { tool: ToolStep }
  | { plan: ChatPlanEntry[] }
  /** A question. The beats under the chosen option's id play next. `pick` answers it at once (for history). */
  | { ask: Ask; then?: Record<string, Beat[]>; pick?: string }
  /** Several questions open at once, answered in any order. `then` gets each chosen option id (undefined if stopped). */
  | { asks: Ask[]; then?: (picks: (string | undefined)[]) => Beat[] }
  | { notice: ChatNoticeInput }
  | { pause: number }
  /** Something for the page to do: open a sheet, move a card, switch a tab. */
  | { effect: string; arg?: unknown };

export interface Reply {
  match: RegExp;
  beats: Beat[] | ((text: string) => Beat[]);
}

export interface Script {
  /** Turns that already happened: played instantly when the page opens. */
  history: { user?: string; beats: Beat[] }[];
  replies: Reply[];
  /** What the foreman does with anything no reply matches. */
  fallback: (text: string) => Beat[];
}

export interface Runner {
  /** One turn: what the reader typed, then the matching beats. */
  send: (text: string) => Promise<void>;
  /** A turn the foreman starts on its own (a ping, a digest). */
  push: (beats: Beat[]) => Promise<void>;
  /** The reader pressed Stop. */
  stop: () => void;
  /** Plays the script's history instantly. Call once. */
  replay: () => Promise<void>;
}

export interface RunnerOptions {
  onEffect?: (name: string, arg: unknown) => void;
  /** Multiplies every delay. 1 = normal; 0 = instant. */
  pace?: number;
}

const ASKED = /^\s*$/;

export function beatsFor(script: Script, text: string): Beat[] {
  const r = script.replies.find((x) => x.match.test(text));
  if (!r) return script.fallback(text);
  return typeof r.beats === "function" ? r.beats(text) : r.beats;
}

/** Splits text into the pieces a streaming model would send: a word or two at a time, keeping whitespace. */
export function pieces(text: string): string[] {
  return (
    text.match(/\S+\s*|\s+/g)?.reduce<string[]>((out, w, i) => {
      if (i % 2 && out.length) out[out.length - 1] += w;
      else out.push(w);
      return out;
    }, []) ?? [text]
  );
}

export function createRunner(store: ChatStore, script: Script, options: RunnerOptions = {}): Runner {
  let run = 0;
  let stopped = false;
  let wake: (() => void) | null = null;
  let pace = options.pace ?? 1;

  const sleep = (ms: number) =>
    pace === 0 || stopped
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
          const t = setTimeout(done, ms * pace);
          function done() {
            clearTimeout(t);
            wake = null;
            resolve();
          }
          wake = done;
        });

  async function play(beats: Beat[], prefix: string, msg: { n: number }): Promise<void> {
    const callId = (id: string) => `${prefix}:${id}`;
    const parentOf = (id?: string) => (id ? findTool(store.get(), callId(id))?.id : undefined);
    for (const beat of beats) {
      if (stopped) return;
      if ("say" in beat) {
        const messageId = `${prefix}:m${msg.n++}`;
        const parentId = parentOf(beat.in);
        for (const piece of pieces(beat.say)) {
          if (stopped) return;
          store.update((s) => appendChunk(s, "agent", { type: "text", text: piece }, { messageId, parentId }));
          await sleep(22 + (piece.length % 5) * 6);
        }
      } else if ("think" in beat) {
        const messageId = `${prefix}:t${msg.n++}`;
        for (const piece of pieces(beat.think)) {
          if (stopped) return;
          store.update((s) => appendChunk(s, "thought", { type: "text", text: piece }, { messageId }));
          await sleep(14);
        }
      } else if ("tool" in beat) {
        const t = beat.tool;
        const toolCallId = callId(t.id);
        const exists = !!findTool(store.get(), toolCallId);
        if (!exists)
          store.update((s) =>
            upsertTool(s, {
              toolCallId,
              title: t.title,
              toolKind: t.kind ?? "other",
              status: "running",
              input: t.input,
              parentId: parentOf(t.in),
            }),
          );
        if (t.open && !exists) {
          await sleep(120);
          continue;
        }
        await sleep(t.ms ?? 700);
        const content: ChatToolContent[] = [];
        if (t.diff) content.push({ type: "diff", path: t.diff.path, oldText: t.diff.old, newText: t.diff.next });
        if (t.output) content.push({ type: "parts", parts: [{ type: "text", text: t.output }] });
        store.update((s) =>
          upsertTool(s, {
            toolCallId,
            ...(t.title && { title: t.title }),
            status: t.status ?? "done",
            ...(content.length && { content }),
            ...(t.diff && { locations: [{ path: t.diff.path }] }),
          }),
        );
        await sleep(160);
      } else if ("plan" in beat) {
        store.update((s) => setPlan(s, beat.plan));
        await sleep(200);
      } else if ("ask" in beat) {
        const asked = store.ask({
          title: beat.ask.title,
          detail: beat.ask.detail,
          ask: { type: "options", options: beat.ask.options },
          toolId: parentOf(beat.ask.about),
        });
        if (beat.pick) store.answer(asked.id, { type: "option", optionId: beat.pick });
        const result = await asked;
        if (result.type === "option" && beat.then?.[result.optionId])
          await play(beat.then[result.optionId], prefix, msg);
        else if (result.type !== "option") return;
      } else if ("asks" in beat) {
        const asked = beat.asks.map((a) =>
          store.ask({ title: a.title, detail: a.detail, ask: { type: "options", options: a.options } }),
        );
        const results = await Promise.all(asked);
        const picks = results.map((r) => (r.type === "option" ? r.optionId : undefined));
        if (beat.then) await play(beat.then(picks), prefix, msg);
      } else if ("notice" in beat) {
        store.update((s) => addNotice(s, beat.notice));
      } else if ("pause" in beat) {
        await sleep(beat.pause);
      } else if ("effect" in beat) {
        options.onEffect?.(beat.effect, beat.arg);
      }
    }
  }

  async function turn(user: string | undefined, beats: Beat[]) {
    stopped = false;
    const prefix = `r${++run}`;
    const n = store.startTurn(user && !ASKED.test(user) ? [{ type: "text", text: user }] : []);
    await sleep(450);
    await play(beats, prefix, { n: 0 });
    store.endTurn(n, { kind: "stop", reason: stopped ? "cancelled" : "end_turn" });
  }

  return {
    send: (text) => turn(text, beatsFor(script, text)),
    push: (beats) => turn(undefined, beats),
    stop: () => {
      stopped = true;
      store.stop();
      wake?.();
    },
    replay: async () => {
      const keep = pace;
      pace = 0;
      for (const h of script.history) await turn(h.user, h.beats);
      pace = keep;
    },
  };
}
