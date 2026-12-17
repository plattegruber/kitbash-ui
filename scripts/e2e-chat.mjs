// End-to-end check of the chat: the Chat section of both docs pages, driven in a real browser the way a reader
// drives it (keys, clicks, double clicks, taps, the wheel), against the scripted agent of src/docs/chat-sim.ts.
// What the agent's side received is read back from the page (`kitbashChatSim.received`) and compared exactly.
// Run with `npm run e2e`. Set CHROMIUM_PATH to use an already-installed browser.
// One line per check; the exit code is 1 when any failed.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createServer as createNetServer } from "node:net";
import { chromium } from "playwright";
import { createServer } from "vite";

const PAGES = [
  { shell: "react", path: "/" },
  { shell: "svelte", path: "/svelte.html" },
];
/** The chat itself: the panel whose own header holds the chat's status, not the docs frame around it. */
const LIVE = "#chat section:has(> header [data-chat-header])";
const OPEN = `${LIVE} [data-question][data-status="blocked"]`;
const SCROLLER = `${LIVE} [role="region"]`;
const BOX = `${LIVE} textarea`;
const ACTION = `${LIVE} button[data-part="action"]`;
/** A press sooner than this after a question appears is taken for an accident and dropped (ANSWER_GUARD_MS, STOP_GUARD_MS). */
const GUARD_MS = 450;
const SESSION = "sess_wo1099";
const PAGE_URL = "https://example.com/oauth/authorize?client_id=kitbash-docs&state=wo-1099";
/** Svelte may spend this many times React's script time on one streamed piece of a long session. */
const BUDGET = 4;
/** Below this many milliseconds a piece, React's time is noise: the budget is measured against at least this. */
const BUDGET_FLOOR_MS = 0.5;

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
const base = `http://127.0.0.1:${port}`;
const executablePath =
  process.env.CHROMIUM_PATH && existsSync(process.env.CHROMIUM_PATH) ? process.env.CHROMIUM_PATH : undefined;
const browser = await chromium.launch(executablePath ? { executablePath } : undefined);

let failed = 0;
let passed = 0;
/** Per shell: what the console said, and what the watch on primary buttons saw. */
const seen = Object.fromEntries(
  PAGES.map(({ shell }) => [shell, { console: [], most: 0, changes: 0, steps: 0, wrong: [] }]),
);
/** Milliseconds of script per streamed piece in a long session, per shell. */
const cost = {};

