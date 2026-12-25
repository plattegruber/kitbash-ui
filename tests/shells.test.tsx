// @vitest-environment jsdom
// The shells, mounted. Core tests cannot see what a framework does with props, keys and reconciliation.
import { act, useLayoutEffect, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runTape } from "../src/core/charts/run-tape";
import { h } from "../src/core/vnode";
import { Button } from "../src/react/button";
import { Callout } from "../src/react/callout";
import { Checkbox } from "../src/react/checkbox";
import { moveCard, type BoardCard } from "../src/core/ui/board";
import { Board } from "../src/react/board";
import { DataTable } from "../src/react/data-table";
import { WorkOrderList } from "../src/react/work-order-list";
import { Switch } from "../src/react/switch";
import { Tooltip } from "../src/react/tooltip";
import { render } from "../src/react/view";
import SvelteCallout from "../src/svelte/Callout.svelte";
import SvelteBoard from "../src/svelte/Board.svelte";
import SvelteDataTable from "../src/svelte/DataTable.svelte";
import SvelteWorkOrderList from "../src/svelte/WorkOrderList.svelte";
import View from "../src/svelte/View.svelte";
import ButtonForm from "./fixtures/ButtonForm.svelte";
import { Job, jobs } from "./fixtures/floor-job.svelte";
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
  return { el, set, props };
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

describe.each(["react", "svelte"] as const)("%s DataTable, selectable", (shell) => {
  const columns = [{ id: "n", label: "Name", sortable: true }];
  const rows = (ids: string[]) => ids.map((id) => ({ id, cells: { n: id } }));
  const setup = (onSelect: (id: string) => void, onSort: (column: string) => void) => {
    if (shell === "react") {
      const draw = (ids: string[]) => (
        <DataTable label="Movers" columns={columns} rows={rows(ids)} selected="b" onSelect={onSelect} onSort={onSort} />
      );
      const { el, rerender } = react(draw(["a", "b", "c"]));
      return { el, show: (ids: string[]) => rerender(draw(ids)) };
    }
    const { el, set } = svelte(SvelteDataTable, {
      label: "Movers",
      columns,
      rows: rows(["a", "b", "c"]),
      selected: "b",
      onSelect,
      onSort,
    });
    return { el, show: (ids: string[]) => set({ rows: rows(ids) }) };
  };
  const focused = () => document.activeElement?.getAttribute("data-select") ?? document.activeElement?.tagName;

  it("when the focused row leaves, focus goes to the row now in its place, not to the page", async () => {
    const { el, show } = setup(
      () => {},
      () => {},
    );
    el.querySelector<HTMLElement>('[data-select="b"]')!.focus();
    show(["a", "c"]);
    await Promise.resolve();
    expect(focused()).toBe("c");
    // re-sorted, it stays on its own row
    show(["c", "a"]);
    await Promise.resolve();
    expect(focused()).toBe("c");
  });
  it("reports a press on a row or a sortable header", () => {
    const onSelect = vi.fn();
    const onSort = vi.fn();
    const { el } = setup(onSelect, onSort);
    click(el.querySelector('tbody tr[data-id="c"] td'));
    click(el.querySelector('[data-sort="n"]'));
    expect(onSelect.mock.calls).toEqual([["c"]]);
    expect(onSort.mock.calls).toEqual([["n"]]);
  });
});

