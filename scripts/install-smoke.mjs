// Installs Kitbash into fresh apps the way a reader of the README would, and checks that they build, render on the
// server and come alive in the browser. Run with `npm run install:smoke`.
//
// `npm run registry:consumer` proves that registry items compile on their own. This goes further: it serves
// registry.json and r/*.json over local HTTP, scaffolds three apps with their own scaffolders from npm (Vite + React,
// Next.js with the app router, SvelteKit), adds Tailwind v4 and the stylesheet as the README says, installs a set of
// items with the shadcn CLI, builds each app, starts it and loads the page in Chromium. Each app is checked for:
//
// - the server's HTML (Next, SvelteKit): read with scripting off, it already holds the drawn SVG of every drawing
// - the page: no console error or warning, no failed request, nothing the server drew replaced on hydration, Kitbash's
//   colours and typefaces applied, the scenes' loops running, and a FactoryFloor crate gliding once moved
// - the dev server: the same page without a warning (hydration mismatches are reported only in development)
//
//   node scripts/install-smoke.mjs                 all three apps
//   node scripts/install-smoke.mjs --only next     one (vite, next, sveltekit; comma-separated)
//   node scripts/install-smoke.mjs --keep          keep the apps (their path is printed), as on any failure
//   node scripts/install-smoke.mjs --dir <path>    work there; an app already in it is built and checked again
//                                                  as it is, not scaffolded (to try a change to the checks)
//
// Network: the npm registry only (ui.shadcn.com is stood in for by the local server, see REGISTRY_URL below). Ports
// SMOKE_PORT (default 5521) for the registry and the next three for the apps. Set CHROMIUM_PATH to use an installed
// browser. Exits 1 when any check failed.
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixtures = join(root, "scripts", "install-smoke");

/** The scaffolders and the CLI, pinned so a run is repeatable. Bump them on purpose, and read what changed. */
const TOOLS = {
  "create-vite": "9.4.2",
  "create-next-app": "16.5.3",
  sv: "1.12.1",
  shadcn: "4.24.1",
};

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
};
const only = option("only")?.split(",");
const keep = flag("keep");
const base = Number(process.env.SMOKE_PORT ?? 5521);
const registryUrl = `http://127.0.0.1:${base}`;
const executablePath =
  process.env.CHROMIUM_PATH && existsSync(process.env.CHROMIUM_PATH) ? process.env.CHROMIUM_PATH : undefined;

const given = option("dir") && resolve(option("dir"));
const work = given ?? mkdtempSync(join(tmpdir(), "kitbash-install-smoke-"));
mkdirSync(work, { recursive: true });
const timings = [];
const failures = [];
const running = new Set();

// ── the registry, as the shadcn CLI reaches it ─────────────────────────────────────────────────────────────────────

const requested = new Set();
const missing = new Set();
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, registryUrl).pathname);
  // the CLI asks shadcn's own registry for the base colour it would theme with: Kitbash items carry no cssVars, so
  // an empty one stands in, and the run needs no host but npm
  if (/^\/colors\/[a-z]+\.json$/.test(path)) {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(
      JSON.stringify({
        inlineColors: { light: {}, dark: {} },
        cssVars: {},
        inlineColorsTemplate: "",
        cssVarsTemplate: "",
      }),
    );
  }
  const file = /^\/(registry\.json|r\/[a-z0-9-]+\.json)$/.test(path) ? join(root, path) : undefined;
  if (!file || !existsSync(file)) {
    missing.add(path);
    res.writeHead(404);
    return res.end();
  }
  requested.add(path);
  res.writeHead(200, { "content-type": "application/json" });
  res.end(readFileSync(file));
});
await new Promise((resolve, reject) => server.once("error", reject).listen(base, "127.0.0.1", resolve));

// ── processes ──────────────────────────────────────────────────────────────────────────────────────────────────────

