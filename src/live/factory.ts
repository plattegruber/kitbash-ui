// GitHub Actions seen as a factory: the edge where GitHub's runs, jobs and steps become Kitbash stations, items,
// table rows, figures and log lines. Every function here is pure: data in, data out.
import {
  formatDuration,
  formatPercent,
  quantile,
  type FloorItem,
  type FloorStation,
  type KeyValueItem,
  type LogLine,
  type PipelineStage,
  type Status,
  type TableCell,
  type TableColumn,
  type TableRow,
} from "@/core";
import { ghStatus, inFlight, RECENT_PER_WORKFLOW, type GhJob, type GhRun, type GhStep } from "./github";

/** A job or a step: whichever a workflow's stations are made of. */
export interface Stage {
  /** Stable across runs of one workflow: from the name. */
  key: string;
  name: string;
  status: GhStep["status"];
  conclusion: GhStep["conclusion"];
  started_at?: string | null;
  completed_at?: string | null;
}

/** The steps every job has that do no work of the workflow's own. */
const HOUSEKEEPING = /^(?:Set up job|Complete job|Post .*)$/;

const ms = (iso?: string | null) => (iso ? Date.parse(iso) : NaN);
const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "step";

/**
 * Which machine does a stage's work, read from its name: building is a `press`; an accessibility audit, a review or
 * an approval a `gate`; deploying or publishing a `dock`; testing and checking a `scanner`; anything else a `machine`.
 * The first that matches wins, in that order of the words (an "a11y check" is a gate, a "Deploy build" a dock).
 */
export function stationVariant(name: string): FloorStation["variant"] {
  // what is in brackets says where or how ("both docs pages"), not what: it decides only when the rest does not
  const short = name.replace(/\s*\([^)]*\)/g, "");
  const kind = variantOf(short);
  return kind === "machine" && short !== name ? variantOf(name) : kind;
}

function variantOf(name: string): FloorStation["variant"] {
  const n = name.toLowerCase();
  if (/\b(?:a11y|accessibility|axe|review|approv\w*|audit|policy|security|codeql)\b/.test(n)) return "gate";
  if (/\b(?:deploy\w*|pages|publish\w*|release|ship)\b/.test(n)) return "dock";
  if (/\b(?:build\w*|compile\w*|bundle)\b/.test(n)) return "press";
  if (/\b(?:tests?|testing|check\w*|lint\w*|types?|typecheck|format\w*|rules|e2e|end to end|verify|spec)\b/.test(n))
    return "scanner";
  return "machine";
}

/**
 * A stage's name as a station's label: `Run actions/checkout@v4` is "checkout", `Run npm ci` is "npm ci", what is in
 * brackets goes, and the rest is cut at 22 characters.
 */
export function stepLabel(name: string): string {
  let n = name.replace(/^Run\s+/, "").trim();
  const action = /^[\w.-]+\/([\w.-]+)(?:\/[\w./-]+)?@[\w.-]+$/.exec(n);
  if (action) n = action[1];
  n = n.replace(/\s*\([^)]*\)\s*$/, "").trim() || name;
  return n.length > 22 ? `${n.slice(0, 21).trimEnd()}…` : n;
}

/**
 * The stages of one run: its jobs when it has more than one, else the steps of its one job less the set-up and
 * clean-up every job has (or the job itself while it has no steps yet). Keys repeat for no two stages.
 */
export function stagesOf(jobs: GhJob[] | undefined): Stage[] {
  if (!jobs?.length) return [];
  const source: Omit<Stage, "key">[] =
    jobs.length > 1
      ? jobs
      : (jobs[0].steps ?? []).filter((s) => !HOUSEKEEPING.test(s.name)).length
        ? (jobs[0].steps ?? []).filter((s) => !HOUSEKEEPING.test(s.name))
        : [jobs[0]];
  // a repeated name takes the next number free, so no two stations share an id: "Build", "Build" and "Build 2" are
  // build, build-2 and build-2-2
  const taken = new Set<string>();
  return source.map((s) => {
    const base = slug(s.name);
    let key = base;
    for (let n = 2; taken.has(key); n++) key = `${base}-${n}`;
    taken.add(key);
    return {
      key,
      name: s.name,
      status: s.status,
      conclusion: s.conclusion,
      started_at: s.started_at,
      completed_at: s.completed_at,
    };
  });
}

