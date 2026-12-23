// live.html: GitHub Actions mapped onto Kitbash, on the recording of this repository (src/live/fixture.json).
import { describe, expect, it } from "vitest";
import { STATUSES } from "@/core";
import {
  changeLines,
  historyLines,
  liveStats,
  marks,
  runPlace,
  runRows,
  runStages,
  stagesOf,
  stationVariant,
  stepLabel,
  workflowLines,
} from "@/live/factory";
import recording from "@/live/fixture.json";
import {
  backoffDelay,
  BACKOFF_MAX_MS,
  ghStatus,
  jobsWanted,
  MAX_IN_FLIGHT,
  parseRepo,
  POLL_MIN_MS,
  pollDelay,
  RECENT_PER_WORKFLOW,
  RESERVE,
  type GhJob,
  type GhRecording,
  type GhRun,
} from "@/live/github";
import { createLiveSource } from "@/live/source";

const rec = recording as unknown as GhRecording;
const AT = Date.parse(rec.recordedAt);
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const run = (number: number, name = "CI") => rec.runs.find((r) => r.run_number === number && r.name === name)!;

/** The recording with CI #61 put back to the moment its unit tests were running. */
function midRun() {
  const runs = clone(rec.runs);
  const jobs = clone(rec.jobs);
  const r = runs.find((x) => x.name === "CI" && x.run_number === 61)!;
  Object.assign(r, { status: "in_progress", conclusion: null });
  const job = jobs[r.id][0];
  Object.assign(job, { status: "in_progress", conclusion: null, completed_at: null });
  for (const s of job.steps!) {
    if (s.number === 7) Object.assign(s, { status: "in_progress", conclusion: null, completed_at: null });
    if (s.number > 7) Object.assign(s, { status: "queued", conclusion: null, started_at: null, completed_at: null });
  }
  return { runs, jobs, r };
}

describe("GitHub's words as Kitbash statuses", () => {
  it("maps every status and conclusion onto the six", () => {
    expect(ghStatus("queued")).toBe("queued");
    expect(ghStatus("requested")).toBe("queued");
    expect(ghStatus("pending")).toBe("queued");
    expect(ghStatus("in_progress")).toBe("running");
    expect(ghStatus("waiting")).toBe("blocked");
    expect(ghStatus("completed", "action_required")).toBe("blocked");
    expect(ghStatus("completed", "success")).toBe("done");
    for (const c of ["failure", "timed_out", "startup_failure"]) expect(ghStatus("completed", c)).toBe("failed");
    for (const c of ["cancelled", "skipped", "neutral", "stale", null]) expect(ghStatus("completed", c)).toBe("idle");
    expect(ghStatus("something new")).toBe("idle");
  });

  it("reads owner/name and nothing else from the address", () => {
    expect(parseRepo("plattegruber/kitbash-ui")).toBe("plattegruber/kitbash-ui");
    expect(parseRepo(" a/b.c ")).toBe("a/b.c");
    for (const bad of [null, "", "kitbash", "a/b/c", "a/..", "-a/b", "a/b?x=1", "../x"])
      expect(parseRepo(bad)).toBeNull();
  });
});

