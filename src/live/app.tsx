// Kitbash live: a real repository's GitHub Actions as a factory. Each workflow is a line whose stations are its jobs
// (or the steps of its one job), and each run a crate at the stage it has reached. The data comes from GitHub's
// public REST API, unauthenticated, from the browser (src/live/source.ts), or from the recording beside it; what it
// means in Kitbash's words is decided in src/live/factory.ts. This file only lays it out.
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { cn, createTheme, nextSort, sortRows, type Status, type TableSort } from "@/core";
import {
  AppFrame,
  Button,
  Callout,
  DataTable,
  EmptyState,
  ExternalLink,
  FactoryFloor,
  Field,
  Input,
  KeyValues,
  LogStream,
  Meter,
  Panel,
  Stat,
  StatRow,
  StatusLamp,
  Switch,
  useTheme,
} from "@/react";
import {
  clock,
  liveStats,
  RUN_COLUMNS,
  runFacts,
  runRows,
  runStages,
  runWords,
  statFigures,
  workflowLines,
  type Line,
} from "./factory";
import { actionsUrl, DEFAULT_REPO, ghStatus, inFlight, parseRepo, type GhRun } from "./github";
import { createLiveSource, type LiveState } from "./source";

// the same key as the example app's, so the Night switch carries over between the two pages
const theme = createTheme({ storageKey: "kitbash.example.theme" });
const params = new URLSearchParams(location.search);
const asked = params.get("repo");
const REPO = parseRepo(asked) ?? DEFAULT_REPO;
/** `?fixture=1` shows the recording and asks GitHub nothing: the accessibility audit and CI use it. */
const RECORDED_ONLY = params.get("fixture") === "1";

const source = createLiveSource({
  repo: REPO,
  recordedOnly: RECORDED_ONLY,
  loadRecording: () => import("./fixture.json").then((m) => m.default as never),
  hidden: () => document.visibilityState === "hidden",
  storage: typeof localStorage === "undefined" ? null : localStorage,
});

