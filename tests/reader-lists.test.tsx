// @vitest-environment jsdom
// What a reader edits in place: a checklist row, a field for a short list, the buttons on a Markdown fence.
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { codeBlock } from "../src/core/ui/code-block";
import { inputClass, SELECT } from "../src/core/ui/field";
import { INPUT_GROUP } from "../src/core/ui/input-group";
import { attachCodeActions, markdown, type CodeActions, type MarkdownCode } from "../src/core/ui/markdown";
import { addTags, splitTags } from "../src/core/ui/tag-input";
import { textureTextClass } from "../src/core/ui/texture";
import { toHtml } from "../src/core/vnode";
import { CheckItem } from "../src/react/check-item";
import { Field } from "../src/react/field";
import { Markdown } from "../src/react/markdown";
import { TagInput } from "../src/react/tag-input";
import SvelteCheckItem from "../src/svelte/CheckItem.svelte";
import SvelteMarkdown from "../src/svelte/Markdown.svelte";
import SvelteTagInput from "../src/svelte/TagInput.svelte";
import { reactive } from "./fixtures/props.svelte";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((fn) => fn());
  document.body.innerHTML = "";
});
const host = () => document.body.appendChild(document.createElement("div"));
const react = (node: ReactNode) => {
  const el = host();
  const root = createRoot(el);
  act(() => root.render(node));
  cleanups.push(() => act(() => root.unmount()));
  return el;
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const svelte = (component: any, props: Record<string, unknown>) => {
  const el = host();
  const instance = mount(component, { target: el, props: reactive(props) });
  flushSync();
  cleanups.push(() => unmount(instance));
  return el;
};
/** Do something and let either framework finish. */
const step = (fn: () => void) => {
  act(fn);
  flushSync();
};
const press = (el: Element | null) => step(() => (el as HTMLElement).click());

const noted = (value: string) => (value.startsWith("bad") ? `No repository called ${value}.` : null);

describe("a list written as text", () => {
  it("splits at commas and line ends and drops what is empty", () => {
    expect(splitTags(" web, api,,\r\nops tools\n")).toEqual(["web", "api", "ops tools"]);
  });
  it("adds each value once, and hands back what was refused with the first reason", () => {
    expect(addTags(["web"], "web, api, bad-1, api, bad-2", noted)).toEqual({
      values: ["web", "api"],
      rest: "bad-1, bad-2",
      problem: "No repository called bad-1.",
    });
  });
});

describe.each(["react", "svelte"] as const)("%s TagInput", (shell) => {
  const setup = (props: Record<string, unknown>) => {
    const el =
      shell === "react"
        ? react(<TagInput aria-label="Repos" {...props} />)
        : svelte(SvelteTagInput, { "aria-label": "Repos", ...props });
    const box = el.querySelector<HTMLInputElement>("[data-tag-draft]")!;
    return {
      el,
      box,
      tags: () => [...el.querySelectorAll("[data-part=tag]")].map((li) => li.textContent),
      type: (value: string, data = value.slice(-1)) =>
        step(() => {
          box.value = value;
          box.dispatchEvent(new InputEvent("input", { bubbles: true, data }));
        }),
      key: (key: string, init: KeyboardEventInit = {}) => {
        const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
        step(() => box.dispatchEvent(event));
        return event;
      },
    };
  };
  it("adds on Enter and on a comma, and leaves Enter in an empty box to the form", () => {
    const onChange = vi.fn();
    const t = setup({ defaultValue: ["web"], onChange });
    t.type("api");
    expect(t.key("Enter").defaultPrevented).toBe(true);
    expect(t.key("Enter").defaultPrevented).toBe(false);
    t.type("ops,");
    expect(t.tags()).toEqual(["web", "api", "ops"]);
    expect(t.box.value).toBe("");
    expect(onChange.mock.calls).toEqual([[["web", "api"]], [["web", "api", "ops"]]]);
    expect(t.el.querySelector("[data-tag-status]")!.textContent).toBe("Added ops");
  });
  it("keeps a refused value in the box with the reason, until it is corrected", () => {
    const t = setup({ check: noted });
    t.type("bad-1, bad-2,");
    expect(t.tags()).toEqual([]);
    expect(t.box.value).toBe("bad-1, bad-2");
    const problem = t.el.querySelector("[role=alert]")!;
    expect(problem.textContent).toBe("No repository called bad-1.");
    expect(t.box.getAttribute("aria-invalid")).toBe("true");
    expect(t.box.getAttribute("aria-errormessage")).toBe(problem.id);
    // the comma between the two is not a comma just typed: nothing is taken while the first is being corrected
    t.type("bad-, bad-2", "-");
    expect(t.box.value).toBe("bad-, bad-2");
    expect(t.el.querySelector("[role=alert]")).toBeNull();
    t.type("web, api", "i");
    t.key("Enter");
    expect(t.tags()).toEqual(["web", "api"]);
  });
  it("adds what is typed when the reader leaves, so it is not lost", () => {
    const t = setup({});
    t.box.focus();
    t.type("api");
    step(() => t.box.blur());
    expect(t.tags()).toEqual(["api"]);
  });
  it("takes a pasted list, one value a line, and leaves a single value to the browser", () => {
    const t = setup({});
    const paste = (text: string) => {
      const event = Object.assign(new Event("paste", { bubbles: true, cancelable: true }), {
        clipboardData: { getData: () => text },
      });
      step(() => t.box.dispatchEvent(event));
      return event.defaultPrevented;
    };
    expect(paste("web\napi\n")).toBe(true);
    expect(t.tags()).toEqual(["web", "api"]);
    expect(paste("ops\n")).toBe(false);
  });
  it("takes the last value out on Backspace in an empty box, but not while the key is held", () => {
    const t = setup({ defaultValue: ["web", "api"] });
    t.key("Backspace", { repeat: true });
    expect(t.tags()).toEqual(["web", "api"]);
    t.type("x");
    t.key("Backspace");
    expect(t.tags()).toEqual(["web", "api"]);
    t.type("", "");
    t.key("Backspace");
    expect(t.tags()).toEqual(["web"]);
  });
  it("takes a value out with its button and hands focus back to the box", () => {
    const t = setup({ defaultValue: ["web", "api"] });
    press(t.el.querySelector('button[aria-label="Remove web"]'));
    expect(t.tags()).toEqual(["api"]);
    expect(document.activeElement).toBe(t.box);
  });
  it("follows a value the app controls", () => {
    if (shell === "svelte") return; // Svelte's bindable prop keeps its own copy until the parent passes a new one
    const onChange = vi.fn();
    const t = setup({ value: ["web"], onChange });
    t.type("api,");
    expect(onChange).toHaveBeenCalledWith(["web", "api"]);
    expect(t.tags()).toEqual(["web"]);
  });
  it("submits one entry per value, and is satisfied by `required` once it has one", () => {
    const t = setup({ name: "repo", required: true });
    expect(t.box.required).toBe(true);
    t.type("web,");
    expect(t.box.required).toBe(false);
    expect([...t.el.querySelectorAll<HTMLInputElement>("input[name=repo]")].map((i) => i.value)).toEqual(["web"]);
  });
  it("changes nothing while disabled", () => {
    const t = setup({ defaultValue: ["web"], disabled: true });
    t.type("api,");
    t.key("Backspace");
    expect(t.tags()).toEqual(["web"]);
    expect(t.el.querySelector("button")).toBeNull();
  });
});

it("a Field names the box of a TagInput, not a hidden input", () => {
  const el = react(
    <Field label="Repos" hint="Separate with commas.">
      <TagInput name="repo" defaultValue={["web"]} />
    </Field>,
  );
  const box = el.querySelector<HTMLInputElement>("[data-tag-draft]")!;
  expect(el.querySelector("label")!.htmlFor).toBe(box.id);
  expect(box.getAttribute("aria-describedby")).toBe(el.querySelector("[data-part=hint]")!.id);
});

describe.each(["react", "svelte"] as const)("%s CheckItem", (shell) => {
  const setup = (props: Record<string, unknown>) =>
    shell === "react"
      ? react(<CheckItem title="Rotate the key" {...props} />)
      : svelte(SvelteCheckItem, { title: "Rotate the key", ...props });
  it("is named by its title and described by its detail, and reports a tick", () => {
    const onChange = vi.fn();
    const el = setup({ detail: "Expires tonight", value: "25m", onChange });
    const box = el.querySelector<HTMLInputElement>("input[type=checkbox]")!;
    const title = el.querySelector<HTMLLabelElement>("label[data-part=title]")!;
    expect(box.getAttribute("aria-labelledby")).toBe(title.id);
    expect(box.getAttribute("aria-describedby")).toBe(el.querySelector("[data-part=detail]")!.id);
    expect(el.querySelector("[data-part=value]")!.textContent).toBe("25m");
    press(title);
    expect(box.checked).toBe(true);
    expect(onChange).toHaveBeenCalledWith(true);
  });
  it("opens its link through the app without ticking, and draws a refused target as text", () => {
    const onOpen = vi.fn();
    const onChange = vi.fn();
    const el = setup({ href: "https://example.com/42", onOpen, onChange });
    press(el.querySelector("a[data-part=title]"));
    expect(onOpen).toHaveBeenCalledWith("https://example.com/42");
    expect(onChange).not.toHaveBeenCalled();
    expect(setup({ href: "javascript:alert(1)" }).querySelector("a")).toBeNull();
  });
  it("an opener that throws or rejects does not escape the click", async () => {
    const thrown = vi.fn(() => {
      throw new Error("no router");
    });
    const one = setup({ href: "https://example.com/42", onOpen: thrown });
    expect(() => press(one.querySelector("a[data-part=title]"))).not.toThrow();
    expect(thrown).toHaveBeenCalledTimes(1);
    const rejected = vi.fn(() => Promise.reject(new Error("refused")));
    const two = setup({ href: "https://example.com/43", onOpen: rejected });
    press(two.querySelector("a[data-part=title]"));
    expect(rejected).toHaveBeenCalledTimes(1);
    // an unhandled rejection would fail the run
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});

const TEXT =
  "Run it:\n\n```sh\nnpm test\n```\n\n- then\n\n  ```ts\n  go()\n  ```\n\n> ```sh\n> npm run \u202eship\n> ```\n";

describe("codeActions", () => {
  it("asks about each block in reading order, nested ones too, and passes over one still arriving", () => {
    const asked: MarkdownCode[] = [];
    const ask: CodeActions = (block) => void asked.push(block);
    markdown({ text: TEXT, codeActions: ask });
    expect(asked.map((b) => [b.index, b.language, b.code])).toEqual([
      [0, "sh", "npm test"],
      [1, "ts", "go()"],
      [2, "sh", "npm run \u202eship"],
    ]);
    const run: CodeActions = () => [{ label: "Run", onAction: () => {} }];
    const half = "```sh\nrm -rf ./bui";
    expect(toHtml(markdown({ text: half, live: true, codeActions: run }))).not.toContain("data-code-action");
    expect(toHtml(markdown({ text: half, codeActions: run }))).toContain("data-code-action");
  });
  it("draws as before without it, and keeps an unchanged block's drawing with it", () => {
    const run: CodeActions = (b) => b.language === "sh" && [{ label: "Run", onAction: () => {} }];
    const plain = toHtml(markdown({ text: TEXT }));
    const first = markdown({ text: TEXT, codeActions: run });
    expect(toHtml(first)).not.toBe(plain);
    expect(markdown({ text: TEXT, codeActions: run }).children[1]).toBe(first.children[1]);
    expect(toHtml(markdown({ text: TEXT }))).toBe(plain);
  });
  it.each(["react", "svelte"] as const)("%s: a press hands over the block as written", (shell) => {
    const onAction = vi.fn();
    const codeActions: CodeActions = (b) => b.language === "sh" && [{ label: "Run", onAction }];
    const el =
      shell === "react"
        ? react(<Markdown text={TEXT} codeActions={codeActions} />)
        : svelte(SvelteMarkdown, { text: TEXT, codeActions });
    const buttons = el.querySelectorAll("[data-code-action]");
    expect([...buttons].map((b) => b.textContent)).toEqual(["Run", "Run"]);
    press(buttons[1]);
    // the mark that reorders letters is written out on the page; the app gets the text itself
    expect(el.textContent).toContain("<U+202E>");
    expect(onAction).toHaveBeenCalledWith({ code: "npm run \u202eship", language: "sh", index: 2 });
  });
  it("stops after its cleanup", () => {
    const onAction = vi.fn();
    const on = { text: TEXT, codeActions: () => [{ label: "Run", onAction }] };
    const el = host();
    el.innerHTML = toHtml(markdown(on));
    attachCodeActions(el, on)();
    el.querySelector<HTMLElement>("[data-code-action]")!.click();
    expect(onAction).not.toHaveBeenCalled();
  });
  it("gives a bare code block a header for its actions", () => {
    const html = toHtml(codeBlock({ code: "ls", actions: [{ label: "Run" }], copy: true }));
    expect(html.indexOf("data-code-action")).toBeLessThan(html.indexOf("data-copy="));
    expect(html).toContain('data-part="header"');
  });
});

it("width: auto lets a control stand beside others; full stays the default", () => {
  const names = (s: string) => s.split(" ");
  for (const make of [
    (width?: "auto") => inputClass({ width }),
    (width?: "auto") => SELECT.root(undefined, width),
    (width?: "auto") => INPUT_GROUP.root({ width }),
  ]) {
    expect(names(make())).toContain("w-full");
    expect(names(make("auto"))).not.toContain("w-full");
    expect(names(make("auto"))).toContain("max-w-full");
  }
  expect(names(inputClass({ width: "auto", class: "w-20" }))).not.toContain("w-auto");
});

it("text on a texture stands on the ground's colour, in ink", () => {
  expect(textureTextClass().split(" ")).toEqual(
    expect.arrayContaining(["bg-surface", "text-ink", "box-decoration-clone"]),
  );
  expect(textureTextClass({ ground: "paper" }).split(" ")).toContain("bg-paper");
  // the app's own ink wins
  expect(textureTextClass({ class: "text-ink-2" }).split(" ")).not.toContain("text-ink");
});