const stageStatus = (s: Stage) => ghStatus(s.status, s.conclusion);
const stageMs = (s: Stage) => ms(s.completed_at) - ms(s.started_at);
/** How long a run took (or has taken, by `now`). */
export const runMs = (r: GhRun, now: number) =>
  (inFlight(r) ? now : ms(r.updated_at)) - ms(r.run_started_at ?? r.created_at);

/** Where a run stands: the stage it is at, by key, and its status there. */
export interface RunPlace {
  at: string;
  status: Status;
}

/**
 * Where a run is in its stages. In flight: the stage that is running, else the first that has not finished (a run
 * that has not started stands at the first). Finished: the stage that failed or was stopped, else the last one that
 * ran (a branch build whose deploy job was skipped stops at the build). Undefined with no stages.
 */
export function runPlace(run: GhRun, jobs: GhJob[] | undefined): RunPlace | undefined {
  const stages = stagesOf(jobs);
  if (!stages.length) return undefined;
  const status = ghStatus(run.status, run.conclusion);
  if (inFlight(run)) {
    const here =
      stages.find((s) => s.status === "in_progress") ?? stages.find((s) => s.status !== "completed") ?? stages.at(-1)!;
    return { at: here.key, status };
  }
  const stopped = stages.find((s) =>
    ["failure", "timed_out", "startup_failure", "cancelled", "action_required"].includes(s.conclusion ?? ""),
  );
  const ran = stages.filter((s) => s.conclusion !== "skipped" && s.started_at);
  return { at: (stopped ?? ran.at(-1) ?? stages[0]).key, status };
}

/** One production line: a workflow, its stations and the runs on it. */
export interface Line {
  workflow: string;
  /** The run the stations were read from: the newest whose jobs are known that passed or failed, else finished, else any. */
  from?: GhRun;
  stations: FloorStation[];
  items: FloorItem[];
  /** Item id ("#412") → run id. */
  runOf: Record<string, number>;
  /** The newest run in flight: the one the line follows. */
  highlight?: string;
}

export const itemId = (run: Pick<GhRun, "run_number">) => `#${run.run_number}`;

/** What a station shows while nothing is at it: what its stage did in the run the line was read from. */
const STAGE_DETAIL: Partial<Record<Status, string>> = { idle: "Skipped" };
/** Of several runs at one station, the one whose status the station shows. */
const LOUDEST: Status[] = ["running", "blocked", "queued", "failed"];

/**
 * Every workflow among `runs` as a line, the longest first (the wide place on the page is its), then the busiest. Its
 * stations are the stages of its newest run with known jobs that passed or failed, each a machine chosen by
 * `stationVariant`, its second line the median time the stage took. On it stand the runs in flight and the newest
 * `RECENT_PER_WORKFLOW` finished runs whose jobs are known, each where `runPlace` puts it (a stage the workflow no
 * longer has falls back to the nearest one before it that it has). A station shows the loudest run at it (running,
 * blocked, queued, failed), else what its stage did in the run it was read from.
 */
