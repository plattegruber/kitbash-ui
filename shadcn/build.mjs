// Builds the shadcn add-on: r/<name>.json, one self-contained registry item per component.
//
// Each component in src/ is written the way shadcn components are. What it draws with comes from the Kitbash core
// (../src/core): this script follows the imports, copies the files it needs and rewrites Kitbash's design tokens to
// the ones every shadcn app already has, so an item takes on whatever theme it lands in.
//
//   node shadcn/build.mjs            writes shadcn/r and syncs shadcn/demo
//   node shadcn/build.mjs --check    fails if either is out of date
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, normalize, relative } from "node:path";
import { fileURLToPath } from "node:url";
import postcss from "postcss";
import { ITEMS } from "./items.mjs";
import { asks, shake } from "./shake.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const CORE = join(here, "../src/core");
const HOMEPAGE = "https://github.com/plattegruber/kitbash-ui";
const RAW = "https://raw.githubusercontent.com/plattegruber/kitbash-ui/main/shadcn/r";

/* ── Kitbash tokens → shadcn theme variables ── */

/** The variable each Kitbash colour becomes. `series-1` skips `chart-1`, which is nearly white in shadcn's neutral theme. */
const COLOUR = {
  paper: "background",
  surface: "card",
  sunk: "muted",
  ink: "foreground",
  "ink-2": "muted-foreground",
  "ink-3": "muted-foreground",
  line: "border",
  edge: "border",
  "on-signal": "background",
  signal: "status-running",
  info: "status-queued",
  ok: "status-done",
  warn: "status-blocked",
  fail: "destructive",
  "series-1": "chart-2",
  "series-2": "chart-1",
  "series-3": "chart-3",
  "series-4": "chart-4",
};
const names = Object.keys(COLOUR).sort((a, b) => b.length - a.length);
const VAR = new RegExp(`--color-(${names.join("|")})(?![a-z0-9-])`, "g");
const UTILITY = new RegExp(`\\b(fill|stroke|text|bg|border)-(${names.join("|")})(?![a-z0-9-])`, "g");

