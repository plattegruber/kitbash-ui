// @vitest-environment node
//
// The two shells must not drift: the same components under the same names, taking the same props, and every prop a
// shell takes declared on a type the core exports (so `llms.txt`, which is built from the core, documents it).
//
// How: one TypeScript program (the compiler API, with the repo's tsconfig) over the core barrel, the React barrel
// and every Svelte component. A Svelte component's props are the type annotation on its `$props()` call, which in
// this repo names the core types (`let { … }: Props = $props()`). Each `.svelte` file's `<script>` blocks are handed
// to the compiler as a virtual `X.parity.ts` beside it, with everything outside the scripts blanked so positions
// stay the same (the file:line in a failure is the `.svelte` file's), `generics="T"` turned into `type T = unknown`
// (or its constraint), and `.svelte` imports declared as `any`. That is the whole of what svelte2tsx would be needed
// for here, without reaching into svelte-check's bundle. A React component is every callable PascalCase export of
// `src/react/index.ts`; its props are the type of its first parameter. Each prop is classed by where TypeScript says
// it is declared: in `src/core` (and whether the core barrel exports the interface or alias around it), in the
// shell's own folder, or in a package (React's and Svelte's DOM attribute types, React Aria): "native", left out of
// the comparison, since passing native attributes through is each framework's own business.
//
// What drifts today is in KNOWN, one line each, so the test passes; an entry that is no longer needed fails the
// test, so the list only shrinks. It runs in about 5 s (building the program is nearly all of it).
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { beforeAll, describe, expect, it } from "vitest";

/** Exports with no counterpart in the other shell, because they are how that framework does it. */
const REACT_ONLY: Record<string, string> = {
  useChat: "a hook: Svelte reads a chat store through chatState()",
  useTheme: "a hook: Svelte reads the theme through themeState()",
  render: "turns a core VNode into React elements: Svelte's is the View component",
  chartComponent:
    "makes a component from a ChartFn: a Svelte component is a file, so Svelte writes <Chart chart={fn} props={…} />",
};
const SVELTE_ONLY: Record<string, string> = {
  View: "renders a core VNode: React's is the render() function",
  chatState: "a rune binding: React reads a chat store through useChat()",
  themeState: "a rune binding: React reads the theme through useTheme()",
};
/** Props that are the framework's own, in any component, compared and documented by neither check. */
const IDIOMS: Record<Shell, Record<string, string>> = {
  react: {
    className: "React's name for class",
    children: "React's content slot",
    ref: "React 19 passes ref as a prop",
    key: "React's own",
  },
  svelte: {
    class: "Svelte's name for class",
    children: "Svelte's content snippet",
    element: "the bindable DOM element: Svelte's ref",
  },
};

/**
 * What drifts today, each with why. Keys: `component <shell> <Name>` (a component one shell lacks), `only <shell>
 * <Name>.<prop>` (a prop one shell takes and the other does not), `native <shell> <Name>.<prop>` (the shell takes it
 * only as a DOM attribute, the other as a kit prop), `local <Name>.<prop> (<shells>)` (declared in the shell, not on
 * an exported core type, so llms.txt does not list it).
 */
