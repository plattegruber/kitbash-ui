// End-to-end check of selection in drawings (TaskGraph, FactoryFloor), on both docs pages, in a real browser: each
// drawing is one stop for the keyboard, the arrow keys move inside it and Enter selects, focus stays in the drawing
// while the simulation moves its crates, a small crate takes the pointer over a box larger than it draws, and in a
// PanZoom what a key brings into view is clear of the frame's controls, its focus ring 2px wide at any zoom. And on
// tests/motion/index.html, when the selected label that has focus leaves a scene of hand-placed tanks (its button drawn
// last), focus goes to a tank beside it, not to the one drawn just before it, far off; in a PanZoom zoomed in too. And in
// a selectable DataTable there, when the row that has focus leaves, focus goes to the row now in its place (the one before
// when it was last, a sort button when none is left), stays on its own row through a re-sort, and stays away once sent away,
// and once the app hid the table as the row left, rows that arrive later do not pull focus back from the page.
// Run with `npm run e2e`. Set CHROMIUM_PATH to use an already-installed browser, and ENGINE to run it in `firefox` or
// `webkit` instead of Chromium (after `npx playwright install firefox webkit`). One line per check.
// `node scripts/e2e-select.mjs --only=neighbour` runs only the checks whose names contain that text.
import { existsSync } from "node:fs";
import { createServer as createNetServer } from "node:net";
import * as playwright from "playwright";
import { createServer } from "vite";

const PAGES = [
  { shell: "react", path: "/" },
  { shell: "svelte", path: "/svelte.html" },
];
/** The panels holding a selectable drawing, by their title. */
const GRAPH = "Task graph to click";
const FLOOR = "Select a station or an item; fit the width";
/** What the keyboard stops on in a drawing (attachSelect's ITEM). */
const ITEM = '[data-select][role="button"][tabindex], svg a[href]';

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
const ENGINE = process.env.ENGINE || "chromium";
if (!["chromium", "firefox", "webkit"].includes(ENGINE)) throw new Error(`ENGINE: no engine called ${ENGINE}`);
const executablePath =
  ENGINE === "chromium" && process.env.CHROMIUM_PATH && existsSync(process.env.CHROMIUM_PATH)
    ? process.env.CHROMIUM_PATH
    : undefined;
const browser = await playwright[ENGINE].launch({ executablePath });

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

/** Where focus is, said as the drawing sees it: the id of the thing focused in `svg`, or where else it is. */
const where = (svg) =>
  svg.evaluate((el) => {
    const a = document.activeElement;
    if (!a || a === document.body) return "page";
    if (!el.contains(a))
      return `outside (${a.tagName.toLowerCase()} ${a.getAttribute("aria-label") ?? a.textContent.slice(0, 40)})`;
    return a.getAttribute("data-select") ?? a.getAttribute("href") ?? "drawing";
  });

/**
 * Watches focus in a running floor from inside the page, every 20 ms, for `ms`: it starts on a crate (ids beginning
 * `prefix`), one about to move or the last one seen to move, and starts again on another a second after the one it is
 * on has moved, or after 7.5 s if it has not. Wrong: focus on the page or outside the drawing, focus gone to another
 * crate while its own is still a button there, or the drawing holding focus for a crate whose button has been drawn
 * for more than a few samples. `holds`: how often the drawing itself held focus, for a crate that could not take it
 * yet (hidden on its new lane as it passes through a machine). `moves`: how often a focused crate moved.
 */
