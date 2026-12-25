// Screenshot regression tests for what the core draws: the iso kit, FactoryFloor, the charts and the critters.
// `npm run visual` photographs every shot of the catalogue (tests/visual/catalogue.ts) and compares each with its
// baseline in tests/visual/baselines/; `npm run visual:update` writes the baselines that changed (look at each before
// you commit it). `npm run visual -- --only=station-gate` runs only the shots whose names contain that text. The React
// shell draws every shot; the Svelte shell draws those marked `both` and must match the same baselines.
//
// What is photographed: each shot in the light theme at 0 ms of the page's clock and, if anything in it loops, again at
// 1700 ms; and in the dark theme at 0. A shot marked `once` (the same parts at a second unit) only light at 0. A shot
// marked `reduced` is drawn on a page of its own with motion reduced, where nothing loops: in each theme at 0.
//
// Determinism, so that a shot is drawn the same on every run, wherever it lands on the page, in either shell and on CI:
// - Chromium is the build Playwright pins (CI installs it; set CHROMIUM_PATH to use another), at a fixed viewport and
//   device scale 1. The revision the baselines were made with is in baselines/browser.txt; another one warns.
// - Type comes from this checkout (fontsource). Every glyph drawn must be covered by those faces, or the run stops and
//   names the character, as it would fall back to a system font. Chromium reads tests/visual/fonts.conf instead of
//   the machine's fontconfig, so no system font is used and hinting and antialiasing do not follow the machine.
// - Motion is frozen: every loop is set to the same moment of the page's clock (as attachMotion keeps them, a loop's
//   phase depends only on the time; one its part paused, a stopped belt, stands at 0), every one-off is finished, and
//   then each animated value is written into a stylesheet and the animations are taken away (see FREEZE).
// - Each shot is drawn on a compositor layer of its own, a whole number of pixels in size (see frame.ts and SHOTS).
//
// Comparison: pixelmatch with a small colour threshold, anti-aliased pixels left out and a handful of pixels allowed
// to differ, for the edges of text and slanted lines that another CPU may round differently; a face in another colour,
// a part a unit away, parts drawn in the wrong order or one left out fail. Each failing shot is written to
// tests/visual/output/ as expected | actual | difference, and the React shell's drawing of it to output/actual/, in the
// baselines' own format: from CI's artifact, a machine that cannot draw the baselines (macOS) adopts CI's by copying.
// When Playwright moves to another Chromium, text is drawn a little differently: make the baselines again.
//
// The server takes a free port, or VISUAL_PORT.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer as createNetServer } from "node:net";
import { inflateSync } from "node:zlib";
import pixelmatch from "pixelmatch";
import { chromium } from "playwright";
import { PNG } from "pngjs";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const BASELINES = join(root, "tests/visual/baselines");
const OUTPUT = join(root, "tests/visual/output");
const BROWSER_FILE = join(BASELINES, "browser.txt");
const UPDATE = process.argv.includes("--update");
const ONLY = process.argv.find((a) => a.startsWith("--only="))?.slice("--only=".length);
/** Moments of the page's clock, in ms, at which shots that move are taken (in the light theme). */
const MOMENTS = [0, 1700];
const THEMES = ["light", "dark"];
/**
 * pixelmatch's per-pixel colour distance, 0–1: below it two pixels are the same. 0.02 is about six levels of grey: a
 * rounding of an edge passes, a face tinted ok turned warn (18% over surface, in light) fails.
 */
const THRESHOLD = 0.02;
/** Pixels a shot may differ by, beyond those pixelmatch reads as anti-aliasing. */
const MAX_PIXELS = 12;

if (process.platform !== "linux")
  console.log(`warning: the baselines are drawn by Chromium on Linux; on ${process.platform} text and edges differ.`);
rmSync(OUTPUT, { recursive: true, force: true });
mkdirSync(BASELINES, { recursive: true });

