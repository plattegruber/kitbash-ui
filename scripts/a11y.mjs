// Accessibility audit: loads every page in a real browser in both themes and runs axe-core (WCAG 2.1 A and AA).
// Run with `npm run a11y`. Set CHROMIUM_PATH to use an already-installed browser, and A11Y_JOBS to audit that many
// pages at once (default 1; leave a core free, as every page animates and axe is all script), A11Y_ONLY to audit only
// the pages whose address contains it (`A11Y_ONLY=live`), and A11Y_PORT to serve on another port than 5311.
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { createServer } from "vite";

const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
// What each page must show before it is audited. A state that fails to open is an error, never a silent skip.
// The Control Room is one board; what its inspector shows is in the address. Each is audited with it open.
const ROUTES = ["", "/order/418", "/agent/smith-a", "/station/test", "/yard/budget"];
const WIDE = { width: 1920, height: 1080 };
const LAPTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
/** live.html has read its recording: the runs are in the table (its lines are drawn in the same render). */
const LIVE_READY = "table tbody tr";
const PAGES = [
  { path: "/", overlays: true, tabs: false },
  { path: "/svelte.html", overlays: true, tabs: false },
  // the example app: the Control Room with each thing it can inspect, then the other four tabs with what they open
  ...ROUTES.map((route) => ({
    path: `/example.html#control-room${route}`,
    ready: "#inspector h4",
    example: route ? "" : "inspect",
  })),
  // at other widths the board lays out again: three columns, two, and on a phone one, inspecting in a sheet
  { path: "/example.html#control-room", ready: "#inspector h4", example: "inspect", viewport: WIDE },
  { path: "/example.html#control-room", ready: "#inspector h4", example: "inspect", viewport: LAPTOP },
  { path: "/example.html#control-room", ready: "#crew", example: "phone", viewport: PHONE },
  { path: "/example.html#chat", ready: "[data-chat-header]", example: "chat" },
  { path: "/example.html#chat", ready: "[data-chat-header]", viewport: WIDE },
  { path: "/example.html#chat", ready: "[data-chat-header]", viewport: LAPTOP },
  { path: "/example.html#review", ready: "[role=tablist]", tabs: true, example: "review" },
  { path: "/example.html#projects" },
  { path: "/example.html#settings", ready: "form", example: "settings" },
  // live.html on its recording, so the audit never depends on GitHub: as it opens, then with a run chosen
  { path: "/live.html?fixture=1", ready: LIVE_READY, example: "live" },
  { path: "/live.html?fixture=1", ready: LIVE_READY, viewport: LAPTOP },
  { path: "/live.html?fixture=1", ready: LIVE_READY, viewport: PHONE },
];
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"];
// axe gives up on contrast wherever a pseudo-element overlaps the text (paper grain, panel ticks, card edges), which
// here is almost everywhere. Contrast is therefore measured in a second pass with those decorations switched off.
const NO_PSEUDO = "*::before, *::after { content: none !important; }";

const PORT = Number(process.env.A11Y_PORT) || 5311;
const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: "error" });
await server.listen();
const executablePath =
  process.env.CHROMIUM_PATH && existsSync(process.env.CHROMIUM_PATH) ? process.env.CHROMIUM_PATH : undefined;
const browser = await chromium.launch({ executablePath });

/** One entry per rule, one node per target, however many passes reported it. */
function mergeViolations(list) {
  const byRule = new Map();
  for (const v of list) {
    const merged = byRule.get(v.id) ?? { ...v, nodes: [] };
    for (const n of v.nodes)
      if (!merged.nodes.some((m) => m.target.join(" ") === n.target.join(" "))) merged.nodes.push(n);
    byRule.set(v.id, merged);
  }
  return [...byRule.values()];
}

let total = 0;
let judged = 0;
let unjudged = 0;

