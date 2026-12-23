// @vitest-environment jsdom
// The drawn half of the schema form, in a real (jsdom) form: what `schemaForm` writes for each kind of field, and
// what `readSchemaForm` gets back after a reader has typed and clicked. Mounted behaviour in the two shells (typing
// that survives a re-render, parity with the hand-built form components) is in shells-schema-form.test.tsx.
import { afterEach, describe, expect, it } from "vitest";
import { CHOICE } from "../src/core/ui/choice";
import { FIELD, SELECT, inputClass, textareaClass } from "../src/core/ui/field";
import { FIELDSET } from "../src/core/ui/fieldset";
import {
  schemaFields,
  type BooleanField,
  type MultiselectField,
  type NumberField,
  type SchemaChoice,
  type SchemaField,
  type SelectField,
  type TextField,
  type UnsupportedField,
} from "../src/core/ui/schema-fields";
import {
  SCHEMA_CARDS_MAX,
  SCHEMA_FORM,
  SCHEMA_LONG_TEXT,
  firstInvalid,
  readSchemaForm,
  schemaFieldAt,
  schemaForm,
  type SchemaFormProps,
} from "../src/core/ui/schema-form";
import { SWITCH } from "../src/core/ui/switch";
import { toHtml, type VNode } from "../src/core/vnode";

// A zone with a daylight-saving offset, so "local wall time" is visibly not UTC wherever the suite runs.
process.env.TZ = "America/New_York";

const text = (extra: Partial<TextField> = {}): TextField => ({
  type: "text",
  key: "t",
  label: "Title",
  required: false,
  ...extra,
});
const number = (extra: Partial<NumberField> = {}): NumberField => ({
  type: "number",
  key: "n",
  label: "Count",
  required: false,
  integer: false,
  ...extra,
});
const boolean = (extra: Partial<BooleanField> = {}): BooleanField => ({
  type: "boolean",
  key: "b",
  label: "Notify me",
  required: false,
  ...extra,
});
const choices = (count: number): SchemaChoice[] =>
  Array.from({ length: count }, (_, i) => ({ value: `v${i}`, label: `Choice ${i}` }));
const select = (extra: Partial<SelectField> = {}): SelectField => ({
  type: "select",
  key: "s",
  label: "Branch",
  required: false,
  options: choices(3),
  ...extra,
});
const multi = (extra: Partial<MultiselectField> = {}): MultiselectField => ({
  type: "multiselect",
  key: "m",
  label: "Checks",
  required: false,
  options: choices(3),
  ...extra,
});
const unsupported = (extra: Partial<UnsupportedField> = {}): UnsupportedField => ({
  type: "unsupported",
  key: "u",
  label: "Attachment",
  required: false,
  reason: 'Fields of type "object" cannot be shown here.',
  ...extra,
});
const OTHER = { key: "s_custom", label: "Other", detail: "Type your own answer" };

afterEach(() => {
  document.body.innerHTML = "";
});

/** Put the fields in a real form in the page, as a browser would get them from a server. One form at a time: ids repeat. */
function mount(fields: SchemaField[], props: Partial<SchemaFormProps> = {}) {
  document.body.innerHTML = "";
  const form = document.body.appendChild(document.createElement("form"));
  form.noValidate = true;
  form.innerHTML = toHtml(schemaForm({ fields, idPrefix: "q", ...props }));
  const root = form.firstElementChild as HTMLElement;
  const all = <T extends HTMLElement = HTMLInputElement>(selector: string) => [...form.querySelectorAll<T>(selector)];
  /** The controls of field number `n`. */
  const controls = <T extends HTMLElement = HTMLInputElement>(n = 0) => all<T>(`[data-field="${n}"]`);
  return {
    form,
    root,
    all,
    controls,
    control: <T extends HTMLElement = HTMLInputElement>(n = 0) => controls<T>(n)[0],
    /** The block of field number `n`: the direct child of the root that holds its controls. */
    block: (n = 0) => root.children[n] as HTMLElement,
    otherText: (n = 0) => form.querySelector<HTMLInputElement>(`[data-field-other="${n}"]`)!,
    read: () => readSchemaForm(form, fields),
  };
}

/** What a reader does to a text control: the value changes and the page hears about it. */
function type(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
}
function pick(el: HTMLSelectElement, value: string) {
  el.value = value;
  el.dispatchEvent(new Event("change", { bubbles: true }));
}
const tokens = (el: Element | null | undefined) => (el?.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);
/** The text of the elements an `aria-describedby` points at, in order. */
const described = (el: Element) =>
  (el.getAttribute("aria-describedby") ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent);
const titles = (el: Element) => [...el.querySelectorAll('[data-part="title"]')].map((t) => t.textContent);

