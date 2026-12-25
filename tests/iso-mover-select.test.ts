// @vitest-environment jsdom
// Movers that select: an isoRover (cart, drone) or an isoAgent given `select`. Every copy the scene draws of it carries
// the target, over a press area that takes the pointer only while that copy is shown; it is never a stop for the
// keyboard, and its id is checked.
import { describe, expect, it } from "vitest";
import { attachSelect } from "../src/core/ui/selectable";
import {
  HIT_MIN,
  drawOrder,
  isoAgent,
  isoBox,
  isoRover,
  isoScene,
  project,
  toHtml,
  type IsoCtx,
  type IsoPart,
  type Vec3,
  type VNode,
} from "../src/core";

const ctx = (unit = 32): IsoCtx => ({ unit, pid: "t", offset: [0, 0, 0] });
const CIRCUIT: [Vec3, ...Vec3[]] = [
  [1, 1, 0],
  [6, 1, 0],
  [6, 2.4, 0],
  [1, 2.4, 0],
];
/** Every node in a tree that passes `test`, depth first. */
function all(node: VNode, test: (n: VNode) => boolean, out: VNode[] = []): VNode[] {
  if (test(node)) out.push(node);
  for (const child of node.children) if (typeof child !== "string") all(child, test, out);
  return out;
}
const targets = (node: VNode, id: string) => all(node, (n) => n.attrs["data-select"] === id);
/** Whether a node carries a copy along its route: it rides an offset-path. */
const moves = (n: VNode) => !!n.style && "offset-path" in n.style;
/** The element that carries a copy along its route: the one with an offset-path, holding `node`. */
function carrierOf(root: VNode, node: VNode): VNode | undefined {
  const path = (n: VNode, trail: VNode[]): VNode[] | null => {
    if (n === node) return trail;
    for (const c of n.children)
      if (typeof c !== "string") {
        const found = path(c, [...trail, n]);
        if (found) return found;
      }
    return null;
  };
  return path(root, [])?.reverse().find(moves);
}
/** The parts a scene draws for `parts` (one per copy of a mover), each rendered. */
const drawn = (parts: IsoPart[], unit = 32) => drawOrder(parts).map((p) => p.render(ctx(unit)));

const MOVERS: [string, (select?: string) => IsoPart][] = [
  ["a cart", (select) => isoRover({ route: CIRCUIT, period: 8, select, key: "m" })],
  [
    "a drone",
    (select) =>
      isoRover({
        route: CIRCUIT.map(([x, y]) => [x, y, 1.6]) as typeof CIRCUIT,
        variant: "drone",
        carrying: "info",
        select,
        key: "m",
      }),
  ],
  ["an agent on a route", (select) => isoAgent({ route: CIRCUIT, loop: "shuttle", period: 4, select, key: "m" })],
];
/** A box the movers pass in front of and behind, so the scene draws each in several copies. */
const middle = isoBox({ at: [3, 1.5, 0], size: [1.2, 0.6, 1.4], key: "box" });