/**
 * Visually hidden text (`sr-only`) is positioned absolutely. Inside a scroller that is not positioned it is placed
 * against something outside the scroller, at its place in the whole unscrolled content, and the page (or a region
 * that clips) grows by the length of that content. This finds every scroller that holds such text without being
 * the box it is placed against, whatever the length of its content today.
 */
const unanchoredScrollers = (page) =>
  page.evaluate(() => {
    const clips = (el) => {
      const { overflowX, overflowY } = getComputedStyle(el);
      return overflowX !== "visible" || overflowY !== "visible";
    };
    const found = new Set();
    for (const hidden of document.querySelectorAll(".sr-only")) {
      if (getComputedStyle(hidden).position !== "absolute") continue;
      // one that is not laid out (inside a closed section or dialog) cannot grow anything
      if (hidden.offsetParent === null) continue;
      let scroller = hidden.parentElement;
      while (scroller && !clips(scroller)) scroller = scroller.parentElement;
      // the box it is placed against: its nearest positioned ancestor, or the page
      if (scroller && !scroller.contains(hidden.offsetParent)) found.add(scroller);
    }
    return [...found].map((el) => el.outerHTML.slice(0, 120));
  });

async function audit(page, name) {
  const grown = await unanchoredScrollers(page);
  for (const line of grown)
    console.log(`\n${name}  a scroller holds visually hidden text and is not positioned: ${line}`);
  await page.addScriptTag({ content: axeSource });
  const first = await page.evaluate(
    (tags) => window.axe.run(document, { runOnly: { type: "tag", values: tags } }),
    TAGS,
  );
  const style = await page.addStyleTag({ content: NO_PSEUDO });
  const second = await page.evaluate(() => window.axe.run(document, { runOnly: ["color-contrast"] }));
  await style.evaluate((el) => el.remove());
  unjudged += second.incomplete.reduce((n, v) => n + v.nodes.length, 0);
  judged += second.passes.reduce((n, v) => n + v.nodes.length, 0);
  // A failure in either pass counts. The second pass only adds contrast results the first could not reach;
  // it never excuses one the first pass found with the decorations in place.
  const violations = mergeViolations([...first.violations, ...second.violations]);
  for (const v of violations) {
    console.log(`\n${name}  ${v.id} (${v.impact}): ${v.help}`);
    for (const n of v.nodes.slice(0, 6))
      console.log(
        `   ${n.target.join(" ")}\n     ${n.html.slice(0, 110)}\n     ${n.failureSummary?.split("\n").slice(1, 3).join(" ").trim()}`,
      );
    if (v.nodes.length > 6) console.log(`   … and ${v.nodes.length - 6} more`);
  }
  return grown.length + violations.reduce((n, v) => n + v.nodes.length, 0);
}

/** The chat on a page: the panel whose own header holds the chat's status. */
const CHAT = "section:has(> header [data-chat-header])";
/** The docs pages' chat with its scripted agent; the plain chat in #chat-messages has no agent to audit. */
const DOCS_CHAT = `#chat ${CHAT}`;
/** Set-up: answers the question that waits through the store, as the page would. */
const answerChat = (page, answer) =>
  page.evaluate((answer) => {
    const { chat } = window.kitbashChatSim;
    const open = chat.get().items.find((item) => item.kind === "question" && item.outcome === undefined);
    chat.answer(open.id, answer);
  }, answer);

/**
 * The chat with its scripted agent (src/docs/chat-sim.ts), audited in the states a reader meets: a form with its
 * mistakes shown, a permission that waits, the header's Mode menu open, and the session after its last answer.
 * `show` brings the chat into view, which is what starts the session. `chat` names it on a page with more than one.
 */
