import { describe, expect, it, vi } from "vitest";
import { cn } from "../src/core/cn";
import { formatDuration, formatNumber, formatPercent } from "../src/core/format";
import { STATUSES, STATUS_META, TONE_TEXT, TONE_VAR } from "../src/core/status";
import { h, toHtml } from "../src/core/vnode";
import { clamp, niceMax, niceTicks } from "../src/core/charts/kit";
import { dropBefore, keyboardMove, moveCard } from "../src/core/ui/board";
import { nextItemIndex } from "../src/core/ui/menu";
import { nextSort, sortRows, type TableRow } from "../src/core/ui/data-table";
import { blockWhilePending } from "../src/core/ui/button";
import { resolveTab } from "../src/core/ui/tabs";
import { createToaster } from "../src/core/ui/toast";
import { statusLamp } from "../src/core/ui/status-lamp";

describe("vnode", () => {
  it("drops null, undefined and false; flattens children; stringifies numbers", () => {
    const node = h("p", { class: "a", title: undefined, hidden: false }, "x", null, false, [1, ["y"]]);
    expect(node.attrs).toEqual({ class: "a" });
    expect(node.children).toEqual(["x", "1", "y"]);
  });
  it("serialises to HTML and escapes text and attributes", () => {
    expect(toHtml(h("a", { href: 'x"y', disabled: true }, "1 < 2 & 3"))).toBe(
      '<a href="x&quot;y" disabled="">1 &lt; 2 &amp; 3</a>',
    );
  });
  it("writes void elements without a closing tag, so a parser does not read two", () => {
    expect(toHtml(h("p", null, "a", h("br"), "b"))).toBe("<p>a<br>b</p>");
    expect(toHtml(h("input", { type: "checkbox", checked: true }))).toBe('<input type="checkbox" checked="">');
    expect(toHtml(h("img", { src: "x.png", alt: "" }))).toBe('<img src="x.png" alt="">');
    expect(toHtml(h("hr"))).toBe("<hr>");
  });
  it("writes style objects as kebab-case declarations", () => {
    expect(toHtml(h("i", { style: { "stroke-width": 2, "--k": "1" } }))).toContain('style="stroke-width:2;--k:1"');
  });
});

