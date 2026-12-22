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
import { statHead } from "../src/core/ui/stat";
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
  });
});

describe("STAT_ROW", () => {
  type Width = "narrow" | "wide";
  const WIDE_AT: Record<number, string> = { 3: "2xl", 4: "3xl" };
  /** Which classes apply at a width: unprefixed, `@max-<bp>` (narrow) or `@<bp>` (wide). */
  function rules(columns: 2 | 3 | 4, width: Width) {
    const bp = WIDE_AT[columns];
    const out: { selector: string; side: "l" | "t" }[] = [];
    for (const cls of STAT_ROW.grid({ columns }).split(/\s+/)) {
      const parts = cls.split(":");
      const utility = parts.pop()!;
      const side = utility === "border-l" ? "l" : utility === "border-t" ? "t" : null;
      if (!side) continue;
      let at: Width | "both" = "both";
      if (parts[0]?.startsWith("@max-")) at = "narrow";
      else if (parts[0]?.startsWith("@")) at = "wide";
      if (at !== "both") {
        expect(parts[0].replace("@max-", "@")).toBe(`@${bp}`);
        parts.shift();
      }
      if (at !== "both" && at !== width) continue;
      expect(parts[0]).toBe("*");
      const pseudo = parts[1];
      const nth = /^(not-)?nth-\[(.+)\]$/.exec(pseudo);
      expect(nth, `unexpected variant in ${cls}`).not.toBeNull();
      const selector = nth![1] ? `:not(:nth-child(${nth![2]}))` : `:nth-child(${nth![2]})`;
      out.push({ selector, side });
    }
    return out;
  }
  const across = (columns: 2 | 3 | 4, width: Width) => (width === "narrow" ? 2 : columns);

  it.each([2, 3, 4] as const)("%i across: the wide grid has that many columns", (columns) => {
    const cls = STAT_ROW.grid({ columns });
    expect(cls).toContain("grid-cols-2");
    if (columns > 2) expect(cls).toContain(`@${WIDE_AT[columns]}:grid-cols-${columns}`);
  });
  for (const columns of [2, 3, 4] as const)
    for (const width of ["narrow", "wide"] as const)
      it(`${columns} across, ${width}: a rule before each cell not first in its row and over each row but the first, for 1 to 9 cells`, () => {
        const n = across(columns, width);
        const set = rules(columns, width);
        for (let count = 1; count <= 9; count++) {
          const grid = document.createElement("div");
          for (let i = 0; i < count; i++) grid.appendChild(document.createElement("div"));
          [...grid.children].forEach((cell, i) => {
            const left = set.some((r) => r.side === "l" && cell.matches(r.selector));
            const top = set.some((r) => r.side === "t" && cell.matches(r.selector));
            expect({ count, i, left, top }).toEqual({ count, i, left: i % n !== 0, top: i >= n });
          });
        }
      });
});
