// @vitest-environment jsdom
// The shells, mounted. Core tests cannot see what a framework does with props, keys and reconciliation.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runTape } from "../src/core/charts/run-tape";
import { h } from "../src/core/vnode";
import { Button } from "../src/react/button";
import { Callout } from "../src/react/callout";
import { Checkbox } from "../src/react/checkbox";
import { Switch } from "../src/react/switch";
import { render } from "../src/react/view";
import SvelteCallout from "../src/svelte/Callout.svelte";
import View from "../src/svelte/View.svelte";
import ButtonForm from "./fixtures/ButtonForm.svelte";
import { reactive } from "./fixtures/props.svelte";
import ControlsForm from "./fixtures/ControlsForm.svelte";
import TabsFixture from "./fixtures/TabsFixture.svelte";
import TooltipField from "./fixtures/TooltipField.svelte";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((fn) => fn());
  document.body.innerHTML = "";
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

const click = (el: Element | null) => act(() => (el as HTMLElement).click());

describe.each(["react", "svelte"] as const)("%s Button while pending", (shell) => {
  const setup = (props: { pending?: boolean; disabled?: boolean }) => {
    const onsubmit = vi.fn();
    const { el } =
      shell === "react"
        ? react(
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onsubmit();
              }}
            >
              <Button type="submit" {...props}>
                Save
              </Button>
            </form>,
          )
        : svelte(ButtonForm, { ...props, onsubmit });
    return { onsubmit, button: el.querySelector("button")! };
  };
  it("an ordinary submit button submits", () => {
    const { onsubmit, button } = setup({});
    click(button);
    expect(onsubmit).toHaveBeenCalledTimes(1);
  });
  it("a pending submit button does not submit again, and stays focusable", () => {
    const { onsubmit, button } = setup({ pending: true });
    click(button);
    click(button);
    expect(onsubmit).not.toHaveBeenCalled();
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(button.disabled).toBe(false);
  });
  it("an explicitly disabled button is natively disabled", () => {
    const { onsubmit, button } = setup({ disabled: true });
    click(button);
    expect(button.disabled).toBe(true);
    expect(onsubmit).not.toHaveBeenCalled();
  });
});

describe.each(["react", "svelte"] as const)("%s Callout", (shell) => {
  const draw = (props: { live?: boolean }) =>
    (shell === "react"
      ? react(<Callout status="failed" title="Build failed" {...props} />)
      : svelte(SvelteCallout, { status: "failed", title: "Build failed", ...props })
    ).el.firstElementChild as HTMLElement;

  it("announces itself unless told the surroundings already do: live={false} writes no role and no stray attribute", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(draw({}).getAttribute("role")).toBe("alert");
    expect(draw({ live: true }).getAttribute("role")).toBe("alert");
    const quiet = draw({ live: false });
    expect(quiet.hasAttribute("role")).toBe(false);
    expect(quiet.hasAttribute("live")).toBe(false);
    expect(quiet.textContent).toContain("Build failed");
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    error.mockRestore();
    warn.mockRestore();
  });
});

describe.each(["react", "svelte"] as const)("%s Checkbox and Switch in a form", (shell) => {
  it("forward native attributes, so they take part in form data and validation", () => {
    const { el } =
      shell === "react"
        ? react(
            <form>
              <Checkbox name="review" value="yes" defaultChecked required aria-describedby="why">
                Review
              </Checkbox>
              <Switch name="live" defaultChecked>
                Live
              </Switch>
            </form>,
          )
        : svelte(ControlsForm);
    const data = new FormData(el.querySelector("form")!);
    expect(data.get("review")).toBe("yes");
    expect(data.get("live")).toBe("on");
    const box = el.querySelector<HTMLInputElement>('input[name="review"]')!;
    expect(box.required).toBe(true);
    expect(box.getAttribute("aria-describedby")).toBe("why");
    expect(el.querySelector('input[name="live"]')?.getAttribute("role")).toBe("switch");
  });
});

