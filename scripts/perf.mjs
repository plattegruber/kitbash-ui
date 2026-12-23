// The performance budget in time: how long scenes take, in a way a shared runner does not make flaky. What a scene
// costs in work (parts, copies, keyframes, markup, comparisons) is counted exactly in tests/perf-budget.test.ts; this
// times it. Run with `npm run perf`; CI runs it after the build. Two parts:
//
// - In Node: isoScene() on the heaviest scene of tests/fixtures/perf-scenes.ts, as a RATIO to a fixed reference
//   workload of the same kind (small arrays and objects, float arithmetic, sorting, string building) timed in the same
//   process, interleaved with it. A slower or busier machine slows both; the ratio stays.
// - In Chromium, on a machine four times slower (CPU throttling), the production build of the example's Control Room
//   and of the docs page: the time to the first scene, then for 10 s of the simulation running, the longest task and the
//   frames dropped, each in units of the same reference workload run in the page just before; and the main thread's
//   own time (thread ticks) spent showing the first scene, which a busy machine stretches far less than the clock, in
//   units of the workload's own thread time in a blank page opened before it.
//   Each page is measured PERF_RUNS times (default 3) and judged by the median.
//
// Each measure has a budget with room: about twice the most it measured in five runs on a shared machine busy with
// other jobs (BUDGET). Past it a change has made scenes much slower, which a runner's noise does not. The numbers are
// printed either way; the exit code is 1 when any is past its budget. The work counted exactly (in the test) is the
// tight budget; these catch what counting cannot see: the browser's own work, and the clock.
// Set CHROMIUM_PATH to use an installed browser, PERF_DIST to a build already made (CI passes dist/), PERF_RUNS for
// more or fewer runs per page, PERF_WAIT for how many seconds a page may take to show its first scene (default 180),
// PERF_JSON to a file to write the numbers to, PERF_ONLY=node or browser for one part.
// A run that fails (no scene in time, an error, past its deadline) fails its page, and the page is not run again; a
// run gets PERF_WAIT and a minute more in all, so a page that hangs costs one run's deadline, not PERF_RUNS of them.
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createNetServer } from "node:net";
import { loadavg, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { build, preview } from "vite";

const ROOT = resolve(import.meta.dirname, "..");
/** The slow machine: this many times slower than this one. */
const THROTTLE = Number(process.env.PERF_THROTTLE) || 4;
/** How long the simulation runs while frames and tasks are watched, in ms. */
const WATCH_MS = 10_000;
const RUNS = Math.max(1, Number(process.env.PERF_RUNS) || 3);
/** How long a page may take to show its first scene, in ms. */
const WAIT_MS = (Number(process.env.PERF_WAIT) || 180) * 1000;
/** All of one run: the wait, then a minute for the rest (the blank page, the load, the reference, the 10 s watched). */
const RUN_MS = WAIT_MS + 60_000;
const ONLY = process.env.PERF_ONLY;

/**
 * The budgets: about twice the most each measured in five runs at 456d361 on a shared 4-core machine, under load
 * averages from 4.6 to 12 (other jobs; in the last two, two busy loops of our own as well). Beside each, the five runs'
 * medians, lowest to highest, and what single runs took. The longest task, the noisiest, has a little more room. The
 * work of showing the first scene is in units measured in a blank page (`blankUnitBusy`); its budgets come from six
 * runs at loads from 2.5 to 12 (two of them side by side, one beside two busy loops). A change that goes past a budget
 * has made the page or the scene much slower; one that makes it much faster should bring the budget down with it.
 */
const BUDGET = {
  // 0.85, 1.12, 1.13, 1.13, 1.14 (isoScene("nine cells") 76 to 193 ms here, as the load went)
  ratio: 2.3,
  example: {
    // 4.6, 4.89, 5.25, 5.71, 6.47, 6.57 (1.4 to 3.0 s of the main thread's time)
    firstSceneBusy: 13,
    // 2.84, 3.89, 4.04, 4.53, 5.74 (1.0 to 2.8 s)
    firstScene: 12,
    // 1.25, 1.39, 1.6, 1.73, 2.27 (0.4 to 2.8 s)
    longestTask: 6,
    // 0.222, 0.239, 0.279, 0.302, 0.983 (455 to 615 frames dropped in 10 s, 76% to 99%)
    frame: 2,
  },
  docs: {
    // 21.39, 21.47, 22.9, 24.61, 29.6, 29.93 (7.6 to 11.8 s of the main thread's time)
    firstSceneBusy: 60,
    // 15.45, 19.85, 22.8, 22.95, 26.98 (6.6 to 15.1 s)
    firstScene: 54,
    // 3.22, 3.28, 3.64, 5.21, 9.68 (0.9 to 5.8 s)
    longestTask: 20,
    // 0.877, 1.145, 1.322, 1.797, 2.258 (358 to 593 frames dropped in 10 s, 88% to 99%)
    frame: 4.6,
  },
};

const results = { load: loadavg().map((n) => Math.round(n * 100) / 100) };
let failed = 0;
function judge(name, value, budget, unit = "") {
  const ok = value <= budget;
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"}  ${name}: ${value}${unit} (budget ${budget}${unit})`);
}
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) / 2)];
const round = (n, places = 0) => Math.round(n * 10 ** places) / 10 ** places;

