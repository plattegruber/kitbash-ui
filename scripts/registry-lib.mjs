// Pure parts of the registry generator, kept apart so they can be tested (build-registry.mjs writes files when run).
import ts from "typescript";

/** The module specifiers a source file imports, read with the TypeScript scanner: any quote style, never prose. */
export function importsOf(file, source) {
  // a .svelte file's imports live in its <script> blocks
  const code = file.endsWith(".svelte")
    ? [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n")
    : source;
  return ts.preProcessFile(code, true, true).importedFiles.map((f) => f.fileName);
}

const kebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
const base = (f) =>
  f
    .split("/")
    .pop()
    .replace(/\.\w+$/, "");

/** Which registry item a source file belongs to. */
export function itemOf(path) {
  const file = path.replace(/\\/g, "/"); // a Windows path classifies the same as a POSIX one
  if (file === "src/styles/kitbash.css" || file === "src/styles/fonts.css") return "theme";
  if (/^src\/core\/[^/]+\.ts$/.test(file)) return "core";
  if (file === "src/core/charts/kit.ts") return "core-chart";
  if (/^src\/core\/iso\/(projection|scene|parts)\.ts$/.test(file)) return "core-iso";
  if (file.startsWith("src/core/")) return `core-${base(file)}`;
  if (file.startsWith("src/react/")) return `react-${base(file)}`;
  if (/^src\/svelte\/(Tabs?|TabList|TabPanel|tabs-context)\./.test(file)) return "svelte-tabs";
  return `svelte-${kebab(base(file))}`;
}