describe("schemaForm: the frame", () => {
  it("draws one block per field, in order, inside a marked root and never a form of its own", () => {
    const fields = [text(), number(), boolean(), select(), multi(), unsupported()];
    const node = schemaForm({ fields, idPrefix: "q", class: "max-w-md" });
    expect(node.tag).toBe("div");
    expect(node.attrs["data-schema-form"]).toBe("");
    expect(String(node.attrs.class).split(" ")).toEqual(expect.arrayContaining(["flex", "flex-col", "max-w-md"]));
    expect(toHtml(node)).not.toMatch(/<form/);
    const { root, block } = mount(fields);
    expect(root.children).toHaveLength(6);
    expect([...root.children].map((c) => c.localName)).toEqual(["div", "div", "div", "fieldset", "fieldset", "div"]);
    expect(block(0).querySelector("label")?.textContent).toContain("Title");
    expect(block(4).querySelector("legend")?.textContent).toBe("Checks");
  });

  it("gives every control an id from the prefix and the field's number, and a name that is the field's own", () => {
    const { all } = mount([
      text(),
      number(),
      boolean(),
      select({ options: choices(8) }),
      select({ key: "r" }),
      multi(),
    ]);
    const facts = all("[data-field]").map((el) => [el.localName, el.getAttribute("name"), el.id, el.dataset.field]);
    expect(facts).toEqual([
      ["input", "q:0:text:t", "q-0", "0"],
      ["input", "q:0:number:n", "q-1", "1"],
      ["input", "q:0:boolean:b", "q-2", "2"],
      ["select", "q:0:select:s", "q-3", "3"],
      ["input", "q:0:select:r", "q-4-none", "4"],
      ["input", "q:0:select:r", "q-4-0", "4"],
      ["input", "q:0:select:r", "q-4-1", "4"],
      ["input", "q:0:select:r", "q-4-2", "4"],
      ["input", "q:0:multiselect:m", "q-5-0", "5"],
      ["input", "q:0:multiselect:m", "q-5-1", "5"],
      ["input", "q:0:multiselect:m", "q-5-2", "5"],
    ]);
    // a group's own id is on its fieldset
    expect(document.getElementById("q-4")?.localName).toBe("fieldset");
  });

  it("never makes a bare key a name: a form answers to its controls' names, over its own properties", () => {
    // In a browser `form.parentNode` IS the control named "parentNode": React then walks in a circle and the page
    // hangs; "setAttribute" breaks its mount, "remove" Svelte's unmount, "querySelectorAll" the reader. (jsdom does
    // not let a name shadow a built-in, so this pins the rule; scripts/e2e should mount such a form in Chromium.)
    const keys = ["parentNode", "setAttribute", "appendChild", "remove", "querySelectorAll", "id", "name", "action"];
    const fields: SchemaField[] = [
      ...keys.map((key) => text({ key })),
      select({ key: "submit", other: { ...OTHER, key: "reset" } }),
      select({ key: "children", options: choices(9) }),
      multi({ key: "elements", other: { ...OTHER, key: "length" } }),
      boolean({ key: "nodeType" }),
      number({ key: "tagName" }),
    ];
    const { form, all, read } = mount(fields);
    const names = all("input, select, textarea").map((el) => el.getAttribute("name"));
    expect(names.every((name) => /^q:0:(?:text|number|boolean|select|multiselect):/.test(name ?? ""))).toBe(true);
    for (const field of fields) expect(names).not.toContain(field.key);
    for (const key of ["reset", "length"]) expect(names).not.toContain(key);
    for (const name of names) expect(name! in HTMLFormElement.prototype).toBe(false);
    // and the form is still a form
    expect(form.parentNode).toBe(document.body);
    expect(typeof form.querySelectorAll).toBe("function");
    expect(read().valid).toBe(true);
  });

  it("makes each group of radios one choice of its own, whatever the keys are", () => {
    // an empty name is no group at all to a browser; the same key twice would be one group across two questions
    const fields = [select({ key: "" }), select({ key: "s" }), select({ key: "s" }), select({ key: " " })];
    const { controls, read } = mount(fields);
    for (let n = 0; n < fields.length; n++) {
      controls(n)[1].click();
      controls(n)[3].click();
    }
    for (let n = 0; n < fields.length; n++)
      expect(controls(n).map((radio) => radio.checked)).toEqual([false, false, false, true]);
    expect(read().values).toEqual({ "": "v2", s: "v2", " ": "v2" });
    expect(new Set(fields.map((_, n) => controls(n)[0].name)).size).toBe(4);
    expect(fields.every((_, n) => controls(n).every((radio) => radio.name === controls(n)[0].name))).toBe(true);
    expect(controls(0)[0].name).not.toBe("");
  });

  it("breaks a word that is too long for its line: every label, hint, title and error is an agent's text", () => {
    expect(SCHEMA_FORM.root().split(" ")).toContain("wrap-anywhere");
    expect(mount([text()]).root.classList.contains("wrap-anywhere")).toBe(true);
  });

  it("draws nothing but the root for no fields", () => {
    const { root, read } = mount([]);
    expect(root.children).toHaveLength(0);
    expect(read()).toEqual({ values: {}, valid: true, errors: {} });
  });

  it("keys every element of a field block, so a note that appears cannot shift a control", () => {
    const fields = [
      text({ detail: "Short", required: true, maxLength: 300 }),
      text({ key: "t2" }),
      number(),
      boolean({ detail: "Hint" }),
      select({ required: true, other: OTHER }),
      select({ key: "s2", options: choices(9) }),
      multi({ detail: "Any", other: { ...OTHER, key: "m_custom" } }),
      unsupported({ required: true }),
    ];
    const errors = Object.fromEntries(fields.map((f) => [f.key, "Wrong"]));
    const elements = (n: VNode) => n.children.filter((c): c is VNode => typeof c !== "string");
    for (const node of [schemaForm({ fields, idPrefix: "q" }), schemaForm({ fields, idPrefix: "q", errors })]) {
      const blocks = elements(node);
      expect(blocks.map((b) => b.key)).toEqual([
        "q:0:text:t",
        "q:0:text:t2",
        "q:0:number:n",
        "q:0:boolean:b",
        "q:0:select:s",
        "q:0:select:s2",
        "q:0:multiselect:m",
        "q:0:unsupported:u",
      ]);
      for (const block of blocks) {
        const inside = elements(block);
        expect(inside.every((child) => child.key !== undefined)).toBe(true);
        expect(new Set(inside.map((child) => child.key)).size).toBe(inside.length);
        const body = inside.find((child) => child.attrs["data-part"] === "body");
        if (body) expect(elements(body).every((card) => card.key !== undefined)).toBe(true);
        const label = inside.find((child) => child.key === "label");
        if (label) expect(elements(label).every((child) => child.key !== undefined)).toBe(true);
      }
    }
    // the same control sits under the same key with and without notes
    const keysOf = (props: Partial<SchemaFormProps>) =>
      elements(elements(schemaForm({ fields: [text()], idPrefix: "q", ...props }))[0]).map((c) => c.key);
    expect(keysOf({})).toEqual(["label", "control"]);
    expect(keysOf({ errors: { t: "Wrong" } })).toEqual(["label", "control", "error"]);
  });

  it("keys a block by its field and an option by its value, and never the same key twice", () => {
    const elements = (n: VNode) => n.children.filter((c): c is VNode => typeof c !== "string");
    const blockKeys = (fields: SchemaField[]) => elements(schemaForm({ fields, idPrefix: "q" })).map((b) => b.key);
    // the block follows its field to another place; a field of another kind under the same key is another block
    expect(blockKeys([text({ key: "a" }), text({ key: "b" })])).toEqual(["q:0:text:a", "q:0:text:b"]);
    expect(blockKeys([text({ key: "b" }), text({ key: "a" })])).toEqual(["q:0:text:b", "q:0:text:a"]);
    expect(blockKeys([number({ key: "a" })])).toEqual(["q:0:number:a"]);
    // and the same field of another form (another `idPrefix`) is another block
    expect(elements(schemaForm({ fields: [text({ key: "a" })], idPrefix: "q2" }))[0].key).toBe("q2:0:text:a");
    // keys an agent could pick to look like another block's, and a hand-built list that repeats one
    const odd = ["a", "a", "0:text:a", "1:text:a", "", "", "__proto__", "constructor", "a:b", "A"];
    const keys = blockKeys(odd.map((key) => text({ key })));
    expect(new Set(keys).size).toBe(odd.length);
    expect(keys.slice(0, 2)).toEqual(["q:0:text:a", "q:1:text:a"]);
    // option cards and the options of a native select: by value, next to the fixed cards
    const options = [
      { value: "none", label: "None" },
      { value: "other", label: "Other" },
      { value: "a", label: "A" },
      { value: "a", label: "A again" },
      { value: "0:a", label: "Odd" },
    ];
    const cards = (field: SchemaField) => {
      const block = elements(schemaForm({ fields: [field], idPrefix: "q" }))[0];
      const body = elements(block).find((child) => child.attrs["data-part"] === "body");
      return elements(body ?? elements(elements(block)[1])[0]).map((c) => c.key);
    };
    const expected = ["o:0:none", "o:0:other", "o:0:a", "o:1:a", "o:0:0:a"];
    expect(cards(select({ options, other: OTHER }))).toEqual(["none", ...expected, "other", "other-text"]);
    expect(cards(multi({ options, other: OTHER }))).toEqual([...expected, "other", "other-text"]);
    expect(cards(select({ options: [...options, ...choices(4)] }))).toEqual([
      "none",
      ...expected,
      "o:0:v0",
      "o:0:v1",
      "o:0:v2",
      "o:0:v3",
    ]);
  });
});

