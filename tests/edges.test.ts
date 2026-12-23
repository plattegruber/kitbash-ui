// @vitest-environment jsdom
// Rough edges found building a real app: a link and a select that give way in a narrow header, a meter named but
// not labelled, a callout that is a notice, and links in rendered text that the app opens itself.
import { afterEach, describe, expect, it, vi } from "vitest";
import { meter } from "../src/core/ui/meter";
import { CALLOUT, callout, calloutHead, calloutRole } from "../src/core/ui/callout";
import { attachLinks, EXTERNAL_LINK, type LinkHandlers } from "../src/core/ui/external-link";
import { SELECT } from "../src/core/ui/field";
import { markdown } from "../src/core/ui/markdown";
import { PANEL } from "../src/core/ui/panel";
import { toastList } from "../src/core/ui/toast";
import { toHtml, type VNode } from "../src/core/vnode";

const classes = (s: string) => s.split(/\s+/);
const mount = (node: VNode) => {
  const root = document.createElement("div");
  root.innerHTML = toHtml(node);
  document.body.append(root);
  return root;
};
const disposers: (() => void)[] = [];
afterEach(() => {
  disposers.splice(0).forEach((off) => off());
  document.body.innerHTML = "";
});

describe("a narrow header: ExternalLink, Select and the Panel's actions give way", () => {
  it("ExternalLink can shrink in a row; its text wraps in prose and is cut short as chrome", () => {
    expect(classes(EXTERNAL_LINK.root())).toEqual(expect.arrayContaining(["min-w-0", "max-w-full"]));
    expect(classes(EXTERNAL_LINK.text)).toEqual(expect.arrayContaining(["min-w-0", "wrap-anywhere"]));
    // styled as chrome (`label` on the link or around it): one line, an ellipsis where the room ends
    expect(classes(EXTERNAL_LINK.text)).toContain("in-[.label]:truncate");
    expect(classes(EXTERNAL_LINK.icon)).toContain("shrink-0");
  });
  it("a Select is never wider than its container and can shrink in a row, down to its chevron", () => {
    expect(classes(SELECT.root())).toEqual(expect.arrayContaining(["min-w-0", "max-w-full"]));
    expect(classes(SELECT.select())).toContain("min-w-0");
    // a class of the app's own still wins
    expect(classes(SELECT.root("w-40"))).toContain("w-40");
    expect(classes(SELECT.root("w-40"))).not.toContain("w-full");
  });
  it("a Panel's actions can shrink, so what is in them gives way before the header overflows", () => {
    expect(classes(PANEL.actions)).toEqual(expect.arrayContaining(["ml-auto", "min-w-0"]));
  });
});

describe("meter: one prop names it", () => {
  const meterEl = (root: Element) => root.querySelector('[role="meter"]')!;

  it("label names it and shows it; hideLabel keeps the name and draws no row", () => {
    const shown = mount(meter({ value: 0.5, label: "Build" }));
    expect(meterEl(shown).getAttribute("aria-label")).toBe("Build");
    expect(shown.querySelector('[data-part="label"]')?.textContent).toBe("Build");
    const hidden = mount(meter({ value: 0.5, label: "Yield vs target", hideLabel: true }));
    expect(meterEl(hidden).getAttribute("aria-label")).toBe("Yield vs target");
    expect(hidden.textContent).toBe("");
    expect(hidden.firstElementChild!.children).toHaveLength(1);
  });
  it("hideLabel with a valueLabel draws the row with the value alone, at the right", () => {
    const root = mount(meter({ value: 0.24, label: "WIP limit", hideLabel: true, valueLabel: "12 / 50" }));
    expect(root.querySelector('[data-part="label"]')).toBeNull();
    const value = root.querySelector('[data-part="value"]')!;
    expect(value.textContent).toBe("12 / 50");
    expect(classes(value.getAttribute("class")!)).toContain("ml-auto");
  });
  it("ariaLabel, the old spelling, still names a meter with no visible label, and gives way to label's name", () => {
    const old = mount(meter({ value: 0.5, ariaLabel: "Context used" }));
    expect(meterEl(old).getAttribute("aria-label")).toBe("Context used");
    expect(old.textContent).toBe("");
    const both = mount(meter({ value: 0.5, label: "Build", ariaLabel: "Build progress" }));
    expect(meterEl(both).getAttribute("aria-label")).toBe("Build progress");
    expect(both.querySelector('[data-part="label"]')?.textContent).toBe("Build");
    // the same markup as before for the old spelling
    expect(toHtml(meter({ value: 0.5, ariaLabel: "X", valueLabel: "1 / 2" }))).toBe(
      toHtml(meter({ value: 0.5, ariaLabel: "X", valueLabel: "1 / 2", hideLabel: false })),
    );
  });
});

