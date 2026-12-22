// @vitest-environment jsdom
// Form recipes and the field wiring. The recipes are class strings, so what is asserted is the hooks a consumer
// (and the shells) rely on: which state each part answers to, and that a consumer's class still wins.
import { afterEach, describe, expect, it, vi } from "vitest";
import { CHOICE } from "../src/core/ui/choice";
import {
  CHECKBOX,
  FIELD,
  SELECT,
  fieldControl,
  fieldIds,
  fieldNoteId,
  inputClass,
  joinIds,
  requiredMark,
  textareaClass,
  wireField,
} from "../src/core/ui/field";
import { FIELDSET, onFormReset } from "../src/core/ui/fieldset";
import { INPUT_GROUP, inputGroupControlClass, pressInputGroup } from "../src/core/ui/input-group";
import { RADIO } from "../src/core/ui/radio";
import { SEGMENTED } from "../src/core/ui/segmented";
import { toHtml } from "../src/core/vnode";

const tokens = (cls: string) => cls.split(/\s+/);

describe("inputClass and textareaClass", () => {
  it("a readonly control sits in a well, keyed on the attribute so a select or a disabled input is not caught", () => {
    for (const cls of [inputClass(), textareaClass(), SELECT.select()]) {
      expect(tokens(cls)).toEqual(expect.arrayContaining(["[&[readonly]]:bg-sunk", "[&[readonly]]:hover:border-line"]));
      expect(cls).not.toContain("read-only:");
    }
  });
  it("invalid swaps the hairline for the fail tone", () => {
    expect(tokens(inputClass({ invalid: true }))).toContain("border-fail");
    expect(tokens(inputClass({ invalid: true }))).not.toContain("border-line");
    expect(tokens(inputClass())).toContain("border-line");
  });
  it("an invalid control keeps the fail tone under the pointer", () => {
    // `hover:border-ink-3` comes later in the stylesheet than `border-fail`, so left in it repaints the hairline
    const failing = [
      inputClass({ invalid: true }),
      textareaClass({ invalid: true }),
      SELECT.select({ invalid: true }),
      INPUT_GROUP.root({ invalid: true }),
    ];
    for (const cls of failing) {
      expect(tokens(cls)).toContain("hover:border-fail");
      expect(tokens(cls)).not.toContain("hover:border-ink-3");
    }
    for (const cls of [inputClass(), textareaClass(), SELECT.select(), INPUT_GROUP.root()]) {
      expect(tokens(cls)).toContain("hover:border-ink-3");
      expect(tokens(cls)).not.toContain("hover:border-fail");
    }
  });
  it("an invalid readonly control keeps the fail tone under the pointer too", () => {
    // the readonly hover rule outranks plain `hover:border-fail`, so left as `border-line` it wipes the fail tone
    for (const cls of [
      inputClass({ invalid: true }),
      textareaClass({ invalid: true }),
      SELECT.select({ invalid: true }),
    ]) {
      expect(tokens(cls)).toContain("[&[readonly]]:hover:border-fail");
      expect(tokens(cls)).not.toContain("[&[readonly]]:hover:border-line");
    }
    expect(tokens(inputClass())).not.toContain("[&[readonly]]:hover:border-fail");
  });
  it("a focused readonly control keeps its ink hairline when the pointer is over it", () => {
    // the readonly hover rule is more specific than plain `focus-visible:border-ink`, so focus is restated for it
    for (const cls of [inputClass(), textareaClass()])
      expect(tokens(cls)).toEqual(
        expect.arrayContaining(["focus-visible:border-ink", "[&[readonly]]:focus-visible:border-ink"]),
      );
  });
  it("a textarea is a fixed box by default and sizes itself with autosize", () => {
    const fixed = tokens(textareaClass());
    expect(fixed).toContain("min-h-20");
    expect(fixed).not.toContain("field-sizing-content");
    const auto = tokens(textareaClass({ autosize: true }));
    expect(auto).toEqual(expect.arrayContaining(["field-sizing-content", "min-h-9", "max-h-48", "resize-none"]));
    expect(auto).not.toContain("min-h-20");
  });
  it("a consumer class wins over the recipe", () => {
    expect(tokens(textareaClass({ autosize: true, class: "max-h-96" }))).toContain("max-h-96");
    expect(tokens(textareaClass({ autosize: true, class: "max-h-96" }))).not.toContain("max-h-48");
    expect(tokens(inputClass({ class: "h-12" }))).not.toContain("h-9");
  });
});