const ENV = {
  ...process.env,
  CI: "1",
  NEXT_TELEMETRY_DISABLED: "1",
  // where the shadcn CLI looks for its own registry (base colours): this server
  REGISTRY_URL: registryUrl,
  npm_config_fund: "false",
  npm_config_audit: "false",
  npm_config_update_notifier: "false",
};

/** Runs a command to its end; its output goes to `log` and is printed if it fails. */
function run(cmd, argv, { cwd, log }) {
  return new Promise((resolve, reject) => {
    writeFileSync(log, `$ ${cmd} ${argv.join(" ")}\n`, { flag: "a" });
    const child = spawn(cmd, argv, { cwd, env: ENV, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    const take = (d) => {
      out += d;
      writeFileSync(log, d, { flag: "a" });
    };
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    child.once("error", reject);
    child.once("close", (code) =>
      code === 0
        ? resolve(out)
        : reject(new Error(`${cmd} ${argv.join(" ")} exited with ${code}:\n${out.split("\n").slice(-40).join("\n")}`)),
    );
  });
}

/** Starts a server in its own process group and waits until `url` answers. Returns a function that stops it. */
async function serve(cmd, argv, { cwd, log, url }) {
  // a server already on the port (another run, a leftover) would answer for this one
  if (
    await fetch(url).then(
      () => true,
      () => false,
    )
  )
    throw new Error(`${url} answers before the app has started`);
  writeFileSync(log, `$ ${cmd} ${argv.join(" ")}\n`, { flag: "a" });
  const child = spawn(cmd, argv, { cwd, env: ENV, stdio: ["ignore", "pipe", "pipe"], detached: true });
  let out = "";
  const take = (d) => {
    out += d;
    writeFileSync(log, d, { flag: "a" });
  };
  child.stdout.on("data", take);
  child.stderr.on("data", take);
  const stop = () =>
    new Promise((resolve) => {
      running.delete(stop);
      if (child.exitCode !== null || child.signalCode !== null) return resolve();
      child.once("close", () => resolve());
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {
        resolve();
      }
      setTimeout(() => {
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch {}
      }, 5000).unref();
    });
  running.add(stop);
  const until = Date.now() + 120_000;
  for (;;) {
    if (child.exitCode !== null || child.signalCode !== null)
      throw new Error(`${cmd} ${argv.join(" ")} stopped:\n${out.slice(-3000)}`);
    try {
      const res = await fetch(url);
      if (res.ok) return { stop, output: () => out };
    } catch {}
    if (Date.now() > until) {
      await stop();
      throw new Error(`${url} did not answer within 120 s:\n${out.slice(-3000)}`);
    }
    await new Promise((r) => setTimeout(r, 300));
  }
}

async function stopAll() {
  await Promise.all([...running].map((stop) => stop()));
}
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    await stopAll();
    process.exit(130);
  });

async function timed(app, step, fn) {
  const start = Date.now();
  try {
    return await fn();
  } finally {
    timings.push({ app, step, ms: Date.now() - start });
  }
}

// ── the apps ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Items every app installs: a button, a chart, the board, the chat, the floor, a scene with its parts, a critter. */
const CORE_ITEMS = ["core-iso", "core-station", "core-buildings", "core-board", "core-chat-model", "core-chat-store"];
const REACT_ITEMS = [
  "react-button",
  "react-trend-chart",
  "react-board",
  "react-chat",
  "react-use-chat",
  "react-factory-floor",
  "react-iso-scene",
  "react-critter",
];
const SVELTE_ITEMS = [
  "svelte-button",
  "svelte-trend-chart",
  "svelte-board",
  "svelte-chat",
  "svelte-chat-state",
  "svelte-factory-floor",
  "svelte-iso-scene",
  "svelte-critter",
];