/** The run chosen in the address: `#run/51155163588`. */
const readHash = () => Number(/^#run\/(\d+)$/.exec(location.hash)?.[1]) || undefined;

function useSelectedRun(): [number | undefined, (id: number | undefined) => void] {
  const [id, setId] = useState(readHash);
  useEffect(() => {
    const on = () => setId(readHash());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const select = (next: number | undefined) => {
    history.replaceState(null, "", next ? `#run/${next}` : location.pathname + location.search);
    setId(next);
  };
  return [id, select];
}

/** Where the page's data stands, for the lamp in the bar. */
function sourceLamp(s: LiveState): { status: Status; label: string } {
  if (s.notice?.kind === "missing") return { status: "failed", label: "No such repository" };
  if (s.source === "loading") return { status: "queued", label: "Asking GitHub" };
  if (s.notice?.kind === "limited") return { status: "blocked", label: "Rate limited" };
  if (s.notice) return { status: "failed", label: "Offline" };
  if (s.source === "recorded") return { status: "idle", label: "Recorded" };
  return { status: "done", label: `Live · ${clock(s.asOf)}` };
}

const recordedWhen = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  });

/** A phone's width: the lines are drawn at a smaller unit there, so their labels stay readable against the machines. */
const NARROW = typeof matchMedia === "undefined" ? undefined : matchMedia("(max-width: 40rem)");
const useNarrow = () =>
  useSyncExternalStore(
    (on) => (NARROW?.addEventListener("change", on), () => NARROW?.removeEventListener("change", on)),
    () => !!NARROW?.matches,
  );

export function App() {
  const state = useSyncExternalStore(source.subscribe, source.get);
  const narrow = useNarrow();
  const dark = useTheme(theme).theme === "dark";
  const [selected, select] = useSelectedRun();
  const [sort, setSort] = useState<TableSort>();

  useEffect(() => {
    source.start();
    const wake = () => document.visibilityState === "visible" && source.wake();
    document.addEventListener("visibilitychange", wake);
    return () => {
      document.removeEventListener("visibilitychange", wake);
      source.stop();
    };
  }, []);
  useEffect(() => {
    document.title = `${REPO} · Kitbash live`;
  }, []);

  const repo = state.recorded?.repo ?? REPO;
  const lines = useMemo(() => workflowLines(state.runs, state.jobs), [state.runs, state.jobs]);
  const midnight = new Date(state.asOf);
  midnight.setHours(0, 0, 0, 0);
  const stats = liveStats(state.runs, state.jobs, state.asOf, midnight.getTime());
  const figures = statFigures(stats);
  const rows = runRows(state.runs, state.asOf);
  const chosen = state.runs.find((r) => r.id === selected);
  const shown = chosen ?? state.runs.find(inFlight) ?? state.runs[0];
  const lamp = sourceLamp(state);
  const flying = state.runs.filter(inFlight).length;

  /** A press on a floor: a run's crate opens that run; a station, the newest run that stands at it. */
  const onFloor = (line: Line) => (id: string) => {
    const run = line.runOf[id] ?? line.runOf[line.items.find((i) => i.at === id)?.id ?? ""] ?? line.from?.id;
    if (run) select(run);
  };

  return (
    <AppFrame
      className="tx-grain [&>[data-part=bar]]:flex-wrap"
      bar={
        <>
          <a
            href="example.html"
            className="flex min-w-0 items-center gap-2.5 py-2 outline-none focus-visible:focus-ring"
          >
            <Mark />
            <span className="flex min-w-0 flex-col leading-tight">
              <h1 className="label text-sm font-bold tracking-[0.16em] whitespace-nowrap">Kitbash live</h1>
              <span className="hidden truncate text-xs text-ink-3 sm:block">GitHub Actions as a factory</span>
            </span>
          </a>
          <StatusLamp status={lamp.status} label={lamp.label} className="text-xs" />
          <div className="ml-auto flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 py-2">
            {state.rate ? (
              <Meter
                className="w-56"
                size="sm"
                label="GitHub requests"
                value={state.rate.remaining / Math.max(1, state.rate.limit)}
                valueLabel={`${state.rate.remaining} / ${state.rate.limit} left`}
                tone={state.rate.remaining / Math.max(1, state.rate.limit) < 0.2 ? "warn" : "info"}
              />
            ) : (
              <span className="label text-xs text-ink-3">
                {state.source === "recorded" ? "No requests: recorded" : "GitHub requests: –"}
              </span>
            )}
            <a
              href="example.html"
              className="label text-xs text-ink-2 underline-offset-4 outline-none hover:text-ink hover:underline focus-visible:focus-ring"
            >
              Example app
            </a>
            <Switch checked={dark} onChange={(on) => theme.set(on ? "dark" : "light")}>
              <span className="label">Night</span>
            </Switch>
          </div>
        </>
      }
    >
      <div className="mx-auto flex w-full max-w-[120rem] flex-col gap-4 p-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="text-lg leading-6 font-semibold text-ink">
              <ExternalLink href={actionsUrl(repo)}>{repo}</ExternalLink>
            </h2>
            <p className="max-w-3xl text-sm text-ink-2">
              The newest {state.runs.length || 30} workflow runs, read from GitHub's public API. Each workflow is a
              line: its stations are its jobs, or the steps of its one job, and each run a crate at the stage it has
              reached.
              {RECORDED_ONLY ? "" : " Asked at most once a minute, less when the hourly budget is short."}
            </p>
          </div>
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const next = parseRepo(new FormData(e.currentTarget).get("repo")?.toString());
              if (next) location.search = `?repo=${next}`;
            }}
          >
            <Field label="Public repository (owner/name)">
              <Input
                name="repo"
                defaultValue={REPO}
                className="w-64"
                spellCheck={false}
                autoComplete="off"
                required
                pattern="\s*[A-Za-z0-9][A-Za-z0-9\-]{0,38}/[A-Za-z0-9._\-]{1,100}\s*"
                title="owner/name, e.g. plattegruber/kitbash-ui"
              />
            </Field>
            <Button type="submit">Show</Button>
          </form>
        </div>

        <Notices state={state} />

        <section aria-label="The runs in four figures" className="rounded-sm border border-edge bg-surface">
          <StatRow columns={4}>
            <Stat label="Runs today" value={figures.today} unit={`of ${state.runs.length} listed`} />
            <Stat label="Pass rate" value={figures.passRate} unit={`of ${stats.judged} passed or failed`} />
            <Stat label={`Median ${stats.medianOf ?? ""} run`} value={figures.median} lowerIsBetter />
            <Stat
              label={stats.waiting ? "Waiting for a runner" : "Longest wait for a runner"}
              value={figures.longestWait}
              lowerIsBetter
            />
          </StatRow>
        </section>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          {lines.length ? (
            lines.map((line, i) => (
              <Panel
                key={line.workflow}
                level={3}
                code={`L-${String(i + 1).padStart(2, "0")}`}
                title={line.workflow}
                actions={<LineCaption line={line} />}
                flush
              >
                {line.stations.length ? (
                  <div className="flex justify-center p-2">
                    <FactoryFloor
                      fit
                      unit={narrow ? 16 : i === 0 ? 26 : 30}
                      title={line.workflow.toUpperCase()}
                      stations={line.stations}
                      items={line.items}
                      highlight={line.highlight}
                      selected={
                        shown && line.runOf[`#${shown.run_number}`] === shown.id ? `#${shown.run_number}` : undefined
                      }
                      rovers={0}
                      onSelect={onFloor(line)}
                      className={cn("w-full", i === 0 ? "max-h-[34rem]" : "max-h-[26rem]")}
                    />
                  </div>
                ) : (
                  <EmptyState
                    className="m-3"
                    title="No jobs read yet"
                    detail="The stations appear once one of its runs' jobs has been fetched."
                  />
                )}
              </Panel>
            ))
          ) : (
            <EmptyState
              className="xl:col-span-2"
              title={
                state.notice ? "Nothing to show" : state.source === "loading" ? "Asking GitHub" : "No workflow runs"
              }
              detail={
                state.notice
                  ? state.notice.title
                  : state.source === "loading"
                    ? "The newest runs and their jobs arrive in a moment."
                    : "This repository has no GitHub Actions runs to show."
              }
            />
          )}
        </div>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Panel level={3} code="R-01" title="Recent runs" flush>
            <DataTable
              label={`The newest workflow runs of ${repo}`}
              columns={RUN_COLUMNS}
              rows={sortRows(rows, sort)}
              sort={sort}
              selectedId={shown ? String(shown.id) : undefined}
              onSort={(c) => setSort(nextSort(sort, c))}
              onSelect={(id) => select(Number(id))}
              empty="No runs yet."
            />
          </Panel>
          <div className="flex min-w-0 flex-col gap-4">
            {shown ? (
              <RunPanel run={shown} state={state} chosen={!!chosen} />
            ) : (
              <EmptyState title="No run to show" detail="A run opens here once GitHub has listed one." />
            )}
            <Panel
              level={3}
              code="E-01"
              title="What changed"
              actions={<span className="num text-xs text-ink-3">{flying} in flight</span>}
              flush
            >
              <LogStream lines={state.log} className="h-72" />
            </Panel>
          </div>
        </div>

        <p className="text-xs text-ink-3">
          Status mapping: queued, requested and pending are <em>queued</em>; in progress is <em>running</em>; waiting
          and action required are <em>blocked</em>; success is <em>done</em>; failure, timed out and startup failure are{" "}
          <em>failed</em>; cancelled, skipped, neutral and stale are <em>idle</em>. Built with Kitbash from its barrels,
          as an app would be: <code className="num">src/live/</code>.
        </p>
      </div>
    </AppFrame>
  );
}