describe("RADIO", () => {
  it("has the same parts as CHECKBOX: a hidden native input the frame answers to", () => {
    // unseen, and over the frame: a press on the drawing is a press on the control
    for (const { input, root } of [RADIO, CHECKBOX]) {
      expect(tokens(input)).toEqual(expect.arrayContaining(["peer", "absolute", "z-10", "size-4", "opacity-0"]));
      expect(tokens(root())).toContain("relative");
    }
    expect(tokens(RADIO.box)).toEqual(
      expect.arrayContaining(["size-4", "rounded-xs", "border-edge", "peer-focus-visible:focus-ring"]),
    );
    expect(tokens(RADIO.root())).toContain("has-disabled:opacity-45");
    expect(tokens(RADIO.root("gap-3"))).toContain("gap-3");
  });
  it("is told from a checkbox by its mark: a square that appears when chosen, in a frame that does not fill", () => {
    // an 8px square made of borders: a background would be repainted away in a forced-colours mode
    expect(tokens(RADIO.dot)).toEqual(expect.arrayContaining(["size-0", "border-4", "border-ink", "scale-0"]));
    expect(tokens(RADIO.dot).some((t) => t.startsWith("bg-"))).toBe(false);
    expect(tokens(RADIO.box)).toContain("peer-checked:*:scale-100");
    expect(tokens(RADIO.box)).not.toContain("peer-checked:bg-ink");
    expect(tokens(CHECKBOX.box)).toContain("peer-checked:bg-ink");
  });
});

describe("FIELDSET", () => {
  it("borrows the label, hint and error looks of FIELD", () => {
    for (const t of tokens(FIELD.label)) expect(tokens(FIELDSET.legend)).toContain(t);
    for (const t of tokens(FIELD.hint)) expect(tokens(FIELDSET.hint)).toContain(t);
    for (const t of tokens(FIELD.error)) expect(tokens(FIELDSET.error)).toContain(t);
  });
  it("stacks its controls unless asked for a row", () => {
    expect(tokens(FIELDSET.body())).toContain("flex-col");
    expect(tokens(FIELDSET.body("vertical"))).toContain("flex-col");
    expect(tokens(FIELDSET.body("horizontal"))).toContain("flex-wrap");
    expect(tokens(FIELDSET.body("horizontal"))).not.toContain("flex-col");
  });
});

describe("CHOICE", () => {
  it("the card answers to the control inside it: chosen, focused, disabled", () => {
    expect(tokens(CHOICE.root())).toEqual(
      expect.arrayContaining([
        "border-line",
        "bg-surface",
        "has-checked:border-ink",
        "has-checked:bg-sunk",
        "has-focus-visible:focus-ring",
        "has-disabled:opacity-45",
      ]),
    );
    expect(tokens(CHOICE.root("w-full"))).toContain("w-full");
  });
  it("only a card that can be chosen, and is not, answers the pointer", () => {
    expect(tokens(CHOICE.root())).toContain("has-enabled:not-has-checked:hover:border-ink-3");
    // a bare hover rule would repaint a disabled card, and (being later in the sheet) a chosen one
    expect(tokens(CHOICE.root())).not.toContain("hover:border-ink-3");
  });
  it("draws the radio's or the checkbox's own frame, and leaves the focus ring to the card", () => {
    expect(tokens(CHOICE.mark())).toContain("peer-checked:*:scale-100");
    expect(tokens(CHOICE.mark("radio"))).toContain("peer-checked:*:scale-100");
    expect(tokens(CHOICE.mark("checkbox"))).toContain("peer-checked:bg-ink");
    expect(tokens(CHOICE.mark("checkbox"))).not.toContain("peer-checked:*:scale-100");
    for (const type of ["radio", "checkbox"] as const)
      expect(tokens(CHOICE.mark(type))).toContain("peer-focus-visible:outline-none!");
  });
});

