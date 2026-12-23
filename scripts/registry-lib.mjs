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

/**
 * What a barrel makes public, by the file that declares it: follows `export *` and `export { … } from` from `entry`
 * through every file it reaches, read with the TypeScript parser. `read(file)` gives a file's source, `resolve(from,
 * spec)` the file a relative specifier names. Returns a Map from each declaring file to the names it declares that
 * the barrel exports, values and types alike. A file the barrel does not reach is not in it.
 */
export function publicNames(entry, read, resolve) {
  const memo = new Map();
  /** A file's exports: public name → [declaring file, declared name]. */
  const exportsOf = (file) => {
    if (memo.has(file)) return memo.get(file);
    const out = new Map();
    memo.set(file, out);
    const sf = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
    const exported = (st) => ts.getModifiers?.(st)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    for (const st of sf.statements) {
      if (ts.isExportDeclaration(st)) {
        const spec = st.moduleSpecifier && ts.isStringLiteral(st.moduleSpecifier) ? st.moduleSpecifier.text : null;
        const target = spec && resolve(file, spec);
        if (spec && !target) throw new Error(`${file}: cannot resolve ${spec}`);
        const theirs = target ? exportsOf(target) : null;
        if (!st.exportClause) {
          for (const [name, at] of theirs) if (!out.has(name)) out.set(name, at);
        } else if (ts.isNamedExports(st.exportClause)) {
          for (const el of st.exportClause.elements) {
            const own = (el.propertyName ?? el.name).text;
            out.set(el.name.text, theirs ? (theirs.get(own) ?? [target, own]) : [file, own]);
          }
        } else out.set(st.exportClause.name.text, [target, st.exportClause.name.text]);
      } else if (exported(st)) {
        if (ts.isVariableStatement(st)) {
          for (const d of st.declarationList.declarations)
            if (ts.isIdentifier(d.name)) out.set(d.name.text, [file, d.name.text]);
        } else if (st.name && ts.isIdentifier(st.name)) out.set(st.name.text, [file, st.name.text]);
      }
    }
    return out;
  };
  const byFile = new Map();
  for (const [file, name] of exportsOf(entry).values()) {
    if (!byFile.has(file)) byFile.set(file, new Set());
    byFile.get(file).add(name);
  }
  return byFile;
}