const watchFocus = (svg, prefix, ms) =>
  svg.evaluate(
    async (svg, [prefix, ms]) => {
      const crates = () => [...svg.querySelectorAll(`[data-select^="${prefix}"][role="button"]`)];
      const button = (id) => svg.querySelector(`[data-select="${CSS.escape(id)}"][role="button"]`);
      const x = (b) => b.getBoundingClientRect().x;
      // whether a crate's button can take focus: a crate sent on is a button on its new lane at once, hidden there
      // until it comes into view, and attachSelect lets the drawing hold focus meanwhile
      const drawn = (b) => getComputedStyle(b).visibility !== "hidden";
      const where = () => {
        const a = document.activeElement;
        if (!a || a === document.body) return "page";
        if (a === svg) return "drawing";
        return svg.contains(a) ? (a.getAttribute("data-select") ?? "?") : "outside";
      };
      const wrong = [];
      let [moves, holds] = [0, 0];
      // samples in a row the drawing has held focus while the crate's button was drawn; where focus was the last one
      let [late, before] = [0, null];
      // where each crate was when focus last started on one, to tell which have moved since
      let last = new Map(crates().map((b) => [b.dataset.select, x(b)]));
      let on = null;
      // Rows keep the order crates arrived in: one that has just moved has arrived at the back of a row, and waits.
      // The second in a row (`data-place` "<station> 1") moves up when the first leaves; take each such in turn.
      let turn = 0;
      // when focus last started, and whether the crate it is on has moved since
      let [since, stirred] = [0, false];
      const start = () => {
        const all = crates();
        const next = all.filter((b) => / 1$/.test(b.getAttribute("data-place") ?? ""));
        const moved = all.filter((b) => Math.abs(x(b) - (last.get(b.dataset.select) ?? 0)) > 2);
        (next.length ? next[turn++ % next.length] : (moved.at(-1) ?? all.at(-1)))?.focus();
        on = where();
      };
      start();
      const t0 = performance.now();
      for (let i = 0; performance.now() - t0 < ms; i++) {
        await new Promise((r) => setTimeout(r, 20));
        const now = where();
        if (now === "page" || now === "outside") wrong.push(now);
        else if (now !== on) {
          const own = on !== "drawing" ? button(on) : null;
          if (now !== "drawing") {
            if (own) wrong.push(`${on} to ${now}`);
            on = now;
          } else {
            if (before !== "drawing") holds++;
            // a frame or two to take focus back once the crate comes into view; longer is focus lost
            late = own && drawn(own) ? late + 1 : 0;
            if (late > 5) wrong.push(`${on} to drawing`);
          }
        }
        if (now !== "drawing") late = 0;
        before = now;
        const b = on && on !== "drawing" ? button(on) : null;
        if (b && Math.abs(x(b) - (last.get(on) ?? 0)) > 2) [moves, stirred] = [moves + 1, true];
        if ((stirred && i - since >= 50) || i - since >= 375) {
          start();
          [since, stirred] = [i, false];
          last = new Map(crates().map((c) => [c.dataset.select, x(c)]));
        } else if (b) last.set(on, x(b));
      }
      return { wrong: [...new Set(wrong)].slice(0, 5), moves, holds };
    },
    [prefix, ms],
  );

