// Cross-browser check: the built site, served as it ships, in Firefox and WebKit (Safari's engine). Each page (both
// docs pages, the example app's five tabs and an inspect route, live.html on its recording) is visited in light and
// dark: no page error and no console error or warning; every scene and chart drew, with no NaN in any attribute; the
// iso kit's motion runs where something is running (a rover and a belt's crate move over a second); a selectable
// factory floor takes Tab and the arrow keys; the docs' chat sends a message to its scripted agent and shows the reply.
// Then each page once with reduced motion: nothing loops. And the textures (tx-*), drawn at a known size in both themes:
// a row of pixels across each crosses about as many stripes or dots as its period gives. One screenshot per page,
// browser and theme goes to
// tests/browsers/output/ (BROWSERS_OUT to put them elsewhere).
// Run with `npm run browsers` after `npx playwright install firefox webkit`. BROWSERS picks the engines
// (default `firefox,webkit`; `chromium` too, for screenshots to compare, with CHROMIUM_PATH for an installed one),
// BROWSERS_ONLY visits only the pages whose address contains it (`textures` for the textures alone), BROWSERS_DIST
// serves a build already made there.
// One line per check; the exit code is 1 when any failed.
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createServer as createNetServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, firefox, webkit } from "playwright";
import { PNG } from "pngjs";
import { build, preview } from "vite";

const ENGINES = { chromium, firefox, webkit };
const engines = (process.env.BROWSERS ?? "firefox,webkit")
  .split(",")
  .map((name) => name.trim())
  .filter(Boolean);
for (const name of engines) if (!ENGINES[name]) throw new Error(`BROWSERS: no engine called ${name}`);
const OUT = process.env.BROWSERS_OUT ?? "tests/browsers/output";
/** How often the example's simulation steps, in ms (TICK_MS in src/example/state.ts). */
const TICK_MS = 1500;
/** The chat of the docs pages: the panel whose own header holds the chat's status, not the docs frame around it. */
const LIVE = "#chat section:has(> header [data-chat-header])";
/** A press sooner than this after a question appears is taken for an accident and dropped (ANSWER_GUARD_MS). */
const GUARD_MS = 450;
/** What the keyboard stops on in a drawing (attachSelect's ITEM). */
const ITEM = '[data-select][role="button"][tabindex], svg a[href]';
/** The docs pages' selectable floor, by its panel's title. */
const DOCS_FLOOR = "Select a station or an item; fit the width";

/**
 * The visits. `ready`: what shows once the page has drawn; `motion`: something on it is running, so the iso kit's
 * loops play and its movers move; `floor`: a selectable factory floor to drive with the keyboard; `chat`: the docs'
 * chat with its scripted agent; `settle`: how long to let the page run before nothing may loop under reduced motion.
 */
const VISITS = [
  { name: "react docs", path: "/", ready: 'svg[role="img"]', motion: true, floor: "docs", chat: true },
  { name: "svelte docs", path: "/svelte.html", ready: 'svg[role="img"]', motion: true, floor: "docs", chat: true },
  {
    name: "example control room",
    path: "/example.html?pace=0#control-room",
    ready: "#inspector h3",
    motion: true,
    floor: "#line",
    settle: TICK_MS * 2 + 300,
  },
  {
    name: "example inspect",
    path: "/example.html?pace=0#control-room/order/418",
    ready: "#inspector h3",
    shows: "#418",
    motion: true,
    floor: "#line",
    settle: TICK_MS * 2 + 300,
  },
  {
    name: "example chat",
    path: "/example.html?pace=0#chat",
    ready: "[data-chat-header]",
    motion: true,
    settle: TICK_MS * 2 + 300,
  },
  { name: "example review", path: "/example.html?pace=0#review", ready: "main h3", settle: TICK_MS * 2 + 300 },
  { name: "example projects", path: "/example.html?pace=0#projects", ready: "main svg", settle: TICK_MS * 2 + 300 },
  { name: "example settings", path: "/example.html?pace=0#settings", ready: "form", settle: TICK_MS * 2 + 300 },
  // the recording is of finished runs: nothing on it is running
  { name: "live", path: "/live.html?fixture=1", ready: "table tbody tr" },
].filter((visit) => !process.env.BROWSERS_ONLY || visit.path.includes(process.env.BROWSERS_ONLY));