describe("svelte Tabs", () => {
  const tabs = (el: Element) =>
    [...el.querySelectorAll<HTMLButtonElement>('[role="tab"]')].map(
      (t) => `${t.dataset.tab}${t.disabled ? "(off)" : ""}:${t.tabIndex}`,
    );
  const panel = (el: Element) => el.querySelector('[role="tabpanel"]')?.textContent?.trim();

  it("starts on the first tab", () => {
    const { el } = svelte(TabsFixture);
    expect(tabs(el)).toEqual(["a:0", "b:-1", "c:-1"]);
    expect(panel(el)).toBe("Panel a");
  });
  it("skips a disabled first tab, so the list keeps a keyboard entry point", () => {
    const { el } = svelte(TabsFixture, { disabled: ["a"] });
    expect(tabs(el)).toEqual(["a(off):-1", "b:0", "c:-1"]);
    expect(panel(el)).toBe("Panel b");
  });
  it("ignores a selection that is disabled or does not exist", () => {
    expect(panel(svelte(TabsFixture, { selected: "c", disabled: ["c"] }).el)).toBe("Panel a");
    expect(panel(svelte(TabsFixture, { selected: "zz" }).el)).toBe("Panel a");
    expect(panel(svelte(TabsFixture, { selected: "c" }).el)).toBe("Panel c");
  });
  it("has no tab stop and no panel when every tab is disabled", () => {
    const { el } = svelte(TabsFixture, { disabled: ["a", "b", "c"] });
    expect(tabs(el).every((t) => t.endsWith(":-1"))).toBe(true);
    expect(panel(el)).toBeUndefined();
  });
  it("moves on when the current tab is disabled or removed after mounting", () => {
    const { el, set } = svelte(TabsFixture, { selected: "b", disabled: [] as string[], hidden: [] as string[] });
    expect(panel(el)).toBe("Panel b");
    set({ disabled: ["b"] });
    expect(tabs(el)).toEqual(["a:0", "b(off):-1", "c:-1"]);
    expect(panel(el)).toBe("Panel a");
    set({ hidden: ["a"] });
    expect(tabs(el)).toEqual(["b(off):-1", "c:0"]);
    expect(panel(el)).toBe("Panel c");
  });
  it("arrow keys move between enabled tabs only, and clicking selects", () => {
    const { el } = svelte(TabsFixture, { disabled: ["b"] });
    const [a, , c] = el.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    a.focus();
    a.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    flushSync();
    expect(document.activeElement).toBe(c);
    expect(panel(el)).toBe("Panel c");
    a.click();
    flushSync();
    expect(panel(el)).toBe("Panel a");
  });
  it("an arrow key brings the tab it moves to into view, for a list that scrolls sideways", () => {
    const { el } = svelte(TabsFixture);
    const [a, b] = el.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    // jsdom has no layout, so the call is what can be seen: on the tab that took focus, and only as far as needed
    const revealed: [Element, unknown][] = [];
    Element.prototype.scrollIntoView = function (this: Element, options?: unknown) {
      revealed.push([this, options]);
    };
    cleanups.push(() => delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView);
    a.focus();
    a.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    flushSync();
    expect(document.activeElement).toBe(b);
    expect(revealed).toEqual([[b, { block: "nearest", inline: "nearest" }]]);
  });
});

describe("svelte Tooltip", () => {
  it("adds its id to the trigger's descriptions instead of replacing them, and removes only its own", () => {
    const { el } = svelte(TooltipField);
    const input = el.querySelector("#first")!;
    const tip = el.querySelector('[role="tooltip"]')!;
    expect(input.getAttribute("aria-describedby")).toBe(`hint ${tip.id}`);
    cleanups.splice(0).forEach((fn) => fn());
    expect(input.getAttribute("aria-describedby")).toBe("hint");
  });
  it("follows the trigger when it is replaced", () => {
    const { el, set } = svelte(TooltipField, { swap: false });
    set({ swap: true });
    const button = el.querySelector("#second")!;
    button.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    flushSync();
    expect(button.getAttribute("aria-describedby")).toBe(el.querySelector('[role="tooltip"]')!.id);
  });
});

describe("keys", () => {
  const node = () =>
    runTape({ label: "Runs", runs: [{ id: "1", status: "done", duration: 3 }] }, { width: 200, pointer: null, id: "k" })
      .svg;
  it("react: an explicit key never collides with a positional one", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    react(<div>{render(node())}</div>);
    react(<div>{render(h("ul", null, h("li", { key: "1" }, "keyed"), h("li", null, "plain")))}</div>);
    expect(error.mock.calls.filter((c) => String(c[0]).includes("same key"))).toEqual([]);
    error.mockRestore();
  });
  it("svelte: the same, and the keyed list renders", () => {
    const { el } = svelte(View, {
      node: h("ul", null, h("li", { key: "i:1" }, "keyed"), h("li", null, "plain"), h("li", null, "last")),
    });
    expect([...el.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["keyed", "plain", "last"]);
  });
});

describe.each(["react", "svelte"] as const)("%s IsoScene with two of one machine", (shell) => {
  it("draws both, with their keyed labels, without a key clash", async () => {
    const { isoBox, isoFloor, isoGroup, isoLabel } = await import("../src/core");
    const { IsoScene } = await import("../src/react/iso-scene");
    const SvelteIsoScene = (await import("../src/svelte/IsoScene.svelte")).default;
    // a machine an app builds once and places twice: its label keyed inside it
    const machine = (at: [number, number, number], key: string) =>
      isoGroup({ at, size: [1, 1], height: 1, key }, [
        isoBox({ at: [0, 0, 0], size: [1, 1, 1] }),
        isoLabel({ key: "tag", at: [0.5, 0.5, 1.2], title: key }),
      ]);
    const props = {
      extent: [5, 3, 2] as [number, number, number],
      label: "Two machines",
      parts: [isoFloor({ size: [5, 3] }), machine([0.5, 0.5, 0], "m1"), machine([3, 0.5, 0], "m2")],
    };
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { el } = shell === "react" ? react(<IsoScene {...props} />) : svelte(SvelteIsoScene, props);
    expect(el.textContent).toContain("m1");
    expect(el.textContent).toContain("m2");
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});
