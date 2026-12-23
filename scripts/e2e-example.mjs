// End-to-end check of the example app (example.html): the Control Room laid out as one board at the widths people
// meet it at, its selection kept in the address, the chat's width and what it files showing on the floor, and how
// smoothly the board runs on a slow machine. Run with `npm run e2e`. Set CHROMIUM_PATH to use an installed browser.
// One line per check; the exit code is 1 when any failed.
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer as createNetServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { build, createServer, preview } from "vite";

/** How often the simulation steps, in ms (TICK_MS in src/example/state.ts). */
const TICK_MS = 1500;
/** The slow machine: this many times slower than this one. */
const THROTTLE = 4;
/**
 * How many of 12 steps of the simulation must land on the slow machine. A step re-renders the board (two scenes, the
 * crew, the table, the figures) in one task, and the floor's machines repaint every frame; a board that cannot keep
 * up drops steps, and its numbers fall behind. The long tasks and frame times are printed either way.
 */
const STEPS_KEPT = 9;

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
const base = `http://127.0.0.1:${port}/example.html?pace=0`;
const executablePath =
  process.env.CHROMIUM_PATH && existsSync(process.env.CHROMIUM_PATH) ? process.env.CHROMIUM_PATH : undefined;
const browser = await chromium.launch(executablePath ? { executablePath } : undefined);

