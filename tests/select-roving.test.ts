// @vitest-environment jsdom
// A selectable drawing is one stop for the keyboard (roving focus): Tab comes in on the selected thing, the arrow
// keys move to the nearest thing on screen, Home and End to the first and the last. And a small crate takes the
// pointer over a larger box than it draws.
import { afterEach, describe, expect, it, vi } from "vitest";
import { taskGraph, type TaskGraphProps } from "../src/core/charts/task-graph";
import { factoryFloor, type FactoryFloorProps } from "../src/core/iso/factory-floor";
import { isoScene } from "../src/core/iso/scene";
import { attachSelect, HIT_MIN, hitBox } from "../src/core/ui/selectable";
import { toHtml } from "../src/core/vnode";
import { PIN_FLOORS, PIN_PLAN } from "./fixtures/pinned-drawings";

const mount = (html: string) => {
  const root = document.createElement("div");
  root.innerHTML = html;
  document.body.append(root);
  return root;
};
const disposers: (() => void)[] = [];
afterEach(() => {
  disposers.splice(0).forEach((off) => off());
  document.body.innerHTML = "";
});
const key = (el: Element, k: string, init: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(e);
  return e;
};
const tick = () => new Promise((r) => setTimeout(r));
const stops = (root: Element) => [...root.querySelectorAll('[tabindex="0"]')];
const id = (el: Element | null) => el?.getAttribute("data-select") ?? el?.getAttribute("href") ?? null;

/** jsdom lays nothing out: each node's box on screen is the box of its press area, as a browser would measure it. */
function layOut(root: Element) {
  for (const press of root.querySelectorAll<SVGElement>('[data-select][role="button"], svg a[href]')) {
    const hit = press.querySelector('rect[pointer-events="all"]')!;
    const [x, y, width, height] = ["x", "y", "width", "height"].map((a) => Number(hit.getAttribute(a)));
    press.getBoundingClientRect = () => new DOMRect(x, y, width, height);
  }
}
const graph = (props: Partial<TaskGraphProps> = {}) => {
  const root = mount(
    toHtml(
      taskGraph({ nodes: PIN_PLAN, label: "Plan", selectable: true, ...props }, { width: 900, pointer: null, id: "t" })
        .svg,
    ),
  );
  layOut(root);
  disposers.push(attachSelect(root, {}));
  return root;
};
const floor = (props: Partial<FactoryFloorProps> = {}) =>
  mount(toHtml(isoScene(factoryFloor({ ...PIN_FLOORS[1], selectable: true, ...props }), "f")));

