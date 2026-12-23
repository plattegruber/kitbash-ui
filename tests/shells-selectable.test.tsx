// @vitest-environment jsdom
// The shells, mounted: TaskGraph and FactoryFloor wire the selection controller once and call the latest `onSelect`;
// a Board's card links stay links.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Board } from "../src/react/board";
import { FactoryFloor } from "../src/react/factory-floor";
import { IsoScene } from "../src/react/iso-scene";
import { TaskGraph } from "../src/react/task-graph";
import { isoTower } from "../src/core/iso/buildings";
import { isoRover, type IsoRoverProps } from "../src/core/iso/rover";
import { setRouteStatus } from "../src/core/iso/route";
import { isoStation } from "../src/core/iso/station";
import SvelteBoard from "../src/svelte/Board.svelte";
import SvelteFactoryFloor from "../src/svelte/FactoryFloor.svelte";
import SvelteIsoScene from "../src/svelte/IsoScene.svelte";
import SvelteTaskGraph from "../src/svelte/TaskGraph.svelte";
import { PIN_FLOORS, PIN_PLAN } from "./fixtures/pinned-drawings";
import { reactive } from "./fixtures/props.svelte";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
beforeAll(() => {
  // the chart host measures its width; jsdom has no layout
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((fn) => fn());
  document.body.innerHTML = "";
});
const host = () => document.body.appendChild(document.createElement("div"));

type Props = Record<string, unknown>;
/** Mount a component in either shell; `set` changes props after mounting, as a parent would. */
function mountIn(
  shell: "react" | "svelte",
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  components: { react: (p: any) => ReactNode; svelte: any },
  initial: Props,
) {
  const el = host();
  if (shell === "react") {
    let root!: Root;
    let props = initial;
    const Component = components.react;
    act(() => {
      root = createRoot(el);
      root.render(<Component {...props} />);
    });
    cleanups.push(() => act(() => root.unmount()));
    return {
      el,
      set: (next: Props) => {
        props = { ...props, ...next };
        act(() => root.render(<Component {...props} />));
      },
    };
  }
  const props = reactive({ ...initial });
  const instance = mount(components.svelte, { target: el, props });
  flushSync();
  cleanups.push(() => unmount(instance));
  return {
    el,
    set: (next: Props) => {
      Object.assign(props, next);
      flushSync();
    },
  };
}
const act2 = (fn: () => void) => act(() => fn());
const click = (el: Element) =>
  act2(() => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
const enter = (el: Element) =>
  act2(() => el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));

describe.each(["react", "svelte"] as const)("%s TaskGraph", (shell) => {
  const components = { react: TaskGraph, svelte: SvelteTaskGraph };
  it("with onSelect: nodes are buttons; a click and Enter call the latest handler", () => {
    const first = vi.fn();
    const { el, set } = mountIn(shell, components, { nodes: PIN_PLAN, label: "Plan", onSelect: first });
    expect(el.querySelector("svg")!.getAttribute("role")).toBe("group");
    click(el.querySelector('[data-select="api"] rect')!);
    expect(first).toHaveBeenCalledWith("api");
    const second = vi.fn();
    set({ onSelect: second, selected: "api" });
    enter(el.querySelector('[data-select="ship"]')!);
    expect(second).toHaveBeenCalledWith("ship");
    expect(first).toHaveBeenCalledTimes(1);
    expect(el.querySelector('[data-select="api"]')!.getAttribute("aria-current")).toBe("true");
  });
  it("without it, one image with no buttons; links when nodes have an href", () => {
    const { el, set } = mountIn(shell, components, { nodes: PIN_PLAN, label: "Plan" });
    expect(el.querySelector("svg")!.getAttribute("role")).toBe("img");
    expect(el.querySelector("[tabindex]")).toBeNull();
    set({ nodes: PIN_PLAN.map((n) => ({ ...n, href: `#${n.id}` })) });
    expect(el.querySelectorAll("svg a[href]")).toHaveLength(PIN_PLAN.length);
  });
});

