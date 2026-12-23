// @vitest-environment jsdom
// PanZoom, mounted in both frameworks: the same props must give the same DOM facts and the same callbacks. The
// gestures themselves are the controller's (tests/pan-zoom.test.ts); here, what a shell adds: the frame's markup, the
// controls drawn from what the controller says, and props that change without starting the controller over.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PanZoomState } from "../src/core/ui/pan-zoom";
import { PanZoom } from "../src/react/pan-zoom";
import PanZoomHost from "./fixtures/PanZoomHost.svelte";
import { reactive } from "./fixtures/props.svelte";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const cleanups: (() => void)[] = [];
const cleanup = () => cleanups.splice(0).forEach((fn) => fn());
// The layout jsdom lacks, there before a shell mounts (the controller measures as it attaches): every frame is
// 400 × 300 and every content 800 × 600 at its own size.
beforeEach(() => {
  const is = (el: Element, part: string) => el.getAttribute("data-part") === part;
  const frame = (el: Element) =>
    el.getAttribute("role") === "group" && el.querySelector(":scope > [data-part=content]");
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
    return frame(this) ? 400 : 0;
  });
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
    return frame(this) ? 300 : 0;
  });
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
    return is(this, "content") ? 800 : 0;
  });
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
    return is(this, "content") ? 600 : 0;
  });
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  vi.restoreAllMocks();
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
/** Mutation observers report in a microtask; a timer turn is safely after it. */
const settle = () => act(() => new Promise<void>((r) => setTimeout(r)));
const classes = (el: Element | null | undefined) => (el?.getAttribute("class") ?? "").split(/\s+/);
const SHELLS = ["react", "svelte"] as const;

interface Case {
  label?: string;
  spotlight?: string;
  maxZoom?: number;
  onViewChange?: (state: PanZoomState) => void;
  things?: string[];
}
describe.each(SHELLS)("%s PanZoom", (shell) => {
  const panZoom = (initial: Case = {}) => {
    const { el, set } =
      shell === "react"
        ? react(
            ({ label = "The yard", spotlight, maxZoom, onViewChange, things = [] }: Case) => (
              <PanZoom
                label={label}
                spotlight={spotlight}
                maxZoom={maxZoom}
                onViewChange={onViewChange}
                className="h-96"
                id="yard"
                data-kind="scene"
              >
                {things.map((id) => (
                  <button key={id} type="button" data-select={id}>
                    {id}
                  </button>
                ))}
              </PanZoom>
            ),
            initial,
          )
        : svelte(PanZoomHost, initial);
    const frame = el.firstElementChild as HTMLDivElement;
    const content = frame.querySelector<HTMLElement>(":scope > [data-part=content]")!;
    const controls = frame.querySelector<HTMLElement>(":scope > [data-part=controls]")!;
    const button = (zoom: string) => controls.querySelector<HTMLElement>(`[data-zoom=${zoom}]`)!;
    return { el, frame, content, controls, button, set, readout: () => controls.querySelector("[data-part=zoom]")! };
  };

  it("renders a named group that clips its content, with the controls after it, and forwards native attributes", () => {
    const { el, frame, content, controls } = panZoom({ things: ["build", "ship"] });
    expect(el.children.length).toBe(1);
    expect(frame.getAttribute("role")).toBe("group");
    expect(frame.getAttribute("aria-label")).toBe("The yard");
    expect(frame.id).toBe("yard");
    expect(frame.getAttribute("data-kind")).toBe("scene");
    expect(classes(frame)).toEqual(expect.arrayContaining(["relative", "overflow-hidden", "touch-none", "h-96"]));
    expect([...frame.children]).toEqual([content, controls]);
    expect(classes(content)).toEqual(expect.arrayContaining(["absolute", "w-max", "origin-top-left"]));
    expect([...content.children].map((c) => c.getAttribute("data-select"))).toEqual(["build", "ship"]);
    expect(controls.getAttribute("role")).toBe("group");
    expect([...controls.querySelectorAll("button")].map((b) => b.getAttribute("data-zoom"))).toEqual([
      "out",
      "in",
      "fit",
    ]);
    expect(frame.hasAttribute("data-spotlight")).toBe(false);
  });

  it("fits its content as it mounts and shows that in the controls", () => {
    const onViewChange = vi.fn();
    const { content, button, readout } = panZoom({ onViewChange });
    expect(content.style.transform).toBe("translate(0px) scale(0.5)");
    expect(readout().textContent).toBe("50%");
    expect(button("fit").getAttribute("aria-disabled")).toBe("true");
    expect(onViewChange.mock.calls).toEqual([[{ scale: 0.5, fitted: true }]]);
  });

  it("the buttons move the view and the controls follow; Fit hands it back", () => {
    const onViewChange = vi.fn();
    const { content, button, readout } = panZoom({ onViewChange });
    user(() => button("in").click());
    expect(readout().textContent).toBe("65%");
    expect(content.style.transform).toContain("scale(0.65)");
    expect(button("fit").hasAttribute("aria-disabled")).toBe(false);
    expect(onViewChange).toHaveBeenLastCalledWith({ scale: 0.5 * 1.3, fitted: false });
    user(() => button("fit").click());
    expect(readout().textContent).toBe("50%");
    expect(content.style.transform).toBe("translate(0px) scale(0.5)");
    expect(button("fit").getAttribute("aria-disabled")).toBe("true");
    expect(onViewChange).toHaveBeenLastCalledWith({ scale: 0.5, fitted: true });
    // the same buttons throughout: a press does not lose the focus to a new element
    const fit = button("fit");
    user(() => button("out").click());
    expect(button("fit")).toBe(fit);
  });

  it("carries the spotlight on the frame, where the controller reads it", async () => {
    const { frame, content, set } = panZoom({ things: ["build", "ship"], spotlight: "ship" });
    expect(frame.getAttribute("data-spotlight")).toBe("ship");
    set({ spotlight: "build" });
    expect(frame.getAttribute("data-spotlight")).toBe("build");
    set({ spotlight: undefined });
    await settle();
    expect(frame.hasAttribute("data-spotlight")).toBe(false);
    expect(content.style.transform).toBe("translate(0px) scale(0.5)");
  });

  it("new props do not start the controller over: the reader keeps their view, and the latest callback and limit are used", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { content, button, set } = panZoom({ onViewChange: first });
    user(() => button("in").click());
    const theirs = content.style.transform;
    set({ onViewChange: second, label: "The yard, by night", maxZoom: 0.7 });
    expect(content.style.transform).toBe(theirs);
    expect(second).not.toHaveBeenCalled();
    for (let i = 0; i < 6; i++) user(() => button("in").click());
    expect(content.style.transform).toContain("scale(0.7)");
    expect(second).toHaveBeenLastCalledWith({ scale: 0.7, fitted: false });
    expect(first).toHaveBeenCalledTimes(2);
  });

  it("lets the content go when it unmounts", () => {
    const { frame, content, button } = panZoom();
    user(() => button("in").click());
    cleanup();
    expect(content.style.transform).toBe("");
    const event = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 40 });
    frame.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
});
