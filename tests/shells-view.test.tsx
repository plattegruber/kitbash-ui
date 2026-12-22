// @vitest-environment jsdom
// The two renderers every component goes through, mounted: what React and Svelte do with a VNode over time.
import { act, isValidElement, type ReactElement, type ReactNode } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { disclosure } from "../src/core/ui/disclosure";
import { markdown } from "../src/core/ui/markdown";
import { h, type VChild } from "../src/core/vnode";
import { render } from "../src/react/view";
import View from "../src/svelte/View.svelte";
import { reactive } from "./fixtures/props.svelte";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SHELLS = ["react", "svelte"] as const;
type Shell = (typeof SHELLS)[number];

const cleanups: (() => void)[] = [];
let errors: MockInstance<typeof console.error>;
let warnings: MockInstance<typeof console.warn>;
beforeEach(() => {
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
  warnings = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  cleanups.splice(0).forEach((fn) => fn());
  document.body.innerHTML = "";
  // neither framework has anything to say about what the renderers hand it: checked for every test in this file
  const said = [...errors.mock.calls, ...warnings.mock.calls].map((call) => String(call[0]).slice(0, 200));
  errors.mockRestore();
  warnings.mockRestore();
  expect(said).toEqual([]);
});

/** Mount a VNode through one shell's renderer. `draw` renders another VNode in its place, as a parent re-rendering would. */
function show(shell: Shell, node: VChild | VChild[]) {
  const el = document.body.appendChild(document.createElement("div"));
  let draw: (next: VChild | VChild[]) => void;
  if (shell === "react") {
    let root!: Root;
    act(() => {
      root = createRoot(el);
      root.render(render(node));
    });
    cleanups.push(() => act(() => root.unmount()));
    draw = (next) => act(() => root.render(render(next)));
  } else {
    const props = reactive({ node });
    const instance = mount(View, { target: el, props });
    flushSync();
    cleanups.push(() => unmount(instance));
    draw = (next) => {
      props.node = next;
      flushSync();
    };
  }
  const q = <T extends Element = HTMLInputElement>(selector: string) => el.querySelector<T>(selector)!;
  return { el, draw, q };
}

/** What a reader does to a text control: the value changes and the page hears about it. */
function type(el: HTMLInputElement | HTMLTextAreaElement, text: string) {
  el.value = text;
  el.dispatchEvent(new Event("input", { bubbles: true }));
}
function choose(select: HTMLSelectElement, ...values: string[]) {
  for (const option of select.options) option.selected = values.includes(option.value);
  select.dispatchEvent(new Event("change", { bubbles: true }));
}
const chosen = (select: HTMLSelectElement) => [...select.selectedOptions].map((o) => o.value);

/* ── native form controls ──────────────────────────────────────────────────── */

interface FormOptions {
  text?: string | null;
  checked?: boolean;
  selected?: string;
  note?: string;
  error?: string;
  extraOption?: boolean;
}
/** One of every control a view can write, built afresh on each call as a view function would. */
const form = ({ text = "draft", checked = true, selected = "b", note, error, extraOption }: FormOptions = {}) =>
  h(
    "div",
    null,
    note && h("p", { key: "note", "data-part": "note" }, note),
    h(
      "form",
      { key: "form", novalidate: true },
      h("input", {
        type: "text",
        name: "t",
        value: text,
        minlength: 2,
        maxlength: 40,
        autocomplete: "off",
        inputmode: "text",
        enterkeyhint: "send",
      }),
      error && h("p", { key: "error", "data-part": "error" }, error),
      h("input", { key: "n", type: "number", name: "n", value: 3, min: 0, max: 10, step: 1, inputmode: "numeric" }),
      h("input", { key: "c", type: "checkbox", name: "c", value: "yes", checked }),
      h("input", { key: "sw", type: "checkbox", role: "switch", name: "sw", checked: true }),
      h("input", { key: "rx", type: "radio", name: "r", value: "x", checked: true }),
      h("input", { key: "ry", type: "radio", name: "r", value: "y" }),
      h(
        "select",
        { key: "s", name: "s" },
        h("option", { value: "a", selected: selected === "a" }, "A"),
        h(
          "optgroup",
          { label: "More" },
          h("option", { value: "b", selected: selected === "b" }, "B"),
          h("option", { value: "c", selected: selected === "c" }, "C"),
          extraOption && h("option", { key: "d", value: "d" }, "D"),
        ),
      ),
      h(
        "select",
        { key: "m", name: "m", multiple: true },
        h("option", { value: "a", selected: true }, "A"),
        h("option", { value: "b" }, "B"),
        h("option", { value: "c", selected: true }, "C"),
      ),
      h("textarea", { key: "ta", name: "ta", maxlength: 500, rows: 3 }, "first line\nsecond line"),
      h("input", { key: "ro", type: "text", name: "ro", value: "fixed", readonly: true, required: true }),
      h("input", { key: "h", type: "hidden", name: "h", value: "token-1" }),
      h("input", { key: "go", type: "submit", value: "Send answer" }),
    ),
  );

