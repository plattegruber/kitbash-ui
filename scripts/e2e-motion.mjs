// End-to-end check of motion over time in a real browser, in both shells, on tests/motion/index.html: loops land on
// the page's clock however a scene comes to run (shown from a hidden box, reduced motion turned off), a FactoryFloor's
// cart, a crane's trolley and a belt's crates stop where they are and set off again without a jump, resting crates stay
// in place (no hiding, no glide) when the layout changes under them (another `unit`, a station added, a line that turns
// into a U), and with motion reduced a crate sent on lands where it goes in one change.
// Run with `npm run e2e`. Set CHROMIUM_PATH to use an already-installed browser. One line per check.
import { existsSync } from "node:fs";
import { createServer as createNetServer } from "node:net";
import { chromium } from "playwright";
import { createServer } from "vite";

const SHELLS = ["react", "svelte"];

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createNetServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

const port = await freePort();
const server = await createServer({ server: { port, strictPort: true, host: "127.0.0.1" }, logLevel: "error" });
await server.listen();
const executablePath =
  process.env.CHROMIUM_PATH && existsSync(process.env.CHROMIUM_PATH) ? process.env.CHROMIUM_PATH : undefined;
const browser = await chromium.launch(executablePath ? { executablePath } : undefined);

let failed = 0;
let passed = 0;
async function check(name, run) {
  try {
    const detail = await run();
    if (detail) throw new Error(detail);
    passed++;
    console.log(`ok    ${name}`);
  } catch (error) {
    failed++;
    console.log(`FAIL  ${name}\n          ${String(error?.message ?? error).split("\n")[0]}`);
  }
}

const station = (id, status, variant) => ({ id, label: id[0].toUpperCase() + id.slice(1), status, variant });
/** A line of four, its press running or not, with a cart in the aisle. */
const line = (build = "running", extra = {}) => ({
  stations: [
    station("intake", "done", "dock"),
    station("build", build, "press"),
    station("test", "idle", "scanner"),
    station("ship", "idle", "dock"),
  ],
  rovers: 1,
  unit: 32,
  ...extra,
});

