// Where live.html's data comes from: GitHub's REST API, asked politely, or the recording when GitHub cannot be asked.
// A small framework-free store, as `createChat()` is: `get()` the state, `subscribe()` to changes, `start()` and
// `stop()` the polling. It asks for the runs with `If-None-Match`, follows the jobs of what is in flight, keeps the
// jobs of finished runs (they do not change), waits as long as the budget needs, and backs off when refused.
import type { LogLine } from "@/core";
import { changeLines, clock, historyLines, marks, type RunMark } from "./factory";
import {
  backoffDelay,
  inFlight,
  jobsUrl,
  jobsWanted,
  MAX_IN_FLIGHT,
  pollDelay,
  readRate,
  RESERVE,
  runsUrl,
  trimJob,
  trimRun,
  type GhJob,
  type GhRate,
  type GhRecording,
  type GhRun,
} from "./github";

/** Why the page is not showing fresh data from GitHub, in words for the reader. */
export interface LiveNotice {
  /** limited: GitHub refused (403, 429) and the page waits. offline: no answer. missing: no such public repository. */
  kind: "limited" | "offline" | "missing" | "error";
  title: string;
  detail?: string;
}

export interface LiveState {
  /** The repository asked for. */
  repo: string;
  /** loading: nothing to show yet. live: GitHub answered this session. recorded: the committed recording. */
  source: "loading" | "live" | "recorded";
  runs: GhRun[];
  /** Jobs by run id, for the runs whose jobs are known. */
  jobs: Record<string, GhJob[]>;
  /** The moment the data describes: the last answer from GitHub, or when the recording was made. */
  asOf: number;
  /** The recording's repository and time, while it is shown. */
  recorded?: { repo: string; at: string };
  rate?: GhRate;
  notice?: LiveNotice;
  /** When the next request will be made, while one is planned. */
  nextPollAt?: number;
  /** Requests made to GitHub since the page opened. */
  requests: number;
  log: LogLine[];
}

export interface LiveSourceOptions {
  repo: string;
  /** Show the recording and never ask GitHub (`?fixture=1`). */
  recordedOnly?: boolean;
  loadRecording: () => Promise<GhRecording>;
  fetch?: typeof fetch;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
  /** True while the page is hidden: a poll that falls due then waits for `wake()`. */
  hidden?: () => boolean;
  /** Where the jobs of finished runs are kept between visits. */
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
}

export interface LiveSource {
  get: () => LiveState;
  subscribe: (listener: (state: LiveState) => void) => () => void;
  start: () => void;
  stop: () => void;
  /** The page is visible again: make a poll that fell due while it was hidden. */
  wake: () => void;
}

/** Lines the log keeps. */
const LOG_MAX = 200;
/** Finished runs whose jobs are kept between visits, per repository. */
const KEEP_MAX = 40;

class Refused extends Error {
  constructor(
    readonly status: number,
    readonly retryAfter: number | undefined,
    readonly rate: GhRate | undefined,
  ) {
    super(`GitHub answered ${status}`);
  }
}
class Missing extends Error {}