async function run({ shell, path }) {
  let page, graph, floor, opening;
  const panel = (title) =>
    page
      .locator("section, div")
      .filter({ has: page.getByText(title, { exact: true }) })
      .last();
  // The page is opened for the first of its checks that runs (with --only, perhaps none). Should that fail, each of its
  // checks fails with the reason, not with what was left undefined.
  const open = () =>
    (opening ??= (async () => {
      page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
      // the docs pages are long and busy; on a loaded machine one step can take seconds
      page.setDefaultTimeout(120000);
      await page.goto(`http://127.0.0.1:${port}${path}`);
      graph = panel(GRAPH).locator("svg[role=group]").first();
      floor = panel(FLOOR).locator("svg[role=group]").first();
      // Firefox never calls a docs page idle, though nothing is in flight: there, wait for what the checks use
      if (ENGINE === "firefox") {
        await graph.waitFor();
        await floor.waitFor();
        await page.evaluate(() => document.fonts.ready);
      } else await page.waitForLoadState("networkidle");
      await graph.evaluate((el) => el.scrollIntoView({ block: "center" }));
    })());
  const onPage = (name, fn) =>
    check(name, async () => {
      await open();
      return fn();
    });

  await onPage(`${shell}: each drawing is one stop, on the selected thing`, async () => {
    for (const [svg, want] of [
      [graph, "api"],
      [floor, "build"],
    ]) {
      const stops = await svg.evaluate(
        (el, item) => [...el.querySelectorAll(item)].filter((b) => b.tabIndex === 0).map((b) => b.dataset.select),
        ITEM,
      );
      if (stops.length !== 1 || stops[0] !== want) return `stops ${JSON.stringify(stops)}, wanted ["${want}"]`;
    }
  });

  await onPage(
    `${shell}: Tab goes past the graph in one press, and Shift+Tab comes back on its selected node`,
    async () => {
      await graph.locator('[data-select="api"]').focus();
      await page.keyboard.press("Tab");
      const out = await where(graph);
      if (!out.startsWith("outside") && out !== "page") return `after Tab, focus is on ${out}, still in the graph`;
      await page.keyboard.press("Shift+Tab");
      const back = await where(graph);
      if (back !== "api") return `after Shift+Tab, focus is on ${back}`;
    },
  );

  await onPage(`${shell}: arrows move along the graph, Enter selects, the ring shows`, async () => {
    await graph.locator('[data-select="api"]').focus();
    await page.keyboard.press("Home");
    const first = await where(graph);
    await page.keyboard.press("ArrowRight");
    const second = await where(graph);
    if (first === second || second === "page") return `Home then ArrowRight: ${first}, ${second}`;
    // End reaches Ship, a link; the node left of it is Review, a button
    await page.keyboard.press("End");
    const last = await where(graph);
    if (last !== "#plan-ship") return `End went to ${last}`;
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Enter");
    const ring = await graph.evaluate(
      () => getComputedStyle(document.activeElement.querySelector("rect.pointer-events-none")).opacity,
    );
    if (ring !== "1") return `focus ring opacity ${ring}`;
    const said = await panel(GRAPH).locator("p").first().textContent();
    if (!/Selected: Review/.test(said)) return `after ArrowLeft and Enter: "${said}"`;
  });

  await onPage(
    `${shell}: on the floor, focus stays on a crate while the simulation moves it, never on the page`,
    async () => {
      // with the crates' glides on: a crate is hidden for a moment where it passes through a machine
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await floor.evaluate((el) => el.scrollIntoView({ block: "center" }));
      const seen = await watchFocus(floor, "WO", 9000);
      await page.emulateMedia({ reducedMotion: "reduce" });
      if (seen.wrong.length) return `focus went wrong: ${seen.wrong.join(", ")}`;
      // arrows inside the floor while it runs
      for (const k of ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "End", "Home"]) {
        await page.keyboard.press(k);
        const at = await where(floor);
        if (at === "page" || at.startsWith("outside")) return `after ${k}, focus is on ${at}`;
      }
      if (seen.moves === 0) console.log("          (the focused crates did not move this time)");
    },
  );

  await onPage(
    `${shell}: a crate takes the pointer at least ${24}px wide where nothing is drawn before it`,
    async () => {
      const widths = await floor.evaluate((el) =>
        [...el.querySelectorAll('[data-select^="WO"][role="button"] rect[pointer-events="visible"]')].map(
          (r) => r.getBoundingClientRect().width,
        ),
      );
      if (widths.length === 0) return "no crate";
      const scale = await floor.evaluate((el) => el.getBoundingClientRect().width / el.viewBox.baseVal.width);
      if (Math.max(...widths) < 24 * Math.min(1, scale) - 0.5) return `widths ${widths.map((w) => w.toFixed(1))}`;
    },
  );

  await onPage(
    `${shell}: in a PanZoom, what a key brings into view is clear of the controls, its ring 2px wide`,
    async () => {
      const hall = page.locator('[role=group][aria-label^="The hall"]');
      await hall.evaluate((el) => el.scrollIntoView({ block: "center" }));
      // zoomed in, the view at the content's top left: the stop the keyboard comes back to lies in the bottom right
      await hall.locator("[data-zoom=in]").focus();
      for (let i = 0; i < 4; i++) await page.keyboard.press("+");
      for (let i = 0; i < 20; i++) {
        await page.keyboard.press("ArrowLeft");
        await page.keyboard.press("ArrowUp");
      }
      for (let i = 0; i < 4; i++) {
        await page.keyboard.press("Shift+Tab");
        if (await page.evaluate(() => !!document.activeElement?.closest("[data-part=content]"))) break;
      }
      await page.waitForTimeout(300);
      const seen = await hall.evaluate((frame) => {
        const a = document.activeElement;
        if (!frame.querySelector("[data-part=content]").contains(a)) return { problem: "focus is not in the content" };
        const [e, c, f] = [a, frame.querySelector("[data-part=controls]"), frame].map((el) =>
          el.getBoundingClientRect(),
        );
        const overlap =
          Math.max(0, Math.min(c.right, e.right) - Math.max(c.left, e.left)) *
          Math.max(0, Math.min(c.bottom, e.bottom) - Math.max(c.top, e.top));
        const inside = e.left >= f.left && e.top >= f.top && e.right <= f.right && e.bottom <= f.bottom;
        // the ring: drawn without scaling by the scene's fit, and as wide as the zoom takes back
        const ring = a.querySelector('[stroke="var(--color-info)"]');
        const style = ring && getComputedStyle(ring);
        const zoom = Number(getComputedStyle(ring).getPropertyValue("--pan-zoom-scale")) || 1;
        return {
          overlap: Math.round(overlap),
          inside,
          zoom,
          effect: style?.vectorEffect,
          width: style && parseFloat(style.strokeWidth) * zoom,
        };
      });
      if (seen.problem) return seen.problem;
      if (seen.overlap > 0) return `${seen.overlap} px² of it under the controls`;
      if (!seen.inside) return "not inside the frame";
      if (!(seen.zoom > 2)) return `zoomed only to ${seen.zoom}`;
      if (seen.effect !== "non-scaling-stroke" || Math.abs(seen.width - 2) > 0.05)
        return `its ring ${seen.width?.toFixed(2)} px on screen (${seen.effect})`;
    },
  );
  await page?.close();
}

