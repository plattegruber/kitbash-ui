// @vitest-environment jsdom
// The content and feedback shells, mounted in both frameworks: what they add on top of the core's drawing.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Status } from "../src/core/status";
import { Callout } from "../src/react/callout";
import { CodeBlock } from "../src/react/code-block";
import { Critter } from "../src/react/critter";
import { Diff } from "../src/react/diff";
import { Disclosure } from "../src/react/disclosure";
import { Divider } from "../src/react/divider";
import { EmptyState } from "../src/react/empty-state";
import { Icon } from "../src/react/icon";
import { IdentityPlate } from "../src/react/identity-plate";
import { KeyValues } from "../src/react/key-values";
import SvelteCodeBlock from "../src/svelte/CodeBlock.svelte";
import SvelteCritter from "../src/svelte/Critter.svelte";
import SvelteDiff from "../src/svelte/Diff.svelte";
import SvelteDivider from "../src/svelte/Divider.svelte";
import SvelteIcon from "../src/svelte/Icon.svelte";
import SvelteIdentityPlate from "../src/svelte/IdentityPlate.svelte";
import SvelteKeyValues from "../src/svelte/KeyValues.svelte";
import ContentDisclosure from "./fixtures/ContentDisclosure.svelte";
import ContentDisclosureBound from "./fixtures/ContentDisclosureBound.svelte";
import ContentDisclosureControl from "./fixtures/ContentDisclosureControl.svelte";
import ContentSlots from "./fixtures/ContentSlots.svelte";
import { reactive } from "./fixtures/props.svelte";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((fn) => fn());
  document.body.innerHTML = "";
  Reflect.deleteProperty(navigator, "clipboard");
});
const host = () => document.body.appendChild(document.createElement("div"));