let failed = 0;
let passed = 0;
const said = [];
function report(ok, name, detail) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "ok  " : "FAIL"}  ${name}${detail ? `\n          ${detail}` : ""}`);
}
/** Runs one check; an error thrown inside it fails that check alone, with its first lines. */
async function check(name, run) {
  try {
    const detail = await run();
    report(!detail, name, detail || "");
  } catch (error) {
    report(
      false,
      name,
      String(error?.message ?? error)
        .replace(/\u001b\[[0-9;]*m/g, "")
        .split("\n")
        .slice(0, 6)
        .join("\n          "),
    );
  }
}

async function open(
  hash,
  { width = 1920, height = 1080, reducedMotion = "no-preference", url = base, steps = false } = {},
) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion });
  const page = await context.newPage();
  // counts the steps of the simulation: the app steps it on an interval of TICK_MS
  if (steps)
    await page.addInitScript((tick) => {
      const every = window.setInterval.bind(window);
      window.__steps = 0;
      window.setInterval = (run, ms, ...rest) =>
        every(ms === tick ? (...args) => (window.__steps++, run(...args)) : run, ms, ...rest);
    }, TICK_MS);
  page.on("console", (message) => {
    if (!["error", "warning"].includes(message.type())) return;
    // the page has no favicon: the browser asks for one once and says so
    if (message.location().url.endsWith("/favicon.ico")) return;
    said.push(`${width}×${height} ${hash}: ${message.type()}: ${message.text()}`);
  });
  page.on("pageerror", (error) => said.push(`${width}×${height} ${hash}: uncaught: ${error.message}`));
  await page.goto(`${url}${hash}`);
  await page.locator("h1").first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  return page;
}
const box = (page, selector) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
    });
const primaries = (page) => page.locator("button.bg-signal:visible").count();
const heading = (page) => page.locator("#inspector h3").first().textContent();

try {
  if (process.env.E2E_ONLY !== "performance") {
    // ---- layout -------------------------------------------------------------------------------------------------
    for (const [width, height] of [
      [2560, 1440],
      [1920, 1080],
      // a common laptop: the widest breakpoint, but not yet room for the board's third column
      [1536, 864],
      [1440, 900],
      [1024, 768],
      [390, 844],
    ]) {
      const page = await open("#control-room", { width, height });
      await page.locator("#crew").waitFor();
      await check(`${width}×${height}: the board fits the window's width`, async () => {
        const wide = await page.evaluate(() => document.documentElement.scrollWidth);
        return wide > width ? `the page is ${wide}px wide` : "";
      });
      await check(`${width}×${height}: exactly one primary button`, async () => {
        const n = await primaries(page);
        return n === 1 ? "" : `${n} primary buttons`;
      });
      if (width >= 1024) {
        await check(
          `${width}×${height}: figures, the line, what needs you and the inspector above the fold`,
          async () => {
            const wrong = [];
            for (const [name, selector] of [
              ["the figures", "#figures"],
              ["the line", "#line"],
              ["needs you", "#needs"],
              ["the inspector", "#inspector"],
            ]) {
              const b = await box(page, selector);
              if (!(b.top >= 0 && b.top < height - 120)) wrong.push(`${name} starts at ${Math.round(b.top)}px`);
            }
            return wrong.join("; ");
          },
        );
      }
      if (width >= 1024) {
        await check(`${width}×${height}: every figure fits its cell, and no row of figures ends in a gap`, async () => {
          const wrong = await page.locator("#figures [data-part=value]").evaluateAll((values) =>
            values.flatMap((v) => {
              const row = v.parentElement;
              return row.scrollWidth > row.clientWidth + 1 ? [row.textContent.trim()] : [];
            }),
          );
          if (wrong.length) return `overflowing: ${wrong.join(" | ")}`;
          // each row of a StatRow is full: the cells' count is a multiple of the columns shown
          const gaps = await page.locator("#figures [data-part=grid]").evaluateAll((grids) =>
            grids.flatMap((g) => {
              const across = getComputedStyle(g).gridTemplateColumns.split(" ").length;
              return g.children.length % across ? [`${g.children.length} in rows of ${across}`] : [];
            }),
          );
          return gaps.join("; ");
        });
      }
      if (width >= 1440) {
        await check(`${width}×${height}: the line is drawn large enough to read`, async () => {
          const line = await box(page, "#line svg");
          return line.width >= 600 ? "" : `the line is ${Math.round(line.width)}px wide`;
        });
        await check(`${width}×${height}: the crew's names are not cut short`, async () => {
          const cut = await page
            .locator("#crew [data-part=name]")
            .evaluateAll((names) => names.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.textContent));
          return cut.length ? `cut: ${cut.join(", ")}` : "";
        });
      }
      if (width >= 1920) {
        await check(`${width}×${height}: the crew starts above the fold`, async () => {
          const crew = await box(page, "#crew");
          return crew.top < height - 120 ? "" : `the crew starts at ${Math.round(crew.top)}px`;
        });
      }
      if (width >= 1920) {
        await check(`${width}×${height}: three columns: needs you | the line | the inspector`, async () => {
          const [needs, line, inspector] = [
            await box(page, "#needs"),
            await box(page, "#line"),
            await box(page, "#inspector"),
          ];
          return needs.right <= line.left + 1 && line.right <= inspector.left + 1
            ? ""
            : `needs you ${Math.round(needs.left)}–${Math.round(needs.right)}, line ${Math.round(line.left)}–${Math.round(line.right)}, inspector ${Math.round(inspector.left)}–${Math.round(inspector.right)}`;
        });
      }
      if (width < 1024) {
        await check(`${width}×${height}: needs you comes first, and the inspector opens as a sheet`, async () => {
          const needs = await box(page, "#needs");
          if (needs.top > 200) return `needs you starts at ${Math.round(needs.top)}px`;
          if (await page.locator("#inspector:visible").count()) return "the inspector shows before anything is chosen";
          await page.locator("#crew").getByRole("link", { name: "Inspect smith-a" }).click();
          await page.locator("dialog[open] h2", { hasText: "smith-a" }).waitFor();
          await page.keyboard.press("Escape");
          await page.locator("dialog[open]").waitFor({ state: "detached" });
          return "";
        });
      }
      await page.context().close();
    }

    // ---- selection --------------------------------------------------------------------------------------------
    {
      const page = await open("#control-room", { width: 1920, height: 1080 });
      await page.locator("#inspector h3").waitFor();
      await check("selection: the inspector starts on the line as a whole", async () => {
        const h = await heading(page);
        return h?.includes("Line 1 today") ? "" : `the inspector shows “${h}”`;
      });
      await check("selection: a worker in the crew is inspected, current and in the address", async () => {
        await page.locator("#crew").getByRole("link", { name: "Inspect smith-a" }).click();
        await page.locator("#inspector h3", { hasText: "smith-a" }).waitFor();
        const hash = await page.evaluate(() => location.hash);
        const current = await page.locator('#crew a[aria-current="true"]').allTextContents();
        return hash !== "#control-room/agent/smith-a"
          ? `the address is ${hash}`
          : current.length !== 1 || !current[0].includes("smith-a")
            ? `current cards: ${JSON.stringify(current)}`
            : "";
      });
      await check("selection: an order in the table is current, the inspector on it and on its worker", async () => {
        await page.locator('#stuck tbody tr[data-id="#418"] td').nth(1).click();
        await page.locator("#inspector h3", { hasText: "#418" }).waitFor();
        const hash = await page.evaluate(() => location.hash);
        const current = await page.locator('#stuck tbody tr[aria-current="true"]').allTextContents();
        if (hash !== "#control-room/order/418") return `the address is ${hash}`;
        if (current.length !== 1 || !current[0].includes("#418")) return `current rows: ${JSON.stringify(current)}`;
        // #421 is smith-a's: the inspector names its worker and links to it
        await page.locator('#stuck tbody tr[data-id="#421"] td').nth(1).click();
        await page.locator("#inspector h3", { hasText: "#421" }).waitFor();
        const worker = await page.locator("#inspector").getByRole("link", { name: "Inspect smith-a" }).count();
        return worker === 1 ? "" : "the inspector does not link to smith-a";
      });
      await check("selection: an order on the floor is flagged, and its station is the one framed", async () => {
        // #421 is being built: its crate carries the pennant, and the build station is current
        const flagged = await page.locator('#line [data-select="#421"] path[fill="var(--color-signal)"]').count();
        const current = await page
          .locator('#line [aria-current="true"]')
          .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label") ?? ""));
        if (!flagged) return "#421 is not flagged on the floor";
        return current.length === 1 && /build/i.test(current[0])
          ? ""
          : `current on the floor: ${JSON.stringify(current)}`;
      });
      await check("selection: Back goes to what was inspected before", async () => {
        await page.goBack();
        await page.locator("#inspector h3", { hasText: "#418" }).waitFor();
        const hash = await page.evaluate(() => location.hash);
        return hash === "#control-room/order/418" ? "" : `the address is ${hash}`;
      });
      await check("selection: Escape clears it, back to the line", async () => {
        await page.locator("body").click({ position: { x: 5, y: 1075 } });
        await page.keyboard.press("Escape");
        await page.locator("#inspector h3", { hasText: "Line 1 today" }).waitFor();
        const hash = await page.evaluate(() => location.hash);
        const current = await page.locator('#stuck tbody tr[aria-current="true"]').count();
        return hash === "#control-room" && current === 0 ? "" : `the address is ${hash}, ${current} rows current`;
      });
      await check("selection: one status line announces it, and the log is the only log", async () => {
        const logs = await page.locator('[role="log"]').count();
        const status = await page.locator('main [role="status"].sr-only').count();
        return logs === 1 && status >= 1 ? "" : `${logs} logs, ${status} announcements`;
      });
      await page.context().close();
    }
    for (const [hash, shows] of [
      ["#control-room/order/418", "#418"],
      ["#control-room/agent/inspector", "inspector"],
      ["#control-room/station/test", "Test"],
      ["#control-room/yard/budget", "Budget"],
      ["#control-room/board", "Line 1 today"],
      ["#control-room/timeline", "Line 1 today"],
    ]) {
      await check(`selection: ${hash} opens with the inspector on “${shows}”`, async () => {
        const page = await open(hash, { width: 1440, height: 900 });
        await page.locator("#inspector h3", { hasText: shows }).waitFor();
        await page.context().close();
        return "";
      });
    }

    // ---- the chat -------------------------------------------------------------------------------------------
    for (const [width, height] of [
      [1920, 1080],
      [1440, 900],
    ]) {
      const page = await open("#chat", { width, height });
      await page.locator("[data-chat-header]").waitFor();
      await check(`chat ${width}×${height}: the transcript is a reading width, Send at its right edge`, async () => {
        const region = await box(page, 'section:has(> header [data-chat-header]) [role="region"]');
        const action = await box(page, 'section:has(> header [data-chat-header]) button[data-part="action"]');
        if (region.width > 704) return `the transcript is ${Math.round(region.width)}px wide`;
        const off = Math.abs(region.right - action.right);
        return off > 32 ? `Send is ${Math.round(off)}px from the transcript's right edge` : "";
      });
      await check(`chat ${width}×${height}: exactly one primary button`, async () => {
        const n = await primaries(page);
        return n === 1 ? "" : `${n} primary buttons`;
      });
      await page.context().close();
    }
    await check("chat: asking for new work puts it on the floor, flagged and followed", async () => {
      const page = await open("#chat", { width: 1920, height: 1080 });
      // the foreman opens with a question; it is answered first, so Send is the one primary
      const question = page.locator("[data-question]:not([data-outcome])");
      await question.waitFor();
      // a press sooner than ANSWER_GUARD_MS (450 ms) after a question appears is taken for an accident and dropped
      await page.waitForTimeout(600);
      await question.getByRole("button", { name: "Tonight" }).click();
      await page.locator("[data-question][data-outcome]").waitFor();
      await page.locator("textarea").fill("Add a dark mode to the blog");
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await page.getByText("following #426").waitFor();
      const flagged = await page
        .locator('[data-select="#426"] path[fill="var(--color-signal)"]')
        .first()
        .waitFor({ state: "attached" })
        .then(() => true);
      await page.context().close();
      return flagged ? "" : "#426 is not flagged on the floor";
    });
    await check("chat: choosing on its floor opens the Control Room on it", async () => {
      const page = await open("#chat", { width: 1920, height: 1080 });
      await page.locator('[data-select="test"][role="button"]').first().click();
      await page.locator("#inspector h3", { hasText: "Test" }).waitFor();
      const hash = await page.evaluate(() => location.hash);
      await page.context().close();
      return hash === "#control-room/station/test" ? "" : `the address is ${hash}`;
    });
    for (const tab of ["#review", "#settings", "#projects"]) {
      await check(`${tab}: exactly one primary button`, async () => {
        const page = await open(tab, { width: 1440, height: 900 });
        await page.locator("main").waitFor();
        await page.waitForTimeout(300);
        const n = await primaries(page);
        await page.context().close();
        return n <= 1 ? "" : `${n} primary buttons`;
      });
    }

    // ---- motion -------------------------------------------------------------------------------------------
    await check("reduced motion: nothing loops once the board has stepped twice", async () => {
      const page = await open("#control-room", { width: 1920, height: 1080, reducedMotion: "reduce" });
      await page.locator("#crew").waitFor();
      await page.waitForTimeout(TICK_MS * 2 + 300);
      const loops = await page.evaluate(() =>
        document
          .getAnimations()
          .filter((a) => a.playState === "running" && a.effect?.getTiming().iterations === Infinity)
          .map((a) => a.animationName ?? a.effect?.target?.tagName),
      );
      await page.context().close();
      return loops.length ? `${loops.length} loops: ${[...new Set(loops)].slice(0, 6).join(", ")}` : "";
    });
  }
} finally {
  await server.close();
}