// a free port, or VISUAL_PORT: another server on a fixed port (a dev server, a second run) cannot get in the way
const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createNetServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
const port = Number(process.env.VISUAL_PORT) || (await freePort());
const server = await createServer({ server: { port, strictPort: true, host: "127.0.0.1" }, logLevel: "error" });
await server.listen();
const executablePath =
  process.env.CHROMIUM_PATH && existsSync(process.env.CHROMIUM_PATH) ? process.env.CHROMIUM_PATH : undefined;
unpackWoff(
  join(root, "node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff"),
  join(root, "node_modules/.cache/kitbash-visual/ibm-plex-sans-400.ttf"),
);
// fonts.conf stands in for the machine's fontconfig: no system fonts, and text drawn the same everywhere
const browser = await chromium.launch({
  executablePath,
  env: { ...process.env, FONTCONFIG_FILE: join(root, "tests/visual/fonts.conf") },
});
const version = browser.version();
const madeWith = existsSync(BROWSER_FILE) ? readFileSync(BROWSER_FILE, "utf8").trim() : null;
const otherBrowser = !UPDATE && madeWith && madeWith !== version;
if (otherBrowser)
  console.log(`warning: the baselines were made with Chromium ${madeWith}; this is ${version}. Edges may differ.`);

const failures = [];
const written = [];
const seen = new Set();
/** Shots within tolerance that are not the same to the pixel. */
const nearly = [];

/** Drops the alpha channel (screenshots are opaque) and compresses hard: the baselines are committed. zlib's default
 * strategy makes these drawings about a third smaller than pngjs's own (run-length). */
const encode = (png) => PNG.sync.write(png, { colorType: 2, inputHasAlpha: true, deflateLevel: 9, deflateStrategy: 0 });

function compare(expected, actual) {
  if (expected.width !== actual.width || expected.height !== actual.height)
    return {
      pixels: Infinity,
      why: `size ${actual.width}×${actual.height}, expected ${expected.width}×${expected.height}`,
    };
  const { width, height } = expected;
  const diff = new PNG({ width, height });
  const pixels = pixelmatch(expected.data, actual.data, diff.data, width, height, {
    threshold: THRESHOLD,
    includeAA: false,
    alpha: 0.15,
  });
  return { pixels, diff, why: `${pixels} pixels differ` };
}

/**
 * The one font fontconfig gets (see tests/visual/fonts.conf): IBM Plex Sans unpacked from its WOFF into TrueType,
 * table by table, as fontconfig does not read WOFF.
 */
function unpackWoff(from, to) {
  const woff = readFileSync(from);
  const count = woff.readUInt16BE(12);
  const tables = Array.from({ length: count }, (_, k) => {
    const at = 44 + k * 20;
    const [offset, packed, length] = [woff.readUInt32BE(at + 4), woff.readUInt32BE(at + 8), woff.readUInt32BE(at + 12)];
    const data = woff.subarray(offset, offset + packed);
    return {
      tag: woff.subarray(at, at + 4),
      sum: woff.readUInt32BE(at + 16),
      data: packed < length ? inflateSync(data) : data,
    };
  });
  const pad = (n) => (n + 3) & ~3;
  const log = Math.floor(Math.log2(count));
  const head = Buffer.alloc(12 + 16 * count);
  head.writeUInt32BE(woff.readUInt32BE(4), 0);
  head.writeUInt16BE(count, 4);
  head.writeUInt16BE(16 * 2 ** log, 6);
  head.writeUInt16BE(log, 8);
  head.writeUInt16BE(16 * count - 16 * 2 ** log, 10);
  let offset = head.length;
  tables.forEach(({ tag, sum, data }, k) => {
    tag.copy(head, 12 + k * 16);
    head.writeUInt32BE(sum, 16 + k * 16);
    head.writeUInt32BE(offset, 20 + k * 16);
    head.writeUInt32BE(data.length, 24 + k * 16);
    offset += pad(data.length);
  });
  const body = tables.map(({ data }) => Buffer.concat([data, Buffer.alloc(pad(data.length) - data.length)]));
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, Buffer.concat([head, ...body]));
}