describe("stations", () => {
  it("picks the machine by what the stage does", () => {
    expect(stationVariant("Build")).toBe("press");
    expect(stationVariant("Run npx vite build --base ./")).toBe("press");
    expect(stationVariant("Unit and DOM tests")).toBe("scanner");
    expect(stationVariant("Types (core, React shell, Svelte shell)")).toBe("scanner");
    expect(stationVariant("Design rules from AGENTS.md")).toBe("scanner");
    expect(stationVariant("Chat end to end (both docs pages, scripted agent)")).toBe("scanner");
    expect(stationVariant("Accessibility audit (axe, both themes)")).toBe("gate");
    expect(stationVariant("Await review approval")).toBe("gate");
    expect(stationVariant("deploy")).toBe("dock");
    expect(stationVariant("Run actions/upload-pages-artifact@v3")).toBe("dock");
    expect(stationVariant("Run npm ci")).toBe("machine");
    expect(stationVariant("Registry and llms.txt are up to date")).toBe("machine");
  });

  it("labels a stage in a few words", () => {
    expect(stepLabel("Run actions/checkout@v4")).toBe("checkout");
    expect(stepLabel("Run npm ci")).toBe("npm ci");
    expect(stepLabel("Types (core, React shell, Svelte shell)")).toBe("Types");
    expect(stepLabel("Registry items install and compile on their own").length).toBeLessThanOrEqual(22);
  });

  it("makes a one-job workflow's steps the stations, set-up and clean-up left out", () => {
    const stages = stagesOf(rec.jobs[run(61).id]);
    expect(stages.map((s) => s.name)).not.toContain("Set up job");
    expect(stages.some((s) => s.name.startsWith("Post "))).toBe(false);
    expect(stages).toHaveLength(12);
    expect(new Set(stages.map((s) => s.key)).size).toBe(12);
  });

  it("makes a many-job workflow's jobs the stations", () => {
    expect(stagesOf(rec.jobs[run(62, "Pages").id]).map((s) => s.key)).toEqual(["build", "deploy"]);
  });

  it("gives each stage a key of its own, also where a repeated name meets one that ends in a number", () => {
    const job = rec.jobs[run(62, "Pages").id][0];
    const named = (...names: string[]) => names.map((name, i) => ({ ...job, id: i + 1, name }));
    // a FactoryFloor throws on two stations with one id
    expect(stagesOf(named("Build", "Build", "Build 2", "Build")).map((s) => s.key)).toEqual([
      "build",
      "build-2",
      "build-2-2",
      "build-3",
    ]);
  });
});

describe("the recording as lines", () => {
  const lines = workflowLines(rec.runs, rec.jobs);
  const ci = lines.find((l) => l.workflow === "CI")!;
  const pages = lines.find((l) => l.workflow === "Pages")!;

  it("draws one line per workflow, each run on it at a station it has", () => {
    expect(lines.map((l) => l.workflow)).toEqual(["CI", "Pages"]);
    // the longest line first, even where Pages ran more often
    const fewer = rec.runs.filter((r) => !(r.name === "CI" && r.run_number < 50));
    expect(workflowLines(fewer, rec.jobs).map((l) => l.workflow)).toEqual(["CI", "Pages"]);
    for (const line of lines) {
      const ids = line.stations.map((s) => s.id);
      expect(line.items.length).toBeLessThanOrEqual(RECENT_PER_WORKFLOW);
      for (const item of line.items) expect(ids).toContain(item.at);
      for (const s of line.stations) {
        expect(STATUSES).toContain(s.status);
        expect(`${s.label} ${s.detail ?? ""}`).not.toMatch(/NaN|undefined/);
      }
    }
  });

  it("puts each finished run where it stopped", () => {
    expect(ci.items).toContainEqual({
      id: "#61",
      at: "chat-end-to-end-both-docs-pages-scripted-agent",
      status: "done",
    });
    // cancelled during the end-to-end step
    expect(ci.items).toContainEqual({
      id: "#60",
      at: "chat-end-to-end-both-docs-pages-scripted-agent",
      status: "idle",
    });
    expect(pages.items).toContainEqual({ id: "#62", at: "deploy", status: "done" });
    // a branch build: its deploy job was skipped, so it stops at the build
    expect(pages.items).toContainEqual({ id: "#61", at: "build", status: "done" });
    expect(ci.highlight).toBeUndefined();
  });

  it("follows a run in flight to the step that is running", () => {
    const { runs, jobs, r } = midRun();
    expect(runPlace(r, jobs[r.id])).toEqual({ at: "unit-and-dom-tests", status: "running" });
    const line = workflowLines(runs, jobs).find((l) => l.workflow === "CI")!;
    expect(line.highlight).toBe("#61");
    expect(line.stations.find((s) => s.id === "unit-and-dom-tests")!.status).toBe("running");
    // the stations are read from the newest run that passed or failed: not the one in flight, nor #60, cancelled
    expect(line.from!.run_number).toBe(59);
    const stages = runStages(jobs[r.id], AT);
    expect(stages.find((s) => s.id === "formatting")!.status).toBe("queued");
  });

  it("stands a run that has not started at the first station, queued", () => {
    const { runs, jobs, r } = midRun();
    Object.assign(r, { status: "queued" });
    for (const s of jobs[r.id][0].steps!) Object.assign(s, { status: "queued", conclusion: null, started_at: null });
    jobs[r.id][0].status = "queued";
    expect(runPlace(r, jobs[r.id])).toEqual({ at: "run-actions-checkout-v4", status: "queued" });
    expect(workflowLines(runs, jobs)[0].stations[0].status).toBe("queued");
  });
});