describe.each(["react", "svelte"] as const)("%s FactoryFloor", (shell) => {
  const components = { react: FactoryFloor, svelte: SvelteFactoryFloor };
  it("with onSelect and fit: stations and items select, the drawing takes the container's width", () => {
    const first = vi.fn();
    const { el, set } = mountIn(shell, components, { ...PIN_FLOORS[1], fit: true, onSelect: first });
    const svg = el.querySelector("svg")!;
    expect(svg.getAttribute("role")).toBe("group");
    expect(svg.hasAttribute("width")).toBe(false);
    click(el.querySelector('[role="button"][data-select="build"]')!);
    expect(first).toHaveBeenCalledWith("build");
    const second = vi.fn();
    set({ onSelect: second });
    enter(el.querySelector('[role="button"][data-select="WO-9"]')!);
    expect(second).toHaveBeenCalledWith("WO-9");
    expect(first).toHaveBeenCalledTimes(1);
  });
  it("is one stop for the keyboard across updates: the focused crate keeps focus when it moves", async () => {
    const items = PIN_FLOORS[1].items!;
    const { el, set } = mountIn(shell, components, { ...PIN_FLOORS[1], onSelect: () => {}, selected: "build" });
    const stops = () => [...el.querySelectorAll('[tabindex="0"]')].map((b) => b.getAttribute("data-select"));
    expect(stops()).toEqual(["build"]);
    (el.querySelector('[role="button"][data-select="WO-9"]') as SVGElement).focus();
    expect(stops()).toEqual(["WO-9"]);
    // WO-9 goes on to Review, and a new item arrives at Intake: the renderers draw it again
    set({
      items: [...items.map((i) => (i.id === "WO-9" ? { ...i, at: "review" } : i)), { id: "WO-11", at: "intake" }],
    });
    await act(() => new Promise((r) => setTimeout(r)));
    expect(document.activeElement?.getAttribute("data-select")).toBe("WO-9");
    expect(document.activeElement?.getAttribute("role")).toBe("button");
    expect(stops()).toEqual(["WO-9"]);
    // an update that changes nothing about the stops leaves them as they are
    set({ title: "LINE 1" });
    await act(() => new Promise((r) => setTimeout(r)));
    expect(stops()).toEqual(["WO-9"]);
  }, 30000); // three renders of a whole floor: slow on a busy machine
  it("without onSelect, one image and nothing to focus", () => {
    const { el } = mountIn(shell, components, { ...PIN_FLOORS[1] });
    expect(el.querySelector("svg")!.getAttribute("role")).toBe("img");
    expect(el.querySelector("[tabindex]")).toBeNull();
  });
});