export function workflowLines(runs: GhRun[], jobs: Record<string, GhJob[]>): Line[] {
  const byWorkflow = new Map<string, GhRun[]>();
  for (const r of runs) byWorkflow.set(r.name, [...(byWorkflow.get(r.name) ?? []), r]);
  return [...byWorkflow.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([workflow, mine]): Line => {
      const known = mine.filter((r) => jobs[r.id]?.length);
      // a run that was cancelled or skipped says little about its stages: read them from one that passed or failed
      const judged = (r: GhRun) => ["done", "failed"].includes(ghStatus(r.status, r.conclusion));
      const from = known.find(judged) ?? known.find((r) => !inFlight(r)) ?? known[0];
      const stages = stagesOf(from && jobs[from.id]);
      const keys = stages.map((s) => s.key);
      const durations = new Map<string, number[]>();
      for (const r of known)
        for (const s of stagesOf(jobs[r.id]))
          if (s.conclusion === "success" && Number.isFinite(stageMs(s)))
            durations.set(s.key, [...(durations.get(s.key) ?? []), stageMs(s)]);

      const shown = [
        ...known.filter(inFlight),
        ...known.filter((r) => !inFlight(r)).slice(0, RECENT_PER_WORKFLOW),
      ].sort((a, b) => b.id - a.id);
      const items: FloorItem[] = [];
      const runOf: Record<string, number> = {};
      for (const r of shown) {
        const place = runPlace(r, jobs[r.id]);
        if (!place || !keys.length) continue;
        let at = place.at;
        if (!keys.includes(at)) {
          const mineKeys = stagesOf(jobs[r.id]).map((s) => s.key);
          const before = mineKeys.slice(0, Math.max(0, mineKeys.indexOf(at))).reverse();
          at = before.find((k) => keys.includes(k)) ?? keys[0];
        }
        items.push({ id: itemId(r), at, status: place.status });
        runOf[itemId(r)] = r.id;
      }

      const stations: FloorStation[] = stages.map((s) => {
        const here = items.filter((i) => i.at === s.key).map((i) => i.status ?? "queued");
        const loud = LOUDEST.find((st) => here.includes(st));
        const status = loud ?? stageStatus(s);
        const times = durations.get(s.key);
        return {
          id: s.key,
          label: stepLabel(s.name),
          status,
          variant: stationVariant(s.name),
          detail: loud
            ? undefined
            : times?.length
              ? `${formatDuration(quantile(times, 0.5) / 1000)} median`
              : STAGE_DETAIL[status],
        };
      });
      const following = mine.find(inFlight);
      return {
        workflow,
        from,
        stations,
        items,
        runOf,
        highlight: following && runOf[itemId(following)] ? itemId(following) : undefined,
      };
    })
    .sort((a, b) => b.stations.length - a.stations.length);
}

/** The figures over the runs listed. Times are milliseconds. */
export interface LiveStats {
  /** Runs created since `since`. */
  today: number;
  /** Of finished runs that passed or failed, the share that passed. Undefined with none. */
  passRate?: number;
  /** How many runs the pass rate is of. */
  judged: number;
  /** The workflow that sets the pace (the longest median among those with three finished runs or more), and that median. */
  medianOf?: string;
  median?: number;
  /** The longest any job waited for a runner (still waiting, when `waiting`). */
  longestWait?: number;
  waiting: boolean;
}

/**
 * The figures over the runs listed (the newest `RUNS_PER_PAGE`): runs since `since`, the pass rate of those that
 * passed or failed, the median duration of the slowest workflow, and the longest wait for a runner: a job's start
 * less its creation, from the jobs that are known, or `now` less its creation for one still queued.
 */
export function liveStats(runs: GhRun[], jobs: Record<string, GhJob[]>, now: number, since: number): LiveStats {
  const today = runs.filter((r) => ms(r.created_at) >= since).length;
  const judgedRuns = runs.filter((r) => ["done", "failed"].includes(ghStatus(r.status, r.conclusion)));
  const passed = judgedRuns.filter((r) => ghStatus(r.status, r.conclusion) === "done").length;
  const counts = new Map<string, number[]>();
  for (const r of judgedRuns) counts.set(r.name, [...(counts.get(r.name) ?? []), runMs(r, now)]);
  // the line that sets the pace: of the workflows with a few finished runs, the one whose median run is longest
  const medians = [...counts.entries()].map(([name, times]) => ({
    name,
    n: times.length,
    median: quantile(times, 0.5),
  }));
  const enough = medians.filter((m) => m.n >= 3);
  const pace = (enough.length ? enough : medians).sort((a, b) => b.median - a.median)[0];
  let longestWait: number | undefined;
  let waiting = false;
  const wait = (value: number, still: boolean) => {
    if (!Number.isFinite(value) || value < 0) return;
    if (longestWait === undefined || value > longestWait) {
      longestWait = value;
      waiting = still;
    }
  };
  for (const r of runs) {
    const js = jobs[r.id];
    if (js?.length)
      for (const j of js) {
        if (j.conclusion === "skipped") continue;
        if (j.started_at) wait(ms(j.started_at) - ms(j.created_at), false);
        else if (j.status === "queued") wait(now - ms(j.created_at), true);
      }
    else if (r.status === "queued") wait(now - ms(r.created_at), true);
  }
  return {
    today,
    passRate: judgedRuns.length ? passed / judgedRuns.length : undefined,
    judged: judgedRuns.length,
    medianOf: pace?.name,
    median: pace?.median,
    longestWait,
    waiting,
  };
}