// A Svelte keyed each re-inserts the cards it moves, which drops their focus: a reorder alone used to lose it
describe.each(["react", "svelte"] as const)("%s Board keeps focus as the app changes the cards", (shell) => {
  const columns = [
    { id: "a", label: "A" },
    { id: "b", label: "B" },
    { id: "c", label: "C" },
  ];
  const card = (id: string, column: string): BoardCard => ({ id, title: id, column, status: "queued" });
  const start = [card("C-1", "a"), card("C-2", "a"), card("C-3", "b")];
  const setup = () => {
    if (shell === "react") {
      const draw = (cards: BoardCard[]) => <Board label="Line" columns={columns} cards={cards} onMove={() => {}} />;
      const { el, rerender } = react(draw(start));
      return { el, show: (cards: BoardCard[]) => rerender(draw(cards)) };
    }
    const { el, set } = svelte(SvelteBoard, { label: "Line", columns, cards: start, onMove: () => {} });
    return { el, show: (cards: BoardCard[]) => set({ cards }) };
  };
  const focused = () => document.activeElement?.getAttribute("data-card") ?? document.activeElement?.tagName;
  const settle = () => new Promise((r) => setTimeout(r));
  const at = (el: Element, id: string) =>
    el.querySelector(`[data-card="${id}"]`)?.closest("[data-column]")?.getAttribute("data-column");

  it("a reorder in the focused card's column, by it or past it, keeps focus on it", async () => {
    const { el, show } = setup();
    el.querySelector<HTMLElement>('[data-card="C-1"]')!.focus();
    let cards = moveCard(start, "C-2", "a", "C-1");
    show(cards);
    await settle();
    expect(focused()).toBe("C-1");
    cards = moveCard(cards, "C-1", "a");
    show(cards);
    await settle();
    expect(focused()).toBe("C-1");
  });
  it("focus on a card's own button stays on it through a reorder in its column, whichever card moves", async () => {
    const withRetry = start.map((c) => (c.id === "C-2" ? { ...c, actions: [{ id: "retry", label: "Retry" }] } : c));
    const { el, show } = setup();
    show(withRetry);
    const retry = el.querySelector<HTMLElement>('[data-card="C-2"] [data-action="retry"]')!;
    retry.focus();
    let cards = moveCard(withRetry, "C-2", "a", "C-1");
    show(cards);
    await settle();
    expect(document.activeElement).toBe(retry);
    cards = moveCard(cards, "C-1", "a", "C-2");
    show(cards);
    await settle();
    expect(document.activeElement).toBe(retry);
  });
  it("a card the app moves to another column keeps focus; one it removes hands it to its neighbour", async () => {
    const { el, show } = setup();
    el.querySelector<HTMLElement>('[data-card="C-1"]')!.focus();
    const moved = moveCard(start, "C-1", "c");
    show(moved);
    await settle();
    expect(focused()).toBe("C-1");
    expect(at(el, "C-1")).toBe("c");
    el.querySelector<HTMLElement>('[data-card="C-2"]')!.focus();
    show(moved.filter((c) => c.id !== "C-2"));
    await settle();
    // its column is empty now: the nearest column's first card
    expect(focused()).toBe("C-3");
  });
});