/** components.json: what `shadcn add` needs to install registry items, and the @kitbash registry. */
function componentsJson(dir, { rsc, css, alias }) {
  const config = {
    $schema: "https://ui.shadcn.com/schema.json",
    style: "new-york",
    rsc,
    tsx: true,
    tailwind: { config: "", css, baseColor: "neutral", cssVariables: true },
    aliases: {
      components: `${alias}/components`,
      utils: `${alias}/lib/utils`,
      ui: `${alias}/components/ui`,
      lib: `${alias}/lib`,
      hooks: `${alias}/hooks`,
    },
    registries: { "@kitbash": `${registryUrl}/r/{name}.json` },
  };
  writeFileSync(join(dir, "components.json"), JSON.stringify(config, null, 2) + "\n");
}

const shadcnAdd = (dir, log, items) =>
  run("npx", ["-y", `shadcn@${TOOLS.shadcn}`, "add", ...items.map((i) => `@kitbash/${i}`), "--yes"], { cwd: dir, log });

/** The server-rendered half of the React page: what needs no state, straight from a server component in Next. */
const reactPage = (kitbash, smoke, name) => `import { Critter } from "${kitbash}/react/critter";
import { FactoryFloor } from "${kitbash}/react/factory-floor";
import { TrendChart } from "${kitbash}/react/trend-chart";
import { Smoke } from "${smoke}";

export default function ${name}() {
  return (
    <main className="flex flex-col gap-6 p-6">
      <section data-smoke="critter">
        <Critter name="Smoke" status="running" label="Smoke, running" />
      </section>
      <section data-smoke="chart">
        <TrendChart
          label="Builds per hour"
          series={[{ id: "builds", label: "Builds", data: [3, 5, 4, 8, 6, 9] }]}
          xLabels={["09", "10", "11", "12", "13", "14"]}
        />
      </section>
      <section data-smoke="served">
        <FactoryFloor
          stations={[
            { id: "build", label: "Build", status: "running", variant: "press" },
            { id: "ship", label: "Ship", status: "idle", variant: "dock" },
          ]}
          items={[{ id: "WO-9", at: "build", status: "running" }]}
        />
      </section>
      <Smoke />
    </main>
  );
}
`;

const KITBASH_CSS = (dir) => `@import "${dir}/styles/fonts.css";\n@import "${dir}/styles/kitbash.css";\n`;

