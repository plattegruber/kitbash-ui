// The GitHub Actions REST API as this page uses it: the few fields it reads, what GitHub's words mean in Kitbash's
// six statuses, and how often it may ask. Pure, and free of imports that need a bundler, so the recorder
// (scripts/record-live.mjs) runs it in plain Node.
import type { Status } from "@/core";

export const API = "https://api.github.com";
/** The repository the page shows when the address names none, and the one the recording is of. */
export const DEFAULT_REPO = "plattegruber/kitbash-ui";
/** How many recent runs one request lists. */
export const RUNS_PER_PAGE = 30;
/** Never ask more often than this, whatever the budget allows. */
export const POLL_MIN_MS = 60_000;
/** Requests kept back from the hourly budget, so a reload still has something to start with. */
export const RESERVE = 5;
/** Completed runs per workflow whose jobs are fetched (once each: a finished run does not change). */
export const RECENT_PER_WORKFLOW = 3;
/** At most this many runs in flight are followed job by job; more are listed but not placed on the floor. */
export const MAX_IN_FLIGHT = 6;
/** The longest a failing source waits before it tries again. */
export const BACKOFF_MAX_MS = 30 * 60_000;

/** A run status as GitHub writes it. */
export type GhRunStatus = "queued" | "in_progress" | "completed" | "waiting" | "requested" | "pending";
/** A conclusion as GitHub writes it; `null` until the run or step has finished. */
export type GhConclusion =
  | "success"
  | "failure"
  | "neutral"
  | "cancelled"
  | "skipped"
  | "timed_out"
  | "action_required"
  | "stale"
  | "startup_failure"
  | null;

/** One workflow run: the fields of `GET /repos/{owner}/{repo}/actions/runs` that the page reads. */
export interface GhRun {
  id: number;
  /** The workflow's name, e.g. "CI". */
  name: string;
  workflow_id: number;
  run_number: number;
  run_attempt: number;
  event: string;
  status: GhRunStatus;
  conclusion: GhConclusion;
  head_branch: string | null;
  head_sha: string;
  /** The first line of the commit message, or the pull request's title. Someone else's words: show them as text. */
  display_title: string;
  html_url: string;
  created_at: string;
  updated_at: string;
  run_started_at?: string;
  actor?: { login: string };
}

export interface GhStep {
  name: string;
  number: number;
  status: GhRunStatus;
  conclusion: GhConclusion;
  started_at?: string | null;
  completed_at?: string | null;
}

/** One job of a run: the fields of `GET /repos/{owner}/{repo}/actions/runs/{id}/jobs` that the page reads. */
export interface GhJob {
  id: number;
  run_id: number;
  name: string;
  status: GhRunStatus;
  conclusion: GhConclusion;
  created_at: string;
  started_at?: string | null;
  completed_at?: string | null;
  html_url: string;
  steps?: GhStep[];
}

/** What the `x-ratelimit-*` headers said. `reset` is in seconds since the epoch, as GitHub sends it. */
export interface GhRate {
  limit: number;
  remaining: number;
  reset: number;
}

/** A recorded set of responses, committed as `src/live/fixture.json`. */
export interface GhRecording {
  about: string;
  repo: string;
  /** When it was recorded (ISO 8601): the page's "now" while it shows the recording. */
  recordedAt: string;
  runs: GhRun[];
  /** Jobs by run id. */
  jobs: Record<string, GhJob[]>;
}

/**
 * GitHub's words in Kitbash's six statuses. A status that is not `completed` decides alone; a completed one goes by
 * its conclusion.
 *
 * | GitHub                                     | Status    |
 * | ------------------------------------------ | --------- |
 * | `queued`, `requested`, `pending`           | `queued`  |
 * | `in_progress`                              | `running` |
 * | `waiting`, conclusion `action_required`    | `blocked` |
 * | conclusion `success`                       | `done`    |
 * | `failure`, `timed_out`, `startup_failure`  | `failed`  |
 * | `cancelled`, `skipped`, `neutral`, `stale` | `idle`    |
 */
export function ghStatus(status: GhRunStatus | string, conclusion: GhConclusion | string = null): Status {
  switch (status) {
    case "queued":
    case "requested":
    case "pending":
      return "queued";
    case "in_progress":
      return "running";
    case "waiting":
      return "blocked";
    case "completed":
      break;
    default:
      return "idle";
  }
  switch (conclusion) {
    case "success":
      return "done";
    case "failure":
    case "timed_out":
    case "startup_failure":
      return "failed";
    case "action_required":
      return "blocked";
    default:
      return "idle";
  }
}

/** True while GitHub may still change the run: anything not completed. */
export const inFlight = (run: Pick<GhRun, "status">) => run.status !== "completed";

/** `owner/name` when `text` is one (GitHub's own rules for the two parts), else null. */
export function parseRepo(text: string | null | undefined): string | null {
  const m = /^\s*([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})\s*$/.exec(text ?? "");
  if (!m || m[2] === "." || m[2] === "..") return null;
  return `${m[1]}/${m[2]}`;
}