export function createLiveSource(opts: LiveSourceOptions): LiveSource {
  const now = opts.now ?? (() => Date.now());
  const doFetch = opts.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>));
  const hidden = opts.hidden ?? (() => false);
  const storeKey = `kitbash.live.jobs:${opts.repo}`;

  let state: LiveState = { repo: opts.repo, source: "loading", runs: [], jobs: {}, asOf: now(), requests: 0, log: [] };
  const listeners = new Set<(s: LiveState) => void>();
  const set = (patch: Partial<LiveState>) => {
    state = { ...state, ...patch };
    for (const l of listeners) l(state);
  };
  const log = (lines: LogLine[]) => (lines.length ? state.log.concat(lines).slice(-LOG_MAX) : state.log);
  const note = (level: LogLine["level"], text: string): LogLine => ({
    id: `api:${state.requests}:${now()}:${text}`,
    time: clock(now()),
    level,
    source: "api.github.com",
    text,
  });

  /** The answers seen, by address: a 304 means the body kept here is still true. */
  const seen = new Map<string, { etag: string; body: unknown }>();
  /** Jobs fetched once their run had finished, by `id/attempt`: never asked for again. */
  const final = new Map<string, GhJob[]>(readKept());
  const finalKey = (r: Pick<GhRun, "id" | "run_attempt">) => `${r.id}/${r.run_attempt}`;
  let pollInterval: number | undefined;
  let failures = 0;
  let timer: unknown;
  let running = false;
  /** A poll is under way: another start() or wake() leaves it to finish and plan the next. */
  let polling = false;
  let dueWhileHidden = false;
  let before: Record<string, RunMark> | undefined;

  function readKept(): [string, GhJob[]][] {
    try {
      const kept = JSON.parse(opts.storage?.getItem(storeKey) ?? "{}");
      return Object.entries(kept).filter((e): e is [string, GhJob[]] => Array.isArray(e[1]));
    } catch {
      return [];
    }
  }
  function keep() {
    try {
      opts.storage?.setItem(storeKey, JSON.stringify(Object.fromEntries([...final].slice(-KEEP_MAX))));
    } catch {
      // storage full or refused: the jobs are fetched again next visit
    }
  }

  async function get<T>(url: string): Promise<T> {
    const known = seen.get(url);
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (known) headers["If-None-Match"] = known.etag;
    state = { ...state, requests: state.requests + 1 };
    const res = await doFetch(url, { headers, cache: "no-store" });
    const rate = readRate(res.headers) ?? state.rate;
    if (rate) state = { ...state, rate };
    const interval = Number(res.headers.get("x-poll-interval"));
    if (Number.isFinite(interval) && interval > 0) pollInterval = interval;
    if (res.status === 304 && known) return known.body as T;
    if (res.status === 403 || res.status === 429) {
      const retry = Number(res.headers.get("retry-after"));
      throw new Refused(res.status, Number.isFinite(retry) && retry > 0 ? retry : undefined, rate);
    }
    if (res.status === 404) throw new Missing();
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    const body = (await res.json()) as T;
    const etag = res.headers.get("etag");
    if (etag) seen.set(url, { etag, body });
    return body;
  }

  function schedule(ms: number) {
    if (!running) return;
    if (timer !== undefined) clearTimer(timer);
    state = { ...state, nextPollAt: now() + ms };
    timer = setTimer(() => {
      timer = undefined;
      if (hidden()) dueWhileHidden = true;
      else void poll();
    }, ms);
  }

  async function showRecording(notice?: LiveNotice) {
    if (state.source === "recorded" || state.source === "live") return;
    const rec = await opts.loadRecording();
    const at = Date.parse(rec.recordedAt);
    before = marks(rec.runs, rec.jobs);
    set({
      source: "recorded",
      runs: rec.runs,
      jobs: rec.jobs,
      asOf: at,
      recorded: { repo: rec.repo, at: rec.recordedAt },
      notice,
      log: historyLines(rec.runs, rec.jobs, at),
    });
  }

  async function poll() {
    if (!running || polling) return;
    polling = true;
    try {
      await pollOnce();
    } finally {
      polling = false;
    }
  }

  async function pollOnce() {
    try {
      const body = await get<{ workflow_runs: GhRun[] }>(runsUrl(opts.repo));
      const runs = body.workflow_runs.map(trimRun);
      const jobs: Record<string, GhJob[]> = {};
      for (const r of runs) {
        const kept = final.get(finalKey(r)) ?? (state.source === "live" ? state.jobs[r.id] : undefined);
        if (kept) jobs[r.id] = kept;
      }
      const spare = state.rate ? state.rate.remaining - RESERVE : Infinity;
      let refused: unknown;
      for (const id of jobsWanted(runs, (runId) => final.has(finalKey(runs.find((r) => r.id === runId)!)), spare)) {
        const run = runs.find((r) => r.id === id)!;
        try {
          jobs[id] = (await get<{ jobs: GhJob[] }>(jobsUrl(opts.repo, id))).jobs.map(trimJob);
          if (!inFlight(run)) final.set(finalKey(run), jobs[id]);
        } catch (e) {
          // what was fetched is still shown; the refusal decides the wait
          refused = e;
          break;
        }
      }
      keep();
      const t = now();
      const wasLive = state.source === "live";
      const lines: LogLine[] = [];
      if (!wasLive) lines.push(note("ok", `Live: ${runs.length} runs of ${opts.repo}`));
      else if (state.notice) lines.push(note("ok", "GitHub answers again"));
      lines.push(...(wasLive && before ? changeLines(before, runs, jobs, t) : historyLines(runs, jobs, t)));
      before = marks(runs, jobs);
      set({
        source: "live",
        runs,
        jobs,
        asOf: t,
        recorded: undefined,
        notice: undefined,
        log: log(lines),
      });
      if (refused) throw refused;
      failures = 0;
      const perPoll = 1 + Math.min(MAX_IN_FLIGHT, runs.filter(inFlight).length);
      schedule(pollDelay({ rate: state.rate, now: t, perPoll, pollInterval }));
      set({});
    } catch (e) {
      await failed(e);
    }
  }

  async function failed(e: unknown) {
    failures++;
    const t = now();
    if (e instanceof Missing) {
      running = false;
      set({
        source: state.source === "loading" ? "loading" : state.source,
        notice: {
          kind: "missing",
          title: `GitHub has no public repository ${opts.repo}`,
          detail:
            "Check the name in the address: ?repo=owner/name. Private repositories need a token this page does not take.",
        },
        log: log([note("fail", `404: no public repository ${opts.repo}`)]),
      });
      return;
    }
    const refused = e instanceof Refused ? e : undefined;
    const wait = backoffDelay({ retryAfter: refused?.retryAfter, rate: refused?.rate, now: t, failures });
    const next = clock(t + wait);
    const stale = state.source === "live" ? " The figures are from the last answer." : "";
    const notice: LiveNotice = refused
      ? {
          kind: "limited",
          title:
            refused.status === 429 || refused.rate?.remaining !== 0
              ? `GitHub asked this page to slow down (${refused.status})`
              : "GitHub's hourly limit for your address is used up",
          detail: `Without signing in, GitHub allows ${refused.rate?.limit ?? 60} requests an hour from one address, shared by every page and tool that uses it. Trying again at ${next}.${stale}`,
        }
      : {
          kind: e instanceof TypeError ? "offline" : "error",
          title: e instanceof TypeError ? "GitHub cannot be reached" : `GitHub failed: ${(e as Error).message}`,
          detail: `Trying again at ${next}.${stale}`,
        };
    if (state.source === "loading") await showRecording(notice);
    set({
      notice,
      log: log([note(refused ? "warn" : "fail", `${notice.title}; next try at ${next}`)]),
    });
    schedule(wait);
    set({});
  }

  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start() {
      if (running) return;
      if (opts.recordedOnly) {
        void showRecording();
        return;
      }
      running = true;
      // started again soon after a stop (React mounts twice in development): keep to the plan rather than ask early
      if (polling) return;
      const due = (state.nextPollAt ?? 0) - now();
      if (due > 0) schedule(due);
      else void poll();
    },
    stop() {
      running = false;
      if (timer !== undefined) clearTimer(timer);
      timer = undefined;
    },
    wake() {
      if (!dueWhileHidden || !running) return;
      dueWhileHidden = false;
      void poll();
    },
  };
}
