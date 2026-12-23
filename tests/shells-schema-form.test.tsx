// @vitest-environment jsdom
// The schema form mounted in both shells: it is the markup of the core view, it is indistinguishable from a form
// written by hand with the form components, and what a reader typed or chose survives every re-render.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import type {
  BooleanField,
  MultiselectField,
  NumberField,
  SchemaChoice,
  SchemaField,
  SelectField,
  TextField,
  UnsupportedField,
} from "../src/core/ui/schema-fields";
import { firstInvalid, readSchemaForm, schemaForm } from "../src/core/ui/schema-form";
import { toHtml } from "../src/core/vnode";
import { Callout } from "../src/react/callout";
import { Choice } from "../src/react/choice";
import { Field } from "../src/react/field";
import { Fieldset } from "../src/react/fieldset";
import { Input } from "../src/react/input";
import { SchemaForm, type SchemaFormProps } from "../src/react/schema-form";
import { Select } from "../src/react/select";
import { Switch } from "../src/react/switch";
import { Textarea } from "../src/react/textarea";
import SchemaFormHost from "./fixtures/SchemaFormHost.svelte";
import SchemaFormParity from "./fixtures/SchemaFormParity.svelte";
import { reactive } from "./fixtures/props.svelte";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SHELLS = ["react", "svelte"] as const;
type Shell = (typeof SHELLS)[number];
/** The props both shells take, spelled the core's way (`class`). */
type Props = Omit<SchemaFormProps, "className"> & { class?: string };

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
  // neither framework has anything to say about the controls a schema form hands it: checked for every test here
  const said = [...errors.mock.calls, ...warnings.mock.calls].map((call) => String(call[0]).slice(0, 200));
  errors.mockRestore();
  warnings.mockRestore();
  expect(said).toEqual([]);
});

const host = () => document.body.appendChild(document.createElement("div"));

function react<P extends object>(view: (props: P) => ReactNode, initial: P) {
  const el = host();
  let props = initial;
  let root!: Root;
  act(() => {
    root = createRoot(el);
    root.render(view(props));
  });
  cleanups.push(() => act(() => root.unmount()));
  const set = (next: Partial<P>) => {
    props = { ...props, ...next };
    act(() => root.render(view(props)));
  };
  return { el, set };
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function svelte<P extends object>(component: any, initial: P) {
  const el = host();
  const props = reactive(initial);
  const instance = mount(component, { target: el, props });
  flushSync();
  cleanups.push(() => unmount(instance));
  const set = (next: Partial<P>) => {
    Object.assign(props, next);
    flushSync();
  };
  return { el, set };
}

/** A schema form inside a `<form novalidate>` with a submit button, in one shell. `set` re-renders it as a parent would. */
function show(shell: Shell, initial: Props) {
  const mounted =
    shell === "react"
      ? react(
          ({ class: className, ...props }: Props) => (
            <form noValidate>
              <SchemaForm className={className} {...props} />
              <button type="submit">Send answer</button>
            </form>
          ),
          initial,
        )
      : svelte(SchemaFormHost, initial);
  const form = mounted.el.querySelector("form")!;
  const all = <T extends HTMLElement = HTMLInputElement>(selector: string) => [...form.querySelectorAll<T>(selector)];
  let fields = initial.fields;
  return {
    ...mounted,
    set: (next: Partial<Props>) => {
      if (next.fields) fields = next.fields;
      mounted.set(next);
    },
    form,
    root: form.querySelector<HTMLElement>("[data-schema-form]")!,
    all,
    /** The controls that answer under this key, found as the reader does (by field number): a field's, or the text box of its "Other". */
    named: <T extends HTMLElement = HTMLInputElement>(key: string) =>
      fields.flatMap((field, n) =>
        field.key === key
          ? all<T>(`[data-field="${n}"]`)
          : "other" in field && field.other?.key === key
            ? all<T>(`[data-field-other="${n}"]`)
            : [],
      ),
    submit: () => {
      act(() => form.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
      flushSync();
    },
  };
}

function type(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
}
function pick(el: HTMLSelectElement, value: string) {
  el.value = value;
  el.dispatchEvent(new Event("change", { bubbles: true }));
}
const click = (el: HTMLElement) => {
  act(() => el.click());
  flushSync();
};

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
  reason: "No.",
  ...extra,
});

