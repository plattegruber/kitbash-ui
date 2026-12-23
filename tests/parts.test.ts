// @vitest-environment jsdom
// The logic of the parts an app had to build itself: which card holds the primary, what an external link is made of,
// the suggestion list, and the stat row's rules for every count of cells.
import { describe, expect, it } from "vitest";
import { STATUSES } from "../src/core/status";
import { attentionLead, attentionPrimary, attentionTitle } from "../src/core/ui/attention-card";
import { collapsibleIds } from "../src/core/ui/collapsible";
import { externalLinkParts, isPlainClick } from "../src/core/ui/external-link";
import { suggestionList, suggestionsId } from "../src/core/ui/field";
import { PANES } from "../src/core/ui/panes";
import { STAT_HOW, statHead, statParts } from "../src/core/ui/stat";
import { STAT_ROW } from "../src/core/ui/stat-row";
import { toHtml, type VNode } from "../src/core/vnode";

describe("attentionPrimary", () => {
  it("is the first card that waits on its owner", () => {
    const items = [{ status: "running" }, { status: "failed" }, { status: "blocked" }, { status: "blocked" }] as const;
    expect(attentionPrimary(items)).toBe(2);
  });
  it("is -1 when nothing waits, and for an empty queue: then the view keeps its own primary", () => {
    expect(attentionPrimary([{ status: "running" }, { status: "failed" }, { status: "done" }])).toBe(-1);
    expect(attentionPrimary([])).toBe(-1);
  });
  it("an app can say what waits", () => {
    const items = [{ status: "running" }, { status: "failed" }, { status: "blocked" }] as const;
    expect(attentionPrimary(items, (s) => s === "failed" || s === "blocked")).toBe(1);
  });
  it("gives one card the primary: the lead of every other is secondary", () => {
    const items = [{ status: "failed" }, { status: "blocked" }, { status: "blocked" }] as const;
    const first = attentionPrimary(items);
    expect(items.map((_, i) => attentionLead(i === first))).toEqual(["secondary", "primary", "secondary"]);
    expect(attentionLead(undefined)).toBe("secondary");
  });
});