for (const p of PAGES) await run(p);

// Tanks A, B and C in a row and Z far in front: the reader selects B with the keyboard, then B goes
for (const { shell } of PAGES)
  for (const pan of [false, true])
    await check(
      `${shell}: when the focused, selected label leaves the drawing, focus goes to its neighbour${pan ? ", in a PanZoom zoomed in" : ""}`,
      async () => {
        const page = await browser.newPage({ viewport: { width: 1100, height: 700 }, reducedMotion: "reduce" });
        page.setDefaultTimeout(120000);
        try {
          await page.goto(`http://127.0.0.1:${port}/tests/motion/index.html?shell=${shell}`);
          await page.waitForFunction(() => document.documentElement.dataset.ready, null, { timeout: 60000 });
          const spec = (more) => ({ kind: "tanks", pan: pan ? { height: 300 } : undefined, ...more });
          await page.evaluate((s) => window.motion.show(s), spec({}));
          const svg = page.locator("svg[role=group]").first();
          const order = () =>
            svg.evaluate((el, item) => [...el.querySelectorAll(item)].map((b) => b.dataset.select).join(","), ITEM);
          if (pan) {
            await page.locator("[data-zoom=in]").focus();
            for (let i = 0; i < 3; i++) await page.keyboard.press("+");
            await page.waitForTimeout(400);
          }
          await svg.locator('[data-select="a"][role=button]').focus();
          for (let i = 0; i < 4 && (await where(svg)) !== "b"; i++) await page.keyboard.press("ArrowRight");
          if ((await where(svg)) !== "b") return `the arrows did not reach B (focus on ${await where(svg)})`;
          await page.keyboard.press("Enter");
          await page.waitForTimeout(300);
          const before = await order();
          if (!before.endsWith(",b")) return `once selected, B's button is not last: ${before}`;
          if ((await where(svg)) !== "b") return `once selected, focus is on ${await where(svg)}`;
          if (pan) {
            // the wheel pans the view, focus staying on B, until Z stands about where B stood: where B was is
            // where it was in the drawing, not on the screen
            const [b, z] = await svg.evaluate((el) =>
              ["b", "z"].map((id) => {
                const r = el.querySelector(`[data-select="${id}"][role=button]`).getBoundingClientRect();
                return [r.left + r.width / 2, r.top + r.height / 2];
              }),
            );
            const box = await page
              .locator("[data-part=content]")
              .first()
              .evaluate((el) => {
                const r = el.parentElement.getBoundingClientRect();
                return [r.left + r.width / 2, r.top + r.height / 2];
              });
            await page.mouse.move(box[0], box[1]);
            await page.mouse.wheel(z[0] - b[0], z[1] - b[1]);
            await page.waitForTimeout(400);
            if ((await where(svg)) !== "b") return `after the wheel, focus is on ${await where(svg)}`;
          }
          await page.evaluate((s) => window.motion.show(s), spec({ tanks: ["a", "c", "z"], selected: "b" }));
          await page.waitForTimeout(500);
          const after = await where(svg);
          if (after !== "a" && after !== "c") return `B left (${before}) and focus went to ${after}, not to A or C`;
        } finally {
          await page.close();
        }
      },
    );