function report(ok, shell, name, detail) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "ok  " : "FAIL"}  ${shell.padEnd(6)}  ${name}${detail ? `\n          ${detail}` : ""}`);
}
const firstLine = (error) =>
  String(error?.message ?? error)
    // the browser driver colours its logs
    .replace(/\u001b\[[0-9;]*m/g, "")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .slice(0, 12)
    .join("\n          ");

/**
 * One visit to a page. `checks` are the lines it prints, in order; `run` calls `t.ok(name)` as each one holds.
 * A check that was not reached is a failure, with the error that stopped the visit.
 */
async function visit(page, checks, options, run) {
  const { shell, path } = page;
  const { pace = 0.05, width = 1280, height = 900, touch = false, watch = true } = options;
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
  const tab = await context.newPage();
  tab.on("console", (message) => {
    if (!["error", "warning"].includes(message.type())) return;
    // the pages have no favicon: the browser asks for one once and says so
    if (message.location().url.endsWith("/favicon.ico")) return;
    seen[shell].console.push(`${message.type()}: ${message.text()}`);
  });
  tab.on("pageerror", (error) => seen[shell].console.push(`uncaught: ${error.message}`));
  await tab.addInitScript(
    ({ live, watch }) => {
      // a page the chat opens is not opened here: what was asked for is kept
      window.__opened = [];
      window.open = (...args) => (window.__opened.push(args), null);
      // every change to the page: how many primary buttons the chat holds
      window.__primary = { most: 0, changes: 0 };
      if (!watch) return;
      const count = () => {
        const n = document.querySelectorAll(`${live} button.bg-signal`).length;
        window.__primary.changes++;
        if (n > window.__primary.most) window.__primary.most = n;
      };
      new MutationObserver(count).observe(document, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["class"],
      });
    },
    { live: LIVE, watch },
  );
  const held = new Set();
  const t = {
    shell,
    tab,
    ok: (name) => {
      assert.ok(checks.includes(name), `not a check of this visit: ${name}`);
      held.add(name);
    },
  };
  let stopped;
  try {
    await tab.goto(`${base}${path}?pace=${pace}`);
    // the session starts when the chat comes into view
    await tab.locator("#chat [data-chat-replay]").scrollIntoViewIfNeeded();
    await tab.locator(LIVE).scrollIntoViewIfNeeded();
    await run(t);
  } catch (error) {
    stopped = error;
  }
  const primary = await tab.evaluate(() => window.__primary).catch(() => ({ most: 0, changes: 0 }));
  seen[shell].most = Math.max(seen[shell].most, primary.most);
  seen[shell].changes += primary.changes;
  await context.close();
  for (const name of checks) {
    if (held.has(name)) report(true, shell, name);
    else report(false, shell, name, firstLine(stopped ?? "the visit ended before this was looked at"));
  }
}

/* ── what a visit does ── */

/** Everything the agent's side received in this session. */
const received = (tab) => tab.evaluate(() => window.kitbashChatSim.received.get());
const responses = (frames, method) =>
  frames.filter((frame) => frame.kind === "response" && frame.method === method).map((frame) => frame.body);
const sent = (frames, kind, method) =>
  frames.filter((frame) => frame.kind === kind && frame.method === method).map((frame) => frame.body);

/** Waits for the open question of this kind and returns it. */
async function question(tab, kind) {
  const has = {
    form: "form[data-question-form]",
    permission: "[data-answer-option]",
    page: '[data-answer-action="accept"][data-href]',
  }[kind];
  const card = tab.locator(`${OPEN}:has(${has})`);
  await card.waitFor({ timeout: 20000 });
  return card;
}
/** Set-up only: answers the open question through the store, as the page would. */
const answer = (tab, value) =>
  tab.evaluate((value) => {
    const { chat } = window.kitbashChatSim;
    const open = chat.get().items.find((item) => item.kind === "question" && item.outcome === undefined);
    chat.answer(open.id, value);
  }, value);
/** Set-up only: ends the turn, so the chat is idle with a session. */
async function idle(tab) {
  await question(tab, "form");
  await tab.evaluate(() => window.kitbashChatSim.link.stop());
  await tab.waitForFunction(() => window.kitbashChatSim.chat.get().turn !== "running");
  await tab.locator(ACTION).filter({ hasText: "Send" }).waitFor();
}
const turnEnded = (tab) =>
  tab.waitForFunction(
    () => {
      const state = window.kitbashChatSim.chat.get();
      return (
        state.turn !== "running" && !state.items.some((item) => item.kind === "question" && item.outcome === undefined)
      );
    },
    undefined,
    { timeout: 30000 },
  );
/** A press a person makes: not in the first instant a control is on the page. */
async function press(tab, target, how = "click") {
  await tab.waitForTimeout(GUARD_MS);
  await target[how]();
}
/**
 * A double click as a hand makes it: two presses in one place, a moment apart, the second one counted as the second.
 * The page has drawn again by the second press, so what it lands on is what the first press left there.
 */
async function doubleClick(tab, target) {
  await tab.waitForTimeout(GUARD_MS);
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  await tab.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await tab.mouse.down();
  await tab.mouse.up();
  await tab.waitForTimeout(90);
  await tab.mouse.down({ clickCount: 2 });
  await tab.mouse.up({ clickCount: 2 });
}
/** The agent asks for permission outside the script. The response it gets is kept in `__answers`, by request id. */
const permit = (tab, requestId, title) =>
  tab.evaluate(
    ({ requestId, title, sessionId }) => {
      window.__answers ??= {};
      void window.kitbashChatSim.chat
        .requestPermission({
          params: {
            sessionId,
            toolCall: { toolCallId: `toolu_e2e_${requestId}`, title, kind: "execute", status: "pending" },
            options: [
              { optionId: "allow-once", name: "Yes", kind: "allow_once" },
              { optionId: "reject", name: "No", kind: "reject_once" },
            ],
          },
          requestId,
        })
        .then((response) => (window.__answers[requestId] = response));
    },
    { requestId, title, sessionId: SESSION },
  );
const permitted = (tab) => tab.evaluate(() => window.__answers ?? {});
const ALLOWED = { outcome: { outcome: "selected", optionId: "allow-once" } };
/** How far the transcript is from its end, as painted. */
const gap = (tab) =>
  tab.evaluate(
    (selector) =>
      new Promise((resolve) =>
        requestAnimationFrame(() =>
          setTimeout(() => {
            const el = document.querySelector(selector);
            resolve({
              gap: el.scrollHeight - el.scrollTop - el.clientHeight,
              top: el.scrollTop,
              height: el.scrollHeight,
            });
          }, 0),
        ),
      ),
    SCROLLER,
  );
/** Feeds the chat an answer of the agent's, piece by piece, as a connection would. */
const stream = (tab, pieces, every) =>
  tab.evaluate(
    ({ pieces, every }) => {
      const { chat } = window.kitbashChatSim;
      let n = 0;
      window.__streaming = true;
      const timer = setInterval(() => {
        chat.sessionUpdate({
          sessionId: chat.sessionId(),
          update: {
            sessionUpdate: "agent_message_chunk",
            messageId: "msg_e2e_stream",
            content: { type: "text", text: `Line ${n + 1} of a long answer.\n\n` },
          },
        });
        if (++n < pieces) return;
        clearInterval(timer);
        window.__streaming = false;
      }, every);
    },
    { pieces, every },
  );
/** The agent asks for a form outside the script. The response it gets is kept in `__answer`. */
const ask = (tab, message, requestedSchema, requestId = 1) =>
  tab.evaluate(
    ({ message, requestedSchema, sessionId, requestId }) => {
      window.__answer = undefined;
      void window.kitbashChatSim.chat
        .elicit({ params: { mode: "form", sessionId, message, requestedSchema }, requestId })
        .then((response) => (window.__answer = response));
    },
    { message, requestedSchema, sessionId: SESSION, requestId },
  );

/**
 * A named step: the chat holds the one primary button its state calls for. A question that waits holds it; with
 * none, Send holds it while the chat is idle, and nothing does while the agent works (Stop is not a primary action).
 */
async function primaryStep(t, step) {
  seen[t.shell].steps++;
  const look = () =>
    t.tab.evaluate((live) => {
      const state = window.kitbashChatSim.chat.get();
      const waits = state.items.some((item) => item.kind === "question" && item.outcome === undefined);
      return {
        expected: waits || state.turn !== "running" ? 1 : 0,
        inChat: document.querySelectorAll(`${live} button.bg-signal`).length,
        inSection: document.querySelectorAll("#chat button.bg-signal").length,
      };
    }, LIVE);
  let last = await look();
  for (let n = 0; n < 40 && (last.inChat !== last.expected || last.inSection !== last.expected); n++) {
    await t.tab.waitForTimeout(50);
    last = await look();
  }
  if (last.inChat !== last.expected)
    seen[t.shell].wrong.push(`${step}: ${last.inChat} in the chat, ${last.expected} expected`);
  else if (last.inSection !== last.expected)
    seen[t.shell].wrong.push(`${step}: ${last.inSection} in the Chat section, ${last.expected} expected`);
}

/* ── the checks ── */

const PLAYS = "the session plays: prompt, thinking, text, a finished tool, the plan, then the first question";
const PLAYS_ON = "every question answered in the page: the session runs to its end and the agent received each answer";
const OPTION = "the header's Mode menu tells the agent which mode was chosen";
const REPLAY = "Replay starts the session over";
async function plays(t) {
  const { tab } = t;
  const form = await question(tab, "form");
  const live = tab.locator(LIVE);
  await live.locator('[data-tool][data-status="done"]').first().waitFor();
  assert.match(await live.locator('li[data-item="message"]').first().innerText(), /Retry them with backoff/);
  assert.ok((await live.locator('li[data-item="thought"]').count()) >= 1, "a thought is in the transcript");
  assert.match(await live.locator('li[data-item="message"]').nth(1).innerText(), /I'll read the sender first/);
  assert.match(await live.locator("header [data-part=title]").innerText(), /Retry webhooks with backoff/i);
  assert.match(await live.locator("footer details summary").innerText(), /1 \/ 4/);
  assert.deepEqual(await received(tab), [
    {
      kind: "request",
      method: "session/prompt",
      body: {
        sessionId: SESSION,
        prompt: [
          { type: "text", text: "Webhook deliveries are retried at once and fail together. Retry them with backoff." },
        ],
      },
    },
  ]);
  await primaryStep(t, "a form waits");
  t.ok(PLAYS);

  await form.locator('[data-field="2"]').fill("3");
  await press(tab, form.locator('button[type="submit"]'));
  const permission = await question(tab, "permission");
  await primaryStep(t, "a permission waits");
  assert.match(await permission.innerText(), /send\.ts/);
  await press(tab, permission.locator('[data-answer-option="allow-once"]'));
  const page = await question(tab, "page");
  await primaryStep(t, "a page waits");
  await live.locator('[data-tool][data-status="failed"]').first().waitFor();
  await press(tab, page.locator('[data-answer-action="accept"]'));
  await turnEnded(tab);
  await tab.locator(SCROLLER).getByText("Shall I rewrite that test for the new schedule?").waitFor();
  await tab.locator(ACTION).filter({ hasText: "Send" }).waitFor();
  await primaryStep(t, "the turn has ended");
  assert.equal(await live.locator("[data-question]:not([data-outcome])").count(), 0, "no question is left open");
  assert.deepEqual((await received(tab)).slice(1), [
    { kind: "response", method: "elicitation/create", body: { action: "accept", content: { attempts: 3 } } },
    {
      kind: "response",
      method: "session/request_permission",
      body: { outcome: { outcome: "selected", optionId: "allow-once" } },
    },
    { kind: "response", method: "elicitation/create", body: { action: "accept" } },
  ]);
  t.ok(PLAYS_ON);

  await live.locator('[role="group"][aria-label="Mode"] [data-menu-trigger]').click();
  await live.locator('[role="menu"][data-open] [data-id="plan"]').click();
  await tab.waitForFunction(() =>
    window.kitbashChatSim.received.get().some((frame) => frame.method === "session/set_config_option"),
  );
  assert.deepEqual(sent(await received(tab), "request", "session/set_config_option"), [
    { sessionId: SESSION, configId: "mode", value: "plan" },
  ]);
  await live.locator('[role="group"][aria-label="Mode"] [data-menu-trigger]').filter({ hasText: "Plan" }).waitFor();
  t.ok(OPTION);

  await tab.locator("#chat [data-chat-replay]").click();
  await question(tab, "form");
  assert.equal((await received(tab)).length, 1, "what the agent received starts over");
  assert.equal(await live.locator("[data-question]").count(), 1, "the transcript holds the new session only");
  await primaryStep(t, "after Replay");
  t.ok(REPLAY);
}

const KEYBOARD = "a permission answered with the keyboard alone: the agent received exactly that option";
async function keyboard(t) {
  const { tab } = t;
  await question(tab, "form");
  await answer(tab, { type: "decline" });
  await question(tab, "permission");
  await primaryStep(t, "a permission waits (keyboard)");
  // from the composer, where a reader's keyboard is, back to the question
  await tab.locator(BOX).focus();
  let on = false;
  for (let n = 0; n < 40 && !on; n++) {
    await tab.keyboard.press("Shift+Tab");
    on = await tab.evaluate(() => document.activeElement?.getAttribute("data-answer-option") === "allow-with-updates");
  }
  assert.ok(on, "Shift+Tab from the composer reaches the question's options");
  await tab.waitForTimeout(GUARD_MS);
  await tab.keyboard.press("Enter");
  await tab.waitForFunction(
    () => window.kitbashChatSim.received.get().some((frame) => frame.method === "session/request_permission"),
    undefined,
    { timeout: 5000 },
  );
  assert.deepEqual(responses(await received(tab), "session/request_permission"), [
    { outcome: { outcome: "selected", optionId: "allow-with-updates" } },
  ]);
  // allowing every edit puts the session in another mode, and the header follows
  await tab
    .locator(`${LIVE} [role="group"][aria-label="Mode"] [data-menu-trigger]`)
    .filter({ hasText: "Accept edits" })
    .waitFor();
  t.ok(KEYBOARD);
}

const TWICE = "a real double click on Allow answers that question once";
const TOO_SOON = "a press on the next question in the moment after an answer is dropped, and a later one answers it";
async function twice(t) {
  const { tab } = t;
  await idle(tab);
  await permit(tab, 9101, "Run the first migration");
  await permit(tab, 9102, "Run the second migration");
  const first = tab.locator(OPEN).filter({ hasText: "first migration" });
  const second = tab.locator(OPEN).filter({ hasText: "second migration" });
  await second.waitFor();
  await primaryStep(t, "two permissions wait");
  // at once, where the next question's button now is: an answer nobody meant. The page presses it in the frame the
  // first question is drawn answered (from outside, a slow machine could take longer than the guard's moment)
  const pressed = tab.evaluate(
    ({ live, open }) =>
      new Promise((resolve) => {
        const look = () => {
          const done = [...document.querySelectorAll(`${live} [data-question][data-outcome="answered"]`)].some((el) =>
            el.textContent.includes("first migration"),
          );
          const next = [...document.querySelectorAll(open)]
            .find((el) => el.textContent.includes("second migration"))
            ?.querySelector('[data-answer-option="allow-once"]');
          if (!done || !next) return requestAnimationFrame(look);
          next.click();
          resolve(true);
        };
        look();
      }),
    { live: LIVE, open: OPEN },
  );
  await doubleClick(tab, first.locator('[data-answer-option="allow-once"]'));
  assert.ok(await pressed, "the next question was pressed at once");
  await tab.waitForTimeout(250);
  assert.deepEqual(await permitted(tab), { 9101: ALLOWED }, "only the first question was answered");
  assert.equal(await second.count(), 1, "the second question still waits");
  await primaryStep(t, "the second permission waits");
  t.ok(TWICE);

  await press(tab, second.locator('[data-answer-option="allow-once"]'));
  await tab.waitForFunction(() => window.__answers[9102] !== undefined, undefined, { timeout: 5000 });
  assert.deepEqual(await permitted(tab), { 9101: ALLOWED, 9102: ALLOWED });
  // the page draws what the store holds on its next frame
  await tab.waitForFunction((open) => document.querySelectorAll(open).length === 0, OPEN, { timeout: 5000 });
  t.ok(TOO_SOON);
}

const INVALID =
  "a form sent empty: the mistake is shown, nothing is sent, and focus is on the first field to put right";
const CORRECTED = "the corrected form is accepted, and the agent received exactly what was filled in (Other included)";
async function form(t) {
  const { tab } = t;
  const card = await question(tab, "form");
  await press(tab, card.locator('button[type="submit"]'));
  const error = card.locator('[data-part="error"]');
  await error.waitFor();
  assert.equal(await error.count(), 1, "one field is wrong");
  assert.ok((await error.innerText()).trim().length > 0, "the mistake is put in words");
  assert.equal(await card.locator('[data-field="2"]').getAttribute("aria-invalid"), "true");
  assert.ok(
    await tab.evaluate((open) => document.activeElement === document.querySelector(`${open} [data-field="2"]`), OPEN),
    "focus is on the field that is wrong",
  );
  assert.equal((await received(tab)).length, 1, "nothing was sent to the agent");
  await primaryStep(t, "a form with a mistake shown");
  t.ok(INVALID);

  await card.locator('label:has(input[data-field="0"][data-other])').click();
  await card.locator('[data-field-other="0"]').fill("Fibonacci, capped at 10 min");
  await card.locator('label:has(input[data-field="1"][value="order.created"])').click();
  await card.locator('label:has(input[data-field="1"][value="run.failed"])').click();
  await card.locator('[data-field="2"]').fill("5");
  await press(tab, card.locator('button[type="submit"]'));
  await tab.waitForFunction(() => window.kitbashChatSim.received.get().length > 1);
  assert.deepEqual(responses(await received(tab), "elicitation/create"), [
    {
      action: "accept",
      content: {
        question_0_custom: "Fibonacci, capped at 10 min",
        question_1: ["order.created", "run.failed"],
        attempts: 5,
      },
    },
  ]);
  await tab.locator(`${LIVE} [data-question][data-outcome="answered"]`).waitFor();
  t.ok(CORRECTED);
}

const URL_OPENS = "a page question opens the page it names, waits for it, and ends when the agent says it is finished";
async function url(t) {
  const { tab } = t;
  await question(tab, "form");
  await answer(tab, { type: "decline" });
  await question(tab, "permission");
  await answer(tab, { type: "option", optionId: "allow-once" });
  const page = await question(tab, "page");
  await press(tab, page.locator('[data-answer-action="accept"]'));
  // opened, and nothing is waiting on the reader, but the agent has not said the page is finished
  await tab.locator(`${LIVE} [data-question][data-outcome="awaiting"]`).waitFor();
  assert.deepEqual(await tab.evaluate(() => window.__opened), [[PAGE_URL, "_blank", "noopener,noreferrer"]]);
  assert.deepEqual(responses(await received(tab), "elicitation/create"), [{ action: "decline" }, { action: "accept" }]);
  await tab.locator(`${LIVE} [data-question][data-outcome="answered"]`).filter({ hasText: "Sign in" }).waitFor();
  await turnEnded(tab);
  assert.equal((await tab.evaluate(() => window.__opened)).length, 1, "the page was opened once");
  await primaryStep(t, "after the page");
  t.ok(URL_OPENS);
}

const STOP = "Stop while a permission is open: the agent received it cancelled, and the turn ends";
async function stop(t) {
  const { tab } = t;
  await question(tab, "form");
  await answer(tab, { type: "decline" });
  await question(tab, "permission");
  await press(tab, tab.locator(ACTION).filter({ hasText: "Stop" }));
  await tab.locator(ACTION).filter({ hasText: "Send" }).waitFor();
  const frames = await received(tab);
  assert.deepEqual(responses(frames, "session/request_permission"), [{ outcome: { outcome: "cancelled" } }]);
  assert.deepEqual(sent(frames, "notification", "session/cancel"), [{ sessionId: SESSION }]);
  await tab.locator(`${LIVE} [data-question][data-outcome="cancelled"]`).filter({ hasText: "send.ts" }).waitFor();
  assert.equal(await tab.evaluate(() => window.kitbashChatSim.chat.get().turn === "running"), false);
  assert.equal(await tab.locator(OPEN).count(), 0, "no question is left open");
  await primaryStep(t, "after Stop");
  t.ok(STOP);
}

const DRAFT = "a real double click on Stop with a draft typed stops once and does not send the draft";
async function draft(t) {
  const { tab } = t;
  await question(tab, "form");
  await tab.locator(BOX).fill("not finished, do not send");
  await doubleClick(tab, tab.locator(ACTION).filter({ hasText: "Stop" }));
  await tab.locator(ACTION).filter({ hasText: "Send" }).waitFor();
  await tab.waitForTimeout(700);
  const frames = await received(tab);
  assert.equal(sent(frames, "request", "session/prompt").length, 1, "only the opening prompt was sent");
  assert.deepEqual(sent(frames, "notification", "session/cancel"), [{ sessionId: SESSION }]);
  assert.equal(await tab.locator(BOX).inputValue(), "not finished, do not send");
  t.ok(DRAFT);
}

const ENTER = "Shift+Enter adds a line, Enter sends: the agent received the text, and answers";
async function enter(t) {
  const { tab } = t;
  await idle(tab);
  await tab.locator(BOX).click();
  await tab.keyboard.type("first line");
  await tab.keyboard.press("Shift+Enter");
  await tab.keyboard.type("second line");
  assert.equal(await tab.locator(BOX).inputValue(), "first line\nsecond line");
  assert.equal(sent(await received(tab), "request", "session/prompt").length, 1, "Shift+Enter sent nothing");
  await tab.keyboard.press("Enter");
  await tab.waitForFunction(
    () => window.kitbashChatSim.received.get().filter((frame) => frame.method === "session/prompt").length === 2,
  );
  assert.deepEqual(sent(await received(tab), "request", "session/prompt")[1], {
    sessionId: SESSION,
    prompt: [{ type: "text", text: "first line\nsecond line" }],
  });
  assert.equal(await tab.locator(BOX).inputValue(), "");
  await tab.locator(SCROLLER).getByText("This agent is a script").waitFor();
  await turnEnded(tab);
  await primaryStep(t, "after a second prompt");
  t.ok(ENTER);
}

const TOUCH_ENTER = "on a 390 px touch screen Enter adds a line and the button sends: the agent received both lines";
async function touchEnter(t) {
  const { tab } = t;
  await idle(tab);
  await tab.locator(BOX).tap();
  await tab.keyboard.type("first line");
  await tab.keyboard.press("Enter");
  await tab.keyboard.type("second line");
  assert.equal(await tab.locator(BOX).inputValue(), "first line\nsecond line", "Enter added a line");
  assert.equal(sent(await received(tab), "request", "session/prompt").length, 1, "Enter sent nothing");
  // what a touch keyboard writes on its Enter key, and the line that says which key does what
  assert.equal(await tab.locator(BOX).getAttribute("enterkeyhint"), "enter");
  assert.match(await tab.locator(`${LIVE} [data-part="hint"]`).textContent(), /Enter adds a line\. The button sends\./);
  await press(tab, tab.locator(ACTION).filter({ hasText: "Send" }), "tap");
  await tab.waitForFunction(
    () => window.kitbashChatSim.received.get().filter((frame) => frame.method === "session/prompt").length === 2,
  );
  assert.deepEqual(sent(await received(tab), "request", "session/prompt")[1], {
    sessionId: SESSION,
    prompt: [{ type: "text", text: "first line\nsecond line" }],
  });
  assert.equal(await tab.locator(BOX).inputValue(), "");
  await turnEnded(tab);
  t.ok(TOUCH_ENTER);
}

const FOLLOWS = "the transcript stays at its end while the agent writes";
const LETS_GO = "scrolling up stops it following: the place is kept while more arrives";
const LATEST = "Latest returns to the end, and it follows again";
async function follows(t) {
  const { tab } = t;
  await idle(tab);
  await stream(tab, 260, 25);
  const before = await gap(tab);
  let worst = 0;
  for (let n = 0; n < 8; n++) {
    await tab.waitForTimeout(100);
    worst = Math.max(worst, (await gap(tab)).gap);
  }
  const after = await gap(tab);
  assert.ok(after.height > before.height + 200, "the transcript grew while it was watched");
  assert.ok(worst <= 8, `at most 8 px from the end while following, was ${worst}`);
  t.ok(FOLLOWS);

  const box = await tab.locator(SCROLLER).boundingBox();
  await tab.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await tab.mouse.wheel(0, -400);
  await tab.waitForTimeout(200);
  const left = await gap(tab);
  await tab.waitForTimeout(600);
  const later = await gap(tab);
  assert.ok(await tab.evaluate(() => window.__streaming), "the agent is still writing");
  assert.ok(Math.abs(later.top - left.top) <= 2, `the place is kept: ${left.top} then ${later.top}`);
  assert.ok(later.gap > left.gap + 100, "more arrived below");
  const latest = tab.locator(`${LIVE} [data-chat-jump][data-jump-end]`);
  await latest.waitFor();
  t.ok(LETS_GO);

  await latest.click();
  await tab.waitForFunction(
    (selector) => {
      const el = document.querySelector(selector);
      return el.scrollHeight - el.scrollTop - el.clientHeight <= 8;
    },
    SCROLLER,
    { timeout: 5000 },
  );
  assert.ok(await tab.evaluate(() => window.__streaming), "the agent is still writing");
  const from = await gap(tab);
  let again = 0;
  for (let n = 0; n < 5; n++) {
    await tab.waitForTimeout(100);
    again = Math.max(again, (await gap(tab)).gap);
  }
  assert.ok((await gap(tab)).height > from.height + 100, "the transcript grew after Latest");
  assert.ok(again <= 8, `at most 8 px from the end after Latest, was ${again}`);
  await latest.waitFor({ state: "detached" });
  t.ok(LATEST);
}

const NEXT = "after the last answer the agent's next words are in view, though the reader had left the end to answer";
const NEXT_TOUCH = "the same on a 390 px touch screen, with taps";
const TARGETS = "on that touch screen the buttons that answer, Show, Latest and Stop are at least 44 px tall";
/** The buttons a finger answers with that are under 44 px tall, as "label: height". */
const tooSmall = (tab) =>
  tab.evaluate(
    ({ live, open }) =>
      [
        ...document.querySelectorAll(
          `${open} button, ${live} [data-chat-attention] button, ${live} [data-chat-jump], ${live} button[data-part="action"]`,
        ),
      ]
        .map((button) => `${button.textContent.trim()}: ${Math.round(button.getBoundingClientRect().height)} px`)
        .filter((line) => Number(line.split(": ").at(-1).split(" ")[0]) < 44),
    { live: LIVE, open: OPEN },
  );
function next(name, how, sizes) {
  return async (t) => {
    const { tab } = t;
    if (sizes) {
      // a form waits while the agent works: Send answer, Skip, Show, Latest and Stop
      await question(tab, "form");
      await tab.locator(`${LIVE} [data-chat-jump]`).waitFor();
      assert.deepEqual(await tooSmall(tab), [], "every one of these buttons is at least 44 px tall");
    }
    await idle(tab);
    // the agent asks, and goes on writing: the question is carried up and out of view
    await permit(tab, 9201, "Run the migration");
    await tab.locator(OPEN).filter({ hasText: "Run the migration" }).waitFor();
    await stream(tab, 40, 5);
    await tab.waitForFunction(() => window.__streaming === false);
    const shown = (at) => at !== null && at.top >= at.from - 1 && at.bottom <= at.to + 1;
    const place = async (target) => {
      const box = await target.boundingBox();
      const frame = await tab.locator(SCROLLER).boundingBox();
      return box && { top: box.y, bottom: box.y + box.height, from: frame.y, to: frame.y + frame.height };
    };
    const allow = tab.locator(`${OPEN} [data-answer-option="allow-once"]`);
    await tab.waitForFunction((selector) => {
      const el = document.querySelector(selector);
      return el.scrollHeight - el.scrollTop - el.clientHeight <= 8;
    }, SCROLLER);
    assert.equal(shown(await place(allow)), false, "the question was carried out of view");
    // the row above the composer takes the reader to it, away from the end
    await press(tab, tab.locator(`${LIVE} [data-chat-attention] button`), how);
    let at = null;
    for (let n = 0; n < 60 && !shown(at); n++) {
      await tab.waitForTimeout(50);
      at = await place(allow);
    }
    assert.ok(shown(at), "Show brings the question into view");
    if (sizes) {
      // a permission waits while the chat is idle: each of its options, and Send
      assert.equal(await tab.locator(`${OPEN} [data-answer-option]`).count(), 2, "both options are on the page");
      assert.deepEqual(await tooSmall(tab), [], "every option of a permission is at least 44 px tall");
      t.ok(sizes);
    }
    assert.ok((await gap(tab)).gap > 40, "the reader is not at the end while answering");
    await press(tab, allow, how);
    await tab.waitForFunction(() => window.__answers[9201] !== undefined, undefined, { timeout: 5000 });
    assert.deepEqual(await permitted(tab), { 9201: ALLOWED });
    await tab.evaluate((sessionId) => {
      window.kitbashChatSim.chat.sessionUpdate({
        sessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          messageId: "msg_e2e_next",
          content: { type: "text", text: "The migration has started." },
        },
      });
    }, SESSION);
    const words = tab.locator(`${LIVE} li[data-item="message"]`).filter({ hasText: "The migration has started." });
    await words.waitFor({ state: "attached" });
    at = null;
    for (let n = 0; n < 30 && !shown(at); n++) {
      await tab.waitForTimeout(50);
      at = await place(words);
    }
    assert.ok(
      shown(at),
      `the agent's words are at ${Math.round(at?.top)}–${Math.round(at?.bottom)}, the transcript shows ${Math.round(at?.from)}–${Math.round(at?.to)}`,
    );
    t.ok(name);
  };
}