describe("schemaForm: a text field", () => {
  it("is a labelled single-line input built from the Field and Input recipes", () => {
    const { block, control } = mount([text({ detail: "Shown in the list" })]);
    const input = control();
    const label = block().querySelector("label")!;
    expect(tokens(block())).toEqual(FIELD.root().split(" "));
    expect(label.htmlFor).toBe("q-0");
    expect(label.dataset.part).toBe("label");
    expect(tokens(label)).toEqual(FIELD.label.split(" "));
    expect(label.textContent).toBe("Title");
    expect(input.type).toBe("text");
    expect(tokens(input)).toEqual(inputClass().split(" "));
    expect(input.labels?.[0]).toBe(label);
    expect(input.required).toBe(false);
    expect(input.hasAttribute("aria-invalid")).toBe(false);
    const hint = block().querySelector('[data-part="hint"]')!;
    expect(hint.id).toBe("q-0-hint");
    expect(tokens(hint)).toEqual(FIELD.hint.split(" "));
    expect(described(input)).toEqual(["Shown in the list"]);
  });

  it("marks a required field to the eye and to a screen reader, and on the control", () => {
    const { block, control } = mount([text({ required: true })]);
    const mark = block().querySelector('label [data-part="required"]')!;
    expect(mark.querySelector('[aria-hidden="true"]')?.textContent).toBe("*");
    expect(mark.querySelector(".sr-only")?.textContent).toBe(" required");
    expect(control().required).toBe(true);
    expect(control().hasAttribute("aria-describedby")).toBe(false);
  });

  it("starts from the default, sends it untouched, and sends what was typed", () => {
    const { control, read } = mount([text({ default: "main" })]);
    expect(control().value).toBe("main");
    expect(control().defaultValue).toBe("main");
    expect(read()).toEqual({ values: { t: "main" }, valid: true, errors: {} });
    type(control(), "  release 2  ");
    expect(read().values).toEqual({ t: "  release 2  " });
  });

  it("leaves an empty optional field out of the answer and asks for a required one", () => {
    expect(mount([text()]).read()).toEqual({ values: {}, valid: true, errors: {} });
    const required = mount([text({ required: true })]);
    type(required.control(), "   ");
    expect(required.read()).toEqual({ values: {}, valid: false, errors: { t: "Enter an answer" } });
  });

  it("writes the length limits for the browser and checks them itself", () => {
    const { control, read } = mount([text({ minLength: 2, maxLength: 5 })]);
    expect(control().getAttribute("minlength")).toBe("2");
    expect(control().getAttribute("maxlength")).toBe("5");
    type(control(), "a");
    expect(read().errors).toEqual({ t: "At least 2 characters" });
    type(control(), "abcdef"); // set from script, as a paste the browser did not stop
    expect(read().errors).toEqual({ t: "At most 5 characters" });
    type(control(), "abcde");
    expect(read()).toEqual({ values: { t: "abcde" }, valid: true, errors: {} });
  });

  it("never writes a pattern attribute: the schema's pattern is a search, checked on reading", () => {
    // HTML would anchor this and refuse "abc1"; the schema accepts it
    const { control, read } = mount([text({ pattern: "^[a-z]" })]);
    expect(control().hasAttribute("pattern")).toBe(false);
    type(control(), "abc1");
    expect(read()).toEqual({ values: { t: "abc1" }, valid: true, errors: {} });
    type(control(), "1abc");
    expect(read().errors).toEqual({ t: "This does not match the expected format" });
    // a pattern that does not compile is not a rule
    const broken = mount([text({ pattern: "[\\w-.]" })]);
    type(broken.control(), "anything at all");
    expect(broken.read().valid).toBe(true);
  });

  it.each([
    ["email", "email", "dev@example.com", "not an address", "Enter an email address"],
    ["uri", "url", "https://example.com/a", "example", "Enter a full address, such as https://example.com"],
  ] as const)("draws format %s as an input of type %s and checks it", (format, inputType, good, bad, message) => {
    const { control, read } = mount([text({ format, maxLength: 2000 })]);
    // a format keeps its own input type however long the text may be
    expect(control().localName).toBe("input");
    expect(control().type).toBe(inputType);
    expect(control().getAttribute("maxlength")).toBe("2000");
    type(control(), bad);
    expect(read()).toEqual({ values: {}, valid: false, errors: { t: message } });
    type(control(), good);
    expect(read()).toEqual({ values: { t: good }, valid: true, errors: {} });
  });

  it("draws a date as a date input and passes the value through", () => {
    const { control, read } = mount([text({ format: "date", default: "2026-12-13", minLength: 10, maxLength: 10 })]);
    expect(control().type).toBe("date");
    expect(control().value).toBe("2026-12-13");
    // lengths are about the text that is sent, not about what a date control lets you type
    expect(control().hasAttribute("minlength")).toBe(false);
    expect(control().hasAttribute("maxlength")).toBe(false);
    expect(read().values).toEqual({ t: "2026-12-13" });
    type(control(), "2027-02-28");
    expect(read().values).toEqual({ t: "2027-02-28" });
  });

  it("checks a date itself where the engine has no date control and takes any text", () => {
    const { control, read } = mount([text({ format: "date" })]);
    control().type = "text"; // what such an engine makes of type="date"
    type(control(), "13/12/2026");
    expect(read().errors).toEqual({ t: "Enter a date as YYYY-MM-DD" });
    type(control(), "2026-02-30");
    expect(read().errors).toEqual({ t: "That date does not exist" });
  });

  it("draws a date-time as local wall time to the second and sends an ISO instant", () => {
    const { control, read } = mount([text({ format: "date-time", default: "2026-01-01T09:00:00Z" })]);
    expect(control().type).toBe("datetime-local");
    expect(control().getAttribute("step")).toBe("1");
    // 09:00 UTC is 04:00 in New York in winter: the control shows the reader's own clock
    expect(control().getAttribute("value")).toBe("2026-01-01T04:00:00");
    expect(read().values).toEqual({ t: "2026-01-01T09:00:00.000Z" });
    // what the control holds after the reader picks a time: no seconds, no zone
    type(control(), "2026-12-13T10:30");
    expect(read()).toEqual({ values: { t: "2026-12-13T15:30:00.000Z" }, valid: true, errors: {} });
    type(control(), "2026-07-04T10:30:15"); // summer: four hours behind UTC
    expect(read().values).toEqual({ t: "2026-07-04T14:30:15.000Z" });
  });

  it.each([
    ["an offset", "2026-06-01T12:00:00+02:00", "2026-06-01T06:00:00"],
    ["fractions of a second", "2026-01-01T09:00:00.750Z", "2026-01-01T04:00:00"],
    ["no zone (already wall time)", "2026-03-01T08:15", "2026-03-01T08:15:00"],
    ["something that is not a date-time", "next tuesday", null],
    // text a lenient date parser would take is still not a date-time
    ["a date with no time", "2026-01-01", null],
    ["a date in words", "January 5, 2026 10:00:00", null],
    ["a date that does not exist", "2026-13-45T09:00:00Z", null],
  ])("converts a date-time default with %s", (_, given, shown) => {
    const { control } = mount([text({ format: "date-time", default: given })]);
    expect(control().getAttribute("value")).toBe(shown);
  });

  it("asks for a date and a time where the engine takes any text", () => {
    const { control, read } = mount([text({ format: "date-time", required: true })]);
    control().type = "text";
    type(control(), "tomorrow");
    expect(read()).toEqual({ values: {}, valid: false, errors: { t: "Enter a date and a time" } });
  });

  it("becomes a text area that grows when long answers are allowed", () => {
    expect(SCHEMA_LONG_TEXT).toBe(200);
    const short = mount([text({ maxLength: 200 })]);
    expect(short.control().localName).toBe("input");
    const { control, block, read } = mount([
      text({ maxLength: 201, default: "first line\nsecond line", required: true }),
    ]);
    const area = control<HTMLTextAreaElement>();
    expect(area.localName).toBe("textarea");
    expect(tokens(area)).toEqual(textareaClass({ autosize: true }).split(" "));
    expect(area.getAttribute("maxlength")).toBe("201");
    expect(area.required).toBe(true);
    expect(area.labels?.[0]).toBe(block().querySelector("label"));
    // the default is the text inside it, never a value attribute
    expect(area.hasAttribute("value")).toBe(false);
    expect(area.defaultValue).toBe("first line\nsecond line");
    expect(read().values).toEqual({ t: "first line\nsecond line" });
    type(area, "one\ntwo\nthree");
    expect(read().values).toEqual({ t: "one\ntwo\nthree" });
  });
});

describe("schemaForm: a number field", () => {
  it("is a number input that takes any decimal, or whole steps for an integer", () => {
    const float = mount([number({ min: -5, max: 5.5 })]).control();
    expect(float.type).toBe("number");
    expect(float.getAttribute("step")).toBe("any");
    expect(float.getAttribute("min")).toBe("-5");
    expect(float.getAttribute("max")).toBe("5.5");
    expect(tokens(float)).toEqual(inputClass().split(" "));
    const whole = mount([number({ integer: true })]).control();
    expect(whole.getAttribute("step")).toBe("1");
    expect(whole.hasAttribute("min")).toBe(false);
    expect(whole.hasAttribute("max")).toBe(false);
  });

  it.each([
    [{ integer: true, min: 0 }, "numeric"],
    [{ integer: true, min: 1 }, "numeric"],
    [{ integer: false, min: 0 }, "decimal"],
    // a keypad has no minus key: none when the number may be negative
    [{ integer: true, min: -1 }, null],
    [{ integer: true }, null],
    [{ integer: false, max: 10 }, null],
  ])("offers a keypad only when the number cannot be negative: %j", (extra, inputmode) => {
    expect(
      mount([number(extra)])
        .control()
        .getAttribute("inputmode"),
    ).toBe(inputmode);
  });

  it("starts from the default, including zero, and sends a number", () => {
    const zero = mount([number({ integer: true, default: 0, min: 0 })]);
    expect(zero.control().value).toBe("0");
    expect(zero.control().getAttribute("min")).toBe("0");
    expect(zero.read()).toEqual({ values: { n: 0 }, valid: true, errors: {} });
    const { control, read } = mount([number({ default: 2.5 })]);
    expect(control().value).toBe("2.5");
    type(control(), "-12.75");
    expect(read().values).toEqual({ n: -12.75 });
    type(control(), "");
    expect(read()).toEqual({ values: {}, valid: true, errors: {} });
  });

  it("reports its rules in words", () => {
    const { control, read } = mount([number({ integer: true, min: 1, max: 10, required: true })]);
    expect(control().required).toBe(true);
    expect(read().errors).toEqual({ n: "Enter a whole number" });
    type(control(), "2.5");
    expect(read().errors).toEqual({ n: "Enter a whole number" });
    type(control(), "0");
    expect(read().errors).toEqual({ n: "Enter 1 or more" });
    type(control(), "11");
    expect(read().errors).toEqual({ n: "Enter 10 or less" });
    type(control(), "10");
    expect(read()).toEqual({ values: { n: 10 }, valid: true, errors: {} });
  });

  it("treats text the browser will not hand over as an error, never as an empty answer", () => {
    // a number box holding "12abc" reports an empty value and `badInput`; jsdom cannot get into that state by itself
    const { control, read } = mount([number()]);
    Object.defineProperty(control(), "validity", { value: { badInput: true }, configurable: true });
    expect(control().value).toBe("");
    expect(read()).toEqual({ values: {}, valid: false, errors: { n: "Enter a number" } });
    // the same for half a date in a date control
    const date = mount([text({ format: "date" })]);
    Object.defineProperty(date.control(), "validity", { value: { badInput: true }, configurable: true });
    expect(date.read()).toEqual({ values: {}, valid: false, errors: { t: "Enter a date as YYYY-MM-DD" } });
  });
});

