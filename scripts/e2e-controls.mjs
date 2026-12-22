// End-to-end check of the form controls drawn over native inputs (Checkbox, Switch, Radio, Choice, Segmented): on both
// docs pages, every enabled one is checked with Playwright's own `setChecked()`, without `force`, the way an app's
// test drives them. It fails when anything drawn covers the real input, which is what the drawing must never do.
// Run with `npm run e2e`. Set CHROMIUM_PATH to use an already-installed browser.
import { existsSync } from "node:fs";
import { createServer as createNetServer } from "node:net";
import { chromium } from "playwright";
import { createServer } from "vite";

const PAGES = [
  { shell: "react", path: "/" },
  { shell: "svelte", path: "/svelte.html" },
];
/** The controls whose native input is drawn over: a radio or checkbox inside a label that draws its own frame. */
const CONTROLS = "label:has(> input.peer, > input.appearance-none) > input:is([type=checkbox], [type=radio]):enabled";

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

/** The docs' own theme switch redraws the whole page, which takes seconds, so the wait is long; a broken recipe fails every control, so stop early. */
const WAIT = { timeout: 15000 };
const ENOUGH = 3;

let failed = 0;
let passed = 0;
async function press({ shell, path }) {
  let missed = 0;
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  await page.goto(`http://127.0.0.1:${port}${path}`);
  await page.waitForLoadState("networkidle");
  const inputs = page.locator(CONTROLS);
  const count = await inputs.count();
  const kinds = new Map();
  for (let i = 0; i < count && missed < ENOUGH; i++) {
    const input = inputs.nth(i);
    if (!(await input.isVisible())) continue;
    const what = await input.evaluate(
      (el) => `${el.getAttribute("role") ?? el.type} "${el.closest("label")?.textContent?.trim().slice(0, 40)}"`,
    );
    const kind = what.split(" ")[0];
    try {
      const was = await input.isChecked();
      // a radio cannot be unchecked by a press: check it; a checkbox or switch is flipped and flipped back
      if (kind === "radio") await input.check(WAIT);
      else {
        await input.setChecked(!was, WAIT);
        await input.setChecked(was, WAIT);
      }
      kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
      passed++;
    } catch (error) {
      failed++;
      missed++;
      console.log(`✗ ${shell}: ${what}: ${String(error.message).split("\n")[0]}`);
    }
  }
  const summary = [...kinds].map(([k, n]) => `${n} ${k}`).join(", ");
  console.log(`${summary ? "✓" : "✗"} ${shell}: pressed ${summary || "nothing: no controls found"}`);
  if (!summary) failed++;
  await page.close();
}
await Promise.all(PAGES.map(press));
await browser.close();
await server.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