const APPS = [
  {
    name: "vite",
    title: "Vite + React",
    ssr: false,
    async create(dir, log, parent) {
      await run(
        "npx",
        ["-y", `create-vite@${TOOLS["create-vite"]}`, "app", "--template", "react-ts", "--no-interactive"],
        {
          cwd: parent,
          log,
        },
      );
      await run("npm", ["install"], { cwd: dir, log });
      await run("npm", ["install", "-D", "tailwindcss", "@tailwindcss/vite"], { cwd: dir, log });
      const config = join(dir, "vite.config.ts");
      const source = readFileSync(config, "utf8")
        .replace(/^/, 'import tailwindcss from "@tailwindcss/vite";\n')
        .replace(/plugins: \[react\(\)/, "plugins: [react(), tailwindcss()");
      if (!source.includes("tailwindcss()")) throw new Error(`vite.config.ts has changed shape:\n${source}`);
      writeFileSync(config, source);
      componentsJson(dir, { rsc: false, css: "src/index.css", alias: "@" });
      await shadcnAdd(dir, log, [...REACT_ITEMS, ...CORE_ITEMS]);
      writeFileSync(join(dir, "src/index.css"), KITBASH_CSS("./kitbash"));
      rmSync(join(dir, "src/App.css"), { force: true });
      writeFileSync(join(dir, "src/App.tsx"), reactPage("./kitbash", "./smoke", "App"));
      cpSync(join(fixtures, "react/smoke.tsx"), join(dir, "src/smoke.tsx"));
    },
    build: (dir, log) => run("npm", ["run", "build"], { cwd: dir, log }),
    start: (dir, log, port) => ["npx", ["vite", "preview", "--port", `${port}`, "--strictPort", "--host", "127.0.0.1"]],
    dev: (dir, log, port) => ["npx", ["vite", "--port", `${port}`, "--strictPort", "--host", "127.0.0.1"]],
  },
  {
    name: "next",
    title: "Next.js (app router)",
    ssr: true,
    async create(dir, log, parent) {
      await run(
        "npx",
        [
          "-y",
          `create-next-app@${TOOLS["create-next-app"]}`,
          "app",
          ...["--ts", "--tailwind", "--app", "--no-src-dir", "--import-alias", "@/*", "--use-npm", "--disable-git"],
          ...["--no-eslint", "--no-react-compiler", "--no-agents-md", "--no-agent-feedback", "--yes"],
        ],
        { cwd: parent, log },
      );
      componentsJson(dir, { rsc: true, css: "app/globals.css", alias: "@" });
      // Next checks every copied file at its scaffold's target, including helpers the page never imports.
      await shadcnAdd(dir, log, ["react"]);
      // Kitbash brings its own typefaces and tokens: the starter's Geist fonts (fetched from Google at build time) and
      // its theme in globals.css would stand over them
      writeFileSync(join(dir, "app/globals.css"), KITBASH_CSS("../kitbash"));
      writeFileSync(
        join(dir, "app/layout.tsx"),
        `import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Kitbash install smoke" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
`,
      );
      writeFileSync(join(dir, "app/page.tsx"), reactPage("../kitbash", "../smoke", "Page"));
      cpSync(join(fixtures, "react/smoke.tsx"), join(dir, "smoke.tsx"));
    },
    build: (dir, log) => run("npm", ["run", "build"], { cwd: dir, log }),
    start: (dir, log, port) => ["npx", ["next", "start", "--port", `${port}`, "--hostname", "127.0.0.1"]],
    dev: (dir, log, port) => ["npx", ["next", "dev", "--port", `${port}`, "--hostname", "127.0.0.1"]],
  },
  {
    name: "sveltekit",
    title: "SvelteKit",
    ssr: true,
    async create(dir, log, parent) {
      await run(
        "npx",
        [
          "-y",
          `sv@${TOOLS.sv}`,
          "create",
          "app",
          ...["--template", "minimal", "--types", "ts", "--add", "tailwindcss=plugins:none", "--install", "npm"],
          ...["--no-dir-check", "--no-download-check"],
        ],
        { cwd: parent, log },
      );
      componentsJson(dir, { rsc: false, css: "src/routes/layout.css", alias: "$lib" });
      await shadcnAdd(dir, log, [...SVELTE_ITEMS, ...CORE_ITEMS]);
      writeFileSync(join(dir, "src/routes/layout.css"), KITBASH_CSS("../kitbash"));
      cpSync(join(fixtures, "svelte/+page.svelte"), join(dir, "src/routes/+page.svelte"));
    },
    // svelte-check as well: an app's `npm run check` must pass with Kitbash in it
    build: async (dir, log) => {
      await run("npm", ["run", "check"], { cwd: dir, log });
      await run("npm", ["run", "build"], { cwd: dir, log });
    },
    start: (dir, log, port) => ["npx", ["vite", "preview", "--port", `${port}`, "--strictPort", "--host", "127.0.0.1"]],
    dev: (dir, log, port) => ["npx", ["vite", "dev", "--port", `${port}`, "--strictPort", "--host", "127.0.0.1"]],
  },
];

// ── the checks in the browser ──────────────────────────────────────────────────────────────────────────────────────

/** The drawings on the page, each in its `data-smoke` section, and what must be inside each. */
const DRAWN = {
  critter: "svg",
  chart: "svg",
  served: "svg",
  floor: "svg",
  scene: "svg",
  board: "li[data-card]",
  chat: "[role=log], [aria-label='Smoke chat']",
};

/**
 * What the server sent, as the browser builds it with scripting off: every drawing must already be there, and the
 * same each time it is asked for. A drawing that differs from one request to the next (a random id, the time) cannot
 * be what the browser draws when it hydrates either.
 */
async function serverHtml(browser, url) {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  const read = async () => {
    await page.goto(url, { waitUntil: "load" });
    return page.evaluate(
      (drawn) =>
        Object.fromEntries(
          Object.entries(drawn).map(([part, selector]) => {
            const section = document.querySelector(`[data-smoke="${part}"]`);
            return [part, { drawn: !!section?.querySelector(selector), html: section?.outerHTML ?? "" }];
          }),
        ),
      DRAWN,
    );
  };
  const first = await read();
  const second = await read();
  await context.close();
  const problems = [];
  for (const [part, { drawn, html }] of Object.entries(first)) {
    if (!drawn) problems.push(`the server's HTML has no ${part} drawn (${DRAWN[part]} in [data-smoke=${part}])`);
    else if (html !== second[part].html) problems.push(`the server draws the ${part} differently on each request`);
  }
  if (!first.chat.html.includes("Does it install?")) problems.push("the server's HTML has no chat transcript");
  return problems;
}

/** Messages that are not about the page: the dev servers' own chatter. */
const NOISE = [/\[vite\] (connecting|connected)/, /Download the React DevTools/, /\[HMR\]/, /\[Fast Refresh\]/];

/** Loads the page and checks it: what it logs, what hydration kept, the styles, the loops and a glide. */
async function inBrowser(browser, url, { ssr, glide, shot }) {
  const context = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  const page = await context.newPage();
  const problems = [];
  page.on("console", (m) => {
    if ((m.type() === "error" || m.type() === "warning") && !NOISE.some((n) => n.test(m.text())))
      problems.push(`console ${m.type()}: ${m.text().split("\n").slice(0, 6).join("\n")}`);
  });
  page.on("pageerror", (e) => problems.push(`uncaught: ${e.message}`));
  page.on("requestfailed", (r) => problems.push(`request failed: ${r.url()} (${r.failure()?.errorText})`));
  page.on("response", (r) => r.status() >= 400 && problems.push(`HTTP ${r.status()}: ${r.url()}`));
  // counts drawings removed from the page: hydration that gives up on the server's markup throws it away and draws
  // its own, which a production build does without a word
  await page.addInitScript(() => {
    // every Web Animation made with element.animate(), which is how attachMotion glides
    window.__smokeAnimations = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const animation = animate.apply(this, args);
      window.__smokeAnimations.push(animation);
      return animation;
    };
    window.__smokeRemoved = [];
    new MutationObserver((records) => {
      for (const r of records)
        for (const n of r.removedNodes)
          if (n.nodeType === 1 && (n.matches("svg") || n.querySelector("svg")))
            window.__smokeRemoved.push(n.closest?.("[data-smoke]")?.dataset.smoke ?? n.nodeName);
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto(url, { waitUntil: "load" });
  try {
    await page.waitForSelector("html[data-smoke=hydrated]", { timeout: 30_000 });
  } catch {
    problems.push("the page never hydrated (no html[data-smoke=hydrated] within 30 s)");
    await context.close();
    return { problems };
  }
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);

  const look = await page.evaluate(() => {
    // the chat's Send: the view's one primary button while the chat is idle
    const button = [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Send");
    const style = button && getComputedStyle(button);
    // the theme's signal colour, as the browser resolves it: what the primary button must be filled with
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.backgroundColor = "var(--color-signal)";
    const signal = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const loops = (part) =>
      document
        .querySelector(`[data-smoke="${part}"]`)
        ?.getAnimations({ subtree: true })
        .filter((a) => a.playState === "running" && a.effect?.getComputedTiming().iterations === Infinity).length ?? 0;
    return {
      removed: window.__smokeRemoved.slice(),
      background: style?.backgroundColor,
      signal,
      font: style?.fontFamily,
      plex: document.fonts.check('600 12px "IBM Plex Sans Condensed"') && document.fonts.check('12px "IBM Plex Sans"'),
      loops: { scene: loops("scene"), floor: loops("floor"), critter: loops("critter") },
    };
  });
  if (ssr && look.removed.length)
    problems.push(`hydration threw away what the server drew: ${[...new Set(look.removed)].join(", ")}`);
  // the primary button is signal orange: kitbash.css is in, and Tailwind found the classes in the kitbash folder
  if (!look.signal || look.signal === "rgba(0, 0, 0, 0)" || look.background !== look.signal)
    problems.push(
      `the primary button (Send) is ${look.background}, not signal orange (${look.signal}): Tailwind did not pick up Kitbash`,
    );
  if (!/IBM Plex/.test(look.font ?? "") || !look.plex)
    problems.push(`Kitbash's typefaces are not in use (Send's font-family: ${look.font}, Plex loaded: ${look.plex})`);
  for (const [part, n] of Object.entries(look.loops))
    if (!n) problems.push(`nothing loops in the ${part}, which has running work`);

  let note;
  if (glide) {
    await page.evaluate(() => (window.__smokeAnimations.length = 0));
    await page.getByRole("button", { name: "Advance" }).click();
    // the glides attachMotion starts for the crate, kept as they are made: a slow machine may draw a frame or two
    // after they have run, so they are looked for in what was made, not in what happens to be playing
    const made = await page
      .waitForFunction(
        () => {
          const floor = document.querySelector('[data-smoke="floor"]');
          return window.__smokeAnimations.some(
            (a) => a.effect?.target instanceof SVGElement && floor?.contains(a.effect.target),
          );
        },
        null,
        { timeout: 10_000 },
      )
      .then(
        () => true,
        () => false,
      );
    // all of a move's legs are started at once; give the renderer a moment for any that follow
    if (made) await page.waitForTimeout(300);
    const moved = await page.evaluate(() => {
      const floor = document.querySelector('[data-smoke="floor"]');
      const found = window.__smokeAnimations.filter(
        (a) =>
          a.playState !== "idle" &&
          a.effect?.target instanceof SVGElement &&
          floor.contains(a.effect.target) &&
          Number.isFinite(a.effect.getComputedTiming().endTime) &&
          a.effect.getKeyframes().some((k) => k.transform || k.translate),
      );
      if (!found.length) return { glides: 0, px: 0, places: 0 };
      const now = document.timeline.currentTime;
      const span = found.map((a) => ({ a, start: a.startTime ?? now, end: a.effect.getComputedTiming().endTime }));
      const from = Math.min(...span.map((s) => s.start));
      const to = Math.max(...span.map((s) => s.start + s.end));
      // a crate is drawn once per lane it can show in, and its move is legs run one after another: hold every glide
      // and step them together through the move, so the frame rate of the machine does not matter, then follow
      // every copy and take the one that went furthest
      const targets = [...new Set(found.map((a) => a.effect.target))];
      const paths = targets.map(() => []);
      span.forEach(({ a }) => a.pause());
      const steps = 20;
      for (let i = 0; i <= steps; i++) {
        const t = from + ((to - from) * i) / steps;
        span.forEach(({ a, start, end }) => (a.currentTime = Math.min(Math.max(t - start, 0), end)));
        targets.forEach((el, k) => {
          const r = el.getBoundingClientRect();
          paths[k].push(`${r.x.toFixed(1)},${r.y.toFixed(1)}`);
        });
      }
      span.forEach(({ a }) => a.finish());
      const furthest = paths
        .map((path) => {
          const [x0, y0] = path[0].split(",").map(Number);
          const [x1, y1] = path[path.length - 1].split(",").map(Number);
          return { px: Math.hypot(x1 - x0, y1 - y0), places: new Set(path).size };
        })
        .sort((a, b) => b.px - a.px)[0];
      return { glides: found.length, ms: Math.round(to - from), ...furthest };
    });
    if (!moved.glides) problems.push("the crate did not glide when its item moved (no finite animation in the floor)");
    else if (moved.px < 1) problems.push(`the crate's glide does not take it anywhere (${moved.px.toFixed(2)} px)`);
    // a glide passes through places between: a jump is in two
    else if (moved.places < 8)
      problems.push(`the crate jumps rather than glides (${moved.places} places in 21 steps of its move)`);
    else note = `its crate glided ${Math.round(moved.px)} px in ${moved.ms} ms, through ${moved.places} places`;
    await page.waitForTimeout(2500);
  }
  if (shot) await page.screenshot({ path: shot, fullPage: true });
  await context.close();
  return { problems, note };
}

// ── the run ────────────────────────────────────────────────────────────────────────────────────────────────────────

const browser = await chromium.launch(executablePath ? { executablePath } : undefined);
let port = base;
console.log(`Apps in ${work}\n`);

for (const app of APPS.filter((a) => !only || only.includes(a.name))) {
  const parent = join(work, app.name);
  const dir = join(parent, "app");
  const again = existsSync(dir);
  mkdirSync(parent, { recursive: true });
  const log = join(parent, "log.txt");
  const appPort = ++port;
  const url = `http://127.0.0.1:${appPort}/`;
  const fail = (step, problems, note) => {
    for (const p of problems) failures.push(`${app.title}, ${step}: ${p}`);
    console.log(
      problems.length
        ? `✗ ${app.title}: ${step}\n    ${problems.join("\n    ")}`
        : `✓ ${app.title}: ${step}${note ? ` (${note})` : ""}`,
    );
  };
  if (again) console.log(`· ${app.title}: already in ${dir}, checked as it is`);
  else
    try {
      requested.clear();
      await timed(app.name, "scaffold and install", () => app.create(dir, log, parent));
      console.log(`✓ ${app.title}: scaffolded, Kitbash installed (${requested.size} registry items)`);
    } catch (e) {
      fail("scaffold and install", [e.message]);
      continue;
    }
  try {
    await timed(app.name, "build", () => app.build(dir, log));
    console.log(`✓ ${app.title}: builds`);
  } catch (e) {
    fail("build", [e.message]);
    continue;
  }

  let prod;
  try {
    prod = await timed(app.name, "start", () => serve(...app.start(dir, log, appPort), { cwd: dir, log, url }));
    if (app.ssr)
      fail("server HTML holds the drawings", await timed(app.name, "check SSR", () => serverHtml(browser, url)));
    const { problems, note } = await timed(app.name, "check page", () =>
      inBrowser(browser, url, { ssr: app.ssr, glide: true, shot: join(parent, "page.png") }),
    );
    fail("production page", problems, note);
  } catch (e) {
    fail("production page", [e.message]);
  } finally {
    await prod?.stop();
  }

  let dev;
  try {
    dev = await timed(app.name, "dev", () => serve(...app.dev(dir, log, appPort), { cwd: dir, log, url }));
    const { problems, note } = await timed(app.name, "check dev", () =>
      inBrowser(browser, url, { ssr: app.ssr, glide: true }),
    );
    fail("dev page, no warnings", problems, note);
  } catch (e) {
    fail("dev page, no warnings", [e.message]);
  } finally {
    await dev?.stop();
  }
}

await browser.close();
await stopAll();
server.close();

if (missing.size) failures.push(`the CLI asked for what the registry does not have: ${[...missing].join(", ")}`);
const apps = [...new Set(timings.map((t) => t.app))];
console.log("\nTimings (s):");
for (const a of apps)
  console.log(
    `  ${a.padEnd(10)} ${timings
      .filter((t) => t.app === a)
      .map((t) => `${t.step} ${(t.ms / 1000).toFixed(1)}`)
      .join(" · ")}`,
  );
if (failures.length) {
  console.log(`\n${failures.length} problem(s). The apps and their logs are kept in ${work}`);
  process.exit(1);
}
if (keep || given) console.log(`\nAll good. The apps are kept in ${work}`);
else {
  rmSync(work, { recursive: true, force: true });
  console.log("\nAll good.");
}
