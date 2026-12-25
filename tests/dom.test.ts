// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { toHtml } from "../src/core/vnode";
import { attachBoard, board, moveCard } from "../src/core/ui/board";
import { attachDataTable, dataTable, tableIntent, type TableColumn } from "../src/core/ui/data-table";
import { attachMenu, menu } from "../src/core/ui/menu";
import { attachWorkOrderList, workOrderList } from "../src/core/ui/work-order-list";
import { describeWith, tooltipDelayMs } from "../src/core/ui/tooltip";

const mount = (html: string) => {
  const root = document.createElement("div");
  root.innerHTML = html;
  document.body.append(root);
  return root;
};
const key = (el: Element, k: string, shiftKey = false) =>
  el.dispatchEvent(new KeyboardEvent("keydown", { key: k, shiftKey, bubbles: true, cancelable: true }));
// Controllers listen on the document too, so every disposer is run after each test, not only the DOM cleared.
const disposers: (() => void)[] = [];
afterEach(() => {
  disposers.splice(0).forEach((off) => off());
  document.body.innerHTML = "";
});

describe("attachMenu", () => {
  const items = [
    { id: "a", label: "A" },
    { id: "b", label: "B", disabled: true },
    { id: "c", label: "C" },
  ];
  const setup = () => {
    const root = mount(toHtml(menu({ label: "Actions", items })));
    const onSelect = vi.fn();
    const off = attachMenu(root, { onSelect });
    disposers.push(off);
    const trigger = root.querySelector<HTMLElement>("[data-menu-trigger]")!;
    const list = root.querySelector<HTMLElement>("[role=menu]")!;
    return { root, onSelect, off, trigger, list };
  };
  it("opens on click, focuses the first item and reports expanded", () => {
    const { trigger, list } = setup();
    trigger.click();
    expect(list.hasAttribute("data-open")).toBe(true);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement?.textContent).toBe("A");
  });
  it("arrows wrap and skip disabled items; Escape closes and refocuses the trigger", () => {
    const { trigger, list } = setup();
    trigger.focus();
    key(trigger, "ArrowDown");
    key(document.activeElement!, "ArrowDown");
    expect(document.activeElement?.textContent).toBe("C");
    key(document.activeElement!, "ArrowDown");
    expect(document.activeElement?.textContent).toBe("A");
    key(document.activeElement!, "End");
    expect(document.activeElement?.textContent).toBe("C");
    key(document.activeElement!, "Escape");
    expect(list.hasAttribute("data-open")).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });
  it("choosing an item closes the menu and reports its id", () => {
    const { trigger, list, onSelect } = setup();
    trigger.click();
    list.querySelector<HTMLElement>('[data-id="c"]')!.click();
    expect(onSelect).toHaveBeenCalledWith("c");
    expect(list.hasAttribute("data-open")).toBe(false);
  });
  it("cleanup removes the listeners", () => {
    const { trigger, list, off } = setup();
    off();
    trigger.click();
    expect(list.hasAttribute("data-open")).toBe(false);
  });
});

describe("attachBoard (keyboard)", () => {
  const columns = [
    { id: "todo", label: "To do" },
    { id: "doing", label: "Doing" },
  ];
  const cards = [
    { id: "a", title: "First", column: "todo", status: "queued" as const },
    { id: "b", title: "Second", column: "todo", status: "queued" as const },
  ];
  const setup = (movable = true) => {
    const root = mount(toHtml(board({ label: "Board", columns, cards, movable })));
    const onMove = vi.fn();
    const onSelect = vi.fn();
    disposers.push(attachBoard(root, { onMove, onSelect }));
    return { root, onMove, onSelect, card: (id: string) => root.querySelector<HTMLElement>(`[data-card="${id}"]`)! };
  };
  it("Shift+arrows report moves across and within columns, and announce them", () => {
    const { root, onMove, card } = setup();
    key(card("a"), "ArrowRight", true);
    expect(onMove).toHaveBeenLastCalledWith("a", "doing", undefined);
    expect(root.querySelector("[data-live]")?.textContent).toBe("a moved to Doing.");
    key(card("b"), "ArrowUp", true);
    expect(onMove).toHaveBeenLastCalledWith("b", "todo", "a");
    key(card("a"), "ArrowLeft", true);
    expect(onMove).toHaveBeenCalledTimes(2);
  });
  it("Enter selects; plain arrows do nothing", () => {
    const { onMove, onSelect, card } = setup();
    key(card("a"), "Enter");
    expect(onSelect).toHaveBeenCalledWith("a");
    key(card("a"), "ArrowRight");
    expect(onMove).not.toHaveBeenCalled();
  });
  it("a board without movable cards cannot be rearranged", () => {
    const { onMove, card } = setup(false);
    expect(card("a").hasAttribute("draggable")).toBe(false);
    key(card("a"), "ArrowRight", true);
    expect(onMove).not.toHaveBeenCalled();
  });
});