console.log(`load average ${results.load.join(" ")} on ${navigator.hardwareConcurrency ?? "?"} cores`);

// ---- Node: the heaviest scene against a reference workload ---------------------------------------------------------

/**
 * A fixed workload of the kind a scene's drawing does, which no change to Kitbash changes: boxes as small arrays in
 * objects, compared pairwise, the overlaps made into new boxes, all sorted and written out as path data, a few times
 * over. Deterministic (its own random numbers): about as long as the heaviest scene. Plain comparisons only: a
 * locale's string compare made it run at one speed in one process and twice that in the next.
 */
function reference() {
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  let total = 0;
  for (let round = 0; round < 8; round++) {
    const boxes = Array.from({ length: 1200 }, () => {
      const at = [rnd() * 14, rnd() * 14, rnd() * 2];
      return { min: at, max: [at[0] + rnd(), at[1] + rnd(), at[2] + rnd() * 2], key: `b${Math.floor(rnd() * 1e6)}` };
    });
    const met = [];
    for (let i = 0; i < boxes.length; i++)
      for (let j = 0; j < i; j++) {
        const a = boxes[i],
          b = boxes[j];
        const apart =
          a.max[0] <= b.min[0] ||
          b.max[0] <= a.min[0] ||
          a.max[1] <= b.min[1] ||
          b.max[1] <= a.min[1] ||
          a.max[2] <= b.min[2] ||
          b.max[2] <= a.min[2];
        if (apart) continue;
        const min = a.min.map((v, k) => Math.max(v, b.min[k]));
        met.push({ min, max: a.max.map((v, k) => Math.min(v, b.max[k])), key: `${a.key}×${b.key}` });
      }
    const order = [...boxes, ...met].sort(
      (a, b) =>
        a.min[0] + a.min[1] - a.min[2] - (b.min[0] + b.min[1] - b.min[2]) ||
        (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
    );
    const svg = order
      .map(
        ({ min, max }) =>
          `<path d="M${(min[0] - min[1]).toFixed(1)} ${(min[0] + min[1] - min[2]).toFixed(1)}L${(max[0] - min[1]).toFixed(1)} ${(max[0] + max[1] - max[2]).toFixed(1)}Z"/>`,
      )
      .join("");
    total += met.length + svg.length;
  }
  return total;
}

async function nodeRatio() {
  const out = mkdtempSync(join(tmpdir(), "kitbash-perf-node-"));
  try {
    // the scenes as one module, as an app's bundle would hold them
    await build({
      configFile: false,
      root: ROOT,
      logLevel: "error",
      resolve: { alias: { "@": join(ROOT, "src") } },
      ssr: { noExternal: true },
      build: {
        ssr: join(ROOT, "tests/fixtures/perf-scenes.ts"),
        outDir: out,
        emptyOutDir: true,
        minify: false,
        rollupOptions: { output: { entryFileNames: "perf-scenes.mjs" } },
      },
    });
    const { perfScenes, HEAVIEST, isoScene, toHtml } = await import(pathToFileURL(join(out, "perf-scenes.mjs")).href);
    const scene = perfScenes().find((s) => s.name === HEAVIEST);
    const draw = () => toHtml(isoScene({ ...scene }, "s")).length;
    const time = (run) => {
      const start = performance.now();
      run();
      return performance.now() - start;
    };
    // warm both up (the compiler settles on each), then interleave them, so a change in the machine's load lands on
    // both alike; each pair's ratio is judged, and the median of the pairs
    for (let i = 0; i < 6; i++) (time(draw), time(reference));
    const drawn = [],
      ref = [],
      pairs = [];
    for (let i = 0; i < 25; i++) {
      drawn.push(time(draw));
      ref.push(time(reference));
      pairs.push(drawn[i] / ref[i]);
    }
    const ratio = median(pairs);
    results.node = {
      scene: HEAVIEST,
      sceneMs: round(median(drawn), 1),
      referenceMs: round(median(ref), 1),
      ratio: round(ratio, 2),
      pairs: [round(Math.min(...pairs), 2), round(Math.max(...pairs), 2)],
    };
    console.log(
      `      isoScene("${HEAVIEST}") ${results.node.sceneMs} ms, the reference workload ${results.node.referenceMs} ms (medians of 25 each); pairs from ${results.node.pairs[0]} to ${results.node.pairs[1]}`,
    );
    judge(
      `node: the heaviest scene over the reference workload (median of the pairs)`,
      results.node.ratio,
      BUDGET.ratio,
      "×",
    );
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

// ---- Chromium: the production build on a slow machine ------------------------------------------------------------

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createNetServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

/** A scene's texture patterns: what only an isometric scene draws. */
const SCENE = 'svg pattern[id$="-hatch-neutral"]';

/** The reference workload run three times in the page, as a script: the best time on its clock. */
const REFERENCE_IN_PAGE = `(() => {
  const reference = ${reference.toString()};
  let best = Infinity;
  for (let i = 0; i < 3; i++) {
    const start = performance.now();
    reference();
    best = Math.min(best, performance.now() - start);
  }
  return best;
})()`;

/**
 * What one run of the reference workload takes of the main thread's own time on the slow machine (the best of three),
 * in a blank page of its own where nothing else runs. Not in the page measured: there the simulation's tasks between
 * two readings are counted with it, so a page made heavier raised its own unit and hid the change.
 */
async function blankUnitBusy(context) {
  const page = await context.newPage();
  try {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Performance.enable", { timeDomain: "threadTicks" });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: THROTTLE });
    const tasks = async () =>
      ((await cdp.send("Performance.getMetrics")).metrics.find((m) => m.name === "TaskDuration")?.value ?? 0) * 1000;
    // the best of three runs, as on the clock below
    await page.evaluate(`window.reference = ${reference.toString()}`);
    let best = Infinity;
    for (let i = 0; i < 3; i++) {
      const before = await tasks();
      await page.evaluate(() => window.reference());
      best = Math.min(best, (await tasks()) - before);
    }
    return best;
  } finally {
    await page.close();
  }
}

/**
 * One run, within RUN_MS: past it the run's context is closed, which ends whatever it waits on (an evaluate in a page
 * whose main thread never comes back has no timeout of its own), and the run is a failure.
 */
async function measure(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  let timer;
  const deadline = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ error: `the run took more than ${RUN_MS / 1000} s` }), RUN_MS);
  });
  try {
    return await Promise.race([
      deadline,
      measureIn(context, url).catch((error) => ({ error: String(error?.message ?? error).split("\n")[0] })),
    ]);
  } finally {
    clearTimeout(timer);
    await context.close().catch(() => {});
  }
}

