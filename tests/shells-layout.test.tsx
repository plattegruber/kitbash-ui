// @vitest-environment jsdom
// Layout shells, mounted in both frameworks: the same props must give the same DOM facts and the same callbacks.
import { act, createRef, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { DialogSide } from "../src/core/ui/dialog";
import { scrollToEnd } from "../src/core/ui/follow";
import type { FrameSide } from "../src/core/ui/frame";
import type { LogLine } from "../src/core/ui/log-stream";
import { AppFrame } from "../src/react/app-frame";
import { Badge } from "../src/react/badge";
import { Dialog } from "../src/react/dialog";
import { Kbd } from "../src/react/kbd";
import { LogStream } from "../src/react/log-stream";
import { Menu } from "../src/react/menu";
import { Panel } from "../src/react/panel";
import { ScrollFollow } from "../src/react/scroll-follow";
import { Tab, TabList, TabPanel, Tabs } from "../src/react/tabs";
import { Texture } from "../src/react/texture";
import SvelteLogStream from "../src/svelte/LogStream.svelte";
import SvelteMenu from "../src/svelte/Menu.svelte";
import LayoutChips from "./fixtures/LayoutChips.svelte";
import LayoutDialog from "./fixtures/LayoutDialog.svelte";
import LayoutFollow from "./fixtures/LayoutFollow.svelte";
import LayoutFrame from "./fixtures/LayoutFrame.svelte";
import LayoutPanel from "./fixtures/LayoutPanel.svelte";
import LayoutTabs from "./fixtures/LayoutTabs.svelte";
import ScrollFollowSpread from "./fixtures/ScrollFollowSpread.svelte";
import LayoutTabsBound from "./fixtures/LayoutTabsBound.svelte";
import LayoutTabsGuarded from "./fixtures/LayoutTabsGuarded.svelte";
import { reactive } from "./fixtures/props.svelte";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no modal dialogs: the two methods the shells call, reduced to the attribute they set.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

const cleanups: (() => void)[] = [];
const cleanup = () => cleanups.splice(0).forEach((fn) => fn());
afterEach(() => {
  cleanup();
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
/** A user action, flushed through whichever framework is listening. */
const user = (action: () => void) => {
  act(action);
  flushSync();
};
const click = (el: Element | null | undefined) => user(() => (el as HTMLElement).click());
const key = (el: Element, k: string) =>
  user(() => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })));
/** Mutation observers report in a microtask; a timer turn is safely after it. */
const settle = () => act(() => new Promise<void>((r) => setTimeout(r)));
const classes = (el: Element | null | undefined) => (el?.getAttribute("class") ?? "").split(/\s+/);
const SHELLS = ["react", "svelte"] as const;

