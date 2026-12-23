// @vitest-environment jsdom
// Panes, Collapsible, AttentionCard, ExternalLink, StatRow and Input suggestions, mounted in both frameworks: the same
// props must give the same DOM facts and the same callbacks.
import { act, type CSSProperties, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Status } from "../src/core/status";
import type { AttentionLead } from "../src/core/ui/attention-card";
import { AttentionCard } from "../src/react/attention-card";
import { Collapsible } from "../src/react/collapsible";
import { ExternalLink } from "../src/react/external-link";
import { Field } from "../src/react/field";
import { Input } from "../src/react/input";
import { Pane, Panes } from "../src/react/panes";
import { Stat } from "../src/react/stat";
import { StatRow } from "../src/react/stat-row";
import PartsAttention from "./fixtures/PartsAttention.svelte";
import PartsCollapsible from "./fixtures/PartsCollapsible.svelte";
import PartsCollapsibleBound from "./fixtures/PartsCollapsibleBound.svelte";
import PartsInput from "./fixtures/PartsInput.svelte";
import PartsLink from "./fixtures/PartsLink.svelte";
import PartsPanes from "./fixtures/PartsPanes.svelte";
import PartsStat from "./fixtures/PartsStat.svelte";
import PartsStatRow from "./fixtures/PartsStatRow.svelte";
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
const user = (action: () => void) => {
  act(action);
  flushSync();
};
const click = (el: Element | null | undefined) => user(() => (el as HTMLElement).click());
const SHELLS = ["react", "svelte"] as const;

// ── Collapsible ──────────────────────────────────────────────────────────────────────────────────────────────────
interface CollapsibleCase {
  body?: boolean;
  detail?: string;
  onAct?: () => void;
  open?: boolean;
  defaultOpen?: boolean;
  level?: 2 | 3 | 4 | 5;
  onOpenChange?: (open: boolean) => void;
  id?: string;
  class?: string;
}
describe.each(SHELLS)("%s Collapsible", (shell) => {
  const setup = (props: CollapsibleCase = {}) => {
    const mounted =
      shell === "react"
        ? react((p: CollapsibleCase) => {
            const { body: hasBody = true, onAct: act, class: cls, ...own } = p;
            return (
              <Collapsible
                {...own}
                className={cls}
                title="Split the dispatcher"
                actions={
                  <button type="button" onClick={act}>
                    Chat about this
                  </button>
                }
              >
                {hasBody ? <p>Steps</p> : undefined}
              </Collapsible>
            );
          }, props)
        : svelte(PartsCollapsible, props);
    const root = mounted.el.firstElementChild as HTMLElement;
    const parts = () => ({
      toggle: root.querySelector<HTMLButtonElement>("button[aria-expanded]"),
      body: root.querySelector<HTMLElement>('[data-part="body"]'),
      heading: root.querySelector("h2, h3, h4, h5"),
      action: [...root.querySelectorAll("button")].find((b) => b.textContent === "Chat about this")!,
    });
    return { root, set: mounted.set, ...parts(), parts };
  };

  it("is a heading holding a native toggle button tied to its body, closed at first", () => {
    const { toggle, body, heading } = setup();
    expect(heading?.tagName).toBe("H3");
    expect(heading?.contains(toggle)).toBe(true);
    expect(toggle?.type).toBe("button");
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
    expect(toggle?.getAttribute("aria-controls")).toBe(body?.id);
    expect(body?.id).toBeTruthy();
    expect(body?.hidden).toBe(true);
    expect(toggle?.querySelector('[data-part="title"]')?.textContent?.trim()).toBe("Split the dispatcher");
  });
  it("left to the reader: a press opens it and another closes it, each reported", () => {
    const onOpenChange = vi.fn();
    const { toggle, body } = setup({ onOpenChange });
    click(toggle);
    expect(toggle?.getAttribute("aria-expanded")).toBe("true");
    expect(body?.hidden).toBe(false);
    click(toggle);
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
    expect(body?.hidden).toBe(true);
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
  });
  it("defaultOpen starts it open and reports nothing for that", () => {
    const onOpenChange = vi.fn();
    const { toggle, body } = setup({ defaultOpen: true, onOpenChange });
    expect(toggle?.getAttribute("aria-expanded")).toBe("true");
    expect(body?.hidden).toBe(false);
    expect(onOpenChange).not.toHaveBeenCalled();
  });
  it("the actions sit beside the heading, outside the toggle, and a press on one does not open it", () => {
    const onAct = vi.fn();
    const onOpenChange = vi.fn();
    const { toggle, body, action, heading } = setup({ onAct, onOpenChange });
    expect(toggle?.contains(action)).toBe(false);
    expect(heading?.contains(action)).toBe(false);
    expect(action.closest('[data-part="actions"]')?.parentElement?.getAttribute("data-part")).toBe("header");
    click(action);
    expect(onAct).toHaveBeenCalledTimes(1);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(body?.hidden).toBe(true);
  });
  it("the heading level is the one asked for; native attributes and the class reach the root", () => {
    const { heading, root } = setup({ level: 5, id: "todo-1", class: "mt-4" });
    expect(heading?.tagName).toBe("H5");
    expect(root.id).toBe("todo-1");
    expect(root.classList.contains("mt-4")).toBe(true);
  });
  it("with no body there is nothing to open: the title stands without a toggle", () => {
    const { toggle, body, heading } = setup({ body: false });
    expect(toggle).toBeNull();
    expect(body).toBeNull();
    expect(heading?.querySelector('[data-part="title"]')?.textContent?.trim()).toBe("Split the dispatcher");
  });
  it("ids are unique per instance", () => {
    const a = setup();
    const b = setup();
    expect(a.body?.id).not.toBe(b.body?.id);
  });
});