describe("INPUT_GROUP", () => {
  const ring = "has-[:is(input,textarea,select):focus-visible]:focus-ring";
  it("the frame takes the control's focus ring and disabled look, not a button's", () => {
    const root = tokens(INPUT_GROUP.root());
    expect(root).toEqual(
      expect.arrayContaining([
        "rounded-sm",
        "border",
        "bg-surface",
        ring,
        "has-[:is(input,textarea,select):focus-visible]:border-ink",
        "has-[:is(input,textarea,select):disabled]:opacity-45",
      ]),
    );
    expect(root).not.toContain("has-disabled:opacity-45");
  });
  it("the frame becomes a well around a readonly control, as a readonly Input does", () => {
    expect(tokens(INPUT_GROUP.root())).toContain("has-[[readonly]]:bg-sunk");
    expect(tokens(inputClass())).toContain("[&[readonly]]:bg-sunk");
  });
  it("a readonly frame does not answer the pointer, keeps its focus hairline, and keeps the fail tone", () => {
    const plain = tokens(INPUT_GROUP.root());
    expect(plain).toContain("has-[[readonly]]:hover:border-line");
    // the readonly hover rule outranks the plain focus one, so focus is restated for it
    expect(plain).toContain("has-[[readonly]]:has-[:is(input,textarea,select):focus-visible]:border-ink");
    const failing = tokens(INPUT_GROUP.root({ invalid: true }));
    expect(failing).toContain("has-[[readonly]]:hover:border-fail");
    expect(failing).not.toContain("has-[[readonly]]:hover:border-line");
  });
  it("invalid and size", () => {
    expect(tokens(INPUT_GROUP.root({ invalid: true }))).toContain("border-fail");
    expect(tokens(INPUT_GROUP.root({ invalid: true }))).not.toContain("border-line");
    expect(tokens(INPUT_GROUP.root())).toEqual(expect.arrayContaining(["border-line", "min-h-9", "text-sm"]));
    expect(tokens(INPUT_GROUP.root({ size: "sm" }))).toEqual(expect.arrayContaining(["min-h-7", "text-xs"]));
    expect(tokens(INPUT_GROUP.root({ class: "items-end" }))).toContain("items-end");
    expect(tokens(INPUT_GROUP.root({ class: "items-end" }))).not.toContain("items-center");
  });
  it("the control is bare: no frame or ring of its own, and it takes the room that is left", () => {
    const control = tokens(INPUT_GROUP.control);
    expect(INPUT_GROUP.control).toBe(inputGroupControlClass());
    expect(control).toEqual(expect.arrayContaining(["min-w-0", "flex-1", "bg-transparent", "outline-none"]));
    expect(control).not.toContain("border");
    expect(control.some((t) => t.includes("focus-ring"))).toBe(false);
  });
  it("a multiline control sizes itself like an autosize textarea", () => {
    expect(tokens(inputGroupControlClass({ multiline: true }))).toEqual(
      expect.arrayContaining(["field-sizing-content", "max-h-48", "resize-none"]),
    );
    expect(tokens(inputGroupControlClass())).not.toContain("field-sizing-content");
    expect(tokens(inputGroupControlClass({ class: "num" }))).toContain("num");
  });
  it("an addon does not shrink, and is one row tall so it stays level with the last line of a text area", () => {
    expect(tokens(INPUT_GROUP.addon)).toEqual(expect.arrayContaining(["shrink-0", "min-h-(--group-row)"]));
    // the row is the frame's height less its two hairlines: 34px inside 36, 26px inside 28
    expect(tokens(INPUT_GROUP.root())).toEqual(expect.arrayContaining(["min-h-9", "[--group-row:--spacing(8.5)]"]));
    expect(tokens(INPUT_GROUP.root({ size: "sm" }))).toEqual(
      expect.arrayContaining(["min-h-7", "[--group-row:--spacing(6.5)]"]),
    );
    expect(tokens(INPUT_GROUP.root({ size: "sm" }))).not.toContain("[--group-row:--spacing(8.5)]");
  });
});