describe("one stop for the keyboard", () => {
  it("a whole floor is one stop; every button stays a button that assistive technology reads", () => {
    // forty items and six stations
    const items = Array.from({ length: 40 }, (_, i) => ({
      id: `WO-${i}`,
      at: PIN_FLOORS[1].stations[i % 6].id,
      status: "queued" as const,
    }));
    const root = floor({ items });
    const buttons = root.querySelectorAll('[role="button"][data-select]');
    expect(stops(root).length).toBe(buttons.length);
    disposers.push(attachSelect(root, {}));
    expect(stops(root)).toHaveLength(1);
    for (const b of buttons) {
      expect(b.getAttribute("aria-label")).toBeTruthy();
      expect(b.closest('[aria-hidden="true"]')).toBeNull();
    }
    expect([...buttons].filter((b) => b.getAttribute("tabindex") === "-1")).toHaveLength(buttons.length - 1);
  });

  it("Tab comes in on the selected thing, else on the first", () => {
    expect(id(stops(graph())[0])).toBe("spec");
    expect(id(stops(graph({ selected: "api" }))[0])).toBe("api");
    const root = floor({ selected: "WO-9" });
    disposers.push(attachSelect(root, {}));
    expect(id(stops(root)[0])).toBe("WO-9");
  });

  it("the stop follows a selection made while the keyboard is elsewhere", async () => {
    const root = graph({ selected: "api" });
    root.querySelector('[data-select="api"]')!.removeAttribute("aria-current");
    root.querySelector('[data-select="docs"]')!.setAttribute("aria-current", "true");
    await tick();
    expect(stops(root).map(id)).toEqual(["docs"]);
  });

  it("the arrow keys move to the nearest node that way on screen; Home and End to the first and the last", () => {
    const root = graph();
    const at = (k: string) => {
      const from = document.activeElement!;
      const e = key(from, k);
      expect(e.defaultPrevented).toBe(true);
      return id(document.activeElement);
    };
    root.querySelector<SVGElement>('[data-select="spec"]')!.focus();
    // across: spec, then the column of schema, fixtures and sign-in, whose middle one is in line with it
    expect(at("ArrowRight")).toBe("fixtures");
    expect(at("ArrowUp")).toBe("schema");
    expect(at("ArrowUp")).toBe("schema"); // nothing above: it stays, and the page does not scroll
    expect(at("ArrowDown")).toBe("fixtures");
    expect(at("ArrowDown")).toBe("ui");
    expect(at("ArrowRight")).toBe("api");
    // docs and tests stand as far above and below it: the first of them
    expect(at("ArrowRight")).toBe("docs");
    expect(at("ArrowDown")).toBe("tests");
    expect(at("ArrowLeft")).toBe("api");
    expect(at("End")).toBe("ship");
    expect(at("ArrowRight")).toBe("ship");
    expect(at("Home")).toBe("spec");
    expect(at("ArrowLeft")).toBe("spec");
    // the one with focus is the stop
    expect(at("ArrowRight")).toBe("fixtures");
    expect(stops(root).map(id)).toEqual(["fixtures"]);
  });

  /** Things at the given screen boxes, as `attachSelect` sees them; returns where each arrow from `from` goes. */
  const boxes = (at: Record<string, [number, number, number, number]>) => {
    const root = mount(
      `<svg>${Object.keys(at)
        .map((k) => `<g data-select="${k}" role="button" tabindex="0"><rect/></g>`)
        .join("")}</svg>`,
    );
    for (const el of root.querySelectorAll<SVGElement>("[data-select]")) {
      const [left, top, right, bottom] = at[el.dataset.select!];
      el.getBoundingClientRect = () => new DOMRect(left, top, right - left, bottom - top);
    }
    disposers.push(attachSelect(root, {}));
    return (from: string, k: string) => {
      const el = root.querySelector<SVGElement>(`[data-select="${from}"]`)!;
      el.focus();
      key(el, k);
      return id(document.activeElement);
    };
  };

  it("an arrow goes to the nearest thing that way, not to one almost straight below or above it", () => {
    // as drawn by three isoLabels: C level with A, far to its left; B a little left of A and well below it
    const go = boxes({ a: [361, 144, 389, 169], b: [358, 225, 386, 250], c: [140, 144, 167, 169] });
    expect(go("a", "ArrowLeft")).toBe("c");
    expect(go("a", "ArrowDown")).toBe("b");
    expect(go("a", "ArrowRight")).toBe("a");
    expect(go("a", "ArrowUp")).toBe("a");
    expect(go("c", "ArrowRight")).toBe("a");
    expect(go("b", "ArrowUp")).toBe("a");
  });

  it("up and down, an arrow goes to a thing below, not to one almost level with it", () => {
    // D a little below A and far to its right; E straight below A, further off
    const go = boxes({ a: [100, 100, 120, 110], d: [180, 104, 200, 114], e: [100, 290, 120, 300] });
    expect(go("a", "ArrowDown")).toBe("e");
    expect(go("a", "ArrowRight")).toBe("d");
    expect(go("e", "ArrowUp")).toBe("a");
    // from D nothing lies above, and A is a little above it: Up still goes there
    expect(go("d", "ArrowUp")).toBe("a");
  });

  it("with nothing that way, an arrow still goes to a thing on that side", () => {
    // B is a little left of A and well below it: no thing lies more left than down, yet Left still reaches B
    const go = boxes({ a: [361, 144, 389, 169], b: [330, 225, 358, 250] });
    expect(go("a", "ArrowLeft")).toBe("b");
    expect(go("b", "ArrowRight")).toBe("a");
    expect(go("a", "ArrowDown")).toBe("b");
  });

  it("leaves keys with a modifier, Escape and Tab alone", () => {
    const root = graph();
    const spec = root.querySelector<SVGElement>('[data-select="spec"]')!;
    spec.focus();
    for (const [k, init] of [
      ["ArrowRight", { shiftKey: true }],
      ["ArrowRight", { altKey: true }],
      ["End", { ctrlKey: true }],
      ["Home", { metaKey: true }],
      ["Escape", {}],
      ["Tab", {}],
    ] as const)
      expect(key(spec, k, init).defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(spec);
  });

  it("Enter selects the node the arrows reached", () => {
    const root = mount(
      toHtml(
        taskGraph({ nodes: PIN_PLAN, label: "Plan", selectable: true }, { width: 900, pointer: null, id: "t" }).svg,
      ),
    );
    layOut(root);
    const onSelect = vi.fn();
    disposers.push(attachSelect(root, { onSelect }));
    root.querySelector<SVGElement>('[data-select="spec"]')!.focus();
    key(document.activeElement!, "End");
    key(document.activeElement!, "Enter");
    expect(onSelect).toHaveBeenCalledWith("ship");
  });

  it("once the keyboard leaves, the next Tab comes back in on the selected node", async () => {
    const root = graph({ selected: "api" });
    root.querySelector<SVGElement>('[data-select="api"]')!.focus();
    key(document.activeElement!, "End");
    expect(stops(root).map(id)).toEqual(["ship"]);
    const outside = document.body.appendChild(document.createElement("button"));
    outside.focus();
    await tick();
    expect(stops(root).map(id)).toEqual(["api"]);
  });

  it("links are in the drawing's one stop, and keep their own Enter", () => {
    const nodes = PIN_PLAN.map((n) => (n.id === "spec" || n.id === "ship" ? { ...n, href: `#${n.id}` } : n));
    const root = graph({ nodes });
    expect(stops(root).map(id)).toEqual(["#spec"]);
    const link = root.querySelector<SVGElement>('a[href="#spec"]')!;
    link.focus();
    expect(key(link, "Enter").defaultPrevented).toBe(false);
    key(link, "End");
    expect(id(document.activeElement)).toBe("#ship");
  });

  it("a thing that becomes a button while the keyboard is elsewhere is no second stop", async () => {
    const root = floor();
    disposers.push(attachSelect(root, {}));
    const copy = root.querySelector('[data-select="WO-2"]:not([role])')!;
    copy.setAttribute("role", "button");
    copy.setAttribute("tabindex", "0");
    await tick();
    expect(stops(root)).toHaveLength(1);
  });

  it("when the last thing goes, focus goes to the drawing, not to the page", async () => {
    const root = mount(
      toHtml(
        taskGraph(
          { nodes: PIN_PLAN.slice(0, 1), label: "Plan", selectable: true },
          { width: 900, pointer: null, id: "t" },
        ).svg,
      ),
    );
    disposers.push(attachSelect(root, {}));
    const only = root.querySelector<SVGElement>('[data-select="spec"]')!;
    only.focus();
    only.remove();
    await tick();
    expect(document.activeElement).toBe(root.querySelector("svg"));
  });

  it("when the focused thing goes, focus goes to the thing nearest it on screen, not to the one before it in the markup", async () => {
    // A selected label is drawn last, so its button is last in the markup: the one before it there is the front-most
    // label of the scene, wherever that stands (Z, far off), not B's neighbour on screen (A or C)
    const at: Record<string, [number, number]> = { a: [0, 0], c: [100, 0], z: [400, 300], b: [50, 0] };
    const root = mount(
      `<svg>${Object.keys(at)
        .map(
          (k) =>
            `<g data-select="${k}" role="button" tabindex="0"${k === "b" ? ' aria-current="true"' : ""}><rect/></g>`,
        )
        .join("")}</svg>`,
    );
    for (const el of root.querySelectorAll<SVGElement>("[data-select]")) {
      const [x, y] = at[el.dataset.select!];
      el.getBoundingClientRect = () => new DOMRect(x, y, 20, 20);
    }
    disposers.push(attachSelect(root, {}));
    const b = root.querySelector<SVGElement>('[data-select="b"]')!;
    b.focus();
    b.remove();
    await tick();
    expect(["a", "c"]).toContain(id(document.activeElement));
  });

  it("where the focused thing was is where it was last drawn, not where it took focus", async () => {
    // B takes focus beside A, the drawing changes and B moves over beside Z, then B goes: focus goes to Z, not to A
    // (the next in the markup, Z, B, A) nor to where B stood when it took focus
    const at: Record<string, [number, number]> = { z: [400, 300], b: [50, 0], a: [0, 0] };
    const root = mount(
      `<svg>${Object.keys(at)
        .map((k) => `<g data-select="${k}" role="button" tabindex="0"><rect/></g>`)
        .join("")}</svg>`,
    );
    for (const el of root.querySelectorAll<SVGElement>("[data-select]"))
      el.getBoundingClientRect = () => new DOMRect(...at[el.dataset.select!], 20, 20);
    disposers.push(attachSelect(root, {}));
    const b = root.querySelector<SVGElement>('[data-select="b"]')!;
    b.focus();
    at.b = [420, 300];
    root.querySelector("svg")!.append(document.createElementNS("http://www.w3.org/2000/svg", "g"));
    await tick();
    expect(document.activeElement).toBe(b);
    b.remove();
    await tick();
    expect(id(document.activeElement)).toBe("z");
  });

  it("a focused crate that is hidden hands focus to the drawing until it can take it again, never to the page", async () => {
    const root = floor();
    disposers.push(attachSelect(root, {}));
    const crate = root.querySelector<SVGElement>('[role="button"][data-select="WO-9"]')!;
    crate.focus();
    // it passes into a machine: hidden, so the browser takes focus from it and cannot give it back yet
    crate.style.visibility = "hidden";
    crate.focus = () => {};
    crate.blur();
    // before any other task runs: the page never holds focus, not even for a frame
    await Promise.resolve();
    const svg = root.querySelector("svg")!;
    expect(document.activeElement).toBe(svg);
    // and the browser's own ring does not flash round the whole drawing while it waits
    expect(svg.style.getPropertyValue("outline-style")).toBe("none");
    await tick();
    expect(document.activeElement).toBe(svg);
    // it comes out the other side
    crate.style.visibility = "";
    delete (crate as Partial<SVGElement>).focus;
    await new Promise((r) => setTimeout(r, 60));
    expect(document.activeElement).toBe(crate);
    expect(svg.style.getPropertyValue("outline-style")).toBe("");
  });

  it("an arrow on the drawing while it holds focus goes to its stop", async () => {
    const root = floor();
    disposers.push(attachSelect(root, {}));
    for (const b of root.querySelectorAll<SVGElement>('[role="button"][data-select]'))
      b.getBoundingClientRect = () => new DOMRect(0, 0, 10, 10);
    const crate = root.querySelector<SVGElement>('[role="button"][data-select="WO-9"]')!;
    crate.focus();
    // hidden for good: the wait gives up, and the drawing keeps focus
    crate.style.visibility = "hidden";
    crate.focus = () => {};
    crate.blur();
    await tick();
    const svg = root.querySelector("svg")!;
    expect(document.activeElement).toBe(svg);
    const e = key(svg, "ArrowDown");
    expect(e.defaultPrevented).toBe(true);
    const now = document.activeElement!;
    expect(now.matches('[role="button"][data-select]')).toBe(true);
    expect(id(now)).not.toBe("WO-9");
  });

  it("Home and End pass over a thing that is hidden (a crate inside a machine)", () => {
    const root = graph();
    const all = [...root.querySelectorAll<SVGElement>('[role="button"][data-select]')];
    all[0].style.visibility = "hidden";
    all[all.length - 1].style.visibility = "hidden";
    all[2].focus();
    key(all[2], "Home");
    expect(document.activeElement).toBe(all[1]);
    key(all[1], "End");
    expect(document.activeElement).toBe(all[all.length - 2]);
  });

  it("a crate's new button that cannot take focus yet (hidden until it turns onto its lane) gets it when it can", async () => {
    const root = floor();
    disposers.push(attachSelect(root, {}));
    const before = root.querySelector<SVGElement>('[role="button"][data-select="WO-2"]')!;
    const after = [...root.querySelectorAll<SVGElement>('[data-select="WO-2"]')].find((el) => el !== before)!;
    before.focus();
    // what a renderer does when the item moves on: this copy stops being a button, one in another lane starts, still
    // hidden there for a moment, so the browser refuses it focus
    after.focus = () => {};
    before.removeAttribute("role");
    before.removeAttribute("tabindex");
    after.setAttribute("role", "button");
    after.setAttribute("tabindex", "0");
    await tick();
    expect(document.activeElement).toBe(root.querySelector("svg"));
    delete (after as Partial<SVGElement>).focus;
    await new Promise((r) => setTimeout(r, 60));
    expect(document.activeElement).toBe(after);
    expect(stops(root)).toEqual([after]);
  });

  it("focus sent away from a thing that could keep it stays away (an app's blur() on Escape)", async () => {
    const root = graph();
    const spec = root.querySelector<SVGElement>('[data-select="spec"]')!;
    spec.focus();
    spec.blur();
    await tick();
    expect(document.activeElement).toBe(document.body);
  });

  it("cleaning up makes every button a stop again, as the view drew it", () => {
    const nodes = PIN_PLAN.map((n) => (n.id === "ship" ? { ...n, href: "#ship" } : n));
    const root = mount(
      toHtml(taskGraph({ nodes, label: "Plan", selectable: true }, { width: 900, pointer: null, id: "t" }).svg),
    );
    const before = root.innerHTML;
    const off = attachSelect(root, {});
    expect(stops(root)).toHaveLength(1);
    off();
    expect(root.innerHTML).toBe(before);
  });
});

describe("a crate's press area", () => {
  it("hitBox grows a small box to the least size about its middle, and leaves a large one as it is", () => {
    expect(hitBox([0, 0, 10, 12])).toEqual([5 - HIT_MIN / 2, 6 - HIT_MIN / 2, 5 + HIT_MIN / 2, 6 + HIT_MIN / 2]);
    expect(hitBox([0, 0, 40, 30])).toEqual([0, 0, 40, 30]);
  });
  it("stops short of what is drawn before it, on the side that gives up least, never inside its own box", () => {
    // a box wholly to the left, in the same row: the left side stops at it
    expect(hitBox([0, 0, 10, 12], [[-20, 0, -4, 12]])).toEqual([-4, -6, 17, 18]);
    // one up and to the left, overlapping its own box (a queue): no growth on the sides it reaches past
    expect(hitBox([0, 0, 10, 12], [[-6, -4, 4, 8]])).toEqual([0, 0, 17, 18]);
    // one far away changes nothing
    expect(hitBox([0, 0, 10, 12], [[100, 100, 110, 112]])).toEqual(hitBox([0, 0, 10, 12]));
  });

  for (const unit of [16, 20, 24])
    it(`at unit ${unit}, a crate alone takes the pointer over ${HIT_MIN}px each way, under its drawing`, () => {
      const root = floor({ unit });
      // WO-9 waits at Test on its own
      const button = root.querySelector('[role="button"][data-select="WO-9"]')!;
      const hit = button.querySelector('rect[pointer-events="visible"]')!;
      expect(Number(hit.getAttribute("width"))).toBeCloseTo(HIT_MIN, 0);
      expect(Number(hit.getAttribute("height"))).toBeCloseTo(HIT_MIN, 0);
      expect(hit.getAttribute("fill")).toBe("none");
      // the first thing drawn where the crate is: its box and marks are over it
      expect(hit.parentElement!.firstElementChild).toBe(hit);
      // only the button: a crate's copies in other lanes take no more of the pointer than they draw
      for (const copy of root.querySelectorAll('[data-select="WO-9"]:not([role])'))
        expect(copy.querySelector("rect[pointer-events]")).toBeNull();
    });

  it("in a queue, a crate's press area covers none of the crate behind it past its own box", () => {
    const root = floor({ unit: 20 });
    const box = (id: string) => {
      const r = root.querySelector(`[role="button"][data-select="${id}"] rect[pointer-events="visible"]`)!;
      return ["x", "y", "width", "height"].map((a) => Number(r.getAttribute(a)));
    };
    const [hx, hy] = [0.36 * Math.cos(Math.PI / 6) * 20, 0.36 * 20];
    // WO-6 … WO-3 wait at Build, each in front of the last, down and to the right on screen. The one at the back
    // grows every way; each in front of it grows only right and down, away from the crate drawn before it
    expect(box("WO-6")).toEqual([-HIT_MIN / 2, -HIT_MIN / 2, HIT_MIN, HIT_MIN]);
    for (const id of ["WO-5", "WO-4", "WO-3"]) {
      const [x, y, w, h] = box(id);
      expect(x).toBeCloseTo(-hx, 1);
      expect(y).toBeCloseTo(-hy, 1);
      expect(x + w).toBeCloseTo(HIT_MIN / 2, 1);
      expect(y + h).toBeCloseTo(HIT_MIN / 2, 1);
    }
  });
});