async function measureIn(context, url) {
  const unitBusy = await blankUnitBusy(context);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const cdp = await context.newCDPSession(page);
  // the main thread's own time (thread ticks), which a busy machine does not stretch as it stretches the clock
  await cdp.send("Performance.enable", { timeDomain: "threadTicks" });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: THROTTLE });
  const busy = async () => {
    const { metrics } = await cdp.send("Performance.getMetrics");
    const of = (name) => (metrics.find((m) => m.name === name)?.value ?? 0) * 1000;
    return { tasks: of("TaskDuration") };
  };
  await page.addInitScript((selector) => {
    window.__perf = { scene: null };
    const seen = new MutationObserver(() => {
      if (window.__perf.scene !== null || !document.querySelector(selector)) return;
      window.__perf.scene = performance.now();
      seen.disconnect();
    });
    seen.observe(document, { childList: true, subtree: true });
  }, SCENE);
  await page.goto(url);
  // on a very busy machine the docs take a minute to show a scene: past PERF_WAIT, it is a failure, not a crash
  const shown = await page
    .waitForFunction(() => window.__perf.scene !== null, null, { timeout: WAIT_MS, polling: 50 })
    .then(() => true)
    .catch(() => false);
  if (!shown) return { error: `no scene in ${WAIT_MS / 1000} s` };
  const atScene = await busy();
  const firstScene = await page.evaluate(() => window.__perf.scene);
  // let the page finish what loading started (fonts, the first effects)
  await page.waitForLoadState("load");
  await page.waitForTimeout(1000);
  // The same reference workload as in Node, in this page on this slow machine: what one unit of work takes here
  // and now on the clock (the best of three runs, each one task, so the page's own tasks cannot lengthen it). The
  // times below are judged in units of it; the main thread's time to the first scene in `unitBusy`, measured in a
  // blank page before this one opened.
  const unit = await page.evaluate(REFERENCE_IN_PAGE);
  // then watch the simulation run
  await page.evaluate(() => {
    const watch = (window.__watch = { long: [], frames: [] });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) watch.long.push(entry.duration);
    }).observe({ type: "longtask" });
    let last = 0;
    const frame = (t) => {
      if (last) watch.frames.push(t - last);
      last = t;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  await page.waitForTimeout(WATCH_MS);
  const { long, frames } = await page.evaluate(() => window.__watch);
  if (errors.length) return { error: errors[0] };
  // the display's frames, at 60 a second: a gap of n frames between two drawn is n − 1 dropped
  const FRAME = 1000 / 60;
  const dropped = frames.reduce((n, d) => n + Math.max(0, Math.round(d / FRAME) - 1), 0);
  const longest = Math.max(0, ...long);
  return {
    unit: Math.round(unit),
    unitBusy: Math.round(unitBusy),
    firstSceneMs: Math.round(firstScene),
    firstScene: round(firstScene / unit, 2),
    // the main thread's own time from the start of the page to its first scene: the work of showing it
    firstSceneBusyMs: Math.round(atScene.tasks),
    firstSceneBusy: round(atScene.tasks / unitBusy, 2),
    longestTaskMs: Math.round(longest),
    longestTask: round(longest / unit, 2),
    longTasks: long.length,
    drawn: frames.length,
    dropped,
    droppedShare: round((100 * dropped) / Math.max(1, dropped + frames.length), 1),
    // the mean time between frames drawn, in reference units: how many frames a page drops depends on how fast the
    // machine is, this much less
    frame: round(WATCH_MS / Math.max(1, frames.length) / unit, 3),
  };
}

