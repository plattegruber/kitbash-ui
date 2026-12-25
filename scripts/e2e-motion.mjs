// End-to-end check of motion over time in a real browser, in both shells, on tests/motion/index.html: loops land on the
// page's clock however a scene comes to run (shown from a hidden box, from the first frame it paints; reduced motion
// turned off), a FactoryFloor's cart, a crane's trolley and a belt's crates stop where they are and set off again
// without a jump (a cart too just after a long task, and one stopped again before a frame shows it set off; a belt too,
// and a crate's glide, where nothing else on the page moves, which stops Firefox's clock), resting crates stay in place
// (no hiding, no glide) when the layout changes under them (another `unit`, a station added, a line that turns into a
// U), with motion reduced a crate sent on lands where it goes in one change and carts spread along one circuit by their
// `delay` alone stand apart (held, also as they stop), a crate sent to a full station's pile travels there before it
// goes into it (one on its way there too, as another is sent after it), carts on one circuit (held by one object or
// each by its own) are drawn in order with each other before they have run, wherever they stop at once (and stay there
// through an update) and while they come onto the clock the first time they set off, and a stopped drone whose every
// copy an update makes anew stays where it stopped; and round a floor, a PanZoom's spotlight stays with its crate, it is
// fitted from the first frame it is shown from a hidden box (a closed <details>, Disclosure or Dialog too, followed or still), a drag or the wheel begun while it glides takes the
// content where it is drawn, a click or two fingers that rest and lift let the glide go on (also when they jitter by less
// than PAN_ZOOM_DRAG, by real touch in Chromium, while a pinch still pinches), a drag keeps what the wheel did while it
// was held and a finger left from a pinch carries the view at once, Fit pressed beside a dragging finger answers and the
// finger carries its glide on from where it is drawn, what it spotlights moves by its own CSS transition or animation
// as if it were not, the frame does not move it from under a press, and what a key focuses stays in sight of a glide
// under way; and a cart, a drone and an agent given `select` take a press on the copy shown (a hidden copy never
// does), and a PanZoom that spotlights one follows it round its loop each frame, at one scale, inside the frame (with
// motion reduced, framed where it stands), is on it from the first frame it is shown from a hidden box, and stops when
// the reader drags, the spotlight goes, it stops or on unmount. And a Board and a selectable WorkOrderList keep keyboard
// focus on their card or row as the app moves, reorders and removes them, and a Board drag the app cuts short ends clean.
// Run with `npm run e2e`. Set CHROMIUM_PATH to use an already-installed browser, and ENGINE to run it in `firefox` or
// `webkit` instead of Chromium (after `npx playwright install firefox webkit`). One line per check.
// `node scripts/e2e-motion.mjs --only=stacker` runs only the checks whose names contain that text.
import { existsSync } from "node:fs";
import { createServer as createNetServer } from "node:net";
import * as playwright from "playwright";
import { createServer } from "vite";

const SHELLS = ["react", "svelte"];
const ENGINE = process.env.ENGINE || "chromium";
if (!["chromium", "firefox", "webkit"].includes(ENGINE)) throw new Error(`ENGINE: no engine called ${ENGINE}`);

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
  ENGINE === "chromium" && process.env.CHROMIUM_PATH && existsSync(process.env.CHROMIUM_PATH)
    ? process.env.CHROMIUM_PATH
    : undefined;
const browser = await playwright[ENGINE].launch({
  executablePath,
  // Firefox takes a page that a script opens again and again with no click for a bounce tracker: not this page's
  firefoxUserPrefs: ENGINE === "firefox" ? { "privacy.bounceTrackingProtection.mode": 0 } : undefined,
});