const KNOWN: Record<string, string> = {
  "local AttentionCard.actions (react, svelte)":
    "slot given the lead's variant, declared in each shell: not on AttentionCardOptions",
  "local AttentionCard.badges (react, svelte)": "slot declared in each shell: not on AttentionCardOptions",
  "local Chart.chart (react, svelte)":
    "the chart host's props are written inline in each shell: there is no core ChartOptions",
  "local Chart.props (react, svelte)":
    "the chart host's props are written inline in each shell: there is no core ChartOptions",
  "local ChatQuestion.onAnswer (react, svelte)":
    "each shell adds it beside ChatQuestionProps; QuestionHandlers is the controller's",
  "local ChatQuestion.onOpen (react, svelte)":
    "each shell adds it beside ChatQuestionProps; QuestionHandlers is the controller's",
  "local ChatThread.composer (react, svelte)": "each shell adds it beside ChatThreadProps: on no core type",
  "local ChatThread.onAnswer (react, svelte)":
    "each shell adds it beside ChatThreadProps; ChatHandlers is the controller's",
  "local ChatThread.onCopy (react, svelte)":
    "each shell adds it beside ChatThreadProps; ChatHandlers is the controller's",
  "local ChatThread.onOpen (react, svelte)":
    "each shell adds it beside ChatThreadProps; ChatHandlers is the controller's",
  "local CodeBlock.onCopy (react, svelte)":
    "each shell redeclares it beside CodeBlockProps instead of taking CopyHandlers'",
  "local ExternalLink.onOpen (react, svelte)":
    "each shell redeclares it beside ExternalLinkOptions instead of extending LinkHandlers",
  "local InputGroup.end (react, svelte)": "slot declared in each shell: not on InputGroupOptions",
  "local InputGroup.start (react, svelte)": "slot declared in each shell: not on InputGroupOptions",
  "local SchemaForm.idPrefix (react, svelte)":
    "each shell omits the core's required idPrefix and redeclares it optional",
  "local ScrollFollow.label (react, svelte)":
    "each shell adds it beside FollowOptions: there is no ScrollFollowOptions",
  "local TagInput.defaultValue (react, svelte)": "the list value is declared in each shell: not on TagInputOptions",
  "local TagInput.onChange (react, svelte)": "the list value is declared in each shell: not on TagInputOptions",
  "local TagInput.value (react, svelte)": "the list value is declared in each shell: not on TagInputOptions",
  "local Textarea.commands (react, svelte)": "each shell adds it beside TextareaOptions: on no core type",
  "local Textarea.onCommand (react, svelte)":
    "each shell adds it beside TextareaOptions; CommandHandlers is the controller's",
};

type Shell = "react" | "svelte";
const SHELLS: Shell[] = ["react", "svelte"];
const root = resolve(import.meta.dirname, "..");
const coreDir = join(root, "src/core") + "/";
const shellDir: Record<Shell, string> = {
  react: join(root, "src/react") + "/",
  svelte: join(root, "src/svelte") + "/",
};
const rel = (file: string) => relative(root, file).replaceAll("\\", "/");

interface Prop {
  /** where its declarations are: the core, this shell's own folder, or a package (DOM attributes, React Aria) */
  origins: Set<"core" | "shell" | "native">;
  /** whether an interface or alias the core barrel exports declares it */
  exported: boolean;
  /** the first declaration in the shell's own folder, as file:line */
  local?: string;
}
type Props = Map<string, Prop>;

let program: ts.Program;
let checker: ts.TypeChecker;
const exportedCore = new Set<ts.Node>();
const components: Record<Shell, Map<string, Props>> = { react: new Map(), svelte: new Map() };
const helpers: Record<Shell, string[]> = { react: [], svelte: [] };

/** A Svelte component's `<script>` blocks as one module, everything else blanked so positions match the file. */
function scriptOf(file: string): string {
  const text = readFileSync(file, "utf8");
  let out = text.replace(/[^\n]/g, " ");
  let tail = "";
  for (const m of text.matchAll(/(<script(\s[^>]*)?>)([\s\S]*?)<\/script>/g)) {
    const start = m.index + m[1].length;
    out = out.slice(0, start) + m[3] + out.slice(start + m[3].length);
    const generics = /generics="([^"]*)"/.exec(m[2] ?? "")?.[1];
    if (!generics) continue;
    const fn = ts.createSourceFile("g.ts", `function g<${generics}>() {}`, ts.ScriptTarget.Latest);
    for (const p of (fn.statements[0] as ts.FunctionDeclaration).typeParameters ?? [])
      tail += `type ${p.name.text} = ${p.constraint?.getText(fn) ?? "unknown"};\n`;
  }
  return `${out}\n${tail}export {};\n`;
}