describe("callout without a status: a notice", () => {
  it("has the info icon, the hairline, role status, and no status word read out", () => {
    const root = mount(callout({ title: "GitHub's hourly limit is used up", detail: "This is the last known state." }));
    const el = root.firstElementChild!;
    expect(el.getAttribute("role")).toBe("status");
    expect(calloutRole()).toBe("status");
    expect(classes(CALLOUT.root(undefined))).toContain("border-line");
    expect(el.querySelector(".sr-only")).toBeNull();
    expect(el.querySelector('[data-part="title"]')?.textContent).toBe("GitHub's hourly limit is used up");
    const icon = el.querySelector("svg")!;
    expect(icon.getAttribute("aria-hidden")).toBe("true");
    expect(icon.querySelector("path")?.getAttribute("d")).toMatch(/^M10\.5 6a4\.5/);
    // colour is not the only sign: the icon is its own shape, in the info tone like the edge
    expect(classes(icon.getAttribute("class")!)).toContain("text-info");
    expect(classes(el.firstElementChild!.getAttribute("class")!)).toContain("text-info");
  });
  it("live: false still writes no role", () => {
    expect(toHtml(callout({ title: "T", live: false }))).not.toContain("role=");
  });
  it("a status still draws its glyph and says its name, and a toast with none is still done", () => {
    const html = calloutHead({ status: "queued", title: "T" })
      .map((n) => toHtml(n))
      .join("");
    expect(html).toContain("Queued: ");
    expect(toHtml(toastList({ toasts: [{ id: "t1", title: "Saved" }] }))).toContain("Done: ");
  });
});

describe("attachLinks: links in rendered text that the app opens", () => {
  const setup = (text: string, on: LinkHandlers) => {
    const root = mount(markdown({ text, schemes: ["tower"] }));
    disposers.push(attachLinks(root, on));
    return root;
  };
  const press = (el: Element, init: MouseEventInit = {}) => {
    const e = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
    el.dispatchEvent(e);
    return e;
  };

  it("takes an ordinary click on a link inside, cancels it and opens the target as written", () => {
    const onOpen = vi.fn();
    const root = setup("[run](tower://run/42) and [docs](https://example.com/docs)", { onOpen });
    const [run, docs] = root.querySelectorAll("a");
    expect(press(run).defaultPrevented).toBe(true);
    // a click on what is inside the link counts too
    docs.innerHTML = "<code>docs</code>";
    press(docs.firstElementChild!);
    expect(onOpen.mock.calls).toEqual([["tower://run/42"], ["https://example.com/docs"]]);
  });
  it("leaves everything else alone: no handler, a cancelled click, a modifier, a fragment, text that is no link", () => {
    const on: LinkHandlers = {};
    const root = setup("[run](tower://run/42), [top](#top) and words", on);
    const [run, top] = root.querySelectorAll("a");
    expect(press(run).defaultPrevented).toBe(false);
    on.onOpen = vi.fn();
    root.addEventListener("click", (e) => e.preventDefault(), { capture: true, once: true });
    press(run);
    expect(press(run, { metaKey: true }).defaultPrevented).toBe(false);
    expect(press(top).defaultPrevented).toBe(false);
    expect(press(root.querySelector("p")!).defaultPrevented).toBe(false);
    expect(on.onOpen).not.toHaveBeenCalled();
  });
  it("inside a link of the page (a card's title), a click on the words is the outer link's, not the text's", () => {
    const onOpen = vi.fn();
    const card = document.createElement("a");
    card.href = "https://example.com/card";
    document.body.append(card);
    const root = document.createElement("span");
    card.append(root);
    root.innerHTML = toHtml(markdown({ text: "Fix the **runner**", inline: true }));
    disposers.push(attachLinks(root, { onOpen }));
    expect(press(root.querySelector("strong")!).defaultPrevented).toBe(false);
    expect(onOpen).not.toHaveBeenCalled();
  });
  it("an onOpen that throws or rejects has not opened the link, and nothing escapes the click", async () => {
    const errors: unknown[] = [];
    const heard = (e: ErrorEvent) => errors.push(e.error);
    window.addEventListener("error", heard);
    try {
      const throws = vi.fn(() => {
        throw new Error("no opener");
      });
      const rejects = vi.fn(() => Promise.reject(new Error("refused")));
      const opens = vi.fn(() => Promise.resolve());
      for (const onOpen of [throws, rejects, opens]) {
        const root = setup("[run](tower://run/42)", { onOpen });
        expect(press(root.querySelector("a")!).defaultPrevented).toBe(true);
        expect(onOpen.mock.calls).toEqual([["tower://run/42"]]);
      }
      // a rejection nobody handled would fail the run here
      await new Promise((done) => setTimeout(done, 0));
      expect(errors).toEqual([]);
    } finally {
      window.removeEventListener("error", heard);
    }
  });
  it("stops after cleanup", () => {
    const onOpen = vi.fn();
    const root = mount(markdown({ text: "[docs](https://example.com)" }));
    attachLinks(root, { onOpen })();
    expect(press(root.querySelector("a")!).defaultPrevented).toBe(false);
    expect(onOpen).not.toHaveBeenCalled();
  });
});