// ---- performance: the production build, on a machine four times slower -----------------------------------------
const out = mkdtempSync(join(tmpdir(), "kitbash-example-"));
try {
  await build({ logLevel: "error", build: { outDir: out, emptyOutDir: true } });
  const previewPort = await freePort();
  const served = await preview({
    logLevel: "error",
    build: { outDir: out },
    preview: { port: previewPort, strictPort: true, host: "127.0.0.1" },
  });
  try {
    const page = await open("#control-room", {
      width: 1920,
      height: 1080,
      url: `http://127.0.0.1:${previewPort}/example.html?pace=0`,
      steps: true,
    });
    await page.locator("#crew").waitFor();
    await page.waitForTimeout(TICK_MS);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: THROTTLE });
    await page.evaluate(() => {
      window.__steps = 0;
      window.__long = [];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) window.__long.push(entry.duration);
      }).observe({ type: "longtask" });
      window.__frames = [];
      let last = 0;
      const frame = (t) => {
        if (last) window.__frames.push(t - last);
        last = t;
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    await page.waitForTimeout(TICK_MS * 12);
    const { long, frames, steps } = await page.evaluate(() => ({
      long: window.__long,
      frames: window.__frames,
      steps: window.__steps,
    }));
    const sorted = [...long].sort((a, b) => a - b);
    const at = (list, q) => list[Math.min(list.length - 1, Math.floor(q * list.length))] ?? 0;
    const longest = sorted.at(-1) ?? 0;
    const fs = [...frames].sort((a, b) => a - b);
    report(
      steps >= STEPS_KEPT,
      `performance: ${THROTTLE}× slower, the board keeps its clock: ${steps} of 12 steps landed (at least ${STEPS_KEPT}); the longest task ${Math.round(longest)} ms, ${long.length} tasks over 50 ms, median ${Math.round(at(sorted, 0.5))} ms; frames: median ${Math.round(at(fs, 0.5))} ms, 95th percentile ${Math.round(at(fs, 0.95))} ms`,
    );
    await page.context().close();
  } finally {
    await new Promise((resolve) => served.httpServer.close(resolve));
  }
} finally {
  rmSync(out, { recursive: true, force: true });
  await browser.close();
}

report(
  said.length === 0,
  "no console error or warning in any visit",
  [...new Set(said)].slice(0, 8).join("\n          "),
);
console.log(`\ne2e example: ${passed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