/** One of every control, with defaults. A new array of new objects on every call, as a parent re-deriving it would hand over. */
const everything = (): SchemaField[] => [
  text({ default: "draft", detail: "Shown in the list", required: true, minLength: 2, maxLength: 40 }),
  text({ key: "notes", label: "Notes", maxLength: 500, default: "first line\nsecond line" }),
  number({ integer: true, min: 0, max: 10, default: 3 }),
  boolean({ default: true }),
  select({ default: "v1", other: { key: "s_custom", label: "Other", detail: "Type your own answer" } }),
  select({ key: "region", label: "Region", options: choices(8), default: "v2" }),
  multi({ default: ["v0", "v2"], other: { key: "m_custom", label: "Other" } }),
  unsupported(),
];
const DEFAULTS = {
  t: "draft",
  notes: "first line\nsecond line",
  n: 3,
  b: true,
  s: "v1",
  region: "v2",
  m: ["v0", "v2"],
};

/* ── the shells draw the core view ─────────────────────────────────────────── */

/**
 * Everything the DOM holds about an element: its tag, every attribute, its own text, its children. `xmlns` is left
 * out (a string of HTML has to say it; an element made in the SVG namespace does not), and so are the empty text
 * nodes a framework keeps as markers.
 */
const facts = (el: Element): unknown => ({
  tag: el.localName,
  svg: el.namespaceURI === "http://www.w3.org/2000/svg",
  attrs: Object.fromEntries(
    [...el.attributes]
      .filter((a) => a.name !== "xmlns")
      .map((a) => [a.name, a.value])
      .sort(([a], [b]) => a.localeCompare(b)),
  ),
  text: [...el.childNodes]
    .filter((n) => n.nodeType === 3)
    .map((n) => n.textContent)
    .join(""),
  children: [...el.children].map(facts),
});
const parsed = (html: string) => {
  const el = document.createElement("div");
  el.innerHTML = html;
  return el.firstElementChild!;
};