describe("attentionTitle", () => {
  it.each(STATUSES)("%s: a lamp whose name is read, then the title", (status) => {
    const html = toHtml(attentionTitle({ status, title: "Approve" }));
    expect(html).toContain("<svg");
    expect(html).toMatch(/sr-only">[A-Z][a-z]+<\/span>/);
    expect(html.endsWith("Approve</span></span>")).toBe(true);
  });
  it("writes out marks that would reorder the title's letters", () => {
    const html = toHtml(attentionTitle({ status: "blocked", title: "Open a‮gnp.exe" }));
    expect(html).toContain("a&lt;U+202E&gt;gnp.exe");
    expect(html).not.toContain("‮");
  });
});

describe("externalLinkParts", () => {
  it("keeps a web address and says where it opens", () => {
    expect(externalLinkParts({ href: "https://example.com/a b" })).toEqual({
      href: "https://example.com/a%20b",
      text: "https://example.com/a b",
      hint: "(opens in a new tab)",
    });
    expect(externalLinkParts({ href: "https://example.com" }, true).hint).toBe("(opens outside this page)");
  });
  it.each(["javascript:alert(1)", "JAVASCRIPT:alert(1)", "data:text/html,x", "file:///etc/passwd", "vbscript:x"])(
    "refuses %s, even when listed",
    (href) => {
      expect(externalLinkParts({ href }).href).toBeNull();
      expect(externalLinkParts({ href, schemes: ["javascript", "data", "file", "vbscript"] }).href).toBeNull();
    },
  );
  it("keeps an app's own scheme only when it is listed", () => {
    expect(externalLinkParts({ href: "tower://run/42" }).href).toBeNull();
    expect(externalLinkParts({ href: "tower://run/42", schemes: ["tower"] }).href).toBe("tower://run/42");
  });
  it("shows an address with reordering marks written out", () => {
    expect(externalLinkParts({ href: "https://x.test/a‮gnp.exe" }).text).toBe("https://x.test/a<U+202E>gnp.exe");
  });
});

describe("isPlainClick", () => {
  const click = { button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, defaultPrevented: false };
  it("is the main button with no modifier, not yet cancelled", () => {
    expect(isPlainClick(click)).toBe(true);
  });
  it.each([
    { button: 1 },
    { button: 2 },
    { ctrlKey: true },
    { metaKey: true },
    { shiftKey: true },
    { altKey: true },
    { defaultPrevented: true },
  ])("is not %o", (change) => {
    expect(isPlainClick({ ...click, ...change })).toBe(false);
  });
});

describe("suggestionList", () => {
  const options = (node: VNode) => node.children.filter((c): c is VNode => typeof c !== "string");
  it("is a datalist with the id, one option per value, each value once, in order", () => {
    const list = suggestionList("m-suggestions", ["b", "a", "b", "c"]);
    expect(list.tag).toBe("datalist");
    expect(list.attrs.id).toBe("m-suggestions");
    expect(options(list).map((o) => o.attrs.value)).toEqual(["b", "a", "c"]);
    expect(options(list).every((o) => o.attrs.label === undefined)).toBe(true);
  });
  it("offers a value with reordering marks as it is, labelled with the marks written out", () => {
    const [option] = options(suggestionList("x", ["a‮b"]));
    expect(option.attrs.value).toBe("a‮b");
    expect(option.attrs.label).toBe("a<U+202E>b");
  });
  it("ids come from one base and do not meet the control's", () => {
    expect(suggestionsId("r1")).toBe("r1-suggestions");
    expect(collapsibleIds("r1")).toEqual({ title: "r1-title", body: "r1-body" });
  });
});

describe("PANES", () => {
  it("columns become the custom property the grid reads, only when given", () => {
    expect(PANES.style("20rem 1fr")).toEqual({ "--panes": "20rem 1fr" });
    expect(PANES.style()).toEqual({});
    expect(PANES.grid("20rem 1fr")).toContain("@3xl:grid-cols-[var(--panes)]");
    expect(PANES.grid()).not.toContain("var(--panes)");
    expect(PANES.grid()).toContain("@3xl:auto-cols-[minmax(0,1fr)]");
  });
  it("every level that scrolls is positioned, and rows can shrink below their content", () => {
    for (const cls of [PANES.root(), PANES.pane(), PANES.pane({ scroll: false })])
      expect(cls.split(" ")).toContain("relative");
    expect(PANES.root()).toContain("min-h-0");
    expect(PANES.grid()).toContain("@3xl:grid-rows-[minmax(0,1fr)]");
    expect(PANES.pane()).toContain("@3xl:overflow-y-auto");
    expect(PANES.pane({ scroll: false })).not.toContain("overflow");
  });
});

/**
 * The stat row's rules, read from its classes the way the browser does: for each width, which cells match the
 * selector of each `border-l` and `border-t` class. jsdom evaluates `:nth-child`, so the formulas are what is tested.
 */
describe("statHead", () => {
  it("marks the rolling value as a part, so a dense row can restyle it", () => {
    const html = statHead({ label: "Shipped", value: "12", unit: "PRs" })
      .map((n) => toHtml(n))
      .join("");
    expect(html).toMatch(/<span[^>]*data-part="value"[^>]*>/);
    expect(html).toContain('data-part="label"');
    expect(html).toContain('data-part="figure"');
    expect(html).not.toContain('data-part="note"');
  });
  it("puts a note under the figure in the figure's type, one line that truncates", () => {
    const head = statHead({ label: "Idea → merged", value: "3h 12m", note: "last 30 · p95 4h 04m" });
    expect(head.map((n) => n.attrs["data-part"])).toEqual(["label", "figure", "note"]);
    const note = head[2];
    expect(note.children).toEqual(["last 30 · p95 4h 04m"]);
    for (const cls of ["num", "truncate", "text-ink-3"]) expect(String(note.attrs.class).split(" ")).toContain(cls);
  });
  it("leaves `how` to the shells, and names the button by what it explains", () => {
    const html = statHead({ label: "Shipped today", value: "12", how: "Merged today" })
      .map((n) => toHtml(n))
      .join("");
    expect(html).not.toContain("Merged today");
    expect(STAT_HOW.name("Shipped today")).toBe("How Shipped today is counted");
    const { label, figure, note } = statParts({ label: "Shipped today", value: "12", note: "8.4/day" });
    expect([label.attrs["data-part"], figure.attrs["data-part"], note?.attrs["data-part"]]).toEqual([
      "label",
      "figure",
      "note",
    ]);
  });
});

describe("STAT_ROW", () => {
  /** Container breakpoints in rem, as Tailwind defines them. */
  const BP: Record<string, number> = { "2xl": 42, "3xl": 48, "5xl": 64 };
  type Columns = 2 | 3 | 4 | 6;
  /** How many across at a width (rem): two when narrow; six goes three at a middle width. */
  const across = (columns: Columns, rem: number) =>
    columns === 6
      ? rem >= 64
        ? 6
        : rem >= 42
          ? 3
          : 2
      : columns === 2
        ? 2
        : rem >= BP[columns === 3 ? "2xl" : "3xl"]
          ? columns
          : 2;
  /** The utility of a class and whether its container variants hold at a width; unknown variants fail the test. */
  function at(cls: string, rem: number) {
    const parts = cls.split(":");
    const utility = parts.pop()!;
    let holds = true;
    while (parts[0]?.startsWith("@")) {
      const v = parts.shift()!;
      const max = v.startsWith("@max-");
      const bp = BP[v.replace(/^@(max-)?/, "")];
      expect(bp, `unknown breakpoint in ${cls}`).toBeDefined();
      if (max ? rem >= bp : rem < bp) holds = false;
    }
    return { utility, rest: parts, holds };
  }
  /** Which classes draw a rule at a width, as selectors. */
  function rules(columns: Columns, rem: number) {
    const out: { selector: string; side: "l" | "t" }[] = [];
    for (const cls of STAT_ROW.grid({ columns }).split(/\s+/)) {
      const { utility, rest, holds } = at(cls, rem);
      const side = utility === "border-l" ? "l" : utility === "border-t" ? "t" : null;
      if (!side || !holds) continue;
      expect(rest[0]).toBe("*");
      const nth = /^(not-)?nth-\[(.+)\]$/.exec(rest[1]);
      expect(nth, `unexpected variant in ${cls}`).not.toBeNull();
      out.push({ selector: nth![1] ? `:not(:nth-child(${nth![2]}))` : `:nth-child(${nth![2]})`, side });
    }
    return out;
  }
  /** The grid's column count at a width, from its `grid-cols-*` classes. */
  const gridColumns = (columns: Columns, rem: number) =>
    STAT_ROW.grid({ columns })
      .split(/\s+/)
      .map((cls) => at(cls, rem))
      .filter((c) => c.holds && c.rest.length === 0 && /^grid-cols-\d$/.test(c.utility))
      .map((c) => Number(c.utility.slice("grid-cols-".length)))
      .pop();

  const WIDTHS = [30, 45, 50, 70];
  for (const columns of [2, 3, 4, 6] as const)
    for (const rem of WIDTHS)
      it(`${columns} across, ${rem}rem: ${across(columns, rem)} columns, a rule before each cell not first in its row and over each row but the first, for 1 to 13 cells`, () => {
        const n = across(columns, rem);
        expect(gridColumns(columns, rem)).toBe(n);
        const set = rules(columns, rem);
        for (let count = 1; count <= 13; count++) {
          const grid = document.createElement("div");
          for (let i = 0; i < count; i++) grid.appendChild(document.createElement("div"));
          [...grid.children].forEach((cell, i) => {
            const left = set.some((r) => r.side === "l" && cell.matches(r.selector));
            const top = set.some((r) => r.side === "t" && cell.matches(r.selector));
            expect({ count, i, left, top }).toEqual({ count, i, left: i % n !== 0, top: i >= n });
          });
        }
      });
  it("six across, tightens its own cells and the stats' figures, not a figure inside a slot", () => {
    const cls = STAT_ROW.grid({ columns: 6 }).split(/\s+/);
    expect(cls).toContain("@5xl:*:px-3");
    expect(cls).toContain("@5xl:[&>*>[data-part=figure]>[data-part=value]]:text-2xl");
    expect(STAT_ROW.grid({ columns: 4 })).not.toContain("text-2xl");
  });
});