describe("a mover with `select`", () => {
  for (const [name, make] of MOVERS) {
    it(`${name}: every copy carries the target, inside what shows and hides it, over a press area`, () => {
      const nodes = drawn([middle, make("w-1")]);
      // the copies of the mover itself (not a drone's mark on the floor, nor the box): each carries the target once
      const copies = nodes.filter((n) => n.attrs["data-mover"] === "k:m");
      expect(copies.length).toBeGreaterThan(1);
      for (const copy of copies) expect(targets(copy, "w-1").length).toBe(1);
      expect(nodes.filter((n) => n.attrs["data-mover"] !== "k:m").flatMap((n) => targets(n, "w-1"))).toEqual([]);
      const marked = copies.map((n) => ({ root: n, t: targets(n, "w-1")[0] }));
      const shown = new Set<string>();
      for (const { root, t } of marked) {
        // a press selects it; the keyboard does not stop on it, and assistive technology does not meet it
        expect(t.attrs["aria-hidden"]).toBe("true");
        expect(t.attrs.role).toBeUndefined();
        expect(t.attrs.tabindex).toBeUndefined();
        expect(String(t.attrs.class)).toContain("cursor-pointer");
        // its first child takes the pointer while it is shown (`visible`, not `all`), at least a pointer target large
        const hit = t.children[0] as VNode;
        expect(hit.tag).toBe("rect");
        expect(hit.attrs["pointer-events"]).toBe("visible");
        expect(Number(hit.attrs.width)).toBeGreaterThanOrEqual(HIT_MIN);
        expect(Number(hit.attrs.height)).toBeGreaterThanOrEqual(HIT_MIN);
        // inside the element that moves it along its route and shows it only in its stretch
        const carrier = carrierOf(root, t)!;
        expect(carrier).toBeDefined();
        const style = carrier.style as Record<string, string>;
        expect(style.animation).toMatch(/iso-route .* infinite, iso-vis-\w+ /);
        shown.add(style.visibility);
      }
      // standing still (motion reduced), one copy is shown, the others hidden: none of those takes a press
      expect([...shown].sort()).toEqual(["hidden", "visible"]);
    });
  }

  it("its press area takes in all of what it draws, a little more for a moving thing, at any unit", () => {
    for (const unit of [16, 32, 48]) {
      const [cart] = drawn([isoRover({ route: [[2, 2, 0]], select: "c" })], unit);
      const [t] = targets(cart, "c");
      const hit = t.children[0] as VNode;
      const [x, y, w, h] = ["x", "y", "width", "height"].map((k) => Number(hit.attrs[k]));
      // a parked cart's deck, around its centre: its corners on screen are inside the area by 4px
      for (const corner of [
        [-0.31, -0.23, 0.07],
        [0.31, 0.23, 0.07],
        [0.31, -0.23, 0.23],
        [-0.31, 0.23, 0.23],
      ] as Vec3[]) {
        const [px, py] = project(corner, unit);
        expect(px, `unit ${unit}`).toBeGreaterThanOrEqual(x + 4 - 0.1);
        expect(px).toBeLessThanOrEqual(x + w - 4 + 0.1);
        expect(py).toBeGreaterThanOrEqual(y + 4 - 0.1);
        expect(py).toBeLessThanOrEqual(y + h - 4 + 0.1);
      }
    }
  });

  it("standing still, stopped or given a depth, it is one drawing that selects; an agent without a route too", () => {
    const one = (part: IsoPart) => {
      const nodes = drawn([part]);
      return nodes.flatMap((n) => targets(n, "s")).length;
    };
    expect(one(isoRover({ route: CIRCUIT, status: "idle", select: "s" }))).toBe(1);
    expect(one(isoRover({ route: CIRCUIT, depth: 3, select: "s" }))).toBe(1);
    expect(one(isoRover({ route: CIRCUIT, variant: "drone", status: "blocked", select: "s" }))).toBe(1);
    expect(one(isoAgent({ route: CIRCUIT, status: "done", select: "s" }))).toBe(1);
    expect(one(isoAgent({ at: [2, 2, 0], select: "s" }))).toBe(1);
    expect(one(isoAgent({ at: [2, 2, 0], status: "queued", select: "s" }))).toBe(1);
  });

  it("without `select`, nothing in it selects, and it is drawn as before", () => {
    for (const [, make] of MOVERS)
      expect(toHtml(isoScene({ extent: [8, 4, 3], label: "m", parts: [middle, make()] }, "s"))).not.toContain(
        "data-select",
      );
    // a still agent is its drawing alone, as it was
    const node = isoAgent({ at: [1, 1, 0] }).render(ctx());
    expect(node.attrs["data-select"]).toBeUndefined();
    expect((node.children[0] as VNode).tag).toBe("ellipse");
  });

  it("in a scene that selects, it stays out of the accessibility tree: the scene has its group, and no stop", () => {
    const html = toHtml(
      isoScene(
        {
          extent: [8, 4, 3],
          label: "Yard",
          selectable: true,
          parts: [middle, ...MOVERS.map(([, m], k) => ({ ...m(`m${k}`), key: `k${k}` }))],
        },
        "s",
      ),
    );
    expect(html).toContain('role="group"');
    expect(html).not.toContain("tabindex");
    expect(html).not.toContain('role="button"');
  });

  it("names a `select` that is not a string", () => {
    expect(() => isoRover({ route: CIRCUIT, select: 5 as unknown as string })).toThrow(
      "isoRover: `select` must be a string (got 5)",
    );
    expect(() => isoRover({ route: CIRCUIT, variant: "drone", select: null as unknown as string })).toThrow(
      "isoRover: `select` must be a string",
    );
    expect(() => isoAgent({ route: CIRCUIT, select: ["a"] as unknown as string })).toThrow(
      "isoAgent: `select` must be a string",
    );
    expect(() => isoAgent({ select: 1 as unknown as string })).toThrow("isoAgent: `select` must be a string (got 1)");
  });
});

describe("a press on a mover that moves, or swaps copies, under the hand", () => {
  /** A scene with a cart round a box, in the document and selecting, and the ids it selected. */
  function yard() {
    const root = document.body.appendChild(document.createElement("div"));
    root.innerHTML = toHtml(isoScene({ extent: [8, 4, 3], label: "Yard", parts: [middle, MOVERS[0][1]("cart")] }, "y"));
    const picked: string[] = [];
    const off = attachSelect(root, { onSelect: (id) => picked.push(id) });
    const copies = [...root.querySelectorAll('[data-select="cart"]')];
    const svg = root.querySelector("svg")!;
    const press = (type: string, on: Element, x: number, y: number, detail = 1) =>
      on.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0, detail }));
    return { root, picked, off, copies, svg, press };
  }

  it("selects what it went down on when its click lands on what holds the copies (the hand stayed put)", () => {
    const y = yard();
    expect(y.copies.length).toBeGreaterThan(1);
    // down on one copy, up on the next one shown there: the click goes to the drawing that holds both
    y.press("pointerdown", y.copies[0].firstElementChild!, 100, 80);
    y.press("click", y.svg, 103, 82);
    expect(y.picked).toEqual(["cart"]);
    // the cart drove on from under a press: the same
    y.press("pointerdown", y.copies[1].firstElementChild!, 40, 40);
    y.press("click", y.svg, 40, 40);
    expect(y.picked).toEqual(["cart", "cart"]);
    y.off();
    y.root.remove();
  });

  it("not when the hand moved away, the click was a key's or a script's, or the press began elsewhere", () => {
    const y = yard();
    y.press("pointerdown", y.copies[0].firstElementChild!, 100, 80);
    y.press("click", y.svg, 140, 80);
    // a press on nothing, then a click there: nothing
    y.press("pointerdown", y.svg, 100, 80);
    y.press("click", y.svg, 100, 80);
    // a click no press made (detail 0), after a press on the cart whose click went elsewhere
    y.press("pointerdown", y.copies[0].firstElementChild!, 100, 80);
    y.press("click", y.svg, 100, 80, 0);
    // and the press is spent: a later click, with no press of its own, does not use it
    y.press("click", y.svg, 100, 80);
    expect(y.picked).toEqual([]);
    // a click on the copy itself selects, as ever
    y.press("click", y.copies[1].firstElementChild!, 0, 0, 0);
    expect(y.picked).toEqual(["cart"]);
    y.off();
    y.root.remove();
  });
});