function react(node: ReactNode) {
  const el = host();
  let root!: Root;
  act(() => {
    root = createRoot(el);
    root.render(node);
  });
  cleanups.push(() => act(() => root.unmount()));
  return { el, rerender: (next: ReactNode) => act(() => root.render(next)) };
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function svelte<P extends Record<string, unknown>>(component: any, initial: P = {} as P) {
  const el = host();
  const props = reactive(initial);
  const instance = mount(component, { target: el, props });
  flushSync();
  cleanups.push(() => unmount(instance));
  /** Change props after mounting, as a parent component would. */
  const set = (next: Partial<P>) => {
    Object.assign(props, next);
    flushSync();
  };
  return { el, set };
}

/** Do something, then let what it queued happen: the browser fires `toggle` in a later task, a clipboard write resolves. */
const settle = async (action: () => void = () => {}) => {
  await act(async () => {
    action();
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
  flushSync();
};

describe.each(["react", "svelte"] as const)("%s Disclosure", (shell) => {
  interface Props extends Record<string, unknown> {
    open?: boolean;
    defaultOpen?: boolean;
    onOpenChange?: (open: boolean) => void;
    rich?: boolean;
  }
  const setup = (initial: Props) => {
    const view = ({ rich, ...p }: Props) => (
      <Disclosure
        summary={
          rich ? (
            <>
              <b>Ran</b> 3 commands
            </>
          ) : (
            "Thinking"
          )
        }
        name="steps"
        id="d1"
        className="mt-2"
        {...p}
      >
        <p>Body text</p>
      </Disclosure>
    );
    let current = initial;
    const mounted = shell === "react" ? react(view(initial)) : svelte(ContentDisclosure, initial);
    const set = (next: Props) => {
      current = { ...current, ...next };
      if ("rerender" in mounted) mounted.rerender(view(current));
      else mounted.set(next);
    };
    const details = mounted.el.querySelector("details")!;
    return { details, summary: details.querySelector("summary")!, set };
  };

  it("is a native details, closed at first; a press opens it, another closes it, and each is reported", async () => {
    const onOpenChange = vi.fn();
    const { details, summary } = setup({ onOpenChange });
    expect(details.open).toBe(false);
    await settle(() => summary.click());
    expect(details.open).toBe(true);
    expect(onOpenChange.mock.calls).toEqual([[true]]);
    await settle(() => summary.click());
    expect(details.open).toBe(false);
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
  });
  it("defaultOpen starts it open, reports nothing for that, and leaves it to the reader", async () => {
    const onOpenChange = vi.fn();
    const { details, summary, set } = setup({ defaultOpen: true, onOpenChange });
    await settle();
    expect(details.open).toBe(true);
    expect(onOpenChange).not.toHaveBeenCalled();
    await settle(() => summary.click());
    expect(details.open).toBe(false);
    expect(onOpenChange.mock.calls).toEqual([[false]]);
    // an unrelated update from the app does not reopen it
    set({ rich: true });
    await settle();
    expect(details.open).toBe(false);
  });
  it("follows `open` when the app changes it, and does not report the app's own change back to it", async () => {
    const onOpenChange = vi.fn();
    const { details, set } = setup({ open: false, onOpenChange });
    set({ open: true });
    await settle();
    expect(details.open).toBe(true);
    set({ open: false });
    await settle();
    expect(details.open).toBe(false);
    expect(onOpenChange).not.toHaveBeenCalled();
  });
  it("a press while controlled asks for the other state once, and it is open when the app agrees", async () => {
    const { details, summary, set } = setup({ open: false });
    const onOpenChange = vi.fn((open: boolean) => set({ open }));
    set({ onOpenChange });
    await settle(() => summary.click());
    expect(onOpenChange.mock.calls).toEqual([[true]]);
    expect(details.open).toBe(true);
    await settle(() => summary.click());
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
    expect(details.open).toBe(false);
  });
  it("a press while controlled is only a request: ignored, it stays as the prop says", async () => {
    const onOpenChange = vi.fn();
    const { details, summary } = setup({ open: false, onOpenChange });
    await settle(() => summary.click());
    await settle(() => summary.click());
    expect(details.open).toBe(false);
    expect(onOpenChange.mock.calls).toEqual([[true], [true]]);
  });
  it("a press while controlled with no onOpenChange leaves it as the prop says", async () => {
    const { details, summary } = setup({ open: true });
    await settle(() => summary.click());
    expect(details.open).toBe(true);
  });
  it("reports a change the browser made by itself, such as another member of its `name` group opening", async () => {
    const onOpenChange = vi.fn();
    const { details } = setup({ open: true, onOpenChange });
    await settle();
    await settle(() => (details.open = false));
    expect(onOpenChange.mock.calls).toEqual([[false]]);
  });
  it("forwards native attributes and draws a decorative chevron before the summary text", () => {
    const { details, summary } = setup({});
    expect(details.getAttribute("name")).toBe("steps");
    expect(details.id).toBe("d1");
    expect(details.classList.contains("mt-2")).toBe(true);
    const [chevron, text] = [...summary.children];
    expect(chevron.tagName.toLowerCase()).toBe("svg");
    expect(chevron.getAttribute("aria-hidden")).toBe("true");
    expect(text.getAttribute("data-part")).toBe("summary");
    expect(text.textContent?.trim()).toBe("Thinking");
    expect(details.querySelector('[data-part="body"]')?.textContent?.trim()).toBe("Body text");
  });
  it("takes markup, not only text, as its summary", () => {
    const { summary } = setup({ rich: true });
    expect(summary.querySelector("b")?.textContent).toBe("Ran");
    expect(summary.textContent?.replace(/\s+/g, " ").trim()).toBe("Ran 3 commands");
  });
});

describe.each(["react", "svelte"] as const)("%s Disclosure with a control inside its summary", (shell) => {
  const setup = (open: boolean | undefined) => {
    const onOpenChange = vi.fn();
    const onCopy = vi.fn();
    const { el } =
      shell === "react"
        ? react(
            <Disclosure
              open={open}
              onOpenChange={onOpenChange}
              summary={
                <>
                  Ran 3 commands{" "}
                  <button type="button" onClick={onCopy}>
                    Copy
                  </button>{" "}
                  <a href="#log">log</a>
                </>
              }
            >
              Body
            </Disclosure>,
          )
        : svelte(ContentDisclosureControl, { open, onOpenChange, onCopy });
    return { details: el.querySelector("details")!, summary: el.querySelector("summary")!, onOpenChange, onCopy };
  };
  it.each([
    ["left to the reader", undefined],
    ["controlled", false],
  ] as const)("%s: a press on the button is the button's, and a link keeps its navigation", async (_, open) => {
    const { details, summary, onOpenChange, onCopy } = setup(open);
    await settle(() => summary.querySelector("button")!.click());
    expect(onCopy).toHaveBeenCalledTimes(1);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(details.open).toBe(false);
    const press = new MouseEvent("click", { bubbles: true, cancelable: true });
    await settle(() => summary.querySelector("a")!.dispatchEvent(press));
    expect(press.defaultPrevented, "the link is followed").toBe(false);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(details.open).toBe(false);
  });
  it("a press on the rest of the row still asks to open it", async () => {
    const { summary, onOpenChange } = setup(false);
    await settle(() => summary.querySelector<HTMLElement>('[data-part="summary"]')!.click());
    expect(onOpenChange.mock.calls).toEqual([[true]]);
  });
});

describe("svelte Disclosure, bound", () => {
  it("bind:open follows the reader and drives the element", async () => {
    const { el } = svelte(ContentDisclosureBound);
    const details = el.querySelector("details")!;
    const state = () => el.querySelector("output")!.textContent;
    expect(state()).toBe("closed");
    // from the app
    await settle(() => el.querySelector<HTMLButtonElement>("button")!.click());
    expect(details.open).toBe(true);
    expect(state()).toBe("open");
    // from the reader
    await settle(() => el.querySelector("summary")!.click());
    expect(details.open).toBe(false);
    expect(state()).toBe("closed");
    await settle(() => el.querySelector("summary")!.click());
    expect(state()).toBe("open");
  });
  it("a bound handler is told too, and a binding that refuses keeps it closed", async () => {
    const onOpenChange = vi.fn();
    const { el } = svelte(ContentDisclosureBound, { allow: false, onOpenChange });
    const details = el.querySelector("details")!;
    await settle(() => el.querySelector("summary")!.click());
    expect(onOpenChange.mock.calls).toEqual([[true]]);
    expect(details.open).toBe(false);
    expect(el.querySelector("output")!.textContent).toBe("closed");
  });
});

describe.each(["react", "svelte"] as const)("%s Callout and EmptyState", (shell) => {
  const setup = (props: { status?: Status; actions?: boolean; onRetry?: () => void } = {}) => {
    const { status = "failed", actions = true, onRetry } = props;
    const { el } =
      shell === "react"
        ? react(
            actions ? (
              <>
                <Callout status={status} title="Push rejected" detail="The branch is protected." id="c1">
                  <button type="button" onClick={onRetry}>
                    Retry
                  </button>
                </Callout>
                <EmptyState title="No runs yet" detail="Start one." id="e1">
                  <button type="button">New run</button>
                </EmptyState>
              </>
            ) : (
              <>
                <Callout status={status} title="Push rejected" id="c1" />
                <EmptyState title="No runs yet" id="e1" />
              </>
            ),
          )
        : svelte(ContentSlots, props);
    return { callout: el.querySelector("#c1")!, empty: el.querySelector("#e1")! };
  };

  it("Callout puts its children in an actions slot after the text, and they work", () => {
    const onRetry = vi.fn();
    const { callout } = setup({ onRetry });
    const parts = [...callout.children];
    const actions = parts.at(-1)!;
    expect(actions.getAttribute("data-part")).toBe("actions");
    expect(parts.indexOf(actions)).toBe(3);
    expect(callout.querySelector('[data-part="title"]')?.textContent).toBe("Failed: Push rejected");
    expect(callout.querySelector('[data-part="detail"]')?.textContent).toBe("The branch is protected.");
    act(() => actions.querySelector("button")!.click());
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
  it("Callout is an alert when it needs the reader and a status otherwise", () => {
    expect(setup({ status: "failed" }).callout.getAttribute("role")).toBe("alert");
    expect(setup({ status: "blocked" }).callout.getAttribute("role")).toBe("alert");
    expect(setup({ status: "done" }).callout.getAttribute("role")).toBe("status");
    expect(setup({ status: "running" }).callout.classList.contains("border-line")).toBe(true);
    expect(setup({ status: "failed" }).callout.classList.contains("border-fail")).toBe(true);
  });
  it("neither draws an empty actions slot", () => {
    const { callout, empty } = setup({ actions: false });
    expect(callout.querySelector('[data-part="actions"]')).toBeNull();
    expect(callout.children).toHaveLength(3);
    expect(empty.querySelector('[data-part="actions"]')).toBeNull();
    expect(empty.querySelector('[data-part="detail"]')).toBeNull();
  });
  it("EmptyState puts its children under the text on the dotted field", () => {
    const { empty } = setup();
    expect(empty.classList.contains("tx-dots")).toBe(true);
    expect([...empty.children].map((c) => c.getAttribute("data-part"))).toEqual(["title", "detail", "actions"]);
    expect(empty.querySelector('[data-part="actions"] button')?.textContent).toBe("New run");
  });
});

describe.each(["react", "svelte"] as const)("%s CodeBlock", (shell) => {
  const code = "npm run check\nnpm run registry";
  const setup = (onCopy?: (text: string) => void) => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const view = (handler?: (text: string) => void) => (
      <CodeBlock code={code} title="check.sh" copy onCopy={handler} className="mt-4" />
    );
    const mounted =
      shell === "react"
        ? react(view(onCopy))
        : svelte(SvelteCodeBlock, { code, title: "check.sh", copy: true, onCopy, class: "mt-4" });
    const setHandler = (next: (text: string) => void) =>
      "rerender" in mounted ? mounted.rerender(view(next)) : mounted.set({ onCopy: next });
    return { el: mounted.el, writeText, setHandler, button: mounted.el.querySelector<HTMLElement>("[data-copy]")! };
  };

  it("the copy button copies the code and reports it through onCopy", async () => {
    const onCopy = vi.fn();
    const { button, writeText } = setup(onCopy);
    await settle(() => button.click());
    expect(writeText).toHaveBeenCalledWith(code);
    expect(onCopy.mock.calls).toEqual([[code]]);
    expect(button.hasAttribute("data-copied")).toBe(true);
    expect(button.getAttribute("aria-label")).toBe("Copied");
  });
  it("calls the handler the app passed last, without re-attaching", async () => {
    const first = vi.fn();
    const second = vi.fn();
    const { button, setHandler } = setup(first);
    setHandler(second);
    await settle(() => button.click());
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
  it("stops listening when it is unmounted", async () => {
    const { el, button, writeText } = setup();
    const wrapper = el.firstElementChild!;
    cleanups.splice(0).forEach((fn) => fn());
    // put the detached markup back: a leftover listener on the wrapper would still copy
    document.body.append(wrapper);
    await settle(() => button.click());
    expect(writeText).not.toHaveBeenCalled();
  });
  it("adds no box of its own around the block, and passes the class to it", () => {
    const { el } = setup();
    const wrapper = el.firstElementChild!;
    expect(wrapper.className).toBe("contents");
    expect(wrapper.firstElementChild?.classList.contains("mt-4")).toBe(true);
    expect(wrapper.querySelector("pre")?.textContent).toBe(code);
  });
});

describe.each(["react", "svelte"] as const)("%s Icon, Divider and the one-line views", (shell) => {
  it("Icon is decoration without a label and a named image with one", () => {
    const plain = shell === "react" ? react(<Icon name="send" />).el : svelte(SvelteIcon, { name: "send" }).el;
    expect(plain.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(plain.querySelector("svg")?.hasAttribute("role")).toBe(false);
    const named =
      shell === "react"
        ? react(<Icon name="send" label="Send" size={16} className="text-signal-ink" />).el
        : svelte(SvelteIcon, { name: "send", label: "Send", size: 16, class: "text-signal-ink" }).el;
    const svg = named.querySelector("svg")!;
    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.getAttribute("aria-label")).toBe("Send");
    expect(svg.hasAttribute("aria-hidden")).toBe(false);
    expect(svg.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(svg.querySelector("path")?.getAttribute("stroke-linecap")).toBe("square");
    expect([...svg.classList]).toEqual(expect.arrayContaining(["size-4", "text-signal-ink"]));
  });
  it("Divider is a native rule, or a named separator when it has a caption", () => {
    const plain =
      shell === "react"
        ? react(<Divider className="my-2" id="r1" />).el
        : svelte(SvelteDivider, { class: "my-2", id: "r1" }).el;
    const hr = plain.querySelector("hr")!;
    expect(hr.id).toBe("r1");
    expect([...hr.classList]).toEqual(expect.arrayContaining(["bg-line", "my-2"]));
    const captioned =
      shell === "react" ? react(<Divider label="Today" />).el : svelte(SvelteDivider, { label: "Today" }).el;
    expect(captioned.querySelector("hr")).toBeNull();
    const separator = captioned.querySelector('[role="separator"]')!;
    expect(separator.getAttribute("aria-label")).toBe("Today");
    expect(separator.querySelector('[data-part="label"]')?.textContent).toBe("Today");
    // the caption is the separator's name already: read once, not twice
    expect(separator.querySelector('[data-part="label"]')?.getAttribute("aria-hidden")).toBe("true");
  });
  it("IdentityPlate, KeyValues and Diff render the core view with the caller's class", () => {
    const items = [{ label: "Tokens", value: "1,204", numeric: true }];
    const { el } =
      shell === "react"
        ? react(
            <>
              <IdentityPlate name="impl-01" active className="plate" />
              <KeyValues items={items} className="facts" />
              <Diff path="a.ts" oldText={"a\n"} newText={"b\n"} className="change" />
            </>,
          )
        : { el: host() };
    if (shell === "svelte") {
      const mounts = [
        mount(SvelteIdentityPlate, { target: el, props: { name: "impl-01", active: true, class: "plate" } }),
        mount(SvelteKeyValues, { target: el, props: { items, class: "facts" } }),
        mount(SvelteDiff, { target: el, props: { path: "a.ts", oldText: "a\n", newText: "b\n", class: "change" } }),
      ];
      flushSync();
      cleanups.push(() => mounts.forEach((m) => unmount(m)));
    }
    const plate = el.querySelector("svg.plate")!;
    expect(plate.classList.contains("text-signal")).toBe(true);
    expect(plate.querySelectorAll("rect").length).toBeGreaterThan(0);
    expect(el.querySelector("dl.facts dd")?.textContent).toBe("1,204");
    const rows = [...el.querySelectorAll(".change [data-kind]")].map((r) => r.getAttribute("data-kind"));
    expect(rows).toEqual(["remove", "add"]);
  });
});

describe.each(["react", "svelte"] as const)("%s Critter", (shell) => {
  interface Props extends Record<string, unknown> {
    name: string;
    status?: Status;
    pose?: string;
  }
  /** Mount a critter, and return a way to change its props as a parent would. */
  const setup = (initial: Props) => {
    if (shell === "react") {
      const { el, rerender } = react(<Critter {...initial} className="crit" />);
      let props = initial;
      return {
        el,
        set: (next: Partial<Props>) => {
          props = { ...props, ...next };
          rerender(<Critter {...props} className="crit" />);
        },
      };
    }
    return svelte(SvelteCritter, { ...initial, class: "crit" });
  };
  const transform = (el: Element | null) => (el as SVGElement | HTMLElement | null)?.style.transform ?? "";
  const animation = (el: Element | null) => (el as SVGElement | HTMLElement | null)?.style.animation ?? "";

  it("renders the core drawing with the caller's class", () => {
    const { el } = setup({ name: "impl-01", status: "running" });
    const svg = el.querySelector("svg.crit[data-critter]");
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.getAttribute("data-status")).toBe("running");
  });

  it("keeps each joint across a pose change, so the pose glides", () => {
    const { el, set } = setup({ name: "impl-01", status: "running", pose: "think" });
    const arm = el.querySelector('[data-part="arm-r"] > g');
    const before = transform(arm);
    set({ pose: "build" });
    const after = el.querySelector('[data-part="arm-r"] > g');
    expect(after).toBe(arm);
    expect(transform(after)).not.toBe(before);
    expect(el.querySelector("svg")?.getAttribute("data-pose")).toBe("build");
  });

  it("keeps the body and stops its loop when the work is done", () => {
    const { el, set } = setup({ name: "impl-01", status: "running", pose: "work" });
    const body = el.querySelector('[data-part="body"]');
    const loop = () => el.querySelector('[data-part="body"] > g > g');
    expect(animation(loop())).toContain("infinite");
    set({ status: "done" });
    expect(el.querySelector('[data-part="body"]')).toBe(body);
    expect(animation(loop())).toBe("");
    expect([...el.querySelectorAll<SVGElement>("svg *")].filter((n) => n.style.animation)).toEqual([]);
  });
});