const HOSTILE = 'a form whose keys are parentNode, setAttribute, remove, querySelectorAll and "" is filled and sent';
async function hostile(t) {
  const { tab } = t;
  await idle(tab);
  await ask(tab, "Five fields with awkward names.", {
    type: "object",
    properties: {
      parentNode: { type: "string", title: "A line of text" },
      setAttribute: { type: "boolean", title: "A switch" },
      remove: { type: "integer", title: "A number" },
      querySelectorAll: { type: "array", title: "Several of these", items: { type: "string", enum: ["x", "y", "z"] } },
      "": { type: "string", title: "One of these", enum: ["a", "b"] },
    },
    required: ["parentNode"],
  });
  const card = await question(tab, "form");
  await primaryStep(t, "a form asked outside a turn");
  await card.locator('[data-field="0"]').fill("plain text");
  await card.locator('label:has(input[data-field="1"])').click();
  await card.locator('[data-field="2"]').fill("7");
  await card.locator('label:has(input[data-field="3"][value="x"])').click();
  await card.locator('label:has(input[data-field="3"][value="y"])').click();
  await card.locator('label:has(input[data-field="4"][value="b"])').click();
  await press(tab, card.locator('button[type="submit"]'));
  await tab.waitForFunction(() => window.__answer !== undefined, undefined, { timeout: 5000 });
  assert.deepEqual(await tab.evaluate(() => window.__answer), {
    action: "accept",
    content: { parentNode: "plain text", setAttribute: true, remove: 7, querySelectorAll: ["x", "y"], "": "b" },
  });
  t.ok(HOSTILE);
}