describe.each(SHELLS)("%s Collapsible, controlled", (shell) => {
  it("a press is a request: it stays as the prop says until the app applies it", () => {
    const onOpenChange = vi.fn();
    const { el, set } =
      shell === "react"
        ? react(
            ({ open }: { open: boolean }) => (
              <Collapsible title="Plan" open={open} onOpenChange={onOpenChange}>
                <p>Steps</p>
              </Collapsible>
            ),
            { open: false },
          )
        : svelte(PartsCollapsible, { open: false, onOpenChange });
    const toggle = el.querySelector("button")!;
    click(toggle);
    expect(onOpenChange.mock.calls).toEqual([[true]]);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    set({ open: true });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(el.querySelector<HTMLElement>('[data-part="body"]')!.hidden).toBe(false);
    click(toggle);
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
  });
});

describe("Svelte Collapsible, controlled", () => {
  it("bound: a press moves the bound value, and the app's own change moves the toggle", () => {
    const onOpenChange = vi.fn();
    const { el } = svelte(PartsCollapsibleBound, { onOpenChange });
    const toggle = el.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
    click(toggle);
    expect(el.querySelector("output")?.textContent).toBe("open");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(onOpenChange.mock.calls).toEqual([[true]]);
    click(el.querySelector("[data-flip]"));
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(el.querySelector<HTMLElement>('[data-part="body"]')!.hidden).toBe(true);
  });
  it("a binding that refuses keeps it closed, and the request is still reported", () => {
    const onOpenChange = vi.fn();
    const { el } = svelte(PartsCollapsibleBound, { allow: false, onOpenChange });
    const toggle = el.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
    click(toggle);
    expect(onOpenChange.mock.calls).toEqual([[true]]);
    expect(el.querySelector("output")?.textContent).toBe("closed");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });
  it("not bound and with no onOpenChange, a press leaves it as the prop says", () => {
    const { el } = svelte(PartsCollapsible, { open: false });
    const toggle = el.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
    click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });
  it("a prop the parent changes later is followed", () => {
    const { el, set } = svelte(PartsCollapsible, { open: false });
    const toggle = el.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    set({ open: true });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
  });
});