describe("attachBoard (focus)", () => {
  const columns = [
    { id: "a", label: "A" },
    { id: "b", label: "B" },
    { id: "c", label: "C" },
  ];
  type Card = {
    id: string;
    title: string;
    column: string;
    status: "queued";
    actions?: { id: string; label: string }[];
  };
  const card = (id: string, column: string): Card => ({ id, title: id, column, status: "queued" });
  const start = [card("C-1", "a"), card("C-2", "a"), card("C-3", "a"), card("C-4", "b")];
  const setup = (
    cards: Card[] = start,
    on: { onMove?: (id: string, column: string, before?: string) => void } = {},
  ) => {
    const root = mount(toHtml(board({ label: "Board", columns, cards, movable: true })));
    disposers.push(attachBoard(root, on));
    const el = (id: string) => root.querySelector<HTMLElement>(`[data-card="${id}"]`)!;
    const list = (column: string) => root.querySelector(`[data-column="${column}"] ul`)!;
    /** Redraw the whole board, every element new, as a renderer without keys would. */
    const redraw = (next: Card[]) => {
      root.innerHTML = toHtml(board({ label: "Board", columns, cards: next, movable: true }));
    };
    return { root, el, list, redraw };
  };
  const focused = () =>
    document.activeElement?.getAttribute("data-card") ??
    (document.activeElement?.hasAttribute("data-board") ? "board" : document.activeElement?.tagName);
  // the observer's callback and the controller's own judgement both run as microtasks
  const settle = () => new Promise((r) => setTimeout(r));

  it("when the app moves the focused card to another column, focus stays on it", async () => {
    const { el, list } = setup();
    el("C-2").focus();
    // as React does it: the same element, taken out of one list and put in another
    list("c").append(el("C-2"));
    await settle();
    expect(focused()).toBe("C-2");
  });
  it("…and when the app redraws the board with new elements", async () => {
    const { el, redraw } = setup();
    el("C-2").focus();
    redraw(moveCard(start, "C-2", "c"));
    await settle();
    expect(focused()).toBe("C-2");
    expect(document.activeElement).toBe(el("C-2"));
  });
  it("when a card is moved past the focused one, or the focused one within its column, it keeps focus", async () => {
    const { el, list } = setup();
    el("C-1").focus();
    // as Svelte's keyed each does it: the moved card is taken out and put back, which drops its focus
    list("a").insertBefore(el("C-2"), el("C-1"));
    await settle();
    expect(focused()).toBe("C-1");
    list("a").append(el("C-1"));
    await settle();
    expect(focused()).toBe("C-1");
  });
  it("when the focused card leaves, focus goes to the next card in its column, else the one before", async () => {
    const { el } = setup();
    el("C-2").focus();
    el("C-2").remove();
    await settle();
    expect(focused()).toBe("C-3");
    el("C-3").remove();
    await settle();
    expect(focused()).toBe("C-1");
  });
  it("when its column is left empty, focus goes to the first card of the nearest column, else to the board", async () => {
    const { el, redraw } = setup([card("C-1", "a"), card("C-4", "b"), card("C-5", "c")]);
    el("C-4").focus();
    redraw([card("C-1", "a"), card("C-5", "c")]);
    await settle();
    // the next column first, when two are as near
    expect(focused()).toBe("C-5");
    redraw([card("C-1", "a")]);
    await settle();
    expect(focused()).toBe("C-1");
    redraw([]);
    await settle();
    expect(focused()).toBe("board");
  });
  it("a keyboard move keeps focus on the moved card, wherever the app puts it", async () => {
    const { el, list } = setup(start, {
      onMove: (id, column) => list(column).append(el(id)),
    });
    el("C-1").focus();
    key(el("C-1"), "ArrowRight", true);
    await settle();
    expect(focused()).toBe("C-1");
    expect(el("C-1").closest("[data-column]")?.getAttribute("data-column")).toBe("b");
  });
  it("focus on a card's own button follows the card, to the card itself once the button is gone", async () => {
    const { el, redraw } = setup([{ ...card("C-1", "a"), actions: [{ id: "retry", label: "Retry" }] }]);
    el("C-1").querySelector<HTMLElement>('[data-action="retry"]')!.focus();
    redraw([card("C-1", "b")]);
    await settle();
    expect(focused()).toBe("C-1");
  });
  it("focus on a card's own button stays on that button when the card is taken out and put back", async () => {
    const { el, list } = setup([card("C-1", "a"), { ...card("C-2", "a"), actions: [{ id: "retry", label: "Retry" }] }]);
    const retry = el("C-2").querySelector<HTMLElement>('[data-action="retry"]')!;
    retry.focus();
    // as Svelte's keyed each does it, the card is re-inserted: the same button, still in its card
    list("a").insertBefore(el("C-2"), el("C-1"));
    await settle();
    expect(document.activeElement).toBe(retry);
  });
  it("focus the reader or the app sends away stays away", async () => {
    const { el, redraw } = setup();
    el("C-2").focus();
    el("C-2").blur();
    await settle();
    redraw(start.filter((c) => c.id !== "C-2"));
    await settle();
    expect(document.activeElement).toBe(document.body);
    const outside = document.body.appendChild(document.createElement("button"));
    el("C-1").focus();
    outside.focus();
    redraw(start.filter((c) => c.id !== "C-1"));
    await settle();
    expect(document.activeElement).toBe(outside);
  });
  it("when focus could not be put back, it is not taken back later", async () => {
    const { el, redraw } = setup();
    el("C-1").focus();
    redraw(start.filter((c) => c.id !== "C-1"));
    // the card that would take focus cannot (hidden, say)
    el("C-2").focus = () => {};
    await settle();
    expect(document.activeElement).toBe(document.body);
    // the board changes again: focus stays where the reader left it
    redraw(start.filter((c) => c.id !== "C-1" && c.id !== "C-3"));
    await settle();
    expect(document.activeElement).toBe(document.body);
  });
  it("detached, it does nothing", async () => {
    const { el } = setup();
    el("C-2").focus();
    disposers.splice(0).forEach((off) => off());
    el("C-2").remove();
    await settle();
    expect(document.activeElement).toBe(document.body);
  });
});