describe.each(SHELLS)("%s renderer: native form controls", (shell) => {
  const setup = (options?: FormOptions) => {
    const view = show(shell, form(options));
    const { q } = view;
    return {
      ...view,
      formEl: q<HTMLFormElement>("form"),
      text: q("[name=t]"),
      number: q("[name=n]"),
      box: q("[name=c]"),
      toggle: q("[name=sw]"),
      x: q("[value=x]"),
      y: q("[value=y]"),
      select: q<HTMLSelectElement>("[name=s]"),
      multi: q<HTMLSelectElement>("[name=m]"),
      area: q<HTMLTextAreaElement>("[name=ta]"),
    };
  };

  it("applies what the view wrote as the starting state of every control", () => {
    const c = setup();
    expect(c.text.value).toBe("draft");
    expect(c.number.value).toBe("3");
    expect(c.box.checked).toBe(true);
    expect(c.box.value).toBe("yes");
    expect(c.toggle.checked).toBe(true);
    expect(c.toggle.getAttribute("role")).toBe("switch");
    expect([c.x.checked, c.y.checked]).toEqual([true, false]);
    expect(c.select.value).toBe("b");
    expect(chosen(c.multi)).toEqual(["a", "c"]);
    expect(c.area.value).toBe("first line\nsecond line");
    expect(c.q("[name=h]").value).toBe("token-1");
    expect(c.q("[type=submit]").value).toBe("Send answer");
    expect(Object.fromEntries(new FormData(c.formEl))).toMatchObject({ t: "draft", n: "3", c: "yes", r: "x", s: "b" });
  });

  it("writes them as defaults, so form.reset() goes back to them", () => {
    const c = setup();
    type(c.text, "typed");
    type(c.number, "7");
    type(c.area, "rewritten");
    c.box.click();
    c.toggle.click();
    c.y.click();
    choose(c.select, "c");
    choose(c.multi, "b");
    expect([c.text.value, c.box.checked, c.y.checked, c.select.value]).toEqual(["typed", false, true, "c"]);
    c.formEl.reset();
    expect(c.text.value).toBe("draft");
    expect(c.number.value).toBe("3");
    expect(c.area.value).toBe("first line\nsecond line");
    expect([c.box.checked, c.toggle.checked, c.x.checked, c.y.checked]).toEqual([true, true, true, false]);
    expect(c.select.value).toBe("b");
    expect(chosen(c.multi)).toEqual(["a", "c"]);
    // proof it is the attribute, not a property the framework holds
    expect(c.text.getAttribute("value")).toBe("draft");
    expect(c.box.hasAttribute("checked")).toBe(true);
    expect(c.select.querySelector("option[value=b]")?.hasAttribute("selected")).toBe(true);
  });

  it("keeps what the reader typed and chose when the same view is drawn again from new VNodes", () => {
    const c = setup();
    type(c.text, "typed by hand");
    type(c.number, "7");
    type(c.area, "rewritten");
    c.box.click();
    c.toggle.click();
    c.y.click();
    choose(c.select, "c");
    choose(c.multi, "b");
    c.text.focus();
    c.text.setSelectionRange(2, 5);
    for (let i = 0; i < 3; i++) c.draw(form());
    expect(c.q("[name=t]")).toBe(c.text);
    expect(document.activeElement).toBe(c.text);
    expect(c.text.value).toBe("typed by hand");
    expect([c.text.selectionStart, c.text.selectionEnd]).toEqual([2, 5]);
    expect(c.number.value).toBe("7");
    expect(c.area.value).toBe("rewritten");
    expect([c.box.checked, c.toggle.checked, c.x.checked, c.y.checked]).toEqual([false, false, false, true]);
    expect(c.select.value).toBe("c");
    expect(chosen(c.multi)).toEqual(["b"]);
    expect(c.q("[name=s]")).toBe(c.select);
    expect(c.q("[name=ta]")).toBe(c.area);
  });

  it("does not touch a control at all when nothing about it changed", () => {
    const c = setup();
    type(c.text, "ｎｉ");
    c.text.focus();
    // an input method is composing: any write to the value or to an attribute would end the composition
    c.text.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    const own = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!;
    const writes: string[] = [];
    Object.defineProperty(c.text, "value", {
      configurable: true,
      get: () => own.get!.call(c.text),
      set: (v: string) => {
        writes.push(v);
        own.set!.call(c.text, v);
      },
    });
    const seen = new MutationObserver(() => {});
    seen.observe(c.formEl, { attributes: true, childList: true, characterData: true, subtree: true });
    for (let i = 0; i < 3; i++) c.draw(form());
    expect(seen.takeRecords()).toEqual([]);
    expect(writes).toEqual([]);
    expect(c.text.value).toBe("ｎｉ");
    seen.disconnect();
  });

  it("a default that changes later never overwrites the reader's text or choice; it is what reset goes to next", () => {
    const c = setup();
    type(c.text, "typed");
    c.box.click();
    choose(c.select, "c");
    c.draw(form({ text: "new default", checked: false, selected: "a" }));
    expect(c.text.value).toBe("typed");
    expect(c.box.checked).toBe(false);
    expect(c.select.value).toBe("c");
    c.draw(form({ text: "new default", checked: true, selected: "a" }));
    expect(c.box.checked).toBe(false);
    c.formEl.reset();
    expect(c.text.value).toBe("new default");
    expect(c.box.checked).toBe(true);
    expect(c.select.value).toBe("a");
  });

  it("a box, a radio and a select keep what they show when the default changes, touched or not; reset goes to the new default", () => {
    // the browser alone lets a default that moves to another radio or option take the reader's choice away
    const choices = (radio?: string, selected?: string, multi: string[] = [], checked = false) =>
      h(
        "form",
        null,
        h("input", { key: "c", type: "checkbox", name: "c", checked }),
        ["x", "y", "z"].map((v) => h("input", { key: v, type: "radio", name: "r", value: v, checked: radio === v })),
        h(
          "select",
          { key: "s", name: "s" },
          ["a", "b", "c"].map((v) => h("option", { value: v, selected: selected === v }, v)),
        ),
        h(
          "select",
          { key: "m", name: "m", multiple: true },
          ["a", "b", "c"].map((v) => h("option", { value: v, selected: multi.includes(v) }, v)),
        ),
      );
    const read = (q: ReturnType<typeof show>["q"]) => ({
      box: q("[name=c]").checked,
      radio: ["x", "y", "z"].filter((v) => q(`[value=${v}]`).checked).join(),
      select: q<HTMLSelectElement>("[name=s]").value,
      multi: chosen(q<HTMLSelectElement>("[name=m]")).join(),
    });

    // not touched: what is shown stays; the view changes a box, a radio or a select by giving it a new key
    const untouched = show(shell, choices("x", "b", ["a", "c"], true));
    untouched.draw(choices("y", "a", ["b"], false));
    expect(read(untouched.q)).toEqual({ box: true, radio: "x", select: "b", multi: "a,c" });
    untouched.q<HTMLFormElement>("form").reset();
    expect(read(untouched.q)).toEqual({ box: false, radio: "y", select: "a", multi: "b" });
    // after a reset too
    untouched.draw(choices("x", "b", ["a", "c"], true));
    expect(read(untouched.q)).toEqual({ box: false, radio: "y", select: "a", multi: "b" });

    // touched: the reader's choice is neither the old default nor the new one
    const { q, draw } = show(shell, choices("x", "b", ["a"]));
    q("[value=z]").click();
    choose(q<HTMLSelectElement>("[name=s]"), "c");
    choose(q<HTMLSelectElement>("[name=m]"), "c");
    draw(choices("y", "a", ["b"], true));
    expect(read(q)).toEqual({ box: false, radio: "z", select: "c", multi: "c" });
    // defaults that are taken away, or arrive where there were none
    draw(choices());
    expect(read(q)).toEqual({ box: false, radio: "z", select: "c", multi: "c" });
    draw(choices("x", "b", ["a", "b"], true));
    expect(read(q)).toEqual({ box: false, radio: "z", select: "c", multi: "c" });
    q<HTMLFormElement>("form").reset();
    expect(read(q)).toEqual({ box: true, radio: "x", select: "b", multi: "a,b" });
    draw(choices());
    q<HTMLFormElement>("form").reset();
    expect(read(q)).toEqual({ box: false, radio: "", select: "a", multi: "" });
  });

  it("an option that arrives later marked `selected` does not take the choice; it is what reset goes to", () => {
    const pick = (late: boolean) =>
      h(
        "select",
        { name: "s" },
        h("option", { value: "a" }, "A"),
        h("option", { value: "b", selected: !late }, "B"),
        late && h("option", { key: "late", value: "c", selected: true }, "C"),
      );
    const { q, draw } = show(shell, h("form", null, pick(false)));
    const select = q<HTMLSelectElement>("select");
    choose(select, "a");
    draw(h("form", null, pick(true)));
    expect([...select.options].map((o) => o.value)).toEqual(["a", "b", "c"]);
    expect(select.value).toBe("a");
    q<HTMLFormElement>("form").reset();
    expect(select.value).toBe("c");
  });

  it("an untouched textarea follows its text, a typed one keeps the reader's, and elements inside one are not its text", () => {
    const area = (text: string, rows = 2) => h("form", null, h("textarea", { name: "ta", rows }, text));
    const { q, draw } = show(shell, area("first"));
    const el = q<HTMLTextAreaElement>("textarea");
    draw(area("second", 4));
    expect([el.value, el.defaultValue, el.rows]).toEqual(["second", "second", 4]);
    type(el, "typed");
    draw(area("third", 5));
    expect([el.value, el.defaultValue, el.rows]).toEqual(["typed", "third", 5]);
    draw(area("", 5));
    expect([el.value, el.defaultValue]).toEqual(["typed", ""]);
    q<HTMLFormElement>("form").reset();
    expect(el.value).toBe("");
    // only the text directly inside is the default, as the browser reads it
    const odd = show(shell, h("textarea", null, "a", h("b", null, "x"), "b"));
    expect(odd.q<HTMLTextAreaElement>("textarea").value).toBe("ab");
  });

  it("a control the reader has not touched follows a default that changes", () => {
    const c = setup();
    c.draw(form({ text: "second" }));
    expect(c.text.value).toBe("second");
    // a default that is taken away leaves an empty control, never the words "null" or "undefined"
    c.draw(form({ text: null }));
    expect(c.text.value).toBe("");
    c.draw(form({ text: "third" }));
    expect(c.text.value).toBe("third");
  });

  it("keeps the form and its state when keyed siblings appear before and inside it", () => {
    const c = setup();
    type(c.text, "typed");
    c.y.click();
    choose(c.select, "c");
    c.text.focus();
    c.draw(form({ note: "A note above the form", error: "Enter an answer" }));
    expect(c.q("[data-part=note]").textContent).toBe("A note above the form");
    expect(c.q("[data-part=error]").textContent).toBe("Enter an answer");
    expect(c.q("form")).toBe(c.formEl);
    expect(c.q("[name=t]")).toBe(c.text);
    expect(document.activeElement).toBe(c.text);
    expect(c.text.value).toBe("typed");
    expect(c.y.checked).toBe(true);
    expect(c.select.value).toBe("c");
    c.draw(form());
    expect(c.el.querySelector("[data-part=error]")).toBeNull();
    expect(c.text.value).toBe("typed");
  });

  it("a select keeps the reader's choice when options are added, and offers the new one", () => {
    const c = setup();
    choose(c.select, "c");
    c.draw(form({ extraOption: true }));
    expect([...c.select.options].map((o) => o.value)).toEqual(["a", "b", "c", "d"]);
    expect(c.select.value).toBe("c");
    c.draw(form());
    expect(c.select.value).toBe("c");
  });

  it("writes the form attributes under the names the DOM knows", () => {
    const c = setup();
    expect(c.formEl.noValidate).toBe(true);
    expect([c.text.minLength, c.text.maxLength]).toEqual([2, 40]);
    expect(c.text.getAttribute("autocomplete")).toBe("off");
    expect(c.text.getAttribute("inputmode")).toBe("text");
    expect(c.text.getAttribute("enterkeyhint")).toBe("send");
    expect(c.number.getAttribute("inputmode")).toBe("numeric");
    expect([c.number.min, c.number.max, c.number.step]).toEqual(["0", "10", "1"]);
    expect(c.area.maxLength).toBe(500);
    expect(c.area.rows).toBe(3);
    const fixed = c.q("[name=ro]");
    expect(fixed.readOnly).toBe(true);
    expect(fixed.required).toBe(true);
    expect(fixed.value).toBe("fixed");
    expect(c.multi.multiple).toBe(true);
  });

  it("a value the reader cannot edit stays the view's: a hidden field and a submit caption follow the VNode", () => {
    const fields = (token: string, caption: string) =>
      h(
        "form",
        null,
        h("input", { type: "hidden", name: "h", value: token }),
        h("input", { type: "checkbox", name: "c", value: token }),
        h("input", { type: "submit", value: caption }),
      );
    const { q, draw } = show(shell, fields("one", "Send"));
    draw(fields("two", "Send again"));
    expect(q("[name=h]").value).toBe("two");
    expect(q("[name=c]").value).toBe("two");
    expect(q("[type=submit]").value).toBe("Send again");
  });

  it("takes limits that contradict each other as attributes, without throwing", () => {
    // an untrusted schema can say anything; the DOM properties refuse some of it, the attributes do not
    const odd = () =>
      h(
        "form",
        null,
        h("input", { type: "text", name: "t", minlength: 9, maxlength: 3, size: 0 }),
        h("textarea", { name: "ta", minlength: 9, maxlength: 3, rows: 0, cols: 0 }),
      );
    const { q, draw } = show(shell, odd());
    draw(odd());
    expect(q("[name=t]").getAttribute("minlength")).toBe("9");
    expect(q("[name=t]").getAttribute("maxlength")).toBe("3");
    expect(q("[name=t]").getAttribute("size")).toBe("0");
    expect(q("[name=ta]").getAttribute("rows")).toBe("0");
  });

  it("draws elements that have no content (input, img, br, hr) without complaint, and re-draws them in place", () => {
    const line = (alt: string) =>
      h("div", null, "a", h("br"), "b", h("img", { src: "data:image/gif;base64,AA==", alt }), h("hr"), h("input"));
    const { el, draw, q } = show(shell, line("one"));
    const img = q<HTMLImageElement>("img");
    draw(line("two"));
    expect(q("img")).toBe(img);
    expect(img.alt).toBe("two");
    expect(el.querySelectorAll("br, hr, input")).toHaveLength(3);
    expect(el.textContent).toBe("ab");
  });

  it("a Markdown task list still draws its boxes ticked and inert", () => {
    const { el } = show(shell, markdown({ text: "- [x] done\n- [ ] open" }));
    const boxes = [...el.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
    expect(boxes.map((b) => [b.checked, b.disabled])).toEqual([
      [true, true],
      [false, true],
    ]);
  });
});

/* ── details ───────────────────────────────────────────────────────────────── */

describe.each(SHELLS)("%s renderer: table cells", (shell) => {
  it("spans columns and rows under the names the DOM knows (an empty DataTable's one cell)", () => {
    const { q } = show(
      shell,
      h("table", {}, h("tbody", {}, h("tr", {}, h("td", { colspan: 3, rowspan: 2 }, "No runs yet.")))),
    );
    const cell = q<HTMLTableCellElement>("td");
    expect([cell.colSpan, cell.rowSpan]).toEqual([3, 2]);
  });
});

describe.each(SHELLS)("%s renderer: `open` on details is a request, never a state", (shell) => {
  const tool = (open?: boolean, body = "output") =>
    h("div", null, disclosure({ summary: "Run tests", open }, h("p", null, body)));
  const setup = (open?: boolean) => {
    const view = show(shell, tool(open));
    return { ...view, details: view.q<HTMLDetailsElement>("details") };
  };

  it("opens what the view asks to be open, and leaves the rest closed", () => {
    expect(setup(true).details.open).toBe(true);
    expect(setup().details.open).toBe(false);
    expect(setup(false).details.open).toBe(false);
  });
  it("a reader who opened it keeps it open while the view is drawn again without `open`", () => {
    const { details, draw, q } = setup();
    details.open = true;
    draw(tool(undefined, "more output"));
    draw(tool(false, "and more"));
    expect(q("details")).toBe(details);
    expect(details.open).toBe(true);
    expect(details.textContent).toContain("and more");
  });
  it("a view that stops passing `open` does not close it", () => {
    const { details, draw } = setup(true);
    draw(tool());
    draw(tool(false));
    expect(details.open).toBe(true);
  });
  it("a reader who closed it is not overruled while the view keeps asking for the same thing", () => {
    const { details, draw } = setup(true);
    details.open = false;
    draw(tool(true, "more output"));
    draw(tool(true, "and more"));
    expect(details.open).toBe(false);
  });
  it("opens when the request appears later, each time it appears", () => {
    const { details, draw } = setup();
    draw(tool(true));
    expect(details.open).toBe(true);
    details.open = false;
    draw(tool());
    expect(details.open).toBe(false);
    draw(tool(true));
    expect(details.open).toBe(true);
  });
  it("draws the chevron, the summary and the body where the recipe says", () => {
    const { details } = setup(true);
    const summary = details.querySelector("summary")!;
    expect(summary.firstElementChild?.tagName.toLowerCase()).toBe("svg");
    expect(summary.querySelector('[data-part="summary"]')?.textContent).toBe("Run tests");
    expect(details.querySelector('[data-part="body"]')?.textContent).toBe("output");
  });
});

/* ── a page that came from a server (React) ────────────────────────────────── */

describe("react renderer: taking over markup a server sent", () => {
  const page = () =>
    h(
      "form",
      null,
      h("input", { type: "text", name: "t", value: "draft", size: 0 }),
      h("input", { type: "checkbox", name: "c", checked: true }),
      h("input", { type: "radio", name: "r", value: "x", checked: true }),
      h("input", { type: "radio", name: "r", value: "y" }),
      h(
        "select",
        { name: "s", size: 1 },
        h("option", { value: "a" }, "A"),
        h("option", { value: "b", selected: true }, "B"),
      ),
      h("textarea", { name: "ta", rows: 3 }, "one\ntwo"),
      disclosure({ summary: "Run tests", open: true }, "output"),
    );
  /** What `render` makes where there is no document, as the same module does on a server. */
  function serverMarkup() {
    const doc = globalThis.document;
    vi.stubGlobal("document", undefined);
    try {
      return renderToString(render(page()));
    } finally {
      vi.stubGlobal("document", doc);
    }
  }

  it("hydrates without a mismatch, keeps what the reader did before the script arrived, and resets to the defaults", () => {
    const el = document.body.appendChild(document.createElement("div"));
    el.innerHTML = serverMarkup();
    const q = <T extends Element = HTMLInputElement>(selector: string) => el.querySelector<T>(selector)!;
    const nodes = [q("[name=t]"), q("[name=c]"), q("select"), q("textarea"), q("details")];
    expect(q("[name=t]").value).toBe("draft");
    expect(q<HTMLTextAreaElement>("textarea").value).toBe("one\ntwo");
    expect(q<HTMLDetailsElement>("details").open).toBe(true);
    // the reader was faster than the script
    q("[name=t]").value = "early";
    q("[name=c]").click();
    q("[value=y]").click();
    q<HTMLSelectElement>("select").value = "a";
    q<HTMLTextAreaElement>("textarea").value = "early text";

    const recoverable: unknown[] = [];
    let root!: Root;
    act(() => {
      root = hydrateRoot(el, render(page()), { onRecoverableError: (error) => recoverable.push(error) });
    });
    cleanups.push(() => act(() => root.unmount()));
    expect(recoverable).toEqual([]);
    expect([q("[name=t]"), q("[name=c]"), q("select"), q("textarea"), q("details")]).toEqual(nodes);
    expect(q("[name=t]").value).toBe("early");
    expect(q("[name=c]").checked).toBe(false);
    expect(q("[value=y]").checked).toBe(true);
    expect(q<HTMLSelectElement>("select").value).toBe("a");
    expect(q<HTMLTextAreaElement>("textarea").value).toBe("early text");
    expect(q("[name=t]").getAttribute("size")).toBe("0");
    q<HTMLFormElement>("form").reset();
    expect(q("[name=t]").value).toBe("draft");
    expect(q("[name=c]").checked).toBe(true);
    expect(q("[value=x]").checked).toBe(true);
    expect(q<HTMLSelectElement>("select").value).toBe("b");
    expect(q<HTMLTextAreaElement>("textarea").value).toBe("one\ntwo");
    // console.error and console.warn are checked after every test: React reported no attribute that differs
  });
});

/* ── the React element cache ───────────────────────────────────────────────── */

/** Every React element in a rendered tree, the root included. */
function elementsIn(node: ReactNode, out = new Set<ReactElement>()): Set<ReactElement> {
  if (Array.isArray(node)) node.forEach((n) => elementsIn(n, out));
  else if (isValidElement(node)) {
    out.add(node);
    elementsIn((node.props as { children?: ReactNode }).children, out);
  }
  return out;
}

describe("react renderer: one element per VNode object", () => {
  const item = (id: number, text = `message ${id}`) =>
    h("li", { key: `m${id}` }, h("span", { class: "label" }, "Agent"), h("p", null, text));

  it("returns the identical element for the same VNode, so React skips the subtree", () => {
    const node = h("section", null, h("p", null, "one"), h("p", null, "two"));
    const first = render(node) as ReactElement;
    expect(isValidElement(first)).toBe(true);
    expect(render(node)).toBe(first);
    // also as a child of a parent that is new
    const shared = item(1);
    const a = render(h("ol", null, shared, item(2))) as ReactElement<{ children: ReactElement[] }>;
    const b = render(h("ol", null, shared, item(2))) as ReactElement<{ children: ReactElement[] }>;
    expect(b).not.toBe(a);
    expect(b.props.children[0]).toBe(a.props.children[0]);
    expect(b.props.children[1]).not.toBe(a.props.children[1]);
  });

  it("a thread of 500 keyed items where one is new makes exactly that one again", () => {
    const items = Array.from({ length: 500 }, (_, i) => item(i));
    const before = elementsIn(render(h("ol", null, items)));
    expect(before.size).toBe(1 + 500 * 3);
    const next = items.slice();
    next[321] = item(321, "message 321, and more of it");
    const after = elementsIn(render(h("ol", null, next)));
    const made = [...after].filter((el) => !before.has(el));
    // the list itself, the changed item and the two elements inside it
    expect(made.map((el) => el.type)).toEqual(["ol", "li", "span", "p"]);
    expect(made[1].key).toBe("k:m321");
    // and appending one item makes the list and that item, nothing else
    const longer = elementsIn(render(h("ol", null, [...next, item(500)])));
    expect([...longer].filter((el) => !after.has(el)).map((el) => el.key)).toEqual([null, "k:m500", "i:0", "i:1"]);
  });

  it("a node without a key is a different element at a different position; a keyed one is the same anywhere", () => {
    const plain = h("p", null, "plain");
    const keyed = h("p", { key: "k" }, "keyed");
    const [a0, a1] = render([plain, keyed]) as ReactElement[];
    const [b0, b1] = render([keyed, plain]) as ReactElement[];
    expect(a0.key).toBe("i:0");
    expect(b1.key).toBe("i:1");
    expect(b1).not.toBe(a0);
    expect(b0).toBe(a1);
    expect(b0.key).toBe("k:k");
    // back where it was first: the element follows the position it is asked for
    expect((render([plain]) as ReactElement[])[0].key).toBe("i:0");
  });

  it("never hands back an element under a key the VNode no longer has", () => {
    // the scene names its parts after rendering them (`node.key = …`): a part that returns one VNode twice must not go stale
    const part = h("g", null);
    part.key = "p:0";
    expect((render(part) as ReactElement).key).toBe("k:p:0");
    part.key = "p:1";
    expect((render(part) as ReactElement).key).toBe("k:p:1");
  });

  it("strings and lists pass through as before", () => {
    expect(render("text")).toBe("text");
    const list = render(["a", h("b", null, "c")]) as ReactNode[];
    expect(list[0]).toBe("a");
    expect((list[1] as ReactElement).type).toBe("b");
  });
});

describe.each(SHELLS)("%s renderer: an unchanged VNode costs no DOM work", (shell) => {
  it("re-drawing a list where one item is new touches that item only", () => {
    const item = (id: number, text: string) => h("li", { key: `m${id}`, "data-id": id }, h("p", null, text));
    const items = Array.from({ length: 40 }, (_, i) => item(i, `message ${i}`));
    const { el, draw } = show(shell, h("ol", null, items));
    const nodes = [...el.querySelectorAll("li")];
    const seen = new MutationObserver(() => {});
    seen.observe(el, { attributes: true, childList: true, characterData: true, subtree: true });
    const next = items.slice();
    next[39] = item(39, "message 39, still arriving");
    draw(h("ol", null, next));
    const records = seen.takeRecords();
    expect(records.length).toBeGreaterThan(0);
    for (const record of records) expect(nodes[39].contains(record.target)).toBe(true);
    expect([...el.querySelectorAll("li")]).toEqual(nodes);
    expect(nodes[39].textContent).toBe("message 39, still arriving");
    seen.disconnect();
  });
});

/* ── Markdown through the renderers ────────────────────────────────────────── */

describe.each(SHELLS)("%s renderer: a growing Markdown message", (shell) => {
  it("keeps the DOM of every block that is already closed while the text grows", () => {
    const parts = [
      "# Plan\n\n",
      "First paragraph.\n\n",
      "- one\n- two\n\n",
      "```ts\nconst a = 1;\n```\n\n",
      "Last words",
    ];
    let text = parts[0] + parts[1];
    const { el, draw } = show(shell, markdown({ text, live: true }));
    const heading = el.querySelector('[role="heading"]');
    const seen = new MutationObserver(() => {});
    seen.observe(heading!, { attributes: true, childList: true, characterData: true, subtree: true });
    for (const part of parts.slice(2)) {
      for (const ch of part) {
        text += ch;
        draw(markdown({ text, live: true }));
      }
    }
    expect(el.querySelector('[role="heading"]')).toBe(heading);
    expect(seen.takeRecords()).toEqual([]);
    expect(el.querySelectorAll("li")).toHaveLength(2);
    expect(el.querySelector("pre code")?.textContent).toBe("const a = 1;");
    expect(el.querySelectorAll(".animate-blink")).toHaveLength(1);
    draw(markdown({ text }));
    expect(el.querySelectorAll(".animate-blink")).toHaveLength(0);
    expect(el.querySelector('[role="heading"]')).toBe(heading);
    seen.disconnect();
  });
});