/** expected | actual | difference, side by side, for the reader of a failure. */
function sheet(expected, actual, diff) {
  const gap = 8;
  const panes = [expected, actual, diff].filter(Boolean);
  const width = panes.reduce((w, p) => w + p.width, 0) + gap * (panes.length - 1);
  const height = Math.max(...panes.map((p) => p.height));
  const out = new PNG({ width, height });
  out.data.fill(255);
  let x = 0;
  for (const p of panes) {
    PNG.bitblt(p, out, 0, 0, p.width, p.height, x, 0);
    x += p.width + gap;
  }
  return out;
}

function check(file, actual, shell) {
  const path = join(BASELINES, file);
  const expected = existsSync(path) ? PNG.sync.read(readFileSync(path)) : null;
  if (shell === "react") seen.add(file);
  const result = expected && compare(expected, actual);
  if (UPDATE && shell === "react") {
    // a baseline within tolerance stays as it is, so an update rewrites only what changed
    if (!result || result.pixels > MAX_PIXELS) {
      writeFileSync(path, encode(actual));
      written.push(file);
    }
    return;
  }
  if (!expected) {
    failures.push(`${shell}  ${file}  has no baseline: run npm run visual:update`);
    return;
  }
  if (result.pixels <= MAX_PIXELS) {
    if (!expected.data.equals(actual.data)) nearly.push(`${shell} ${file}`);
    return;
  }
  mkdirSync(join(OUTPUT, "actual"), { recursive: true });
  const out = join(OUTPUT, `${shell}-${file}`);
  writeFileSync(out, PNG.sync.write(sheet(expected, actual, result.diff)));
  // the React shell's drawing as a baseline would hold it: from CI's artifact, it can be copied into baselines/
  if (shell === "react") writeFileSync(join(OUTPUT, "actual", file), encode(actual));
  const what = shell === "svelte" ? `${result.why} from the React shell's baseline` : result.why;
  failures.push(`${shell}  ${file}  ${what}: ${out}`);
}

// in the page: every looping animation at `t` ms of the page's clock (one its part paused at 0), every one-off
// finished, and then each animated value written into a stylesheet and the animations taken away. A paused animation
// can still hold its element on a compositor layer of its own, or not, depending on timing, and a layer's edges are
// antialiased differently: frozen this way, a page is drawn the same every time. Which loops were running is read
// once, before the first freeze; for the next moment the same animations are set again, then taken away again.
const FREEZE = (t) => {
  const w = window;
  const keyframeCustom = (name) => {
    const found = new Set();
    const walk = (rules) => {
      for (const rule of rules) {
        if (rule instanceof CSSKeyframesRule) {
          if (rule.name !== name) continue;
          for (const frame of rule.cssRules) for (const p of frame.style) if (p.startsWith("--")) found.add(p);
        } else if (rule.cssRules) walk(rule.cssRules);
      }
    };
    for (const sheet of document.styleSheets) walk(sheet.cssRules);
    return found;
  };
  if (!w.__frozen) {
    const all = document.getAnimations();
    const sheet = document.head.appendChild(document.createElement("style"));
    const running = new Set(all.filter((a) => a.playState === "running"));
    w.__frozen = { all, known: new Set(all), running, sheet, ids: new Map() };
  }
  const { all, known, running, sheet, ids } = w.__frozen;
  sheet.textContent = "";
  // one that started since (a transition on a change of theme) is frozen with the rest
  for (const a of document.getAnimations())
    if (!known.has(a)) {
      all.push(a);
      known.add(a);
      if (a.playState === "running") running.add(a);
    }
  for (const a of all) {
    if (a.effect?.getTiming().iterations === Infinity) {
      a.pause();
      a.currentTime = running.has(a) ? t : 0;
    } else a.finish();
  }
  const css = (p) =>
    p === "cssFloat"
      ? "float"
      : p === "cssOffset"
        ? "offset"
        : p.startsWith("--")
          ? p
          : p.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
  const rules = new Map();
  for (const a of all) {
    const effect = a.effect;
    if (!effect?.target) continue;
    if (!ids.has(effect.target)) {
      ids.set(effect.target, String(ids.size));
      effect.target.setAttribute("data-frozen", ids.get(effect.target));
    }
    const selector = `[data-frozen="${ids.get(effect.target)}"]${effect.pseudoElement ?? ""}`;
    const style = getComputedStyle(effect.target, effect.pseudoElement);
    const props = new Set(effect.getKeyframes().flatMap((k) => Object.keys(k)));
    // the custom properties a CSS animation moves (a rack's stacker, --iso-stack-at), which Chromium leaves out of
    // getKeyframes: read from its @keyframes rule
    if (a.animationName) for (const p of keyframeCustom(a.animationName)) props.add(p);
    for (const p of ["offset", "computedOffset", "easing", "composite"]) props.delete(p);
    for (const p of props) {
      const value = style.getPropertyValue(css(p));
      if (value) rules.set(`${selector} ${css(p)}`, `${selector}{${css(p)}:${value} !important}`);
    }
  }
  for (const a of all) a.cancel();
  sheet.textContent = [...rules.values()].join("\n");
  return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
};