// ── Panel ────────────────────────────────────────────────────────────────────────────────────────────────────────
interface PanelCase {
  title?: string;
  /** The title as markup: React `<b>`, Svelte a snippet. */
  rich?: boolean;
  code?: string;
  actions?: boolean;
  footer?: boolean;
  fill?: boolean;
  scroll?: boolean;
  flush?: boolean;
  level?: 2 | 3 | 4 | 5;
  id?: string;
  "aria-label"?: string;
  "data-run"?: string;
  class?: string;
}
describe.each(SHELLS)("%s Panel", (shell) => {
  const panel = (props: PanelCase = {}) => {
    const { actions, footer, rich, class: className, ...rest } = props;
    const { el } =
      shell === "react"
        ? react(() => (
            <Panel
              {...rest}
              title={rich ? <b>Runs</b> : rest.title}
              className={className}
              actions={actions ? <button>Rerun</button> : undefined}
              footer={footer ? <span>3 of 12</span> : undefined}
            >
              <p>Body</p>
            </Panel>
          ))
        : svelte(LayoutPanel, props);
    const section = el.querySelector("section")!;
    return {
      section,
      header: section.querySelector("header"),
      heading: section.querySelector("h2, h3, h4, h5"),
      code: section.querySelector('[data-part="code"]'),
      body: section.querySelector<HTMLElement>('[data-part="body"]')!,
      footer: section.querySelector("footer"),
    };
  };

  it("title only: a header with the heading and nothing else", () => {
    const { header, heading, code } = panel({ title: "Runs" });
    expect(header?.getAttribute("data-part")).toBe("header");
    expect(heading?.tagName).toBe("H3");
    expect(heading?.getAttribute("data-part")).toBe("title");
    expect(heading?.textContent).toBe("Runs");
    expect(code).toBeNull();
    expect(header?.querySelector("button")).toBeNull();
    expect(header?.children).toHaveLength(1);
  });
  it("a title can be markup in both shells", () => {
    const { heading } = panel({ rich: true });
    expect(heading?.querySelector("b")?.textContent).toBe("Runs");
    expect(heading?.textContent).toBe("Runs");
  });
  it("actions only: the header holds the actions and no empty heading", () => {
    const { header, heading } = panel({ actions: true });
    expect(header?.querySelector('[data-part="actions"] button')?.textContent).toBe("Rerun");
    expect(heading).toBeNull();
    expect(header?.children).toHaveLength(1);
  });
  it("code only: the code is shown, where it used to be dropped", () => {
    const { header, heading, code } = panel({ code: "A-02" });
    expect(code?.textContent).toBe("A-02");
    expect(header?.contains(code)).toBe(true);
    expect(heading).toBeNull();
  });
  it("none of them: no header at all", () => {
    const { header, body } = panel();
    expect(header).toBeNull();
    expect(body.textContent?.trim()).toBe("Body");
  });
  it("all three sit in one header in reading order, at the heading level asked for", () => {
    const { header, heading } = panel({ code: "A-02", title: "Runs", actions: true, level: 2 });
    expect(heading?.tagName).toBe("H2");
    expect([...header!.children].map((c) => c.textContent?.trim())).toEqual(["A-02", "Runs", "Rerun"]);
  });
  it("footer: a footer part under the body, only when given", () => {
    expect(panel({ title: "Runs" }).footer).toBeNull();
    const { footer, body } = panel({ title: "Runs", footer: true });
    expect(footer?.getAttribute("data-part")).toBe("footer");
    expect(footer?.textContent).toBe("3 of 12");
    expect(body.nextElementSibling).toBe(footer);
    expect(classes(footer)).toContain("border-t");
    // in a panel stretched by its grid row the footer stays on the bottom edge
    expect(classes(body)).toContain("flex-1");
    expect(classes(panel({ title: "Runs" }).body)).not.toContain("flex-1");
  });
  it("forwards native attributes to the section and merges the class", () => {
    const { section } = panel({ id: "runs", "aria-label": "Recent runs", "data-run": "42", class: "h-64" });
    expect(section.id).toBe("runs");
    expect(section.getAttribute("aria-label")).toBe("Recent runs");
    expect(section.dataset.run).toBe("42");
    expect(classes(section)).toEqual(expect.arrayContaining(["h-64", "border-line", "bg-surface"]));
  });
  it("fill stretches the body; scroll also makes it a keyboard-reachable scroller", () => {
    const plain = panel();
    expect(classes(plain.section)).not.toContain("flex");
    expect(plain.body.hasAttribute("tabindex")).toBe(false);

    const fill = panel({ fill: true });
    expect(classes(fill.section)).toContain("flex-col");
    expect(classes(fill.body)).toContain("flex-1");
    expect(fill.body.hasAttribute("tabindex")).toBe(false);

    const scroll = panel({ scroll: true, flush: true });
    expect(classes(scroll.body)).toEqual(expect.arrayContaining(["flex-1", "overflow-y-auto"]));
    expect(classes(scroll.body)).not.toContain("p-3.5");
    expect(scroll.body.tabIndex).toBe(0);
  });
});