describe("figures, rows and the log", () => {
  it("counts the recording", () => {
    const since = Date.parse("2026-12-22T00:00:00Z");
    const s = liveStats(rec.runs, rec.jobs, AT, since);
    expect(s.today).toBe(rec.runs.filter((r) => Date.parse(r.created_at) >= since).length);
    // 27 passed, 2 failed; the cancelled run is not judged
    expect(s.judged).toBe(29);
    expect(s.passRate).toBeCloseTo(27 / 29);
    expect(s.medianOf).toBe("CI");
    expect(s.median).toBeGreaterThan(10 * 60_000);
    expect(s.longestWait).toBeGreaterThan(0);
    expect(s.waiting).toBe(false);
  });

  it("says nothing it cannot know about an empty list", () => {
    const s = liveStats([], {}, AT, AT);
    expect(s).toMatchObject({ today: 0, judged: 0, passRate: undefined, median: undefined, longestWait: undefined });
  });

  it("makes a table row per run, sortable by time", () => {
    const rows = runRows(rec.runs, AT);
    expect(rows).toHaveLength(rec.runs.length);
    for (const row of rows) expect(JSON.stringify(row)).not.toMatch(/NaN/);
    expect(rows[0].cells.status).toEqual({ text: "Passed", status: "done" });
    expect(rows.find((r) => r.id === String(run(60).id))!.cells.status).toMatchObject({ text: "Cancelled" });
  });

  it("starts the log with the newest runs in the order they ended", () => {
    const lines = historyLines(rec.runs, rec.jobs, AT);
    expect(lines).toHaveLength(12);
    // CI #60 was cancelled after CI #61 had passed
    expect(lines.at(-1)!.source).toBe("CI #60");
    expect(lines.at(-2)!.source).toBe("CI #61");
    expect(lines.at(-2)!.text).toMatch(/^passed in /);
    expect(lines.find((l) => l.source === "CI #60")!.text).toBe("cancelled at Chat end to end");
    expect(new Set(lines.map((l) => l.id)).size).toBe(lines.length);
  });

  it("writes a line for each change between two polls, and none when nothing changed", () => {
    const { runs, jobs, r } = midRun();
    const before = marks(runs, jobs);
    expect(changeLines(before, runs, jobs, AT)).toEqual([]);
    // the run moves on to formatting
    const steps = jobs[r.id][0].steps!;
    Object.assign(
      steps.find((s) => s.number === 7)!,
      { status: "completed", conclusion: "success" },
    );
    Object.assign(
      steps.find((s) => s.number === 8)!,
      { status: "in_progress", started_at: "2026-12-22T19:58:35Z" },
    );
    const moved = changeLines(before, runs, jobs, AT);
    expect(moved).toHaveLength(1);
    expect(moved[0]).toMatchObject({ source: "CI #61", text: "at Formatting", level: "tool" });
    // it fails there
    const mid = marks(runs, jobs);
    Object.assign(r, { status: "completed", conclusion: "failure" });
    Object.assign(
      steps.find((s) => s.number === 8)!,
      { status: "completed", conclusion: "failure" },
    );
    expect(changeLines(mid, runs, jobs, AT)[0]).toMatchObject({ text: "failed at Formatting", level: "fail" });
    // a new run appears
    const fresh: GhRun = { ...clone(r), id: r.id + 1, run_number: 63, status: "queued", conclusion: null };
    expect(changeLines(marks(runs, jobs), [fresh, ...runs], jobs, AT)).toEqual([
      expect.objectContaining({ source: "CI #63", text: "queued on main (push)", level: "info" }),
    ]);
  });
});