const WITHDRAWN = "the agent takes a question back: the card ends as withdrawn, and the agent's request ends cancelled";
async function withdrawn(t) {
  const { tab } = t;
  await idle(tab);
  await ask(
    tab,
    "Which branch?",
    { type: "object", properties: { branch: { type: "string", title: "Branch" } } },
    4711,
  );
  const card = await question(tab, "form");
  const id = await card.getAttribute("data-question");
  assert.equal(await tab.evaluate(() => window.kitbashChatSim.chat.withdrawRequest(4711)), true);
  await tab.locator(`${LIVE} [data-question="${id}"][data-outcome="withdrawn"]`).waitFor();
  await tab.waitForFunction(() => window.__answer !== undefined, undefined, { timeout: 5000 });
  assert.deepEqual(await tab.evaluate(() => window.__answer), { action: "cancel" });
  assert.equal(await tab.locator(OPEN).count(), 0, "no question is left open");
  assert.equal(await tab.locator(`${LIVE} [data-question="${id}"] button`).count(), 0, "nothing is left to press");
  await primaryStep(t, "after a question was taken back");
  t.ok(WITHDRAWN);
}

const NARROW = "at 390 px a long unbroken label and description do not make the page or the transcript scroll sideways";
async function narrow(t) {
  const { tab } = t;
  await idle(tab);
  const long = (word, times) => word.repeat(times);
  await ask(tab, long("Whichreleasebranchshouldthischangebemergedinto", 3), {
    type: "object",
    properties: {
      target: {
        type: "string",
        title: long("Averylongunbrokenlabelwithnospaces", 4),
        description: long("https://example.com/a/very/long/path/with/no/place/to/break/", 4),
      },
      choice: {
        type: "string",
        title: long("Anotherunbrokenlabel", 5),
        oneOf: [
          { const: "one", title: long("Anoptionwithaverylongunbrokenname", 4), description: long("nobreakshere", 12) },
          { const: "two", title: "Short" },
        ],
      },
    },
  });
  const card = await question(tab, "form");
  await card.scrollIntoViewIfNeeded();
  const sizes = await tab.evaluate(
    ({ scroller, open }) => {
      const page = document.scrollingElement;
      const frame = document.querySelector(scroller);
      const question = document.querySelector(open).getBoundingClientRect();
      return {
        page: page.scrollWidth - page.clientWidth,
        transcript: frame.scrollWidth - frame.clientWidth,
        over: Math.round(question.right - frame.getBoundingClientRect().right),
        width: window.innerWidth,
      };
    },
    { scroller: SCROLLER, open: OPEN },
  );
  assert.equal(sizes.width, 390);
  assert.ok(sizes.page <= 0, `the page is ${sizes.page} px wider than the screen`);
  assert.ok(sizes.transcript <= 0, `the transcript is ${sizes.transcript} px wider than its frame`);
  assert.ok(sizes.over <= 0, `the question runs ${sizes.over} px past the transcript`);
  t.ok(NARROW);
}