describe.each(SHELLS)("%s SchemaForm", (shell) => {
  it("draws exactly the markup of the core view, attribute for attribute", () => {
    const props = { fields: everything(), idPrefix: "q", errors: { t: "Enter an answer", s: "Choose one" } };
    const { root } = show(shell, props);
    expect(facts(root)).toEqual(facts(parsed(toHtml(schemaForm(props)))));
    // and the live state is the defaults the view wrote
    expect(readSchemaForm(root, props.fields).values).toEqual(DEFAULTS);
  });

  it("passes `class`, `disabled` and `label` through to the view", () => {
    const fields = [text({ key: "branch", label: "branch" }), select({ required: true })];
    const view = show(shell, { fields, idPrefix: "q", class: "max-w-md gap-6" });
    expect(view.root.className.split(" ")).toEqual(expect.arrayContaining(["max-w-md", "gap-6"]));
    expect(view.root.className.split(" ")).not.toContain("gap-4");
    const input = view.named("branch")[0];
    expect(input.disabled).toBe(false);
    view.set({ disabled: true });
    expect(view.named("branch")[0]).toBe(input);
    expect(input.disabled).toBe(true);
    expect(view.all<HTMLFieldSetElement>("fieldset")[0].disabled).toBe(true);
    view.set({ disabled: false });
    expect(input.disabled).toBe(false);
    // `label` names a lone untitled field
    const single = show(shell, { fields: [text({ key: "branch", label: "branch" })], label: "Which branch?" });
    expect(single.named("branch")[0].labels?.[0].textContent).toBe("Which branch?");
  });

  it("makes its own ids when given no prefix: unique in the page, and labels still find their controls", () => {
    const a = show(shell, { fields: [text(), select({ options: choices(8) }), multi({ detail: "Any" })] });
    const b = show(shell, { fields: [text(), select({ options: choices(8) }), multi({ detail: "Any" })] });
    const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
    expect(ids.length).toBeGreaterThan(12);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => !/\s/.test(id) && id.length > 2)).toBe(true);
    for (const view of [a, b]) {
      const input = view.named("t")[0];
      expect(input.labels?.[0]).toBe(view.root.querySelector("label"));
      const fieldset = view.all("fieldset")[0];
      expect(document.getElementById(fieldset.getAttribute("aria-describedby")!)?.textContent).toBe("Any");
      expect(view.root.contains(document.getElementById(fieldset.getAttribute("aria-describedby")!))).toBe(true);
    }
    // a prefix that is given is used as it is
    expect(show(shell, { fields: [text()], idPrefix: "ask-7" }).named("t")[0].id).toBe("ask-7-0");
  });

  it("starts every control from its default and goes back to it on form.reset()", () => {
    const view = show(shell, { fields: everything(), idPrefix: "q" });
    const { form, named } = view;
    const read = () => readSchemaForm(form, everything()).values;
    expect(read()).toEqual(DEFAULTS);
    type(named("t")[0], "typed");
    type(named<HTMLTextAreaElement>("notes")[0], "rewritten");
    type(named("n")[0], "7");
    click(named("b")[0]);
    click(named("s")[1]); // "Choice 0"
    pick(named<HTMLSelectElement>("region")[0], "v6");
    click(named("m")[0]); // off
    click(named("m")[1]); // on
    expect(read()).toEqual({ t: "typed", notes: "rewritten", n: 7, b: false, s: "v0", region: "v6", m: ["v1", "v2"] });
    act(() => form.reset());
    flushSync();
    expect(read()).toEqual(DEFAULTS);
    // an optional radio group with no default goes back to "No answer"
    const optional = show(shell, { fields: [select()], idPrefix: "o" });
    click(optional.named("s")[2]);
    expect(readSchemaForm(optional.form, [select()]).values).toEqual({ s: "v1" });
    act(() => optional.form.reset());
    expect(optional.named("s")[0].checked).toBe(true);
    expect(readSchemaForm(optional.form, [select()]).values).toEqual({});
  });

  it("keeps what was typed and chosen through 20 re-renders with new field arrays and errors coming and going", () => {
    const view = show(shell, { fields: everything(), idPrefix: "q" });
    const { form, named } = view;
    const input = named("t")[0];
    const area = named<HTMLTextAreaElement>("notes")[0];
    const region = named<HTMLSelectElement>("region")[0];
    const other = named("s_custom")[0];
    type(area, "rewritten\nby hand");
    type(named("n")[0], "7");
    click(named("b")[0]);
    click(named("s").at(-1)!); // Other
    type(other, "release/2.0");
    pick(region, "v6");
    click(named("m")[0]);
    click(named("m")[1]);
    click(named("m").at(-1)!);
    type(named("m_custom")[0], "lint");
    input.focus();
    type(input, "typed by hand");
    input.setSelectionRange(2, 5);
    const controls = view.all<HTMLElement>("input, textarea, select");
    const answer = {
      t: "typed by hand",
      notes: "rewritten\nby hand",
      n: 7,
      b: false,
      s_custom: "release/2.0",
      region: "v6",
      m: ["v1", "v2"],
      m_custom: "lint",
    };
    expect(readSchemaForm(form, everything()).values).toEqual(answer);

    const wrong: (Record<string, string> | undefined)[] = [
      undefined,
      { t: "At least 2 characters" },
      {
        t: "At least 2 characters",
        s: "Choose one",
        m: "Choose at most 2",
        region: "Choose one",
        n: "Enter 10 or less",
      },
      {},
      { notes: "At most 500 characters", b: "Not now", u: "This question cannot be answered here" },
    ];
    for (let i = 0; i < 20; i++) {
      const errors = wrong[i % wrong.length];
      view.set({ fields: everything(), errors });
      // the errors of this render are on the page, and only those
      expect(view.all('[data-part="error"]').map((p) => p.textContent)).toEqual(
        everything().flatMap((f) => (errors && f.key in errors ? [errors[f.key]] : [])),
      );
      expect(input.getAttribute("aria-invalid")).toBe(errors && "t" in errors ? "true" : null);
      // every control is the node it was, holding what the reader gave it
      expect(view.all<HTMLElement>("input, textarea, select")).toEqual(controls);
      expect(view.all<HTMLElement>("input, textarea, select").every((el, n) => el === controls[n])).toBe(true);
      expect(document.activeElement).toBe(input);
      expect([input.selectionStart, input.selectionEnd]).toEqual([2, 5]);
      expect(readSchemaForm(form, everything()).values).toEqual(answer);
    }
  });

  it("keeps the control, its focus and its caret when an error or a hint appears next to it", () => {
    const view = show(shell, { fields: [text(), number()], idPrefix: "q" });
    const input = view.named("t")[0];
    const count = view.named("n")[0];
    input.focus();
    type(input, "x");
    input.setSelectionRange(1, 1);
    view.set({ errors: { t: "At least 2 characters" } });
    expect(view.named("t")[0]).toBe(input);
    expect(view.named("n")[0]).toBe(count);
    expect(document.activeElement).toBe(input);
    expect([input.value, input.selectionStart, input.selectionEnd]).toEqual(["x", 1, 1]);
    // the error is drawn and read with the control
    const error = view.root.querySelector('[data-part="error"]')!;
    expect(error.textContent).toBe("At least 2 characters");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe(error.id);
    // a hint arrives too (the agent's schema gained a description), before the error
    view.set({ fields: [text({ detail: "As on the invoice" }), number()] });
    expect(view.named("t")[0]).toBe(input);
    expect(document.activeElement).toBe(input);
    expect([input.value, input.selectionStart, input.selectionEnd]).toEqual(["x", 1, 1]);
    expect(view.root.querySelector('[data-part="error"]')).toBe(error);
    expect(input.getAttribute("aria-describedby")).toBe("q-0-hint q-0-error");
    // and both go again
    view.set({ fields: [text(), number()], errors: undefined });
    expect(view.named("t")[0]).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe("x");
    expect(view.root.querySelector('[data-part="error"], [data-part="hint"]')).toBeNull();
    expect(input.hasAttribute("aria-invalid")).toBe(false);
    expect(input.hasAttribute("aria-describedby")).toBe(false);
  });

  it("does not touch the page at all when it is drawn again with the same content", () => {
    const view = show(shell, { fields: everything(), idPrefix: "q", errors: { t: "Wrong" } });
    const input = view.named("t")[0];
    input.focus();
    type(input, "ｎｉ");
    // an input method is composing: any write to an attribute or a node would end the composition
    input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    const seen = new MutationObserver(() => {});
    seen.observe(view.form, { attributes: true, childList: true, characterData: true, subtree: true });
    for (let i = 0; i < 5; i++) view.set({ fields: everything(), errors: { t: "Wrong" } });
    expect(seen.takeRecords()).toEqual([]);
    seen.disconnect();
    expect(input.value).toBe("ｎｉ");
  });

  it("keeps what was typed with its field: another question's field starts from its own default", () => {
    // the same component is handed the next question's fields: nothing of the last answer may be sent as this one's
    const confirm = [text({ key: "confirm", label: "Type DELETE to confirm", required: true })];
    const branch = [text({ key: "branch", label: "Branch", required: true, default: "main" })];
    const view = show(shell, { fields: confirm, idPrefix: "q" });
    const first = view.named("confirm")[0];
    type(first, "DELETE");
    view.set({ fields: branch });
    expect(view.named("branch")[0]).not.toBe(first);
    expect(view.named("branch")[0].value).toBe("main");
    expect(readSchemaForm(view.form, branch).values).toEqual({ branch: "main" });
    // a field of another kind under the same key is another control too
    view.set({ fields: [number({ key: "branch", label: "Branch" })] });
    expect(view.named("branch")[0].value).toBe("");
    expect(readSchemaForm(view.form, [number({ key: "branch" })]).values).toEqual({});
  });

  it("starts over under another idPrefix: agents reuse keys from one question to the next", () => {
    // every question of the Claude adapter calls its fields question_0, question_1 …
    const first = [
      text({ key: "question_1", label: "Why?" }),
      select({ key: "question_0", label: "Delete the branch?", options: choices(2) }),
    ];
    const second = [
      text({ key: "question_1", label: "Anything to add?" }),
      select({ key: "question_0", label: "Force-push to main?", options: choices(2), default: "v1" }),
    ];
    const view = show(shell, { fields: first, idPrefix: "q1" });
    type(view.named("question_1")[0], "it is merged");
    click(view.named("question_0")[1]);
    expect(readSchemaForm(view.form, first).values).toEqual({ question_1: "it is merged", question_0: "v0" });
    view.set({ fields: second, idPrefix: "q2" });
    expect(readSchemaForm(view.form, second).values).toEqual({ question_0: "v1" });
    expect(view.named("question_1")[0].id).toBe("q2-0");
  });

  it("moves a control with its field when fields are added, removed or put in another order", () => {
    const name = () => text({ key: "name", label: "Name" });
    const mail = () => text({ key: "mail", label: "Mail", format: "email" });
    const pick = () => select({ key: "pick" });
    const view = show(shell, { fields: [name(), pick()], idPrefix: "q" });
    const input = view.named("name")[0];
    input.focus();
    type(input, "Ada");
    click(view.named("pick")[2]);
    const radios = view.named("pick");
    // a field arrives in front: every number changes, nothing the reader did moves to another field
    view.set({ fields: [mail(), name(), pick()] });
    expect(view.named("name")[0]).toBe(input);
    expect(document.activeElement).toBe(input);
    expect([input.id, input.name, input.dataset.field]).toEqual(["q-1", "q:0:text:name", "1"]);
    expect(input.labels?.[0].textContent).toBe("Name");
    expect(view.named("mail")[0].value).toBe("");
    expect(view.named("pick")).toEqual(radios);
    expect(radios.every((radio) => radio.name === "q:0:select:pick")).toBe(true);
    expect(readSchemaForm(view.form, [mail(), name(), pick()]).values).toEqual({ name: "Ada", pick: "v1" });
    // another order, then one taken away
    view.set({ fields: [pick(), name(), mail()] });
    expect(view.named("name")[0]).toBe(input);
    expect(readSchemaForm(view.form, [pick(), name(), mail()]).values).toEqual({ name: "Ada", pick: "v1" });
    view.set({ fields: [pick()] });
    expect(readSchemaForm(view.form, [pick()]).values).toEqual({ pick: "v1" });
    // and what comes back is new: it does not remember
    view.set({ fields: [name(), pick()] });
    expect(readSchemaForm(view.form, [name(), pick()]).values).toEqual({ pick: "v1" });
  });

  it("keeps every group's choice when the fields around it move", () => {
    // A radio that takes the name of another group clears that group's choice, even for an instant during an
    // update: a group's name must not depend on where its field stands.
    const groups = () => [select({ key: "a" }), select({ key: "b" }), select({ key: "c", required: true })];
    const view = show(shell, { fields: groups(), idPrefix: "q" });
    click(view.named("a")[1]);
    click(view.named("b")[2]);
    click(view.named("c")[2]);
    const names = ["a", "b", "c"].map((key) => view.named(key)[0].name);
    const answer = { a: "v0", b: "v1", c: "v2" };
    expect(readSchemaForm(view.form, groups()).values).toEqual(answer);
    for (const fields of [
      [text(), ...groups()],
      [...groups(), text()],
      [...groups()].reverse(),
      [text(), text({ key: "t2" }), ...groups()],
      groups(),
    ]) {
      view.set({ fields });
      expect(readSchemaForm(view.form, fields).values).toEqual(answer);
      expect(["a", "b", "c"].map((key) => view.named(key)[0].name)).toEqual(names);
    }
  });

  it("keeps a choice with its value when the list of options changes", () => {
    const options = (values: string[]): SchemaChoice[] => values.map((value) => ({ value, label: `Choice ${value}` }));
    const cards = (values: string[]) => [select({ options: options(values) }), multi({ options: options(values) })];
    const view = show(shell, { fields: cards(["a", "b", "c"]), idPrefix: "q" });
    click(view.named("s")[2]); // b
    click(view.named("m")[1]); // b
    view.set({ fields: cards(["x", "a", "b"]) });
    expect(readSchemaForm(view.form, cards(["x", "a", "b"])).values).toEqual({ s: "b", m: ["b"] });
    // the option that was chosen is gone: nothing else is chosen in its place
    view.set({ fields: cards(["x", "a"]) });
    expect(readSchemaForm(view.form, cards(["x", "a"])).values).toEqual({});
    // a native select: the same
    const long = (values: string[]) => [select({ options: options(values) })];
    const before = ["1", "2", "3", "4", "5", "6", "7"];
    const after = ["0", "1", "2", "3", "4", "5", "6", "7"];
    const list = show(shell, { fields: long(before), idPrefix: "n" });
    pick(list.named<HTMLSelectElement>("s")[0], "3");
    list.set({ fields: long(after) });
    expect(readSchemaForm(list.form, long(after)).values).toEqual({ s: "3" });
  });

  it("draws a hand-built list that repeats a key, each field with controls of its own", () => {
    const fields = [select(), select(), text(), text()];
    const view = show(shell, { fields, idPrefix: "q" });
    expect(view.all("fieldset")).toHaveLength(2);
    click(view.all('[data-field="0"]')[1]);
    click(view.all('[data-field="1"]')[2]);
    // two groups: choosing in one does not clear the other
    expect(view.all('[data-field="0"]').map((radio) => radio.checked)).toEqual([false, true, false, false]);
    expect(view.all('[data-field="1"]').map((radio) => radio.checked)).toEqual([false, false, true, false]);
    view.set({ fields: [select(), select(), text(), text()], errors: { s: "Choose one" } });
    expect(view.all('[data-part="error"]')).toHaveLength(2);
  });

  it("answers a submit: errors come back as data, focus goes to the first invalid control, then the answer is read", () => {
    const fields = [
      text({ required: true, minLength: 2 }),
      number({ integer: true, min: 1 }),
      select({ required: true, other: { key: "s_custom", label: "Other" } }),
    ];
    const view = show(shell, { fields, idPrefix: "q" });
    const { form, named } = view;
    const answers: unknown[] = [];
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const result = readSchemaForm(form, fields);
      view.set({ errors: result.errors });
      if (result.valid) answers.push(result.values);
      else firstInvalid(form, fields, result.errors)?.focus();
    });
    type(named("n")[0], "0");
    click(named("s").at(-1)!); // Other, left empty
    view.submit();
    expect(answers).toEqual([]);
    expect(view.all('[data-part="error"]').map((p) => p.textContent)).toEqual([
      "Enter an answer",
      "Enter 1 or more",
      "Type your own answer, or choose something else",
    ]);
    expect(document.activeElement).toBe(named("t")[0]);
    // fix the first two: focus moves on to what is still wrong, the Other text box
    type(named("t")[0], "Ada");
    type(named("n")[0], "2");
    view.submit();
    expect(answers).toEqual([]);
    expect(view.all('[data-part="error"]').map((p) => p.textContent)).toEqual([
      "Type your own answer, or choose something else",
    ]);
    expect(document.activeElement).toBe(named("s_custom")[0]);
    type(named("s_custom")[0], "release/2.0");
    view.submit();
    expect(answers).toEqual([{ t: "Ada", n: 2, s_custom: "release/2.0" }]);
    expect(view.all('[data-part="error"]')).toEqual([]);
    expect(view.all("[aria-invalid]")).toEqual([]);
  });
});