// in the page: the characters drawn that no loaded face covers
const UNCOVERED = () => {
  const ranges = [...document.fonts]
    .filter((f) => f.status === "loaded")
    .flatMap((f) =>
      f.unicodeRange.split(",").map((r) => {
        const [a, b] = r.trim().replace(/^U\+/i, "").split("-");
        const lo = parseInt(a.replace(/\?/g, "0"), 16);
        return [lo, b ? parseInt(b, 16) : parseInt(a.replace(/\?/g, "F"), 16)];
      }),
    );
  const out = new Set();
  const walk = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement;
    if (!el || el.closest(".sr-only, title, desc, style") || !el.getClientRects().length) continue;
    for (const ch of n.data) {
      const c = ch.codePointAt(0);
      if (!/\s/.test(ch) && !ranges.some(([lo, hi]) => c >= lo && c <= hi)) out.add(ch);
    }
  }
  return [...out];
};

// in the page: each shot's box made a whole number of pixels, so every shot after it starts on a whole pixel and draws
// the same wherever it lands on the page; then which shots hold a running loop
const SHOTS = () =>
  [...document.querySelectorAll("[data-shot]")].map((el) => {
    const r = el.getBoundingClientRect();
    el.style.width = `${Math.ceil(r.width)}px`;
    el.style.height = `${Math.ceil(r.height)}px`;
    const moves = el
      .getAnimations({ subtree: true })
      .some((a) => a.playState === "running" && a.effect?.getTiming().iterations === Infinity);
    return { id: el.getAttribute("data-shot"), moves, once: el.hasAttribute("data-once") };
  });

// in the page: where each shot is, in whole pixels of the page
const BOXES = () =>
  [...document.querySelectorAll("[data-shot]")].map((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height };
  });

/** The whole page, in bands no taller than Chromium draws at once, put together. */
async function capture(page) {
  const { width, height } = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    height: document.documentElement.scrollHeight,
  }));
  const out = new PNG({ width, height });
  for (let y = 0; y < height; y += 8000) {
    const clip = { x: 0, y, width, height: Math.min(8000, height - y) };
    const band = PNG.sync.read(await page.screenshot({ fullPage: true, clip, animations: "allow", caret: "hide" }));
    PNG.bitblt(band, out, 0, 0, band.width, band.height, 0, y);
  }
  return out;
}

function crop(png, { x, y, width, height }) {
  const out = new PNG({ width, height });
  PNG.bitblt(png, out, x, y, width, height, 0, 0);
  return out;
}

