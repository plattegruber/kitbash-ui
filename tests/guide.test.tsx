// @vitest-environment jsdom
// The guide, docs/first-factory.md: each code block in it is one of the files it names, and each of those runs here.
import { readFileSync } from "node:fs";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync, mount as mountSvelte, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import { FirstFloor } from "../src/docs/guide/first-floor";
import SvelteFirstFloor from "../src/docs/guide/FirstFloor.svelte";
import { FirstYard } from "../src/docs/guide/first-yard";
import { VaultScene } from "../src/docs/guide/vault-scene";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];
const svelteRoots: ReturnType<typeof mountSvelte>[] = [];
afterEach(() => {
  roots.splice(0).forEach((r) => act(() => r.unmount()));
  svelteRoots.splice(0).forEach((c) => unmount(c));
  document.body.innerHTML = "";
});
function mount(node: ReactNode) {
  const el = document.body.appendChild(document.createElement("div"));
  const root = createRoot(el);
  roots.push(root);
  act(() => root.render(node));
  return el;
}
const press = (el: Element, key = "Enter") =>
  act(() => el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })));

const read = (path: string) => readFileSync(path, "utf8"); // from the repository root, where the tests run

/** A file, or the lines between `// #region name` and `// #endregion` in it. */
function source(ref: string) {
  const [path, region] = ref.split("#");
  const text = read(path);
  if (!region) return text.trimEnd();
  const m = text.match(new RegExp(`^( *)// #region ${region}\\n([\\s\\S]*?)^\\1// #endregion`, "m"));
  if (!m) throw new Error(`${path} has no region ${region}`);
  return m[2].replace(new RegExp(`^${m[1]}`, "gm"), "").trimEnd(); // as the page shows it, from the margin
}

describe("docs/first-factory.md", () => {
  const md = read("docs/first-factory.md");
  // every fenced block, whatever its language: only shell commands, CSS and JSON may stand without a file
  const blocks = [...md.matchAll(/(?:<!-- sample: (\S+) -->\n\n?)?```(\w*)\n([\s\S]*?)```/g)].filter(
    ([, , lang]) => !["sh", "css", "json"].includes(lang),
  );

  it("shows only code that is a file of this repository, as that file is", () => {
    expect(blocks.length).toBeGreaterThan(4);
    for (const [, ref, , code] of blocks) {
      expect(ref, `a code block without a sample marker:\n${code}`).toBeDefined();
      expect(code.trimEnd(), ref).toBe(source(ref));
    }
  });

  it("links pictures that exist", () => {
    for (const [, src] of md.matchAll(/!\[[^\]]*\]\(\.\/(assets\/[^)]+)\)/g))
      expect(() => read(`docs/${src}`), src).not.toThrow();
  });
});

// whole floors, mounted: under a loaded test run these take seconds, not the default five
describe("the guide's samples", { timeout: 30_000 }, () => {
  it("step 1: a floor from data, the reader's choice framed", () => {
    const el = mount(<FirstFloor following="PR-412" />);
    press(el.querySelector('[role="button"][data-select="PR-409"]')!);
    expect(el.querySelector('[role="button"][data-select="PR-409"]')!.getAttribute("aria-current")).toBe("true");
    press(el.querySelector('[role="button"][data-select="PR-409"]')!); // again: let go
    expect(el.querySelector("[aria-current]")).toBeNull();
  });

  it("step 1 in Svelte: the same floor, the same choice", () => {
    const el = document.body.appendChild(document.createElement("div"));
    svelteRoots.push(mountSvelte(SvelteFirstFloor, { target: el, props: { following: "PR-412" } }));
    flushSync();
    const job = () => el.querySelector('[role="button"][data-select="PR-409"]')!;
    job().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    flushSync();
    expect(job().getAttribute("aria-current")).toBe("true");
  });

  it("step 2: a yard round the line, still selectable", () => {
    const el = mount(<FirstYard />);
    expect(el.querySelector("svg")!.getAttribute("aria-label")).toMatch(/^Behind the line, a yard/);
    press(el.querySelector('[role="button"][data-select="build"]')!);
    expect(el.querySelector('[role="button"][data-select="build"]')!.getAttribute("aria-current")).toBe("true");
  });

  it("step 3: your own parts in a scene, in every status", () => {
    for (const status of ["idle", "running", "failed"] as const) {
      const el = mount(<VaultScene status={status} />);
      expect(el.querySelector("svg")!.getAttribute("role")).toBe("img");
      expect(el.innerHTML).not.toMatch(/NaN/);
    }
  });

  // #region a11y
  it("is a group of named buttons that says which one the reader chose", () => {
    const el = mount(<FirstFloor />);
    const svg = el.querySelector("svg")!;
    expect(svg.getAttribute("role")).toBe("group"); // with onSelect; one image without
    expect(svg.getAttribute("aria-label")).toMatch(/^Factory floor/);
    const build = el.querySelector('[role="button"][data-select="build"]')!;
    expect(build.getAttribute("aria-label")).toMatch(/Build/);
    press(build); // Enter or Space, as a click
    expect(el.querySelector('[data-select="build"][aria-current="true"]')).not.toBeNull();
  });
  // #endregion
});