async function auditChat(page, name, show, chat = CHAT) {
  let found = 0;
  await show();
  const open = `${chat} [data-question][data-status="blocked"]`;
  const form = page.locator(`${open}:has(form[data-question-form])`);
  await form.waitFor();
  // a press in the first instant a question is on the page is taken for an accident
  await page.waitForTimeout(450);
  await form.locator('button[type="submit"]').click();
  await form.locator('[data-part="error"]').waitFor();
  found += await audit(page, `${name} chat · form with its mistakes shown`);
  await answerChat(page, { type: "decline" });
  await page.locator(`${open} [data-answer-option]`).first().waitFor();
  found += await audit(page, `${name} chat · permission open`);
  await page.locator(`${chat} [role="group"][aria-label="Mode"] [data-menu-trigger]`).click();
  await page.locator(`${chat} [role=menu][data-open]`).waitFor();
  found += await audit(page, `${name} chat · mode menu open`);
  await page.keyboard.press("Escape");
  await page.locator(`${chat} [role=menu][data-open]`).waitFor({ state: "detached" });
  await answerChat(page, { type: "option", optionId: "allow-once" });
  await page.locator(`${open} [data-answer-action="accept"]`).waitFor();
  await answerChat(page, { type: "accept" });
  await page.waitForFunction(() => {
    const state = window.kitbashChatSim.chat.get();
    return state.turn !== "running" && !state.items.some((item) => item.kind === "question" && !item.outcome);
  });
  await page.locator(`${chat} button[data-part="action"]`).filter({ hasText: "Send" }).waitFor();
  if ((await page.locator(`${chat} [data-question][data-outcome]`).count()) !== 3)
    throw new Error(`${name}: expected the chat to end with three settled questions`);
  found += await audit(page, `${name} chat · settled session`);
  return found;
}