// ── AttentionCard ────────────────────────────────────────────────────────────────────────────────────────────────
interface AttentionCase {
  status: Status;
  title: string;
  detail?: string;
  primary?: boolean;
  body?: boolean;
  badges?: boolean;
  /** badges and actions as plain text, not markup */
  plain?: boolean;
  level?: 2 | 3 | 4 | 5;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  "data-id"?: string;
}
describe.each(SHELLS)("%s AttentionCard", (shell) => {
  const setup = (props: AttentionCase) => {
    const { el, set } =
      shell === "react"
        ? react(
            ({ body, badges, plain, ...p }: AttentionCase) => (
              <AttentionCard
                {...p}
                badges={badges ? plain ? "main · 3 files" : <span data-badge>main</span> : undefined}
                actions={
                  plain
                    ? "Waiting on QA"
                    : (lead: AttentionLead) => (
                        <button type="button" data-lead={lead}>
                          Approve
                        </button>
                      )
                }
              >
                {body ? <p>Evidence</p> : undefined}
              </AttentionCard>
            ),
            props,
          )
        : svelte(PartsAttention, props);
    const card = el.querySelector("article")!;
    return {
      card,
      set,
      lead: () => card.querySelector("[data-lead]")?.getAttribute("data-lead"),
      toggle: () => card.querySelector<HTMLButtonElement>("button[aria-expanded]"),
    };
  };

  it("the actions are told primary only on the card that holds the view's one", () => {
    const { lead, set } = setup({ status: "blocked", title: "Drop five deliveries", primary: true });
    expect(lead()).toBe("primary");
    set({ primary: false });
    expect(lead()).toBe("secondary");
    set({ primary: undefined });
    expect(lead()).toBe("secondary");
  });
  it("says its status with the title: a lamp with the status name, and the status on the card", () => {
    const { card } = setup({ status: "blocked", title: "Drop five deliveries", body: true, "data-id": "WO-1099" });
    const toggle = card.querySelector("button[aria-expanded]")!;
    expect(toggle.textContent).toContain("Blocked");
    expect(toggle.textContent).toContain("Drop five deliveries");
    expect(toggle.querySelector("svg")).not.toBeNull();
    expect(card.dataset.status).toBe("blocked");
    expect(card.dataset.id).toBe("WO-1099");
  });
  it("writes out marks in the title that would reorder its letters", () => {
    const { card } = setup({ status: "blocked", title: "Approve a‮gnp.exe" });
    expect(card.textContent).toContain("a<U+202E>gnp.exe");
    expect(card.textContent).not.toContain("‮");
  });
  it("detail and badges stay visible while the body is closed; the body opens from the toggle", () => {
    const onOpenChange = vi.fn();
    const { card, toggle } = setup({
      status: "failed",
      title: "Export timed out",
      detail: "Page 412 took longer than 30 s.",
      badges: true,
      body: true,
      onOpenChange,
    });
    const detail = card.querySelector<HTMLElement>('[data-part="detail"]')!;
    const body = card.querySelector<HTMLElement>('[data-part="body"]')!;
    expect(detail.textContent).toContain("Page 412 took longer than 30 s.");
    expect(detail.querySelector("[data-badge]")).not.toBeNull();
    expect(body.hidden).toBe(true);
    expect(body.contains(detail)).toBe(false);
    click(toggle());
    expect(body.hidden).toBe(false);
    expect(body.textContent).toBe("Evidence");
    expect(onOpenChange.mock.calls).toEqual([[true]]);
  });
  it("takes plain text as its badges and actions, as well as markup", () => {
    const { card } = setup({ status: "blocked", title: "Drop five deliveries", badges: true, plain: true });
    expect(card.querySelector('[data-part="badges"]')?.textContent?.trim()).toBe("main · 3 files");
    expect(card.querySelector('[data-part="actions"]')?.textContent?.trim()).toBe("Waiting on QA");
  });
  it("controlled, a press is a request: it stays closed until the app opens it", () => {
    const onOpenChange = vi.fn();
    const { card, toggle, set } = setup({
      status: "failed",
      title: "Export timed out",
      body: true,
      open: false,
      onOpenChange,
    });
    const body = card.querySelector<HTMLElement>('[data-part="body"]')!;
    click(toggle());
    expect(onOpenChange.mock.calls).toEqual([[true]]);
    expect(body.hidden).toBe(true);
    set({ open: true });
    expect(body.hidden).toBe(false);
  });
  it("without a body there is no toggle, and the actions are still there", () => {
    const { card, toggle, lead } = setup({ status: "running", title: "Review tokens" });
    expect(toggle()).toBeNull();
    expect(card.querySelector('[data-part="body"]')).toBeNull();
    expect(lead()).toBe("secondary");
    expect(card.querySelector("h3")?.textContent).toContain("Review tokens");
  });
});