/** The page the textures are drawn on: any page of the built site has kitbash.css; this one is the lightest. */
const TEXTURE_PAGE = "/live.html?fixture=1";
const checkTextures = !process.env.BROWSERS_ONLY || "textures".includes(process.env.BROWSERS_ONLY);
/** How wide each texture is drawn, in CSS pixels; each is 48 px tall, as tall as a pending button and more. */
const TEXTURE_WIDTH = 240;
/**
 * How many stripes or dots a row of pixels crosses across TEXTURE_WIDTH, from each texture's period in kitbash.css. A
 * stripe at 45° crosses a row once every period × √2. `every`: each row crosses that many (a stripe that stops partway
 * down fails it); otherwise the best row does.
 */
const TEXTURES = [
  { name: "tx-hatch", expect: TEXTURE_WIDTH / (6 * Math.SQRT2), every: true },
  { name: "tx-hatch-dense", expect: TEXTURE_WIDTH / (3.5 * Math.SQRT2), every: true },
  // its tile is one period wide (8px along the gradient) and as tall as the box
  { name: "tx-belt", expect: TEXTURE_WIDTH / (8 * Math.SQRT2), every: true },
  // two families of lines: a row through their crossings counts each crossing once
  { name: "tx-cross", expect: (2 * TEXTURE_WIDTH) / (6 * Math.SQRT2) },
  // one dot per 6px tile, on the rows through their centres
  { name: "tx-dots", expect: TEXTURE_WIDTH / 6 },
];

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createNetServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