// ── Dialog ───────────────────────────────────────────────────────────────────────────────────────────────────────
interface DialogCase {
  open?: boolean;
  side?: DialogSide;
  footer?: boolean;
  onClose?: () => void;
  class?: string;
}
describe.each(SHELLS)("%s Dialog", (shell) => {
  const dialog = (initial: DialogCase = {}) => {
    const { el, set } =
      shell === "react"
        ? react(
            ({ open = false, side, footer, onClose = () => {}, class: className }: DialogCase) => (
              <Dialog
                open={open}
                onClose={onClose}
                title="Sessions"
                side={side}
                className={className}
                footer={footer ? <button>Confirm</button> : undefined}
              >
                <p>Content</p>
              </Dialog>
            ),
            initial,
          )
        : svelte(LayoutDialog, initial);
    return { node: el.querySelector("dialog")!, set };
  };

  it("is centred by default", () => {
    const { node } = dialog();
    expect(classes(node)).toEqual(expect.arrayContaining(["m-auto", "max-h-[calc(100dvh-2rem)]"]));
    expect(classes(node)).not.toContain("h-dvh");
  });
  it("side right is a full-height sheet, side bottom a sheet on the bottom edge", () => {
    const right = classes(dialog({ side: "right" }).node);
    expect(right).toEqual(expect.arrayContaining(["h-dvh", "ml-auto", "sm:border-l"]));
    expect(right).not.toContain("m-auto");
    const bottom = classes(dialog({ side: "bottom" }).node);
    expect(bottom).toEqual(expect.arrayContaining(["mt-auto", "mb-0", "pb-[env(safe-area-inset-bottom)]"]));
    expect(bottom).not.toContain("h-dvh");
  });
  it("side can change while mounted, and a class still wins over the recipe", () => {
    const { node, set } = dialog({ side: "right", class: "sm:w-80" });
    expect(classes(node)).toContain("sm:w-80");
    expect(classes(node).filter((c) => c.startsWith("sm:w-"))).toEqual(["sm:w-80"]);
    set({ side: "center" });
    expect(classes(node)).toContain("m-auto");
    expect(classes(node)).not.toContain("h-dvh");
  });
  it("lays out as header, scrolling body, footer on every side, and opens and closes with the prop", () => {
    for (const side of ["center", "right", "bottom"] as const) {
      const { node, set } = dialog({ side, footer: true });
      expect([...node.children].map((c) => c.tagName)).toEqual(["HEADER", "DIV", "FOOTER"]);
      expect([...node.children].map((c) => c.getAttribute("data-part"))).toEqual(["header", "body", "footer"]);
      const body = node.querySelector('[data-part="body"]');
      expect(classes(body)).toEqual(expect.arrayContaining(["min-h-0", "overflow-y-auto"]));
      expect(node.getAttribute("aria-labelledby")).toBe(node.querySelector("h2")!.id);
      expect(node.hasAttribute("open")).toBe(false);
      set({ open: true });
      expect(node.hasAttribute("open")).toBe(true);
      set({ open: false });
      expect(node.hasAttribute("open")).toBe(false);
    }
  });
  it("the close button asks the app to close it", () => {
    const onClose = vi.fn();
    const { node } = dialog({ open: true, side: "right", onClose });
    click(node.querySelector('button[aria-label="Close"]'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

// ── Tabs ─────────────────────────────────────────────────────────────────────────────────────────────────────────
interface TabsCase {
  selected?: string;
  defaultSelected?: string;
  onChange?: (id: string) => void;
  disabled?: string[];
}
const IDS = ["a", "b", "c"];
const ReactTabs = ({ disabled = [], ...props }: TabsCase) => (
  <Tabs {...props}>
    <TabList label="Fixture" data-testid="list">
      {IDS.map((id) => (
        <Tab
          key={id}
          id={id}
          disabled={disabled.includes(id)}
          data-kind="tab"
          aria-label={id === "c" ? "Third" : undefined}
        >
          Tab {id}
        </Tab>
      ))}
    </TabList>
    {IDS.map((id) => (
      <TabPanel key={id} id={id} data-kind="panel">
        Panel {id}
      </TabPanel>
    ))}
  </Tabs>
);
/** The usual controlled wiring in React: the app holds the id and gives it back. */
function ReactTabsBound({ onChange }: { onChange: (id: string) => void }) {
  const [selected, setSelected] = useState("b");
  return (
    <>
      <Tabs
        selected={selected}
        onChange={(id) => {
          setSelected(id);
          onChange(id);
        }}
      >
        <TabList label="Fixture">
          <Tab id="a">Tab a</Tab>
          <Tab id="b">Tab b</Tab>
        </TabList>
        <TabPanel id="a">Panel a</TabPanel>
        <TabPanel id="b">Panel b</TabPanel>
      </Tabs>
      <output>{selected}</output>
    </>
  );
}
/** An app that may refuse a change: in React by not storing the id, in Svelte with a function binding. */
function ReactTabsGuarded({ onChange, allow = true }: { onChange: (id: string) => void; allow?: boolean }) {
  const [selected, setSelected] = useState("a");
  return (
    <Tabs
      selected={selected}
      onChange={(id) => {
        onChange(id);
        if (allow) setSelected(id);
      }}
    >
      <TabList label="Fixture">
        <Tab id="a">Tab a</Tab>
        <Tab id="b">Tab b</Tab>
      </TabList>
      <TabPanel id="a">Panel a</TabPanel>
      <TabPanel id="b">Panel b</TabPanel>
    </Tabs>
  );
}
describe.each(SHELLS)("%s Tabs: one API", (shell) => {
  const tabs = (initial: TabsCase = {}) => {
    const { el, set } =
      shell === "react" ? react((p: TabsCase) => <ReactTabs {...p} />, initial) : svelte(LayoutTabs, initial);
    const all = () => [...el.querySelectorAll<HTMLElement>('[role="tab"]')];
    return {
      el,
      set,
      tab: (id: string) => all()[IDS.indexOf(id)],
      current: () =>
        all()
          .find((t) => t.getAttribute("aria-selected") === "true")
          ?.textContent?.trim(),
      panel: () => el.querySelector('[role="tabpanel"]')?.textContent?.trim(),
    };
  };

  it("TabList label names the list, and other attributes pass through", () => {
    const list = tabs().el.querySelector('[role="tablist"]')!;
    expect(list.getAttribute("aria-label")).toBe("Fixture");
    expect(list.getAttribute("data-testid")).toBe("list");
  });
  it("defaultSelected chooses the starting tab without reporting a change", () => {
    const onChange = vi.fn();
    const t = tabs({ defaultSelected: "b", onChange });
    expect(t.current()).toBe("Tab b");
    expect(t.panel()).toBe("Panel b");
    expect(onChange).not.toHaveBeenCalled();
  });
  it("with nothing chosen it starts on the first tab and tells the app which one that is", () => {
    const onChange = vi.fn();
    const t = tabs({ onChange });
    expect(t.panel()).toBe("Panel a");
    expect(onChange.mock.calls).toEqual([["a"]]);
  });
  it("uncontrolled: a click moves on and reports the id once; clicking the current tab reports nothing", () => {
    const onChange = vi.fn();
    const t = tabs({ defaultSelected: "a", onChange });
    click(t.tab("c"));
    expect(t.panel()).toBe("Panel c");
    expect(onChange.mock.calls).toEqual([["c"]]);
    click(t.tab("c"));
    expect(onChange).toHaveBeenCalledTimes(1);
  });
  it("arrow keys report through the same callback", () => {
    const onChange = vi.fn();
    const t = tabs({ defaultSelected: "b", onChange });
    user(() => t.tab("b").focus());
    key(t.tab("b"), "ArrowRight");
    expect(t.panel()).toBe("Panel c");
    expect(document.activeElement).toBe(t.tab("c"));
    expect(onChange.mock.calls).toEqual([["c"]]);
  });
  it("selected: the app chooses the tab, and changing the prop is not reported back as a change", () => {
    const onChange = vi.fn();
    const t = tabs({ selected: "c", onChange });
    expect(t.panel()).toBe("Panel c");
    t.set({ selected: "b" });
    expect(t.current()).toBe("Tab b");
    expect(t.panel()).toBe("Panel b");
    expect(onChange).not.toHaveBeenCalled();
  });
  it("controlled round trip: onChange carries the id the app stores and hands back", () => {
    const onChange = vi.fn();
    const { el } =
      shell === "react" ? react(() => <ReactTabsBound onChange={onChange} />) : svelte(LayoutTabsBound, { onChange });
    const [a] = el.querySelectorAll<HTMLElement>('[role="tab"]');
    expect(el.querySelector('[role="tabpanel"]')?.textContent?.trim()).toBe("Panel b");
    click(a);
    expect(onChange.mock.calls).toEqual([["a"]]);
    expect(el.querySelector("output")?.textContent).toBe("a");
    expect(el.querySelector('[role="tabpanel"]')?.textContent?.trim()).toBe("Panel a");
  });
  it("the app has the final say: a change it refuses is asked for but not shown", () => {
    const onChange = vi.fn();
    const { el, set } =
      shell === "react"
        ? react((p: { allow?: boolean }) => <ReactTabsGuarded onChange={onChange} {...p} />, { allow: false })
        : svelte(LayoutTabsGuarded, { onChange, allow: false });
    const [a, b] = el.querySelectorAll<HTMLElement>('[role="tab"]');
    const panel = () => el.querySelector('[role="tabpanel"]')?.textContent?.trim();
    click(b);
    expect(onChange.mock.calls).toEqual([["b"]]);
    expect(panel()).toBe("Panel a");
    expect(a.getAttribute("aria-selected")).toBe("true");
    expect(b.getAttribute("aria-selected")).toBe("false");
    set({ allow: true });
    click(b);
    expect(panel()).toBe("Panel b");
    expect(b.getAttribute("aria-selected")).toBe("true");
  });
  it("Tab and TabPanel pass other attributes on: a name for an icon-only tab, data attributes", () => {
    const t = tabs({ defaultSelected: "c" });
    expect(IDS.map((id) => t.tab(id).dataset.kind)).toEqual(["tab", "tab", "tab"]);
    expect(t.tab("c").getAttribute("aria-label")).toBe("Third");
    expect(t.tab("a").hasAttribute("aria-label")).toBe(false);
    const panel = t.el.querySelector<HTMLElement>('[role="tabpanel"]')!;
    expect(panel.dataset.kind).toBe("panel");
    // what the tabs set themselves is not up for grabs
    expect(t.tab("c").getAttribute("role")).toBe("tab");
    expect(t.tab("c").getAttribute("aria-controls")).toBe(panel.id);
    expect(panel.getAttribute("aria-labelledby")).toBe(t.tab("c").id);
  });
  it("disabled: the tab is exposed as disabled, cannot be chosen, and arrow keys step over it", () => {
    const onChange = vi.fn();
    const t = tabs({ defaultSelected: "a", disabled: ["b"], onChange });
    expect(t.tab("b").matches(':disabled, [aria-disabled="true"]')).toBe(true);
    expect(t.tab("a").matches(':disabled, [aria-disabled="true"]')).toBe(false);
    click(t.tab("b"));
    expect(t.panel()).toBe("Panel a");
    expect(onChange).not.toHaveBeenCalled();
    user(() => t.tab("a").focus());
    key(t.tab("a"), "ArrowRight");
    expect(t.panel()).toBe("Panel c");
    expect(onChange.mock.calls).toEqual([["c"]]);
  });
});

describe("react Tabs: React Aria's own props", () => {
  it("still pass through next to the Kitbash names, and both callbacks hear a change", () => {
    const onSelectionChange = vi.fn();
    const onChange = vi.fn();
    const { el } = react(() => (
      <Tabs defaultSelectedKey="b" onSelectionChange={onSelectionChange} onChange={onChange} orientation="vertical">
        <TabList aria-label="Old name">
          <Tab id="a">Tab a</Tab>
          <Tab id="b" isDisabled={false}>
            Tab b
          </Tab>
          <Tab id="c" isDisabled>
            Tab c
          </Tab>
        </TabList>
        <TabPanel id="a">Panel a</TabPanel>
        <TabPanel id="b">Panel b</TabPanel>
        <TabPanel id="c">Panel c</TabPanel>
      </Tabs>
    ));
    const [a, b, c] = el.querySelectorAll<HTMLElement>('[role="tab"]');
    expect(el.querySelector('[role="tablist"]')?.getAttribute("aria-label")).toBe("Old name");
    expect(el.querySelector('[role="tablist"]')?.getAttribute("aria-orientation")).toBe("vertical");
    expect(el.querySelector('[role="tabpanel"]')?.textContent).toBe("Panel b");
    expect(c.getAttribute("aria-disabled")).toBe("true");
    click(b); // already current: not a change, whichever name chose it
    expect(onChange).not.toHaveBeenCalled();
    onSelectionChange.mockClear();
    click(a);
    expect(onSelectionChange.mock.calls).toEqual([["a"]]);
    expect(onChange.mock.calls).toEqual([["a"]]);
  });
});

// ── ScrollFollow and LogStream ───────────────────────────────────────────────────────────────────────────────────
/** Give a mounted scroller the layout jsdom lacks: 100 px tall, with content as tall as `grow` has made it. */
function layout(el: HTMLElement, content = 400) {
  let height = content;
  let top = 0;
  Object.defineProperties(el, {
    clientHeight: { get: () => 100, configurable: true },
    scrollHeight: { get: () => height, configurable: true },
    scrollTop: {
      get: () => top,
      set: (v: number) => (top = Math.max(0, Math.min(v, height - 100))),
      configurable: true,
    },
  });
  return {
    grow: (by: number) => (height += by),
    readerScrollsTo: (to: number) => {
      el.scrollTop = to;
      user(() => el.dispatchEvent(new Event("scroll")));
    },
  };
}
interface FollowCase {
  messages?: string[];
  label?: string;
  onPinnedChange?: (pinned: boolean) => void;
  threshold?: number;
  onElement?: (el: HTMLDivElement | null | undefined) => void;
}
describe.each(SHELLS)("%s ScrollFollow", (shell) => {
  const follow = (initial: FollowCase = {}) => {
    const { el, set } =
      shell === "react"
        ? react(
            ({ messages = [], label, onPinnedChange, threshold, onElement }: FollowCase) => (
              <ScrollFollow
                label={label}
                onPinnedChange={onPinnedChange}
                threshold={threshold}
                ref={onElement}
                className="h-40"
                id="transcript"
                data-kind="feed"
              >
                {messages.map((m, i) => (
                  <p key={i}>{m}</p>
                ))}
              </ScrollFollow>
            ),
            initial,
          )
        : svelte(LayoutFollow, initial);
    const node = el.firstElementChild as HTMLDivElement;
    return { node, set, ...layout(node) };
  };

  it("renders a focusable vertical scroller and forwards native attributes", () => {
    const { node } = follow({ messages: ["one"] });
    expect(node.id).toBe("transcript");
    expect(node.dataset.kind).toBe("feed");
    expect(node.tabIndex).toBe(0);
    expect(classes(node)).toEqual(expect.arrayContaining(["overflow-y-auto", "min-h-0", "h-40"]));
    expect(node.textContent).toBe("one");
    expect(node.hasAttribute("role")).toBe(false);
  });
  it("label makes it a named region", () => {
    const { node } = follow({ label: "Conversation" });
    expect(node.getAttribute("role")).toBe("region");
    expect(node.getAttribute("aria-label")).toBe("Conversation");
  });
  it("follows messages as they are added while the reader is at the end", async () => {
    const f = follow({ messages: ["one"] });
    scrollToEnd(f.node);
    expect(f.node.scrollTop).toBe(300);
    f.grow(50);
    f.set({ messages: ["one", "two"] });
    await settle();
    expect(f.node.scrollTop).toBe(350);
  });
  it("follows a message that grows in place (streamed text), without a new child", async () => {
    const f = follow({ messages: ["Thinking"] });
    scrollToEnd(f.node);
    f.grow(70);
    f.set({ messages: ["Thinking about it for a good while"] });
    await settle();
    expect(f.node.children).toHaveLength(1);
    expect(f.node.scrollTop).toBe(370);
  });
  it("reports when the reader leaves the end and comes back, and does not drag them down in between", async () => {
    const onPinnedChange = vi.fn();
    const f = follow({ messages: ["one"], onPinnedChange });
    scrollToEnd(f.node);
    f.readerScrollsTo(40);
    expect(onPinnedChange.mock.calls).toEqual([[false]]);
    f.grow(50);
    f.set({ messages: ["one", "two"] });
    await settle();
    expect(f.node.scrollTop).toBe(40);
    scrollToEnd(f.node);
    expect(onPinnedChange.mock.calls).toEqual([[false], [true]]);
    expect(f.node.scrollTop).toBe(350);
  });
  it("hands out its element, for scrollToEnd", () => {
    const onElement = vi.fn();
    const { node } = follow({ onElement });
    expect(onElement).toHaveBeenLastCalledWith(node);
  });
  it("a new callback or threshold takes over without sending a reader who scrolled up back to the end", () => {
    const before = vi.fn();
    const after = vi.fn();
    const f = follow({ messages: ["one"], onPinnedChange: before, threshold: 24 });
    scrollToEnd(f.node);
    f.readerScrollsTo(100);
    expect(before.mock.calls).toEqual([[false]]);
    f.set({ onPinnedChange: after, threshold: 150 });
    expect(f.node.scrollTop).toBe(100);
    f.readerScrollsTo(160); // 140 px short: the end by the new threshold, not by the old one
    expect(after.mock.calls).toEqual([[true]]);
    expect(before).toHaveBeenCalledTimes(1);
  });
  it("stops following and reporting once unmounted", async () => {
    const onPinnedChange = vi.fn();
    const f = follow({ messages: ["one"], onPinnedChange });
    scrollToEnd(f.node);
    const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");
    cleanup();
    expect(disconnect).toHaveBeenCalled();
    disconnect.mockRestore();
    f.node.scrollTop = 0;
    f.node.dispatchEvent(new Event("scroll"));
    f.grow(50);
    f.node.append(document.createElement("p"));
    await settle();
    expect(f.node.scrollTop).toBe(0);
    expect(onPinnedChange).not.toHaveBeenCalled();
  });
});

describe("svelte ScrollFollow under a parent that spreads its props", () => {
  it("is attached once and keeps working when the parent's props change (the unbound element is taken back)", () => {
    const errors: unknown[] = [];
    const onError = (event: ErrorEvent) => errors.push(event.error ?? event.message);
    window.addEventListener("error", onError);
    const el = document.body.appendChild(document.createElement("div"));
    const host = mount(ScrollFollowSpread, { target: el }) as {
      set(next: { label?: string; threshold?: number }): void;
    };
    flushSync();
    const node = el.firstElementChild as HTMLElement;
    const added = vi.spyOn(node, "addEventListener");
    const set = (next: { label?: string; threshold?: number }) => {
      host.set(next);
      flushSync();
    };
    expect(() => set({ label: "Log, again" })).not.toThrow();
    expect(() => set({ threshold: 20 })).not.toThrow();
    expect(node.getAttribute("aria-label")).toBe("Log, again");
    // attaching again would pull a reader who had scrolled up back to the end
    expect(added).not.toHaveBeenCalled();
    expect(errors).toEqual([]);
    window.removeEventListener("error", onError);
    void unmount(host);
    el.remove();
  });
});

describe("react ScrollFollow ref", () => {
  it("fills an object ref as well as calling a function ref, and empties it on unmount", () => {
    const ref = createRef<HTMLDivElement>();
    const { el } = react(() => <ScrollFollow ref={ref}>one</ScrollFollow>);
    expect(ref.current).toBe(el.firstElementChild);
    cleanup();
    expect(ref.current).toBeNull();
  });
});

describe.each(SHELLS)("%s LogStream", (shell) => {
  const line = (id: number): LogLine => ({ id, text: `line ${id}` });
  const log = (initial: { lines: LogLine[]; live?: boolean }) => {
    const { el, set } =
      shell === "react"
        ? react((p: { lines: LogLine[]; live?: boolean }) => <LogStream {...p} className="h-40" />, initial)
        : svelte(SvelteLogStream, { ...initial, class: "h-40" });
    const node = el.querySelector<HTMLElement>('[role="log"]')!;
    return { node, set, ...layout(node) };
  };

  it("is still a polite, focusable log", () => {
    const { node } = log({ lines: [line(1)] });
    expect(node.getAttribute("aria-live")).toBe("polite");
    expect(node.tabIndex).toBe(0);
    expect(node.children).toHaveLength(1);
  });
  it("still follows new lines while the reader is at the bottom", async () => {
    const l = log({ lines: [line(1)] });
    scrollToEnd(l.node);
    l.grow(20);
    l.set({ lines: [line(1), line(2)] });
    await settle();
    expect(l.node.children).toHaveLength(2);
    expect(l.node.scrollTop).toBe(320);
  });
  it("leaves a reader who scrolled up where they are, and picks up again at the bottom", async () => {
    const l = log({ lines: [line(1)] });
    scrollToEnd(l.node);
    l.readerScrollsTo(100);
    l.grow(20);
    l.set({ lines: [line(1), line(2)] });
    await settle();
    expect(l.node.scrollTop).toBe(100);
    l.readerScrollsTo(320);
    l.grow(20);
    l.set({ lines: [line(1), line(2), line(3)] });
    await settle();
    expect(l.node.scrollTop).toBe(340);
  });
  it("now also follows a last line that grows, which changes no line count", async () => {
    const l = log({ lines: [line(1)], live: true });
    scrollToEnd(l.node);
    l.grow(40);
    l.set({ lines: [{ id: 1, text: "line 1, and a great deal more output than before" }] });
    await settle();
    expect(l.node.scrollTop).toBe(340);
  });
});

// ── AppFrame ─────────────────────────────────────────────────────────────────────────────────────────────────────
interface FrameCase {
  bar?: boolean;
  aside?: boolean;
  dock?: boolean;
  side?: FrameSide;
  scroll?: boolean;
  landmarks?: boolean;
  class?: string;
}
describe.each(SHELLS)("%s AppFrame", (shell) => {
  const frame = (props: FrameCase = {}) => {
    const { bar, aside, dock, class: className, ...rest } = props;
    const { el } =
      shell === "react"
        ? react(() => (
            <AppFrame
              id="app"
              className={className}
              bar={bar ? <span>Line 1</span> : undefined}
              aside={aside ? <nav aria-label="Sessions">Sessions</nav> : undefined}
              dock={dock ? <textarea aria-label="Message" /> : undefined}
              {...rest}
            >
              <p>Transcript</p>
            </AppFrame>
          ))
        : svelte(LayoutFrame, props);
    const root = el.firstElementChild as HTMLElement;
    const part = (name: string) => root.querySelector<HTMLElement>(`[data-part="${name}"]`);
    return { root, part };
  };

  it("with only children: a full-height root whose content region scrolls and can take focus", () => {
    const { root, part } = frame();
    expect(root.id).toBe("app");
    expect(classes(root)).toEqual(expect.arrayContaining(["h-dvh", "flex-col"]));
    expect(part("bar")).toBeNull();
    expect(part("aside")).toBeNull();
    expect(part("dock")).toBeNull();
    const content = part("content")!;
    expect(content.textContent?.trim()).toBe("Transcript");
    expect(classes(content)).toContain("overflow-y-auto");
    expect(content.tabIndex).toBe(0);
  });
  it("bar, aside and dock appear in their regions: bar above, dock after the content inside main", () => {
    const { root, part } = frame({ bar: true, aside: true, dock: true });
    expect(part("bar")?.tagName).toBe("HEADER");
    expect(part("bar")?.textContent).toBe("Line 1");
    expect(root.firstElementChild).toBe(part("bar"));
    expect(part("aside")?.tagName).toBe("ASIDE");
    expect(part("aside")?.querySelector("nav")).not.toBeNull();
    const main = part("main")!;
    expect(main.tagName).toBe("MAIN");
    expect([...main.children]).toEqual([part("content"), part("dock")]);
    expect(part("dock")?.querySelector("textarea")).not.toBeNull();
    expect(part("aside")?.parentElement).toBe(main.parentElement);
  });
  it("scroll false: the content region no longer scrolls or takes focus, it is a cell for the child to fill", () => {
    const content = frame({ scroll: false, dock: true }).part("content")!;
    expect(classes(content)).not.toContain("overflow-y-auto");
    expect(classes(content)).toEqual(expect.arrayContaining(["grid", "min-h-0", "flex-1"]));
    expect(content.hasAttribute("tabindex")).toBe(false);
  });
  it("landmarks false: the same parts without main and aside elements, for a frame inside another page", () => {
    const { root, part } = frame({ bar: true, aside: true, landmarks: false, class: "h-96" });
    expect(root.querySelector("main, aside, header")).toBeNull();
    expect(part("main")?.tagName).toBe("DIV");
    expect(part("aside")?.tagName).toBe("DIV");
    expect(part("bar")?.tagName).toBe("DIV");
    expect(part("bar")?.textContent?.trim()).toBe("Line 1");
    expect(classes(root)).toContain("h-96");
    expect(classes(root)).not.toContain("h-dvh");
  });
  it("side right puts the aside after the content with its rule on the left", () => {
    expect(classes(frame({ aside: true }).part("aside"))).toContain("border-r");
    const right = classes(frame({ aside: true, side: "right" }).part("aside"));
    expect(right).toEqual(expect.arrayContaining(["order-last", "border-l"]));
  });
});

// ── Small shells that now forward native attributes in Svelte as they do in React ───────────────────────────────
describe.each(SHELLS)("%s Badge, Kbd and Texture", (shell) => {
  it("forward native attributes and events to their element, keeping their own classes", () => {
    const onclick = vi.fn();
    const { el } =
      shell === "react"
        ? react(() => (
            <>
              <Badge id="badge" title="Model" data-kind="model" tone="info" onClick={onclick}>
                opus
              </Badge>
              <Kbd id="kbd" aria-label="Enter" className="ml-2">
                ↵
              </Kbd>
              <Texture id="texture" kind="dots" data-swatch="waiting" className="h-4" />
            </>
          ))
        : svelte(LayoutChips, { onclick });
    const badge = el.querySelector<HTMLElement>("#badge")!;
    expect(badge.tagName).toBe("SPAN");
    expect(badge.title).toBe("Model");
    expect(badge.dataset.kind).toBe("model");
    expect(classes(badge)).toEqual(expect.arrayContaining(["label", "text-info"]));
    expect(badge.textContent?.trim()).toBe("opus");
    click(badge);
    expect(onclick).toHaveBeenCalledTimes(1);

    const kbd = el.querySelector<HTMLElement>("#kbd")!;
    expect(kbd.tagName).toBe("KBD");
    expect(kbd.getAttribute("aria-label")).toBe("Enter");
    expect(classes(kbd)).toContain("ml-2");
    expect(kbd.textContent).toBe("↵");

    const texture = el.querySelector<HTMLElement>("#texture")!;
    expect(texture.dataset.swatch).toBe("waiting");
    expect(texture.getAttribute("aria-hidden")).toBe("true");
    expect(classes(texture)).toEqual(expect.arrayContaining(["tx-dots", "h-4"]));
  });
});

// ── Menu: the new item kinds reach the DOM through both renderers ───────────────────────────────────────────────
describe.each(SHELLS)("%s Menu with choices", (shell) => {
  const items = [
    { id: "ask", label: "Ask first", checked: false },
    { id: "auto", label: "Auto", checked: true },
    { id: "docs", label: "Read the docs", separator: true },
  ];
  it("opens upward, marks the current choice and reports a pick", () => {
    const onSelect = vi.fn();
    const { el } =
      shell === "react"
        ? react(() => <Menu label="Mode" items={items} side="top" onSelect={onSelect} />)
        : svelte(SvelteMenu, { label: "Mode", items, side: "top", onSelect });
    const list = el.querySelector('[role="menu"]')!;
    expect(classes(list)).toContain("bottom-full");
    expect([...list.children].map((c) => `${c.getAttribute("role")}:${c.getAttribute("aria-checked")}`)).toEqual([
      "menuitemradio:false",
      "menuitemradio:true",
      "separator:null",
      "menuitem:null",
    ]);
    expect(list.querySelectorAll('[aria-checked="true"] path')).toHaveLength(1);
    expect(list.querySelectorAll('[aria-checked="false"] path')).toHaveLength(0);
    click(el.querySelector("[data-menu-trigger]"));
    click(list.querySelector('[data-id="ask"]'));
    expect(onSelect.mock.calls).toEqual([["ask"]]);
  });
});