describe("pressInputGroup", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });
  const group = (control = '<input name="q">') => {
    document.body.innerHTML = `<input id="before"><div id="g"><span id="start"><i id="icon">$</i></span>${control}<span id="end"><button type="button" id="go">Go</button><a href="#x" id="link">?</a></span></div>`;
    const root = document.getElementById("g")!;
    root.addEventListener("mousedown", pressInputGroup);
    document.getElementById("before")!.focus();
    return root;
  };
  /** Press on `target`; returns whether the group took the press (cancelled its default). */
  const press = (target: Element, init: MouseEventInit = {}) =>
    !target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, ...init }));

  it("a press on a plain addon, or on the frame itself, puts focus in the control", () => {
    const root = group();
    expect(press(document.getElementById("icon")!)).toBe(true);
    expect(document.activeElement).toBe(root.querySelector('input[name="q"]'));
    document.getElementById("before")!.focus();
    expect(press(root)).toBe(true);
    expect(document.activeElement).toBe(root.querySelector('input[name="q"]'));
  });
  it("leaves alone a press on the control, and on a button or a link in an addon", () => {
    const root = group();
    for (const el of [
      root.querySelector('input[name="q"]')!,
      document.getElementById("go")!,
      document.getElementById("link")!,
    ]) {
      expect(press(el)).toBe(false);
      expect(document.activeElement).toBe(document.getElementById("before"));
    }
  });
  it("only the main button counts, and a press already cancelled is not taken", () => {
    const root = group();
    expect(press(document.getElementById("icon")!, { button: 2 })).toBe(false);
    expect(document.activeElement).toBe(document.getElementById("before"));
    root.addEventListener("mousedown", (e) => e.preventDefault(), { capture: true });
    press(document.getElementById("icon")!);
    expect(document.activeElement).toBe(document.getElementById("before"));
  });
  it("does nothing for a disabled control, or with no control at all; a text area and a select count", () => {
    const disabled = group('<input name="q" disabled>');
    expect(press(document.getElementById("icon")!)).toBe(false);
    expect(document.activeElement).toBe(document.getElementById("before"));
    expect(disabled.querySelector("input")!.disabled).toBe(true);
    group("");
    expect(press(document.getElementById("icon")!)).toBe(false);
    for (const control of [
      "<textarea></textarea>",
      "<select></select>",
      '<input type="hidden"><textarea></textarea>',
    ]) {
      const root = group(control);
      expect(press(document.getElementById("icon")!)).toBe(true);
      expect(document.activeElement).toBe(root.querySelector("textarea, select"));
    }
  });
});