let failed = 0;
let passed = 0;
function report(ok, name, detail) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "ok  " : "FAIL"}  ${name}${detail ? `\n          ${detail}` : ""}`);
}
const firstLines = (error) =>
  String(error?.message ?? error)
    // the browser driver colours its logs
    .replace(/\u001b\[[0-9;]*m/g, "")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .slice(0, 6)
    .join("\n          ");
/** Runs one check; an error thrown inside it fails that check alone, with its first lines. */
async function check(name, run) {
  const t0 = Date.now();
  const took = () => `${name} (${((Date.now() - t0) / 1000).toFixed(1)} s)`;
  try {
    const detail = await run();
    report(!detail, took(), detail || "");
  } catch (error) {
    report(false, took(), firstLines(error));
  }
}

/* ── what each check looks at ── */

/** Every drawing on the page (scenes and charts): its size, how much it holds, and any attribute that is not a number. */
const drawings = (page) =>
  page.evaluate(() => {
    const bad = /NaN|Infinity|undefined/;
    return [...document.querySelectorAll('svg[role="img"], svg[role="group"]')].map((svg) => {
      const r = svg.getBoundingClientRect();
      const wrong = [];
      for (const el of [svg, ...svg.querySelectorAll("*")])
        for (const at of el.attributes)
          if (bad.test(at.value)) wrong.push(`<${el.tagName} ${at.name}="${at.value.slice(0, 50)}">`);
      return {
        label: (svg.getAttribute("aria-label") ?? "").slice(0, 50),
        width: r.width,
        height: r.height,
        marks: svg.querySelectorAll("path, rect, circle, line, polyline, polygon, ellipse, use").length,
        // hidden on purpose: inside a closed disclosure or a tab not shown
        shown: svg.checkVisibility(),
        wrong,
      };
    });
  });

/** The loops running now, by name. */
const loops = (page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === "running" && a.effect?.getTiming().iterations === Infinity)
      .map((a) => a.animationName ?? a.constructor.name),
  );

/**
 * Where each of the iso kit's movers is drawn, now and a second later: rovers and agents on a route (`iso-route`, an
 * `offset-path`) and a belt's crates (`iso-travel`). Returns, per kind, how many the scene sets running and how many
 * moved. Which are meant to run is read from what the scene wrote (its `animation` shorthand says `paused` for a
 * stopped belt or rover), not from the browser: a mover the browser holds paused though the scene runs it counts as
 * one that did not move.
 */
const movers = (page) =>
  page.evaluate(async () => {
    const kinds = { "iso-route": "a rover on its route", "iso-travel": "a belt's crate" };
    // the scene's own word for one animation in an element's `animation` shorthand: paused or not
    const pausedByScene = (el, name) =>
      (el.style?.animation ?? "")
        .split(/,(?![^(]*\))/)
        .some((one) => one.trim().split(/\s+/).includes(name) && /\bpaused\b/.test(one));
    // where the mover itself is: its own place on screen, not its box, which a part inside it (a wheel, a lamp, a crate
    // it carries) changes as it plays even when the mover stands still
    const place = (el) => {
      const m = el.getScreenCTM?.();
      if (m) return [m.e, m.f];
      const r = el.getBoundingClientRect();
      return [r.x, r.y];
    };
    const running = new Map();
    for (const a of document.getAnimations())
      if (
        kinds[a.animationName] &&
        a.playState !== "finished" &&
        a.effect?.target?.isConnected &&
        !pausedByScene(a.effect.target, a.animationName)
      ) {
        const el = a.effect.target;
        // in view: a mover far down a long page may be skipped by the browser's painting
        const r = el.getBoundingClientRect();
        if (r.bottom < 0 || r.top > innerHeight) continue;
        running.set(el, { kind: a.animationName, at: place(el) });
      }
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const seen = {};
    for (const [el, { kind, at }] of running) {
      const [x, y] = place(el);
      const s = (seen[kinds[kind]] ??= { running: 0, moved: 0 });
      s.running++;
      if (Math.hypot(x - at[0], y - at[1]) > 0.5) s.moved++;
    }
    return seen;
  });

/** Where focus is, said as the drawing sees it: the id of the thing focused in `svg`, or where else it is. */
const where = (svg) =>
  svg.evaluate((el) => {
    const a = document.activeElement;
    if (!a || a === document.body) return "page";
    if (a === el) return "drawing";
    if (!el.contains(a))
      return `outside (${a.tagName.toLowerCase()} ${a.getAttribute("aria-label") ?? a.textContent.slice(0, 40)})`;
    return a.getAttribute("data-select") ?? a.getAttribute("href") ?? "drawing";
  });

/**
 * Tab into a selectable floor from the control before it, then the arrow keys, Home and End inside it: focus comes in
 * on the floor's one stop, and moves between its stations and crates, never out of the drawing.
 */
async function driveFloor(page, svg) {
  await svg.evaluate((el) => el.scrollIntoView({ block: "center" }));
  // the last control before the floor that Tab reaches, focused without the keyboard
  const before = await svg.evaluate((svg, item) => {
    // the drawing's one stop for Tab
    const stop = [...svg.querySelectorAll(item)].find((el) => el.tabIndex === 0);
    if (!stop) return "no stop in the drawing";
    const tabbable = [
      ...document.querySelectorAll(
        'a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])',
      ),
    ].filter(
      (el) =>
        !svg.contains(el) &&
        !el.disabled &&
        el.tabIndex >= 0 &&
        el.checkVisibility() &&
        el.compareDocumentPosition(stop) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
    const last = tabbable.at(-1);
    if (!last) return "nothing before the drawing to Tab from";
    last.focus();
    return document.activeElement === last ? "" : "could not focus the control before the drawing";
  }, ITEM);
  if (before) return before;
  await page.keyboard.press("Tab");
  const first = await where(svg);
  if (first === "page" || first.startsWith("outside") || first === "drawing")
    return `Tab from the control before the floor put focus on ${first}`;
  const visited = new Set([first]);
  for (const key of ["ArrowRight", "ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "End", "Home"]) {
    await page.keyboard.press(key);
    const at = await where(svg);
    if (at === "page" || at.startsWith("outside")) return `after ${key}, focus is on ${at}`;
    if (at !== "drawing") visited.add(at);
  }
  return visited.size >= 2 ? "" : `the keys kept focus on ${[...visited].join(", ")}`;
}

/** The docs' chat: the session plays to its first question; Stop ends the turn; a message sent gets the agent's reply. */
async function chatReplies(page) {
  await page.locator("#chat [data-chat-replay]").scrollIntoViewIfNeeded();
  await page.locator(LIVE).scrollIntoViewIfNeeded();
  await page.locator(`${LIVE} [data-question][data-status="blocked"]:has(form[data-question-form])`).waitFor();
  await page.evaluate(() => window.kitbashChatSim.link.stop());
  await page.waitForFunction(() => window.kitbashChatSim.chat.get().turn !== "running");
  const send = page.locator(`${LIVE} button[data-part="action"]`).filter({ hasText: "Send" });
  await send.waitFor();
  await page.locator(`${LIVE} textarea`).fill("Which retries failed?");
  await page.waitForTimeout(GUARD_MS);
  await send.click();
  await page.locator(`${LIVE} [role="region"]`).getByText("This agent is a script").waitFor({ timeout: 30000 });
  const prompts = await page.evaluate(() =>
    window.kitbashChatSim.received
      .get()
      .filter((frame) => frame.kind === "request" && frame.method === "session/prompt")
      .map((frame) => frame.body.prompt.map((block) => block.text).join("")),
  );
  return prompts.at(-1) === "Which retries failed?"
    ? ""
    : `the agent received ${JSON.stringify(prompts.at(-1))} as the last prompt`;
}

/* ── a visit ── */

async function open(browser, origin, visit, { colorScheme = "light", reducedMotion = "no-preference", said }) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme, reducedMotion });
  const page = await context.newPage();
  // the docs pages are long and busy; on a loaded machine one step can take seconds
  page.setDefaultTimeout(60000);
  page.on("console", (message) => {
    if (!["error", "warning"].includes(message.type())) return;
    // the pages have no favicon: a browser may ask for one and say so
    if (message.location().url.endsWith("/favicon.ico")) return;
    said.push(`${message.type()}: ${message.text()}`);
  });
  page.on("pageerror", (error) => said.push(`uncaught: ${error.message}`));
  const [file, hash] = visit.path.split("#");
  // pace=0: the docs' scripted agent does not pause between its messages
  const address = file.includes("?") ? file : `${file}?pace=0`;
  try {
    await page.goto(`${origin}${address}${hash ? `#${hash}` : ""}`);
    await page.locator("h1").first().waitFor();
    await page
      .locator(visit.ready, visit.shows ? { hasText: visit.shows } : undefined)
      .first()
      .waitFor();
    await page.evaluate(() => document.fonts.ready);
  } catch (error) {
    await context.close();
    throw error;
  }
  return page;
}

async function visitPage(engine, browser, origin, visit, colorScheme) {
  const at = `${engine.padEnd(8)} ${colorScheme.padEnd(5)} ${visit.name}`;
  const said = [];
  let page;
  await check(`${at}: opens and draws`, async () => {
    page = await open(browser, origin, visit, { colorScheme, said });
    // a moment for the charts to measure their width and the scenes to settle
    await page.waitForTimeout(500);
    const all = await drawings(page);
    if (all.length === 0) return "no scene or chart on the page";
    const wrong = all.flatMap((d) => [
      ...(d.shown && (d.width < 2 || d.height < 2)
        ? [`“${d.label}” is drawn ${Math.round(d.width)}×${Math.round(d.height)}`]
        : []),
      ...(d.marks === 0 ? [`“${d.label}” has nothing in it`] : []),
      ...d.wrong.slice(0, 2).map((w) => `“${d.label}”: ${w}`),
    ]);
    return wrong.slice(0, 6).join("\n          ");
  });
  if (!page) return;
  // as the page opens, before the checks below scroll and focus inside it
  await check(`${at}: screenshot`, async () => {
    await page.screenshot({
      path: join(OUT, `${engine}-${colorScheme}-${visit.name.replace(/ /g, "-")}.png`),
      fullPage: true,
    });
  });
  if (visit.motion)
    await check(`${at}: the iso kit's loops run and its movers move`, async () => {
      // the first scene in view: the docs' hero floor, the example's line
      await page
        .locator('svg[role="img"], svg[role="group"]')
        .first()
        .evaluate((el) => el.scrollIntoView({ block: "center" }));
      const running = (await loops(page)).filter((name) => String(name).startsWith("iso-"));
      if (running.length === 0) return "no iso animation is running";
      const seen = await movers(page);
      const kinds = Object.entries(seen);
      if (kinds.length === 0) return `${running.length} iso loops run, but no rover or crate is in view`;
      const still = kinds.filter(([, s]) => s.moved === 0);
      return still.map(([kind, s]) => `${s.running} × ${kind}: none moved in 1 s`).join("; ");
    });
  if (visit.floor)
    await check(`${at}: the selectable floor takes Tab and the arrow keys`, async () => {
      // held as an element: in Firefox finding the docs' panel by its title again takes seconds on every step
      const floor =
        visit.floor === "docs"
          ? page
              .locator("section, div")
              .filter({ has: page.getByText(DOCS_FLOOR, { exact: true }) })
              .last()
              .locator("svg[role=group]")
              .first()
          : page.locator(`${visit.floor} svg[role=group]`).first();
      const svg = await floor.elementHandle();
      try {
        return await driveFloor(page, svg);
      } finally {
        await svg.dispose();
      }
    });
  if (visit.chat) await check(`${at}: the chat sends a message and shows the agent's reply`, () => chatReplies(page));
  report(
    said.length === 0,
    `${at}: no page error, console error or warning`,
    [...new Set(said)].slice(0, 6).join("\n          "),
  );
  await page.context().close();
}