try {
  // shots marked `reduced` are drawn on a page of their own, with motion reduced (prefers-reduced-motion)
  for (const reduced of [false, true]) {
    const context = await browser.newContext({
      viewport: { width: 1800, height: 1000 },
      deviceScaleFactor: 1,
      reducedMotion: reduced ? "reduce" : "no-preference",
      colorScheme: "light",
      locale: "en-US",
      timezoneId: "UTC",
    });
    for (const shell of ["react", "svelte"]) {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      const began = Date.now();
      await page.goto(`http://127.0.0.1:${port}/tests/visual/index.html?shell=${shell}${reduced ? "&reduced" : ""}`);
      await page.waitForSelector(`html[data-ready="${shell}"]`, { state: "attached", timeout: 120_000 });
      if (errors.length) throw new Error(`${shell}: the catalogue did not draw:\n${errors.join("\n")}`);
      const uncovered = await page.evaluate(UNCOVERED);
      if (uncovered.length)
        throw new Error(
          `${shell}: no typeface in src/styles/fonts.css covers ${uncovered.map((c) => `“${c}” U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`).join(", ")}: it would be drawn in a system font, which differs between machines`,
        );
      // let the shells' first effects and the charts' measuring settle before anything is frozen: the markup the same
      // over three checks in a row (a loaded machine can take longer than any fixed wait)
      await page.waitForFunction(
        () => {
          const now = document.querySelector("main").innerHTML;
          const w = window;
          w.__settle = now === w.__last ? (w.__settle ?? 0) + 1 : 0;
          w.__last = now;
          return w.__settle >= 3;
        },
        undefined,
        { polling: 100, timeout: 30_000 },
      );
      const all = await page.evaluate(SHOTS);
      const boxes = await page.evaluate(BOXES);
      const shots = all.map((s, k) => ({ ...s, box: boxes[k] })).filter((s) => !ONLY || s.id.includes(ONLY));
      if (reduced && !all.length) {
        await page.close();
        continue;
      }
      for (const theme of THEMES) {
        await page.evaluate((theme) => (document.documentElement.dataset.theme = theme), theme);
        // every shot at 0 in each theme; one that moves, again later in its cycle, in the light theme; one marked `once`
        // (the same parts at another unit) only at 0 in the light theme
        for (const t of theme === "light" ? MOMENTS : [0]) {
          await page.evaluate(FREEZE, t);
          const whole = await capture(page);
          for (const { id, moves, once, box } of shots)
            if ((t === 0 || moves) && !(once && (t !== 0 || theme !== "light")))
              check(`${id}.${theme}.t${t}.png`, crop(whole, box), shell);
        }
      }
      if (errors.length) throw new Error(`${shell}: errors while photographing:\n${errors.join("\n")}`);
      console.log(
        `${shell}${reduced ? ", motion reduced" : ""}: ${shots.length} shots in ${((Date.now() - began) / 1000).toFixed(0)} s`,
      );
      await page.close();
    }
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}

if (!ONLY) {
  for (const file of readdirSync(BASELINES).filter((f) => f.endsWith(".png") && !seen.has(f))) {
    if (UPDATE) {
      rmSync(join(BASELINES, file));
      written.push(`${file} (removed)`);
    } else failures.push(`react  ${file}  is a baseline no shot makes: run npm run visual:update to remove it`);
  }
}
if (UPDATE) {
  if (!ONLY) writeFileSync(BROWSER_FILE, `${version}\n`);
  console.log(written.length ? `wrote ${written.length} baselines:\n  ${written.join("\n  ")}` : "baselines unchanged");
}
if (failures.length) {
  console.log(`\n${failures.length} shot${failures.length === 1 ? "" : "s"} differ:\n  ${failures.join("\n  ")}`);
  if (otherBrowser)
    console.log(
      `\n(the baselines were made with Chromium ${madeWith}; this is ${version}: if Playwright moved, run npm run visual:update)`,
    );
  if (!UPDATE && existsSync(join(OUTPUT, "actual")))
    console.log(`\nthis run's drawing of each React shot that differs: ${join(OUTPUT, "actual")}`);
  process.exit(1);
}
// within tolerance but not the same to the pixel: worth a look if it grows (another CPU, another font rasteriser)
if (nearly.length)
  console.log(
    `${nearly.length} within tolerance, not the same to the pixel: ${nearly.slice(0, 8).join(", ")}${nearly.length > 8 ? " …" : ""}`,
  );
console.log(UPDATE ? "visual: baselines up to date" : `visual: ${seen.size} shots match their baselines`);