describe("board cards", () => {
  const card = (extra: object) =>
    mount(
      toHtml(
        board({
          label: "b",
          columns: [{ id: "c", label: "C" }],
          cards: [{ id: "a", title: "T", column: "c", status: "idle", ...extra }],
        }),
      ),
    ).querySelector("[data-card]")!;
  it("renders no footer, and no stray zero, without an assignee or tags", () => {
    for (const extra of [{}, { tags: [] }, { tags: undefined }]) expect(card(extra).textContent).toBe("aT");
  });
  it("columns are named groups, not landmarks, so two boards with the same columns can share a page", () => {
    const columns = [
      { id: "todo", label: "To do" },
      { id: "doing", label: "Doing" },
    ];
    const one = () => toHtml(board({ label: "Board", columns, cards: [] }));
    const root = mount(one() + one());
    const cols = root.querySelectorAll("[data-column]");
    expect(cols).toHaveLength(4);
    for (const col of cols) {
      expect(col.tagName).toBe("DIV");
      expect(col.getAttribute("role")).toBe("group");
      expect(col.getAttribute("aria-label")).toMatch(/^(To do|Doing), 0 cards$/);
    }
    // a <header> outside a section would be a banner landmark of its own
    expect(root.querySelectorAll("section, header, [role=region], [role=banner]")).toHaveLength(0);
  });
  it("renders tags and assignee when given", () => {
    expect(card({ tags: ["api", "infra"] }).textContent).toContain("api · infra");
    expect(card({ assignee: "builder-07", tags: [] }).textContent).toContain("builder-07");
  });
});

