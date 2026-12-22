// Keeps only the exports of a TypeScript module that something asked for, with their types and comments, and what
// those need. A core file often holds a drawing next to the logic behind it; an app that only wants the logic should
// not be handed the drawing.
import ts from "typescript";

const parse = (path, text) =>
  ts.createSourceFile(
    path,
    text,
    ts.ScriptTarget.Latest,
    true,
    path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

/** Names a file asks of each module it imports: Map(specifier → Set(names)). */
export function asks(path, text) {
  const out = new Map();
  const add = (spec, name) => out.set(spec, (out.get(spec) ?? new Set()).add(name));
  for (const s of parse(path, text).statements) {
    const from = (ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) && s.moduleSpecifier?.text;
    if (!from) continue;
    const bindings = ts.isImportDeclaration(s) ? s.importClause?.namedBindings : s.exportClause;
    const ours = from.startsWith(".") || from.startsWith("@/lib/kitbash/");
    if (!ours) continue;
    if (bindings && !bindings.elements) throw new Error(`${path}: name what you use from "${from}"`);
    if (!out.has(from)) out.set(from, new Set());
    for (const el of bindings?.elements ?? []) add(from, (el.propertyName ?? el.name).text);
  }
  return out;
}

function declared(s) {
  if (ts.isVariableStatement(s)) {
    const names = [];
    const visit = (n) => (ts.isIdentifier(n) ? names.push(n.text) : n.elements.forEach((e) => e.name && visit(e.name)));
    s.declarationList.declarations.forEach((d) => visit(d.name));
    return names;
  }
  return s.name ? [s.name.text] : [];
}

/** One file on its own, with a checker: enough to tell a local name from the module's own name it shadows. */
function open(path, text) {
  const file = parse(path, text);
  const options = { noResolve: true, noLib: true, jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.Latest };
  const host = { ...ts.createCompilerHost(options), getSourceFile: (name) => (name === path ? file : undefined) };
  return { file, checker: ts.createProgram([path], options, host).getTypeChecker() };
}

/** The names of the module's own declarations and imports that a statement uses. */
function references(node, checker, file) {
  const names = new Set();
  const visit = (n) => {
    if (ts.isIdentifier(n)) {
      const symbol = ts.isShorthandPropertyAssignment(n.parent)
        ? checker.getShorthandAssignmentValueSymbol(n.parent)
        : checker.getSymbolAtLocation(n);
      const top = (d) => {
        while (d.parent && d.parent !== file) d = d.parent;
        return d;
      };
      for (const d of symbol?.declarations ?? [])
        if (ts.isImportSpecifier(d) || declared(top(d)).includes(symbol.name)) names.add(symbol.name);
    }
    ts.forEachChild(n, visit);
  };
  ts.forEachChild(node, visit);
  return names;
}

export function shake(path, text, wanted) {
  const { file, checker } = open(path, text);
  const body = file.statements.filter((s) => !ts.isImportDeclaration(s));
  const byName = new Map();
  for (const s of body) for (const n of declared(s)) byName.set(n, [...(byName.get(n) ?? []), s]);
  const missing = [...wanted].filter((n) => !byName.has(n));
  if (missing.length) throw new Error(`${path} does not export ${missing.join(", ")}`);
  const keep = new Set();
  const used = new Set();
  const take = (s) => {
    if (keep.has(s)) return;
    keep.add(s);
    for (const n of references(s, checker, file)) {
      used.add(n);
      byName.get(n)?.forEach(take);
    }
  };
  for (const n of wanted) byName.get(n).forEach(take);
  // a statement that declares nothing runs for its effect: it stays
  for (const s of body) if (!declared(s).length) take(s);

  const imports = file.statements.filter(ts.isImportDeclaration).flatMap((s) => {
    const els = s.importClause?.namedBindings?.elements;
    if (!els) return [s.getText()];
    const left = els.filter((e) => used.has(e.name.text)).map((e) => e.getText());
    const type = s.importClause.isTypeOnly ? "type " : "";
    return left.length ? [`import ${type}{ ${left.join(", ")} } from "${s.moduleSpecifier.text}";`] : [];
  });
  const kept = body.filter((s) => keep.has(s));
  const code = kept.map((s) => text.slice(s.getFullStart(), s.end)).join("");
  return `${imports.join("\n")}${imports.length ? "\n" : ""}${code.replace(/^\n+/, "\n")}\n`
    .replace(/\n{3,}/g, "\n\n")
    .trimStart();
}