/** "45s", "16m 40s", "2h 05m"; "–" for nothing. */
export const took = (value: number | undefined) =>
  value === undefined || !Number.isFinite(value) ? "–" : formatDuration(value / 1000);

/** "just now", "4m ago", "3h ago", "2d ago". */
export function ago(then: number, now: number): string {
  const s = Math.max(0, Math.round((now - then) / 1000));
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

/** "14:02:11", in the reader's time. */
export const clock = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour12: false });

/** A run's state in words: "Passed", "Failed", "Running", "Queued", "Waiting", or what GitHub called it. */
export function runWords(run: Pick<GhRun, "status" | "conclusion">): string {
  const status = ghStatus(run.status, run.conclusion);
  const words: Record<Status, string> = {
    done: "Passed",
    failed: run.conclusion === "timed_out" ? "Timed out" : "Failed",
    running: "Running",
    queued: "Queued",
    blocked: run.conclusion === "action_required" ? "Needs approval" : "Waiting",
    idle: run.conclusion ? run.conclusion[0].toUpperCase() + run.conclusion.slice(1).replace(/_/g, " ") : "Idle",
  };
  return words[status];
}

export const RUN_COLUMNS: TableColumn[] = [
  { id: "run", label: "Run", sortable: true, width: "w-28" },
  { id: "title", label: "Commit" },
  { id: "branch", label: "Branch", width: "w-44" },
  { id: "status", label: "Status", sortable: true, width: "w-32" },
  { id: "took", label: "Took", numeric: true, sortable: true, width: "w-24" },
  { id: "started", label: "Started", numeric: true, sortable: true, width: "w-24" },
];

/** The runs as table rows, by GitHub run id. Text is GitHub's, cut short: a table cell is drawn as text. */
export function runRows(runs: GhRun[], now: number): TableRow[] {
  const cut = (text: string, n: number) => (text.length > n ? `${text.slice(0, n - 1).trimEnd()}…` : text);
  return runs.map((r) => {
    const started = ms(r.run_started_at ?? r.created_at);
    const cells: Record<string, TableCell> = {
      run: { text: `${r.name} ${itemId(r)}`, sortValue: r.id },
      title: cut(r.display_title.split("\n")[0], 60),
      branch: cut(r.head_branch ?? "–", 28),
      status: { text: runWords(r), status: ghStatus(r.status, r.conclusion) },
      took: { text: took(runMs(r, now)), sortValue: runMs(r, now) },
      started: { text: ago(started, now), sortValue: started },
    };
    return { id: String(r.id), cells };
  });
}

/** A run's stages as a pipeline, each with the time it took. */
export function runStages(jobs: GhJob[] | undefined, now: number): PipelineStage[] {
  return stagesOf(jobs).map((s) => {
    const status = stageStatus(s);
    const end = s.completed_at ? ms(s.completed_at) : now;
    return {
      id: s.key,
      label: stepLabel(s.name),
      status,
      detail: s.started_at && status !== "idle" ? took(end - ms(s.started_at)) : runWords(s),
    };
  });
}

/** A run's particulars, for the inspector. */
export function runFacts(run: GhRun, now: number): KeyValueItem[] {
  return [
    { label: "Workflow", value: run.name },
    { label: "Branch", value: run.head_branch ?? "–" },
    { label: "Event", value: run.event },
    { label: "Commit", value: run.head_sha.slice(0, 7), numeric: true },
    ...(run.actor ? [{ label: "By", value: run.actor.login }] : []),
    { label: "Started", value: ago(ms(run.run_started_at ?? run.created_at), now) },
    { label: inFlight(run) ? "Running for" : "Took", value: took(runMs(run, now)), numeric: true },
    ...(run.run_attempt > 1 ? [{ label: "Attempt", value: String(run.run_attempt), numeric: true }] : []),
  ];
}