describe("attachBoard (drag and drop)", () => {
  // jsdom has no DragEvent or layout, so this drives the handlers with plain events; a real browser run is in CI's a11y job and the docs.
  // One drag carries one DataTransfer from dragstart to drop, as in a browser: what dragstart sets, dragover reads.
  const transfer = (types: string[] = []) => ({
    types,
    effectAllowed: "",
    setData(type: string) {
      if (!types.includes(type)) types.push(type);
    },
  });
  let dataTransfer = transfer();
  const drag = (el: Element, type: string, init: object = {}) => {
    if (type === "dragstart") dataTransfer = transfer();
    const e = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(e, { dataTransfer, clientY: 0, ...init });
    el.dispatchEvent(e);
  };
  const setup = () => {
    const columns = [
      { id: "todo", label: "To do" },
      { id: "doing", label: "Doing" },
    ];
    const cards = [
      { id: "a", title: "A", column: "todo", status: "queued" as const },
      { id: "b", title: "B", column: "doing", status: "queued" as const },
    ];
    const root = mount(toHtml(board({ label: "Board", columns, cards, movable: true })));
    const onMove = vi.fn();
    disposers.push(attachBoard(root, { onMove }));
    const q = (sel: string) => root.querySelector<HTMLElement>(sel)!;
    const markers = () => root.querySelectorAll("[data-drop],[data-before],[data-dragging]").length;
    return { root, onMove, q, markers };
  };
  it("a drop reports the move and leaves no drag markers, even if the dragged card is replaced before dragend", () => {
    const { onMove, q, markers } = setup();
    drag(q('[data-card="a"]'), "dragstart");
    drag(q('[data-card="b"]'), "dragover");
    expect(markers()).toBeGreaterThan(0);
    // the app re-renders on move and the old card element is gone: its dragend never reaches the board
    onMove.mockImplementation(() => q('[data-card="a"]').remove());
    drag(q('[data-card="b"]'), "drop");
    expect(onMove).toHaveBeenCalledWith("a", "doing", undefined);
    expect(markers()).toBe(0);
    // and the board is ready for the next drag, not stuck in the last one
    drag(q('[data-card="b"]'), "dragover");
    expect(markers()).toBe(0);
  });
  it("a cancelled drag also clears up", () => {
    const { onMove, q, markers } = setup();
    drag(q('[data-card="a"]'), "dragstart");
    drag(q('[data-column="doing"]'), "dragover");
    drag(q('[data-card="a"]'), "dragend");
    expect(markers()).toBe(0);
    expect(onMove).not.toHaveBeenCalled();
  });
  it("a drag whose card the app re-rendered away ends when its dragend fires on the detached card", () => {
    const { root, onMove, q, markers } = setup();
    const a = q('[data-card="a"]');
    drag(a, "dragstart");
    drag(q('[data-card="b"]'), "dragover");
    expect(markers()).toBeGreaterThan(0);
    // the app moves the card while it is held: its old element is gone, and the browser ends the drag there
    a.remove();
    drag(a, "dragend");
    expect(markers()).toBe(0);
    // so a link or a file dropped on the board later is not taken for the card
    drag(q('[data-column="doing"]'), "dragover", { dataTransfer: transfer(["text/uri-list", "text/plain"]) });
    drag(q('[data-column="doing"]'), "drop", { dataTransfer: transfer(["text/uri-list", "text/plain"]) });
    expect(onMove).not.toHaveBeenCalled();
    expect(markers()).toBe(0);
    // and the next card drag still works
    drag(q('[data-card="b"]'), "dragstart");
    drag(q('[data-column="todo"]'), "dragover");
    drag(q('[data-column="todo"]'), "drop");
    expect(onMove).toHaveBeenCalledWith("b", "todo", undefined);
    expect(root.querySelectorAll("[data-drop],[data-before]")).toHaveLength(0);
  });
  it("only the board's own drag is highlighted or dropped, even while a card is held", () => {
    const { onMove, q, markers } = setup();
    drag(q('[data-card="a"]'), "dragstart");
    const foreign = { dataTransfer: transfer(["Files"]) };
    const over = new Event("dragover", { bubbles: true, cancelable: true });
    Object.assign(over, { clientY: 0, ...foreign });
    q('[data-column="doing"]').dispatchEvent(over);
    expect(over.defaultPrevented).toBe(false);
    expect(markers()).toBe(0);
    drag(q('[data-column="doing"]'), "drop", foreign);
    expect(onMove).not.toHaveBeenCalled();
  });
});

