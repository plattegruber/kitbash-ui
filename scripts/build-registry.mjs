// Generates registry.json and r/*.json (shadcn-compatible, one item per component) and llms.txt from the source, so neither can drift.
// Run: npm run registry
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { posix } from "node:path";
import { importsOf, itemOf, publicNames } from "./registry-lib.mjs";

// Paths in this script are logical, repo-relative and always forward-slashed (they become registry paths and are
// matched by `itemOf`), so they are joined with posix rules on every OS. Node's fs accepts them on Windows too.
const { dirname, join, normalize } = posix;
const walk = (dir) =>
  readdirSync(dir)
    .sort()
    .flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));

const clean = (doc) =>
  doc
    .replace(/^\/\*\*|\*\/$/g, "")
    .split("\n")
    .map((l) => l.replace(/^\s*\*? ?/, ""))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

function parse(path) {
  const src = readFileSync(path, "utf8");
  // every exported function/const with the doc comment directly above it
  // an overloaded function is listed once, with the doc comment of its first signature
  const exports = [...src.matchAll(/(\/\*\*(?:(?!\*\/)[\s\S])*\*\/\s*)?export (?:function|const) (\w+)/g)]
    .map((m) => ({ name: m[2], doc: m[1] ? clean(m[1].trim()) : "" }))
    .filter((e, i, all) => all.findIndex((o) => o.name === e.name) === i);
  // a heading may run over several lines (`extends Omit<…>`, a union broken after `=`), never past a blank one; an
  // empty body (`interface A extends B {}`) counts too
  const types = [
    ...src.matchAll(
      /export (?:interface|type) (\w+)(?:[^\n]*(?:\{\n[\s\S]*?\n\}|;|\{\}(?=\r?\n|$))|[^\n{;]*(?:\n[^\n{;]+)*?(?:\{\n[\s\S]*?\n\}|;))/g,
    ),
  ].map((m) => m[0]);
  return { path, exports, types };
}

const core = walk("src/core").filter((f) => f.endsWith(".ts") && !f.endsWith("index.ts"));
const react = walk("src/react").filter((f) => !f.endsWith("index.ts"));
const svelte = walk("src/svelte").filter((f) => !f.endsWith("index.ts"));

/* ── registry: one item per component, dependencies read from the imports ── */

const NAMESPACE = "@kitbash";
const FRAMEWORK = new Set(["react", "react-dom", "svelte"]); // assumed present in the consumer's project
const pkg = (spec) => (spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0]);
const resolveImport = (from, spec) => {
  const path = normalize(join(dirname(from), spec));
  return [path, `${path}.ts`, `${path}.tsx`].find((p) => existsSync(p) && statSync(p).isFile());
};

const items = new Map();
const ensure = (name) => items.get(name) ?? items.set(name, { files: [], npm: new Set(), needs: new Set() }).get(name);
for (const file of ["src/styles/kitbash.css", "src/styles/fonts.css", ...core, ...react, ...svelte]) {
  const item = ensure(itemOf(file));
  item.files.push(file);
  if (file.endsWith(".css")) continue;
  for (const spec of importsOf(file, readFileSync(file, "utf8"))) {
    if (spec.startsWith(".")) {
      const target = resolveImport(file, spec);
      if (!target) throw new Error(`${file}: cannot resolve ${spec}`);
      if (itemOf(target) !== itemOf(file)) item.needs.add(itemOf(target));
    } else if (spec.startsWith("@/")) {
      throw new Error(
        `${file}: library files must use relative imports so they work wherever they are installed (found "${spec}")`,
      );
    } else if (!FRAMEWORK.has(pkg(spec))) item.npm.add(pkg(spec));
  }
}
ensure("core").needs.add("theme");
ensure("theme").npm = new Set([
  "tailwindcss",
  "@fontsource/ibm-plex-sans",
  "@fontsource/ibm-plex-sans-condensed",
  "@fontsource/ibm-plex-mono",
]);
// bundles: everything for one framework, plus the barrel files
for (const shell of ["react", "svelte"]) {
  const all = ensure(shell);
  all.files.push("src/core/index.ts", `src/${shell}/index.ts`);
  for (const name of items.keys()) if (name.startsWith("core") || name.startsWith(`${shell}-`)) all.needs.add(name);
}

const DESCRIBE = {
  theme: "Design tokens, textures, motion and typefaces. Import kitbash.css and fonts.css once in your app.",
  core: "Status vocabulary, VNode, cn and formatters. Everything depends on it.",
  react: "Every Kitbash component for React 19.",
  svelte: "Every Kitbash component for Svelte 5.",
};
const describe = (name) =>
  DESCRIBE[name] ??
  (name.startsWith("core-")
    ? `Framework-free drawing and logic for ${name.slice(5)}.`
    : `${name.replace(/^(react|svelte)-/, "")} for ${name.startsWith("react") ? "React 19" : "Svelte 5"}: a thin shell over the core.`);
/** Files install under kitbash/ and keep their layout, so the relative imports between them keep working. */
const target = (path) => `kitbash/${path.replace(/^src\//, "")}`;
const toItem = (name, { files, npm, needs }, withContent) => ({
  ...(withContent && { $schema: "https://ui.shadcn.com/schema/registry-item.json" }),
  name,
  type: "registry:item",
  title: name,
  description: describe(name),
  dependencies: [...npm].sort(),
  registryDependencies: [...needs].sort().map((n) => `${NAMESPACE}/${n}`),
  files: files.map((path) => ({
    path,
    type: "registry:file",
    target: target(path),
    ...(withContent && { content: readFileSync(path, "utf8") }),
  })),
});

const sorted = [...items].sort(([a], [b]) => a.localeCompare(b));
const registry = {
  $schema: "https://ui.shadcn.com/schema/registry.json",
  name: "kitbash",
  homepage: "https://github.com/plattegruber/kitbash-ui",
  items: sorted.map(([n, it]) => toItem(n, it, false)),
};
writeFileSync("registry.json", JSON.stringify(registry, null, 2) + "\n");
// r/<name>.json: what `npx shadcn add @kitbash/<name>` fetches, with file contents inlined
rmSync("r", { recursive: true, force: true });
mkdirSync("r");
for (const [n, it] of sorted) writeFileSync(`r/${n}.json`, JSON.stringify(toItem(n, it, true), null, 2) + "\n");

const svelteNames = svelte.filter((f) => f.endsWith(".svelte")).map((f) => f.split("/").pop().replace(".svelte", ""));
const reactNames = [
  ...new Set(
    react
      .filter((f) => f.endsWith(".tsx"))
      .flatMap((f) => [...readFileSync(f, "utf8").matchAll(/export (?:function|const) ([A-Z]\w+)/g)].map((m) => m[1])),
  ),
].sort();

let llms = `# Kitbash

> A UI library for software development factories (agent fleets, pipelines, work queues): 2D controls, textured charts and a composable isometric scene kit. A framework-free TypeScript core with thin React and Svelte shells. Source is copied into your repo; you own it.

Read AGENTS.md first: it holds the rules (tokens, status vocabulary, texture meanings, motion policy, how the layers fit).

## How to use it

- Install with the shadcn CLI: \`npx shadcn@latest add @kitbash/react-<component>\` (or \`svelte-<component>\`, or \`@kitbash/react\` for everything). Files land in \`kitbash/\` and are yours to edit.
- Components come from the shell: \`kitbash/react/<component>\` or \`kitbash/svelte/<Component>.svelte\`. Both shells have the same names and props.
- Types, formatters, the status vocabulary and the \`iso*\` part functions come from the core file named in each heading below.
- If everything is installed, the barrels \`kitbash/core\`, \`kitbash/react\` and \`kitbash/svelte\` export it all.
- Props are documented once, below, on the core types. Shells differ only where frameworks do:
  React uses \`className\`, \`children\` and \`onClick\`; Svelte uses \`class\`, snippets and \`onclick\`.
  A prop typed \`Content\` (\`PanelOptions<Content>\`) takes markup: a \`ReactNode\` in React, a string or a \`Snippet\` in Svelte.
- Isometric scenes take data, not children: \`<IsoScene extent={[w, d, h]} label="…" parts={[isoFloor({…}), isoStation({…})]} />\`.

React components: ${reactNames.join(", ")}

Svelte components: ${svelteNames.join(", ")}

`;
// only what the core's barrel exports: a file it does not reach (iso-internal.ts …) is the kit's own plumbing, and
// a name its file exports for the other files of the kit, but the barrel does not pass on, is not offered either
const PUBLIC = publicNames("src/core/index.ts", (f) => readFileSync(f, "utf8"), resolveImport);
const typeName = (t) => /export (?:interface|type) (\w+)/.exec(t)[1];
for (const f of core.map(parse)) {
  const names = PUBLIC.get(f.path) ?? new Set();
  const exports = f.exports.filter((e) => names.has(e.name));
  const types = f.types.filter((t) => names.has(typeName(t)));
  if (!exports.length && !types.length) continue;
  llms += `## ${f.path}\n\n`;
  for (const e of exports) llms += `- \`${e.name}\`${e.doc ? ` — ${e.doc}` : ""}\n`;
  if (types.length) llms += `\n\`\`\`ts\n${types.join("\n\n")}\n\`\`\`\n`;
  llms += "\n";
}
// every public name of the core is in it: a heading the patterns above cannot read fails the build, not the reader
for (const [f, names] of PUBLIC) {
  const { exports, types } = parse(f);
  const read = new Set([...exports.map((e) => e.name), ...types.map(typeName)]);
  for (const name of names) if (!read.has(name)) throw new Error(`llms.txt: ${f} \`${name}\` was not read`);
}
writeFileSync("llms.txt", llms);
console.log(`registry.json: ${registry.items.length} items · llms.txt: ${llms.split("\n").length} lines`);