// A selectable DataTable of rows A, B and C: the reader is on a row, and the rows change under it
for (const { shell } of PAGES)
  await check(`${shell}: when the focused row leaves a DataTable, focus goes to the row now in its place`, async () => {
    const page = await browser.newPage({ viewport: { width: 1100, height: 700 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(120000);
    try {
      await page.goto(`http://127.0.0.1:${port}/tests/motion/index.html?shell=${shell}`);
      await page.waitForFunction(() => document.documentElement.dataset.ready, null, { timeout: 60000 });
      const show = (rows) => page.evaluate((rows) => window.motion.show({ kind: "table", rows }), rows);
      const focused = () =>
        page.evaluate(() => {
          const a = document.activeElement;
          if (!a || a === document.body) return "page";
          return a.getAttribute("data-select") ?? a.getAttribute("data-sort") ?? a.tagName.toLowerCase();
        });
      const want = async (what, after) => {
        await page.waitForTimeout(100);
        const at = await focused();
        return at === what ? "" : `${after}, focus is on ${at}, not ${what}`;
      };
      await show(["a", "b", "c"]);
      await page.locator('[data-sort="n"]').focus();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      const steps = [
        [["a", "b", "c"], "b", "on B by the keyboard"],
        [["a", "c"], "c", "B gone"],
        [["c", "a"], "c", "re-sorted"],
        [["a"], "a", "C, the last, gone"],
        [[], "n", "every row gone"],
      ];
      for (const [rows, what, after] of steps) {
        if (rows.length < 3) await show(rows);
        const wrong = await want(what, after);
        if (wrong) return wrong;
      }
      // the keys still answer: back on a row, Enter selects it
      await show(["a", "b"]);
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      const current = await page.locator('tbody tr[aria-current="true"]').getAttribute("data-id");
      if (current !== "a") return `Enter on A selected ${current}`;
      // sent away, focus stays away when the row leaves
      await page.evaluate(() => document.activeElement.blur());
      await show(["b"]);
      return await want("page", "blurred, then A gone");
    } finally {
      await page.close();
    }
  });

// The same table in a box the app hides as the focused row leaves (the last one, or one of several), in one update
for (const { shell } of PAGES)
  await check(
    `${shell}: a DataTable hidden as its focused row leaves pulls no focus back when rows arrive`,
    async () => {
      const page = await browser.newPage({ viewport: { width: 1100, height: 700 }, reducedMotion: "reduce" });
      page.setDefaultTimeout(120000);
      try {
        await page.goto(`http://127.0.0.1:${port}/tests/motion/index.html?shell=${shell}`);
        await page.waitForFunction(() => document.documentElement.dataset.ready, null, { timeout: 60000 });
        const show = (rows, hidden) =>
          page.evaluate((s) => window.motion.show({ kind: "table", ...s }), { rows, hidden });
        const focused = () =>
          page.evaluate(() => {
            const a = document.activeElement;
            if (!a || a === document.body) return "page";
            return a.getAttribute("data-select") ?? a.getAttribute("data-sort") ?? a.tagName.toLowerCase();
          });
        for (const [rows, on, left] of [
          [["a", "b", "c"], "b", ["a", "c"]],
          [["a"], "a", []],
        ]) {
          await show(rows, false);
          await page.locator(`[data-select="${on}"]`).focus();
          await show(left, true);
          await page.waitForTimeout(100);
          if ((await focused()) !== "page")
            return `${on} left as the box was hidden, and focus is on ${await focused()}`;
          // the reader clicks blank page, then rows arrive and the box shows again
          await page.mouse.click(1080, 680);
          await page.waitForTimeout(300);
          await show([...left, "d"], false);
          await page.waitForTimeout(100);
          await show([...left, "d", "e"], false);
          await page.waitForTimeout(100);
          const at = await focused();
          if (at !== "page") return `${on} left as the box was hidden; rows arrived later and focus went to ${at}`;
        }
      } finally {
        await page.close();
      }
    },
  );

// The example's Control Room: a busy line, where a crate is hidden for a moment as it passes the arm station
await check("example: on the Control Room's floor, focus stays on a crate as it moves through the line", async () => {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.setDefaultTimeout(120000);
  await page.goto(`http://127.0.0.1:${port}/example.html#control-room`);
  const floor = page.locator("#line svg[role=group]").first();
  await floor.waitFor();
  const stops = await page.evaluate(
    (item) => [...document.querySelectorAll(item)].filter((b) => b.tabIndex === 0).length,
    ITEM,
  );
  const seen = await watchFocus(floor, "#", 30000);
  await page.close();
  if (stops !== 2)
    return `${stops} stops for the keyboard in the drawings, wanted 2 (one per drawing: the line and the yard)`;
  if (seen.wrong.length) return `focus went wrong: ${seen.wrong.join(", ")}`;
  if (seen.moves === 0) return "no focused crate moved in 30 s";
  console.log(`          (${seen.moves} moves of a focused crate; the drawing held focus ${seen.holds} times)`);
});
await browser.close();
await server.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