const ROWS = 1200;
const PIECES = 60;
/** Not a check on its own: measures one shell. The check is made once both are known. */
async function longSession(t) {
  const { tab } = t;
  await idle(tab);
  await tab.evaluate(
    ({ rows, sessionId }) => {
      const { chat } = window.kitbashChatSim;
      for (let n = 0; n < rows / 2; n++) {
        chat.sessionUpdate({
          sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            messageId: `msg_e2e_${n}`,
            content: { type: "text", text: `Row ${n}: a paragraph of ordinary length, of the kind an agent writes.` },
          },
        });
        chat.sessionUpdate({
          sessionId,
          update: {
            sessionUpdate: "tool_call",
            toolCallId: `toolu_e2e_${n}`,
            title: `Read src/file-${n}.ts`,
            kind: "read",
            status: "completed",
          },
        });
      }
    },
    { rows: ROWS, sessionId: SESSION },
  );
  await tab.waitForFunction(
    ({ live, rows }) => document.querySelectorAll(`${live} ol[data-chat] > li`).length >= rows,
    { live: LIVE, rows: ROWS },
    { timeout: 30000 },
  );
  const rows = await tab.locator(`${LIVE} ol[data-chat] > li`).count();
  const piece = (count) =>
    tab.evaluate(
      async ({ count, sessionId }) => {
        const { chat } = window.kitbashChatSim;
        const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        for (let n = 0; n < count; n++) {
          chat.sessionUpdate({
            sessionId,
            update: {
              sessionUpdate: "agent_message_chunk",
              messageId: "msg_e2e_last",
              content: { type: "text", text: `piece ${n} ` },
            },
          });
          await frame();
        }
      },
      { count, sessionId: SESSION },
    );
  const devtools = await tab.context().newCDPSession(tab);
  await devtools.send("Performance.enable");
  const script = async () =>
    (await devtools.send("Performance.getMetrics")).metrics.find((metric) => metric.name === "ScriptDuration").value;
  await piece(10);
  const before = await script();
  await piece(PIECES);
  cost[t.shell] = { ms: ((await script()) - before) * (1000 / PIECES), rows };
}