function build() {
  const config = ts.getParsedCommandLineOfConfigFile(
    join(root, "tsconfig.json"),
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (d) => {
        throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\n"));
      },
    },
  )!;
  const virtual = new Map<string, string>();
  for (const file of readdirSync(shellDir.svelte).filter((f) => f.endsWith(".svelte")))
    virtual.set(join(shellDir.svelte, file.replace(/\.svelte$/, ".parity.ts")), scriptOf(join(shellDir.svelte, file)));
  virtual.set(join(shellDir.svelte, "parity.d.ts"), 'declare module "*.svelte" { const C: any; export default C; }\n');
  const host = ts.createCompilerHost(config.options);
  const { getSourceFile, fileExists, readFile } = host;
  host.getSourceFile = (name, lang, ...rest) => {
    const text = virtual.get(resolve(name));
    return text === undefined ? getSourceFile(name, lang, ...rest) : ts.createSourceFile(name, text, lang);
  };
  host.fileExists = (name) => virtual.has(resolve(name)) || fileExists(name);
  host.readFile = (name) => virtual.get(resolve(name)) ?? readFile(name);
  program = ts.createProgram({
    rootNames: [
      join(root, "src/core/index.ts"),
      join(root, "src/react/index.ts"),
      join(root, "src/svelte/index.ts"),
      ...virtual.keys(),
    ],
    options: { ...config.options, noUnusedLocals: false, noUnusedParameters: false },
    host,
  });
  checker = program.getTypeChecker();
}

const aliased = (s: ts.Symbol) => (s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s);
const exportsOf = (file: string) =>
  checker.getExportsOfModule(checker.getSymbolAtLocation(program.getSourceFile(file)!)!);

/** The interface or type alias a member is declared in. */
function ownerOf(decl: ts.Node): ts.Node | undefined {
  for (let n = decl.parent; n; n = n.parent) if (ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n)) return n;
}

function propsOf(type: ts.Type, shell: Shell): Props {
  const out: Props = new Map();
  for (const member of type.isUnion() ? type.types : [type]) {
    for (const sym of checker.getPropertiesOfType(checker.getApparentType(member))) {
      const prop = out.get(sym.name) ?? { origins: new Set(), exported: false };
      out.set(sym.name, prop);
      for (const d of sym.declarations ?? []) {
        const file = resolve(d.getSourceFile().fileName);
        if (file.startsWith(coreDir)) {
          prop.origins.add("core");
          const owner = ownerOf(d);
          if (owner && exportedCore.has(owner)) prop.exported = true;
        } else if (file.startsWith(shellDir[shell])) {
          prop.origins.add("shell");
          const { line } = d.getSourceFile().getLineAndCharacterOfPosition(d.getStart());
          prop.local ??= `${rel(file.replace(/\.parity\.ts$/, ".svelte"))}:${line + 1}`;
        } else if (file.includes("/node_modules/")) prop.origins.add("native");
        else throw new Error(`${sym.name}: a ${shell} prop declared in ${rel(file)}`);
      }
    }
  }
  return out;
}

function collect() {
  for (const s of exportsOf(join(root, "src/core/index.ts")))
    for (const d of aliased(s).declarations ?? []) exportedCore.add(d);

  for (const exp of exportsOf(join(root, "src/react/index.ts"))) {
    const sym = aliased(exp);
    if (!(sym.flags & ts.SymbolFlags.Value)) continue;
    const sig = checker.getTypeOfSymbol(sym).getCallSignatures()[0];
    if (!/^[A-Z]/.test(exp.name) || !sig) {
      helpers.react.push(exp.name);
      continue;
    }
    const param = sig.parameters[0];
    components.react.set(exp.name, param ? propsOf(checker.getTypeOfSymbol(param), "react") : new Map());
  }

  const barrel = program.getSourceFile(join(root, "src/svelte/index.ts"))!;
  for (const st of barrel.statements) {
    if (!ts.isExportDeclaration(st) || !st.moduleSpecifier || !ts.isStringLiteral(st.moduleSpecifier)) continue;
    const from = st.moduleSpecifier.text;
    const named = st.exportClause && ts.isNamedExports(st.exportClause) ? st.exportClause.elements : undefined;
    if (!from.endsWith(".svelte")) {
      const names = named?.map((e) => e.name.text);
      for (const e of checker.getExportsOfModule(checker.getSymbolAtLocation(st.moduleSpecifier)!))
        if (aliased(e).flags & ts.SymbolFlags.Value && (!names || names.includes(e.name))) helpers.svelte.push(e.name);
      continue;
    }
    if (!named) throw new Error(`${from}: export the component by name`);
    const source = program.getSourceFile(join(root, "src/svelte", from.replace(/\.svelte$/, ".parity.ts")))!;
    let annotation: ts.TypeNode | undefined;
    const visit = (n: ts.Node) => {
      if (ts.isVariableDeclaration(n) && n.initializer && ts.isCallExpression(n.initializer)) {
        if (n.initializer.expression.getText(source) === "$props") annotation = n.type;
      }
      ts.forEachChild(n, visit);
    };
    visit(source);
    if (!annotation) throw new Error(`${from}: $props() has no type annotation, so its props cannot be read`);
    const props = propsOf(checker.getTypeFromTypeNode(annotation), "svelte");
    for (const e of named) components.svelte.set(e.name.text, props);
  }
}