/** The states the example app's tabs open into: each must appear, then it is audited. */
async function auditExample(page, name, example) {
  let found = 0;
  const closeDialog = async () => {
    await page.keyboard.press("Escape");
    await page.locator("dialog[open]").waitFor({ state: "detached" });
  };
  if (example === "inspect") {
    // a worker in the crew band opens in the inspector; Escape goes back to the line as a whole
    const smith = page.locator("#crew").getByRole("button", { name: /smith-a/, pressed: false });
    await smith.click();
    await page.locator("#inspector h4", { hasText: "smith-a" }).waitFor();
    found += await audit(page, `${name} agent inspected`);
    await page.keyboard.press("Escape");
    await page.locator("#inspector h4", { hasText: "Line 1 today" }).waitFor();
    found += await audit(page, `${name} selection cleared`);
  }
  if (example === "phone") {
    // on a phone the inspector is a sheet over the board
    await page
      .locator("#crew")
      .getByRole("button", { name: /smith-a/ })
      .click();
    await page.locator("dialog[open]").waitFor();
    await page.locator("dialog[open] h3", { hasText: "smith-a" }).waitFor();
    found += await audit(page, `${name} inspector sheet open`);
    await closeDialog();
  }
  if (example === "chat") {
    // the foreman asks about the oldest pull request waiting on review; answering it settles the card to one line
    const open = page.locator("[data-question]:not([data-outcome])");
    await open.waitFor();
    found += await audit(page, `${name} question open`);
    await open.getByRole("button", { name: "Tonight" }).click();
    await page.locator("[data-question][data-outcome]").waitFor();
    found += await audit(page, `${name} question answered`);
  }
  if (example === "review") {
    await page.getByRole("button", { name: "Send back…" }).click();
    await page.locator("dialog[open]").waitFor();
    found += await audit(page, `${name} send back open`);
    await closeDialog();
  }
  if (example === "live") {
    // a run chosen in the table opens in the inspector, and is framed on its line
    await page
      .getByRole("button", { name: /CI #60/ })
      .first()
      .click();
    await page.locator("h3", { hasText: "CI #60" }).waitFor();
    found += await audit(page, `${name} run chosen`);
  }
  if (example === "settings") {
    await page.getByRole("textbox", { name: /Daily cap/ }).fill("lots");
    await page.getByText("Between $1 and $200.").waitFor();
    found += await audit(page, `${name} cap invalid`);
    await page.getByRole("button", { name: "Reset the simulation" }).click();
    await page.locator("dialog[open]").waitFor();
    found += await audit(page, `${name} reset open`);
    await closeDialog();
  }
  return found;
}

async function auditPage({
  path,
  overlays,
  tabs,
  ready,
  example,
  colorScheme,
  viewport = { width: 1280, height: 900 },
}) {
  const context = await browser.newContext({
    viewport,
    colorScheme,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  // pace=0: the scripted agent of the docs' chat does not pause between its messages
  const [file, hash] = path.split("#");
  await page.goto(`http://localhost:${PORT}${file}${file.includes("?") ? "&" : "?"}pace=0${hash ? `#${hash}` : ""}`);
  // ready = the page has rendered its heading and a scene (or what it shows instead), and its fonts have loaded
  await page.locator("h1").first().waitFor();
  await page
    .locator(ready ?? 'svg[role="img"]')
    .first()
    .waitFor();
  await page.evaluate(() => document.fonts.ready);
  const name = `${path} [${colorScheme}${viewport.width === 1280 ? "" : ` · ${viewport.width}×${viewport.height}`}]`;
  let found = await audit(page, name);
  if (overlays) {
    found += await auditChat(
      page,
      name,
      () => page.locator("#chat [data-chat-replay]").scrollIntoViewIfNeeded(),
      DOCS_CHAT,
    );
    // overlays are only in the tree while open
    const trigger = page.locator("[data-menu-trigger]").first();
    await trigger.click();
    await page.locator("[role=menu][data-open]").waitFor();
    found += await audit(page, `${name} menu open`);
    await page.keyboard.press("Escape");
    await page.locator("[role=menu][data-open]").waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Open dialog" }).click();
    await page.locator("dialog[open]").waitFor();
    found += await audit(page, `${name} dialog open`);
    await page.keyboard.press("Escape");
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    // the Layout section: a sheet on each edge, and a menu that opens upwards with ticked items
    for (const sheet of ["Open side sheet", "Open bottom sheet"]) {
      await page.getByRole("button", { name: sheet }).click();
      await page.locator("dialog[open]").waitFor();
      found += await audit(page, `${name} “${sheet}”`);
      await page.keyboard.press("Escape");
      await page.locator("dialog[open]").waitFor({ state: "detached" });
    }
    await page.locator("#layout [data-menu-trigger]").click();
    await page.locator("[role=menu][data-open]").waitFor();
    found += await audit(page, `${name} mode menu open`);
    await page.keyboard.press("Escape");
    await page.locator("[role=menu][data-open]").waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Raise a failure" }).click();
    await page.locator("[data-dismiss]").first().waitFor();
    found += await audit(page, `${name} toast showing`);
  }
  if (tabs) {
    const all = await page.getByRole("tab").all();
    if (all.length < 2) throw new Error(`${name}: expected tabs to audit, found ${all.length}`);
    for (const tab of all) {
      await tab.click();
      await page.locator('[role="tabpanel"]').first().waitFor();
      found += await audit(page, `${name} tab “${(await tab.textContent())?.trim()}”`);
    }
  }
  if (example) found += await auditExample(page, name, example);
  console.log(`${found ? "✗" : "✓"} ${name}: ${found} node${found === 1 ? "" : "s"} failing`);
  total += found;
  await context.close();
}

const only = process.env.A11Y_ONLY;
const queue = PAGES.filter((page) => !only || page.path.includes(only)).flatMap((page) =>
  ["light", "dark"].map((colorScheme) => ({ ...page, colorScheme })),
);
const jobs = Math.max(1, Number(process.env.A11Y_JOBS) || 1);
await Promise.all(
  Array.from({ length: jobs }, async () => {
    while (queue.length) await auditPage(queue.shift());
  }),
);
await browser.close();
await server.close();
if (total) {
  console.log(`\n${total} accessibility failures.`);
  process.exit(1);
}
console.log(
  `\na11y: no WCAG 2.1 A/AA or best-practice failures that axe can detect. Contrast measured on ${judged} text nodes; ${unjudged} could not be judged automatically. This is not a screen-reader test.`,
);