/* ── parity with a hand-built form ─────────────────────────────────────────── */

const TWO: SchemaChoice[] = [
  { value: "v0", label: "Choice 0", detail: "The first" },
  { value: "v1", label: "Choice 1" },
];
const SEVEN = [0, 1, 2, 3, 4, 5, 6];
const block = (root: Element) => root.firstElementChild!;

/** Per control kind: the fields that make `schemaForm` draw it, and which element of the result is that control. */
const SCHEMA: Record<
  string,
  { fields: SchemaField[]; errors?: Record<string, string>; pick?: (root: Element) => Element }
> = {
  text: { fields: [text({ detail: "Shown in the list", required: true })] },
  "text-error": { fields: [text()], errors: { t: "Enter an answer" } },
  textarea: { fields: [text({ maxLength: 500 })] },
  number: { fields: [number()], errors: { n: "Enter a number" } },
  switch: { fields: [boolean()], pick: (root) => block(root).firstElementChild! },
  select: { fields: [select({ options: choices(7), detail: "Pick one", required: true })] },
  "select-error": { fields: [select({ options: choices(7) })], errors: { s: "Choose one" } },
  radios: { fields: [select({ options: TWO, detail: "Where to merge", required: true })] },
  "radios-error": { fields: [select({ options: TWO })], errors: { s: "Choose one" } },
  checkboxes: { fields: [multi({ options: TWO, detail: "Any number" })] },
  other: {
    fields: [multi({ options: TWO, other: { key: "m_custom", label: "Other", detail: "Type your own answer" } })],
  },
  unsupported: { fields: [unsupported({ required: true })], pick: (root) => block(root).firstElementChild! },
};