/** Why the figures are not fresh from GitHub, when they are not. */
function Notices({ state }: { state: LiveState }) {
  const { notice, recorded } = state;
  const other = recorded && recorded.repo !== state.repo;
  if (recorded)
    return (
      <Callout
        status={notice?.kind === "limited" ? "blocked" : notice ? "failed" : undefined}
        title={
          notice
            ? `${notice.title}. Showing a recording${other ? ` of ${recorded.repo}` : ""} instead.`
            : `Recorded: ${recorded.repo} as GitHub answered on ${recordedWhen(recorded.at)}`
        }
        detail={
          notice
            ? `${notice.detail ?? ""} The recording was made on ${recordedWhen(recorded.at)}; nothing in it moves.`
            : "Nothing here is live: ?fixture=1 shows the recording committed with the page. Drop it from the address to ask GitHub."
        }
      />
    );
  if (!notice) return null;
  return (
    <Callout status={notice.kind === "limited" ? "blocked" : "failed"} title={notice.title} detail={notice.detail} />
  );
}

function LineCaption({ line }: { line: Line }) {
  if (!line.from) return null;
  const moving = line.items.filter((i) => i.status === "running").length;
  return (
    <span className="num text-xs text-ink-3">
      {line.stations.length} stations · from #{line.from.run_number}
      {moving ? ` · ${moving} running` : ""}
    </span>
  );
}

function RunPanel({ run, state, chosen }: { run: GhRun; state: LiveState; chosen: boolean }) {
  const stages = runStages(state.jobs[run.id], state.asOf);
  const status = ghStatus(run.status, run.conclusion);
  return (
    <Panel
      level={3}
      code="I-01"
      title={`${chosen ? "" : inFlight(run) ? "In flight · " : "Newest · "}${run.name} #${run.run_number}`}
      actions={<StatusLamp status={status} label={runWords(run)} className="text-xs" />}
      footer={<ExternalLink href={run.html_url}>Open this run on GitHub</ExternalLink>}
    >
      <div className="flex flex-col gap-3">
        <p className="text-sm text-ink">{run.display_title.split("\n")[0]}</p>
        <KeyValues items={runFacts(run, state.asOf)} />
        {stages.length ? (
          <ol aria-label="Stages" className="flex flex-col border-t border-line pt-2">
            {stages.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-0.5">
                <span className="flex min-w-0 items-center gap-2 text-xs text-ink">
                  <StatusLamp size="sm" status={s.status} showLabel={false} />
                  <span className="truncate">{s.label}</span>
                </span>
                <span className="num shrink-0 text-xs text-ink-3">{s.detail}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-xs text-ink-3">Its jobs have not been fetched: open it on GitHub to see them.</p>
        )}
      </div>
    </Panel>
  );
}

/** The mark: the example's saw-tooth roof, one bay lit. */
function Mark() {
  return (
    <svg viewBox="0 0 24 24" className="size-7 shrink-0" aria-hidden>
      <path
        d="M3 21V10l5-4v4l5-4v4l5-4v15Z"
        fill="var(--color-surface)"
        stroke="var(--color-ink)"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M18 6V2h3v19" fill="none" stroke="var(--color-ink)" strokeWidth="1.5" />
      <path d="M7 21v-5h4v5" fill="var(--color-signal)" stroke="var(--color-ink)" strokeWidth="1.5" />
    </svg>
  );
}