describe.each(["react", "svelte"] as const)("%s IsoScene", (shell) => {
  it("a part's label with `select` is its button, and a click on the part's body selects it too", () => {
    const onSelect = vi.fn();
    const scene = {
      extent: [4, 4, 3],
      label: "Yard",
      parts: [isoTower({ at: [1, 1, 0], status: "running", label: { title: "Control", select: "ct" } })],
      onSelect,
    };
    const { el } = mountIn(shell, { react: IsoScene, svelte: SvelteIsoScene }, scene);
    const button = el.querySelector('[role="button"][aria-label="Control, running"]')!;
    expect(button).not.toBeNull();
    click(button.querySelector("rect")!);
    // the tower's own drawing: a target, hidden from assistive technology, not a second stop for the keyboard
    const body = el.querySelector('[data-select="ct"][aria-hidden="true"]')!;
    click(body.querySelector("path, polygon, rect")!);
    expect(onSelect.mock.calls).toEqual([["ct"], ["ct"]]);
  });
  it("onSelect makes the scene a group", () => {
    const scene = { extent: [2, 2, 1], label: "Scene", parts: [] };
    const { el, set } = mountIn(shell, { react: IsoScene, svelte: SvelteIsoScene }, scene);
    expect(el.querySelector("svg")!.getAttribute("role")).toBe("img");
    set({ onSelect: () => {} });
    // the shell decides from onSelect, as Board does `movable` from onMove
    expect(el.querySelector("svg")!.getAttribute("role")).toBe("group");
  });
  it("drawn again with one part changed: that part's markup changes, and every other element is kept", () => {
    const scene = (status: "running" | "failed") => ({
      extent: [6, 3, 2] as [number, number, number],
      label: "Line",
      parts: [
        isoStation({ at: [0, 0, 0], status: "running", code: "01" }),
        isoStation({ at: [3, 0, 0], status, code: "02" }),
      ],
    });
    const { el, set } = mountIn(shell, { react: IsoScene, svelte: SvelteIsoScene }, scene("running"));
    const before = [...el.querySelectorAll("svg *")];
    const html = el.innerHTML;
    set(scene("running"));
    expect(el.innerHTML).toBe(html);
    expect([...el.querySelectorAll("svg *")]).toEqual(before);
    set(scene("failed"));
    expect(el.innerHTML).not.toBe(html);
    expect(el.innerHTML).toContain("var(--color-fail)");
  });
  it("a rover passed on through setRouteStatus stops where it is and sets off from there", () => {
    // 8 s round a square of 16 screen-length units: at the page's 3 s, with 1 s of delay, half way round
    let rover: IsoRoverProps = {
      key: "cart",
      route: [
        [0, 0, 0],
        [2, 0, 0],
        [2, 2, 0],
        [0, 2, 0],
      ],
      period: 8,
      delay: 1,
    };
    const scene = () => ({ extent: [3, 3, 1], label: "Yard", parts: [isoRover(rover)] });
    const { el, set } = mountIn(shell, { react: IsoScene, svelte: SvelteIsoScene }, scene());
    const style = () => el.querySelector<SVGElement>("g[style*='offset-path']")!.getAttribute("style")!;
    // where it stands while still (a share of its path), and how far into its cycle it was at the page's time 0
    const still = () => Number(/offset-distance: ([\d.]+)%/.exec(style())?.[1]);
    const lag = () => Number(/animation: 8s linear (-?[\d.]+)s infinite iso-route/.exec(style())?.[1]);
    expect(lag()).toBe(-1);
    rover = setRouteStatus(rover, "idle", 3);
    set(scene());
    expect(still()).toBe(50);
    expect(style()).not.toContain("iso-route");
    // 20 s later it goes on from half way: at (23 + delay) s into its cycle, half way round
    rover = setRouteStatus(rover, "running", 23);
    set(scene());
    expect((((23 - lag()) % 8) + 8) % 8).toBeCloseTo(4);
    // stopped again 2 s on, it stands a quarter further round
    rover = setRouteStatus(rover, "blocked", 25);
    set(scene());
    expect(still()).toBe(75);
  });
});

describe.each(["react", "svelte"] as const)("%s Board with card links", (shell) => {
  it("a click on a card's link does not select the card; a click on the card does", () => {
    const onSelect = vi.fn();
    const { el } = mountIn(
      shell,
      { react: Board, svelte: SvelteBoard },
      {
        label: "Board",
        columns: [{ id: "c", label: "C" }],
        cards: [
          {
            id: "a",
            title: "T",
            column: "c",
            status: "running",
            href: "#a",
            badges: [{ label: "PR #1", href: "#pr-1" }],
          },
        ],
        onSelect,
        onMove: () => {},
      },
    );
    click(el.querySelector('a[data-part="link"]')!);
    click(el.querySelector('[data-part="badges"] a')!);
    expect(onSelect).not.toHaveBeenCalled();
    click(el.querySelector('[data-part="id"]')!);
    expect(onSelect).toHaveBeenCalledWith("a");
  });
});