// In the page: what is where, read once a frame.
const PROBES = () => {
  const box = () => document.getElementById("box");
  /** Running loops under the drawing that are not on the page's clock. */
  window.offClock = () =>
    box()
      .getAnimations({ subtree: true })
      .filter((a) => a.effect?.getTiming().iterations === Infinity && a.playState === "running")
      .filter((a) => a.startTime !== 0 || a.playbackRate !== 1)
      .map((a) => `${a.animationName ?? "?"} at ${Math.round(a.startTime ?? NaN)}`);
  const middle = (el) => {
    const r = el.getBoundingClientRect();
    return [+(r.x + r.width / 2).toFixed(1), +(r.y + r.height / 2).toFixed(1)];
  };
  const shown = (el) => getComputedStyle(el).visibility !== "hidden";
  /** The cart's copy on show: a carrier on the longest route, the aisle's. */
  window.cart = () => {
    const carriers = [...box().querySelectorAll('[style*="offset-path"]')];
    const long = (el) => getComputedStyle(el).offsetPath.length;
    const most = Math.max(...carriers.map(long));
    const on = carriers.filter((el) => long(el) === most && shown(el));
    return on.length === 1 ? middle(on[0]) : null;
  };
  /** The crane's rope, which hangs from its trolley. */
  window.trolley = () => {
    const rope = [...box().querySelectorAll("g[style] > line")].find((l) =>
      /iso-dx|translate/.test(l.parentElement.getAttribute("style")),
    );
    return rope ? middle(rope) : null;
  };
  /** Where each crate on a belt is (null while not on show), in the order of the page. */
  window.belt = () =>
    [...box().querySelectorAll('[style*="offset-path"]')].map((el) => (shown(el) ? middle(el) : null));
  /** Where a tracked crate shows: its copies inside the windows of their lanes. */
  window.crate = (id) => {
    const out = [];
    for (const el of box().querySelectorAll(`g[data-select="${CSS.escape(id)}"]`)) {
      const lid = el.firstElementChild?.firstElementChild;
      if (!lid || !shown(el)) continue;
      const m = lid.getScreenCTM();
      const clip = el.closest("[clip-path]");
      const poly =
        clip && document.getElementById(clip.getAttribute("clip-path").slice(5, -1))?.querySelector("polygon");
      if (poly) {
        const M = clip.getScreenCTM();
        const pts = poly
          .getAttribute("points")
          .trim()
          .split(/\s+/)
          .map((p) => p.split(",").map(Number))
          .map(([x, y]) => [M.a * x + M.c * y + M.e, M.b * x + M.d * y + M.f]);
        let inside = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++)
          if (
            pts[i][1] > m.f !== pts[j][1] > m.f &&
            m.e < ((pts[j][0] - pts[i][0]) * (m.f - pts[i][1])) / (pts[j][1] - pts[i][1]) + pts[i][0]
          )
            inside = !inside;
        if (!inside) continue;
      }
      out.push([+m.e.toFixed(1), +m.f.toFixed(1)]);
    }
    // the windows of lanes that meet show a crate where they meet twice, in one place
    const places = out.filter((a, i) => out.findIndex((b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1.5) === i);
    return places.length === 1 ? places[0] : places.length ? "copies" : null;
  };
  /**
   * Read `what` every frame for `ms`, after `then` is shown at `at` ms; returns [{ t, v, pre }], t from the change by the
   * frames' own clock (the one animations move by, whenever the callback happens to run).
   */
  window.watch = (what, ms, then, at = 100) =>
    new Promise((resolve) => {
      const read = new Function(`return ${what}`);
      const out = [];
      const t0 = performance.now();
      let changed = null;
      setTimeout(() => {
        window.motion.show(then);
        changed = performance.now();
      }, at);
      const frame = (time) => {
        // `pre`: read before the change was made (a frame's time can be earlier than the change it already shows)
        out.push({ t: changed === null ? time - t0 - at : time - changed, v: read(), pre: changed === null });
        if (performance.now() - t0 < ms) requestAnimationFrame(frame);
        else resolve(out);
      };
      requestAnimationFrame(frame);
    });
};