describe("describeWith", () => {
  it("adds to existing descriptions and takes out only its own id", () => {
    const el = mount('<input aria-describedby="hint error">').querySelector("input")!;
    const off = describeWith(el, "tip");
    describeWith(el, "tip");
    expect(el.getAttribute("aria-describedby")).toBe("hint error tip");
    off();
    expect(el.getAttribute("aria-describedby")).toBe("hint error");
    const bare = mount("<button></button>").querySelector("button")!;
    describeWith(bare, "tip")();
    expect(bare.hasAttribute("aria-describedby")).toBe(false);
  });
});

describe("tooltipDelayMs", () => {
  it("turns openDelay seconds into a timer's milliseconds, 0.3 s by default, never negative or NaN", () => {
    expect(tooltipDelayMs()).toBe(300);
    expect(tooltipDelayMs(undefined)).toBe(300);
    expect(tooltipDelayMs(0)).toBe(0);
    expect(tooltipDelayMs(1.25)).toBe(1250);
    expect(tooltipDelayMs(-1)).toBe(0);
    expect(tooltipDelayMs(Number.NaN)).toBe(300);
  });
});

describe("workOrderList", () => {
  it("marks the selected order in ink, the colour of selected state, not in signal", () => {
    const html = toHtml(
      workOrderList({
        selectable: true,
        selected: "WO-2",
        items: [
          { id: "WO-1", title: "One", status: "running" },
          { id: "WO-2", title: "Two", status: "queued" },
        ],
      }),
    );
    const root = mount(html);
    const marker = root.querySelector('[aria-pressed="true"] > span[aria-hidden="true"]')!;
    expect(marker.className).toContain("bg-ink");
    expect(marker.className).toContain("scale-x-100");
    expect(marker.className).not.toContain("signal");
  });
});

describe("attachWorkOrderList", () => {
  const draw = (ids: string[]) =>
    toHtml(workOrderList({ selectable: true, items: ids.map((id) => ({ id, title: id, status: "queued" as const })) }));
  const setup = (ids = ["a", "b", "c"]) => {
    const root = mount(draw(ids));
    const on = { onSelect: vi.fn() };
    disposers.push(attachWorkOrderList(root, on));
    const row = (id: string) => root.querySelector<HTMLElement>(`[data-id="${id}"]`)!;
    return { root, on, row, redraw: (next: string[]) => void (root.innerHTML = draw(next)) };
  };
  const focused = () => document.activeElement?.getAttribute("data-id") ?? document.activeElement?.tagName;
  const settle = () => new Promise((r) => setTimeout(r));

  it("reports a press on a row", () => {
    const { root, on, row } = setup();
    (row("b").querySelector('[data-part="title"]') as HTMLElement).click();
    root.querySelector("ul")!.click();
    expect(on.onSelect.mock.calls).toEqual([["b"]]);
  });
  it("when the focused row leaves, focus goes to the next row, else the one before, else the list", async () => {
    const { root, row, redraw } = setup();
    row("b").focus();
    row("b").closest("li")!.remove();
    await settle();
    expect(focused()).toBe("c");
    redraw(["a"]);
    await settle();
    expect(focused()).toBe("a");
    redraw([]);
    await settle();
    expect(document.activeElement).toBe(root.querySelector("ul"));
    disposers.splice(0).forEach((off) => off());
    expect(root.querySelector("ul")!.hasAttribute("tabindex")).toBe(false);
  });
  it("when rows move, focus stays on its own row", async () => {
    const { row } = setup();
    row("a").focus();
    const li = row("a").closest("li")!;
    li.parentElement!.append(li);
    await settle();
    expect(focused()).toBe("a");
  });
  it("focus the reader or the app sends away stays away", async () => {
    const { row, redraw } = setup();
    row("b").focus();
    row("b").blur();
    await settle();
    redraw(["a", "c"]);
    await settle();
    expect(document.activeElement).toBe(document.body);
  });
});