describe("schemaForm: a boolean field", () => {
  it("is a switch with its own label, never required", () => {
    const { block, control } = mount([boolean({ required: true, detail: "By email" })]);
    const input = control();
    const label = input.closest("label")!;
    expect(input.type).toBe("checkbox");
    expect(input.getAttribute("role")).toBe("switch");
    expect(tokens(input)).toEqual(SWITCH.input.split(" "));
    expect(tokens(label)).toEqual(SWITCH.root("self-start").split(" "));
    expect(tokens(label.querySelector("span"))).toEqual(SWITCH.track.split(" "));
    expect(tokens(label.querySelector("span > span"))).toEqual(SWITCH.handle.split(" "));
    expect(label.textContent).toBe("Notify me");
    // to a checkbox `required` means "must be on": a switch is answered either way
    expect(input.required).toBe(false);
    expect(block().querySelector('[data-part="required"]')).toBeNull();
    expect(described(input)).toEqual(["By email"]);
  });

  it("always sends true or false: the default, untouched, then what was switched", () => {
    const off = mount([boolean()]);
    expect(off.control().checked).toBe(false);
    expect(off.read()).toEqual({ values: { b: false }, valid: true, errors: {} });
    const on = mount([boolean({ default: true })]);
    expect(on.control().checked).toBe(true);
    expect(on.control().defaultChecked).toBe(true);
    expect(on.read().values).toEqual({ b: true });
    on.control().click();
    expect(on.read().values).toEqual({ b: false });
    on.control().click();
    expect(on.read().values).toEqual({ b: true });
  });
});

describe("schemaForm: a single choice", () => {
  it("is a fieldset of radio cards for a short list, built from the Fieldset and Choice recipes", () => {
    const { block, controls } = mount([select({ detail: "Where to merge", required: true })]);
    const fieldset = block();
    const legend = fieldset.querySelector("legend")!;
    expect(fieldset.localName).toBe("fieldset");
    expect(fieldset.id).toBe("q-0");
    expect(tokens(fieldset)).toEqual(FIELDSET.root().split(" "));
    expect(legend.dataset.part).toBe("label");
    expect(tokens(legend)).toEqual(FIELDSET.legend.split(" "));
    expect(legend.textContent).toBe("Branch* required");
    expect(tokens(fieldset.querySelector('[data-part="body"]'))).toEqual(FIELDSET.body().split(" "));
    expect(tokens(fieldset.querySelector('[data-part="hint"]'))).toEqual(FIELDSET.hint.split(" "));
    expect(described(fieldset)).toEqual(["Where to merge"]);
    const radios = controls();
    expect(radios.map((r) => [r.type, r.name, r.value, r.required, r.checked])).toEqual([
      ["radio", "q:0:select:s", "v0", true, false],
      ["radio", "q:0:select:s", "v1", true, false],
      ["radio", "q:0:select:s", "v2", true, false],
    ]);
    const card = radios[0].closest("label")!;
    expect(tokens(card)).toEqual(CHOICE.root().split(" "));
    expect(tokens(radios[0])).toEqual(CHOICE.input.split(" "));
    expect(tokens(card.children[1])).toEqual(CHOICE.mark("radio").split(" "));
    expect(tokens(card.children[2])).toEqual(CHOICE.body.split(" "));
    expect(titles(fieldset)).toEqual(["Choice 0", "Choice 1", "Choice 2"]);
  });

  it("shows what an option means under its title", () => {
    const options = [{ value: "a", label: "Rebase", detail: "Replay your commits on top" }, ...choices(1)];
    const { block } = mount([select({ options })]);
    const cards = [...block().querySelectorAll("label")];
    const detail = cards[1].querySelector('[data-part="detail"]')!;
    expect(detail.textContent).toBe("Replay your commits on top");
    expect(tokens(detail)).toEqual(CHOICE.detail.split(" "));
    expect(cards[2].querySelector('[data-part="detail"]')).toBeNull();
  });

  it("gives an optional group a first 'No answer' radio, chosen until something else is", () => {
    const { block, controls, read } = mount([select()]);
    expect(titles(block())).toEqual(["No answer", "Choice 0", "Choice 1", "Choice 2"]);
    const [none, first] = controls();
    expect([none.value, none.checked, none.required]).toEqual(["", true, false]);
    expect(block().querySelector('[data-part="required"]')).toBeNull();
    // untouched: the agent is told nothing, not handed a pick the reader never made
    expect(read()).toEqual({ values: {}, valid: true, errors: {} });
    first.click();
    expect(read().values).toEqual({ s: "v0" });
    none.click(); // a radio cannot be cleared; this is how the reader takes an answer back
    expect(read()).toEqual({ values: {}, valid: true, errors: {} });
  });

  it("gives a required group no way out and asks for a choice", () => {
    const { block, controls, read } = mount([select({ required: true })]);
    expect(titles(block())).toEqual(["Choice 0", "Choice 1", "Choice 2"]);
    expect(read()).toEqual({ values: {}, valid: false, errors: { s: "Choose one" } });
    controls()[2].click();
    expect(read()).toEqual({ values: { s: "v2" }, valid: true, errors: {} });
  });

  it("starts from the default", () => {
    const { controls, read } = mount([select({ default: "v1" })]);
    expect(controls().map((r) => r.checked)).toEqual([false, false, true, false]);
    expect(controls()[2].defaultChecked).toBe(true);
    expect(read().values).toEqual({ s: "v1" });
  });

  it("is cards up to six options and a native select past that", () => {
    expect(SCHEMA_CARDS_MAX).toBe(6);
    expect(mount([select({ options: choices(6) })]).control().type).toBe("radio");
    expect(mount([select({ options: choices(7) })]).control().localName).toBe("select");
    // options that explain themselves, and "Other", need cards however many there are
    const explained = [...choices(7), { value: "x", label: "X", detail: "Why" }];
    expect(mount([select({ options: explained })]).control().type).toBe("radio");
    expect(mount([select({ options: choices(9), other: OTHER })]).control().type).toBe("radio");
  });

  it("draws the native select from the Field and Select recipes", () => {
    const { block, control } = mount([select({ options: choices(7), detail: "Pick one", required: true })]);
    const el = control<HTMLSelectElement>();
    const label = block().querySelector("label")!;
    expect(tokens(block())).toEqual(FIELD.root().split(" "));
    expect(el.labels?.[0]).toBe(label);
    expect(label.querySelector('[data-part="required"]')).not.toBeNull();
    expect(tokens(el.parentElement)).toEqual(SELECT.root().split(" "));
    expect(tokens(el)).toEqual(SELECT.select().split(" "));
    const chevron = el.nextElementSibling!;
    expect(chevron.localName).toBe("svg");
    expect(chevron.getAttribute("aria-hidden")).toBe("true");
    expect(tokens(chevron)).toEqual(SELECT.chevron.split(" "));
    expect(chevron.querySelector("path")?.getAttribute("d")).toBe(SELECT.chevronPath);
    expect(el.required).toBe(true);
    expect(described(el)).toEqual(["Pick one"]);
  });

  it("starts a native select on an empty first option, so an untouched one sends nothing", () => {
    const { control, read } = mount([select({ options: choices(7) })]);
    const el = control<HTMLSelectElement>();
    // a default is written on its option: a `value` on the select itself would undo the reader's choice in Svelte
    expect(el.hasAttribute("value")).toBe(false);
    expect([...el.options].map((o) => [o.value, o.text])).toEqual([
      ["", "No answer"],
      ...choices(7).map((c) => [c.value, c.label]),
    ]);
    expect(el.value).toBe("");
    expect(read()).toEqual({ values: {}, valid: true, errors: {} });
    pick(el, "v4");
    expect(read().values).toEqual({ s: "v4" });
    pick(el, "");
    expect(read()).toEqual({ values: {}, valid: true, errors: {} });
  });

  it("makes the empty option of a required native select a prompt that does not count", () => {
    const { control, read } = mount([select({ options: choices(7), required: true })]);
    const el = control<HTMLSelectElement>();
    expect(el.options[0].text).toBe("Choose one");
    expect(read()).toEqual({ values: {}, valid: false, errors: { s: "Choose one" } });
    pick(el, "v6");
    expect(read()).toEqual({ values: { s: "v6" }, valid: true, errors: {} });
  });

  it("starts a native select from the default and goes back to it on reset", () => {
    const { form, control, read } = mount([select({ options: choices(7), default: "v3" })]);
    const el = control<HTMLSelectElement>();
    expect(el.value).toBe("v3");
    expect(read().values).toEqual({ s: "v3" });
    pick(el, "v5");
    form.reset();
    expect(el.value).toBe("v3");
  });
});

