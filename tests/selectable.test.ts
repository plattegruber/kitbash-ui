// @vitest-environment jsdom
// Things to select inside drawings (task graph nodes, factory floor stations and items), scenes that fit their
// container, and a board whose cards carry links and badges.
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { taskGraph, type TaskGraphProps } from "../src/core/charts/task-graph";
import { factoryFloor, type FactoryFloorProps } from "../src/core/iso/factory-floor";
import { isoLabel } from "../src/core/iso/parts";
import { isoScene, type IsoSceneProps } from "../src/core/iso/scene";
import { attachBoard, board, type BoardCard } from "../src/core/ui/board";
import { attachSelect } from "../src/core/ui/selectable";
import { toHtml } from "../src/core/vnode";
import { PIN_FLOORS, PIN_PLAN } from "./fixtures/pinned-drawings";

const mount = (html: string) => {
  const root = document.createElement("div");
  root.innerHTML = html;
  document.body.append(root);
  return root;
};
const key = (el: Element, k: string, shiftKey = false) => {
  const e = new KeyboardEvent("keydown", { key: k, shiftKey, bubbles: true, cancelable: true });
  el.dispatchEvent(e);
  return e;
};
const click = (el: Element) => {
  const e = new MouseEvent("click", { bubbles: true, cancelable: true });
  el.dispatchEvent(e);
  return e;
};
const disposers: (() => void)[] = [];
afterEach(() => {
  disposers.splice(0).forEach((off) => off());
  document.body.innerHTML = "";
});
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

const graph = (props: Partial<TaskGraphProps> = {}, width = 900) =>
  mount(toHtml(taskGraph({ nodes: PIN_PLAN, label: "Plan", ...props }, { width, pointer: null, id: "t" }).svg));
const floor = (props: Partial<FactoryFloorProps> = {}, which = 1) =>
  mount(toHtml(isoScene(factoryFloor({ ...PIN_FLOORS[which], ...props }), "f")));