async function visitReduced(engine, browser, origin, visit) {
  const at = `${engine.padEnd(8)} reduce ${visit.name}`;
  const said = [];
  await check(`${at}: nothing loops under reduced motion`, async () => {
    const page = await open(browser, origin, visit, { reducedMotion: "reduce", said });
    let names;
    try {
      await page.waitForTimeout(visit.settle ?? 1000);
      names = await loops(page);
    } finally {
      await page.context().close();
    }
    if (said.length) return [...new Set(said)].slice(0, 4).join("\n          ");
    return names.length ? `${names.length} loops: ${[...new Set(names)].slice(0, 8).join(", ")}` : "";
  });
}

/**
 * The fewest and the most stripes or dots a row of `png` crosses: runs of pixels that stand apart from the ground by a
 * fifth of the way to the ink or more.
 */
function stripesAcross(png, ink, ground) {
  const far = (i) => Math.hypot(png.data[i] - ground[0], png.data[i + 1] - ground[1], png.data[i + 2] - ground[2]);
  const enough = Math.hypot(ink[0] - ground[0], ink[1] - ground[1], ink[2] - ground[2]) / 5;
  let least = Infinity;
  let most = 0;
  for (let y = 0; y < png.height; y++) {
    let runs = 0;
    let inside = false;
    for (let x = 0; x < png.width; x++) {
      const on = far((y * png.width + x) * 4) >= enough;
      if (on && !inside) runs++;
      inside = on;
    }
    least = Math.min(least, runs);
    most = Math.max(most, runs);
  }
  return { least, most };
}