describe("schemaForm: a multiple choice", () => {
  it("is a fieldset of checkbox cards that are never required themselves", () => {
    const { block, controls } = mount([multi({ required: true, detail: "Any number" })]);
    expect(block().localName).toBe("fieldset");
    expect(block().querySelector("legend")?.textContent).toBe("Checks* required");
    expect(described(block())).toEqual(["Any number"]);
    const boxes = controls();
    expect(boxes.map((b) => [b.type, b.name, b.value, b.required])).toEqual([
      ["checkbox", "q:0:multiselect:m", "v0", false],
      ["checkbox", "q:0:multiselect:m", "v1", false],
      ["checkbox", "q:0:multiselect:m", "v2", false],
    ]);
    const card = boxes[0].closest("label")!;
    expect(tokens(card)).toEqual(CHOICE.root().split(" "));
    expect(tokens(card.children[1])).toEqual(CHOICE.mark("checkbox").split(" "));
    expect(card.children[1].querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(titles(block())).toEqual(["Choice 0", "Choice 1", "Choice 2"]);
  });

  it("starts from the default and sends the chosen values in the order of the options", () => {
    const { controls, read } = mount([multi({ default: ["v2", "v0"] })]);
    expect(controls().map((b) => b.checked)).toEqual([true, false, true]);
    expect(read()).toEqual({ values: { m: ["v0", "v2"] }, valid: true, errors: {} });
    controls()[1].click();
    controls()[0].click();
    expect(read().values).toEqual({ m: ["v1", "v2"] });
  });

  it("leaves an optional one with nothing chosen out, and sends an empty list for a required one", () => {
    expect(mount([multi()]).read()).toEqual({ values: {}, valid: true, errors: {} });
    expect(mount([multi({ required: true })]).read()).toEqual({
      values: { m: [] },
      valid: false,
      errors: { m: "Choose at least one" },
    });
  });

  it("counts the choices against the limits", () => {
    const { controls, read } = mount([multi({ minItems: 2, maxItems: 2 })]);
    controls()[0].click();
    expect(read()).toEqual({ values: {}, valid: false, errors: { m: "Choose at least 2" } });
    controls()[1].click();
    expect(read()).toEqual({ values: { m: ["v0", "v1"] }, valid: true, errors: {} });
    controls()[2].click();
    expect(read()).toEqual({ values: {}, valid: false, errors: { m: "Choose at most 2" } });
  });
});

describe("schemaForm: 'Other' with free text", () => {
  it("adds a last card and, right after it, a text box that only CSS shows", () => {
    const { block, controls, otherText } = mount([select({ other: OTHER })]);
    expect(titles(block())).toEqual(["No answer", "Choice 0", "Choice 1", "Choice 2", "Other"]);
    const radio = controls().at(-1)!;
    const card = radio.closest("label")!;
    expect([radio.type, radio.name, radio.value, radio.hasAttribute("data-other")]).toEqual([
      "radio",
      "q:0:select:s",
      "",
      true,
    ]);
    expect(radio.required).toBe(false);
    expect(card.querySelector('[data-part="detail"]')?.textContent).toBe("Type your own answer");
    const box = otherText();
    expect(card.nextElementSibling).toBe(box);
    expect(box.parentElement).toBe(card.parentElement);
    // shown from the card's live state, so the two cannot fall out of step
    expect(tokens(card)).toContain("peer/other");
    expect(tokens(card)).toEqual([...CHOICE.root().split(" "), SCHEMA_FORM.otherCard]);
    expect(tokens(box)).toEqual(expect.arrayContaining(["hidden", "peer-has-checked/other:block"]));
    expect(tokens(box)).toEqual(inputClass({ class: SCHEMA_FORM.otherText }).split(" "));
    // the text box is outside the card's label: it is not part of the radio's name
    expect(card.contains(box)).toBe(false);
  });

  it("names the text box, sends it under the companion key, and puts no rule or lock on it", () => {
    const box = mount([select({ other: OTHER, required: true })]).otherText();
    expect(box.type).toBe("text");
    // its name is the group's with a word added: the companion key is where its text is sent, never a bare name
    expect([box.id, box.name]).toEqual(["q-0-other-text", "q:0:select:s:other"]);
    expect(box.getAttribute("aria-label")).toBe("Other: Branch");
    for (const attribute of ["disabled", "required", "minlength", "maxlength", "pattern", "data-field"])
      expect(box.hasAttribute(attribute)).toBe(false);
    // the Other radio is required like every radio of a required group; a checkbox never is
    expect(
      mount([select({ other: OTHER, required: true })])
        .controls()
        .map((radio) => radio.required),
    ).toEqual([true, true, true, true]);
    const boxes = mount([multi({ other: OTHER, required: true })]).controls();
    expect(boxes.map((b) => b.required)).toEqual([false, false, false, false]);
    // the words are the agent's own (the companion field's title), not ours
    const renamed = mount([select({ other: { key: "s_custom", label: "Something else" } })]);
    expect(titles(renamed.block()).at(-1)).toBe("Something else");
    expect(renamed.otherText().getAttribute("aria-label")).toBe("Something else: Branch");
    expect(renamed.controls().at(-1)!.closest("label")!.querySelector('[data-part="detail"]')).toBeNull();
  });

  it("sends only the typed answer when Other is the single choice", () => {
    const { controls, otherText, read } = mount([select({ other: OTHER })]);
    controls().at(-1)!.click();
    type(otherText(), "release/2.0");
    expect(read()).toEqual({ values: { s_custom: "release/2.0" }, valid: true, errors: {} });
  });

  it("ignores typed text when Other is not the choice", () => {
    const { controls, otherText, read } = mount([select({ other: OTHER })]);
    type(otherText(), "left over");
    expect(read()).toEqual({ values: {}, valid: true, errors: {} });
    controls()[1].click();
    expect(read().values).toEqual({ s: "v0" });
  });

  it("asks for the text when Other is chosen and left empty, on the field", () => {
    const { controls, otherText, read } = mount([select({ other: OTHER })]);
    controls().at(-1)!.click();
    type(otherText(), "  ");
    expect(read()).toEqual({
      values: {},
      valid: false,
      errors: { s: "Type your own answer, or choose something else" },
    });
  });

  it("sends the picks and the typed answer of a multiple choice", () => {
    const other = { ...OTHER, key: "m_custom" };
    const { block, controls, otherText, read } = mount([multi({ other, minItems: 2 })]);
    expect(titles(block())).toEqual(["Choice 0", "Choice 1", "Choice 2", "Other"]);
    const boxes = controls();
    expect(boxes.at(-1)!.type).toBe("checkbox");
    expect(otherText().getAttribute("aria-label")).toBe("Other: Checks");
    boxes[0].click();
    boxes[2].click();
    boxes[3].click();
    type(otherText(), "lint");
    expect(read()).toEqual({ values: { m: ["v0", "v2"], m_custom: "lint" }, valid: true, errors: {} });
    // Other alone: an empty list of picks, and it counts as one choice
    boxes[0].click();
    boxes[2].click();
    expect(read()).toEqual({ values: {}, valid: false, errors: { m: "Choose at least 2" } });
    boxes[1].click();
    expect(read().values).toEqual({ m: ["v1"], m_custom: "lint" });
  });

  it("never sends the Other card's own value as a pick", () => {
    const { controls, read } = mount([multi({ other: { ...OTHER, key: "m_custom" } })]);
    controls().at(-1)!.click();
    expect(read()).toEqual({
      values: {},
      valid: false,
      errors: { m: "Type your own answer, or choose something else" },
    });
  });
});

describe("schemaForm: a field that cannot be shown", () => {
  it("is a flat callout that says why and announces nothing", () => {
    const { block, controls, read } = mount([unsupported()]);
    const callout = block().firstElementChild!;
    expect(callout.hasAttribute("role")).toBe(false);
    expect(callout.querySelector('[data-part="title"]')?.textContent).toBe("Idle: This field cannot be shown here");
    expect(callout.querySelector('[data-part="detail"]')?.textContent).toBe(
      'Attachment: Fields of type "object" cannot be shown here.',
    );
    expect(tokens(callout)).not.toContain("shadow-plate");
    expect(controls()).toEqual([]);
    expect(read()).toEqual({ values: {}, valid: true, errors: {} });
  });

  it("blocks the form when it is required", () => {
    const fields = [unsupported({ required: true }), text({ default: "x" })];
    const { block, read } = mount(fields);
    expect(tokens(block().firstElementChild)).toContain("border-warn");
    expect(block().querySelector('[data-part="title"]')?.textContent).toBe("Blocked: This field cannot be shown here");
    const result = read();
    expect(result).toEqual({
      values: { t: "x" },
      valid: false,
      errors: { u: "This question cannot be answered here" },
    });
    // the reason shows under the callout once the form was tried
    const shown = mount(fields, { errors: result.errors });
    expect(shown.block().querySelector('[data-part="error"]')?.textContent).toBe(
      "This question cannot be answered here",
    );
  });

  it("draws what schemaFields makes of an unknown property type", () => {
    const fields = schemaFields({ properties: { where: { type: "object", title: "Where" } }, required: ["where"] });
    const { block } = mount(fields);
    expect(block().querySelector('[data-part="detail"]')?.textContent).toBe(
      'Where: Fields of type "object" cannot be shown here.',
    );
  });
});

describe("schemaForm: errors", () => {
  it("draws an error under its field and ties it to the control, next to the hint", () => {
    const fields = [text({ detail: "As on the invoice", required: true }), number({ key: "n" })];
    const { block, control } = mount(fields, { errors: { t: "Enter an answer" } });
    const error = block(0).querySelector('[data-part="error"]')!;
    expect(error.localName).toBe("p");
    expect(error.id).toBe("q-0-error");
    expect(error.textContent).toBe("Enter an answer");
    expect(tokens(error)).toEqual(FIELD.error.split(" "));
    // focus goes to the control, which reads the error as its description: an alert would say it twice
    expect(error.hasAttribute("role")).toBe(false);
    expect(control(0).getAttribute("aria-invalid")).toBe("true");
    expect(tokens(control(0))).toEqual(inputClass({ invalid: true }).split(" "));
    expect(described(control(0))).toEqual(["As on the invoice", "Enter an answer"]);
    // the hint stays: it is often what explains the error
    expect(block(0).querySelector('[data-part="hint"]')?.textContent).toBe("As on the invoice");
    expect([...block(0).children].map((c) => c.getAttribute("data-part"))).toEqual(["label", null, "hint", "error"]);
    // a field without an error is untouched
    expect(control(1).hasAttribute("aria-invalid")).toBe(false);
    expect(control(1).hasAttribute("aria-describedby")).toBe(false);
    expect(block(1).querySelector('[data-part="error"]')).toBeNull();
  });

  it.each([
    ["a text area", text({ maxLength: 500 }), textareaClass({ autosize: true, invalid: true })],
    ["a number", number({ key: "t" }), inputClass({ invalid: true })],
    ["a native select", select({ key: "t", options: choices(7) }), SELECT.select({ invalid: true })],
  ])("marks %s as invalid", (_, field, classes) => {
    const { control } = mount([field], { errors: { t: "Wrong" } });
    expect(control().getAttribute("aria-invalid")).toBe("true");
    expect(tokens(control())).toEqual(classes.split(" "));
    expect(described(control())).toEqual(["Wrong"]);
  });

  it("describes a group's error on its fieldset, not on a radio", () => {
    const fields = [select({ required: true, detail: "One of these", other: OTHER })];
    const { block, controls, otherText } = mount(fields, { errors: { s: "Choose one" } });
    const error = block().querySelector('[data-part="error"]')!;
    expect(error.id).toBe("q-0-error");
    expect(tokens(error)).toEqual(FIELDSET.error.split(" "));
    expect(error.hasAttribute("role")).toBe(false);
    expect(described(block())).toEqual(["One of these", "Choose one"]);
    expect(block().hasAttribute("aria-invalid")).toBe(false);
    expect(block().hasAttribute("data-invalid")).toBe(true);
    expect(controls().some((radio) => radio.hasAttribute("aria-invalid"))).toBe(false);
    // the Other text box is where focus goes when it is the problem: it reads the error too
    expect(described(otherText())).toEqual(["Choose one"]);
    const clean = mount(fields);
    expect(clean.block().hasAttribute("data-invalid")).toBe(false);
    expect(clean.otherText().hasAttribute("aria-describedby")).toBe(false);
  });

  it("describes a switch with its error", () => {
    const { block, control } = mount([boolean()], { errors: { b: "Ask an admin first" } });
    expect(block().querySelector('[data-part="error"]')?.textContent).toBe("Ask an admin first");
    expect(described(control())).toEqual(["Ask an admin first"]);
  });

  it("only draws errors that are its fields' own: nothing inherited, nothing that is not text", () => {
    const fields = [text({ key: "constructor" }), text({ key: "toString" }), text({ key: "__proto__" }), text()];
    const errors = { t: "" } as Record<string, string>;
    const html = toHtml(schemaForm({ fields, idPrefix: "q", errors }));
    expect(html).not.toMatch(/data-part="error"|aria-invalid/);
    const odd = { t: 5, constructor: null } as unknown as Record<string, string>;
    expect(toHtml(schemaForm({ fields, idPrefix: "q", errors: odd }))).not.toMatch(/data-part="error"|aria-invalid/);
    const inherited = Object.create({ t: "From a prototype" }) as Record<string, string>;
    expect(toHtml(schemaForm({ fields, idPrefix: "q", errors: inherited }))).not.toMatch(
      /data-part="error"|aria-invalid/,
    );
  });

  it("round-trips: what readSchemaForm reports is what schemaForm draws", () => {
    const fields = [
      text({ required: true }),
      number({ integer: true, min: 1, default: 0 }),
      select({ required: true }),
      multi({ required: true }),
    ];
    const first = mount(fields);
    const { errors, valid } = first.read();
    expect(valid).toBe(false);
    expect(errors).toEqual({
      t: "Enter an answer",
      n: "Enter 1 or more",
      s: "Choose one",
      m: "Choose at least one",
    });
    const { all } = mount(fields, { errors });
    expect(all('[data-part="error"]').map((p) => p.textContent)).toEqual(Object.values(errors));
  });
});

describe("schemaForm: disabled, and the one-field form", () => {
  it("disables every control, natively", () => {
    const fields = [text(), text({ key: "long", maxLength: 500 }), number(), boolean(), select({ other: OTHER })];
    const { form, all, read } = mount([...fields, select({ key: "big", options: choices(8) }), multi()], {
      disabled: true,
    });
    const controls = all<HTMLInputElement>("input, textarea, select");
    expect(controls.length).toBeGreaterThan(12);
    expect(controls.every((control) => control.matches(":disabled"))).toBe(true);
    expect(all<HTMLFieldSetElement>("fieldset").every((fieldset) => fieldset.disabled)).toBe(true);
    // what a locked form holds can still be read (the answer that was sent)
    expect(read().values).toEqual({ b: false });
    expect(
      mount(fields)
        .all("input, textarea, select")
        .some((control) => control.matches(":disabled")),
    ).toBe(false);
    expect(form.querySelector("[disabled]")).not.toBeNull();
  });

  it("names the control of a lone untitled field with the question, for screen readers only", () => {
    const untitled = schemaFields({ properties: { branch_name: { type: "string" } } });
    expect(untitled[0].label).toBe("branch_name");
    const { block, control } = mount(untitled, { label: "Which branch should I use?" });
    const label = block().querySelector("label")!;
    expect(label.textContent).toBe("Which branch should I use?");
    expect(tokens(label)).toContain("sr-only");
    expect(control().labels?.[0]).toBe(label);
    // the same for a group, and for the name of its Other box
    const group = mount([select({ key: "pick", label: "pick", other: OTHER, required: true })], {
      label: "Which one?",
    });
    const legend = group.block().querySelector("legend")!;
    expect(legend.textContent).toBe("Which one?* required");
    expect(tokens(legend)).toContain("sr-only");
    expect(group.otherText().getAttribute("aria-label")).toBe("Other: Which one?");
    // a switch keeps its text: there is nothing else to press
    const toggle = mount([boolean({ key: "ok", label: "ok" })], { label: "Send a report?" });
    expect(toggle.control().closest("label")?.textContent).toBe("Send a report?");
    expect(tokens(toggle.control().closest("label"))).not.toContain("sr-only");
  });

  it("never leaves a control without a name: a field with no words is called 'Answer', or stands for the question", () => {
    // a property called "" with no title is legal in a schema, and its label is then empty
    const nameless: SchemaField[] = [
      ...schemaFields({ properties: { "": { type: "string" }, " ": { type: "string", enum: ["a", "b"] } } }),
      boolean({ label: " " }),
    ];
    expect(nameless.map((field) => field.label.trim())).toEqual(["", "", ""]);
    const view = mount(nameless);
    expect(view.control(0).labels?.[0].textContent).toBe("Answer");
    expect(view.block(1).querySelector("legend")?.textContent).toBe("Answer");
    expect(view.control(2).closest("label")?.textContent).toBe("Answer");
    expect(view.all("label, legend").every((el) => el.textContent!.trim() !== "")).toBe(true);
    // alone, it is the question
    for (const field of [text({ key: "", label: "" }), text({ key: "branch", label: " " })]) {
      const alone = mount([field], { label: "Which branch?" });
      expect(alone.control().labels?.[0].textContent).toBe("Which branch?");
    }
    // a field that cannot be shown says why without an empty name in front
    const odd = mount([unsupported({ key: "", label: "" })]);
    expect(odd.block().querySelector('[data-part="detail"]')?.textContent).toBe(
      'Fields of type "object" cannot be shown here.',
    );
  });

  it("keeps a field's own title, and every key in a form of several fields", () => {
    const titled = mount([text()], { label: "The question" });
    expect(titled.block().querySelector("label")?.textContent).toBe("Title");
    expect(tokens(titled.block().querySelector("label"))).not.toContain("sr-only");
    const two = mount([text({ key: "a", label: "a" }), text({ key: "b", label: "b" })], { label: "The question" });
    expect(two.all("label").map((l) => l.textContent)).toEqual(["a", "b"]);
    expect(two.all("label").some((l) => tokens(l).includes("sr-only"))).toBe(false);
  });
});

describe("readSchemaForm", () => {
  it("reads one of every kind as the content an agent receives", () => {
    const fields = schemaFields({
      type: "object",
      properties: {
        name: { type: "string", title: "Name", minLength: 1 },
        email: { type: "string", format: "email" },
        retries: { type: "integer", minimum: 0, maximum: 5, default: 2 },
        ratio: { type: "number" },
        notify: { type: "boolean", default: true },
        strategy: {
          type: "string",
          oneOf: [
            { const: "merge", title: "Merge" },
            { const: "rebase", title: "Rebase" },
          ],
        },
        region: { type: "string", enum: ["a", "b", "c", "d", "e", "f", "g"], default: "c" },
        checks: { type: "array", items: { enum: ["lint", "test", "build"] }, default: ["test"] },
        notes: { type: "string", maxLength: 2000 },
        skipped: { type: "string" },
      },
      required: ["name", "strategy"],
    });
    const { controls, read } = mount(fields);
    /** The controls of the field with this key. */
    const named = <T extends HTMLElement = HTMLInputElement>(key: string) =>
      controls<T>(fields.findIndex((field) => field.key === key));
    type(named("name")[0], "Ada");
    type(named("email")[0], " ada@example.com ");
    type(named("ratio")[0], "0.25");
    named("strategy")[1].click();
    named("checks")[0].click();
    type(named<HTMLTextAreaElement>("notes")[0], "Two\nlines");
    const result = read();
    expect(result).toEqual({
      values: {
        name: "Ada",
        email: "ada@example.com",
        retries: 2,
        ratio: 0.25,
        notify: true,
        strategy: "rebase",
        region: "c",
        checks: ["lint", "test"],
        notes: "Two\nlines",
      },
      valid: true,
      errors: {},
    });
    // keys come out in the schema's order, and it is plain JSON
    expect(Object.keys(result.values)).toEqual([
      "name",
      "email",
      "retries",
      "ratio",
      "notify",
      "strategy",
      "region",
      "checks",
      "notes",
    ]);
    expect(JSON.parse(JSON.stringify(result.values))).toEqual(result.values);
  });

  it("changes nothing in the page: no attribute, no class, no validity of its own", () => {
    const { form, read } = mount([text({ required: true }), select({ required: true }), multi({ required: true })]);
    const before = form.innerHTML;
    const mutations: MutationRecord[] = [];
    const observer = new MutationObserver((records) => mutations.push(...records));
    observer.observe(form, { subtree: true, childList: true, attributes: true, characterData: true });
    expect(read().valid).toBe(false);
    mutations.push(...observer.takeRecords());
    observer.disconnect();
    expect(mutations).toEqual([]);
    expect(form.innerHTML).toBe(before);
    expect(form.querySelector("[aria-invalid]")).toBeNull();
    expect([...form.elements].every((el) => (el as HTMLInputElement).validity.customError === false)).toBe(true);
  });

  it("clears a custom validity someone set on a control, so a form that validates natively is not stuck on it", () => {
    const { control, otherText, read } = mount([select({ other: OTHER })]);
    control().setCustomValidity("Choose at least 2");
    otherText().setCustomValidity("Enter your answer");
    expect(control().validity.customError).toBe(true);
    read();
    expect(control().validity.customError).toBe(false);
    expect(otherText().validity.customError).toBe(false);
  });

  it("finds controls by field number, so no key an agent picks can break it", () => {
    const keys = ["__proto__", "constructor", "length", "toString", "hasOwnProperty", 'a"b]\\', " ", "", "<img>", "0"];
    const fields: SchemaField[] = keys.map((key, i) =>
      i % 2 === 0 ? text({ key, label: `Field ${i}`, required: true }) : multi({ key, label: `Field ${i}` }),
    );
    const { form, all, control, controls, read } = mount(fields);
    // the key is never part of an id, and never a name by itself
    expect(all("[data-field]").map((el) => el.getAttribute("name"))).toEqual(
      keys.flatMap((key, i) => (i % 2 === 0 ? [`q:0:text:${key}`] : Array(3).fill(`q:0:multiselect:${key}`))),
    );
    expect(all("[id]").every((el) => /^q-\d+(-\d+)?$/.test(el.id))).toBe(true);
    expect(form.querySelector("img")).toBeNull();
    const empty = read();
    expect(empty.valid).toBe(false);
    expect(Object.keys(empty.errors)).toEqual(keys.filter((_, i) => i % 2 === 0));
    expect(Object.hasOwn(empty.errors, "__proto__")).toBe(true);
    expect(Object.getPrototypeOf(empty.errors)).toBe(Object.prototype);
    keys.forEach((_, i) => (i % 2 === 0 ? type(control(i), `answer ${i}`) : controls(i)[1].click()));
    const result = read();
    expect(result.valid).toBe(true);
    for (const [i, key] of keys.entries()) {
      expect(Object.hasOwn(result.values, key)).toBe(true);
      expect(result.values[key]).toEqual(i % 2 === 0 ? `answer ${i}` : ["v1"]);
    }
    // the answer is still a plain object: nothing was assigned to its prototype
    expect(Object.getPrototypeOf(result.values)).toBe(Object.prototype);
    expect(JSON.parse(JSON.stringify(result.values))["__proto__"]).toBe("answer 0");
    // and its errors draw under the right fields
    const shown = mount(fields, { errors: empty.errors });
    expect(shown.all('[data-part="error"]')).toHaveLength(5);
    expect(shown.control(0).getAttribute("aria-invalid")).toBe("true");
  });

  it("reads a form of thirty fields, each under its own id", () => {
    const makers = [
      (key: string) => text({ key, label: key, default: `text ${key}` }),
      (key: string) => number({ key, label: key, default: 7 }),
      (key: string) => boolean({ key, label: key, default: true }),
      (key: string) => select({ key, label: key, default: "v1" }),
      (key: string) => multi({ key, label: key, default: ["v0", "v2"] }),
      (key: string) => select({ key, label: key, options: choices(10), default: "v9" }),
    ];
    const fields = Array.from({ length: 30 }, (_, i) => makers[i % makers.length](`field_${i}`));
    const { root, all, control, read } = mount(fields);
    expect(root.children).toHaveLength(30);
    const ids = all("[id]").map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(all("[data-field]").map((el) => el.dataset.field)).size).toBe(30);
    const result = read();
    expect(result.valid).toBe(true);
    expect(Object.keys(result.values)).toEqual(fields.map((f) => f.key));
    expect(result.values.field_0).toBe("text field_0");
    expect(result.values.field_25).toBe(7);
    expect(result.values.field_26).toBe(true);
    expect(result.values.field_27).toBe("v1");
    expect(result.values.field_28).toEqual(["v0", "v2"]);
    expect(result.values.field_29).toBe("v9");
    // a change to one field changes one value
    type(control(24), "changed");
    expect(read().values).toEqual({ ...result.values, field_24: "changed" });
  });

  it("reads a field whose control is missing as empty", () => {
    const fields = [text({ required: true }), boolean(), multi({ required: true })];
    const form = document.body.appendChild(document.createElement("form"));
    expect(readSchemaForm(form, fields)).toEqual({
      values: { b: false, m: [] },
      valid: false,
      errors: { t: "Enter an answer", m: "Choose at least one" },
    });
  });

  it("reads from any element that holds the controls, not only a form", () => {
    const { root } = mount([text({ default: "x" })]);
    expect(readSchemaForm(root, [text()]).values).toEqual({ t: "x" });
  });
});