describe("without the new props, the drawings are exactly as before", () => {
  // Hashes of the markup these inputs made before selection and `fit` existed (tests/fixtures/pinned-drawings.ts).
  it("task graph: still and hovered, across and down", () => {
    const pinned: [number, { x: number; y: number } | null, string][] = [
      [900, null, "458a892536c704e5ac54ad9704ea6ba058e0f8ef1326c135a67e99bebf96c6b8"],
      [300, null, "f4f0d0af712a1dd98adb68d8d80ddb6c53abbd77a56e0ca16c8a13d3bb6dadfb"],
      [900, { x: 400, y: 60 }, "01bb943c8debb823feb77f09aebcf19779686a3ecbc69a4f7eb1798acbec6490"],
      [300, { x: 150, y: 70 }, "c050991859c9f3ed0c7cba230dd8661f1b2ed3d95cfb63d2d5665069b86f68f5"],
    ];
    for (const [width, pointer, hash] of pinned) {
      for (const extra of [{}, { selectable: false }]) {
        const m = taskGraph({ nodes: PIN_PLAN, label: "Plan", ...extra }, { width, pointer, id: "t" });
        expect(sha(toHtml(m.svg) + JSON.stringify(m.tip ?? null) + JSON.stringify(m.table))).toBe(hash);
      }
    }
  });
  it("factory floor: with and without tracked items", () => {
    const pinned = [
      // re-pinned when crews began to walk at running stations, front-row stations to face the reader, and the aisle
      // was laid out so that nothing in it shares space; and when a line's rework loop moved onto the floor, in front
      // of the crews, from the floor's edge, and when a straight belt's crates became parts of their own (sorted apart
      // from the belt, so what is set down on a belt's start is drawn over it); and when a straight belt's crates
      // began to stop and start 0.2 inside its ends (was 0.23), as a belt given by points does, where an arm picks
      // (and its rollers to turn at the new speed); and when a mover's copies whose places in the order agree wherever
      // both say something began to join into one (here every mover draws as one copy, with no keyframes to show it);
      // and when a scanner's, a gate's and an arm's label began to stand on
      // the top of its lamp (a press's on its crossbar), the lamps to size with the unit, an idle pad's side to be
      // hatched and a neutral solid face to be in shade (--color-shade), the codes to be painted on every station or
      // none, and a scanner's code to sit snug in its corner, clear of its arch's near post; and when a label's plate
      // began to be as wide as its title's letters measure, where that is wider than 6.9 px a letter; and when each
      // copy of a mover began to name its mover (`data-mover`), so that attachMotion keeps where a stopped one stands
      // when every copy of it is made anew (the drawing is otherwise the same to the byte); and when a running mover
      // without a `progress` began to stand, with motion reduced, where its `delay` puts it (Build's second walker
      // here, 1.3 s into its walk: its still style's offset-distance)
      // and when a label's title and detail began to carry `data-part` (title, detail), the styling hook (else the same)
      "6c64b9eee6ea97bb221070a68942824beb0ca4d755c6c6bc4158f0c99fcd7cba",
      // re-pinned when rovers began to face the way they drive and to sort in three dimensions, and again when crews
      // began to walk, front-row stations to face the reader, the aisle to keep its parts apart, and the floor to
      // make room for the work waiting at its first station; and when tracked crates began to show their status by
      // texture or glyph (no longer all hatched), labels to come in line order, a front-row dock's label to stand
      // behind its code, and the summary to count the items at each station; and when a straight belt's crates
      // began to ride 0.2 inside its ends, which sets how fast its rollers turn (here, where it carries none); and
      // when a dock became a pad with a bed across it at belt height (its lamp and bed drawn apart from the pad), on
      // which its tracked crates now stand, so that work can ride across it; and when a lane began to draw its piles'
      // counts outside its clip, on the open side of each pile, labels to rise clear of the counts and to move along
      // their station's edge so their poles pass none (here, the front row's), and a front-row dock's label (with
      // tracked items) to stand at its far corner, clear of the count on its own pile; and when a tracked crate began
      // to change height clear of what it rides on (rising off the floor at the start of a move, landing at its end),
      // which is in each crate's height transition; and when a pile's count moved out of its lane into a part of its
      // own, drawn over every object, and a front-row dock's label went back to its near corner; and when a count
      // stopped moving labels (they stand as they would with no tracked items), and with tracked items each label's
      // pole and point began to be drawn by a part of their own, under the counts; and when a tracked crate in a U
      // began to change rows only on the belt across where the line turns (the rest of its x past that belt a move of
      // its own, in its y move's `translate`); and when a lane's window came down to the height its crates need (where
      // they rest, with room for a focus ring) and a pennant began to be drawn through a window of its own, and a
      // crate changing rows marked its moves along x and y as legs (`data-leg`) that attachMotion paces by length; and
      // when the followed crate began to draw its pennant with it, inside its lane's window, and the pennant's own
      // window left that one out; and when a mover's copies whose places in the order agree wherever both say
      // something began to join into one (here every mover draws as one copy);
      // and when a scanner's, a gate's and an arm's label began to stand on the top of its
      // lamp (a press's on its crossbar), the lamps to size with the unit, an idle pad's side to be hatched and a
      // neutral solid face to be in shade (--color-shade), the codes to be painted on every station or none, and a
      // scanner's code to sit snug in its corner, clear of its arch's near post; and when a label's plate began to be as
      // wide as its title's letters measure, where that is wider than 6.9 px a letter; and when, with tracked items, the
      // labels began to keep clear of every place work rests (and of the codes), whether any rests there or not, a
      // label began to hang to the left of its pole where that keeps it lower, and a pile's count to keep off the codes;
      // and when each crate on show began to name where it rests (`data-place`, its station and place in the row), so
      // that attachMotion glides it only when that changes; and when each copy of a mover began to name its mover
      // (`data-mover`), so that attachMotion keeps where a stopped one stands when every copy of it is made anew (the
      // drawing is otherwise the same to the byte); and when the last crate buried in a pile began to be drawn, under
      // the one on top (buried crates first in their spot), fading out as its glide there ends, and every crate on show
      // to name that fade in its height's transition (`opacity`), so that one sent to a full station travels to its
      // pile before it goes into it (here no count selects: this floor is not selectable); and when every crate
      // buried in a pile began to be drawn (WO-7 and WO-8 here), each by reference (`use`) to one drawing of its look
      // in its lane, fading as its glide there ends, so that two on their way into one pile both get there; when an
      // agent's antenna and bob began to shrink with a unit under 32 (here 24, `--iso-bob`); and when each cart began
      // to keep its delay and where it parks whatever the count (here the first of two parks half way along, as it does
      // alone, and the second a sixth of the way, its delay a third of its trip); and when a running mover without a
      // `progress` began to stand, with motion reduced, where its `delay` puts it (Build's second walker here)
      // and when a label's title and detail began to carry `data-part` (title, detail), the styling hook (else the same)
      "e3366ec22656b560bc047ffffb812ba7822fb8cf2e34c5b8ad9d69927242bc69",
    ];
    PIN_FLOORS.forEach((props, i) => {
      for (const extra of [{}, { fit: false, selectable: false }])
        expect(sha(toHtml(isoScene(factoryFloor({ ...props, ...extra }), "f")))).toBe(pinned[i]);
    });
  });
});

