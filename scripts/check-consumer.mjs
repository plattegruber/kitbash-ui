// Installs components the way a consumer would and compiles them on their own.
//
// `npm run registry:check` only proves the generated files match the generator. This proves the generator is right:
// for each target it follows `registryDependencies` through r/*.json exactly as the shadcn CLI does, writes those
// files (and nothing else) into an empty folder, and type-checks them there. A dependency the graph misses shows up
// as a module that cannot be found. Run with `npm run registry:consumer`.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = join(root, ".consumer-check");
const bin = (name) => join(root, "node_modules", ".bin", process.platform === "win32" ? `${name}.cmd` : name);

/** Every file `npx shadcn add @kitbash/<name>` would write, by following the dependency graph. */
function install(name, dir, seen = new Set()) {
  if (seen.has(name)) return seen;
  seen.add(name);
  const item = JSON.parse(readFileSync(join(root, "r", `${name}.json`), "utf8"));
  for (const file of item.files) {
    const to = join(dir, file.target);
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, file.content);
  }
  for (const dep of item.registryDependencies) install(dep.replace(/^@kitbash\//, ""), dir, seen);
  return seen;
}

const compilerOptions = {
  target: "ES2022",
  lib: ["ES2022", "DOM", "DOM.Iterable"],
  module: "ESNext",
  moduleResolution: "bundler",
  jsx: "react-jsx",
  strict: true,
  noEmit: true,
  skipLibCheck: true,
  isolatedModules: true,
  types: [],
};

const TARGETS = [
  { name: "react-board", check: "tsc" },
  { name: "react-factory-floor", check: "tsc" },
  { name: "react-data-table", check: "tsc" },
  { name: "svelte-timeline", check: "svelte-check" },
  { name: "svelte-tabs", check: "svelte-check" },
  { name: "react-markdown", check: "tsc" },
  { name: "react-fieldset", check: "tsc" },
  { name: "svelte-markdown", check: "svelte-check" },
  { name: "svelte-scroll-follow", check: "svelte-check" },
  { name: "svelte-segmented", check: "svelte-check" },
  { name: "core-acp-chat", check: "tsc" },
  { name: "react-chat", check: "tsc" },
  { name: "svelte-chat", check: "svelte-check" },
  { name: "react-schema-form", check: "tsc" },
  { name: "svelte-chat-question", check: "svelte-check" },
  // parts an app had to build itself
  { name: "react-attention-card", check: "tsc" },
  { name: "svelte-external-link", check: "svelte-check" },
  // selection inside drawings: the graph and the floor, each with the selection controller
  { name: "react-task-graph", check: "tsc" },
  { name: "svelte-factory-floor", check: "svelte-check" },
  // round two, lists and copy: a group that folds, a copy button, panes that collapse
  { name: "react-item-group", check: "tsc" },
  { name: "svelte-item-group", check: "svelte-check" },
  { name: "react-copy-button", check: "tsc" },
  { name: "svelte-copy-button", check: "svelte-check" },
  { name: "svelte-panes", check: "svelte-check" },
  // round two, chat input: a text area with commands, and a composer that takes them
  { name: "svelte-textarea", check: "svelte-check" },
  { name: "react-chat-composer", check: "tsc" },
  // critters: a worker drawn from its name, with the whole default kit behind it
  { name: "react-critter", check: "tsc" },
  { name: "svelte-critter", check: "svelte-check" },
];

rmSync(out, { recursive: true, force: true });
let failed = 0;
for (const { name, check } of TARGETS) {
  const dir = join(out, name);
  const items = install(name, dir);
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions, include: ["kitbash"] }, null, 2));
  try {
    if (check === "tsc") execFileSync(bin("tsc"), ["-p", dir], { stdio: "pipe" });
    else
      execFileSync(bin("svelte-check"), ["--workspace", dir, "--tsconfig", join(dir, "tsconfig.json")], {
        stdio: "pipe",
      });
    console.log(`✓ ${name}: ${items.size} items install and compile on their own`);
  } catch (e) {
    failed++;
    console.log(`✗ ${name} does not compile when installed alone:\n${e.stdout?.toString() ?? e.message}`);
  }
}
rmSync(out, { recursive: true, force: true });
if (failed) process.exit(1);