describe("firstInvalid", () => {
  const fields = [
    text(),
    number({ required: true }),
    select({ required: true, other: OTHER }),
    multi({ required: true, other: { ...OTHER, key: "m_custom" } }),
    unsupported({ required: true }),
  ];

  it("is the first control, in the page's order, of a field with an error", () => {
    const { form, control, read } = mount(fields);
    const { errors } = read();
    expect(Object.keys(errors)).toEqual(["n", "s", "m", "u"]);
    expect(firstInvalid(form, fields, errors)).toBe(control(1));
    // whatever order the errors object is in
    expect(firstInvalid(form, fields, { m: "x", s: "y" })).toBe(control(2));
    expect(firstInvalid(form, fields, { m: "x" })).toBe(control(3));
  });

  it("is null when nothing is wrong, or when what is wrong has no control", () => {
    const { form } = mount(fields);
    expect(firstInvalid(form, fields, {})).toBeNull();
    expect(firstInvalid(form, fields, { u: "This question cannot be answered here" })).toBeNull();
    expect(firstInvalid(form, fields, { nowhere: "?" })).toBeNull();
    // inherited names are not errors
    expect(firstInvalid(mount([text({ key: "constructor" })]).form, [text({ key: "constructor" })], {})).toBeNull();
    // and neither is anything schemaForm would not draw: an entry cleared to nothing, or one that is not text
    const cleared = { t: "", n: undefined, s: null, m: 5 } as unknown as Record<string, string>;
    expect(firstInvalid(form, fields, cleared)).toBeNull();
    expect(mount(fields, { errors: cleared }).all('[data-part="error"]')).toHaveLength(0);
  });

  it("is the Other text box when Other is chosen and empty", () => {
    const { form, controls, otherText, read } = mount(fields);
    type(controls(1)[0], "1");
    controls(2).at(-1)!.click();
    expect(read().errors.s).toBe("Type your own answer, or choose something else");
    expect(firstInvalid(form, fields, read().errors)).toBe(otherText(2));
    // with text in it, Other is not what is wrong: the group's chosen radio takes focus
    type(otherText(2), "mine");
    expect(firstInvalid(form, fields, { s: "Wrong" })).toBe(controls(2).at(-1));
    // a multiple choice: the first box (wherever the ticks are), unless its Other is the empty one
    expect(firstInvalid(form, fields, { m: "Choose at least one" })).toBe(controls(3)[0]);
    controls(3)[1].click();
    expect(firstInvalid(form, fields, { m: "Choose at least 2" })).toBe(controls(3)[0]);
    controls(3).at(-1)!.click();
    expect(firstInvalid(form, fields, { m: "x" })).toBe(otherText(3));
  });

  it("is the chosen radio of a group, which is where Tab would land", () => {
    const one = [select({ required: true })];
    const { form, controls } = mount(one);
    expect(firstInvalid(form, one, { s: "x" })).toBe(controls()[0]);
    controls()[2].click();
    expect(firstInvalid(form, one, { s: "x" })).toBe(controls()[2]);
  });

  it("skips a field that cannot take focus", () => {
    const two = [text({ required: true }), number({ required: true })];
    const { form, control } = mount(two);
    control(0).disabled = true;
    expect(firstInvalid(form, two, { t: "x", n: "y" })).toBe(control(1));
    expect(firstInvalid(mount([text()], { disabled: true }).form, [text()], { t: "x" })).toBeNull();
    // a field whose controls are not in the page (yet) is passed over, not an error of its own
    expect(firstInvalid(form, [...two, text({ key: "later" })], { later: "x" })).toBeNull();
  });

  it("can be focused: the element it returns is the live control", () => {
    const { form, read } = mount(fields);
    const target = firstInvalid(form, fields, read().errors)!;
    target.focus();
    expect(document.activeElement).toBe(target);
    expect(target.getAttribute("data-field")).toBe("1");
  });

  it("goes by the fields, not by anything in the page: keys that are empty, repeated or a form's own words", () => {
    const odd = [
      text({ key: "ok" }),
      text({ key: "" }),
      select({ key: "parentNode", required: true }),
      text({ key: "" }),
    ];
    const { form, control, controls } = mount(odd);
    expect(firstInvalid(form, odd, { "": "x" })).toBe(control(1));
    expect(firstInvalid(form, odd, { parentNode: "x" })).toBe(controls(2)[0]);
    expect(firstInvalid(form, odd, { parentNode: "x", "": "x" })).toBe(control(1));
  });
});