describe("SEGMENTED", () => {
  it("cells are the two control heights and share a hairline", () => {
    expect(tokens(SEGMENTED.item())).toEqual(expect.arrayContaining(["h-9", "border-line", "-ml-px"]));
    expect(tokens(SEGMENTED.item("md"))).toContain("h-9");
    expect(tokens(SEGMENTED.item("sm"))).toContain("h-7");
    expect(tokens(SEGMENTED.item("sm"))).not.toContain("h-9");
  });
  it("the chosen cell is inverted, and a cell shows focus and disabled for the radio inside it", () => {
    expect(tokens(SEGMENTED.item())).toEqual(
      expect.arrayContaining([
        "has-checked:bg-ink",
        "has-checked:text-surface",
        "has-focus-visible:focus-ring",
        "has-disabled:opacity-45",
      ]),
    );
    expect(tokens(SEGMENTED.input)).toEqual(expect.arrayContaining(["absolute", "inset-0", "z-10", "opacity-0"]));
    expect(SEGMENTED.legend).toBe("sr-only");
  });
  it("the chosen cell is underlined where forced colours repaint every cell alike", () => {
    // inversion is background and text colour: a forced-colours mode takes both away, measured in Chrome
    expect(tokens(SEGMENTED.item())).toContain("forced-colors:has-checked:underline");
    expect(tokens(SEGMENTED.item())).not.toContain("underline");
    expect(tokens(SEGMENTED.item("sm"))).toContain("forced-colors:has-checked:underline");
  });
  it("a cell never shrinks under its text, and only one that can be chosen answers the pointer", () => {
    const cell = tokens(SEGMENTED.item());
    expect(cell).toEqual(expect.arrayContaining(["shrink-0", "whitespace-nowrap"]));
    // with `min-w-0` five cells in a narrow container collapse to their padding and the labels overprint
    expect(cell).not.toContain("min-w-0");
    expect(tokens(SEGMENTED.root())).not.toContain("min-w-0");
    expect(cell).toContain("has-enabled:not-has-checked:hover:text-ink");
    expect(cell).not.toContain("not-has-checked:hover:text-ink");
  });
});

describe("onFormReset", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });
  const setup = () => {
    document.body.innerHTML =
      '<form id="a"><fieldset><input type="radio" name="x" value="1"></fieldset></form><form id="b"></form>';
    const [a, b] = [...document.querySelectorAll("form")];
    return { a, b, fieldset: a.querySelector("fieldset")! };
  };
  it("reports a reset of the form that owns the fieldset, and of no other", () => {
    const { a, b, fieldset } = setup();
    const onReset = vi.fn();
    onFormReset(fieldset, onReset);
    b.reset();
    expect(onReset).not.toHaveBeenCalled();
    a.reset();
    expect(onReset).toHaveBeenCalledTimes(1);
  });
  it("follows the fieldset to the form it is associated with at the time", () => {
    const { a, b, fieldset } = setup();
    const onReset = vi.fn();
    onFormReset(fieldset, onReset);
    fieldset.setAttribute("form", "b");
    a.reset();
    expect(onReset).not.toHaveBeenCalled();
    b.reset();
    expect(onReset).toHaveBeenCalledTimes(1);
  });
  it("says nothing when the reset was cancelled, or after cleanup, or outside a form", () => {
    const { a, fieldset } = setup();
    const onReset = vi.fn();
    const off = onFormReset(fieldset, onReset);
    const cancel = (e: Event) => e.preventDefault();
    a.addEventListener("reset", cancel);
    a.reset();
    expect(onReset).not.toHaveBeenCalled();
    a.removeEventListener("reset", cancel);
    off();
    a.reset();
    expect(onReset).not.toHaveBeenCalled();

    const loose = document.body.appendChild(document.createElement("fieldset"));
    const offLoose = onFormReset(loose, onReset);
    a.reset();
    expect(onReset).not.toHaveBeenCalled();
    offLoose();
  });
});

describe("no recipe is round", () => {
  it("rule 7", () => {
    const all = [
      RADIO.root(),
      RADIO.box,
      RADIO.dot,
      CHOICE.root(),
      CHOICE.mark("radio"),
      CHOICE.mark("checkbox"),
      SEGMENTED.root(),
      SEGMENTED.item(),
      INPUT_GROUP.root(),
      INPUT_GROUP.addon,
    ].join(" ");
    expect(all).not.toContain("rounded-full");
  });
});