describe("status vocabulary", () => {
  it("has meta, a tone variable and a text class for every status", () => {
    for (const s of STATUSES) {
      const meta = STATUS_META[s];
      expect(meta.label).toBeTruthy();
      expect(TONE_VAR[meta.tone]).toMatch(/^var\(--color-/);
      expect(TONE_TEXT[meta.tone]).toMatch(/^text-/);
    }
  });
  it("only running work is active (motion means compute)", () => {
    expect(STATUSES.filter((s) => STATUS_META[s].active)).toEqual(["running"]);
  });
});

describe("statusLamp", () => {
  it("says the same words whether they are shown or only read: your label, else the status's name", () => {
    expect(toHtml(statusLamp({ status: "blocked", label: "Needs you" }))).toContain(">Needs you</span>");
    const hidden = toHtml(statusLamp({ status: "blocked", label: "Needs you", hideLabel: true }));
    expect(hidden).toContain('<span class="sr-only">Needs you</span>');
    expect(hidden).not.toContain("Blocked");
    expect(toHtml(statusLamp({ status: "blocked", hideLabel: true }))).toContain(
      '<span class="sr-only">Blocked</span>',
    );
  });
});

describe("format and helpers", () => {
  it("formats numbers, durations and ratios", () => {
    expect(formatNumber(1284)).toBe("1,284");
    expect(formatDuration(252)).toBe("4m 12s");
    expect(formatPercent(0.948, 1)).toBe("94.8%");
  });
  it("cn lets a later class win over an earlier one", () => {
    expect(cn("px-2 text-ink", false, "px-4")).toBe("text-ink px-4");
  });
  it("chart scales round up to a tidy maximum and include both ends", () => {
    expect(niceMax(17)).toBeGreaterThanOrEqual(17);
    const ticks = niceTicks(niceMax(17));
    expect(ticks[0]).toBe(0);
    expect(ticks[ticks.length - 1]).toBe(niceMax(17));
    expect(clamp(5, 0, 1)).toBe(1);
  });
});

describe("moveCard", () => {
  const cards = [
    { id: "a", title: "", column: "todo", status: "queued" as const },
    { id: "b", title: "", column: "todo", status: "queued" as const },
    { id: "c", title: "", column: "doing", status: "running" as const },
  ];
  const ids = (list: typeof cards, column: string) => list.filter((c) => c.column === column).map((c) => c.id);
  it("appends to another column", () => {
    const next = moveCard(cards, "a", "doing");
    expect(ids(next, "todo")).toEqual(["b"]);
    expect(ids(next, "doing")).toEqual(["c", "a"]);
  });
  it("inserts before a given card", () => {
    expect(ids(moveCard(cards, "b", "doing", "c"), "doing")).toEqual(["b", "c"]);
  });
  it("reorders inside a column", () => {
    expect(ids(moveCard(cards, "b", "todo", "a"), "todo")).toEqual(["b", "a"]);
  });
  it("does not mutate, and ignores unknown ids and self-drops", () => {
    const copy = structuredClone(cards);
    moveCard(cards, "a", "doing");
    expect(cards).toEqual(copy);
    expect(moveCard(cards, "zz", "doing")).toBe(cards);
    expect(moveCard(cards, "a", "todo", "a")).toBe(cards);
  });
});

describe("data table helpers", () => {
  const rows: TableRow[] = [
    { id: "1", cells: { name: "run 10", cost: { text: "1,200", sortValue: 1200 } } },
    { id: "2", cells: { name: "run 9", cost: { text: "900", sortValue: 900 } } },
    { id: "3", cells: { name: "run 100", cost: { text: "15", sortValue: 15 } } },
  ];
  it("sorts by sortValue when given, not by the formatted text", () => {
    expect(sortRows(rows, { column: "cost", direction: "asc" }).map((r) => r.id)).toEqual(["3", "2", "1"]);
  });
  it("sorts numbers inside text numerically", () => {
    expect(sortRows(rows, { column: "name", direction: "desc" }).map((r) => r.id)).toEqual(["3", "1", "2"]);
  });
  it("leaves the input alone and returns it untouched without a sort", () => {
    expect(sortRows(rows, undefined)).toBe(rows);
    sortRows(rows, { column: "cost", direction: "asc" });
    expect(rows[0].id).toBe("1");
  });
  it("nextSort starts ascending and flips on the same column", () => {
    expect(nextSort(undefined, "a")).toEqual({ column: "a", direction: "asc" });
    expect(nextSort({ column: "a", direction: "asc" }, "a").direction).toBe("desc");
    expect(nextSort({ column: "a", direction: "desc" }, "b")).toEqual({ column: "b", direction: "asc" });
  });
});

describe("createToaster", () => {
  it("pushes, notifies and caps the stack at max", () => {
    const t = createToaster({ max: 2 });
    const seen = vi.fn();
    t.subscribe(seen);
    t.push({ title: "a", duration: 0 });
    t.push({ title: "b", duration: 0 });
    t.push({ title: "c", duration: 0 });
    expect(t.get().map((x) => x.title)).toEqual(["b", "c"]);
    expect(seen).toHaveBeenCalledTimes(3);
  });
  it("dismissing something that is not showing changes nothing and notifies nobody", () => {
    const t = createToaster({ max: 1 });
    const evicted = t.push({ title: "a", duration: 0 });
    t.push({ title: "b", duration: 0 });
    const seen = vi.fn();
    t.subscribe(seen);
    const before = t.get();
    t.dismiss(evicted);
    t.dismiss("nope");
    expect(seen).not.toHaveBeenCalled();
    expect(t.get()).toBe(before);
  });
  it("unsubscribing stops notifications", () => {
    const t = createToaster();
    const seen = vi.fn();
    t.subscribe(seen)();
    t.push({ title: "a", duration: 0 });
    expect(seen).not.toHaveBeenCalled();
  });
  it("times out ordinary toasts but keeps failures", () => {
    vi.useFakeTimers();
    const t = createToaster();
    t.push({ title: "ok" });
    t.push({ title: "bad", status: "failed" });
    vi.advanceTimersByTime(6000);
    expect(t.get().map((x) => x.title)).toEqual(["bad"]);
    vi.useRealTimers();
  });
  it("counts a duration in seconds, and keeps a toast whose duration is 0 or Infinity", () => {
    vi.useFakeTimers();
    const t = createToaster();
    t.push({ title: "two seconds", duration: 2 });
    t.push({ title: "zero", duration: 0 });
    t.push({ title: "forever", duration: Infinity });
    vi.advanceTimersByTime(1999);
    expect(t.get().map((x) => x.title)).toEqual(["two seconds", "zero", "forever"]);
    vi.advanceTimersByTime(1);
    expect(t.get().map((x) => x.title)).toEqual(["zero", "forever"]);
    vi.advanceTimersByTime(60 * 60_000);
    expect(t.get().map((x) => x.title)).toEqual(["zero", "forever"]);
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });
  it("a toast that was dismissed or pushed out does not notify again when its time would have come", () => {
    vi.useFakeTimers();
    const t = createToaster({ max: 1 });
    const first = t.push({ title: "dismissed by hand" });
    t.dismiss(first);
    t.push({ title: "pushed out" });
    t.push({ title: "stays", duration: 0 });
    const seen = vi.fn();
    t.subscribe(seen);
    const snapshot = t.get();
    vi.advanceTimersByTime(60_000);
    expect(seen).not.toHaveBeenCalled();
    expect(t.get()).toBe(snapshot);
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });
  it("always shows at least one toast, whatever max is given", () => {
    for (const max of [0, -3, NaN, 0.4]) {
      const t = createToaster({ max });
      t.push({ title: "a", duration: 0 });
      t.push({ title: "b", duration: 0 });
      expect(t.get().map((x) => x.title)).toEqual(["b"]);
    }
  });
});

describe("small helpers", () => {
  it("resolveTab keeps a usable selection and otherwise falls back to the first enabled tab", () => {
    const tabs = [{ id: "a", disabled: true }, { id: "b" }, { id: "c" }];
    expect(resolveTab("c", tabs)).toBe("c");
    expect(resolveTab("a", tabs)).toBe("b");
    expect(resolveTab(undefined, tabs)).toBe("b");
    expect(resolveTab("gone", tabs)).toBe("b");
    expect(resolveTab("a", [{ id: "a", disabled: true }])).toBeUndefined();
    expect(resolveTab(undefined, [])).toBeUndefined();
  });
  it("blockWhilePending cancels the press only while pending", () => {
    const e = { preventDefault: vi.fn() };
    expect(blockWhilePending(false, e)).toBe(false);
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(blockWhilePending(true, e)).toBe(true);
    expect(e.preventDefault).toHaveBeenCalledTimes(1);
  });
  it("the formatter examples in the docs are what the functions return", () => {
    expect([formatNumber(0.5), formatNumber(0.5, 1), formatPercent(0.934), formatPercent(0.934, 1)]).toEqual([
      "1",
      "0.5",
      "93%",
      "93.4%",
    ]);
    expect([formatDuration(95), formatDuration(3700), formatDuration(12)]).toEqual(["1m 35s", "1h 01m", "12s"]);
  });
});

describe("the docs simulation", () => {
  it("labels a queue with the count it is showing, on every step", async () => {
    const { initialState, step } = await import("../src/docs/sim");
    let s = initialState();
    for (let i = 0; i < 40; i++) {
      s = step(s);
      for (const st of s.stations) if (st.detail?.endsWith("waiting")) expect(st.detail).toBe(`${st.queue} waiting`);
    }
  });
});

describe("board destinations", () => {
  const columns = [
    { id: "todo", cards: ["a", "b", "c"] },
    { id: "doing", cards: [] },
    { id: "done", cards: ["z"] },
  ];
  it("moves a card to the neighbouring column, and nowhere past the ends", () => {
    expect(keyboardMove("ArrowRight", columns, "b")).toEqual({ column: "doing" });
    expect(keyboardMove("ArrowLeft", columns, "z")).toEqual({ column: "doing" });
    expect(keyboardMove("ArrowLeft", columns, "a")).toBeNull();
    expect(keyboardMove("ArrowRight", columns, "z")).toBeNull();
  });
  it("moves a card one place up or down within its column", () => {
    expect(keyboardMove("ArrowUp", columns, "b")).toEqual({ column: "todo", beforeId: "a" });
    expect(keyboardMove("ArrowDown", columns, "a")).toEqual({ column: "todo", beforeId: "c" });
    expect(keyboardMove("ArrowDown", columns, "b")).toEqual({ column: "todo", beforeId: undefined });
    expect(keyboardMove("ArrowUp", columns, "a")).toBeNull();
    expect(keyboardMove("ArrowDown", columns, "c")).toBeNull();
  });
  it("ignores other keys and cards it does not know", () => {
    expect(keyboardMove("Enter", columns, "a")).toBeNull();
    expect(keyboardMove("ArrowRight", columns, "nope")).toBeNull();
  });
  it("applied with moveCard, each keyboard move lands where it says", () => {
    const cards = [
      { id: "a", column: "todo", title: "", status: "queued" as const },
      { id: "b", column: "todo", title: "", status: "queued" as const },
      { id: "c", column: "todo", title: "", status: "queued" as const },
    ];
    const down = keyboardMove("ArrowDown", columns, "a")!;
    expect(moveCard(cards, "a", down.column, down.beforeId).map((c) => c.id)).toEqual(["b", "a", "c"]);
    const last = keyboardMove("ArrowDown", columns, "b")!;
    expect(moveCard(cards, "b", last.column, last.beforeId).map((c) => c.id)).toEqual(["a", "c", "b"]);
  });
  it("drops before the first card whose middle is below the pointer, skipping the dragged card", () => {
    const cards = [
      { id: "a", top: 0, height: 40 },
      { id: "b", top: 50, height: 40 },
      { id: "c", top: 100, height: 40 },
    ];
    expect(dropBefore(cards, 10)).toBe("a");
    expect(dropBefore(cards, 30)).toBe("b");
    expect(dropBefore(cards, 10, "a")).toBe("b");
    expect(dropBefore(cards, 119)).toBe("c");
    expect(dropBefore(cards, 121)).toBeUndefined();
    expect(dropBefore([], 10)).toBeUndefined();
  });
});

describe("menu keys", () => {
  it("wraps with the arrows, jumps with Home and End, ignores everything else", () => {
    expect(nextItemIndex("ArrowDown", 0, 3)).toBe(1);
    expect(nextItemIndex("ArrowDown", 2, 3)).toBe(0);
    expect(nextItemIndex("ArrowUp", 0, 3)).toBe(2);
    expect(nextItemIndex("ArrowDown", -1, 3)).toBe(0); // nothing focused yet
    expect(nextItemIndex("Home", 2, 3)).toBe(0);
    expect(nextItemIndex("End", 0, 3)).toBe(2);
    expect(nextItemIndex("a", 0, 3)).toBeNull();
    expect(nextItemIndex("ArrowDown", 0, 0)).toBeNull();
  });
});