// ── ExternalLink ─────────────────────────────────────────────────────────────────────────────────────────────────
interface LinkCase {
  href: string;
  text?: string;
  schemes?: string[];
  onOpen?: (href: string) => void | Promise<void>;
  onclick?: (e: MouseEvent) => void;
  "data-id"?: string;
}
describe.each(SHELLS)("%s ExternalLink", (shell) => {
  const setup = (props: LinkCase) => {
    const { el } =
      shell === "react"
        ? react(
            ({ text, onclick, ...p }: LinkCase) => (
              <ExternalLink {...p} onClick={onclick ? (e) => onclick(e.nativeEvent) : undefined}>
                {text}
              </ExternalLink>
            ),
            props,
          )
        : svelte(PartsLink, props);
    return el;
  };
  const press = (a: Element, init: MouseEventInit = {}) => {
    const e = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
    user(() => a.dispatchEvent(e));
    return e;
  };

  it("with href: a native link to a new tab, no referrer, the icon, and a hint for screen readers", () => {
    const el = setup({ href: "https://example.com/pulls/431", text: "Pull request #431", "data-id": "pr" });
    const a = el.querySelector("a")!;
    expect(a.getAttribute("href")).toBe("https://example.com/pulls/431");
    expect(a.target).toBe("_blank");
    expect(a.rel).toBe("noreferrer");
    expect(a.dataset.id).toBe("pr");
    expect(a.querySelector('[data-part="text"]')?.textContent).toBe("Pull request #431");
    expect(a.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(a.querySelector(".sr-only")?.textContent).toBe(" (opens in a new tab)");
  });
  it("with no text of its own it shows the address, reordering marks written out", () => {
    const el = setup({ href: "https://example.com/a‮gnp.exe" });
    expect(el.querySelector('[data-part="text"]')?.textContent).toBe("https://example.com/a<U+202E>gnp.exe");
  });
  it("with onOpen: an ordinary click calls it with the target instead of navigating", () => {
    const onOpen = vi.fn();
    const el = setup({ href: "https://example.com/runs/42", text: "Run", onOpen });
    const a = el.querySelector("a")!;
    expect(a.getAttribute("href")).toBe("https://example.com/runs/42");
    expect(a.querySelector(".sr-only")?.textContent).toBe(" (opens outside this page)");
    const e = press(a);
    expect(e.defaultPrevented).toBe(true);
    expect(onOpen.mock.calls).toEqual([["https://example.com/runs/42"]]);
  });
  it.each([{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { button: 1 }])(
    "with onOpen: a click with %o stays the browser's",
    (init) => {
      const onOpen = vi.fn();
      const el = setup({ href: "https://example.com/runs/42", text: "Run", onOpen });
      const e = press(el.querySelector("a")!, init);
      expect(e.defaultPrevented).toBe(false);
      expect(onOpen).not.toHaveBeenCalled();
    },
  );
  it("with onOpen: an opener that throws or rejects does not escape the click", async () => {
    const thrown = vi.fn(() => {
      throw new Error("no shell");
    });
    const one = setup({ href: "https://example.com/runs/42", text: "Run", onOpen: thrown });
    expect(() => press(one.querySelector("a")!)).not.toThrow();
    expect(thrown).toHaveBeenCalledTimes(1);
    const rejected = vi.fn(() => Promise.reject(new Error("refused")));
    const two = setup({ href: "https://example.com/runs/43", text: "Run", onOpen: rejected });
    expect(press(two.querySelector("a")!).defaultPrevented).toBe(true);
    expect(rejected).toHaveBeenCalledTimes(1);
    // an unhandled rejection would fail the run
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  it("with onOpen: a click the app's own handler cancelled does not open", () => {
    const onOpen = vi.fn();
    const el = setup({ href: "https://example.com", text: "Run", onOpen, onclick: (e) => e.preventDefault() });
    press(el.querySelector("a")!);
    expect(onOpen).not.toHaveBeenCalled();
  });
  it("a target safeHref refuses is text, not a link, and onOpen never sees it", () => {
    const onOpen = vi.fn();
    const el = setup({ href: "javascript:alert(1)", text: "Run", onOpen, schemes: ["javascript"] });
    expect(el.querySelector("a")).toBeNull();
    expect(el.querySelector('[data-part="refused"]')?.textContent).toBe("Run");
  });
  it("an app's own scheme is a link only when it is listed", () => {
    expect(setup({ href: "tower://run/42", text: "Run" }).querySelector("a")).toBeNull();
    const a = setup({ href: "tower://run/42", text: "Run", schemes: ["tower"] }).querySelector("a");
    expect(a?.getAttribute("href")).toBe("tower://run/42");
  });
});

// ── Input suggestions ────────────────────────────────────────────────────────────────────────────────────────────
describe.each(SHELLS)("%s Input suggestions", (shell) => {
  const setup = (props: { suggestions?: string[]; list?: string }) =>
    shell === "react"
      ? react(
          ({ suggestions, list }: typeof props) => (
            <>
              <Field label="Model">
                <Input suggestions={suggestions} list={list} />
              </Field>
              <Input aria-label="Other" suggestions={suggestions} />
            </>
          ),
          props,
        ).el
      : svelte(PartsInput, props).el;

  it("points the input at a datalist of the values, one option each, and the label still names the input", async () => {
    const el = setup({ suggestions: ["anthropic/sonnet-5-5", "openai/gpt-6", "anthropic/sonnet-5-5"] });
    // jsdom has no `input.list`: the element the attribute names
    const listOf = (i: HTMLInputElement) => document.getElementById(i.getAttribute("list") ?? "");
    const [input, other] = [...el.querySelectorAll("input")];
    const list = listOf(input)!;
    expect(list?.tagName).toBe("DATALIST");
    expect([...list.querySelectorAll("option")].map((o) => o.value)).toEqual(["anthropic/sonnet-5-5", "openai/gpt-6"]);
    expect(listOf(other)?.tagName).toBe("DATALIST");
    expect(listOf(other)).not.toBe(list);
    await act(() => new Promise<void>((r) => setTimeout(r)));
    expect(el.querySelector("label")?.htmlFor).toBe(input.id);
    expect(input.id).not.toBe(list.id);
  });
  it("no suggestions: no list, and a list the app points at itself is kept", () => {
    const el = setup({ suggestions: [], list: "own-list" });
    const [input, other] = [...el.querySelectorAll("input")];
    expect(el.querySelector("datalist")).toBeNull();
    expect(input.getAttribute("list")).toBe("own-list");
    expect(other.hasAttribute("list")).toBe(false);
  });
});

// ── Panes ────────────────────────────────────────────────────────────────────────────────────────────────────────
interface PanesCase {
  columns?: string;
  style?: string;
  label?: string;
  scroll?: boolean;
}
describe.each(SHELLS)("%s Panes", (shell) => {
  const css = (s?: string): CSSProperties | undefined =>
    s === undefined ? undefined : (Object.fromEntries([s.split(":").map((x) => x.trim())]) as CSSProperties);
  const setup = (props: PanesCase = {}) => {
    const { el } =
      shell === "react"
        ? react(
            ({ columns, style, label, scroll }: PanesCase) => (
              <Panes columns={columns} style={css(style)} data-id="panes">
                <Pane label={label} scroll={scroll}>
                  <p>Chat</p>
                </Pane>
                <Pane>
                  <p>Canvas</p>
                </Pane>
              </Panes>
            ),
            props,
          )
        : svelte(PartsPanes, props);
    const root = el.querySelector<HTMLElement>('[data-id="panes"]')!;
    const grid = root.querySelector<HTMLElement>('[data-part="grid"]')!;
    return { root, grid, panes: [...grid.children] as HTMLElement[] };
  };

  it("columns go to the custom property the grid reads; the app's own style is kept", () => {
    const { root, grid } = setup({ columns: "20rem minmax(0,1fr)", style: "height: 300px" });
    expect(root.style.getPropertyValue("--panes")).toBe("20rem minmax(0,1fr)");
    expect(root.style.height).toBe("300px");
    expect(grid.className).toContain("grid-cols-[var(--panes)]");
  });
  it("without columns: no custom property, equal columns", () => {
    const { root, grid } = setup();
    expect(root.style.getPropertyValue("--panes")).toBe("");
    expect(grid.className).not.toContain("var(--panes)");
  });
  it("a labelled pane is a region landmark; a pane that scrolls can be reached from the keyboard", () => {
    const { panes } = setup({ label: "Chat" });
    expect(panes[0].tagName).toBe("SECTION");
    expect(panes[0].getAttribute("aria-label")).toBe("Chat");
    expect(panes[0].tabIndex).toBe(0);
    expect(panes[1].tagName).toBe("DIV");
    expect(panes[1].hasAttribute("aria-label")).toBe(false);
    expect(panes.every((p) => p.className.split(/\s+/).includes("relative"))).toBe(true);
  });
  it("a pane whose child brings its own scroller is not a tab stop of its own", () => {
    const { panes } = setup({ label: "Chat", scroll: false });
    expect(panes[0].hasAttribute("tabindex")).toBe(false);
    expect(panes[0].className).not.toContain("overflow-y-auto");
  });
});

// ── Stat ─────────────────────────────────────────────────────────────────────────────────────────────────────────
describe.each(SHELLS)("%s Stat", (shell) => {
  const mountStat = (props: { label: string; value: string; note?: string; how?: string }) =>
    shell === "react"
      ? react(() => (
          <Stat {...props}>
            <span data-testid="slot">slot</span>
          </Stat>
        )).el
      : svelte(PartsStat, props).el;

  it("with `how`, puts a button beside the label named for what it explains, described by the text", async () => {
    const how = "Pull requests merged today so far";
    const el = mountStat({ label: "Shipped today", value: "12", note: "8.4/day, 29d", how });
    const button = el.querySelector("button")!;
    expect(button.getAttribute("type")).toBe("button");
    expect(button.dataset.part).toBe("how");
    expect(button.getAttribute("aria-label")).toBe("How Shipped today is counted");
    // the button stands in the label's row, after it
    expect(button.closest("div")!.querySelector('[data-part="label"]')?.textContent).toBe("Shipped today");
    // keyboard focus opens the tooltip and links it to the button
    user(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
      button.focus();
    });
    await vi.waitFor(() => {
      const ids = (button.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
      expect(ids.map((id) => document.getElementById(id)?.textContent)).toContain(how);
    });
    // the note under the figure, and the slot after it
    const note = el.querySelector('[data-part="note"]')!;
    expect(note.textContent).toBe("8.4/day, 29d");
    expect(note.compareDocumentPosition(el.querySelector('[data-testid="slot"]')!)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });
  it("without `how` or `note`, has no button and no note", () => {
    const el = mountStat({ label: "Shipped", value: "12" });
    expect(el.querySelector("button")).toBeNull();
    expect(el.querySelector('[data-part="note"]')).toBeNull();
    expect(el.querySelector('[data-part="label"]')?.parentElement).toBe(el.firstElementChild);
  });
});

// ── StatRow ──────────────────────────────────────────────────────────────────────────────────────────────────────
describe.each(SHELLS)("%s StatRow", (shell) => {
  it("holds the stats as the cells of its grid and passes native attributes on", () => {
    const props = { columns: 3 as const, class: "border-t", "aria-label": "Today" };
    const el =
      shell === "react"
        ? react(() => (
            <StatRow columns={3} className="border-t" aria-label="Today">
              <Stat label="Shipped" value="12" />
              <Stat label="Waiting" value="2" />
              <Stat label="Running" value="3" />
            </StatRow>
          )).el
        : svelte(PartsStatRow, props).el;
    const root = el.firstElementChild as HTMLElement;
    expect(root.getAttribute("aria-label")).toBe("Today");
    expect(root.classList.contains("border-t")).toBe(true);
    const grid = root.querySelector('[data-part="grid"]')!;
    expect(grid.children).toHaveLength(3);
    expect(grid.className).toContain("@2xl:grid-cols-3");
  });
});
