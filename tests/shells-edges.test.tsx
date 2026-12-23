// @vitest-environment jsdom
// Rough edges found building a real app, mounted in both frameworks: links an app opens itself (Markdown and
// ExternalLink with `onOpen`), Tabs whose ids change in place, a Meter named but not labelled, a Callout that is a
// notice, and Markdown on one line.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Callout } from "../src/react/callout";
import { ExternalLink } from "../src/react/external-link";
import { Markdown } from "../src/react/markdown";
import { Meter } from "../src/react/meter";
import { Tab, TabList, TabPanel, Tabs } from "../src/react/tabs";
import SvelteCallout from "../src/svelte/Callout.svelte";
import SvelteMeter from "../src/svelte/Meter.svelte";
import EdgesMarkdown from "./fixtures/EdgesMarkdown.svelte";
import EdgesTabs from "./fixtures/EdgesTabs.svelte";
import PartsLink from "./fixtures/PartsLink.svelte";
import { reactive } from "./fixtures/props.svelte";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((fn) => fn());
  document.body.innerHTML = "";
});
const host = () => document.body.appendChild(document.createElement("div"));

/** Mount a React view of `props`; `set` re-renders it with some of them changed, as a parent would. */
function react<P extends object>(view: (props: P) => ReactNode, initial: P = {} as P) {
  const el = host();
  let props = initial;
  let root!: Root;
  act(() => {
    root = createRoot(el);
    root.render(view(props));
  });
  cleanups.push(() => act(() => root.unmount()));
  const set = (next: Partial<P>) => {
    props = { ...props, ...next };
    act(() => root.render(view(props)));
  };
  return { el, set };
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function svelte<P extends object>(component: any, initial: P = {} as P) {
  const el = host();
  const props = reactive(initial);
  const instance = mount(component, { target: el, props });
  flushSync();
  cleanups.push(() => unmount(instance));
  const set = (next: Partial<P>) => {
    Object.assign(props, next);
    flushSync();
  };
  return { el, set };
}
const SHELLS = ["react", "svelte"] as const;
const press = (a: Element, init: MouseEventInit = {}) => {
  const e = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
  act(() => void a.dispatchEvent(e));
  flushSync();
  return e;
};

// ── Markdown links an app opens itself ───────────────────────────────────────────────────────────────────────────
interface MarkdownCase {
  text: string;
  inline?: boolean;
  schemes?: string[];
  onOpen?: (href: string) => void;
}
describe.each(SHELLS)("%s Markdown with onOpen", (shell) => {
  const setup = (props: MarkdownCase) =>
    shell === "react"
      ? react(
          (p: MarkdownCase) => (
            <>
              <Markdown {...p} />
              <a href="https://example.com/outside" data-outside="">
                Outside
              </a>
            </>
          ),
          props,
        )
      : svelte(EdgesMarkdown, props);
  const TEXT = "See [run 42](https://example.com/runs/42), [the top](#top) and [tower](tower://run/7).";
  const link = (el: Element, text: string) => [...el.querySelectorAll("a")].find((a) => a.textContent === text)!;

  it("an ordinary click on a link calls onOpen with its target instead of following it", () => {
    const onOpen = vi.fn();
    const { el } = setup({ text: TEXT, onOpen });
    const e = press(link(el, "run 42"));
    expect(e.defaultPrevented).toBe(true);
    expect(onOpen.mock.calls).toEqual([["https://example.com/runs/42"]]);
  });
  it("without onOpen, links are the browser's, as before", () => {
    const { el } = setup({ text: TEXT });
    const a = link(el, "run 42");
    expect(a.getAttribute("target")).toBe("_blank");
    expect(press(a).defaultPrevented).toBe(false);
  });
  it.each([{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { button: 1 }])(
    "a click with %o stays the browser's",
    (init) => {
      const onOpen = vi.fn();
      const { el } = setup({ text: TEXT, onOpen });
      expect(press(link(el, "run 42"), init).defaultPrevented).toBe(false);
      expect(onOpen).not.toHaveBeenCalled();
    },
  );
  it("a click someone already cancelled does not open, and a link inside the page stays the page's", () => {
    const onOpen = vi.fn();
    const { el } = setup({ text: TEXT, onOpen });
    const cancel = (e: Event) => e.preventDefault();
    el.addEventListener("click", cancel, { capture: true });
    press(link(el, "run 42"));
    el.removeEventListener("click", cancel, { capture: true });
    expect(onOpen).not.toHaveBeenCalled();
    expect(press(link(el, "the top")).defaultPrevented).toBe(false);
    expect(onOpen).not.toHaveBeenCalled();
  });
  it("takes only links inside the text: a link of the page beside it is left alone", () => {
    const onOpen = vi.fn();
    const { el } = setup({ text: TEXT, onOpen });
    expect(press(el.querySelector("[data-outside]")!).defaultPrevented).toBe(false);
    expect(onOpen).not.toHaveBeenCalled();
  });
  it("an app's own scheme is opened when listed, with the target as written", () => {
    const onOpen = vi.fn();
    const { el } = setup({ text: TEXT, onOpen, schemes: ["tower"] });
    press(link(el, "tower"));
    expect(onOpen.mock.calls).toEqual([["tower://run/7"]]);
  });
  it("reads the latest onOpen when the click happens, and can lose it", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { el, set } = setup({ text: TEXT, onOpen: first });
    set({ onOpen: second });
    press(link(el, "run 42"));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    set({ onOpen: undefined });
    expect(press(link(el, "run 42")).defaultPrevented).toBe(false);
    expect(second).toHaveBeenCalledTimes(1);
  });
  it("keeps working when the text turns from a block into one line", () => {
    const onOpen = vi.fn();
    const { el, set } = setup({ text: TEXT, onOpen });
    set({ inline: true });
    expect(el.querySelector('[data-part="prose"]')?.tagName).toBe("SPAN");
    press(link(el, "run 42"));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
  it("opens once: a document-level handler that skips cancelled clicks does not open it again", () => {
    const onOpen = vi.fn();
    const { el } = setup({ text: TEXT, onOpen });
    const fallback = vi.fn();
    const atDocument = (e: MouseEvent) => {
      if (!e.defaultPrevented && e.target instanceof Element && e.target.closest("a")) fallback();
    };
    document.addEventListener("click", atDocument);
    cleanups.push(() => document.removeEventListener("click", atDocument));
    press(link(el, "run 42"));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(fallback).not.toHaveBeenCalled();
  });
});

describe.each(SHELLS)("%s Markdown inline", (shell) => {
  it("draws one line in a span, its links and code, and no block", () => {
    const text = "Fix **#42**: `retry` in [the runner](https://example.com/r)\n# not a heading";
    const { el } =
      shell === "react"
        ? react(() => <Markdown text={text} inline className="font-medium" />)
        : svelte(EdgesMarkdown, { text, inline: true });
    const root = el.querySelector('[data-part="prose"]')!;
    expect(root.tagName).toBe("SPAN");
    expect(root.querySelector("p, div, h1, h2, h3, ul, ol, pre, blockquote, table")).toBeNull();
    expect(root.textContent).toBe("Fix #42: retry in the runner # not a heading");
    expect(root.querySelector("a")?.getAttribute("href")).toBe("https://example.com/r");
  });
});

// ── ExternalLink ─────────────────────────────────────────────────────────────────────────────────────────────────
describe.each(SHELLS)("%s ExternalLink with onOpen", (shell) => {
  it("leaves a click that was cancelled before it reached the link, so nothing opens twice", () => {
    const onOpen = vi.fn();
    const props = { href: "https://example.com/runs/42", text: "Run", onOpen };
    const { el } =
      shell === "react"
        ? react(() => (
            <ExternalLink href={props.href} onOpen={onOpen}>
              Run
            </ExternalLink>
          ))
        : svelte(PartsLink, props);
    const cancel = (e: Event) => e.preventDefault();
    el.addEventListener("click", cancel, { capture: true });
    press(el.querySelector("a")!);
    expect(onOpen).not.toHaveBeenCalled();
    el.removeEventListener("click", cancel, { capture: true });
    expect(press(el.querySelector("a")!).defaultPrevented).toBe(true);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

// ── Tabs whose ids change in place ───────────────────────────────────────────────────────────────────────────────
describe.each(SHELLS)("%s Tabs in the same place with other ids", (shell) => {
  it("a second set of tabs where the first stood draws, with no key from the app", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    cleanups.push(() => error.mockRestore());
    const { el, set } =
      shell === "react"
        ? react(
            ({ ids }: { ids: string[] }) => (
              // the same elements at the same places, as two layouts that each render a Tabs there are to React
              <Tabs>
                <TabList label="Layout">
                  <Tab id={ids[0]}>Tab {ids[0]}</Tab>
                  <Tab id={ids[1]}>Tab {ids[1]}</Tab>
                </TabList>
                <TabPanel id={ids[0]}>Panel {ids[0]}</TabPanel>
                <TabPanel id={ids[1]}>Panel {ids[1]}</TabPanel>
              </Tabs>
            ),
            { ids: ["a", "b"] },
          )
        : svelte(EdgesTabs, { ids: ["a", "b"] });
    const tabs = () => [...el.querySelectorAll('[role="tab"]')].map((t) => t.textContent?.trim());
    const panel = () => el.querySelector('[role="tabpanel"]')?.textContent?.trim();
    expect(tabs()).toEqual(["Tab a", "Tab b"]);
    expect(panel()).toBe("Panel a");
    set({ ids: ["c", "d"] });
    expect(tabs()).toEqual(["Tab c", "Tab d"]);
    expect(panel()).toBe("Panel c");
    const d = [...el.querySelectorAll<HTMLElement>('[role="tab"]')][1];
    act(() => d.click());
    flushSync();
    expect(panel()).toBe("Panel d");
  });
});

// ── Meter: one prop names it ─────────────────────────────────────────────────────────────────────────────────────
describe.each(SHELLS)("%s Meter", (shell) => {
  const draw = (props: Record<string, unknown>) =>
    (shell === "react" ? react(() => <Meter value={0.4} {...props} />) : svelte(SvelteMeter, { value: 0.4, ...props }))
      .el;
  const meter = (el: Element) => el.querySelector('[role="meter"]')!;

  it("label with hideLabel names the meter and draws no row above the bar", () => {
    const el = draw({ label: "Yield vs target", hideLabel: true });
    expect(meter(el).getAttribute("aria-label")).toBe("Yield vs target");
    expect(el.textContent).toBe("");
    expect(el.querySelector('[data-part="label"]')).toBeNull();
  });
  it("hideLabel keeps the row for a valueLabel, with the value alone in it", () => {
    const el = draw({ label: "WIP limit", hideLabel: true, valueLabel: "12 / 50" });
    expect(meter(el).getAttribute("aria-label")).toBe("WIP limit");
    expect(el.querySelector('[data-part="label"]')).toBeNull();
    expect(el.querySelector('[data-part="value"]')?.textContent).toBe("12 / 50");
  });
  it("label alone is shown and names the meter", () => {
    const el = draw({ label: "Build" });
    expect(el.querySelector('[data-part="label"]')?.textContent).toBe("Build");
    expect(meter(el).getAttribute("aria-label")).toBe("Build");
  });
});

// ── Callout: a notice ────────────────────────────────────────────────────────────────────────────────────────────
describe.each(SHELLS)("%s Callout without a status", (shell) => {
  it("is a notice: the info icon, a hairline, role status, and no status word", () => {
    const title = "GitHub's hourly limit is used up";
    const detail = "This is the last known state.";
    const el = (
      shell === "react"
        ? react(() => <Callout title={title} detail={detail} />)
        : svelte(SvelteCallout, { title, detail })
    ).el.firstElementChild as HTMLElement;
    expect(el.getAttribute("role")).toBe("status");
    expect(el.className).toContain("border-line");
    expect(el.querySelector('[data-part="title"]')?.textContent).toBe(title);
    expect(el.textContent?.trim()).toBe(title + detail);
    const icon = el.querySelectorAll("svg")[0];
    expect(icon.getAttribute("aria-hidden")).toBe("true");
    expect(icon.querySelector("path")?.getAttribute("d")).toMatch(/^M10\.5 6a4\.5/);
  });
});