describe("dataTable", () => {
  const html = toHtml(
    dataTable({
      label: "Runs",
      selectable: true,
      sort: { column: "n", direction: "desc" },
      columns: [
        { id: "id", label: "Run" },
        { id: "n", label: "N", numeric: true, sortable: true },
      ],
      rows: [{ id: "r1", cells: { id: "R-1", n: "4" } }],
    }),
  );
  it("marks the sorted column and reads clicks as intent", () => {
    const root = mount(html);
    expect(root.querySelector("th[aria-sort]")?.getAttribute("aria-sort")).toBe("descending");
    expect(tableIntent(root.querySelector("[data-sort] svg"))).toEqual({ sort: "n" });
    expect(tableIntent(root.querySelector("tbody td:last-child"))).toEqual({ select: "r1" });
    expect(tableIntent(root.querySelector("caption"))).toBeUndefined();
  });
  it("marks the selected row in ink, the colour of selected state, not in signal", () => {
    const row = dataTable({
      label: "Runs",
      selectable: true,
      selected: "r1",
      columns: [{ id: "id", label: "Run" }],
      rows: [
        { id: "r1", cells: { id: "R-1" } },
        { id: "r2", cells: { id: "R-2" } },
      ],
    });
    const root = mount(toHtml(row));
    const selected = root.querySelector('tr[aria-current="true"]')!;
    expect(selected.getAttribute("data-id")).toBe("r1");
    expect(selected.className).toContain("var(--color-ink)");
    expect(selected.className).not.toContain("signal");
  });
  it("gives a selectable row a real button, and an empty table a message", () => {
    const root = mount(html);
    expect(root.querySelector("tbody button")?.textContent).toBe("R-1");
    expect(toHtml(dataTable({ label: "x", columns: [{ id: "a", label: "A" }], rows: [], empty: "No runs" }))).toContain(
      "No runs",
    );
  });
});