/** The figures as the page's stat row shows them. */
export function statFigures(s: LiveStats) {
  return {
    today: String(s.today),
    passRate: s.passRate === undefined ? "–" : formatPercent(s.passRate),
    median: took(s.median),
    longestWait: took(s.longestWait),
  };
}

/** What the log knows of a run: enough to tell when it changed. */
export interface RunMark {
  status: GhRun["status"];
  conclusion: GhRun["conclusion"];
  /** The stage it is at, by name, while in flight. */
  stage?: string;
}

/** Each run's mark, by run id. */
export function marks(runs: GhRun[], jobs: Record<string, GhJob[]>): Record<string, RunMark> {
  const out: Record<string, RunMark> = {};
  for (const r of runs) {
    const place = inFlight(r) ? runPlace(r, jobs[r.id]) : undefined;
    const stage = place && stagesOf(jobs[r.id]).find((s) => s.key === place.at)?.name;
    out[r.id] = { status: r.status, conclusion: r.conclusion, stage };
  }
  return out;
}

const LEVEL: Record<Status, LogLine["level"]> = {
  done: "ok",
  failed: "fail",
  blocked: "warn",
  running: "tool",
  queued: "info",
  idle: "warn",
};

/** One line about a run in the state its mark says, at time `t`. */
function runLine(r: GhRun, m: RunMark, jobs: GhJob[] | undefined, t: number, now: number): LogLine {
  const status = ghStatus(m.status, m.conclusion);
  const where = runPlace(r, jobs);
  const stage = where && stagesOf(jobs).find((s) => s.key === where.at);
  let text: string;
  if (status === "done") text = `passed in ${took(runMs(r, now))} on ${r.head_branch ?? "–"}`;
  else if (status === "failed") text = stage ? `failed at ${stepLabel(stage.name)}` : "failed";
  else if (status === "running") text = m.stage ? `at ${stepLabel(m.stage)}` : "started";
  else if (status === "queued") text = `queued on ${r.head_branch ?? "–"} (${r.event})`;
  else if (status === "blocked") text = "waits for an approval";
  else
    text = `${runWords(m).toLowerCase()}${stage && m.conclusion === "cancelled" ? ` at ${stepLabel(stage.name)}` : ""}`;
  return {
    id: `${r.id}:${r.run_attempt}:${m.status}:${m.conclusion ?? ""}:${m.stage ?? ""}`,
    time: clock(t),
    level: LEVEL[status],
    source: `${r.name} ${itemId(r)}`,
    text,
  };
}

/** The newest `count` runs as the log starts: one line each for how it ended, or where it is, in the order they last changed. */
export function historyLines(runs: GhRun[], jobs: Record<string, GhJob[]>, now: number, count = 12): LogLine[] {
  const m = marks(runs, jobs);
  return runs
    .slice(0, count)
    .sort((a, b) => ms(a.updated_at) - ms(b.updated_at))
    .map((r) => runLine(r, m[r.id], jobs[r.id], ms(r.updated_at), now));
}

/**
 * What changed between two polls, one line per change: a run that is new, one that started, moved to another stage or
 * finished. A run that has left the list is not news. `now` is when the change was seen.
 */
export function changeLines(
  before: Record<string, RunMark>,
  runs: GhRun[],
  jobs: Record<string, GhJob[]>,
  now: number,
): LogLine[] {
  const after = marks(runs, jobs);
  const lines: LogLine[] = [];
  for (const r of [...runs].reverse()) {
    const was = before[r.id];
    const is = after[r.id];
    if (was && was.status === is.status && was.conclusion === is.conclusion && was.stage === is.stage) continue;
    lines.push(runLine(r, is, jobs[r.id], now, now));
  }
  return lines;
}
