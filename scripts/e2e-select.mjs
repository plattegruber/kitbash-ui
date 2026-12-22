// End-to-end check of selection in drawings (TaskGraph, FactoryFloor), on both docs pages, in a real browser: each
// drawing is one stop for the keyboard, the arrow keys move inside it and Enter selects, focus stays in the drawing
// while the simulation moves its crates, and a small crate takes the pointer over a box larger than it draws.
// Run with `npm run e2e`. Set CHROMIUM_PATH to use an already-installed browser. One line per check.
import { existsSync } from "node:fs";
import { createServer as createNetServer } from "node:net";
import { chromium } from "playwright";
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

/** Where focus is, said as the drawing sees it: the id of the thing focused in `svg`, or where else it is. */
const where = (svg) =>
  svg.evaluate((el) => {
    const a = document.activeElement;
    if (!a || a === document.body) return "page";
    if (!el.contains(a))
      return `outside (${a.tagName.toLowerCase()} ${a.getAttribute("aria-label") ?? a.textContent.slice(0, 40)})`;
    return a.getAttribute("data-select") ?? a.getAttribute("href") ?? "drawing";
  });

async function run({ shell, path }) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  // the docs pages are long and busy; on a loaded machine one step can take seconds
  page.setDefaultTimeout(120000);
  await page.goto(`http://127.0.0.1:${port}${path}`);
  await page.waitForLoadState("networkidle");
  const panel = (title) =>
    page
      .locator("section, div")
      .filter({ has: page.getByText(title, { exact: true }) })
      .last();
  const graph = panel(GRAPH).locator("svg[role=group]").first();
  const floor = panel(FLOOR).locator("svg[role=group]").first();
  await graph.evaluate((el) => el.scrollIntoView({ block: "center" }));

  await check(`${shell}: each drawing is one stop, on the selected thing`, async () => {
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

  await check(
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

  await check(`${shell}: arrows move along the graph, Enter selects, the ring shows`, async () => {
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

  await check(
    `${shell}: on the floor, focus stays on a crate while the simulation moves it, never on the page`,
    async () => {
      await floor.evaluate((el) => el.scrollIntoView({ block: "center" }));
      const crate = await floor.evaluate((el) =>
        [...el.querySelectorAll('[data-select^="WO"][role="button"]')].map((b) => b.dataset.select).at(0),
      );
      if (!crate) return "no crate to focus";
      await floor.locator(`[data-select="${crate}"][role="button"]`).focus();
      const seen = new Set();
      for (let i = 0; i < 40; i++) {
        seen.add(await where(floor));
        if (i % 10 === 9) await page.keyboard.press(["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"][(i / 10) | 0]);
        await page.waitForTimeout(150);
      }
      if ([...seen].some((s) => s === "page" || s.startsWith("outside")))
        return `focus went to ${[...seen].join(", ")}`;
    },
  );

  await check(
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
  await page.close();
}

for (const p of PAGES) await run(p);
await browser.close();
await server.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