describe("asking GitHub politely", () => {
  const rate = (remaining: number, inSeconds: number) => ({ limit: 60, remaining, reset: AT / 1000 + inSeconds });

  it("polls no faster than once a minute, and spreads the budget to its reset", () => {
    expect(pollDelay({ now: AT, perPoll: 1 })).toBe(POLL_MIN_MS);
    expect(pollDelay({ now: AT, perPoll: 1, pollInterval: 90 })).toBe(90_000);
    expect(pollDelay({ rate: rate(59, 1800), now: AT, perPoll: 1 })).toBe(POLL_MIN_MS);
    // a fresh unauthenticated hour: 54 spare requests over 3600 s is one poll every 67 s, not every 60
    expect(pollDelay({ rate: rate(59, 3600), now: AT, perPoll: 1 })).toBe(66_667);
    // 25 spare requests, 3 a poll: 8 polls over the 40 minutes left
    expect(pollDelay({ rate: rate(25 + RESERVE, 2400), now: AT, perPoll: 3 })).toBe(300_000);
    // nothing to spare: wait for the reset
    expect(pollDelay({ rate: rate(RESERVE, 1200), now: AT, perPoll: 1 })).toBe(1_201_000);
  });

  it("backs off when refused", () => {
    expect(backoffDelay({ retryAfter: 120, now: AT, failures: 1 })).toBe(120_000);
    expect(backoffDelay({ rate: rate(0, 600), now: AT, failures: 1 })).toBe(601_000);
    expect(backoffDelay({ now: AT, failures: 1 })).toBe(POLL_MIN_MS);
    expect(backoffDelay({ now: AT, failures: 3 })).toBe(4 * POLL_MIN_MS);
    expect(backoffDelay({ now: AT, failures: 20 })).toBe(BACKOFF_MAX_MS);
  });

  it("asks for the jobs of runs in flight every time, of finished runs once", () => {
    const { runs } = midRun();
    const wanted = jobsWanted(runs, () => false);
    expect(wanted[0]).toBe(run(61).id);
    expect(wanted).toHaveLength(1 + 2 * RECENT_PER_WORKFLOW);
    expect(jobsWanted(runs, () => true)).toEqual([run(61).id]);
    // with one request to spare, the run in flight comes first
    expect(jobsWanted(runs, () => false, 1)).toEqual([run(61).id]);
    const many = Array.from({ length: 10 }, (_, i) => ({ ...runs[0], id: i, status: "queued" as const }));
    expect(jobsWanted(many, () => true)).toHaveLength(MAX_IN_FLIGHT);
  });
});