/**
 * Each texture drawn in ink on paper, TEXTURE_WIDTH wide: a row across it must cross about as many stripes or dots as
 * its period gives. Reduced motion holds the belt still.
 */
async function visitTextures(engine, browser, origin, colorScheme) {
  await check(`${engine.padEnd(8)} ${colorScheme.padEnd(5)} textures: each repeats across its width`, async () => {
    const context = await browser.newContext({
      viewport: { width: 800, height: 600 },
      colorScheme,
      reducedMotion: "reduce",
    });
    try {
      const page = await context.newPage();
      await page.goto(`${origin}${TEXTURE_PAGE}`);
      await page.locator("h1").first().waitFor();
      await page.evaluate(
        ({ names, width, theme }) => {
          document.documentElement.dataset.theme = theme;
          const box = (cls) => `<div class="${cls}" style="width:${width}px;height:48px;margin:8px"></div>`;
          // the swatches give the ink and the ground as this browser paints them
          document.body.innerHTML = `<div id="textures" class="bg-paper text-ink" style="padding:8px">
            ${box("bg-current")}${box("bg-paper")}${names.map((name) => box(name)).join("")}</div>`;
        },
        { names: TEXTURES.map((t) => t.name), width: TEXTURE_WIDTH, theme: colorScheme },
      );
      const shot = async (i) =>
        PNG.sync.read(await page.locator("#textures > div").nth(i).screenshot({ animations: "disabled" }));
      const centre = (png) => {
        const i = (Math.floor(png.height / 2) * png.width + Math.floor(png.width / 2)) * 4;
        return [png.data[i], png.data[i + 1], png.data[i + 2]];
      };
      const ink = centre(await shot(0));
      const ground = centre(await shot(1));
      const wrong = [];
      for (const [i, { name, expect, every }] of TEXTURES.entries()) {
        const { least, most } = stripesAcross(await shot(i + 2), ink, ground);
        const seen = every ? least : most;
        if (Math.abs(seen - expect) > Math.max(2, expect * 0.15))
          wrong.push(
            `${name}: ${every ? "a row" : "the best row"} crosses ${seen} stripes or dots in ${TEXTURE_WIDTH}px, ${Math.round(expect)} expected`,
          );
      }
      return wrong.join("\n          ");
    } finally {
      await context.close();
    }
  });
}