/* ── the run ── */

try {
  // the first visit lets the dev server settle what it serves, so no check meets a page that reloads under it
  for (const { path } of PAGES) {
    const context = await browser.newContext();
    const tab = await context.newPage();
    await tab.goto(`${base}${path}`);
    await tab.locator("#chat").waitFor();
    await tab.waitForLoadState("networkidle");
    await context.close();
  }

  for (const page of PAGES) {
    await visit(page, [PLAYS, PLAYS_ON, OPTION, REPLAY], {}, plays);
    await visit(page, [KEYBOARD], {}, keyboard);
    await visit(page, [TWICE, TOO_SOON], {}, twice);
    await visit(page, [INVALID, CORRECTED], {}, form);
    await visit(page, [URL_OPENS], { pace: 0.2 }, url);
    await visit(page, [STOP], {}, stop);
    await visit(page, [DRAFT], {}, draft);
    await visit(page, [ENTER], {}, enter);
    await visit(page, [TOUCH_ENTER], { width: 390, height: 844, touch: true }, touchEnter);
    await visit(page, [FOLLOWS, LETS_GO, LATEST], {}, follows);
    await visit(page, [NEXT], {}, next(NEXT, "click"));
    await visit(
      page,
      [TARGETS, NEXT_TOUCH],
      { width: 390, height: 844, touch: true },
      next(NEXT_TOUCH, "tap", TARGETS),
    );
    await visit(page, [HOSTILE], {}, hostile);
    await visit(page, [WITHDRAWN], {}, withdrawn);
    await visit(page, [NARROW], { width: 390, height: 844 }, narrow);
    await visit(page, [], { pace: 0, watch: false }, longSession);

    const { most, changes, steps, wrong, console: said } = seen[page.shell];
    report(
      most <= 1 && wrong.length === 0 && changes > 0,
      page.shell,
      `never more than one primary button in the chat (${changes} changes of the page watched), and at ${steps} named steps exactly the one its state calls for`,
      most > 1 ? `${most} primary buttons were in the chat at once` : wrong.join("\n          "),
    );
    report(
      said.length === 0,
      page.shell,
      "no console error or warning in any visit",
      [...new Set(said)].slice(0, 8).join("\n          "),
    );
  }

  const [react, svelte] = [cost.react, cost.svelte];
  const measured = react !== undefined && svelte !== undefined;
  const limit = measured ? BUDGET * Math.max(react.ms, BUDGET_FLOOR_MS) : 0;
  report(
    measured && svelte.ms <= limit,
    "both",
    measured
      ? `a long session (${react.rows} and ${svelte.rows} rows): script time per streamed piece is ${react.ms.toFixed(2)} ms in React and ${svelte.ms.toFixed(2)} ms in Svelte (allowed: ${limit.toFixed(2)} ms, ${BUDGET}× React or ${BUDGET}× ${BUDGET_FLOOR_MS} ms)`
      : "a long session: script time per streamed piece, Svelte against React",
    measured ? "" : "one of the two pages could not be measured",
  );
} finally {
  await browser.close();
  await server.close();
}

console.log(`\ne2e: ${passed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