describe("field ids", () => {
  const ids = fieldIds("f1");
  it("fieldIds derives three distinct ids from one base", () => {
    expect(ids).toEqual({ control: "f1-control", hint: "f1-hint", error: "f1-error" });
    expect(fieldIds("x").control).toBe("x-control");
  });
  it("fieldNoteId: the error replaces the hint", () => {
    expect(fieldNoteId(ids, {})).toBeUndefined();
    expect(fieldNoteId(ids, { hasHint: true })).toBe("f1-hint");
    expect(fieldNoteId(ids, { hasError: true })).toBe("f1-error");
    expect(fieldNoteId(ids, { hasHint: true, hasError: true })).toBe("f1-error");
  });
  it("joinIds skips what is missing and gives undefined, not an empty attribute", () => {
    expect(joinIds("a", undefined, "b", false, null, "")).toBe("a b");
    expect(joinIds(undefined, false)).toBeUndefined();
    expect(joinIds()).toBeUndefined();
  });
  it("requiredMark shows an asterisk and says the word", () => {
    const host = document.createElement("div");
    host.innerHTML = toHtml(requiredMark());
    const mark = host.firstElementChild!;
    expect(mark.getAttribute("data-part")).toBe("required");
    expect(mark.querySelector('[aria-hidden="true"]')?.textContent).toBe("*");
    expect(mark.querySelector(".sr-only")?.textContent).toBe(" required");
  });
});