describe("schemaFieldAt", () => {
  it("names the field a control answers, from an event's target", () => {
    const fields = [text(), select({ other: OTHER }), multi()];
    const { form, control, controls, otherText } = mount(fields);
    const seen: (string | undefined)[] = [];
    form.addEventListener("input", (e) => seen.push(schemaFieldAt(e.target, fields)?.key));
    form.addEventListener("change", (e) => seen.push(schemaFieldAt(e.target, fields)?.key));
    type(control(0), "a");
    type(otherText(1), "b");
    controls(2)[1].dispatchEvent(new Event("change", { bubbles: true }));
    expect(seen).toEqual(["t", "s", "m"]);
  });

  it("is undefined for anything else", () => {
    const fields = [text()];
    const { form, block } = mount(fields);
    expect(schemaFieldAt(null, fields)).toBeUndefined();
    expect(schemaFieldAt(form, fields)).toBeUndefined();
    expect(schemaFieldAt(block().querySelector("label"), fields)).toBeUndefined();
    expect(schemaFieldAt(window, fields)).toBeUndefined();
    const stray = document.createElement("input");
    for (const value of ["7", "-1", "1.5", "", "__proto__", "length"]) {
      stray.setAttribute("data-field", value);
      expect(schemaFieldAt(stray, fields)).toBeUndefined();
    }
  });
});