let failed = 0;
let passed = 0;
const ONLY = process.argv.find((a) => a.startsWith("--only="))?.slice("--only=".length);
async function check(name, run) {
  if (ONLY && !name.includes(ONLY)) return;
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
  /** A rack's stacker crane: the group that runs out along the aisle, and its carriage in it (both on iso-stack). */
  const stackerOf = () =>
    [...box().querySelectorAll("g[style]")].find((g) => /[\s:]iso-stack([\s;]|$)/.test(g.getAttribute("style")));
  /** Where the stacker's head (the line across its masts' tops) and its carriage's deck are: [x, y, x, y]. */
  window.stacker = () => {
    const g = stackerOf();
    const carriage =
      g && [...g.querySelectorAll("g[style]")].find((c) => /[\s:]iso-stack([\s;]|$)/.test(c.getAttribute("style")));
    if (!g || !carriage) return null;
    return [...middle(g.lastElementChild), ...middle(carriage.firstElementChild)];
  };
  /** How far the stacker stands from its resting place, and its carriage over its own: [x, y, up], in px. */
  window.stackerShift = () => {
    const g = stackerOf();
    const carriage =
      g && [...g.querySelectorAll("g[style]")].find((c) => /[\s:]iso-stack([\s;]|$)/.test(c.getAttribute("style")));
    if (!g || !carriage) return null;
    const [a, b] = [g, carriage].map((el) => new DOMMatrix(getComputedStyle(el).transform));
    return [a.e, a.f, b.f];
  };
  /**
   * How far the stacker's run and lift as they are drawn now stand from those it is given (its inline values), in px:
   * 0 but while it glides.
   */
  window.stackDrift = () => {
    const els = [...box().querySelectorAll('g[style*="--iso-stack-"]')];
    if (!els.length) return null;
    return Math.max(
      ...els.flatMap((el) =>
        ["--iso-stack-dx", "--iso-stack-dy", "--iso-stack-lift"]
          .filter((p) => el.style.getPropertyValue(p))
          .map((p) =>
            Math.abs(parseFloat(getComputedStyle(el).getPropertyValue(p)) - parseFloat(el.style.getPropertyValue(p))),
          ),
      ),
    );
  };
  /** How far through its store cycle the stacker is, 0–1. */
  window.stackPhase = () => {
    const a = stackerOf()
      ?.getAnimations()
      .find((x) => x.animationName === "iso-stack");
    if (!a) return null;
    const { duration } = a.effect.getTiming();
    return (((Number(a.currentTime) / duration) % 1) + 1) % 1;
  };
  /** The slot the stacker stores into, as it names it (`data-place`), or null while it does not store. */
  window.stackPlace = () => stackerOf()?.getAttribute("data-place") ?? null;
  /**
   * Once the page's clock is `from` to `to` through a stacker's cycle of `period` ms (its loops are on that clock), watch
   * `what` as `then` is shown: for a stacker that is stopped, whose own cycle cannot be read.
   */
  window.watchAtClock = (period, from, to, what, ms, then) =>
    new Promise((resolve) => {
      const t0 = performance.now();
      const frame = () => {
        const f = (((Number(document.timeline.currentTime) / period) % 1) + 1) % 1;
        if (f >= from && f < to) resolve(window.watch(what, ms, then, 50));
        else if (performance.now() - t0 > 20000) resolve(null);
        else requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  /** `what`, read once the stacker is `from` to `to` through its cycle. */
  window.readAtPhase = (from, to, what) =>
    new Promise((resolve) => {
      const read = new Function(`return ${what}`);
      const t0 = performance.now();
      const frame = () => {
        const f = window.stackPhase();
        if (f !== null && f >= from && f < to) resolve(read());
        else if (performance.now() - t0 > 20000) resolve(null);
        else requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  /** Once the stacker is `from` to `to` through its cycle, watch `what` as `then` is shown (see watch). */
  window.watchAtPhase = (from, to, what, ms, then) =>
    new Promise((resolve) => {
      const t0 = performance.now();
      const frame = () => {
        const f = window.stackPhase();
        if (f !== null && f >= from && f < to) resolve(window.watch(what, ms, then, 60));
        else if (performance.now() - t0 > 20000) resolve(null);
        else requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  /** Where each crate on a belt is (null while not on show), in the order of the page. */
  window.belt = () =>
    [...box().querySelectorAll('[style*="offset-path"]')].map((el) => (shown(el) ? middle(el) : null));
  /** Where a tracked crate shows: its copies inside the windows of their lanes. */
  window.crate = (id) => window.seen([...box().querySelectorAll(`g[data-select="${CSS.escape(id)}"]`)]);
  /**
   * Where the failed crate shows (the only one, by its cross texture), buried in a pile or not: its copies that are on
   * show and not faded out.
   */
  window.failed = () =>
    window.seen(
      [...box().querySelectorAll("[clip-path] > g > g > g")]
        .filter((z) => {
          // a crate buried draws its look by reference (`use`) to the drawing of it in its lane
          const use = z.querySelector(":scope > use");
          const look = use ? document.getElementById(use.getAttribute("href").slice(1)) : z;
          return look?.querySelector('[fill*="-cross-"]') && Number(getComputedStyle(z).opacity) > 0;
        })
        .map((z) => z.parentElement.parentElement),
    );
  /** Where the crates `els` (each its outer move) show: their copies inside the windows of their lanes. */
  window.seen = (els) => {
    const out = [];
    for (const el of els) {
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
  /** Where the movers' copies on show stand, a fraction of their cycle, by their route loop's delay, in page order. */
  window.carriers = () =>
    [...box().querySelectorAll('[style*="offset-path"]')].flatMap((el, index) => {
      const a = el.getAnimations().find((x) => x.animationName === "iso-route");
      if (!a || !shown(el)) return [];
      const { delay, duration } = a.effect.getTiming();
      const f = ((((Number(a.currentTime) - delay) / duration) % 1) + 1) % 1;
      return [{ delay: Math.round(delay), f, index, path: getComputedStyle(el).offsetPath }];
    });
  /** Show `then` once the copy on show whose route loop has `delay` reaches `from` (to `from` + 0.03) of its cycle. */
  window.showAt = (delay, from, then) =>
    new Promise((resolve) => {
      const t0 = performance.now();
      const frame = () => {
        const on = window.carriers().find((c) => c.delay === delay);
        if (on && on.f >= from && on.f < from + 0.03) {
          window.motion.show(then);
          resolve(on.f);
        } else if (performance.now() - t0 > 20000) resolve(null);
        else requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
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
        out.push({ time, v: read(), pre: changed === null });
        if (performance.now() - t0 < ms) requestAnimationFrame(frame);
        // every frame's time from the change, those before it too: from when it was asked for instead, a timer that
        // runs late (a busy machine) would shorten the step across the change, and its speed would read as a hop
        else resolve(out.map(({ time, ...rest }) => ({ t: time - changed, ...rest })));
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

/** A CSS cubic-bezier easing's progress at `p` (0–1) of its time. */
function bezier(x1, y1, x2, y2, p) {
  const at = (a, b, s) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
  let [lo, hi] = [0, 1];
  for (let k = 0; k < 40; k++) {
    const s = (lo + hi) / 2;
    if (at(x1, x2, s) < p) lo = s;
    else hi = s;
  }
  return at(y1, y2, (lo + hi) / 2);
}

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

  // in the first frame it paints: the browser starts the loops of a box shown from hidden after it has run the frame's
  // callbacks, and tells of them (animationstart) only once that frame is on screen
  await check(`${shell}: a floor shown from a hidden box paints its first frame on the page's clock`, async () => {
    const page = await open(shell);
    const floor = { ...line(), stations: line().stations.map((s, k) => (k === 2 ? { ...s, status: "running" } : s)) };
    await show(page, { kind: "floor", floor: { ...floor, rovers: 2 }, hidden: true });
    await wait(page, 1300);
    const seen = await page.evaluate(
      (spec) =>
        new Promise((resolve) => {
          const box = document.getElementById("box");
          const out = {};
          // after layout, before the frame is painted: what that frame shows
          const ro = new ResizeObserver(() => {
            if (out.first || !box.getBoundingClientRect().width) return;
            const loops = box
              .getAnimations({ subtree: true })
              .filter((a) => a.effect.getTiming().iterations === Infinity);
            out.first = {
              off: window.offClock(),
              loops: loops.length,
              cart: window.cart(),
              t: document.timeline.currentTime,
            };
          });
          ro.observe(box);
          requestAnimationFrame(() => {
            window.motion.show(spec);
            requestAnimationFrame(() => {
              out.next = window.cart();
              out.t = document.timeline.currentTime;
              requestAnimationFrame(() => {
                out.after = window.cart();
                out.t2 = document.timeline.currentTime;
                ro.disconnect();
                resolve(out);
              });
            });
          });
        }),
      { kind: "floor", floor: { ...floor, rovers: 2 }, hidden: false },
    );
    await page.close();
    if (page.errors.length) return page.errors[0];
    if (!seen.first) return "the box was not seen shown";
    if (!seen.first.loops) return "no loops ran";
    if (seen.first.off.length)
      return `${seen.first.off.length} of ${seen.first.loops} loops off the clock: ${seen.first.off.slice(0, 3).join(", ")}`;
    if (!seen.first.cart || !seen.next || !seen.after) return "no cart on show";
    // from the first frame to the next, as far as its pace takes it (a frame that takes long to draw, a long way)
    const pace = dist(seen.next, seen.after) / Math.max(1, seen.t2 - seen.t);
    const far = dist(seen.first.cart, seen.next),
      due = pace * (seen.t - seen.first.t);
    if (far > due + 3)
      return `the cart moved ${far.toFixed(0)} px from the first frame to the next, ${Math.round(seen.t - seen.first.t)} ms later (${due.toFixed(0)} px at its pace)`;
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

  // Set off at the end of a long task, the page's clock is a long frame behind the time: the frame that shows it can
  // be timed before the moment it set off at (Chromium), where it must not stand behind where it stood.
  await check(`${shell}: a floor's cart set off just after a long task does not step back`, async () => {
    const page = await open(shell);
    const worst = [];
    for (let k = 0; k < 2; k++) {
      await show(page, { kind: "floor", floor: line() });
      await wait(page, 1500);
      await show(page, { kind: "floor", floor: line("idle") });
      await wait(page, 1500);
      const seen = await page.evaluate(
        (spec) =>
          new Promise((resolve) => {
            const out = [];
            let [n, going] = [0, false];
            // something else on the page animates, so a frame is asked for while the long task runs
            const busy = () => {
              if (!going) out.push({ v: window.cart(), pre: true });
              if (++n === 3)
                setTimeout(() => {
                  const t0 = performance.now();
                  while (performance.now() - t0 < 80);
                  going = true;
                  // each frame as it is painted: read after the callbacks the change asked for (attachMotion's asked
                  // as it saw the change, before this page's watch on the same box is told of it)
                  const told = new MutationObserver(() => {
                    told.disconnect();
                    requestAnimationFrame(frame);
                  });
                  told.observe(document.getElementById("box"), { subtree: true, childList: true, attributes: true });
                  window.motion.show(spec);
                });
              if (n < 16) requestAnimationFrame(busy);
            };
            const frame = () => {
              out.push({ v: window.cart(), pre: false });
              if (out.length < 16) requestAnimationFrame(frame);
              else resolve(out);
            };
            requestAnimationFrame(busy);
          }),
        { kind: "floor", floor: line() },
      );
      const at = seen.filter((s) => s.pre).at(-1)?.v,
        after = seen.filter((s) => !s.pre).map((s) => s.v);
      if (!at || after.some((v) => !v)) return "no cart on show";
      // how far along its way from where it stood each frame shows it: the way it goes, by where it gets to
      const way = [after.at(-1)[0] - at[0], after.at(-1)[1] - at[1]];
      const len = Math.hypot(...way);
      if (len < 2) return "it did not set off";
      worst.push(Math.min(...after.map((v) => ((v[0] - at[0]) * way[0] + (v[1] - at[1]) * way[1]) / len)));
    }
    await page.close();
    if (page.errors.length) return page.errors[0];
    if (Math.min(...worst) < -2)
      return `it stepped back ${worst.map((w) => (-w).toFixed(1)).join(", ")} px as it set off`;
  });

  // and stopped again by the next change, before a frame has shown it set off: it stays where it stood (it neither
  // steps back as it stops nor is set going by the frame the set-off asked for)
  await check(`${shell}: a floor's cart set off after a long task and stopped before a frame stays put`, async () => {
    const page = await open(shell);
    await show(page, { kind: "floor", floor: line() });
    await wait(page, 1500);
    await show(page, { kind: "floor", floor: line("idle") });
    await wait(page, 1500);
    const seen = await page.evaluate(
      ([go, stop]) =>
        new Promise((resolve) => {
          const stood = window.cart();
          // something else on the page animates, so a frame is asked for while the long task runs
          let n = 0;
          const busy = () => {
            if (++n < 60) requestAnimationFrame(busy);
          };
          requestAnimationFrame(busy);
          setTimeout(() => {
            const t0 = performance.now();
            while (performance.now() - t0 < 80);
            window.motion.show(go);
            queueMicrotask(() => window.motion.show(stop));
            setTimeout(() => {
              const loops = document
                .getElementById("box")
                .getAnimations({ subtree: true })
                .filter((a) => a.effect.getTiming().iterations === Infinity && a.effect.target.closest("[data-mover]"));
              resolve({ stood, then: window.cart(), running: loops.filter((a) => a.playState === "running").length });
            }, 1000);
          }, 50);
        }),
      [
        { kind: "floor", floor: line() },
        { kind: "floor", floor: line("idle") },
      ],
    );
    await page.close();
    if (page.errors.length) return page.errors[0];
    if (!seen.stood || !seen.then) return "no cart on show";
    if (seen.running) return `${seen.running} of its loops run while it stands`;
    if (dist(seen.stood, seen.then) > 1.5)
      return `it moved ${dist(seen.stood, seen.then).toFixed(1)} px while it stood`;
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

  // A running stacker stores into the slot `count` names: a count that changes while it is out at the rack moves it to
  // the new slot in a glide, never in one frame (the run and the lift its loops read were once rescaled at once). It
  // waits at the slot from 42% to 62% of its cycle: changed there, it stands still but for the glide.
  await check(`${shell}: a running stacker glides to its new slot when the count changes, never jumps`, async () => {
    const page = await open(shell);
    const problems = [];
    const rack = (count) => ({ kind: "rack", status: "running", count });
    const C = Math.cos(Math.PI / 6);
    // [from, to, how far its head moves (along the aisle), how far its carriage moves up (on to the next shelf)]
    for (const [from, to, along, up] of [
      [10, 11, 0.5, 0],
      [10, 16, -1, 0.5],
    ]) {
      await show(page, null);
      await show(page, rack(from));
      await wait(page, 300);
      const seen = await page.evaluate(
        ([what, then]) => window.watchAtPhase(0.45, 0.48, what, 4400, then),
        ["window.stacker()", rack(to)],
      );
      if (!seen) {
        problems.push(`${from} to ${to}: it never came to the slot`);
        continue;
      }
      const head = seen.map((s) => ({ ...s, v: s.v && s.v.slice(0, 2) }));
      const deck = seen.map((s) => ({ ...s, v: s.v && s.v.slice(2) }));
      for (const [name, samples] of [
        ["its head", head],
        ["its carriage", deck],
      ]) {
        const fast = jumps(
          samples.filter((s) => s.t < 600),
          4,
        );
        if (fast.speed > 0.5) problems.push(`${from} to ${to}: ${name} jumped (${fast.at})`);
      }
      // a cycle (4 s) on, at the slot again, it stands at the new one, still: where the old one was, moved by a slot or a shelf
      const before = head.filter((s) => s.pre).at(-1)?.v,
        lift = deck.filter((s) => s.pre).at(-1)?.v;
      const later = seen.filter((s) => s.t > 4150 && s.t < 4300);
      const [hx, hy, dx, dy] = later.at(-1)?.v ?? [];
      const want = [before[0] + along * C * 40, before[1] + along * 0.5 * 40];
      if (
        !later.length ||
        dist([hx, hy], want) > 2 ||
        dist([dx, dy], [lift[0] + hx - before[0], lift[1] + hy - before[1] - up * 40]) > 2
      )
        problems.push(
          `${from} to ${to}: a cycle later it stood at ${[hx, hy, dx, dy].map((n) => n?.toFixed(0))}, not by a slot from ` +
            `${before.map((n) => n.toFixed(0))} and ${lift.map((n) => n.toFixed(0))}`,
        );
    }
    await page.close();
    if (page.errors.length) return page.errors[0];
    if (problems.length) return problems.join("; ");
  });

  // Sent on while it glides to its new slot (the count changed again soon after), it carries on at the speed it has,
  // as a crate does: its run is a number (grid units), not a translation, and was once glided again from rest.
  await check(`${shell}: a running stacker sent on while it glides carries on at its speed, never stalls`, async () => {
    const page = await open(shell);
    const rack = (count) => ({ kind: "rack", status: "running", count });
    await show(page, rack(10));
    await wait(page, 300);
    // at the slot (42% to 62% of its 4 s cycle), to 11; 250 ms on, while it glides there, to 12
    const seen = await page.evaluate(
      ([one, two]) =>
        new Promise((resolve) => {
          const t0 = performance.now();
          const frame = () => {
            const f = window.stackPhase();
            if (f !== null && f >= 0.43 && f < 0.45) {
              let first = 0;
              let second = null;
              const watched = window.watch("window.stacker()", 800, one, 60);
              // after watch's own timer, which shows `one`: its time is the time of the change, near enough
              setTimeout(() => {
                first = performance.now();
                setTimeout(() => {
                  window.motion.show(two);
                  second = performance.now() - first;
                }, 250);
              }, 60);
              watched.then((out) => resolve({ out, second }));
            } else if (performance.now() - t0 > 20000) resolve(null);
            else requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        }),
      [rack(11), rack(12)],
    );
    await page.close();
    if (page.errors.length) return page.errors[0];
    if (!seen || seen.second === null) return "it never came to the slot";
    const { second } = seen;
    const head = seen.out.filter((s) => s.v).map((s) => ({ t: s.t, v: s.v.slice(0, 2) }));
    // its speed over about 60 ms: from the first frame at or after `from` to the first at or after `to` (a frame's time
    // can be earlier than the change it already shows, so the one before the change ends well before it)
    const speed = (from, to) => {
      const [a, b] = [head.find((s) => s.t >= from), head.find((s) => s.t >= to)];
      return a && b && b.t > a.t ? dist(a.v, b.v) / (b.t - a.t) : null;
    };
    const before = speed(second - 80, second - 20),
      after = speed(second + 10, second + 70);
    if (before === null || after === null) return "too few frames around the second change";
    if (before < 0.02) return `it was not gliding when sent on (${before.toFixed(3)} px/ms)`;
    if (after < before * 0.5)
      return `sent on, it slowed from ${before.toFixed(3)} to ${after.toFixed(3)} px/ms (set off again from rest)`;
  });

  // Another unit, while it is out at the slot, draws the rack anew under it, and it stands at the same slot at once (it
  // names the slot, `data-place`, and its run and lift are in units), not gliding there from where the old unit put it.
  await check(`${shell}: a running stacker stays at its slot when the unit changes, never glides`, async () => {
    const page = await open(shell);
    const rack = (unit) => ({ kind: "rack", status: "running", count: 27, unit });
    await show(page, rack(40));
    await wait(page, 300);
    const seen = await page.evaluate(
      ([what, then]) => window.watchAtPhase(0.45, 0.48, what, 900, then),
      ["window.stackDrift()", rack(28)],
    );
    await page.close();
    if (page.errors.length) return page.errors[0];
    if (!seen) return "it never came to the slot";
    // the frame that shows the change, and the one after, may still be on their way
    const after = seen.filter((s) => !s.pre).slice(2);
    const worst = Math.max(...after.map((s) => s.v ?? Infinity));
    if (!after.length || worst > 0.5)
      return `it stood up to ${worst.toFixed(1)} px off its slot after the change (${after.length} frames)`;
  });

  // The count and the unit changed in one update: it glides from the slot it stood at as that slot is drawn now, at the
  // new unit, to the next, never from where the old unit put it (past the rack's end, off its rail).
  await check(
    `${shell}: a running stacker glides from its slot as drawn now when the count and unit change`,
    async () => {
      const page = await open(shell);
      const rack = (count, unit) => ({ kind: "rack", status: "running", count, unit });
      // where its head stands at slot 10 and at slot 11, at unit 28, waiting there
      const at = [];
      for (const count of [10, 11]) {
        await show(page, null);
        await show(page, rack(count, 28));
        await wait(page, 300);
        at.push(await page.evaluate(() => window.readAtPhase(0.45, 0.5, "window.stacker()")));
      }
      await show(page, null);
      await show(page, rack(10, 40));
      await wait(page, 300);
      const seen = await page.evaluate(
        ([what, then]) => window.watchAtPhase(0.45, 0.48, what, 700, then),
        ["[window.stacker(), window.stackPlace()]", rack(11, 28)],
      );
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (!seen || at.some((v) => !v)) return "it never came to the slot";
      const [ten, eleven] = at.map((v) => v.slice(0, 2));
      const step = dist(ten, eleven);
      // the frames that show the new drawing, while it waits at the slot (to 62% of its 4 s cycle)
      const after = seen.filter((s) => !s.pre && s.t < 600 && s.v[1] === "11" && s.v[0]).map((s) => s.v[0].slice(0, 2));
      if (!after.length) return "the change never showed";
      const off = Math.max(...after.map((v) => Math.max(dist(v, ten), dist(v, eleven))));
      if (off > step + 2)
        return `its head stood ${off.toFixed(0)} px from slot 10 or 11 (${step.toFixed(0)} px apart) as now drawn`;
      if (dist(after.at(-1), eleven) > 2) return `it ended ${dist(after.at(-1), eleven).toFixed(0)} px from slot 11`;
    },
  );

  // A stacker whose count changed while it was stopped (idle, or the rack full) sets off from the in-feed where it was
  // parked, gliding out to its new slot as one that never ran does: not shown at once at the slot it stored into before
  // it stopped, then sliding from there.
  await check(`${shell}: a stacker whose count changed while stopped sets off from the in-feed`, async () => {
    const page = await open(shell);
    const problems = [];
    const rack = (count, status = "running") => ({ kind: "rack", status, count });
    for (const [name, steps] of [
      ["idle", [rack(3), rack(3, "idle"), rack(25, "idle")]],
      ["full", [rack(3), rack(32)]],
      ["never ran", [rack(25, "idle")]],
    ]) {
      await show(page, null);
      for (const s of steps) {
        await show(page, s);
        await wait(page, 700);
      }
      // waiting at the slot (42% to 62% of its 4 s cycle), so that all it does is the glide
      const seen = await page.evaluate(
        ([what, then]) => window.watchAtClock(4000, 0.44, 0.46, what, 850, then),
        ["window.stackerShift()", rack(25)],
      );
      if (!seen) {
        problems.push(`${name}: the clock never came round`);
        continue;
      }
      const after = seen.filter((s) => !s.pre && s.v);
      const last = after.at(-1)?.v;
      if (!last || Math.hypot(last[0], last[1]) < 50) {
        problems.push(`${name}: it never went out to slot 25`);
        continue;
      }
      // the first frame that shows it storing: no farther out than a glide from the in-feed has taken it by then
      const first = after[0];
      const out = Math.hypot(first.v[0], first.v[1]) / Math.hypot(last[0], last[1]);
      const due = bezier(0.6, 0, 0.35, 1, Math.min(1, Math.max(0, first.t) / 600));
      if (first.t < 400 && out > due + 0.15)
        problems.push(
          `${name}: ${Math.round(first.t)} ms after it set off it stood ${Math.round(out * 100)}% of the way out ` +
            `(a glide from the in-feed: ${Math.round(due * 100)}%)`,
        );
      // from where it was parked (where it stands off no place, as it has no run while stopped) on: a glide's pace,
      // never a step in one frame
      const fast = jumps(
        seen.map((s) => ({ ...s, v: s.v ?? [0, 0, 0] })),
        4,
      );
      if (fast.speed > 1) problems.push(`${name}: it jumped (${fast.at})`);
    }
    await page.close();
    if (page.errors.length) return page.errors[0];
    if (problems.length) return problems.join("; ");
  });

  // With motion reduced, a running stacker stands parked at the in-feed, its carriage down, as its resting pose is, and
  // stays there as the count changes: a loop that has no time, and a glide that is a change at once.
  await check(
    `${shell}: with motion reduced, a running stacker rests at the in-feed as the count changes`,
    async () => {
      const page = await open(shell, { reducedMotion: "reduce" });
      const out = [];
      for (const count of [10, 11, 16]) {
        await show(page, { kind: "rack", status: "running", count });
        await wait(page, 300);
        out.push(await page.evaluate(() => window.stackerShift()));
      }
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (out.some((v) => !v || v.some((n) => Math.abs(n) > 0.5)))
        return `it stood off its resting place: ${out.map((v) => v?.map((n) => n.toFixed(1)).join(" ")).join("; ")}`;
    },
  );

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

  // Firefox stops the page's clock while nothing on the page animates: what starts then goes by the time, not by where
  // the clock stood (a belt would set off ahead by the time it stood, a crate's glide be over before it shows).
  await check(
    `${shell}: with nothing else moving, a belt sets off from where it stood and a crate glides`,
    async () => {
      const page = await open(shell);
      /** Show `then` before any frame is asked for, and read `what` every frame for `ms`: [{ t, v }], t from the change. */
      const quiet = (what, ms, then) =>
        page.evaluate(
          ([what, ms, then]) =>
            new Promise((resolve) => {
              const read = new Function(`return ${what}`);
              const out = [{ t: 0, v: read() }];
              window.motion.show(then);
              const changed = performance.now();
              const frame = (time) => {
                out.push({ t: Math.max(1, time - changed), v: read() });
                if (performance.now() - changed < ms) requestAnimationFrame(frame);
                else resolve(out);
              };
              requestAnimationFrame(frame);
            }),
          [what, ms, then],
        );
      await show(page, { kind: "belt", status: "running" });
      await wait(page, 1000);
      await show(page, { kind: "belt", status: "idle" });
      await wait(page, 1500);
      const go = await quiet("window.belt()", 600, { kind: "belt", status: "running" });
      const stations = ["intake", "build", "test", "ship"].map((id) => station(id, "idle", "machine"));
      const floor = (at) => ({ kind: "floor", floor: { stations, items: [{ id: "A", at, status: "idle" }] } });
      await show(page, floor("build"));
      await wait(page, 1500);
      const sent = await quiet('window.crate("A")', 1500, floor("test"));
      await page.close();
      if (page.errors.length) return page.errors[0];
      let worst = { speed: 0, at: null };
      for (let i = 1; i < go.length; i++)
        go[i].v.forEach((c, k) => {
          const p = go[i - 1].v[k];
          if (!c || !p) return;
          const d = dist(p, c);
          const speed = d / (go[i].t - go[i - 1].t);
          // (one that comes round to the start of the belt has gone a belt's length, which is no hop)
          if (d >= 4 && d < 150 && speed > worst.speed)
            worst = { speed, at: `${Math.round(go[i].t)} ms, ${d.toFixed(0)} px` };
        });
      if (worst.speed > 0.3) return `setting off, the belt's crates hopped (${worst.at})`;
      const [start, end] = [sent[0].v, sent.at(-1).v];
      if (!Array.isArray(start) || !Array.isArray(end) || dist(start, end) < 20) return "the crate was not sent on";
      const between = sent.filter((s) => Array.isArray(s.v) && dist(s.v, start) > 1 && dist(s.v, end) > 1);
      if (between.length < 5) return `the crate glided in ${between.length} frames: it landed at once`;
    },
  );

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

  await check(
    `${shell}: with motion reduced, carts spread along one circuit by their delay stand apart, and stay as they stop`,
    async () => {
      const page = await open(shell, { reducedMotion: "reduce" });
      // half of its 8 s circuit apart by `delay` alone, no `progress` (null in the page's props, as not given); held by
      // one object, as a convoy that stops together is, and each by its own
      const carts = () =>
        page.evaluate(() =>
          [...document.querySelectorAll('#box [style*="offset-path"]')]
            .filter((el) => getComputedStyle(el).visibility !== "hidden")
            .map((el) => {
              const r = el.getBoundingClientRect();
              return [r.x + r.width / 2, r.y + r.height / 2];
            })
            .sort((a, b) => a[0] - b[0]),
        );
      const problems = [];
      for (const own of [false, true]) {
        const spec = (status) => ({
          kind: "convoy",
          status,
          own,
          convoy: [
            [0, null],
            [4, null],
          ],
        });
        await show(page, spec("running"));
        await wait(page, 400);
        const going = await carts();
        await show(page, spec("idle"));
        await wait(page, 400);
        const stopped = await carts();
        const name = own ? "each held by its own" : "held by one";
        if (going.length !== 2) problems.push(`${name}: ${going.length} carts on show`);
        else if (dist(going[0], going[1]) < 40)
          problems.push(`${name}: they stand ${dist(going[0], going[1]).toFixed(0)} px apart`);
        else if (stopped.length !== 2 || going.some((c, k) => dist(c, stopped[k]) > 1))
          problems.push(`${name}: stopped, they stand at ${JSON.stringify(stopped)}, not ${JSON.stringify(going)}`);
      }
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return problems.join("; ");
    },
  );

  await check(`${shell}: a crate sent to a full station's pile travels there, then goes into it`, async () => {
    const page = await open(shell);
    const stations = ["intake", "build", "test", "ship"].map((id) => station(id, "running"));
    // Test's row holds four: P4 on top of its pile, P5 under it; X, failed, waits at Build
    const floor = (at) => ({
      stations,
      layout: "line",
      unit: 40,
      items: [...[1, 2, 3, 4, 5].map((k) => ({ id: `P${k}`, at: "test" })), { id: "X", at, status: "failed" }],
    });
    await show(page, { kind: "floor", floor: floor("build") });
    await wait(page, 900);
    const seen = await page.evaluate((s) => window.watch('[window.failed(), window.crate("P4")]', 1400, s), {
      kind: "floor",
      floor: floor("test"),
    });
    await page.close();
    if (page.errors.length) return page.errors[0];
    const start = seen.filter((s) => s.pre).at(-1)?.v[0];
    const pile = seen.at(-1).v[1];
    if (!Array.isArray(start) || !Array.isArray(pile)) return "X at Build, or the pile's top crate, was not on show";
    // on its way out of Build's queue it shows, then passes through Build (between the lanes' windows), and comes out
    // into Test's pile, where it shows until its move is done
    const gone = seen.find((s) => !s.pre && s.t > 30 && s.t < 250 && !Array.isArray(s.v[0]));
    if (gone) return `it went from sight ${Math.round(gone.t)} ms after it was sent, before it reached Build`;
    if (!seen.some((s) => !s.pre && s.t < 450 && Array.isArray(s.v[0]) && dist(s.v[0], start) > 10))
      return "it was not seen on its way";
    const last = seen.filter((s) => Array.isArray(s.v[0])).at(-1);
    if (last.t < 450 || dist(last.v[0], pile) > 1.5)
      return `it was last seen ${Math.round(last.t)} ms after it was sent, ${dist(last.v[0], pile).toFixed(0)} px from the pile`;
    const end = seen.filter((s) => s.t > 1000);
    if (end.some((s) => Array.isArray(s.v[0]))) return "it was still on show over the pile 1 s after it was sent";
  });

  // Two crates on their way into one pile: sent in one update, or the second while the first is on its way (Y, 250 ms
  // after X). The one sent first (X, failed) goes on to the pile, and into it, as one sent alone does.
  for (const apart of [0, 250])
    await check(
      `${shell}: a crate on its way into a pile gets there when another is sent to it ${apart ? `${apart} ms after` : "with it"}`,
      async () => {
        const page = await open(shell);
        const stations = ["intake", "build", "test", "ship"].map((id) => station(id, "running"));
        const floor = (x, y) => ({
          stations,
          layout: "line",
          unit: 40,
          items: [
            ...[1, 2, 3, 4, 5].map((k) => ({ id: `P${k}`, at: "test" })),
            { id: "X", at: x, status: "failed" },
            { id: "Y", at: y },
          ],
        });
        await show(page, { kind: "floor", floor: floor("build", "build") });
        await wait(page, 900);
        const seen = await page.evaluate(
          ([first, second, ms]) => {
            // the second change, `ms` after the first (which `watch` makes 100 ms in)
            if (ms) setTimeout(() => window.motion.show(second), 100 + ms);
            return window.watch('[window.failed(), window.crate("P4")]', 1400, ms ? first : second);
          },
          [{ kind: "floor", floor: floor("test", "build") }, { kind: "floor", floor: floor("test", "test") }, apart],
        );
        await page.close();
        if (page.errors.length) return page.errors[0];
        const pile = seen.at(-1).v[1];
        if (!Array.isArray(pile)) return "the pile's top crate was not on show";
        const gone = seen.find((s) => !s.pre && s.t > 30 && s.t < 250 && !Array.isArray(s.v[0]));
        if (gone) return `X went from sight ${Math.round(gone.t)} ms after it was sent, on its way`;
        const last = seen.filter((s) => Array.isArray(s.v[0])).at(-1);
        if (!last || last.t < 450 || dist(last.v[0], pile) > 1.5)
          return last
            ? `X was last seen ${Math.round(last.t)} ms after it was sent, ${dist(last.v[0], pile).toFixed(0)} px from the pile`
            : "X was never seen";
        if (seen.some((s) => s.t > 1000 && Array.isArray(s.v[0])))
          return "X was still on show over the pile 1 s after it was sent";
      },
    );

  // Carts on one circuit, held by one object or each by one of its own (a line that stops at once stops them all).
  for (const own of [false, true])
    await check(
      `${shell}: carts held by ${own ? "objects of their own" : "one object"} are drawn in order, before they ran and wherever they stopped`,
      async () => {
        const page = await open(shell);
        const problems = [];
        // where they stand, read from their loops: each cart's one copy on show, and its order against the other's
        const judge = async (convoy, when, delays) => {
          const on = await page.evaluate(() => window.carriers());
          const mine = delays.map((d) => on.filter((c) => c.delay === d));
          if (mine.some((m) => m.length !== 1))
            return problems.push(`${when}: ${mine.map((m) => m.length)} copies on show`);
          const [a, b] = mine.map((m) => m[0]);
          const truth = await page.evaluate(([c, fa, fb]) => window.convoyTruth(c, 0, 1, fa, fb), [convoy, a.f, b.f]);
          if (truth === null)
            return problems.push(`${when}: the carts stand in each other (${a.f.toFixed(3)}, ${b.f.toFixed(3)})`);
          if ((truth === -1 && a.index > b.index) || (truth === 1 && a.index < b.index))
            problems.push(`${when}: drawn in the wrong order at ${a.f.toFixed(3)} and ${b.f.toFixed(3)} of the cycle`);
          return [a.f, b.f];
        };
        const PERIOD = 8;
        // delay and progress that put the carts apart differently: before they run, and once they have run and stopped
        for (const convoy of [
          [
            [0, 0],
            [4, 0.1],
          ],
          [
            [0, 0.3],
            [2, 0.05],
          ],
        ]) {
          const name = convoy.map(([d, p]) => `${d}/${p}`).join(" and ");
          const held = convoy.map(([, p]) => -Math.round(p * PERIOD * 1000));
          const running = convoy.map(([d]) => -Math.round(d * 1000));
          const spec = (status) => ({ kind: "convoy", convoy, status, own });
          await show(page, null);
          await show(page, spec("idle"));
          await wait(page, 300);
          const fresh = await judge(convoy, `${name}, before they ran`, held);
          if (Array.isArray(fresh) && fresh.some((f, k) => Math.abs(f - convoy[k][1]) > 0.002))
            problems.push(
              `${name}: before they ran, they stood at ${fresh.map((f) => f.toFixed(3))}, not at their progress`,
            );
          // set off, they come onto their clocks over a moment or two, as one
          await show(page, spec("running"));
          await wait(page, 3500);
          // stopped at moments all round the cycle, the cart in front of the other there and behind it here
          for (let k = 0; k < 16; k++) {
            await show(page, spec("running"));
            const from = k / 16;
            const at = await page.evaluate(([d, f, s]) => window.showAt(d, f, s), [running[0], from, spec("idle")]);
            if (at === null) {
              problems.push(`${name}: the first cart never came to ${from} of its cycle`);
              continue;
            }
            await wait(page, 150);
            const stood = await judge(convoy, `${name}, stopped at ${at.toFixed(3)}`, held);
            // where each stood when they stopped: as far apart as their delays put them
            const apart = (convoy[1][0] - convoy[0][0]) / PERIOD;
            if (Array.isArray(stood) && Math.abs(((stood[1] - stood[0] - apart + 1.5) % 1) - 0.5) > 0.005)
              problems.push(
                `${name}, stopped at ${at.toFixed(3)}: they stood ${(stood[1] - stood[0]).toFixed(3)} apart`,
              );
            // an update while they stand cuts their copies otherwise (a box inside the circuit): they stay where they are
            if (k % 4 === 1 && Array.isArray(stood)) {
              await show(page, { ...spec("idle"), inner: true });
              await wait(page, 150);
              const still = await judge(convoy, `${name}, stopped at ${at.toFixed(3)}, a box added`, held);
              if (Array.isArray(still) && still.some((f, n) => Math.abs(((f - stood[n] + 1.5) % 1) - 0.5) > 0.002))
                problems.push(
                  `${name}, stopped at ${at.toFixed(3)}: a box added, they moved to ${still.map((f) => f.toFixed(3))}`,
                );
            }
          }
        }
        await page.close();
        if (page.errors.length) return page.errors[0];
        if (problems.length) return `${problems.length} wrong: ${problems.slice(0, 3).join("; ")}`;
      },
    );

  // Set off for the first time, carts whose `progress` puts them apart otherwise than their clocks do came onto the
  // clock each at a pace of its own, and stood apart as no drawing has them until both were on it (2.7 s on 8 s).
  await check(
    `${shell}: carts set off for the first time keep their order, running and stopped on the way`,
    async () => {
      const page = await open(shell);
      const problems = [];
      const PERIOD = 8;
      for (const own of [false, true])
        for (const convoy of [
          [
            [0, 0],
            [4, 0.1],
          ],
          [
            [0, 0.3],
            [2, 0.05],
          ],
        ])
          for (const stopAfter of [null, 500, 1300]) {
            const name = `${convoy.map(([d, p]) => `${d}/${p}`).join(" and ")}${own ? ", held apart" : ""}`;
            const running = convoy.map(([d]) => -Math.round(d * 1000));
            const held = convoy.map(([, p]) => -Math.round(p * PERIOD * 1000));
            const apart = (convoy[1][0] - convoy[0][0]) / PERIOD;
            const spec = (status) => ({ kind: "convoy", convoy, status, own });
            await show(page, null);
            await show(page, spec("idle"));
            await wait(page, 300);
            // each frame after it sets off: its two copies on show, as far apart as their clocks put them, in order
            const frames = await page.evaluate(
              ([then, ms]) => window.watch("window.carriers()", ms, then),
              [spec("running"), stopAfter ?? 3200],
            );
            const before = frames.filter((x) => x.pre).at(-1)?.v;
            let first = null,
              next = null;
            for (const { t, v, pre } of frames) {
              if (pre || t < 0) continue;
              const mine = running.map((d) => v.filter((c) => c.delay === d));
              if (mine.some((m) => m.length !== 1)) {
                if (t > 40)
                  problems.push(`${name}: ${mine.map((m) => m.length)} copies on show ${Math.round(t)} ms in`);
                continue;
              }
              const [a, b] = mine.map((m) => m[0]);
              if (!first) first = { t, f: [a.f, b.f] };
              else next ??= { t, f: [a.f, b.f] };
              const off = Math.abs(((b.f - a.f - apart + 1.5) % 1) - 0.5);
              if (off > 0.004) {
                problems.push(`${name}: ${Math.round(t)} ms in, they stood ${(b.f - a.f).toFixed(3)} apart`);
                break;
              }
              const truth = await page.evaluate(
                ([c, fa, fb]) => window.convoyTruth(c, 0, 1, fa, fb),
                [convoy, a.f, b.f],
              );
              if ((truth === -1 && a.index > b.index) || (truth === 1 && a.index < b.index)) {
                problems.push(`${name}: ${Math.round(t)} ms in, drawn in the wrong order`);
                break;
              }
            }
            // and moved to that spacing as they set off, each by no more than half of what their two spacings differ by
            if (Array.isArray(before) && first) {
              const was = held.map((d) => before.find((c) => c.delay === d)?.f);
              const need = Math.abs(((convoy[1][1] - convoy[0][1] - apart + 1.5) % 1) - 0.5) / 2;
              // where they were as they set off: the first frame after, less the way they have gone since (a busy
              // machine draws that frame late), as the frame after that has them going
              const turn = (d) => ((d + 1.5) % 1) - 0.5;
              const set = first.f.map((f, k) =>
                next && next.t > first.t ? f - turn(next.f[k] - f) * (first.t / (next.t - first.t)) : f,
              );
              const moved = set.map((f, k) => Math.abs(turn(f - was[k])));
              if (moved.some((m) => m > need + 0.03))
                problems.push(`${name}: they moved ${moved.map((m) => m.toFixed(3))} of the cycle as they set off`);
            }
            if (stopAfter === null) continue;
            // stopped on their way back onto the clock: as far apart as their clocks put them, in order
            await show(page, spec("idle"));
            await wait(page, 150);
            const on = await page.evaluate(() => window.carriers());
            const mine = held.map((d) => on.filter((c) => c.delay === d));
            if (mine.some((m) => m.length !== 1)) {
              problems.push(`${name}, stopped after ${stopAfter} ms: ${mine.map((m) => m.length)} copies on show`);
              continue;
            }
            const [a, b] = mine.map((m) => m[0]);
            if (Math.abs(((b.f - a.f - apart + 1.5) % 1) - 0.5) > 0.004)
              problems.push(`${name}, stopped after ${stopAfter} ms: they stood ${(b.f - a.f).toFixed(3)} apart`);
            const truth = await page.evaluate(([c, fa, fb]) => window.convoyTruth(c, 0, 1, fa, fb), [convoy, a.f, b.f]);
            if ((truth === -1 && a.index > b.index) || (truth === 1 && a.index < b.index))
              problems.push(`${name}, stopped after ${stopAfter} ms: drawn in the wrong order`);
          }
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return `${problems.length} wrong: ${problems.slice(0, 3).join("; ")}`;
    },
  );

  // A PanZoom round a floor: its spotlight stays with a crate, it is fitted from the first frame it is shown, and a
  // hand that takes it while it glides takes it where it is drawn.
  const YARD = ["intake", "build", "test", "review", "ship", "park", "done"];
  const yard = (at, spotlight, { hidden, extra = [] } = {}) => ({
    kind: "floor",
    hidden,
    pan: { height: 360, spotlight },
    floor: {
      stations: YARD.map((id, k) => station(id, k === 1 ? "running" : "idle", k === 0 || k === 6 ? "dock" : "press")),
      items: [{ id: "WO-1", at, status: "running" }, { id: "WO-2", at: "intake", status: "queued" }, ...extra],
      unit: 40,
    },
  });
  /** How far the crate `id` shows from the middle of the frame, in px. */
  const offCentre = (page, id) =>
    page.evaluate((id) => {
      const r = document.querySelector('[role="group"][aria-label="The yard"]').getBoundingClientRect();
      const at = window.crate(id);
      return Array.isArray(at) ? Math.round(Math.hypot(at[0] - (r.x + r.width / 2), at[1] - (r.y + r.height / 2))) : at;
    }, id);

  await check(
    `${shell}: a spotlight stays with its crate: sent on as it is spotlit, sent on later, arriving later`,
    async () => {
      const page = await open(shell);
      const problems = [];
      const far = (what, off) => (typeof off !== "number" || off > 24) && problems.push(`${what}: ${off} px off`);
      await show(page, yard("intake"));
      await wait(page, 800);
      // in one update, sent from one end of the line to the other and spotlit
      await show(page, yard("done", "WO-1"));
      await wait(page, 3500);
      far("sent on as it was spotlit", await offCentre(page, "WO-1"));
      // spotlit where it rests, then sent on
      await show(page, yard("done"));
      await wait(page, 1200);
      await show(page, yard("done", "WO-1"));
      await wait(page, 1200);
      far("spotlit at rest", await offCentre(page, "WO-1"));
      await show(page, yard("test", "WO-1"));
      await wait(page, 3500);
      far("sent on after it was spotlit", await offCentre(page, "WO-1"));
      // spotlit before it is on the floor
      await show(page, yard("test", "WO-9"));
      await wait(page, 1200);
      await show(page, yard("test", "WO-9", { extra: [{ id: "WO-9", at: "ship", status: "running" }] }));
      await wait(page, 2500);
      far("arrived after it was spotlit", await offCentre(page, "WO-9"));
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return problems.join("; ");
    },
  );

  await check(
    `${shell}: a spotlight frames all of what it names: a selectable group round a long belt, its button in the frame`,
    async () => {
      const page = await open(shell);
      const problems = [];
      /**
       * Each drawn [data-select] of `id` that is not wholly in the frame, how much of the frame all of them take (the
       * larger of their width and height over the frame's, less its 8px margins), and the scale the content is drawn at.
       */
      const framed = (id) =>
        page.evaluate((id) => {
          const frame = document.querySelector('[role="group"][aria-label="The yard"]');
          const f = frame.getBoundingClientRect();
          const [l, t] = [f.left + frame.clientLeft, f.top + frame.clientTop];
          const [r, b] = [l + frame.clientWidth, t + frame.clientHeight];
          const out = [];
          const all = [Infinity, Infinity, -Infinity, -Infinity];
          for (const el of frame.querySelectorAll("[data-select]")) {
            if (el.getAttribute("data-select") !== id) continue;
            const e = el.getBoundingClientRect();
            if (e.width === 0 && e.height === 0) continue;
            [all[0], all[1]] = [Math.min(all[0], e.left), Math.min(all[1], e.top)];
            [all[2], all[3]] = [Math.max(all[2], e.right), Math.max(all[3], e.bottom)];
            const what = el.getAttribute("role") === "button" ? "its button" : el.tagName.toLowerCase();
            if (e.left < l - 0.5 || e.top < t - 0.5 || e.right > r + 0.5 || e.bottom > b + 0.5)
              out.push(`${what} at ${[e.left - l, e.top - t, e.right - l, e.bottom - t].map(Math.round).join(",")}`);
          }
          const content = frame.querySelector("[data-part=content]");
          const fill = Math.max((all[2] - all[0]) / (r - l - 16), (all[3] - all[1]) / (b - t - 16));
          return { out, fill, scale: content.getBoundingClientRect().width / content.offsetWidth };
        }, id);
      // the docs' recipe: at 2.5 times the fit, a 16-long belt's middle filled the frame and its label's button stood
      // 55–101 px above it
      for (const length of [8, 16, 24]) {
        const spec = (spotlight) => ({ kind: "group", length, unit: 40, pan: { height: 400, spotlight } });
        // (fitted again once the 700 ms glide to the new size is over)
        await show(page, spec());
        await wait(page, 1200);
        const { scale: fitted } = await framed("line");
        for (const id of ["line", "hall"]) {
          await show(page, spec(id));
          await wait(page, 1500);
          const { out, fill, scale } = await framed(id);
          const name = `${id} beside a ${length}-long belt`;
          if (out.length) problems.push(`${name}: ${out.join("; ")} out of the frame`);
          // as near as it can be: 2.5 times the fit (no more than twice its own size), or filling the frame
          const want = Math.max(fitted, Math.min(2, fitted * 2.5));
          if (Math.abs(scale / want - 1) > 0.01 && Math.abs(fill - 1) > 0.01 && scale > fitted * 1.01)
            problems.push(`${name} at ${scale.toFixed(3)} (fit ${fitted.toFixed(3)}), filling ${fill.toFixed(3)}`);
          await show(page, spec());
          await wait(page, 1000);
        }
      }
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return problems.join("; ");
    },
  );

  await check(
    `${shell}: a spotlit station whose arm swings stands still in the frame as the floor updates`,
    async () => {
      const page = await open(shell);
      // Firefox measured a group holding a looping transform as larger than it is drawn, by more or less as the loop
      // turned: each update moved the view (by up to 280px) and zoomed it (1.41 to 1.95)
      const arm = (tick) => ({
        kind: "floor",
        pan: { height: 300, spotlight: "pick" },
        floor: {
          stations: [
            station("intake", "done", "dock"),
            { ...station("pick", "running", "arm"), agents: 2, load: (tick % 10) / 10 },
            station("test", "idle", "scanner"),
            station("ship", "idle", "dock"),
          ],
          items: [{ id: "WO-1", at: "pick", status: "running" }],
          layout: "u",
          unit: 24,
        },
      });
      await show(page, arm(0));
      await wait(page, 1500);
      const views = new Set();
      for (let tick = 1; tick <= 12; tick++) {
        await show(page, arm(tick));
        await wait(page, 350);
        views.add(await page.evaluate(() => document.querySelector("[data-part=content]").style.transform));
      }
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (views.size > 1) return `the view moved ${views.size - 1} times in 12 updates: ${[...views].slice(0, 4)}`;
    },
  );

  await check(
    `${shell}: a PanZoom shown from a hidden box is fitted from the first frame, without a glide`,
    async () => {
      const page = await open(shell);
      const problems = [];
      const READ = `(() => { const c = document.querySelector("[data-part=content]"); return c ? [+c.getBoundingClientRect().width.toFixed(1), c.dataset.glide ?? ""] : null; })()`;
      await show(page, yard("intake", undefined, { hidden: true }));
      await wait(page, 500);
      for (const round of ["mounted hidden", "closed and opened again"]) {
        const seen = await page.evaluate(([what, s]) => window.watch(what, 1000, s), [READ, yard("intake")]);
        // from the second frame after the change: what the first painted
        const after = seen.filter((s) => !s.pre).slice(1);
        const end = after.at(-1)?.v;
        if (!end || !(end[0] > 0)) problems.push(`${round}: nothing drawn`);
        else {
          const off = after.find((s) => !s.v || Math.abs(s.v[0] - end[0]) > 0.5 || s.v[1] === "view");
          if (off)
            problems.push(
              `${round}: ${off.v?.[0]} px wide (${end[0]} at the end), glide "${off.v?.[1]}", at ${Math.round(off.t)} ms`,
            );
        }
        await show(page, yard("intake", undefined, { hidden: true }));
        await wait(page, 300);
      }
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return problems.join("; ");
    },
  );

  await check(
    `${shell}: a drag or the wheel begun while a PanZoom glides takes the content where it is drawn`,
    async () => {
      const page = await open(shell);
      const problems = [];
      await show(page, yard("intake"));
      await page.evaluate(() => {
        const rect = () => {
          const r = document.querySelector("[data-part=content]").getBoundingClientRect();
          return [r.x, r.y, r.width];
        };
        window.drawn = rect;
        // before the frame hears the press
        window.addEventListener("pointerdown", () => (window.atDown = rect()), true);
        window.addEventListener("wheel", () => (window.atDown = rect()), true);
      });
      for (const how of ["drag", "wheel"]) {
        await wait(page, 800);
        for (let i = 0; i < 2; i++) await page.click("[data-zoom=in]");
        await wait(page, 500);
        await page.click("[data-zoom=fit]");
        await wait(page, 150);
        const fr = await page.locator('[role="group"][aria-label="The yard"]').boundingBox();
        const [x, y] = [fr.x + 60, fr.y + 60];
        await page.mouse.move(x, y);
        if (how === "drag") {
          await page.mouse.down();
          await page.mouse.move(x + 6, y);
        } else await page.mouse.wheel(0, 2);
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
        const [before, after] = await page.evaluate(() => [window.atDown, window.drawn()]);
        if (how === "drag") await page.mouse.up();
        const want = how === "drag" ? [6, 0] : [0, -2];
        const moved = [after[0] - before[0], after[1] - before[1]];
        if (
          Math.abs(moved[0] - want[0]) > 1.5 ||
          Math.abs(moved[1] - want[1]) > 1.5 ||
          Math.abs(after[2] / before[2] - 1) > 0.01
        )
          problems.push(
            `${how}: moved ${moved.map((v) => v.toFixed(1)).join(", ")} px and ×${(after[2] / before[2]).toFixed(3)}, not ${want.join(", ")}`,
          );
        await page.click("[data-zoom=fit]");
      }
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return problems.join("; ");
    },
  );

  await check(
    `${shell}: a click, or two fingers that rest and lift, while a PanZoom glides lets the glide go on`,
    async () => {
      const page = await open(shell);
      const problems = [];
      // In the page: start a glide, press the content `at` ms into it with `fingers` pointers and let go at once,
      // without moving; read the content's width every frame. What the press held, the first frame after it is let go
      // (and how long after), and where it ends.
      const run = (start, fingers, at) =>
        page.evaluate(
          ([start, fingers, at]) =>
            new Promise((resolve) => {
              const frame = document.querySelector('[role="group"][aria-label="The yard"]');
              const content = frame.querySelector("[data-part=content]");
              const width = () => content.getBoundingClientRect().width;
              const r = frame.getBoundingClientRect();
              const press = (type) => {
                for (let id = 1; id <= fingers; id++)
                  content.dispatchEvent(
                    new PointerEvent(type, {
                      bubbles: true,
                      cancelable: true,
                      pointerId: 40 + id,
                      pointerType: fingers > 1 ? "touch" : "mouse",
                      isPrimary: id === 1,
                      button: 0,
                      clientX: r.x + 120 + id * 60,
                      clientY: r.y + 120,
                    }),
                  );
              };
              const out = { held: null, glide: null, after: null, end: null };
              let up = null;
              if (start === "in") frame.querySelector("[data-zoom=in]").click();
              else window.motion.show(start);
              setTimeout(() => {
                out.glide = content.dataset.glide ?? "";
                press("pointerdown");
                out.held = width();
                press("pointerup");
                up = performance.now();
                const next = () => {
                  out.after = [width(), Math.round(performance.now() - up)];
                  setTimeout(() => resolve({ ...out, end: width() }), 1200);
                };
                requestAnimationFrame(next);
              }, at);
            }),
          [start, fingers, at],
        );
      const fit = async () => {
        await page.click("[data-zoom=fit]");
        await wait(page, 1000);
      };
      await show(page, yard("intake"));
      await wait(page, 1000);
      // a zoom button's 200 ms glide, and a click 60 ms in: it goes on from there, not to its end in one frame
      for (let tries = 0; ; tries++) {
        const { held, glide, after, end } = await run("in", 1, 60);
        await fit();
        // the press came too late, or the frame after it too late, to tell (a busy machine): again
        if ((glide !== "step" || after[1] > 120 || Math.abs(end - held) < 20) && tries < 3) continue;
        if (glide !== "step") problems.push(`button: the press came after the glide (${glide})`);
        else if (Math.abs(after[0] - end) < 0.5)
          problems.push(`button: at its end (${end.toFixed(1)} px wide) ${after[1]} ms after the click`);
        else if (!((after[0] - held) * (end - held) >= 0))
          problems.push(`button: went back from ${held} to ${after[0]}`);
        break;
      }
      // a spotlight given back sets off a 700 ms glide to the fit; two fingers rest on it 150 ms in, then lift
      const want = await page.evaluate(
        () => document.querySelector("[data-part=content]").getBoundingClientRect().width,
      );
      await show(page, yard("done", "WO-1"));
      await wait(page, 1500);
      const { glide, end } = await run(yard("done"), 2, 150);
      const fitted = await page.evaluate(() => document.querySelector("[data-zoom=fit]").getAttribute("aria-disabled"));
      if (glide !== "view") problems.push(`fingers: they came after the glide (${glide})`);
      if (Math.abs(end - want) > 0.5 || fitted !== "true")
        problems.push(
          `fingers: ${end.toFixed(1)} px wide once lifted, not the fit's ${want.toFixed(1)} (Fit ${fitted})`,
        );
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return problems.join("; ");
    },
  );

  await check(
    `${shell}: two fingers that jitter by less than PAN_ZOOM_DRAG while a PanZoom glides are a click; a pinch pinches`,
    async () => {
      // Chromium: real touch, through the DevTools protocol; Firefox and WebKit: pointer events made in the page
      const real = ENGINE === "chromium";
      const page = await open(shell, real ? { hasTouch: true } : {});
      const cdp = real ? await page.context().newCDPSession(page) : null;
      const problems = [];
      const frameOf = '[role="group"][aria-label="The yard"]';
      await show(page, yard("intake"));
      await wait(page, 1000);
      await page.evaluate(() => {
        window.clicks = 0;
        document.querySelector("[data-part=content]").addEventListener("click", () => window.clicks++);
      });
      const fr = await page.locator(frameOf).boundingBox();
      // finger 2 moves by `[dx, dy]`; both lift after
      const at = ([dx, dy]) => [
        { x: fr.x + 200, y: fr.y + 150, id: 1 },
        { x: fr.x + 300 + dx, y: fr.y + 150 + dy, id: 2 },
      ];
      const touch = (type, points) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
      const synthetic = (moves) =>
        page.evaluate(
          ([moves, frameOf]) => {
            const content = document.querySelector(`${frameOf} [data-part=content]`);
            const r = document.querySelector(frameOf).getBoundingClientRect();
            const send = (type, id, x, y) =>
              content.dispatchEvent(
                new PointerEvent(type, {
                  bubbles: true,
                  cancelable: true,
                  pointerId: 60 + id,
                  pointerType: "touch",
                  isPrimary: id === 1,
                  button: type === "pointermove" ? -1 : 0,
                  clientX: r.x + x,
                  clientY: r.y + y,
                }),
              );
            send("pointerdown", 1, 200, 150);
            send("pointerdown", 2, 300, 150);
            let last = [300, 150];
            for (const [dx, dy] of moves) send("pointermove", 2, (last = [300 + dx, 150 + dy])[0], last[1]);
            send("pointerup", 2, ...last);
            send("pointerup", 1, 200, 150);
            // the click a browser may send for the press: a pinch swallows it
            content.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
          },
          [moves, frameOf],
        );
      const press = async (moves) => {
        if (!real) return synthetic(moves);
        await touch("touchStart", [at([0, 0])[0]]);
        await touch("touchStart", at([0, 0]));
        for (const move of moves) {
          await wait(page, 16);
          await touch("touchMove", at(move));
        }
        await wait(page, 30);
        await touch("touchEnd", []);
      };
      const read = () =>
        page.evaluate((frameOf) => {
          const frame = document.querySelector(frameOf);
          return {
            width: frame.querySelector("[data-part=content]").getBoundingClientRect().width,
            fit: frame.querySelector("[data-zoom=fit]").getAttribute("aria-disabled"),
            clicks: window.clicks,
          };
        }, frameOf);
      const want = (await read()).width;
      const cases = [
        { name: "1 px", moves: [[1, 0]], pinch: false },
        { name: "0.3 px", moves: [[0.3, 0.3]], pinch: false },
        {
          name: "a pinch",
          moves: [
            [10, 0],
            [20, 0],
            [40, 0],
          ],
          pinch: true,
        },
      ];
      for (const { name, moves, pinch } of cases) {
        // a spotlight given back sets off a 700 ms glide to the fit; two fingers rest on it 150 ms in
        await show(page, yard("done", "WO-1"));
        await wait(page, 1500);
        const before = (await read()).clicks;
        await show(page, yard("done"));
        await wait(page, 150);
        await press(moves);
        await wait(page, 1300);
        const { width, fit, clicks } = await read();
        if (pinch) {
          if (fit !== null || Math.abs(width - want) < 2)
            problems.push(
              `${name}: ${width.toFixed(1)} px wide once lifted (the fit's ${want.toFixed(1)}), Fit ${fit}`,
            );
          if (clicks !== before) problems.push(`${name}: its click reached the content`);
        } else {
          if (fit !== "true" || Math.abs(width - want) > 0.5)
            problems.push(
              `${name}: ${width.toFixed(1)} px wide once lifted, not the fit's ${want.toFixed(1)} (Fit ${fit})`,
            );
          if (!real && clicks !== before + 1) problems.push(`${name}: its click did not reach the content`);
        }
        // the view given back, if the press took it
        if (fit === null) await page.click("[data-zoom=fit]");
        await wait(page, 900);
      }
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return problems.join("; ");
    },
  );

  await check(
    `${shell}: a PanZoom drag keeps what the wheel did while it was held, and a finger left from a pinch carries at once`,
    async () => {
      const page = await open(shell);
      const problems = [];
      const frameOf = '[role="group"][aria-label="The yard"]';
      await show(page, yard("intake"));
      await wait(page, 1000);
      const rect = () =>
        page.evaluate((frameOf) => {
          const r = document.querySelector(`${frameOf} [data-part=content]`).getBoundingClientRect();
          return [r.x, r.y, r.width];
        }, frameOf);
      const off = (a, b, want) =>
        Math.abs(b[0] - a[0] - want[0]) > 1 || Math.abs(b[1] - a[1] - want[1]) > 1 || Math.abs(b[2] / a[2] - 1) > 0.01;
      const fr = await page.locator(frameOf).boundingBox();
      // the mouse pressed on the content, the wheel turned 40 px, then a drag of 10 px to the right
      const start = await rect();
      await page.mouse.move(fr.x + 200, fr.y + 150);
      await page.mouse.down();
      await page.mouse.wheel(0, 40);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
      for (let i = 1; i <= 5; i++) await page.mouse.move(fr.x + 200 + 2 * i, fr.y + 150);
      await page.mouse.up();
      const dragged = await rect();
      if (off(start, dragged, [10, -40]))
        problems.push(`wheel then drag: moved ${dragged[0] - start[0]}, ${dragged[1] - start[1]}, not 10, -40`);
      await page.click("[data-zoom=fit]");
      await wait(page, 900);
      // two fingers pinch, one lifts, the other moves 2 px: the view goes with it at once
      const [pinched, carried] = await page.evaluate((frameOf) => {
        const content = document.querySelector(`${frameOf} [data-part=content]`);
        const r = document.querySelector(frameOf).getBoundingClientRect();
        const send = (type, id, x, y) =>
          content.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              pointerId: 70 + id,
              pointerType: "touch",
              isPrimary: id === 1,
              button: type === "pointermove" ? -1 : 0,
              clientX: r.x + x,
              clientY: r.y + y,
            }),
          );
        const at = () => {
          const b = content.getBoundingClientRect();
          return [b.x, b.y, b.width];
        };
        send("pointerdown", 1, 200, 150);
        send("pointerdown", 2, 300, 150);
        send("pointermove", 2, 340, 150);
        send("pointerup", 2, 340, 150);
        const pinched = at();
        send("pointermove", 1, 202, 151);
        const carried = at();
        send("pointerup", 1, 202, 151);
        return [pinched, carried];
      }, frameOf);
      if (off(pinched, carried, [2, 1]))
        problems.push(
          `a finger left from a pinch: moved ${carried[0] - pinched[0]}, ${carried[1] - pinched[1]}, not 2, 1`,
        );
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return problems.join("; ");
    },
  );

  await check(
    `${shell}: Fit pressed while a hand drags a PanZoom answers, and the hand carries its glide on from where it is drawn`,
    async () => {
      // Chromium: a real finger, through the DevTools protocol; Firefox and WebKit: touch pointer events made in the
      // page. Fit by the mouse beside the finger, or by a key on the focused controls
      const real = ENGINE === "chromium";
      const page = await open(shell, real ? { hasTouch: true } : {});
      const cdp = real ? await page.context().newCDPSession(page) : null;
      const problems = [];
      const frameOf = '[role="group"][aria-label="The yard"]';
      await show(page, yard("intake"));
      await wait(page, 1000);
      const fr = await page.locator(frameOf).boundingBox();
      const finger = async (type, x, y) => {
        if (real)
          return cdp.send("Input.dispatchTouchEvent", {
            type,
            touchPoints: type === "touchEnd" ? [] : [{ id: 1, x: fr.x + x, y: fr.y + y }],
          });
        await page.evaluate(
          ([type, x, y, frameOf]) => {
            const r = document.querySelector(frameOf).getBoundingClientRect();
            const name = { touchStart: "pointerdown", touchMove: "pointermove", touchEnd: "pointerup" }[type];
            document.querySelector(`${frameOf} [data-part=content]`).dispatchEvent(
              new PointerEvent(name, {
                bubbles: true,
                cancelable: true,
                pointerId: 90,
                pointerType: "touch",
                isPrimary: true,
                button: name === "pointermove" ? -1 : 0,
                clientX: r.x + x,
                clientY: r.y + y,
              }),
            );
          },
          [type, x, y, frameOf],
        );
      };
      const width = () =>
        page.evaluate(
          (frameOf) => document.querySelector(`${frameOf} [data-part=content]`).getBoundingClientRect().width,
          frameOf,
        );
      const fitWidth = await width();
      for (const how of ["click", "key"]) {
        // zoomed in three steps, so that Fit has far to glide
        for (let i = 0; i < 3; i++) await page.click(`${frameOf} [data-zoom=in]`);
        await wait(page, 400);
        const zoomed = await width();
        await page.evaluate((frameOf) => document.querySelector(`${frameOf} [data-zoom=in]`).focus(), frameOf);
        await finger("touchStart", 200, 150);
        for (let i = 1; i <= 10; i++) {
          await finger("touchMove", 200 + 3 * i, 150 + i);
          await wait(page, 10);
        }
        await wait(page, 50);
        if (how === "click") {
          const b = await page.locator(`${frameOf} [data-zoom=fit]`).boundingBox();
          await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
        } else await page.keyboard.press("0");
        const glide = await page.evaluate(
          (frameOf) => document.querySelector(`${frameOf} [data-part=content]`).dataset.glide ?? null,
          frameOf,
        );
        if (glide !== "view") problems.push(`${how}: Fit did not set off (glide ${glide})`);
        await wait(page, 120);
        // the width every frame from now, across the hand's next 2 px
        await page.evaluate((frameOf) => {
          const c = document.querySelector(`${frameOf} [data-part=content]`);
          window.widths = [];
          const f = () => {
            window.widths.push(c.getBoundingClientRect().width);
            if (window.widths.length < 30) requestAnimationFrame(f);
          };
          requestAnimationFrame(f);
        }, frameOf);
        await wait(page, 40);
        await finger("touchMove", 232, 161);
        await wait(page, 500);
        await finger("touchEnd", 232, 161);
        const widths = await page.evaluate(() => window.widths);
        let step = 0;
        for (let i = 1; i < widths.length; i++) step = Math.max(step, Math.abs(widths[i] - widths[i - 1]));
        const end = widths.at(-1);
        // a frame of the glide is a small part of it; a jump to where it was going is most of what was left
        if (glide === "view" && step > 0.25 * (zoomed - fitWidth))
          problems.push(
            `${how}: the content jumped ${step.toFixed(0)} px wide in a frame (${zoomed.toFixed(0)} to ${fitWidth.toFixed(0)} in all)`,
          );
        if (glide === "view" && Math.abs(end - fitWidth) < 2)
          problems.push(`${how}: the hand's move drew it at the fit at once`);
        await page.click(`${frameOf} [data-zoom=fit]`);
        await wait(page, 900);
      }
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return problems.join("; ");
    },
  );

  await check(
    `${shell}: what a PanZoom spotlights moves by its own CSS transition or animation as if it were not spotlit`,
    async () => {
      const page = await open(shell);
      const problems = [];
      await show(page, yard("intake"));
      await wait(page, 800);
      // the app's own content in the frame: a thing and its twin, each moved by a CSS transition (or a CSS
      // animation) of its own; the thing is spotlit
      for (const how of ["transition", "animation"]) {
        const seen = await page.evaluate(
          (how) =>
            new Promise((resolve) => {
              const frame = document.querySelector('[role="group"][aria-label="The yard"]');
              const content = frame.querySelector("[data-part=content]");
              const style = document.head.appendChild(document.createElement("style"));
              style.textContent = "@keyframes e2e-along { from { translate: 0 } to { translate: 600px } }";
              const make = (id, top, select) => {
                const el = content.appendChild(document.createElement("div"));
                el.id = id;
                if (select) el.setAttribute("data-select", select);
                Object.assign(el.style, {
                  position: "absolute",
                  left: "100px",
                  top: `${top}px`,
                  width: "40px",
                  height: "40px",
                  background: "var(--color-info)",
                  transition: "transform 1500ms linear",
                  transform: "translateX(0px)",
                });
                return el;
              };
              const els = [make("e2e-thing", 60, "e2e-x"), make("e2e-twin", 160)];
              frame.setAttribute("data-spotlight", "e2e-x");
              setTimeout(() => {
                const cb = () => content.getBoundingClientRect();
                const x = (el) => (el.getBoundingClientRect().x - cb().x) / (cb().width / content.offsetWidth);
                for (const el of els)
                  if (how === "transition") el.style.transform = "translateX(600px)";
                  else el.style.animation = "e2e-along 1500ms linear forwards";
                let worst = 0;
                const t0 = performance.now();
                const read = () => {
                  worst = Math.max(worst, Math.abs(x(els[0]) - x(els[1])));
                  if (performance.now() - t0 < 1600) return requestAnimationFrame(read);
                  setTimeout(() => {
                    const [a, f] = [els[0], frame].map((el) => el.getBoundingClientRect());
                    const off = Math.hypot(
                      a.x + a.width / 2 - (f.x + f.width / 2),
                      a.y + a.height / 2 - (f.y + f.height / 2),
                    );
                    frame.removeAttribute("data-spotlight");
                    for (const el of els) el.remove();
                    style.remove();
                    resolve({ worst: Math.round(worst), off: Math.round(off) });
                  }, 1200);
                };
                requestAnimationFrame(read);
              }, 1200);
            }),
          how,
        );
        if (seen.worst > 4) problems.push(`${how}: ${seen.worst} px from its twin`);
        if (seen.off > 24) problems.push(`${how}: ${seen.off} px off the frame's middle at the end`);
        await wait(page, 1000);
      }
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return problems.join("; ");
    },
  );

  await check(
    `${shell}: a PanZoom does not move the content from under a press, and a key's focus stays in sight of a glide`,
    async () => {
      const page = await open(shell);
      const problems = [];
      const drawn = () =>
        page.evaluate(() => {
          const r = document.querySelector("[data-part=content]").getBoundingClientRect();
          return [r.x, r.y];
        });
      // held while the spotlit crate is sent on, then dragged 6 px: it moves 6 px from where it was held
      await show(page, yard("intake", "WO-1"));
      await wait(page, 1500);
      const fr = await page.locator('[role="group"][aria-label="The yard"]').boundingBox();
      await page.mouse.move(fr.x + 40, fr.y + 40);
      await page.mouse.down();
      const held = await drawn();
      await show(page, yard("done", "WO-1"));
      await wait(page, 1200);
      const still = await drawn();
      await page.mouse.move(fr.x + 46, fr.y + 40);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const dragged = await drawn();
      await page.mouse.up();
      if (Math.hypot(still[0] - held[0], still[1] - held[1]) > 1)
        problems.push(`held, it moved ${(still[0] - held[0]).toFixed(1)}, ${(still[1] - held[1]).toFixed(1)} px`);
      if (Math.hypot(dragged[0] - held[0] - 6, dragged[1] - held[1]) > 1.5)
        problems.push(
          `dragged 6 px, it moved ${(dragged[0] - held[0]).toFixed(1)}, ${(dragged[1] - held[1]).toFixed(1)} px`,
        );
      // a key brings focus in just as a spotlight glide sets off for the other end: it is in sight when that is over
      await show(page, yard("done"));
      await page.click("[data-zoom=fit]");
      await wait(page, 1200);
      await page.focus("[data-zoom=in]");
      await show(page, yard("done", "WO-1"));
      await wait(page, 60);
      for (let i = 0; i < 4; i++) {
        await page.keyboard.press("Shift+Tab");
        if (await page.evaluate(() => !!document.activeElement?.closest("[data-part=content]"))) break;
      }
      await wait(page, 1500);
      const seen = await page.evaluate(() => {
        const [e, f] = [document.activeElement, document.querySelector('[role="group"][aria-label="The yard"]')].map(
          (el) => el.getBoundingClientRect(),
        );
        const w = Math.max(0, Math.min(f.right, e.right) - Math.max(f.left, e.left));
        const h = Math.max(0, Math.min(f.bottom, e.bottom) - Math.max(f.top, e.top));
        return { name: document.activeElement.getAttribute("aria-label"), share: (w * h) / (e.width * e.height) };
      });
      if (!(seen.share > 0.99)) problems.push(`focus (${seen.name}) ${Math.round(seen.share * 100)}% in sight`);
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return problems.join("; ");
    },
  );

  // Movers that select (a cart, a drone, an agent, each given `select`): a press on the copy shown selects it, a
  // hidden copy never takes one, and a PanZoom that spotlights one follows it round its loop each frame, and stops.
  const MOVER_CYCLE = 4;
  const movers = (spotlight, status) => ({ kind: "movers", status, pan: { height: 360, spotlight } });
  /** Counts the animation frames the page asks for from now on (`window.rafs`). */
  const countFrames = (page) =>
    page.evaluate(() => {
      if (window.rafs !== undefined) return;
      window.rafs = 0;
      const ask = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (fn) =>
        ask((t) => {
          window.rafs++;
          fn(t);
        });
    });
  /** How many frames the page ran in `ms`. */
  const framesIn = async (page, ms = 800) => {
    const a = await page.evaluate(() => window.rafs);
    await wait(page, ms);
    return (await page.evaluate(() => window.rafs)) - a;
  };
  /**
   * Each frame for `ms`: where the shown copy of `id` is drawn, from the frame's middle ([dx, dy]), whether all of it
   * is inside the frame, how many of its copies are shown, and the scale the content is drawn at.
   */
  const followed = (page, id, ms) =>
    page.evaluate(
      ([id, ms]) =>
        new Promise((resolve) => {
          const frame = document.querySelector('[role="group"][aria-label="The yard"]');
          const content = frame.querySelector("[data-part=content]");
          const out = [];
          const t0 = performance.now();
          const read = () => {
            const f = frame.getBoundingClientRect();
            const on = [...frame.querySelectorAll("[data-select]")].filter(
              (el) => el.getAttribute("data-select") === id && getComputedStyle(el).visibility !== "hidden",
            );
            // what is drawn of it, without its press area
            const shapes = on.flatMap((el) => [...el.querySelectorAll("polygon, path, circle, ellipse, line, rect")]);
            const boxes = shapes.filter((s) => s.getAttribute("pointer-events") !== "visible");
            const r = boxes.map((s) => s.getBoundingClientRect()).filter((b) => b.width || b.height);
            const [l, t, rr, b] = r.length
              ? [
                  Math.min(...r.map((x) => x.left)),
                  Math.min(...r.map((x) => x.top)),
                  Math.max(...r.map((x) => x.right)),
                  Math.max(...r.map((x) => x.bottom)),
                ]
              : [NaN, NaN, NaN, NaN];
            out.push({
              shown: on.length,
              off: [(l + rr) / 2 - (f.left + f.width / 2), (t + b) / 2 - (f.top + f.height / 2)],
              inside: l >= f.left && t >= f.top && rr <= f.right && b <= f.bottom,
              scale: content.getBoundingClientRect().width / content.offsetWidth,
            });
            if (performance.now() - t0 < ms) requestAnimationFrame(read);
            else resolve(out);
          };
          requestAnimationFrame(read);
        }),
      [id, ms],
    );

  await check(
    `${shell}: a PanZoom follows a spotlit cart, drone and agent round their loops, inside the frame, at one scale`,
    async () => {
      const page = await open(shell);
      const problems = [];
      await show(page, movers());
      await wait(page, 600);
      // the cart over two whole cycles, the drone and the agent over one
      for (const [id, cycles] of [
        ["cart", 2],
        ["drone", 1],
        ["agent", 1],
      ]) {
        await show(page, movers(id));
        // in from the fit (700 ms), then followed
        await wait(page, 900);
        const seen = await followed(page, id, cycles * MOVER_CYCLE * 1000);
        const scales = seen.map((s) => s.scale);
        const out = seen.filter((s) => !s.inside).length;
        const worst = Math.max(...seen.map((s) => Math.hypot(...s.off)));
        const copies = new Set(seen.map((s) => s.shown));
        if (seen.length < cycles * MOVER_CYCLE * 20) problems.push(`${id}: only ${seen.length} frames`);
        if (out) problems.push(`${id}: out of the frame in ${out} of ${seen.length} frames`);
        if (!(worst <= 40)) problems.push(`${id}: up to ${worst.toFixed(0)} px off the frame's middle`);
        if (Math.max(...scales) - Math.min(...scales) > 1e-3)
          problems.push(`${id}: zoomed ${Math.min(...scales).toFixed(3)}–${Math.max(...scales).toFixed(3)}`);
        if (!(Math.min(...scales) > 1.2)) problems.push(`${id}: not moved in on (scale ${scales[0].toFixed(3)})`);
        if (copies.size !== 1 || !copies.has(1)) problems.push(`${id}: ${[...copies]} copies shown at once`);
      }
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return problems.join("; ");
    },
  );

  await check(
    `${shell}: a PanZoom's follow stops when the reader drags, the spotlight goes, the mover stops, and on unmount`,
    async () => {
      const page = await open(shell);
      const problems = [];
      await countFrames(page);
      const transform = () => page.evaluate(() => document.querySelector("[data-part=content]").style.transform);
      await show(page, movers());
      await wait(page, 400);
      const idle = await framesIn(page);
      if (idle !== 0) problems.push(`${idle} frames with nothing spotlit`);
      await show(page, movers("cart"));
      await wait(page, 400);
      const on = await framesIn(page);
      if (on < 20) problems.push(`only ${on} frames in 800 ms while it follows`);
      // the reader drags: the view is theirs and nothing runs
      const fr = await page.locator('[role="group"][aria-label="The yard"]').boundingBox();
      await page.mouse.move(fr.x + 30, fr.y + 30);
      await page.mouse.down();
      await page.mouse.move(fr.x + 70, fr.y + 50, { steps: 4 });
      await page.mouse.up();
      await wait(page, 100);
      const theirs = await transform();
      const dragged = await framesIn(page);
      if (dragged !== 0) problems.push(`${dragged} frames after a drag`);
      if ((await transform()) !== theirs) problems.push(`the view moved after a drag`);
      // Fit gives it back: followed again; the spotlight cleared: nothing runs
      await page.click("[data-zoom=fit]");
      await wait(page, 300);
      if ((await framesIn(page, 500)) < 10) problems.push(`not followed again after Fit`);
      await show(page, movers());
      await wait(page, 100);
      const cleared = await framesIn(page);
      if (cleared !== 0) problems.push(`${cleared} frames after the spotlight was cleared`);
      // stopped (any status but running), it is framed where it stands, and nothing runs
      await show(page, movers("drone"));
      await wait(page, 1200);
      await show(page, movers("drone", "idle"));
      await wait(page, 1200);
      const stopped = await framesIn(page);
      if (stopped !== 0) problems.push(`${stopped} frames once the drone stopped`);
      const [still] = await followed(page, "drone", 1);
      if (!still.inside || Math.hypot(...still.off) > 24)
        problems.push(`stopped, the drone stands ${still.off.map(Math.round)} px off the middle`);
      // unmounted while it follows
      await show(page, movers("agent"));
      await wait(page, 500);
      await show(page, null);
      await wait(page, 100);
      const gone = await framesIn(page);
      if (gone !== 0) problems.push(`${gone} frames after unmount`);
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return problems.join("; ");
    },
  );

  await check(
    `${shell}: with motion reduced, a PanZoom frames a spotlit mover where it stands, and runs nothing`,
    async () => {
      const page = await open(shell);
      const problems = [];
      await page.emulateMedia({ reducedMotion: "reduce" });
      await countFrames(page);
      await show(page, movers());
      await wait(page, 300);
      for (const id of ["cart", "drone", "agent"]) {
        await show(page, movers(id));
        await wait(page, 300);
        const frames = await framesIn(page);
        const seen = await followed(page, id, 300);
        if (frames !== 0) problems.push(`${id}: ${frames} frames`);
        const offs = seen.map((s) => Math.hypot(...s.off));
        if (seen.some((s) => !s.inside) || Math.max(...offs) > 24)
          problems.push(`${id}: ${Math.round(Math.max(...offs))} px off the middle`);
        if (Math.max(...seen.map((s) => s.scale)) < 1.2) problems.push(`${id}: not moved in on`);
      }
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return problems.join("; ");
    },
  );

  await check(
    `${shell}: a PanZoom moves from one followed mover to another without a jump, and follows again when motion is let go`,
    async () => {
      const page = await open(shell);
      const problems = [];
      await countFrames(page);
      await show(page, movers("cart"));
      await wait(page, 1200);
      // in a frame, the agent is spotlit in the cart's place: how far it is from the frame's middle then, and in the
      // frames after (the spec is the one `movers("agent")` gives)
      const offs = await page.evaluate(
        (spec) =>
          new Promise((resolve) => {
            const frame = document.querySelector('[role="group"][aria-label="The yard"]');
            const off = () => {
              const el = [...frame.querySelectorAll('[data-select="agent"]')].find(
                (e) => getComputedStyle(e).visibility !== "hidden",
              );
              const [r, f] = [el.getBoundingClientRect(), frame.getBoundingClientRect()];
              return Math.hypot(
                r.left + r.width / 2 - f.left - f.width / 2,
                r.top + r.height / 2 - f.top - f.height / 2,
              );
            };
            const out = [];
            requestAnimationFrame(() => {
              out.push(off());
              window.motion.show(spec);
              const read = () => {
                out.push(off());
                if (out.length < 60) requestAnimationFrame(read);
                else resolve(out);
              };
              requestAnimationFrame(read);
            });
          }),
        movers("agent"),
      );
      // moved in on from where the view was, as a glide would: not there in the next frame
      if (!(offs[0] > 60)) problems.push(`the agent stood only ${offs[0].toFixed(0)} px from the middle`);
      else if (offs[1] < 0.5 * offs[0])
        problems.push(`the view jumped to the agent: ${offs[0].toFixed(0)} px off, then ${offs[1].toFixed(0)}`);
      if (!(offs.at(-1) < 40)) problems.push(`the agent is ${offs.at(-1).toFixed(0)} px off once moved in on`);
      const [after] = await followed(page, "agent", 1);
      if (!after.inside) problems.push(`the agent is not in the frame once moved to`);
      // motion reduced: framed where it stands, nothing runs; let go again with nothing else changed: followed again
      await page.emulateMedia({ reducedMotion: "reduce" });
      await wait(page, 600);
      const calm = await framesIn(page, 500);
      if (calm !== 0) problems.push(`${calm} frames with motion reduced`);
      // framed where it then stands (Firefox draws it there a frame after its loop has gone)
      const [still] = await followed(page, "agent", 1);
      if (!still.inside || !(Math.hypot(...still.off) <= 40))
        problems.push(`motion reduced, the agent stands ${still.off.map(Math.round)} px off the frame's middle`);
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await wait(page, 1000);
      const again = await followed(page, "agent", 1500);
      const off = Math.max(...again.map((s) => Math.hypot(...s.off)));
      if (again.some((s) => !s.inside) || !(off <= 40))
        problems.push(`motion let go again, the agent is ${off.toFixed(0)} px off the frame's middle`);
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return problems.join("; ");
    },
  );

  // with motion reduced the cart stands still, and is framed where it stands from the first frame too (no transition,
  // which reduced motion keeps for a moment, paints that frame unfitted in Firefox and WebKit)
  for (const reduced of [false, true])
    await check(
      reduced
        ? `${shell}: with motion reduced, a PanZoom shown from a hidden box is on its spotlit cart from the first frame`
        : `${shell}: a PanZoom shown from a hidden box is on its followed cart from the first frame, and follows without a glide`,
      async () => {
        const page = await open(shell, reduced ? { reducedMotion: "reduce" } : {});
        const problems = [];
        await show(page, { ...movers("cart"), hidden: true });
        await wait(page, 500);
        for (const round of ["first open", "opened again"]) {
          // in the frame it is shown: after layout, before it is painted (what that frame shows), then each frame after
          const seen = await page.evaluate(
            (spec) =>
              new Promise((resolve) => {
                const box = document.getElementById("box");
                const read = () => {
                  const frame = document.querySelector('[role="group"][aria-label="The yard"]');
                  const content = frame.querySelector("[data-part=content]");
                  const el = [...frame.querySelectorAll('[data-select="cart"]')].find(
                    (e) => getComputedStyle(e).visibility !== "hidden",
                  );
                  const [r, f, c] = [el, frame, content].map((e) => e.getBoundingClientRect());
                  const scale = c.width / content.offsetWidth;
                  const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
                  return {
                    off: Math.hypot(x - f.left - f.width / 2, y - f.top - f.height / 2),
                    scale,
                    // where it is in the content, at its own size
                    at: [(x - c.left) / scale, (y - c.top) / scale],
                  };
                };
                const out = [];
                const ro = new ResizeObserver(() => {
                  if (out.length || !box.getBoundingClientRect().width) return;
                  out.push(read());
                  ro.disconnect();
                });
                requestAnimationFrame(() => {
                  ro.observe(box);
                  window.motion.show(spec);
                  const t0 = performance.now();
                  const next = () => {
                    out.push(read());
                    if (performance.now() - t0 < 1200) requestAnimationFrame(next);
                    else resolve(out);
                  };
                  requestAnimationFrame(next);
                });
              }),
            movers("cart"),
          );
          const scale = seen.at(-1).scale;
          if (!(scale > 1.2)) problems.push(`${round}: not moved in on (scale ${scale.toFixed(3)})`);
          // the first frame painted, and each after it: at the scale it is followed at, the cart in the middle. Read in a
          // frame before the view has followed the cart in it, by as far as the cart went since the frame before
          const off = seen.findIndex((s, k) => {
            const went = k ? dist(s.at, seen[k - 1].at) * scale : 0;
            return Math.abs(s.scale - scale) > 1e-3 || !(s.off <= 8 + went);
          });
          if (off !== -1)
            problems.push(
              `${round}: frame ${off} is drawn at ${seen[off].scale.toFixed(3)} (${scale.toFixed(3)} followed), the cart ${seen[off].off.toFixed(0)} px off the middle`,
            );
          await show(page, { ...movers("cart"), hidden: true });
          // closed while the cart goes on: opened again, the view it was left at is stale
          await wait(page, 1500);
        }
        await page.close();
        if (page.errors.length) return page.errors[0];
        if (problems.length) return problems.join("; ");
      },
    );

  // In a closed <details> (native, or the kit's Disclosure) the frame keeps its size: content-visibility hides it, so
  // nothing tells it it is hidden by its size. Opened by its summary, it is drawn as from any hidden box: on the cart it
  // follows, or at its view, from the first frame painted, with no ease or glide into it.
  /**
   * Open `#wrap` and read `what` as the frame it opens in is painted (after layout, from a ResizeObserver on `#wrap`,
   * which grows), then each frame after for `ms`. The first entry is the frame painted. `how` opens it: "click", the
   * pointer on its summary, as a reader does, between frames; "frame", its summary clicked in an animation frame, after
   * the browser has moved what loops for that frame; or a spec to show (its Dialog open), as an app's update does.
   */
  const opened = async (page, what, ms = 1200, how = "click") => {
    await page.evaluate(
      ([what, ms]) => {
        const read = new Function(`return ${what}`);
        const wrap = document.getElementById("wrap");
        const out = [];
        window.reading = new Promise((resolve) => {
          const ro = new ResizeObserver(() => {
            if (out.length || !wrap.closest("details, dialog").open) return;
            out.push(read());
            ro.disconnect();
            const t0 = performance.now();
            const each = () => {
              out.push(read());
              if (performance.now() - t0 < ms) requestAnimationFrame(each);
              else resolve(out);
            };
            requestAnimationFrame(each);
          });
          ro.observe(wrap);
          // never opened
          setTimeout(() => resolve(out), ms + 10000);
        });
      },
      [what, ms],
    );
    // the observer's first word, of the closed size, is had before it opens
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    if (how === "click") await page.click("#wrap > summary");
    else if (how === "frame")
      await page.evaluate(() => requestAnimationFrame(() => document.querySelector("#wrap > summary").click()));
    else await show(page, how);
    const out = await page.evaluate(() => window.reading);
    return out.length ? out : [null];
  };
  const closeWrap = (page) =>
    page.evaluate(() => {
      const wrap = document.getElementById("wrap");
      if (wrap.open) wrap.querySelector(":scope > summary").click();
    });
  /** The followed cart: how far it shows from the frame's middle, the scale drawn, and where it is in the content. */
  const CART = `(() => {
    const frame = document.querySelector('[role="group"][aria-label="The yard"]');
    const content = frame.querySelector("[data-part=content]");
    const el = [...frame.querySelectorAll('[data-select="cart"]')].find((e) => getComputedStyle(e).visibility !== "hidden");
    const [r, f, c] = [el, frame, content].map((e) => e.getBoundingClientRect());
    const scale = c.width / content.offsetWidth;
    const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
    return { off: Math.hypot(x - f.left - f.width / 2, y - f.top - f.height / 2), scale, at: [(x - c.left) / scale, (y - c.top) / scale], glide: content.dataset.glide ?? "" };
  })()`;
  /** The view drawn: the content's transform as painted, and its glide. */
  const VIEW = `(() => { const c = document.querySelector("[data-part=content]"); const r = c.getBoundingClientRect(); return { at: [+r.left.toFixed(1), +r.top.toFixed(1), +r.width.toFixed(1)], glide: c.dataset.glide ?? "" }; })()`;
  for (const wrap of ["details", "disclosure"]) {
    await check(
      `${shell}: a PanZoom in a closed ${wrap} is on its followed cart from the first frame it is opened, and follows without a glide`,
      async () => {
        const page = await open(shell);
        const problems = [];
        await show(page, { ...movers("cart"), wrap });
        await wait(page, 1500);
        for (const [round, how] of [
          ["first open", "click"],
          ["opened again", "click"],
          ["opened again in an animation frame", "frame"],
        ]) {
          const seen = await opened(page, CART, 1200, how);
          if (!seen[0]) problems.push(`${round}: the details did not open`);
          const scale = seen.at(-1).scale;
          if (!(scale > 1.2)) problems.push(`${round}: not moved in on (scale ${scale.toFixed(3)})`);
          // the first frame painted, and each after it: at the scale it is followed at, the cart in the middle (read in a
          // frame before the view has followed the cart in it, by as far as the cart went since the frame before)
          const off = seen.findIndex((s, k) => {
            if (!s) return true;
            const went = k && seen[k - 1] ? dist(s.at, seen[k - 1].at) * scale : 0;
            return Math.abs(s.scale - scale) > 1e-3 || !(s.off <= 8 + went) || s.glide === "view";
          });
          if (off !== -1)
            problems.push(
              `${round}: frame ${off} is drawn at ${seen[off]?.scale.toFixed(3)} (${scale.toFixed(3)} followed), the cart ${seen[off]?.off.toFixed(0)} px off the middle`,
            );
          // closed while the cart goes on: opened again, the view it was left at is stale
          await closeWrap(page);
          await wait(page, 1500);
        }
        await page.close();
        if (page.errors.length) return page.errors[0];
        if (problems.length) return problems.join("; ");
      },
    );

    await check(
      `${shell}: a PanZoom in a closed ${wrap} shows a spotlight set, changed or taken away while closed from the first frame it is opened, without a glide`,
      async () => {
        const page = await open(shell);
        const problems = [];
        // standing still: framed where it stands
        const still = (spotlight) => ({ ...movers(spotlight, "idle"), wrap });
        await show(page, still("cart"));
        await wait(page, 800);
        const views = {};
        for (const [round, spotlight] of [
          ["spotlit from the start", "cart"],
          ["the spotlight taken away while closed", undefined],
          ["spotlit again while closed", "cart"],
          ["another thing spotlit while closed", "drone"],
        ]) {
          await show(page, still(spotlight));
          await wait(page, 1000);
          const seen = await opened(page, VIEW, 900);
          const end = seen.at(-1);
          views[round] = end.at.join(",");
          const off = seen.findIndex(
            (s) => !s || s.glide === "view" || s.at.some((v, k) => Math.abs(v - end.at[k]) > 0.5),
          );
          if (off !== -1)
            problems.push(
              `${round}: frame ${off} is drawn at ${seen[off]?.at} (${end.at} at the end), glide "${seen[off]?.glide}"`,
            );
          await closeWrap(page);
          await wait(page, 300);
        }
        // each a view of its own: the spotlight moved it
        if (
          new Set(Object.values(views)).size !== 3 ||
          views["spotlit from the start"] !== views["spotlit again while closed"]
        )
          problems.push(`views: ${JSON.stringify(views)}`);
        await page.close();
        if (page.errors.length) return page.errors[0];
        if (problems.length) return problems.join("; ");
      },
    );
  }

  // A Dialog round the frame is display: none while closed, as a Collapsible's body: the frame has no size, and it is
  // measured once it has one again (the ResizeObserver), when the scene's loops are back on the page's clock. Measured
  // as the dialog's `open` changes, before that, the cart is found where its loop starts.
  await check(
    `${shell}: a PanZoom in a closed Dialog is on its followed cart from the first frame it is opened`,
    async () => {
      const page = await open(shell);
      const problems = [];
      const spec = (open) => ({ ...movers("cart"), wrap: "dialog", open });
      await show(page, spec(false));
      await wait(page, 1500);
      for (const round of ["first open", "opened again"]) {
        const seen = await opened(page, CART, 1200, spec(true));
        if (!seen[0]) problems.push(`${round}: the dialog did not open`);
        const scale = seen.at(-1).scale;
        if (!(scale > 1.2)) problems.push(`${round}: not moved in on (scale ${scale.toFixed(3)})`);
        const off = seen.findIndex((s, k) => {
          if (!s) return true;
          const went = k && seen[k - 1] ? dist(s.at, seen[k - 1].at) * scale : 0;
          return Math.abs(s.scale - scale) > 1e-3 || !(s.off <= 8 + went) || s.glide === "view";
        });
        if (off !== -1)
          problems.push(
            `${round}: frame ${off} is drawn at ${seen[off]?.scale.toFixed(3)} (${scale.toFixed(3)} followed), the cart ${seen[off]?.off.toFixed(0)} px off the middle`,
          );
        await show(page, spec(false));
        await wait(page, 1500);
      }
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return problems.join("; ");
    },
  );

  await check(
    `${shell}: a PanZoom scrolled out of sight follows nothing, and follows its mover again when back`,
    async () => {
      const page = await open(shell);
      const problems = [];
      await countFrames(page);
      await show(page, movers("cart"));
      await wait(page, 1000);
      if ((await framesIn(page, 500)) < 10) problems.push(`not followed in sight`);
      await page.evaluate(() => {
        document.body.style.paddingBottom = "3000px";
        window.scrollTo(0, 2000);
      });
      await wait(page, 200);
      const away = await framesIn(page);
      if (away !== 0) problems.push(`${away} frames out of sight`);
      await page.evaluate(() => window.scrollTo(0, 0));
      // moved in on again (700 ms), then followed
      await wait(page, 900);
      const back = await followed(page, "cart", 500);
      const off = Math.max(...back.map((s) => Math.hypot(...s.off)));
      if (back.some((s) => !s.inside) || !(off <= 40))
        problems.push(`back in sight, the cart is ${off.toFixed(0)} px off`);
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return problems.join("; ");
    },
  );

  await check(
    `${shell}: a press on a moving cart, drone or agent selects it; a hidden copy never takes one`,
    async () => {
      const page = await open(shell);
      const problems = [];
      await show(page, movers());
      await wait(page, 400);
      // every frame for a whole cycle: what takes a press at the middle of each copy's press area
      const seen = await page.evaluate(
        (ms) =>
          new Promise((resolve) => {
            const out = { tries: 0, hidden: 0, lost: 0, copies: {} };
            const t0 = performance.now();
            const read = () => {
              for (const id of ["cart", "drone", "agent"]) {
                const els = [...document.querySelectorAll(`[data-select="${id}"]`)];
                out.copies[id] = Math.max(out.copies[id] ?? 0, els.length);
                for (const el of els) {
                  const r = el.querySelector('rect[pointer-events="visible"]').getBoundingClientRect();
                  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                  const owner = hit?.closest("[data-select]");
                  out.tries++;
                  if (owner && getComputedStyle(owner).visibility === "hidden") out.hidden++;
                  // shown, and not behind the box: it takes the press
                  if (getComputedStyle(el).visibility !== "hidden" && !owner && !hit?.closest("svg")) out.lost++;
                }
              }
              if (performance.now() - t0 < ms) requestAnimationFrame(read);
              else resolve(out);
            };
            requestAnimationFrame(read);
          }),
        MOVER_CYCLE * 1000,
      );
      if (seen.hidden) problems.push(`a hidden copy took the point ${seen.hidden} times in ${seen.tries}`);
      for (const [id, n] of Object.entries(seen.copies))
        if (id !== "agent" && n < 2) problems.push(`${id}: drawn in ${n} copy, which proves nothing`);
      // pressed with the pointer where it is drawn, as it moves: each selects its own id (the cart where nothing covers it).
      // A press is judged by what it went down on, as the page saw it: on a loaded machine the mouse can land a frame or
      // two after it was aimed, when the cart has gone behind the box, and that press proves nothing either way.
      await page.evaluate(() => {
        window.downOn = [];
        document.addEventListener(
          "pointerdown",
          (e) => window.downOn.push(e.target.closest?.("[data-select]")?.getAttribute("data-select") ?? null),
          true,
        );
      });
      const picked = [];
      for (let k = 0; k < 9; k++) {
        const id = ["cart", "drone", "agent"][k % 3];
        const at = await page.evaluate((id) => {
          const el = [...document.querySelectorAll(`[data-select="${id}"]`)].find(
            (e) => getComputedStyle(e).visibility !== "hidden",
          );
          const r = el.querySelector('rect[pointer-events="visible"]').getBoundingClientRect();
          const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
          return document.elementFromPoint(x, y)?.closest("[data-select]") === el ? [x, y] : null;
        }, id);
        if (!at) continue;
        await page.mouse.click(at[0], at[1]);
        picked.push(id);
        await wait(page, 120);
      }
      const got = (await page.evaluate(() => window.picked)) ?? [];
      const down = (await page.evaluate(() => window.downOn)) ?? [];
      // every press that went down on a mover selects that mover, and nothing else is selected
      const landed = down.filter((id, k) => id === picked[k]);
      if (got.join() !== landed.join())
        problems.push(`aimed ${picked.join()}, went down on ${down.join()}, selected ${got.join()}`);
      if (landed.length < 6) problems.push(`only ${landed.length} presses landed on what they aimed at`);
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return problems.join("; ");
    },
  );

  await check(
    `${shell}: a press held while a mover drives on from under it, or swaps copies, selects what it went down on`,
    async () => {
      const page = await open(shell);
      const problems = [];
      await show(page, movers());
      await wait(page, 400);
      // what each press went down on, as the page saw it
      await page.evaluate(() => {
        window.downs = [];
        document.addEventListener(
          "pointerdown",
          (e) => window.downs.push(e.target.closest?.("[data-select]")?.getAttribute("data-select") ?? null),
          true,
        );
      });
      let away = 0;
      for (let k = 0; k < 9; k++) {
        const id = ["cart", "drone", "agent"][k % 3];
        const at = await page.evaluate((id) => {
          const el = [...document.querySelectorAll(`[data-select="${id}"]`)].find(
            (e) => getComputedStyle(e).visibility !== "hidden",
          );
          const r = el.querySelector('rect[pointer-events="visible"]').getBoundingClientRect();
          const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
          return document.elementFromPoint(x, y)?.closest("[data-select]") === el ? [x, y] : null;
        }, id);
        if (!at) continue;
        await page.mouse.move(at[0], at[1]);
        await page.mouse.down();
        // held long enough for it to leave the point (a cart goes a quarter of its circuit a second)
        await wait(page, 300);
        const left = await page.evaluate(
          ([x, y, id]) => document.elementFromPoint(x, y)?.closest("[data-select]")?.getAttribute("data-select") !== id,
          [...at, id],
        );
        if (left) away++;
        await page.mouse.up();
        await wait(page, 150);
      }
      const [downs, got] = await page.evaluate(() => [window.downs, window.picked ?? []]);
      // each press that went down on a mover selected it, whatever was under the hand when it let go
      const want = downs.filter((d) => d !== null);
      if (got.join() !== want.join()) problems.push(`went down on ${want.join()}, selected ${got.join()}`);
      if (want.length < 6) problems.push(`only ${want.length} presses went down on a mover`);
      if (away < 3) problems.push(`only ${away} movers left the point while held, which proves little`);
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return problems.join("; ");
    },
  );

  // A drone alone is drawn as one copy; round a tall box, as several: every one of its copies is new (their keys
  // change), so none is left to take where it stood from.
  await check(`${shell}: a stopped drone whose every copy an update makes anew stays where it stopped`, async () => {
    const page = await open(shell);
    const problems = [];
    const PERIOD = 8;
    const convoy = [[1.3, 0.6]];
    const held = -Math.round(0.6 * PERIOD * 1000);
    const spec = (status, inner = false) => ({ kind: "convoy", convoy, status, drone: true, inner });
    // (its mark on the floor rides the route on the ground: the drone's copies are those on the other path)
    const where = async () => {
      const all = (await page.evaluate(() => window.carriers())).filter((c) => c.delay === held);
      const y = (c) => Number(/M\s*[-\d.]+[ ,]+([-\d.]+)/.exec(c.path)?.[1]);
      const ground = Math.max(...all.map(y));
      const air = all.filter((c) => y(c) < ground);
      return air.length === 1 ? air[0].f : `${air.length} copies on show`;
    };
    for (const [from, to] of [
      [false, true],
      [true, false],
    ]) {
      await show(page, null);
      await show(page, spec("running", from));
      await wait(page, 900);
      // stopped well away from its progress (where the clock has it could be there too)
      const running = -Math.round(1.3 * 1000);
      if ((await page.evaluate(([d, f, s]) => window.showAt(d, f, s), [running, 0.2, spec("idle", from)])) === null) {
        problems.push(`${from} to ${to}: it never came to 0.2 of its cycle`);
        continue;
      }
      await wait(page, 200);
      const stood = await where();
      await show(page, spec("idle", to));
      await wait(page, 200);
      const now = await where();
      if (typeof stood !== "number" || typeof now !== "number") problems.push(`${from} to ${to}: ${stood}, ${now}`);
      else if (Math.abs(((now - stood + 1.5) % 1) - 0.5) > 0.002)
        problems.push(`the box ${to ? "added" : "taken away"}, it moved from ${stood.toFixed(3)} to ${now.toFixed(3)}`);
      else if (Math.abs(stood - 0.6) < 0.01) problems.push(`it stopped at its progress, which proves nothing`);
    }
    await page.close();
    if (page.errors.length) return page.errors[0];
    if (problems.length) return `${problems.length} wrong: ${problems.slice(0, 3).join("; ")}`;
  });

  // A Board and a WorkOrderList fed by the app: the cards and rows change under the reader's keyboard focus. Moving a
  // focused element drops its focus, and a keyed each (Svelte's) re-inserts every card it moves.
  const focusedItem = (page) =>
    page.evaluate(() => {
      const a = document.activeElement;
      if (!a || a === document.body) return "page";
      if (a.hasAttribute("data-board")) return "board";
      if (a.hasAttribute("data-action")) return `${a.dataset.action}@${a.closest("[data-card]")?.dataset.card}`;
      return a.getAttribute("data-card") ?? a.getAttribute("data-id") ?? a.tagName.toLowerCase();
    });
  const columnOf = (page, id) =>
    page.evaluate((id) => document.querySelector(`[data-card="${id}"]`)?.closest("[data-column]")?.dataset.column, id);
  await check(`${shell}: a Board keeps focus on its card as the app moves, reorders and removes cards`, async () => {
    const page = await open(shell);
    const problems = [];
    const board = (...cards) => show(page, { kind: "board", cards });
    const want = async (what, after) => {
      await wait(page, 150);
      const at = await focusedItem(page);
      if (at !== what) problems.push(`${after}: focus on ${at}, not ${what}`);
    };
    await board(["C-1", "a"], ["C-2", "a"], ["C-3", "a"], ["C-4", "b"]);
    await page.locator('[data-card="C-1"]').focus();
    await board(["C-2", "a"], ["C-1", "a"], ["C-3", "a"], ["C-4", "b"]);
    await want("C-1", "C-2 moved past it");
    await board(["C-2", "a"], ["C-3", "a"], ["C-1", "a"], ["C-4", "b"]);
    await want("C-1", "it moved to the end of its column");
    await board(["C-2", "a"], ["C-3", "a"], ["C-4", "b"], ["C-1", "c"]);
    await want("C-1", "it moved to another column");
    await board(["C-2", "a"], ["C-3", "a"], ["C-4", "b"]);
    await want("C-4", "it left, its column empty");
    await page.locator('[data-card="C-2"]').focus();
    await board(["C-3", "a"], ["C-4", "b"]);
    await want("C-3", "C-2 left");
    // the reader's own move, applied by the app
    await page.keyboard.press("Shift+ArrowRight");
    await want("C-3", "moved with Shift+ArrowRight");
    if ((await columnOf(page, "C-3")) !== "b")
      problems.push(`Shift+ArrowRight left C-3 in ${await columnOf(page, "C-3")}`);
    await board();
    await want("board", "every card gone");
    // sent away, focus stays away
    await board(["C-5", "a"], ["C-6", "a"]);
    await page.locator('[data-card="C-5"]').focus();
    await page.evaluate(() => document.activeElement.blur());
    await board(["C-6", "a"]);
    await want("page", "blurred, then C-5 gone");
    // focus on a card's own button stays on that button through a reorder in its column, whichever card is moved
    await board(["C-7", "a"], ["C-8", "a", "retry"]);
    await page.locator('[data-card="C-8"] [data-action]').focus();
    await board(["C-8", "a", "retry"], ["C-7", "a"]);
    await want("retry@C-8", "C-8 moved before C-7, its button focused");
    await board(["C-7", "a"], ["C-8", "a", "retry"]);
    await want("retry@C-8", "C-7 moved before C-8, its button focused");
    await page.close();
    if (page.errors.length) return page.errors[0];
    if (problems.length) return `${problems.length} wrong: ${problems.slice(0, 3).join("; ")}`;
  });
  await check(
    `${shell}: a selectable WorkOrderList keeps focus on its row as the app moves and removes rows`,
    async () => {
      const page = await open(shell);
      const problems = [];
      const want = async (rows, what, after) => {
        await show(page, { kind: "orders", rows });
        await wait(page, 150);
        const at = await focusedItem(page);
        if (at !== what) problems.push(`${after}: focus on ${at}, not ${what}`);
      };
      await show(page, { kind: "orders", rows: ["a", "b", "c"] });
      await page.locator('[data-id="a"]').focus();
      await want(["b", "c", "a"], "a", "it moved to the end");
      await want(["b", "c"], "c", "it left, the last");
      await want([], "ul", "every row gone");
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return `${problems.length} wrong: ${problems.slice(0, 3).join("; ")}`;
    },
  );
  // The app moves the card the reader is dragging: the browser ends the drag on the old card, out of the board
  await check(
    `${shell}: a Board drag cut short by the app leaves no highlight, and a link dropped later moves nothing`,
    async () => {
      const page = await open(shell);
      const problems = [];
      const start = [
        ["C-1", "a"],
        ["C-2", "a"],
        ["C-3", "b"],
      ];
      const marks = () =>
        page.evaluate(() =>
          [...document.querySelectorAll("[data-drop], [data-before], [data-dragging]")].map(
            (e) => e.dataset.column ?? e.dataset.card,
          ),
        );
      const drag = async (id, column, during) => {
        const card = await page.locator(`[data-card="${id}"]`).boundingBox();
        const col = await page.locator(`[data-column="${column}"] ul`).boundingBox();
        const [x0, y0] = [card.x + 20, card.y + 20];
        const [x1, y1] = [col.x + col.width / 2, col.y + col.height / 2];
        await page.mouse.move(x0, y0);
        await page.mouse.down();
        for (let i = 1; i <= 10; i++) await page.mouse.move(x0 + ((x1 - x0) * i) / 10, y0 + ((y1 - y0) * i) / 10);
        if (!during) return page.mouse.up();
        await during();
        await wait(page, 100);
        // then out of the board, below it, and let go there
        for (let i = 1; i <= 6; i++) await page.mouse.move(x1, y1 + i * 60);
        await page.mouse.up();
      };
      await show(page, { kind: "board", cards: start });
      // a plain drag first: this engine drags at all
      await drag("C-2", "b");
      await wait(page, 300);
      let moves = await page.evaluate(() => window.moves ?? []);
      if (moves.join() !== "C-2>b") problems.push(`a plain drag of C-2 to b applied ${moves.join() || "nothing"}`);
      await show(page, { kind: "board", cards: start });
      await page.evaluate(() => (window.moves = []));
      await drag("C-1", "b", () => show(page, { kind: "board", cards: [start[1], ["C-1", "b"], start[2]] }));
      await wait(page, 400);
      const left = await marks();
      if (left.length) problems.push(`after the drag, marked: ${left.join(", ")}`);
      // later, a link from elsewhere is dragged over the board and dropped on column c
      const taken = await page.evaluate(() => {
        const col = document.querySelector('[data-column="c"] ul');
        const dataTransfer = new DataTransfer();
        dataTransfer.setData("text/uri-list", "https://example.com/");
        dataTransfer.setData("text/plain", "https://example.com/");
        const r = col.getBoundingClientRect();
        const at = { bubbles: true, cancelable: true, dataTransfer, clientX: r.x + 20, clientY: r.y + 20 };
        return ["dragenter", "dragover", "drop"].map((type) => !col.dispatchEvent(new DragEvent(type, at)));
      });
      moves = await page.evaluate(() => window.moves ?? []);
      if (moves.length) problems.push(`the link dropped later applied ${moves.join()}`);
      if (taken[1] || taken[2]) problems.push(`the board took the link's dragover or drop`);
      const lit = await marks();
      if (lit.length) problems.push(`the link marked: ${lit.join(", ")}`);
      await page.close();
      if (page.errors.length) return page.errors[0];
      if (problems.length) return `${problems.length} wrong: ${problems.slice(0, 3).join("; ")}`;
    },
  );
}

await browser.close();
await server.close();
console.log(`\n${ENGINE}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