describe("wireField", () => {
  const ids = fieldIds("f");
  const disposers: (() => void)[] = [];
  afterEach(() => {
    disposers.splice(0).forEach((off) => off());
    document.body.innerHTML = "";
  });
  /** A field as the shells render it: its own label first, then whatever control the consumer put in. */
  const field = (inner: string) => {
    const root = document.createElement("div");
    root.innerHTML = `<label for="${ids.control}">Name</label>${inner}<p id="${ids.hint}">Hint</p>`;
    document.body.append(root);
    return { root, label: root.querySelector("label")! };
  };
  const wire = (root: HTMLElement, notes: Parameters<typeof wireField>[2] = { hasHint: true }) => {
    const off = wireField(root, ids, notes);
    disposers.push(off);
    return off;
  };
  // MutationObserver callbacks are delivered after the current task
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("gives a bare control an id, points the label at it and describes it with the hint", () => {
    const { root, label } = field("<input>");
    const input = root.querySelector("input")!;
    wire(root);
    expect(input.id).toBe("f-control");
    expect(label.htmlFor).toBe("f-control");
    expect([...input.labels!]).toEqual([label]);
    expect(input.getAttribute("aria-describedby")).toBe("f-hint");
  });
  it("keeps the control's own id and its own descriptions", () => {
    const { root, label } = field('<input id="email" aria-describedby="why">');
    const input = root.querySelector("input")!;
    wire(root);
    expect(input.id).toBe("email");
    expect(label.htmlFor).toBe("email");
    expect(input.getAttribute("aria-describedby")).toBe("why f-hint");
  });
  it("describes with the error when there is one, and with nothing when there is neither", () => {
    const a = field("<input>");
    wire(a.root, { hasHint: true, hasError: true });
    expect(a.root.querySelector("input")!.getAttribute("aria-describedby")).toBe("f-error");
    const b = field("<textarea></textarea>");
    wire(b.root, {});
    expect(b.root.querySelector("textarea")!.hasAttribute("aria-describedby")).toBe(false);
    expect(b.root.querySelector("textarea")!.id).toBe("f-control");
  });
  it("cleanup takes out only what it added", () => {
    const own = field('<input id="email" aria-describedby="why">');
    const off = wire(own.root);
    off();
    const kept = own.root.querySelector("input")!;
    expect(kept.id).toBe("email");
    expect(kept.getAttribute("aria-describedby")).toBe("why");
    expect(own.label.getAttribute("for")).toBe("f-control");

    const bare = field("<input>");
    const offBare = wire(bare.root);
    offBare();
    const input = bare.root.querySelector("input")!;
    expect(input.hasAttribute("id")).toBe(false);
    expect(input.hasAttribute("aria-describedby")).toBe(false);
  });
  it("leaves alone a description the consumer had already written with the same id", () => {
    const { root } = field('<input aria-describedby="f-hint">');
    const off = wire(root);
    off();
    expect(root.querySelector("input")!.getAttribute("aria-describedby")).toBe("f-hint");
  });
  it("picks the first real control: a leading button and a hidden input are passed over", () => {
    const { root, label } = field('<input type="hidden" name="token"><button>Paste</button><select></select>');
    expect(fieldControl(root)).toBe(root.querySelector("select"));
    wire(root);
    expect(root.querySelector("select")!.id).toBe("f-control");
    expect(root.querySelector("button")!.hasAttribute("id")).toBe(false);
    expect(label.htmlFor).toBe("f-control");
  });
  it("prefers a switch built on a button to a plain button before it", () => {
    const { root, label } = field('<button>Paste</button><button role="switch" aria-checked="false">Live</button>');
    const control = root.querySelector<HTMLButtonElement>('[role="switch"]')!;
    expect(fieldControl(root)).toBe(control);
    wire(root);
    expect([...control.labels]).toEqual([label]);
    expect(root.querySelector("button")!.hasAttribute("id")).toBe(false);
  });
  it("falls back to a button: a picker's trigger", () => {
    const { root, label } = field("<button>main</button>");
    wire(root);
    expect(root.querySelector("button")!.getAttribute("aria-describedby")).toBe("f-hint");
    expect([...root.querySelector("button")!.labels]).toEqual([label]);
  });
  it("wires a switch that sits in its own label: two labels side by side, none nested", () => {
    const { root, label } = field('<label><input type="checkbox" role="switch">Live</label>');
    wire(root);
    const input = root.querySelector("input")!;
    // the field's own label is the one pointed at the control; the control's label is left as it was
    expect(label.htmlFor).toBe("f-control");
    expect(input.closest("label")!.hasAttribute("for")).toBe(false);
    expect([...input.labels!]).toEqual([label, input.closest("label")]);
  });
  it("re-wires when the control is replaced", async () => {
    const { root, label } = field('<input id="first">');
    wire(root);
    expect(label.htmlFor).toBe("first");
    const next = document.createElement("select");
    root.querySelector("input")!.replaceWith(next);
    await settle();
    expect(next.id).toBe("f-control");
    expect(next.getAttribute("aria-describedby")).toBe("f-hint");
    expect(label.htmlFor).toBe("f-control");
  });
  it("follows the control's own id when it changes, and takes over when it goes", async () => {
    const { root, label } = field('<input id="first">');
    const input = root.querySelector("input")!;
    wire(root);
    input.id = "second";
    await settle();
    expect(label.htmlFor).toBe("second");
    expect([...input.labels!]).toEqual([label]);
    input.removeAttribute("id");
    await settle();
    expect(input.id).toBe("f-control");
    expect(label.htmlFor).toBe("f-control");
    expect(input.getAttribute("aria-describedby")).toBe("f-hint");
  });
  it("wires a control that arrives later", async () => {
    const { root, label } = field("");
    wire(root);
    const late = document.createElement("input");
    label.after(late);
    await settle();
    expect(late.id).toBe("f-control");
    expect(late.getAttribute("aria-describedby")).toBe("f-hint");
  });
  it("puts its description back when something overwrites the attribute", async () => {
    const { root } = field("<input>");
    const input = root.querySelector("input")!;
    wire(root);
    input.setAttribute("aria-describedby", "tip");
    await settle();
    expect(input.getAttribute("aria-describedby")).toBe("tip f-hint");
  });
  it("stops following after cleanup", async () => {
    const { root } = field("<input>");
    const off = wire(root);
    off();
    const next = document.createElement("input");
    root.querySelector("input")!.replaceWith(next);
    await settle();
    expect(next.hasAttribute("id")).toBe(false);
    expect(next.hasAttribute("aria-describedby")).toBe(false);
  });
});