async function browserTimes() {
  let out = process.env.PERF_DIST ? resolve(process.env.PERF_DIST) : null;
  const made = !out;
  if (made) {
    out = mkdtempSync(join(tmpdir(), "kitbash-perf-build-"));
    await build({ root: ROOT, logLevel: "error", build: { outDir: out, emptyOutDir: true } });
  }
  const port = await freePort();
  const served = await preview({
    root: ROOT,
    logLevel: "error",
    build: { outDir: out },
    preview: { port, strictPort: true, host: "127.0.0.1" },
  });
  const executablePath =
    process.env.CHROMIUM_PATH && existsSync(process.env.CHROMIUM_PATH) ? process.env.CHROMIUM_PATH : undefined;
  const browser = await chromium.launch(executablePath ? { executablePath } : undefined);
  try {
    const pages = {
      example: `http://127.0.0.1:${port}/example.html?pace=0#control-room`,
      docs: `http://127.0.0.1:${port}/`,
    };
    for (const [name, url] of Object.entries(pages)) {
      const runs = [];
      for (let i = 0; i < RUNS; i++) {
        runs.push(await measure(browser, url));
        // the page has failed already: another run would only take as long again
        if (runs.at(-1).error) break;
      }
      results[name] = runs;
      const broken = runs.filter((r) => r.error);
      if (broken.length) {
        failed++;
        console.log(`FAIL  ${name}: ${broken.map((r) => r.error).join("; ")}`);
        continue;
      }
      const m = (k) => median(runs.map((r) => r[k]));
      const list = (k) => runs.map((r) => r[k]).join(", ");
      console.log(
        `      ${name}, ${THROTTLE}× slower, ${RUNS} runs: a reference unit takes ${list("unit")} ms (${list("unitBusy")} ms of the main thread's time); first scene ${list("firstSceneMs")} ms (${list("firstSceneBusyMs")} ms of the main thread's time); longest task ${list("longestTaskMs")} ms (${list("longTasks")} over 50 ms); frames drawn ${list("drawn")}, dropped ${list("dropped")} (${list("droppedShare")}%)`,
      );
      const budget = BUDGET[name];
      judge(
        `${name}: the work of showing the first scene, in reference units`,
        m("firstSceneBusy"),
        budget.firstSceneBusy,
      );
      judge(`${name}: time to the first scene, in reference units`, m("firstScene"), budget.firstScene);
      judge(
        `${name}: the longest task in ${WATCH_MS / 1000} s, in reference units`,
        m("longestTask"),
        budget.longestTask,
      );
      judge(
        `${name}: frames dropped in ${WATCH_MS / 1000} s, as the time between frames drawn in reference units`,
        m("frame"),
        budget.frame,
      );
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => served.httpServer.close(resolve));
    if (made) rmSync(out, { recursive: true, force: true });
  }
}

const started = performance.now();
if (ONLY !== "browser") await nodeRatio();
if (ONLY !== "node") await browserTimes();
results.seconds = Math.round((performance.now() - started) / 1000);
if (process.env.PERF_JSON) writeFileSync(process.env.PERF_JSON, JSON.stringify(results, null, 2));
console.log(`\nperf: ${failed ? `${failed} past the budget` : "within the budget"} in ${results.seconds} s.`);
process.exit(failed ? 1 : 0);