describe("taskGraph with onSelect", () => {
  it("is a group of buttons, one per node in reading order, each named with its label and status", () => {
    // given last task first, the keyboard still meets them from the start of the chain
    const root = graph({ selectable: true, nodes: [...PIN_PLAN].reverse() });
    expect(root.querySelector("svg")!.getAttribute("role")).toBe("group");
    const buttons = [...root.querySelectorAll('[role="button"]')];
    // how deep each task sits in the chain: the keyboard meets them in that order
    const depth: Record<string, number> = {
      spec: 0,
      schema: 1,
      fixtures: 1,
      ui: 1,
      api: 2,
      docs: 3,
      tests: 3,
      review: 4,
      ship: 5,
    };
    const met = buttons.map((b) => depth[b.getAttribute("data-select")!]);
    expect(met).toHaveLength(PIN_PLAN.length);
    expect(met).toEqual([...met].sort((x, y) => x - y));
    for (const b of buttons) expect(b.getAttribute("tabindex")).toBe("0");
    expect(buttons[0].getAttribute("aria-label")).toBe("Spec, done, planner-01");
    expect(root.querySelector('[data-select="ui"]')!.getAttribute("aria-label")).toBe("Sign-in, blocked, needs design");
    // the words drawn on a node are in its button's name, and are not read a second time beside it
    for (const text of root.querySelectorAll("text")) expect(text.getAttribute("aria-hidden")).toBe("true");
    for (const b of buttons) expect(b.textContent).toBe("");
  });

  it("a click anywhere on a node's drawing, Enter or Space selects it; the latest handler is the one called", () => {
    const root = graph({ selectable: true });
    const on = { onSelect: vi.fn() };
    disposers.push(attachSelect(root, on));
    const api = root.querySelector('[data-select="api"]')!;
    // the press area lies over the whole node, after its drawing, so a click anywhere on the node lands on it
    const hit = api.querySelector('rect[pointer-events="all"]')!;
    const box = api.parentElement!.querySelector('rect[fill="var(--color-surface)"]')!;
    const num = (el: Element, a: string) => Number(el.getAttribute(a));
    expect([num(hit, "x"), num(hit, "y"), num(hit, "width"), num(hit, "height")]).toEqual([
      num(box, "x") - 0.5,
      num(box, "y") - 0.5,
      num(box, "width") + 1,
      num(box, "height") + 1,
    ]);
    expect(api.parentElement!.lastElementChild).toBe(api);
    click(api.querySelector('rect[pointer-events="all"]')!);
    expect(on.onSelect).toHaveBeenLastCalledWith("api");
    const enter = key(api, "Enter");
    expect(enter.defaultPrevented).toBe(true);
    key(root.querySelector('[data-select="ship"]')!, " ");
    expect(on.onSelect).toHaveBeenLastCalledWith("ship");
    // a later handler replaces the first without attaching again
    const next = vi.fn();
    on.onSelect = next;
    click(api.querySelector("rect")!);
    expect(next).toHaveBeenCalledWith("api");
    // other keys, and keys on what is not a node, do nothing
    expect(key(api, "a").defaultPrevented).toBe(false);
    expect(key(api, "Escape").defaultPrevented).toBe(false);
    expect(key(root.querySelector("svg")!, "Enter").defaultPrevented).toBe(false);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("stops listening when cleaned up", () => {
    const root = graph({ selectable: true });
    const onSelect = vi.fn();
    attachSelect(root, { onSelect })();
    click(root.querySelector('[data-select="api"]')!);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("marks the selected node for assistive technology and draws it raised, not only in another colour", () => {
    const root = graph({ selectable: true, selected: "api" });
    const api = root.querySelector('[data-select="api"]')!;
    expect(api.getAttribute("aria-current")).toBe("true");
    expect(root.querySelectorAll('[aria-current="true"]')).toHaveLength(1);
    const [shadow, box] = api.parentElement!.querySelectorAll("rect");
    expect(shadow.getAttribute("fill")).toBe("var(--color-ink)");
    expect(box.getAttribute("stroke-width")).toBe("2");
    expect(
      root.querySelector('[data-select="spec"]')!.parentElement!.querySelector("rect")!.getAttribute("stroke-width"),
    ).toBe("1.25");
  });

  it("draws a focus ring in each node, shown only while it has keyboard focus", () => {
    const ring = graph({ selectable: true }).querySelector('[data-select="api"] rect.pointer-events-none')!;
    expect(ring.getAttribute("class")).toContain("group-focus-visible/select:opacity-100");
    expect(ring.getAttribute("stroke")).toBe("var(--color-info)");
  });
});

describe("taskGraph with links", () => {
  const nodes = PIN_PLAN.map((n) => (n.id === "api" || n.id === "ui" ? { ...n, href: `#task-${n.id}` } : n));
  it("a node with an href is a link with its name; the rest are named images in a group", () => {
    const root = graph({ nodes });
    expect(root.querySelector("svg")!.getAttribute("role")).toBe("group");
    const links = [...root.querySelectorAll("a")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["#task-ui", "#task-api"]);
    expect(links[1].getAttribute("aria-label")).toBe("Sessions, running, builder-07");
    expect(root.querySelector('[role="button"]')).toBeNull();
    expect(root.querySelectorAll('g[role="img"][aria-label]')).toHaveLength(nodes.length - 2);
  });
  it("with onSelect too, a link stays a link and the other nodes are buttons", () => {
    const root = graph({ nodes, selectable: true });
    expect(root.querySelectorAll("a[href]")).toHaveLength(2);
    expect(root.querySelectorAll('[role="button"]')).toHaveLength(nodes.length - 2);
    const onSelect = vi.fn();
    disposers.push(attachSelect(root, { onSelect }));
    const link = root.querySelector("a")!;
    expect(key(link, "Enter").defaultPrevented).toBe(false);
    expect(onSelect).not.toHaveBeenCalled();
  });
  it("selected alone draws the mark and keeps the chart one image", () => {
    const root = graph({ selected: "api" });
    expect(root.querySelector("svg")!.getAttribute("role")).toBe("img");
    expect(root.querySelectorAll('rect[stroke-width="2"]')).toHaveLength(1);
  });
});

describe("factoryFloor with onSelect", () => {
  const items = PIN_FLOORS[1].items!;
  const reachable = (root: Element) => [...root.querySelectorAll('[tabindex="0"]')];
  for (const [name, props] of [
    ["a U-shaped line with docks and a pile", {}],
    ["a straight line", { layout: "line" as const }],
    ["at a small unit", { unit: 14 }],
  ] as const) {
    it(`${name}: every station and every visible item is one button; a buried item is none`, () => {
      const root = floor({ selectable: true, ...props });
      const ids = reachable(root).map((el) => el.getAttribute("data-select"));
      const stations = PIN_FLOORS[1].stations.map((s) => s.id);
      // WO-3 … WO-8 wait at build: three in a row, then a pile whose top is the fourth; two are buried
      const buried = ["WO-7", "WO-8"];
      expect(ids.sort()).toEqual([...stations, ...items.map((i) => i.id).filter((id) => !buried.includes(id))].sort());
      for (const id of buried) expect(root.querySelector(`[data-select="${id}"]`)).toBeNull();
      for (const el of reachable(root)) expect(el.getAttribute("role")).toBe("button");
    });
  }

  it("keeps the keyboard on an item when it moves to another station", async () => {
    const root = floor({ selectable: true });
    disposers.push(attachSelect(root, {}));
    const id = items[0].id;
    const before = root.querySelector<SVGElement>(`[role="button"][data-select="${id}"]`)!;
    before.focus();
    expect(document.activeElement).toBe(before);
    // what a renderer does when the item's `at` changes: this copy stops being a button, one in another lane starts
    const after = [...root.querySelectorAll(`[data-select="${id}"]`)].find((el) => el !== before)!;
    before.removeAttribute("role");
    before.removeAttribute("tabindex");
    after.setAttribute("role", "button");
    after.setAttribute("tabindex", "0");
    await new Promise((r) => setTimeout(r));
    expect(document.activeElement).toBe(after);
  });

  it("keeps the keyboard on an item a renderer moved in the document", async () => {
    const root = floor({ selectable: true });
    disposers.push(attachSelect(root, {}));
    const el = root.querySelector<SVGElement>(`[role="button"][data-select="${items[0].id}"]`)!;
    el.focus();
    // a keyed renderer reorders: the element is taken out (focus falls to the page) and put back elsewhere
    const parent = el.parentNode!;
    parent.insertBefore(el, parent.firstChild);
    await new Promise((r) => setTimeout(r));
    expect(document.activeElement).toBe(el);
  });

  it("moves the keyboard to the next button when the focused item leaves the drawing", async () => {
    const root = floor({ selectable: true });
    disposers.push(attachSelect(root, {}));
    const buttons = [...root.querySelectorAll<SVGElement>('[role="button"][data-select]')];
    const [gone, next] = [buttons[1], buttons[2]];
    gone.focus();
    // the item ships: every element drawn for it goes
    for (const el of [...root.querySelectorAll(`[data-select="${gone.getAttribute("data-select")}"]`)]) el.remove();
    await new Promise((r) => setTimeout(r));
    expect(document.activeElement).toBe(next);
  });

  it("leaves focus alone when the reader moved it away", async () => {
    const root = floor({ selectable: true });
    disposers.push(attachSelect(root, {}));
    const outside = document.createElement("button");
    document.body.append(outside);
    root.querySelector<SVGElement>('[role="button"][data-select]')!.focus();
    outside.focus();
    root.querySelector('[role="button"][data-select]')!.removeAttribute("tabindex");
    await new Promise((r) => setTimeout(r));
    expect(document.activeElement).toBe(outside);
  });

  it("names a station by its label and status, an item by its id, status and place", () => {
    const root = floor({ selectable: true });
    const label = (id: string) =>
      root.querySelector(`[role="button"][data-select="${id}"]`)!.getAttribute("aria-label");
    expect(label("build")).toBe("Build, running, 80% load");
    expect(label("review")).toBe("Review, queued");
    expect(label("WO-9")).toBe("WO-9, blocked, at Test");
    expect(label("WO-6")).toBe("WO-6, queued, at Build, and 2 more");
  });

  it("a station's button is its flat label; its machine answers a click but is no second stop", () => {
    const root = floor({ selectable: true });
    const onSelect = vi.fn();
    disposers.push(attachSelect(root, { onSelect }));
    const button = root.querySelector('[role="button"][data-select="build"]')!;
    // it lies over the label's box, and the label's words are hidden so they are not read twice
    const label = button.parentElement!;
    const hit = button.querySelector('rect[pointer-events="all"]')!;
    const box = label.querySelector('rect[fill="var(--color-surface)"]')!;
    for (const a of ["x", "y", "width", "height"]) expect(hit.getAttribute(a)).toBe(box.getAttribute(a));
    expect(label.querySelector('text[aria-hidden="true"]')!.textContent).toBe("Build");
    expect(label.querySelectorAll("text:not([aria-hidden])")).toHaveLength(0);
    const machine = root.querySelector('[data-select="build"][aria-hidden="true"]')!;
    expect(machine.getAttribute("tabindex")).toBeNull();
    click(machine.querySelector("polygon, path, rect")!);
    expect(onSelect).toHaveBeenLastCalledWith("build");
    key(button, "Enter");
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it("an item's copies in other lanes answer the pointer, hidden from assistive technology", () => {
    const root = floor({ selectable: true });
    const onSelect = vi.fn();
    disposers.push(attachSelect(root, { onSelect }));
    const copies = [...root.querySelectorAll('[data-select="WO-2"]')];
    expect(copies.length).toBeGreaterThan(1);
    const others = copies.filter((c) => c.getAttribute("role") !== "button");
    expect(others).toHaveLength(copies.length - 1);
    for (const c of others) expect(c.getAttribute("aria-hidden")).toBe("true");
    click(others[0]);
    expect(onSelect).toHaveBeenCalledWith("WO-2");
  });

  it("is a group; drawing that holds no button is hidden from assistive technology", () => {
    const root = floor({ selectable: true });
    const svg = root.querySelector("svg")!;
    expect(svg.getAttribute("role")).toBe("group");
    for (const part of [...svg.children].slice(1)) {
      const hasStop = part.matches("[tabindex]") || !!part.querySelector("[tabindex]");
      expect(part.getAttribute("aria-hidden") === "true").toBe(!hasStop);
    }
  });

  it("frames the selected station and raises its label; frames a selected item", () => {
    const root = floor({ selectable: true, selected: "build" });
    const label = root.querySelector('[role="button"][data-select="build"]')!;
    expect(label.getAttribute("aria-current")).toBe("true");
    expect(label.parentElement!.querySelector('rect[fill="var(--color-ink)"]')).not.toBeNull();
    expect(
      root.querySelector('[data-select="build"][aria-hidden] polygon[stroke-width="2"][fill="none"]'),
    ).not.toBeNull();
    const item = floor({ selectable: true, selected: "WO-9" }).querySelector('[role="button"][data-select="WO-9"]')!;
    expect(item.getAttribute("aria-current")).toBe("true");
    expect(item.querySelector('polygon[stroke="var(--color-ink)"][fill="none"]')).not.toBeNull();
  });

  it("selected without onSelect draws the marks and keeps the scene one image", () => {
    const root = floor({ selected: "build" });
    expect(root.querySelector("svg")!.getAttribute("role")).toBe("img");
    expect(root.querySelector("[tabindex]")).toBeNull();
    expect(root.querySelectorAll('polygon[stroke-width="2"][fill="none"]')).toHaveLength(1);
  });
});

describe("a scene that fits", () => {
  const scene = (extra: Partial<IsoSceneProps>) =>
    mount(toHtml(isoScene({ ...factoryFloor({ ...PIN_FLOORS[1], unit: 16 }), ...extra }, "f"))).querySelector("svg")!;
  it("fills its container's width instead of stopping at its natural size, framing the same view", () => {
    const natural = scene({});
    const fitted = scene({ fit: true });
    expect(natural.getAttribute("width")).toMatch(/^\d+$/);
    expect(natural.getAttribute("class")).toContain("max-w-full");
    expect(fitted.hasAttribute("width")).toBe(false);
    expect(fitted.getAttribute("class")!.split(" ")).toContain("w-full");
    expect(fitted.getAttribute("class")).not.toContain("max-w-full");
    // the same frame, labels' screen boxes included: only its size on the page changes
    expect(fitted.getAttribute("viewBox")).toBe(natural.getAttribute("viewBox"));
  });
  it("widens its frame for a selectable label's focus ring", () => {
    const one = (select?: string) =>
      isoScene(
        { extent: [1, 1, 1], label: "x", padding: 0, parts: [isoLabel({ at: [0, 0, 0], title: "A", select })] },
        "s",
      ).attrs.viewBox as string;
    // the label stands above the floor's far corner: the ring reaches 3px higher than its box
    const [x0, y0, w0, h0] = one().split(" ").map(Number);
    const [x1, y1, w1, h1] = one("a").split(" ").map(Number);
    expect([x1, w1]).toEqual([x0, w0]);
    expect(y1).toBeCloseTo(y0 - 3, 1);
    expect(h1).toBeCloseTo(h0 + 3, 1);
  });
});

describe("board in a narrow pane, with links and badges", () => {
  const columns = [
    { id: "todo", label: "To do" },
    { id: "doing", label: "Doing" },
  ];
  const cards: BoardCard[] = [
    {
      id: "a",
      title: "First",
      column: "todo",
      status: "running",
      href: "#/orders/a",
      badges: [
        { label: "PR #431", tone: "ok", href: "#/pulls/431" },
        { label: "Draft", variant: "hatch" },
      ],
    },
    { id: "b", title: "Second", column: "doing", status: "queued" },
  ];
  const setup = (movable = true) => {
    const root = mount(toHtml(board({ label: "Board", columns, cards, movable })));
    const onMove = vi.fn();
    const onSelect = vi.fn();
    disposers.push(attachBoard(root, { onMove, onSelect }));
    const q = (sel: string) => root.querySelector<HTMLElement>(sel)!;
    return { root, onMove, onSelect, q };
  };

  it("scrolls inside itself: a labelled, focusable, positioned scroller that never takes its columns' width", () => {
    const scroller = setup().q("[data-board]");
    expect(scroller.getAttribute("aria-label")).toBe("Board");
    expect(scroller.getAttribute("tabindex")).toBe("0");
    const classes = scroller.getAttribute("class")!.split(" ");
    for (const c of ["@container", "relative", "overflow-x-auto"]) expect(classes).toContain(c);
  });

  it("draws the title as a link that does not drag, and the badges under it", () => {
    const { q } = setup();
    const link = q('[data-card="a"] [data-part="title"] a[data-part="link"]');
    expect(link.getAttribute("href")).toBe("#/orders/a");
    expect(link.textContent).toBe("First");
    expect(link.getAttribute("draggable")).toBe("false");
    const badges = q('[data-card="a"] [data-part="badges"]');
    expect(badges.textContent).toBe("PR #431Draft");
    expect(badges.querySelector("a")!.getAttribute("draggable")).toBe("false");
    expect(badges.querySelector(":scope > span")!.getAttribute("class")).toContain("tx-hatch");
    expect(q('[data-card="a"]').getAttribute("aria-label")).toBe("a: First. Running, in To do. PR #431, Draft.");
    expect(q('[data-card="b"] [data-part="title"]').querySelector("a")).toBeNull();
  });

  it("a plain click on a link in a movable card follows the link: it neither selects nor drags the card", () => {
    const { q, onSelect, onMove, root } = setup();
    for (const sel of ['[data-card="a"] a[data-part="link"]', '[data-card="a"] [data-part="badges"] a']) {
      const e = click(q(sel));
      expect(e.defaultPrevented).toBe(false);
      expect(root.querySelector("[data-dragging]")).toBeNull();
    }
    expect(onSelect).not.toHaveBeenCalled();
    expect(onMove).not.toHaveBeenCalled();
    // a click elsewhere on the card still selects it
    click(q('[data-card="a"] [data-part="id"]'));
    expect(onSelect).toHaveBeenCalledWith("a");
  });

  it("keys on a link are the link's: Enter opens it, Shift+arrows do not move the card", () => {
    const { q, onSelect, onMove } = setup();
    const link = q('[data-card="a"] a[data-part="link"]');
    expect(key(link, "Enter").defaultPrevented).toBe(false);
    expect(key(link, "ArrowRight", true).defaultPrevented).toBe(false);
    expect(onSelect).not.toHaveBeenCalled();
    expect(onMove).not.toHaveBeenCalled();
    // the card itself still moves
    key(q('[data-card="a"]'), "ArrowRight", true);
    expect(onMove).toHaveBeenCalledWith("a", "doing", undefined);
  });

  it("a drag that starts on the link carries the card", () => {
    const { q, onMove } = setup();
    // one DataTransfer for the whole drag, as in a browser: dragover reads the types dragstart set
    const types: string[] = [];
    const dataTransfer = { types, effectAllowed: "", setData: (type: string) => void types.push(type) };
    const drag = (el: Element, type: string) => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(e, { dataTransfer, clientY: 0 });
      el.dispatchEvent(e);
    };
    drag(q('[data-card="a"] a[data-part="link"]'), "dragstart");
    drag(q('[data-card="b"]'), "dragover");
    drag(q('[data-card="b"]'), "drop");
    expect(onMove).toHaveBeenCalledWith("a", "doing", undefined);
  });

  it("read-only: links work and nothing drags", () => {
    const { q, onSelect } = setup(false);
    expect(q('[data-card="a"]').hasAttribute("draggable")).toBe(false);
    click(q('[data-card="a"] a[data-part="link"]'));
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe("taskGraph hovered while selected", () => {
  /** The graph with the pointer at the middle of `id`'s node: how many nodes and edges are dimmed. */
  const hover = (id: string, selected?: string) => {
    const still = graph({ selectable: true });
    const box = still.querySelector(`[data-select="${id}"]`)!.parentElement!.querySelector("rect[stroke]")!;
    const num = (a: string) => Number(box.getAttribute(a));
    const pointer = { x: num("x") + num("width") / 2, y: num("y") + num("height") / 2 };
    const m = taskGraph(
      { nodes: PIN_PLAN, label: "Plan", selectable: true, selected },
      { width: 900, pointer, id: "t" },
    );
    const root = mount(toHtml(m.svg));
    return {
      nodes: root.querySelectorAll('g[opacity="0.35"]').length,
      edges: root.querySelectorAll('path[opacity="0.25"]').length,
      tip: m.tip?.title,
    };
  };

  it("hovering the selected node dims nothing: its frame is what the reader looks at after the click", () => {
    expect(hover("api", "api")).toEqual({ nodes: 0, edges: 0, tip: "Sessions" });
  });
  it("hovering any other node still dims what it does not touch, whatever is selected", () => {
    const plain = hover("api");
    expect(plain.nodes).toBeGreaterThan(0);
    expect(plain.edges).toBeGreaterThan(0);
    expect(hover("api", "spec")).toEqual(plain);
    expect(hover("docs", "api").nodes).toBeGreaterThan(0);
  });
});

describe("focus rings and selection marks keep their width on screen", () => {
  /** A line as wide on screen at every zoom: past a scene's `fit` (vector-effect) and a PanZoom's scale (its var). */
  const steady = (el: Element | null, px: number) => {
    expect(el).not.toBeNull();
    expect(el!.getAttribute("vector-effect")).toBe("non-scaling-stroke");
    expect(el!.getAttribute("stroke-width")).toBe(String(px));
    expect(el!.getAttribute("style")?.replace(/\s/g, "")).toContain(
      `stroke-width:calc(${px}px/var(--pan-zoom-scale,1))`,
    );
  };
  it("a node's ring, a station's and a crate's, and what is selected on a floor", () => {
    steady(graph({ selectable: true }).querySelector('[data-select="api"] rect.pointer-events-none'), 2);
    const root = floor({ selectable: true, selected: "build" });
    steady(root.querySelector('[data-select="build"][role="button"] rect.pointer-events-none'), 2);
    steady(root.querySelector('[data-select="WO-1"][role="button"] polygon.pointer-events-none'), 2);
    steady(root.querySelector('polygon[stroke="var(--color-ink)"][fill="none"][vector-effect]'), 2);
    const crate = floor({ selectable: true, selected: "WO-1" });
    steady(crate.querySelector('[data-select="WO-1"] polygon[stroke="var(--color-ink)"]'), 1.5);
  });

  /** A declaration of `el`'s style, worked out as a browser does at a PanZoom's `scale` (px dropped). */
  const at = (el: Element, name: string, scale: number) => {
    const decl = (el.getAttribute("style") ?? "").split(";").find((d) => d.split(":")[0].trim() === name);
    expect(decl, `${name} in the style`).toBeDefined();
    const js = decl!
      .slice(decl!.indexOf(":") + 1)
      .replace(/var\(--pan-zoom-scale, 1\)/g, String(scale))
      .replace(/(\d)px/g, "$1")
      .replace(/\bcalc\(/g, "(")
      .replace(/\bmin\(/g, "Math.min(")
      .replace(/^\s*scale\((.*)\)\s*$/, "$1");
    expect(js).toMatch(/^[\d\s.+\-*/(),Mathmin]+$/);
    return Number(new Function(`return ${js}`)());
  };
  const ZOOMS = [0.3, 1, 6];

  it("and their gap: a ring stays just clear of what it frames however far a PanZoom enlarges it", () => {
    // a node's ring and a station label's: 3px out at the drawing's own size; on screen, 2px clear of a 1px outline
    // at 30% and at 600% too (not on it far out, nor 17px off close in)
    const node = graph({ selectable: true }).querySelector('[data-select="api"]')!;
    const station = floor({ selectable: true }).querySelector('[data-select="build"][role="button"]')!;
    for (const press of [node, station]) {
      const [hit, ring] = [...press.querySelectorAll("rect")];
      const num = (el: Element, a: string) => Number(el.getAttribute(a));
      expect(num(hit, "x") - num(ring, "x")).toBe(3);
      for (const s of ZOOMS) {
        const out = (num(hit, "x") - at(ring, "x", s)) * s;
        expect(out).toBeCloseTo(s + 2, 5);
        expect((num(hit, "y") - at(ring, "y", s)) * s).toBeCloseTo(out, 5);
        expect(((at(ring, "width", s) - num(hit, "width")) / 2) * s).toBeCloseTo(out, 5);
        expect(((at(ring, "height", s) - num(hit, "height")) / 2) * s).toBeCloseTo(out, 5);
        // between the ring's inner edge (its 2px line straddles the path) and a 1px outline's outer edge
        expect(out - 1 - s / 2).toBeGreaterThanOrEqual(1);
        expect(out - 1 - s / 2).toBeLessThanOrEqual(4 + 1e-9);
      }
      expect(at(ring, "x", 1)).toBeCloseTo(num(ring, "x"), 5);
      expect(at(ring, "width", 1)).toBeCloseTo(num(ring, "width"), 5);
    }
  });
  it("and a crate's ring and its selection mark, nested, a few pixels out on screen, and inside the lane far out", () => {
    const crate = floor({ selectable: true, selected: "WO-1" }).querySelector('[data-select="WO-1"][role="button"]')!;
    const [mark, ring] = [
      crate.querySelector('polygon[stroke="var(--color-ink)"]')!,
      crate.querySelector("polygon.pointer-events-none")!,
    ];
    // drawn round the crate's middle: its outline, a hexagon as wide as twice the distance to its sides
    const xs = mark
      .getAttribute("points")!
      .trim()
      .split(/\s+/)
      .map((p) => Number(p.split(",")[0]));
    const inner = (Math.max(...xs) - Math.min(...xs)) / 2;
    const unit = inner / 0.36 / Math.cos(Math.PI / 6);
    /** How far out the outline is grown, on screen. */
    const out = (el: Element, s: number) => (at(el, "transform", s) - 1) * inner * s;
    for (const s of ZOOMS) {
      // close in, at a set distance on screen past the crate's own lines (one drawing pixel); far out, no further out
      // than a fraction of a unit in the drawing, inside the lane's window
      expect(out(mark, s)).toBeCloseTo(Math.min(s + 1.5, 0.12 * unit * s), 1);
      expect(out(ring, s)).toBeCloseTo(Math.min(s + 5, 0.26 * unit * s), 1);
      // the ring's line (2px) clear of the mark's (1.5px), from the drawing's own size in (far out, on a crate a few
      // pixels across, they meet, as they always did)
      if (s >= 1) expect(out(ring, s) - 1 - (out(mark, s) + 0.75)).toBeGreaterThan(0.5);
    }
    expect(out(ring, 6)).toBeLessThan(12);
    expect(out(mark, 6)).toBeLessThan(8);
  });
});
