import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs modules without types
import { importsOf, itemOf, publicNames } from "../scripts/registry-lib.mjs";
// @ts-expect-error plain .mjs modules without types
import { checkLine, EXAMPLE_STOCK, slowMotion } from "../scripts/rules-lib.mjs";

const names = (rel: string, line: string): string[] => checkLine(rel, line).map((v: { name: string }) => v.name);

describe("design rule checker", () => {
  it("limits a change to 700 ms however the duration is written", () => {
    expect(slowMotion('class: "transition-opacity duration-700"')).toEqual([]);
    expect(slowMotion('class: "transition-opacity duration-900"')).toEqual(["duration-900"]);
    expect(slowMotion('style: { transition: "opacity 700ms" }')).toEqual([]);
    expect(slowMotion('style: { transition: "opacity 900ms" }')).toEqual(["900ms"]);
    expect(slowMotion("--animate-draw: bl-draw 0.7s var(--ease-snap) both;")).toEqual([]);
    expect(slowMotion("--animate-draw: bl-draw 0.9s var(--ease-snap) both;")).toEqual(["0.9s"]);
  });
  it("does not limit continuous work indicators, or numbers that are not durations", () => {
    expect(slowMotion("--animate-lamp: bl-lamp 1.6s ease-out infinite;")).toEqual([]);
    expect(slowMotion('animation: "iso-flow 0.8s linear infinite"')).toEqual([]);
    expect(slowMotion("const columns = 900; // not ms")).toEqual([]);
    expect(slowMotion('value="4m 12s"')).toEqual([]);
  });
  it("reports slow motion in the core, the shells and the stylesheet", () => {
    const line = 'style: { transition: "opacity 900ms" }';
    expect(names("src/core/ui/x.ts", line)).toContain("slow-motion");
    expect(names("src/svelte/X.svelte", line)).toContain("slow-motion");
    expect(names("src/styles/kitbash.css", "--animate-x: bl-x 2s both;")).toContain("slow-motion");
  });
  it("keeps animation timing in the shorthand in the core", () => {
    expect(names("src/core/iso/x.ts", '"animation-delay": `${d}s`,')).toContain("animation-longhand");
    expect(names("src/core/iso/x.ts", '"animation-play-state": play,')).toContain("animation-longhand");
    expect(names("src/core/iso/x.ts", "animation: `iso-route 4s linear -1s infinite paused`,")).toEqual([]);
    expect(names("src/core/iso/x.ts", '"transform-origin": "center",')).toEqual([]);
  });
  it("catches raw colours, palette classes, built class names, glass and framework imports in the core", () => {
    expect(names("src/core/ui/x.ts", 'fill: "#ff0000"')).toContain("raw-colour");
    expect(names("src/styles/kitbash.css", "--bl-ink: #15171c;")).toEqual([]);
    expect(names("src/react/x.tsx", 'className="text-gray-500"')).toContain("palette-class");
    expect(names("src/core/ui/x.ts", "class: `bg-${tone}`")).toContain("built-class");
    expect(names("src/docs/app.tsx", 'className="backdrop-blur-sm"')).toContain("soft-shadow");
    expect(names("src/core/ui/x.ts", 'import { useState } from "react";')).toContain("core-framework");
    expect(names("src/react/x.tsx", 'import { cn } from "@/core";')).toContain("alias-import");
  });
  it("tells a colour from an issue number: digits alone count only where a colour goes", () => {
    for (const line of [
      'fill: "#333"',
      'stroke="#000"',
      'className="bg-[#111]"',
      'style={{ color: "#222" }}',
      '"--accent: #444"',
      'const ink = "#abc";',
      'const ink = "#15171c";',
      "background: rgb(0 0 0)",
    ])
      expect(names("src/react/x.tsx", line), line).toContain("raw-colour");
    for (const line of [
      'const order = { id: "#431", title: "Retry webhooks" };',
      'label: "Fixes #1093"',
      'ref: "#12345"',
      'href="#section-2"',
    ])
      expect(names("src/react/x.tsx", line), line).toEqual([]);
  });
  it("wants every scroller positioned, so the visually hidden text inside it stays inside it", () => {
    expect(names("src/core/ui/x.ts", 'class: "min-h-0 overflow-y-auto"')).toEqual(["scroll-anchor"]);
    expect(names("src/react/x.tsx", 'className="flex overflow-x-auto"')).toEqual(["scroll-anchor"]);
    expect(names("src/core/ui/x.ts", 'class: "md:relative overflow-auto"')).toEqual(["scroll-anchor"]);
    expect(names("src/core/ui/x.ts", 'class: "relative min-h-0 overflow-y-auto"')).toEqual([]);
    expect(names("src/core/ui/x.ts", 'class: "sticky top-0 overflow-x-auto"')).toEqual([]);
    expect(names("src/core/ui/x.ts", 'class: "overflow-hidden"')).toEqual([]);
    // app code outside the library and its docs is the app's own business
    expect(names("src/example/app.tsx", 'className="overflow-y-auto"')).toEqual([]);
  });
  it("catches every font family utility the theme generates, and leaves the type roles alone", () => {
    for (const family of ["font-sans", "font-mono", "font-serif", "font-label"])
      expect(names("src/react/x.tsx", `className="${family} text-lg"`)).toEqual(["font-family"]);
    expect(names("src/docs/app.tsx", 'className="font-label text-lg font-bold uppercase"')).toEqual(["font-family"]);
    expect(names("src/core/ui/x.ts", 'class: "label num font-bold font-medium text-ink"')).toEqual([]);
    expect(names("src/styles/kitbash.css", "font-family: var(--font-label);")).toEqual([]);
  });
  it("holds the example to stock components: no restyling by part, no arbitrary type, colour or shadow", () => {
    const stock = (line: string, rel = "src/example/tabs/x.tsx"): string[] =>
      checkLine(rel, line, { exampleStock: true }).map((v: { name: string }) => v.name);
    for (const line of [
      'className="[&_[data-part=grid]>*]:px-3"',
      'className="@[52rem]:[&>[data-part=label]]:col-span-2"',
      'className="*:data-[part=title]:text-base"',
    ])
      expect(stock(line), line).toContain("example-restyle");
    for (const line of [
      'className="num text-[11px] leading-3"',
      'className="bg-[var(--color-ink)]"',
      'className="shadow-[inset_2px_0_0_var(--color-ink)]"',
      'className="border-l-[3px]"',
      'className="text-(--color-signal)"',
      'className="tracking-[0.16em]"',
      'className="rounded-[3px] font-[600]"',
      'className="[font-size:11px]"',
      'className="[color:var(--color-signal)]"',
      'className="[box-shadow:inset_2px_0_0_var(--color-ink)]"',
    ])
      expect(stock(line), line).toContain("example-arbitrary");
    // layout stays the app's: grid templates, areas, heights and widths; a query for a part is not a restyle
    for (const line of [
      'className="grid grid-cols-[minmax(0,1fr)_22rem] [grid-area:strip] max-h-[40rem] min-w-[18rem] w-[24rem]"',
      'className="grid-rows-[auto_minmax(0,1fr)] gap-3 border-t border-line text-xs text-ink-3"',
      'className="[scrollbar-width:none] [content-visibility:auto] [contain-intrinsic-size:auto_22rem]"',
      "root.querySelector('[data-part=\"grid\"]')",
    ])
      expect(stock(line), line).toEqual([]);
    // only the example, and only once it is turned on
    expect(stock('className="text-[11px]"', "src/docs/app.tsx")).toEqual([]);
    expect(names("src/example/tabs/x.tsx", 'className="text-[11px]"')).toEqual(
      EXAMPLE_STOCK ? ["example-arbitrary"] : [],
    );
  });
  it("leaves comments and explicitly ignored lines alone", () => {
    expect(names("src/core/ui/x.ts", "  // e.g. PR #381 fixed it")).toEqual([]);
    expect(names("src/core/ui/x.ts", 'class: "rounded-full" // rules-ignore: a lamp')).toEqual([]);
  });
});

