// Enforces the rules in AGENTS.md that a machine can check. Run with `npm run rules`.
// `--example-stock` also holds src/example to stock components, before `EXAMPLE_STOCK` is turned on.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { checkLine } from "./rules-lib.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const walk = (dir) =>
  readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
const files = walk(join(root, "src")).filter((f) => /\.(ts|tsx|svelte|css)$/.test(f));

const options = process.argv.includes("--example-stock") ? { exampleStock: true } : {};
let failures = 0;
for (const file of files) {
  const rel = relative(root, file).split(sep).join("/"); // the rules match on forward slashes, whatever the OS
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((line, i) => {
      for (const v of checkLine(rel, line, options)) {
        failures++;
        console.log(`${rel}:${i + 1}  ${v.name}  “${v.match}”  ${v.why}`);
      }
    });
}
if (failures) {
  console.log(
    `\n${failures} rule violation${failures === 1 ? "" : "s"}. Add “rules-ignore” on a line only with a reason next to it.`,
  );
  process.exit(1);
}
console.log(`rules: ${files.length} files clean`);