export const runsUrl = (repo: string) => `${API}/repos/${repo}/actions/runs?per_page=${RUNS_PER_PAGE}`;
export const jobsUrl = (repo: string, runId: number) => `${API}/repos/${repo}/actions/runs/${runId}/jobs?per_page=100`;
export const repoUrl = (repo: string) => `https://github.com/${repo}`;
export const actionsUrl = (repo: string) => `https://github.com/${repo}/actions`;

/** Only the fields the page reads, from a run as the API returned it. */
export function trimRun(r: GhRun): GhRun {
  return {
    id: r.id,
    name: r.name,
    workflow_id: r.workflow_id,
    run_number: r.run_number,
    run_attempt: r.run_attempt,
    event: r.event,
    status: r.status,
    conclusion: r.conclusion,
    head_branch: r.head_branch,
    head_sha: r.head_sha,
    display_title: r.display_title,
    html_url: r.html_url,
    created_at: r.created_at,
    updated_at: r.updated_at,
    run_started_at: r.run_started_at,
    actor: r.actor ? { login: r.actor.login } : undefined,
  };
}

/** Only the fields the page reads, from a job as the API returned it. */
export function trimJob(j: GhJob): GhJob {
  return {
    id: j.id,
    run_id: j.run_id,
    name: j.name,
    status: j.status,
    conclusion: j.conclusion,
    created_at: j.created_at,
    started_at: j.started_at,
    completed_at: j.completed_at,
    html_url: j.html_url,
    steps: j.steps?.map((s) => ({
      name: s.name,
      number: s.number,
      status: s.status,
      conclusion: s.conclusion,
      started_at: s.started_at,
      completed_at: s.completed_at,
    })),
  };
}

/** The rate limit from a response's headers, or undefined when it sent none. */
export function readRate(headers: { get(name: string): string | null }): GhRate | undefined {
  const limit = Number(headers.get("x-ratelimit-limit"));
  const remaining = Number(headers.get("x-ratelimit-remaining"));
  const reset = Number(headers.get("x-ratelimit-reset"));
  if (!headers.get("x-ratelimit-remaining") || ![limit, remaining, reset].every(Number.isFinite)) return undefined;
  return { limit, remaining, reset };
}

/**
 * The runs whose jobs to ask for, newest first: every run in flight (up to `MAX_IN_FLIGHT`), each poll; and the
 * newest `RECENT_PER_WORKFLOW` completed runs of each workflow, once, unless `known` already holds their final jobs.
 * When the budget is short (`spare` requests), runs in flight come first and the rest wait.
 */
export function jobsWanted(runs: GhRun[], known: (runId: number) => boolean, spare = Infinity): number[] {
  const flying = runs.filter(inFlight).slice(0, MAX_IN_FLIGHT);
  const perWorkflow = new Map<string, number>();
  const recent: GhRun[] = [];
  for (const r of runs) {
    if (inFlight(r)) continue;
    const n = perWorkflow.get(r.name) ?? 0;
    if (n >= RECENT_PER_WORKFLOW) continue;
    perWorkflow.set(r.name, n + 1);
    if (!known(r.id)) recent.push(r);
  }
  return [...flying, ...recent].slice(0, Math.max(0, spare)).map((r) => r.id);
}

/**
 * How long to wait before the next poll. Never under `POLL_MIN_MS` or GitHub's `x-poll-interval`; beyond that, spread
 * what is left of the hourly budget (less `RESERVE`) over the time until it resets, at `perPoll` requests a poll.
 * With nothing to spare, wait for the reset.
 */
export function pollDelay(opts: { rate?: GhRate; now: number; perPoll: number; pollInterval?: number }): number {
  const floor = Math.max(POLL_MIN_MS, (opts.pollInterval ?? 0) * 1000);
  if (!opts.rate) return floor;
  const untilReset = Math.max(0, opts.rate.reset * 1000 - opts.now);
  const perPoll = Math.max(1, opts.perPoll);
  const spare = opts.rate.remaining - RESERVE;
  if (spare < perPoll) return Math.max(floor, untilReset + 1000);
  return Math.max(floor, Math.ceil(untilReset / Math.floor(spare / perPoll)));
}

/**
 * How long to wait after GitHub refused (403, 429) or the network failed, the `failures`-th time in a row (from 1).
 * GitHub's `retry-after` (seconds) wins; a spent budget waits for its reset; anything else doubles from a minute up
 * to `BACKOFF_MAX_MS`, as GitHub asks for its secondary rate limits.
 */
export function backoffDelay(opts: { retryAfter?: number; rate?: GhRate; now: number; failures: number }): number {
  if (opts.retryAfter && opts.retryAfter > 0) return Math.max(POLL_MIN_MS, opts.retryAfter * 1000);
  if (opts.rate && opts.rate.remaining === 0) return Math.max(POLL_MIN_MS, opts.rate.reset * 1000 - opts.now + 1000);
  return Math.min(BACKOFF_MAX_MS, POLL_MIN_MS * 2 ** Math.max(0, opts.failures - 1));
}