describe("attachDataTable", () => {
  const draw = (ids: string[], columns: TableColumn[] = [{ id: "n", label: "Name", sortable: true }]) =>
    toHtml(
      dataTable({ label: "Movers", selectable: true, columns, rows: ids.map((id) => ({ id, cells: { n: id } })) }),
    );
  const setup = (ids = ["a", "b", "c"], columns?: TableColumn[]) => {
    const root = mount(draw(ids, columns));
    const on = { onSelect: vi.fn(), onSort: vi.fn() };
    disposers.push(attachDataTable(root, on));
    return { root, on, row: (id: string) => root.querySelector<HTMLElement>(`tbody tr[data-id="${id}"]`)! };
  };
  const button = (root: HTMLElement, id: string) => root.querySelector<HTMLElement>(`[data-select="${id}"]`)!;
  const focused = () => document.activeElement?.getAttribute("data-select") ?? document.activeElement?.tagName;
  // the observer's callback and the controller's own judgement both run as microtasks
  const settle = () => new Promise((r) => setTimeout(r));

  it("routes a press on a row or a sortable header, read from the handlers at the time", () => {
    const { root, on } = setup();
    (root.querySelector('tbody tr[data-id="c"] td') as HTMLElement).click();
    (root.querySelector('[data-sort="n"] svg') as unknown as HTMLElement).dispatchEvent(
      new MouseEvent("click", { bubbles: true }),
    );
    root.querySelector("caption")!.click();
    expect(on.onSelect.mock.calls).toEqual([["c"]]);
    expect(on.onSort.mock.calls).toEqual([["n"]]);
  });
  it("when the focused row leaves, focus goes to the next row", async () => {
    const { root, row } = setup();
    button(root, "b").focus();
    row("b").remove();
    await settle();
    expect(focused()).toBe("c");
  });
  it("as Chromium does it: a blur reported while the row is still there, then the row goes", async () => {
    const { root, row } = setup();
    const b = button(root, "b");
    b.focus();
    // Chromium fires the blur of a removed element before it removes it, with focus already on the page
    b.blur();
    row("b").remove();
    await settle();
    expect(focused()).toBe("c");
    // …and a row moved by a re-sort keeps it
    button(root, "c").blur();
    row("c").parentElement!.prepend(row("c"));
    await settle();
    expect(focused()).toBe("c");
  });
  it("when the last row leaves, focus goes to the one before it", async () => {
    const { root, row } = setup();
    button(root, "c").focus();
    row("c").remove();
    await settle();
    expect(focused()).toBe("b");
  });
  it("when every row leaves, focus goes to a sort button, else to the table: never to the page", async () => {
    for (const columns of [undefined, [{ id: "n", label: "Name" }]]) {
      const { root } = setup(["a", "b"], columns);
      button(root, "a").focus();
      root.querySelector("tbody")!.replaceChildren();
      await settle();
      expect(root.contains(document.activeElement)).toBe(true);
      expect(document.activeElement).toBe(root.querySelector(columns ? "table" : "[data-sort]"));
      disposers.splice(0).forEach((off) => off());
      if (columns) expect(root.querySelector("table")!.hasAttribute("tabindex")).toBe(false);
      document.body.innerHTML = "";
    }
  });
  it("when the rows re-sort, focus stays on its own row", async () => {
    const { root, row } = setup();
    button(root, "b").focus();
    // moving a focused element drops its focus, in every browser
    row("b").parentElement!.append(row("b"));
    await settle();
    expect(focused()).toBe("b");
    // and the place it holds is the new one: when it leaves now, the row before it takes focus
    row("b").remove();
    await settle();
    expect(focused()).toBe("c");
  });
  it("focus the reader or the app sends away stays away, even if the row then leaves", async () => {
    const { root, row } = setup();
    button(root, "b").focus();
    button(root, "b").blur();
    await settle();
    row("b").remove();
    await settle();
    expect(document.activeElement).toBe(document.body);
    // and when the app removes it straight after, as a renderer does (a moment later, not in the same run of script:
    // a blur and then a removal in one run is what Chromium reports for a removal alone)
    button(root, "a").focus();
    button(root, "a").blur();
    await Promise.resolve();
    row("a").remove();
    await settle();
    expect(document.activeElement).toBe(document.body);
    // focus taken elsewhere on the page
    const outside = document.body.appendChild(document.createElement("button"));
    button(root, "c").focus();
    outside.focus();
    row("c").remove();
    await settle();
    expect(document.activeElement).toBe(outside);
  });
  it("when the app hides the table as the focused row leaves, focus stays on the page, then and later", async () => {
    // jsdom does no layout, so a button in a hidden box would take focus: refuse it, as a browser does
    const focus = HTMLElement.prototype.focus;
    const spy = vi.spyOn(HTMLElement.prototype, "focus").mockImplementation(function (this: HTMLElement, o) {
      if (!this.closest("[hidden]")) focus.call(this, o);
    });
    try {
      // other rows remain (the next row is chosen), and the last row with a sortable column (its sort button is)
      for (const [ids, gone] of [
        [["a", "b", "c"], "b"],
        [["a"], "a"],
      ] as const) {
        const { root, row } = setup([...ids]);
        button(root, gone).focus();
        root.hidden = true;
        row(gone).remove();
        await settle();
        expect(document.activeElement).toBe(document.body);
        // rows arrive later, the table shown again: focus is not pulled back from the page
        root.hidden = false;
        const fresh = mount(draw(["z"])).querySelector('tbody tr[data-id="z"]')!;
        root.querySelector("tbody")!.append(fresh);
        await settle();
        expect(document.activeElement).toBe(document.body);
        disposers.splice(0).forEach((off) => off());
        document.body.innerHTML = "";
      }
    } finally {
      spy.mockRestore();
    }
  });
  it("detached, it does nothing", async () => {
    const { root, row } = setup();
    button(root, "b").focus();
    disposers.splice(0).forEach((off) => off());
    row("b").remove();
    await settle();
    expect(document.activeElement).toBe(document.body);
  });
});