/** Rewrites one core file. Everything it does not recognise is left alone, and `leftovers` then refuses to ship it. */
function toShadcn(source) {
  return (
    source
      .replace(VAR, (_, name) => `--${COLOUR[name]}`)
      .replace(/--color-critter-/g, "--critter-")
      // a critter may be painted in any theme variable, not only the ones named --color-*
      .replaceAll("var\\(--color-[a-z0-9-]+\\)", "var\\(--[a-z0-9-]+\\)")
      .replaceAll("var(--color-…)", "var(--…)")
      .replace(UTILITY, (_, kind, name) => `${kind}-${COLOUR[name]}`)
      // the two type roles: plain here, and a hook for a theme that wants to restyle them
      .replace(/(["`])label (?=fill-|text-)/g, "$1kb-label font-medium ")
      .replace(/(["`])num (?=fill-|text-|pointer-)/g, "$1kb-num tabular-nums ")
      .replaceAll("var(--ease-snap)", "cubic-bezier(0.2, 0.8, 0.2, 1)")
      .replaceAll("ease-snap", "ease-out")
      .replaceAll("animate-blink", "animate-pulse")
      .replaceAll("animate-lamp", "animate-ping")
      .replaceAll("animate-grow", "animate-[kb-grow_0.6s_ease-out_both]")
      .replaceAll("animate-draw", "animate-[kb-draw_0.7s_ease-out_both]")
      .replaceAll("--bl-draw-len", "--kb-draw-len")
      .replaceAll("rounded-xs", "rounded-sm")
  );
}

function leftovers(path, source) {
  const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  const found = [
    ...(code.match(/--color-[a-z0-9-]+|--bl-[a-z0-9-]+/g) ?? []),
    ...(code.match(UTILITY) ?? []),
    ...(code.match(/\b(tx-[a-z]+|focus-ring|shadow-plate|ease-snap)\b/g) ?? []),
  ];
  if (found.length) throw new Error(`${path}: Kitbash tokens shadcn does not have: ${[...new Set(found)].join(", ")}`);
}

/* ── the look: the same map read backwards, so shadcn's variables carry Kitbash's palette ── */

/** shadcn's variables that no single Kitbash token stands behind, and the token each takes. */
const LOOK = {
  background: "paper",
  foreground: "ink",
  card: "surface",
  "card-foreground": "ink",
  popover: "surface",
  "popover-foreground": "ink",
  primary: "signal",
  "primary-foreground": "on-signal",
  secondary: "sunk",
  "secondary-foreground": "ink",
  muted: "sunk",
  "muted-foreground": "ink-2",
  accent: "sunk",
  "accent-foreground": "ink",
  destructive: "fail",
  border: "line",
  input: "edge",
  ring: "info",
  "chart-1": "series-2",
  "chart-2": "series-1",
  "chart-3": "series-3",
  "chart-4": "series-4",
  "chart-5": "ink-3",
  sidebar: "surface",
  "sidebar-foreground": "ink",
  "sidebar-primary": "signal",
  "sidebar-primary-foreground": "on-signal",
  "sidebar-accent": "sunk",
  "sidebar-accent-foreground": "ink",
  "sidebar-border": "line",
  "sidebar-ring": "info",
  "status-queued": "info",
  "status-running": "signal",
  "status-blocked": "warn",
  "status-done": "ok",
  ...Object.fromEntries(
    ["line", "face", "shade", "detail", "eye", 1, 2, 3, 4, 5, 6].map((n) => [`critter-${n}`, `critter-${n}`]),
  ),
  "kb-edge": "edge",
  "kb-plate": "plate",
};
const raw = postcss.parse(readFileSync(join(CORE, "../styles/kitbash.css"), "utf8"));
function palette(selector) {
  const values = {};
  raw.walkRules((rule) => {
    if (rule.selector === selector) rule.walkDecls((d) => void (values[d.prop] = d.value));
  });
  return values;
}
const LIGHT = palette(":root");
const DARK = { ...LIGHT, ...palette('[data-theme="dark"]') };
const value = (values, name) => {
  const v = values[`--bl-${name}`];
  if (!v) throw new Error(`kitbash.css has no --bl-${name}`);
  const ref = /^var\(--bl-([a-z0-9-]+)\)$/.exec(v);
  return ref ? value(values, ref[1]) : v;
};
const tokens = (values) =>
  Object.entries(LOOK)
    .map(([to, from]) => `  --${to}: ${value(values, from)};`)
    .join("\n");
// written twice (:root:root) so they win over the app's own :root, wherever this file is imported
const LOOK_TOKENS = `:root:root {\n  --radius: 0.25rem;\n${tokens(LIGHT)}\n}\n:root:root:is(.dark) {\n${tokens(DARK)}\n}`;

/* ── files ── */

const IMPORT = /(from\s+|import\s+)"([^"]+)"/g;
const LIB = "@/lib/kitbash/";
const read = (path) => readFileSync(path, "utf8");
const resolveTs = (base) => [`${base}.ts`, `${base}.tsx`].find(existsSync);

/** Where a `@/lib/kitbash/…` module comes from: written for this add-on, or taken from Kitbash. */
function libSource(name) {
  const own = resolveTs(join(here, "src/lib", name));
  if (own) return { from: own, own: true };
  if (name === "render") return { from: join(CORE, "../react/view.tsx"), own: false };
  const core = resolveTs(join(CORE, name));
  if (core) return { from: core, own: false };
  throw new Error(`no module for ${LIB}${name}`);
}
/** The library module a file of the library means by a relative import. */
const libTarget = (name, spec) => normalize(join(dirname(name), spec.replace(/^\.\.\/core\//, "./")));

/**
 * What every library file ships as. The same file serves several items, so it holds what any of them asks for: an app
 * that installs two items is never given two versions of one file.
 */
const wanted = new Map();
const libs = new Map();
function want(name, names) {
  const have = wanted.get(name) ?? wanted.set(name, new Set()).get(name);
  const fresh = [...names].filter((n) => !have.has(n));
  if (!fresh.length && libs.has(name)) return;
  fresh.forEach((n) => have.add(n));
  const { from, own } = libSource(name);
  const code = own ? read(from) : shake(from, read(from), have);
  const needs = [...asks(from, code)].filter(([spec]) => spec.startsWith("."));
  libs.set(name, { from, code, own });
  for (const [spec, ns] of needs) if (libTarget(name, spec) !== "cn") want(libTarget(name, spec), ns);
}
for (const item of Object.values(ITEMS)) {
  for (const path of Object.keys(item.files))
    if (/\.tsx?$/.test(path))
      for (const [spec, names] of asks(path, read(join(here, "src", path))))
        if (spec.startsWith(LIB)) want(spec.slice(LIB.length), names);
  // exports an app may want that no component here uses
  for (const [name, names] of Object.entries(item.also ?? {})) want(name, names);
}

/** Adds the library file `name` and everything it imports to `files`, which is keyed by install path. */
function addLib(name, files) {
  const { from, code, own } = libs.get(name);
  const to = `lib/kitbash/${name}${from.endsWith(".tsx") ? ".tsx" : ".ts"}`;
  if (files.has(to)) return;
  files.set(to, null); // reserve it: imports may be circular
  const needs = [];
  const source = (own ? code : toShadcn(code)).replace(IMPORT, (all, kw, spec) => {
    if (!spec.startsWith(".")) return all;
    const target = libTarget(name, spec);
    if (target === "cn") return `${kw}"@/lib/utils"`;
    needs.push(target);
    return `${kw}"${spec.replace(/^\.\.\/core\//, "./")}"`;
  });
  leftovers(to, source);
  files.set(to, { type: "registry:lib", content: source });
  for (const need of needs) addLib(need, files);
}

const NPM_IGNORE = new Set(["react", "react-dom"]);
const pkg = (spec) => (spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0]);

function build(name, item) {
  const files = new Map();
  const npm = new Set();
  const needs = new Set(item.needs);
  for (const [path, type] of Object.entries(item.files)) {
    const source = read(join(here, "src", path));
    if (path.endsWith(".css")) {
      files.set(`lib/kitbash/${path.split("/").pop()}`, { type, content: source.replace("/* tokens */", LOOK_TOKENS) });
      continue;
    }
    const to =
      type === "registry:ui" ? `components/ui/${path.split("/").pop()}` : `components/${path.split("/").pop()}`;
    files.set(to, { type, content: source });
    for (const [, , spec] of source.matchAll(IMPORT)) {
      if (spec.startsWith(LIB)) addLib(spec.slice(LIB.length), files);
      else if (spec.startsWith("@/components/ui/")) {
        const other = spec.slice("@/components/ui/".length);
        if (!(`ui/${other}.tsx` in item.files)) needs.add(ITEMS[other] ? `${RAW}/${other}.json` : other);
      } else if (!spec.startsWith("@/") && !spec.startsWith(".") && !NPM_IGNORE.has(pkg(spec))) npm.add(pkg(spec));
    }
    leftovers(to, source);
  }
  for (const lib of Object.keys(item.also ?? {})) addLib(lib, files);
  return {
    $schema: "https://ui.shadcn.com/schema/registry-item.json",
    name,
    type: item.type ?? "registry:ui",
    title: item.title,
    description: item.description,
    dependencies: [...npm, ...(item.npm ?? [])].sort(),
    registryDependencies: [...needs].sort().map((n) => (n.startsWith("./") ? `${RAW}/${n.slice(2)}.json` : n)),
    files: [...files].map(([to, { type, content }]) => ({ path: `registry/kitbash/${to}`, type, content })),
    ...(item.cssVars && { cssVars: item.cssVars }),
    ...(item.css && { css: item.css }),
    ...(item.docs && { docs: item.docs }),
  };
}

/* ── out ── */

const check = process.argv.includes("--check");
const out = new Map();
const built = Object.entries(ITEMS).map(([name, item]) => build(name, item));
for (const item of built) out.set(`r/${item.name}.json`, JSON.stringify(item, null, 2) + "\n");
out.set(
  "r/registry.json",
  JSON.stringify(
    {
      $schema: "https://ui.shadcn.com/schema/registry.json",
      name: "kitbash",
      homepage: HOMEPAGE,
      items: built.map(({ $schema, files, ...item }) => ({
        ...item,
        files: files.map(({ content, ...file }) => file),
      })),
    },
    null,
    2,
  ) + "\n",
);
// the demo holds exactly what the CLI would write into an app
for (const item of built)
  for (const file of item.files) {
    const to = `demo/src/${file.path.replace("registry/kitbash/", "")}`;
    if (out.has(to) && out.get(to) !== file.content) throw new Error(`${to}: two items install different files here`);
    out.set(to, file.content);
  }

// and its stylesheet is the stock one with every item's variables and rules merged in, as the CLI merges them
const print = (rules, pad = "") =>
  Object.entries(rules)
    .map(([k, v]) => (typeof v === "string" ? `${pad}${k}: ${v};` : `${pad}${k} {\n${print(v, `${pad}  `)}\n${pad}}`))
    .join("\n");
const vars = (kind) => Object.assign({}, ...built.map((item) => item.cssVars?.[kind] ?? {}));
const dashed = (values) => Object.fromEntries(Object.entries(values).map(([k, v]) => [`--${k}`, v]));
const layers = {};
for (const item of built)
  for (const [at, rules] of Object.entries(item.css ?? {}))
    for (const [k, v] of Object.entries(rules)) {
      const into = (layers[at] ??= {});
      into[k] = k.startsWith("@media") ? { ...into[k], ...v } : v;
    }
const added = {
  "@theme inline": dashed(vars("theme")),
  ":root": dashed(vars("light")),
  ".dark": dashed(vars("dark")),
  ...layers,
};
out.set(
  "demo/src/index.css",
  `${read(join(here, "demo/stock.css"))}\n/* ── added by the Kitbash items ── */\n${print(added)}\n`,
);

const walk = (dir) =>
  !existsSync(dir)
    ? []
    : readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
      );
const stale = [...walk(join(here, "r")), ...walk(join(here, "demo/src/lib/kitbash"))]
  .map((p) => relative(here, p))
  .filter((p) => !out.has(p));
const changed = [...out].filter(([to, text]) => !existsSync(join(here, to)) || read(join(here, to)) !== text);
if (check) {
  if (stale.length || changed.length) {
    console.error(`Out of date, run "node shadcn/build.mjs":\n${[...stale, ...changed.map(([p]) => p)].join("\n")}`);
    process.exit(1);
  }
} else {
  for (const path of stale) rmSync(join(here, path));
  for (const [to, text] of changed) {
    mkdirSync(dirname(join(here, to)), { recursive: true });
    writeFileSync(join(here, to), text);
  }
}
for (const item of built)
  console.log(
    `${item.name.padEnd(16)} ${String(item.files.length).padStart(3)} files  needs ${item.registryDependencies.map((d) => d.replace(RAW, "@kitbash")).join(", ") || "nothing"}`,
  );