/** The same controls written by hand with the React form components. The Svelte twin is fixtures/SchemaFormParity.svelte. */
const BY_HAND: Record<string, () => ReactNode> = {
  text: () => (
    <Field label="Title" hint="Shown in the list" required>
      <Input name="t" required />
    </Field>
  ),
  "text-error": () => (
    <Field label="Title" error="Enter an answer">
      <Input name="t" invalid />
    </Field>
  ),
  textarea: () => (
    <Field label="Title">
      <Textarea name="t" autosize />
    </Field>
  ),
  number: () => (
    <Field label="Count" error="Enter a number">
      <Input type="number" name="n" invalid />
    </Field>
  ),
  switch: () => (
    <Switch name="b" className="self-start">
      Notify me
    </Switch>
  ),
  select: () => (
    <Field label="Branch" hint="Pick one" required>
      <Select name="s" required>
        <option value="">Choose one</option>
        {SEVEN.map((n) => (
          <option key={n} value={`v${n}`}>
            Choice {n}
          </option>
        ))}
      </Select>
    </Field>
  ),
  "select-error": () => (
    <Field label="Branch" error="Choose one">
      <Select name="s" invalid>
        <option value="">No answer</option>
        {SEVEN.map((n) => (
          <option key={n} value={`v${n}`}>
            Choice {n}
          </option>
        ))}
      </Select>
    </Field>
  ),
  radios: () => (
    <Fieldset label="Branch" hint="Where to merge" required>
      <Choice name="s" value="v0" title="Choice 0" detail="The first" required />
      <Choice name="s" value="v1" title="Choice 1" required />
    </Fieldset>
  ),
  "radios-error": () => (
    <Fieldset label="Branch" error="Choose one">
      <Choice name="s" value="" title="No answer" defaultChecked />
      <Choice name="s" value="v0" title="Choice 0" detail="The first" />
      <Choice name="s" value="v1" title="Choice 1" />
    </Fieldset>
  ),
  checkboxes: () => (
    <Fieldset label="Checks" hint="Any number">
      <Choice type="checkbox" name="m" value="v0" title="Choice 0" detail="The first" />
      <Choice type="checkbox" name="m" value="v1" title="Choice 1" />
    </Fieldset>
  ),
  other: () => (
    <Fieldset label="Checks">
      <Choice type="checkbox" name="m" value="v0" title="Choice 0" detail="The first" />
      <Choice type="checkbox" name="m" value="v1" title="Choice 1" />
      <Choice type="checkbox" name="m" value="" title="Other" detail="Type your own answer" className="peer/other" />
      <Input name="m_custom" aria-label="Other: Checks" className="hidden peer-has-checked/other:block" />
    </Fieldset>
  ),
  unsupported: () => <Callout status="blocked" title="This field cannot be shown here" detail="Attachment: No." />,
};