/** Props a shell takes as the kit's (declared in the core or the shell), apart from the framework's own. */
const kitProps = (props: Props, shell: Shell) =>
  [...props].filter(([name, p]) => !(name in IDIOMS[shell]) && (p.origins.has("core") || p.origins.has("shell")));
const otherOf = (shell: Shell): Shell => (shell === "react" ? "svelte" : "react");

/** Every drift found, by KNOWN key, with where to look. */
function findDrift(): Map<string, string> {
  const found = new Map<string, string>();
  const allowed: Record<Shell, Record<string, string>> = { react: REACT_ONLY, svelte: SVELTE_ONLY };
  for (const shell of SHELLS) {
    for (const name of [...components[shell].keys(), ...helpers[shell]]) {
      if (!components[otherOf(shell)].has(name) && !(name in allowed[shell]))
        found.set(`component ${shell} ${name}`, `src/${shell}/index.ts`);
    }
  }
  const names = [...components.react.keys()].filter((n) => components.svelte.has(n)).sort();
  for (const name of names) {
    const props = { react: components.react.get(name)!, svelte: components.svelte.get(name)! };
    for (const shell of SHELLS) {
      const other = otherOf(shell);
      for (const [prop, p] of kitProps(props[shell], shell)) {
        const there = props[other].get(prop);
        const at = p.local ?? `${name} in src/${shell}`;
        if (!there) found.set(`only ${shell} ${name}.${prop}`, at);
        else if (!there.origins.has("core") && !there.origins.has("shell"))
          found.set(`native ${other} ${name}.${prop}`, at);
      }
    }
    const local = new Map<string, Shell[]>();
    for (const shell of SHELLS) {
      for (const [prop, p] of kitProps(props[shell], shell))
        if (!p.exported) local.set(prop, [...(local.get(prop) ?? []), shell]);
    }
    for (const [prop, shells] of local) {
      const at = shells.map((s) => props[s].get(prop)!.local ?? `a core type the core barrel does not export (${s})`);
      found.set(`local ${name}.${prop} (${shells.join(", ")})`, at.join(", "));
    }
  }
  return found;
}

describe("shell parity", () => {
  let found: Map<string, string>;
  beforeAll(() => {
    build();
    collect();
    found = findDrift();
  }, 120_000);

  const unknown = (prefix: string) =>
    [...found].filter(([k]) => k.startsWith(prefix) && !(k in KNOWN)).map(([k, at]) => `${k}  (${at})`);

  it("reads both shells", () => {
    // an extraction that broke would find nothing to compare, and pass
    expect(components.react.size).toBeGreaterThan(70);
    expect(components.svelte.size).toBeGreaterThan(70);
    expect(components.react.get("Panel")?.get("title")?.origins.has("core")).toBe(true);
    expect(components.svelte.get("ItemGroup")?.get("itemKey")?.exported).toBe(true);
  });

  it("exports the same components from both shells, apart from each framework's own helpers", () => {
    expect(unknown("component ")).toEqual([]);
    const exported = (shell: Shell, name: string) => components[shell].has(name) || helpers[shell].includes(name);
    const stale = [
      ...Object.keys(REACT_ONLY).filter((n) => !exported("react", n) || exported("svelte", n)),
      ...Object.keys(SVELTE_ONLY).filter((n) => !exported("svelte", n) || exported("react", n)),
    ];
    expect(stale, "allow-listed exports that are gone, or now in both shells").toEqual([]);
  });

  it("gives each component the same props in both shells", () => {
    expect([...unknown("only "), ...unknown("native ")]).toEqual([]);
  });

  it("declares every prop a shell takes on a type the core exports, so llms.txt documents it", () => {
    expect(unknown("local ")).toEqual([]);
  });

  it("lists in KNOWN only what still drifts", () => {
    expect(Object.keys(KNOWN).filter((k) => !found.has(k))).toEqual([]);
  });
});