describe("registry generator", () => {
  it("lists only what the barrel exports, by the file that declares it", () => {
    const files: Record<string, string> = {
      "core/index.ts": `export * from "./a";\nexport * from "./b";`,
      "core/a.ts": `export const one = 1;\nexport function two() {}\nexport interface Three {}\nexport type Four = 4;`,
      "core/b.ts": `import { inner } from "./internal";\nexport { five, type Six } from "./c";\nexport const seven = inner;`,
      "core/c.ts": `export const five = 5;\nexport type Six = 6;\nexport const notPassedOn = 0;`,
      "core/internal.ts": `const inner = 1;\nexport { inner };\nexport const plumbing = 2;`,
    };
    const resolve = (from: string, spec: string) => `${from.replace(/[^/]+$/, "")}${spec.replace(/^\.\//, "")}.ts`;
    const out: Map<string, Set<string>> = publicNames("core/index.ts", (f: string) => files[f], resolve);
    expect(Object.fromEntries([...out].map(([f, names]) => [f, [...names].sort()]))).toEqual({
      "core/a.ts": ["Four", "Three", "one", "two"],
      "core/b.ts": ["seven"],
      "core/c.ts": ["Six", "five"],
    });
  });
  it("classifies Windows and POSIX paths the same way", () => {
    expect(itemOf("src\\react\\board.tsx")).toBe("react-board");
    expect(itemOf("src/react/board.tsx")).toBe("react-board");
    expect(itemOf("src/styles/fonts.css")).toBe("theme");
    expect(itemOf("src\\svelte\\DataTable.svelte")).toBe("svelte-data-table");
    expect(itemOf("src\\core\\ui\\board.ts")).toBe("core-board");
    expect(itemOf("src/core/cn.ts")).toBe("core");
    expect(itemOf("src/svelte/tabs-context.ts")).toBe("svelte-tabs");
    expect(itemOf("src\\styles\\kitbash.css")).toBe("theme");
  });
  it("reads imports in any quote style, including side-effect and type imports", () => {
    const source = `import a from "./a";\nimport { b } from './b';\nimport type { C } from "../c";\nimport "./side";\nexport * from "./d";`;
    expect(importsOf("x.ts", source)).toEqual(["./a", "./b", "../c", "./side", "./d"]);
  });
  it("does not mistake prose or strings for imports", () => {
    const source = `// import x from "./not-real"\nconst help = 'write: import y from "./also-not"';\n/** from "./nor-this" */\nimport real from "./real";`;
    expect(importsOf("x.ts", source)).toEqual(["./real"]);
  });
  it("reads a Svelte file's imports from its script block only", () => {
    const source = `<script lang="ts">\n  import View from './View.svelte';\n  import { meter } from "../core/ui/meter";\n</script>\n\n<p>import nothing from "./markup"</p>`;
    expect(importsOf("Meter.svelte", source)).toEqual(["./View.svelte", "../core/ui/meter"]);
  });
});