describe("createLiveSource", () => {
  type Call = { url: string; headers: Record<string, string> };
  /** A GitHub that answers from the recording, with ETags, until told to refuse. */
  function fakeGithub() {
    const calls: Call[] = [];
    let remaining = 60;
    let refuse = false;
    const fetch = async (url: string, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({ url, headers });
      remaining--;
      const h = new Headers({
        "x-ratelimit-limit": "60",
        "x-ratelimit-remaining": String(refuse ? 0 : remaining),
        "x-ratelimit-reset": String(Math.round(AT / 1000) + 1800),
      });
      if (refuse) return new Response("{}", { status: 403, headers: h });
      const id = /runs\/(\d+)\/jobs/.exec(url)?.[1];
      const etag = `"${id ?? "runs"}"`;
      if (headers["If-None-Match"] === etag) return new Response(null, { status: 304, headers: h });
      h.set("etag", etag);
      const body = id ? { jobs: rec.jobs[id] ?? ([] as GhJob[]) } : { workflow_runs: rec.runs };
      return new Response(JSON.stringify(body), { status: 200, headers: h });
    };
    return { calls, fetch: fetch as typeof globalThis.fetch, refuse: () => (refuse = true) };
  }
  const settle = () => new Promise((r) => setTimeout(r, 0));

  function source(gh: ReturnType<typeof fakeGithub>, recordedOnly = false) {
    const timers: { fn: () => void; ms: number }[] = [];
    const loads: number[] = [];
    const s = createLiveSource({
      repo: "plattegruber/kitbash-ui",
      recordedOnly,
      fetch: gh.fetch,
      now: () => AT,
      loadRecording: async () => (loads.push(1), rec),
      setTimer: (fn, ms) => timers.push({ fn, ms }),
      clearTimer: () => {},
    });
    return { s, timers, loads };
  }

  it("asks GitHub, then asks again only with If-None-Match and only for what can change", async () => {
    const gh = fakeGithub();
    const { s, timers } = source(gh);
    s.start();
    await settle();
    expect(s.get().source).toBe("live");
    expect(s.get().runs).toHaveLength(rec.runs.length);
    expect(gh.calls[0].headers["If-None-Match"]).toBeUndefined();
    const first = gh.calls.length;
    expect(first).toBe(1 + Object.keys(rec.jobs).length);
    expect(timers.at(-1)!.ms).toBeGreaterThanOrEqual(POLL_MIN_MS);
    timers.at(-1)!.fn();
    await settle();
    // nothing in flight and every finished run's jobs known: one conditional request
    expect(gh.calls.slice(first)).toEqual([
      expect.objectContaining({ headers: expect.objectContaining({ "If-None-Match": '"runs"' }) }),
    ]);
    expect(s.get().runs).toHaveLength(rec.runs.length);
    expect(s.get().rate?.remaining).toBe(60 - gh.calls.length);
  });

  it("falls back to the recording, says why and waits for the reset when refused", async () => {
    const gh = fakeGithub();
    gh.refuse();
    const { s, timers, loads } = source(gh);
    s.start();
    await settle();
    await settle();
    expect(loads).toHaveLength(1);
    expect(s.get().source).toBe("recorded");
    expect(s.get().notice?.kind).toBe("limited");
    // the limit is per address, not per page: other tabs and tools spend it too
    expect(s.get().notice?.title).toMatch(/your address/);
    expect(s.get().notice?.detail).toMatch(/60 requests an hour/);
    expect(s.get().recorded?.repo).toBe("plattegruber/kitbash-ui");
    expect(timers.at(-1)!.ms).toBe((Math.round(AT / 1000) + 1800) * 1000 - AT + 1000);
    expect(s.get().log.at(-1)!.level).toBe("warn");
  });

  it("shows the recording and asks nothing with ?fixture=1", async () => {
    const gh = fakeGithub();
    const { s, timers } = source(gh, true);
    s.start();
    await settle();
    expect(gh.calls).toHaveLength(0);
    expect(timers).toHaveLength(0);
    expect(s.get()).toMatchObject({ source: "recorded", asOf: AT, notice: undefined });
    expect(s.get().log.length).toBeGreaterThan(0);
  });

  it("does not ask twice when started again while a poll is under way", async () => {
    const gh = fakeGithub();
    const { s } = source(gh);
    s.start();
    s.stop();
    s.start();
    await settle();
    expect(gh.calls.filter((c) => c.url.includes("/actions/runs?"))).toHaveLength(1);
  });
});