describe.each(["react", "svelte"] as const)("%s WorkOrderList, selectable", (shell) => {
  const items = (ids: string[]) => ids.map((id) => ({ id, title: id, status: "queued" as const }));
  const setup = (onSelect: (id: string) => void) => {
    if (shell === "react") {
      const draw = (ids: string[]) => <WorkOrderList items={items(ids)} onSelect={onSelect} />;
      const { el, rerender } = react(draw(["a", "b", "c"]));
      return { el, show: (ids: string[]) => rerender(draw(ids)) };
    }
    const { el, set } = svelte(SvelteWorkOrderList, { items: items(["a", "b", "c"]), onSelect });
    return { el, show: (ids: string[]) => set({ items: items(ids) }) };
  };
  const focused = () => document.activeElement?.getAttribute("data-id") ?? document.activeElement?.tagName;
  const settle = () => new Promise((r) => setTimeout(r));

  it("keeps focus on its row when rows move, and hands it on when the row leaves", async () => {
    const { el, show } = setup(() => {});
    el.querySelector<HTMLElement>('[data-id="a"]')!.focus();
    show(["b", "c", "a"]);
    await settle();
    expect(focused()).toBe("a");
    show(["b", "c"]);
    await settle();
    expect(focused()).toBe("c");
  });
  it("reports a press on a row", () => {
    const onSelect = vi.fn();
    const { el } = setup(onSelect);
    click(el.querySelector('[data-id="b"] [data-part="title"]'));
    expect(onSelect.mock.calls).toEqual([["b"]]);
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

describe("react Tooltip", () => {
  it("opens on hover after openDelay, in seconds (0.3 by default), as the Svelte Tooltip does", () => {
    vi.useFakeTimers();
    cleanups.push(() => vi.useRealTimers());
    const hoverAfter = (openDelay: number | undefined, ms: number) => {
      const { el } = react(
        <Tooltip content="Shortcut: R" openDelay={openDelay}>
          <button>Go</button>
        </Tooltip>,
      );
      const button = el.querySelector("button")!;
      act(() => {
        // React Aria opens a tooltip on hover only once it has seen the pointer move
        document.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse" }));
        button.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }));
      });
      act(() => vi.advanceTimersByTime(ms));
      const shown = document.querySelector('[role="tooltip"]') !== null;
      act(() => button.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, pointerType: "mouse" })));
      cleanups.pop()!();
      // past React Aria's cooldown, so the next tooltip is not shown at once as a warmed-up one
      act(() => vi.advanceTimersByTime(2000));
      return shown;
    };
    expect(hoverAfter(undefined, 290)).toBe(false);
    expect(hoverAfter(undefined, 310)).toBe(true);
    expect(hoverAfter(1, 990)).toBe(false);
    expect(hoverAfter(1, 1010)).toBe(true);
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
  it("takes markup as its content (a snippet), as React takes a ReactNode", () => {
    const { el } = svelte(TooltipField, { rich: true });
    const tip = el.querySelector('[role="tooltip"]')!;
    expect(tip.querySelector("kbd")?.textContent).toBe("R");
    expect(tip.textContent).toBe("Shortcut: R");
  });
  it("opens on hover after openDelay, in seconds (0.3 by default), and at once on focus", () => {
    vi.useFakeTimers();
    cleanups.push(() => vi.useRealTimers());
    const { el, set } = svelte(TooltipField);
    const wrap = el.querySelector('[role="presentation"]')!;
    const tip = el.querySelector('[role="tooltip"]')!;
    const hover = (ms: number) => {
      wrap.dispatchEvent(new Event("pointerenter"));
      vi.advanceTimersByTime(ms);
      flushSync();
    };
    const shown = () => !tip.classList.contains("hidden");
    hover(299);
    expect(shown()).toBe(false);
    hover(300);
    expect(shown()).toBe(true);
    wrap.dispatchEvent(new Event("pointerleave"));
    flushSync();
    set({ openDelay: 1 });
    hover(999);
    expect(shown()).toBe(false);
    vi.advanceTimersByTime(1);
    flushSync();
    expect(shown()).toBe(true);
    wrap.dispatchEvent(new Event("pointerleave"));
    el.querySelector("#first")!.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    vi.advanceTimersByTime(0);
    flushSync();
    expect(shown()).toBe(true);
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

describe.each(["react", "svelte"] as const)("%s with a key two siblings share", (shell) => {
  const list = (order: string[]) =>
    h(
      "ul",
      null,
      order.map((text) => h("li", { key: text[0] }, text)),
    );
  it("draws every child, in order, across an update, without a clash", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const texts = (el: Element) => [...el.querySelectorAll("li")].map((li) => li.textContent);
    const first = list(["A one", "B two", "A three"]);
    const next = list(["A three", "A one", "C four", "B two", "A five"]);
    if (shell === "react") {
      const { el, rerender } = react(<div>{render(first)}</div>);
      expect(texts(el)).toEqual(["A one", "B two", "A three"]);
      rerender(<div>{render(next)}</div>);
      expect(texts(el)).toEqual(["A three", "A one", "C four", "B two", "A five"]);
    } else {
      const { el, set } = svelte(View, { node: first });
      expect(texts(el)).toEqual(["A one", "B two", "A three"]);
      set({ node: next });
      expect(texts(el)).toEqual(["A three", "A one", "C four", "B two", "A five"]);
    }
    expect(errors.mock.calls.filter((c) => /same key|duplicate/i.test(String(c[0])))).toEqual([]);
    errors.mockRestore();
  });
  it("a FactoryFloor given two items with one id draws them all", async () => {
    const { FactoryFloor } = await import("../src/react/factory-floor");
    const SvelteFactoryFloor = (await import("../src/svelte/FactoryFloor.svelte")).default;
    const props = {
      title: "Repeated ids",
      stations: [
        { id: "build", label: "Build", status: "running" as const },
        { id: "test", label: "Test", status: "idle" as const },
        { id: "test-2", label: "Test again", status: "idle" as const },
      ],
      items: [
        { id: "w1", at: "build", status: "running" as const },
        { id: "w1", at: "build", status: "queued" as const },
      ],
      onSelect: () => {},
    };
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { el } = shell === "react" ? react(<FactoryFloor {...props} />) : svelte(SvelteFactoryFloor, props);
    expect(el.querySelectorAll('[data-select="w1"][role="button"]')).toHaveLength(2);
    expect(el.textContent).toContain("Test again");
    expect(errors.mock.calls.filter((c) => /same key|duplicate/i.test(String(c[0])))).toEqual([]);
    errors.mockRestore();
  });
  it("a FactoryFloor keeps the crates waiting at a station in their places when another arrives", async () => {
    const { FactoryFloor } = await import("../src/react/factory-floor");
    const SvelteFactoryFloor = (await import("../src/svelte/FactoryFloor.svelte")).default;
    const stations = [
      { id: "intake", label: "Intake", status: "done" as const, variant: "dock" as const },
      { id: "build", label: "Build", status: "running" as const },
    ];
    // the app keeps its list by id, not by arrival: A, the first, moves on to build after B and C wait there
    const items = (a: string) => [
      { id: "A", at: a },
      { id: "B", at: "build" },
      { id: "C", at: "build" },
    ];
    const props = (a: string) => ({ stations, items: items(a), onSelect: () => {} });
    /** Where each crate's button stands: its home lane's outer move. */
    const where = (el: Element) =>
      Object.fromEntries(
        [...el.querySelectorAll<SVGElement>('[data-select][role="button"][data-place]')].map((g) => [
          g.getAttribute("data-select"),
          g.getAttribute("data-place"),
        ]),
      );
    let el: HTMLElement, update: (a: string) => void;
    if (shell === "react") {
      const mounted = react(<FactoryFloor {...props("intake")} />);
      el = mounted.el;
      update = (a) => mounted.rerender(<FactoryFloor {...props(a)} />);
    } else {
      const mounted = svelte(SvelteFactoryFloor, props("intake"));
      el = mounted.el;
      update = (a) => mounted.set({ items: items(a) });
    }
    expect(where(el)).toEqual({ A: "intake 0", B: "build 0", C: "build 1" });
    update("build");
    expect(where(el)).toEqual({ B: "build 0", C: "build 1", A: "build 2" });
  });
  it("a FactoryFloor puts an item the app moved by changing it in place at the back of its row", async () => {
    const { FactoryFloor } = await import("../src/react/factory-floor");
    const SvelteFactoryFloor = (await import("../src/svelte/FactoryFloor.svelte")).default;
    const stations = [
      { id: "intake", label: "Intake", status: "done" as const, variant: "dock" as const },
      { id: "build", label: "Build", status: "running" as const },
    ];
    const where = (el: Element) =>
      Object.fromEntries(
        [...el.querySelectorAll<SVGElement>('[data-select][role="button"][data-place]')].map((g) => [
          g.getAttribute("data-select"),
          g.getAttribute("data-place"),
        ]),
      );
    const start = () => [
      { id: "A", at: "intake" },
      { id: "B", at: "build" },
      { id: "C", at: "build" },
    ];
    let el: HTMLElement, move: () => void;
    if (shell === "react") {
      // a React app that changes the item and passes a new array
      const items = start();
      const mounted = react(<FactoryFloor stations={stations} items={items} onSelect={() => {}} />);
      el = mounted.el;
      move = () => {
        items[0].at = "build";
        mounted.rerender(<FactoryFloor stations={stations} items={[...items]} onSelect={() => {}} />);
      };
    } else {
      // a Svelte app that changes its `$state` list in place
      const mounted = svelte(SvelteFactoryFloor, { stations, items: start(), onSelect: () => {} });
      el = mounted.el;
      move = () => {
        mounted.props.items[0].at = "build";
        flushSync();
      };
    }
    expect(where(el)).toEqual({ A: "intake 0", B: "build 0", C: "build 1" });
    move();
    expect(where(el)).toEqual({ B: "build 0", C: "build 1", A: "build 2" });
  });
  it("a FactoryFloor draws items that are instances of a class with `$state` fields, and moves them", async () => {
    const { FactoryFloor } = await import("../src/react/factory-floor");
    const SvelteFactoryFloor = (await import("../src/svelte/FactoryFloor.svelte")).default;
    const stations = [
      { id: "intake", label: "Intake", status: "done" as const, variant: "dock" as const },
      { id: "build", label: "Build", status: "running" as const },
    ];
    const where = (el: Element) =>
      Object.fromEntries(
        [...el.querySelectorAll<SVGElement>('[data-select][role="button"][data-place]')].map((g) => [
          g.getAttribute("data-select"),
          g.getAttribute("data-place"),
        ]),
      );
    // their fields are accessors on the class, not the object's own: a copy made by spreading one would be empty
    const items = jobs([new Job("A", "intake", "failed"), new Job("B", "build"), new Job("C", "build")]);
    let el: HTMLElement;
    if (shell === "react") {
      const mounted = react(<FactoryFloor stations={stations} items={items} onSelect={() => {}} />);
      el = mounted.el;
      items[0].at = "build";
      mounted.rerender(<FactoryFloor stations={stations} items={[...items]} onSelect={() => {}} />);
    } else {
      el = svelte(SvelteFactoryFloor, { stations, items, onSelect: () => {} }).el;
      expect(where(el)).toEqual({ A: "intake 0", B: "build 0", C: "build 1" });
      items[0].at = "build";
      flushSync();
    }
    expect(where(el)).toEqual({ B: "build 0", C: "build 1", A: "build 2" });
    expect(el.querySelector('[data-select="A"][aria-label]')?.getAttribute("aria-label")).toMatch(/^A, failed/);
  });
  it("a FactoryFloor passes its `label` on as the scene's name, and names itself from its stations without one", async () => {
    const { FactoryFloor } = await import("../src/react/factory-floor");
    const SvelteFactoryFloor = (await import("../src/svelte/FactoryFloor.svelte")).default;
    const stations = [{ id: "build", label: "Build", status: "running" as const }];
    const named = (props: { stations: typeof stations; label?: string }) => {
      const { el } = shell === "react" ? react(<FactoryFloor {...props} />) : svelte(SvelteFactoryFloor, props);
      return el.querySelector("svg[aria-label]")?.getAttribute("aria-label");
    };
    expect(named({ stations, label: "Line 3, building" })).toBe("Line 3, building");
    expect(named({ stations })).toMatch(/^Factory floor\. /);
  });
});

describe("react scene controllers attach before the first paint", () => {
  // A passive effect runs after the browser paints when a timer, a fetch or a store schedules the render: one frame
  // would show every loop off the page's clock and a drawing deaf to a click. A layout effect runs before; one in a
  // later sibling sees what the scene's own layout effects did.
  const probe = (look: () => void) => {
    function Probe() {
      useLayoutEffect(look);
      return null;
    }
    return <Probe />;
  };
  const hit = (el: Element | null) => el?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  afterEach(() => {
    delete (Element.prototype as { getAnimations?: unknown }).getAnimations;
  });
  it("IsoScene and FactoryFloor: motion pinned and clicks answered", async () => {
    const { FactoryFloor } = await import("../src/react/factory-floor");
    const sync = vi.fn(() => []);
    (Element.prototype as { getAnimations?: unknown }).getAnimations = sync;
    const onSelect = vi.fn();
    const seen: { motion: number; selected: unknown[] }[] = [];
    react(
      <>
        <FactoryFloor
          title="Line"
          stations={[{ id: "build", label: "Build", status: "running" }]}
          items={[{ id: "w1", at: "build", status: "running" }]}
          onSelect={onSelect}
        />
        {probe(() => {
          hit(document.querySelector('[data-select="w1"][role="button"]'));
          seen.push({ motion: sync.mock.calls.length, selected: onSelect.mock.calls.map((c) => c[0]) });
        })}
      </>,
    );
    expect(seen[0].motion).toBeGreaterThan(0);
    expect(seen[0].selected).toEqual(["w1"]);
  });
  it("TaskGraph: clicks answered", async () => {
    const { TaskGraph } = await import("../src/react/task-graph");
    // the chart host measures its width; jsdom has no layout
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    cleanups.push(() => vi.unstubAllGlobals());
    const onSelect = vi.fn();
    const selected: unknown[][] = [];
    react(
      <>
        <TaskGraph label="Graph" nodes={[{ id: "a", label: "A", status: "done" }]} onSelect={onSelect} />
        {probe(() => {
          hit(document.querySelector('[data-select="a"]'));
          selected.push(onSelect.mock.calls.map((c) => c[0]));
        })}
      </>,
    );
    expect(selected[0]).toEqual(["a"]);
  });
});