/** What makes two pieces of markup look and behave alike to CSS and to a consumer's selectors. Ids are left out. */
const shape = (el: Element): unknown => ({
  tag: el.localName,
  class: el.getAttribute("class"),
  part: el.getAttribute("data-part"),
  ...(el.localName === "input" && { type: el.getAttribute("type") ?? "text", role: el.getAttribute("role") }),
  children: [...el.children].map(shape),
});
/** The letters on it, in order (templates differ in the white space they leave between elements). */
const words = (el: Element) => el.textContent?.replace(/\s+/g, "");

describe.each(SHELLS)("%s SchemaForm: parity with the form components", (shell) => {
  it("has a hand-built twin for every control kind", () => {
    expect(Object.keys(BY_HAND)).toEqual(Object.keys(SCHEMA));
  });

  it.each(Object.keys(SCHEMA))("draws %s with the tags, classes and parts the form components draw", (kind) => {
    const { fields, errors, pick = block } = SCHEMA[kind];
    const drawn = pick(show(shell, { fields, errors, idPrefix: "q" }).root);
    const byHand = (shell === "react" ? react(() => BY_HAND[kind](), {}) : svelte(SchemaFormParity, { kind })).el
      .firstElementChild!;
    expect(byHand).not.toBeNull();
    expect(shape(drawn)).toEqual(shape(byHand));
    expect(words(drawn)).toBe(words(byHand));
  });
});