/* ── the run ── */

const started = Date.now();
mkdirSync(OUT, { recursive: true });
const made = process.env.BROWSERS_DIST ? null : mkdtempSync(join(tmpdir(), "kitbash-browsers-"));
const outDir = process.env.BROWSERS_DIST ?? made;
try {
  if (made) await build({ logLevel: "error", build: { outDir, emptyOutDir: true } });
  const port = await freePort();
  const served = await preview({
    logLevel: "error",
    build: { outDir },
    preview: { port, strictPort: true, host: "127.0.0.1" },
  });
  const origin = `http://127.0.0.1:${port}`;
  try {
    // each engine on its own, side by side: one page at a time in each
    await Promise.all(
      engines.map(async (engine) => {
        const executablePath =
          engine === "chromium" && process.env.CHROMIUM_PATH && existsSync(process.env.CHROMIUM_PATH)
            ? process.env.CHROMIUM_PATH
            : undefined;
        const browser = await ENGINES[engine].launch({
          executablePath,
          // Firefox takes a page that a script opens again and again with no click for a bounce tracker, and warns in
          // its console that it will clear the site's storage: a property of this run, not of the page
          firefoxUserPrefs: engine === "firefox" ? { "privacy.bounceTrackingProtection.mode": 0 } : undefined,
        });
        try {
          for (const visit of VISITS)
            for (const colorScheme of ["light", "dark"]) await visitPage(engine, browser, origin, visit, colorScheme);
          for (const visit of VISITS) await visitReduced(engine, browser, origin, visit);
          if (checkTextures)
            for (const colorScheme of ["light", "dark"]) await visitTextures(engine, browser, origin, colorScheme);
        } finally {
          await browser.close();
        }
      }),
    );
  } finally {
    await new Promise((resolve) => served.httpServer.close(resolve));
  }
} finally {
  if (made) rmSync(made, { recursive: true, force: true });
}
console.log(
  `\nbrowsers (${engines.join(", ")}): ${passed} passed, ${failed} failed in ${Math.round((Date.now() - started) / 1000)} s. Screenshots in ${OUT}/.`,
);
process.exit(failed ? 1 : 0);