async function open(shell, options = {}) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 700 }, deviceScaleFactor: 1, ...options });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${port}/tests/motion/index.html?shell=${shell}`);
  await page.waitForFunction(() => document.documentElement.dataset.ready, null, { timeout: 60000 });
  await page.evaluate(PROBES);
  page.errors = errors;
  return page;
}
const show = (page, spec) => page.evaluate((s) => window.motion.show(s), spec);
const wait = (page, ms) => page.waitForTimeout(ms);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The biggest step between frames, as px per ms over steps at least `min` px; and where. */
function jumps(samples, min = 6) {
  let worst = { speed: 0, at: null };
  for (let i = 1; i < samples.length; i++) {
    const [a, b] = [samples[i - 1], samples[i]];
    if (!Array.isArray(a.v) || !Array.isArray(b.v)) continue;
    const d = dist(a.v, b.v);
    const speed = d / Math.max(1, b.t - a.t);
    if (d >= min && speed > worst.speed) worst = { speed, at: `${Math.round(b.t)} ms, ${d.toFixed(0)} px` };
  }
  return worst;
}

for (const shell of SHELLS) {
  await check(`${shell}: a floor shown from a hidden box runs its loops on the page's clock`, async () => {
    const page = await open(shell);
    await show(page, { kind: "floor", floor: line(), hidden: true });
    await wait(page, 1200);
    await show(page, { kind: "floor", floor: line(), hidden: false });
    await wait(page, 300);
    const off = await page.evaluate(() => window.offClock());
    await page.close();
    if (off.length) return `${off.length} loops off the clock: ${off.slice(0, 3).join(", ")}`;
  });

  await check(`${shell}: turning reduced motion off puts the loops on the page's clock`, async () => {
    const page = await open(shell, { reducedMotion: "reduce" });
    await show(page, { kind: "floor", floor: line() });
    await wait(page, 600);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await wait(page, 300);
    const off = await page.evaluate(() => window.offClock());
    await page.close();
    if (off.length) return `${off.length} loops off the clock: ${off.slice(0, 3).join(", ")}`;
  });

  await check(`${shell}: a floor's cart stops where it is and sets off again without a jump`, async () => {
    const page = await open(shell);
    await show(page, { kind: "floor", floor: line() });
    await wait(page, 1500);
    const stop = await page.evaluate((s) => window.watch("window.cart()", 900, s), {
      kind: "floor",
      floor: line("idle"),
    });
    await wait(page, 700);
    const go = await page.evaluate((s) => window.watch("window.cart()", 1600, s), { kind: "floor", floor: line() });
    await page.close();
    if (page.errors.length) return page.errors[0];
    const before = stop.filter((s) => s.pre).at(-1)?.v,
      after = stop.filter((s) => s.t > 40).map((s) => s.v);
    if (!before || after.some((v) => !v)) return "no cart on show";
    const spread = Math.max(...after.map((v) => dist(v, after[0])));
    if (dist(before, after[0]) > 6 || spread > 1)
      return `stopping moved it ${dist(before, after[0]).toFixed(0)} px, then ${spread.toFixed(0)} px`;
    const fast = jumps(go);
    if (go.some((s) => !s.v)) return "the cart went missing";
    if (fast.speed > 0.3) return `setting off, it jumped (${fast.at})`;
    if (dist(go.at(-1).v, go[0].v) < 2) return "it did not set off";
  });

  await check(
    `${shell}: resting crates stay in place when the unit changes, a station is added or the line turns`,
    async () => {
      const page = await open(shell);
      const items = [
        { id: "A", at: "ship", status: "done" },
        { id: "B", at: "build", status: "running" },
        { id: "C", at: "intake", status: "queued" },
      ];
      const three = [
        station("intake", "done", "dock"),
        station("build", "running", "press"),
        station("ship", "idle", "dock"),
      ];
      const five = [
        ...three.slice(0, 2),
        station("test", "running", "scanner"),
        station("review", "blocked", "gate"),
        three[2],
      ];
      const floor = (extra) => ({ stations: three, items, unit: 32, layout: "line", ...extra });
      const problems = [];
      for (const [what, from, to] of [
        ["unit 32 to 24", floor(), floor({ unit: 24 })],
        [
          "a station added",
          floor(),
          floor({ stations: [...three.slice(0, 2), station("test", "running", "scanner"), three[2]] }),
        ],
        // its line turns: where they rest, crates past the turn take a move of their own along it
        ["the line turned into a U", floor({ stations: five }), floor({ stations: five, layout: "u" })],
      ]) {
        await show(page, { kind: "floor", floor: from });
        await wait(page, 900);
        const seen = await page.evaluate(
          ({ s, ids }) => window.watch(`[${ids.map((id) => `window.crate("${id}")`).join(",")}]`, 1000, s),
          { s: { kind: "floor", floor: to }, ids: items.map((i) => i.id) },
        );
        const after = seen.filter((s) => s.t > 40);
        items.forEach(({ id }, k) => {
          const end = after.at(-1).v[k];
          const off = after.find((s) => !Array.isArray(s.v[k]) || !Array.isArray(end) || dist(s.v[k], end) > 1);
          if (off)
            problems.push(
              `${what}: ${id} ${Array.isArray(off.v[k]) ? "glided" : "was not on show"} at ${Math.round(off.t)} ms`,
            );
        });
      }
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return problems.slice(0, 3).join("; ");
    },
  );

  await check(`${shell}: a crane's trolley stops where it is and sets off again without a jump`, async () => {
    const page = await open(shell);
    await show(page, { kind: "crane", status: "running" });
    await wait(page, 1300);
    const stop = await page.evaluate((s) => window.watch("window.trolley()", 700, s), {
      kind: "crane",
      status: "idle",
    });
    await wait(page, 500);
    const go = await page.evaluate((s) => window.watch("window.trolley()", 1600, s), {
      kind: "crane",
      status: "running",
    });
    await page.close();
    if (page.errors.length) return page.errors[0];
    const before = stop.filter((s) => s.pre).at(-1)?.v,
      after = stop.filter((s) => s.t > 40).map((s) => s.v);
    const spread = Math.max(...after.map((v) => dist(v, after[0])));
    if (dist(before, after[0]) > 6 || spread > 1)
      return `stopping moved it ${dist(before, after[0]).toFixed(0)} px, then ${spread.toFixed(0)} px`;
    const fast = jumps(go);
    if (fast.speed > 0.35) return `setting off, it jumped (${fast.at})`;
    if (dist(go.at(-1).v, go[0].v) < 2) return "it did not set off";
  });

  await check(`${shell}: a belt's crates stop where they are and set off again without a hop`, async () => {
    const page = await open(shell);
    await show(page, { kind: "belt", status: "running" });
    await wait(page, 1000);
    const stop = await page.evaluate((s) => window.watch("window.belt()", 600, s), { kind: "belt", status: "idle" });
    await wait(page, 900);
    const go = await page.evaluate((s) => window.watch("window.belt()", 1600, s), { kind: "belt", status: "running" });
    await page.close();
    if (page.errors.length) return page.errors[0];
    // each crate's step from the frame before (one that comes round to the start of the belt has gone a belt's
    // length, which is no hop)
    const hops = (samples) => {
      let worst = { speed: 0, at: null };
      for (let i = 1; i < samples.length; i++)
        samples[i].v.forEach((c, k) => {
          const p = samples[i - 1].v[k];
          if (!c || !p) return;
          const d = dist(p, c);
          const speed = d / Math.max(1, samples[i].t - samples[i - 1].t);
          if (d >= 4 && d < 150 && speed > worst.speed)
            worst = { speed, at: `${Math.round(samples[i].t)} ms, ${d.toFixed(0)} px` };
        });
      return worst;
    };
    const after = stop.filter((s) => s.t > 40).map((s) => JSON.stringify(s.v));
    if (new Set(after).size !== 1) return "stopped, its crates went on moving";
    const hop = hops([stop.filter((s) => s.pre).at(-1), ...stop.filter((s) => s.t > 40).slice(0, 1)]);
    if (hop.speed > 0.3) return `stopping, its crates hopped (${hop.at})`;
    const back = hops(go);
    if (back.speed > 0.3) return `setting off, its crates hopped (${back.at})`;
  });

  await check(`${shell}: with motion reduced, a crate sent on lands where it goes in one change`, async () => {
    const page = await open(shell, { reducedMotion: "reduce" });
    const stations = [
      station("intake", "done", "dock"),
      station("build", "running", "press"),
      station("test", "running", "scanner"),
      station("review", "blocked", "gate"),
      station("ship", "idle", "dock"),
    ];
    const floor = (at) => ({ stations, layout: "u", items: [{ id: "A", at, status: "running" }] });
    await show(page, { kind: "floor", floor: floor("build") });
    await wait(page, 500);
    const seen = await page.evaluate((s) => window.watch('window.crate("A")', 800, s), {
      kind: "floor",
      floor: floor("ship"),
    });
    await page.close();
    if (page.errors.length) return page.errors[0];
    const end = seen.at(-1).v,
      start = seen.filter((s) => s.pre).at(-1).v;
    // between where it stood and where it goes, nowhere
    const between = seen.filter(
      (s) => !s.pre && Array.isArray(s.v) && dist(s.v, end) > 1 && !(Array.isArray(start) && dist(s.v, start) <= 1),
    );
    if (between.length) return `it stood on its way at ${between[0].v.join(",")}, ${Math.round(between[0].t)} ms in`;
    const late = seen.find((s) => s.t > 60 && (!Array.isArray(s.v) || dist(s.v, end) > 1));
    if (late) return `it was not at its end ${Math.round(late.t)} ms after it was sent`;
  });
}

await browser.close();
await server.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
