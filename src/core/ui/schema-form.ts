/**
 * The drawn half of the schema form: the fields `schemaFields()` makes, as native controls built from the same
 * recipes as a hand-written form (Field, Fieldset, Choice, Switch, Select), and the reader that turns what those
 * controls hold back into an answer. The controls are uncontrolled: their state lives in the page, a default is only
 * where a control starts, and errors are data handed back in (`errors`), never something written into the DOM.
 */
import { cn } from "../cn";
import { h, type VNode } from "../vnode";
import { callout } from "./callout";
import { CHOICE } from "./choice";
import { CHECKBOX, FIELD, SELECT, inputClass, joinIds, requiredMark, textareaClass } from "./field";
import { FIELDSET } from "./fieldset";
import { showMarks } from "./marks";
import { RADIO } from "./radio";
import {
  readSchemaValues,
  type BooleanField,
  type MultiselectField,
  type NumberField,
  type SchemaField,
  type SchemaFormat,
  type SchemaOther,
  type SchemaRaw,
  type SchemaReadAll,
  type SelectField,
  type TextField,
  type UnsupportedField,
} from "./schema-fields";
import { SWITCH } from "./switch";

export interface SchemaFormProps {
  /** What to ask, in order: the result of `schemaFields()`. */
  fields: SchemaField[];
  /** Messages by field key, as `readSchemaForm` returns them: each is drawn under its field and describes it. */
  errors?: Record<string, string>;
  /** A base unique in the page: field number `n` gets the id `${idPrefix}-${n}`, and every `name` starts with it. */
  idPrefix: string;
  /** Disables every control. */
  disabled?: boolean;
  /** The question, shown by you: names a lone untitled field in place of its key, for screen readers only. */
  label?: string;
  class?: string;
}

/** The `SchemaForm` component's props: the form's, with `idPrefix` made for you when it is left out. */
export interface SchemaFormOptions extends Omit<SchemaFormProps, "idPrefix"> {
  /** A base for the ids of the controls. Left out, one that is unique in the page is made. */
  idPrefix?: string;
}

/** A single choice is drawn as cards up to this many options; past it, as a native select. */
export const SCHEMA_CARDS_MAX = 6;
/** A text field that allows more characters than this is a text area. */
export const SCHEMA_LONG_TEXT = 200;

/** Classes for the parts a schema form adds to the form recipes. */
export const SCHEMA_FORM = {
  /** Every word in it is an agent's: one too long for the line (an address, a path, a key) breaks instead of running out. */
  root: (className?: string) => cn("flex min-w-0 flex-col gap-4 wrap-anywhere", className),
  /** On the "Other" card, so the text box after it can follow its state. */
  otherCard: "peer/other",
  /** The text box of "Other": in the page only while its card is chosen, by CSS alone. */
  otherText: "hidden peer-has-checked/other:block",
};

const INPUT_TYPE: Record<SchemaFormat | "text", string> = {
  text: "text",
  email: "email",
  uri: "url",
  date: "date",
  "date-time": "datetime-local",
};

/** What one field block needs to know about its place in the form. */
interface Place {
  /**
   * The field it draws, not where it stands: the form's id, then the field's kind and key. It is the block's key and
   * the `name` of its controls, so a control and a group of radios stay what they are when fields around them move.
   */
  name: string;
  index: string;
  id: string;
  /** The name shown: the field's label, or the form's `label` standing in for a key. */
  label: string;
  /** The name is on the page already (the question): keep it for screen readers only. */
  quiet: boolean;
  error: string | undefined;
  disabled: boolean | undefined;
  hintId: string | undefined;
  errorId: string | undefined;
}

const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/;
const two = (n: number) => String(n).padStart(2, "0");

/**
 * A date-time default as the wall time a `datetime-local` control holds, in the reader's own zone, to the second.
 * Anything that is not an ISO 8601 date-time gives nothing: the control would show it as empty anyway.
 */
function wallTime(value: string): string | undefined {
  if (!TIME.test(value)) return undefined;
  const date = new Date(value);
  const year = date.getFullYear();
  if (Number.isNaN(year) || year < 1 || year > 9999) return undefined;
  const day = `${String(year).padStart(4, "0")}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  return `${day}T${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;
}

/**
 * Keys for things named by text an agent chose: each name, numbered by how often it came before. No two are alike
 * whatever the names are, so a list that repeats one (which only a hand-built one can) still draws.
 */
function keysOf(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const count = seen.get(name) ?? 0;
    seen.set(name, count + 1);
    return `${count}:${name}`;
  });
}

/** What a field with no words of its own is called. */
const UNNAMED = "Answer";
const blank = (text: unknown) => typeof text !== "string" || text.trim() === "";

/** The message to draw for a field: its own entry in `errors`, when that is text. */
function errorOf(errors: Record<string, string> | undefined, key: string): string | undefined {
  const found: unknown = errors && Object.hasOwn(errors, key) ? errors[key] : undefined;
  return typeof found === "string" && found !== "" ? found : undefined;
}

/** The required mark, keyed: it comes and goes without moving anything. */
const mark = (required: boolean): VNode | false => required && { ...requiredMark(), key: "required" };

/** The hint and the error of a field. Both stay on the page: a description is often what explains the error. */
function notes(place: Place, detail: string | undefined, recipe: { hint: string; error: string }): (VNode | false)[] {
  return [
    !!detail && h("p", { key: "hint", id: place.hintId, "data-part": "hint", class: recipe.hint }, showMarks(detail)),
    // not an alert: focus goes to the control, which reads this as its description
    !!place.error &&
      h("p", { key: "error", id: place.errorId, "data-part": "error", class: recipe.error }, place.error),
  ];
}

/**
 * What every single control carries: its id, the field it answers, and the notes that describe it. The `name` is
 * never the field's bare key: a form hands out its controls by name (`form.parentNode` would be the control of a
 * field called "parentNode"), and radios with an empty name are no group at all.
 */
const wiring = (place: Place) => ({
  key: "control",
  id: place.id,
  name: place.name,
  "data-field": place.index,
  disabled: place.disabled,
  "aria-describedby": joinIds(place.hintId, place.errorId),
  "aria-invalid": place.error ? "true" : undefined,
});

/** The markup of a Field: label, one control, then the notes. */
function fieldBlock(place: Place, field: { detail?: string; required: boolean }, control: VNode): VNode {
  return h(
    "div",
    { key: place.name, class: FIELD.root() },
    h(
      "label",
      { key: "label", for: place.id, "data-part": "label", class: cn(FIELD.label, place.quiet && "sr-only") },
      place.label,
      mark(field.required),
    ),
    control,
    notes(place, field.detail, FIELD),
  );
}

function textBlock(field: TextField, place: Place): VNode {
  const invalid = !!place.error;
  const timed = field.format === "date" || field.format === "date-time";
  // the browser counts what is typed; for a date the rule is about the ISO text that is sent: checked on reading
  const lengths = timed ? {} : { minlength: field.minLength, maxlength: field.maxLength };
  const shared = { ...wiring(place), required: field.required, ...lengths };
  if (field.format === undefined && (field.maxLength ?? 0) > SCHEMA_LONG_TEXT)
    return fieldBlock(
      place,
      field,
      // three rows is where it stays in a browser that cannot size it to its text
      h("textarea", { ...shared, rows: 3, class: textareaClass({ invalid, autosize: true }) }, field.default),
    );
  const value = field.default !== undefined && field.format === "date-time" ? wallTime(field.default) : field.default;
  return fieldBlock(
    place,
    field,
    // no `pattern`: HTML matches the whole value, the schema searches in it; the reader checks it
    h("input", {
      type: INPUT_TYPE[field.format ?? "text"],
      ...shared,
      step: field.format === "date-time" ? 1 : undefined,
      value,
      class: inputClass({ invalid }),
    }),
  );
}

function numberBlock(field: NumberField, place: Place): VNode {
  // a numeric keypad has no minus key: only offer one when the number cannot be negative
  const keypad = field.min !== undefined && field.min >= 0;
  return fieldBlock(
    place,
    field,
    h("input", {
      type: "number",
      ...wiring(place),
      required: field.required,
      step: field.integer ? 1 : "any",
      min: field.min,
      max: field.max,
      inputmode: keypad ? (field.integer ? "numeric" : "decimal") : undefined,
      value: field.default === undefined ? undefined : String(field.default),
      class: inputClass({ invalid: !!place.error }),
    }),
  );
}

function booleanBlock(field: BooleanField, place: Place): VNode {
  // never `required`: to a checkbox that means "must be on", and a switch is answered either way
  const wired = wiring(place);
  return h(
    "div",
    { key: place.name, class: FIELD.root() },
    h(
      "label",
      { key: "label", class: SWITCH.root("self-start") },
      h("input", { type: "checkbox", role: "switch", ...wired, checked: field.default === true, class: SWITCH.input }),
      h("span", { key: "track", class: SWITCH.track }, h("span", { class: SWITCH.handle })),
      place.label,
    ),
    notes(place, field.detail, FIELD),
  );
}

interface CardProps {
  key: string;
  type: "radio" | "checkbox";
  title: string;
  detail?: string;
  class?: string;
  /** For the native input: id, name, value, checked … */
  input: Record<string, string | boolean | undefined>;
}

/** The markup of a Choice: a bordered row around a native radio or checkbox. */
function card({ key, type, title, detail, class: className, input }: CardProps): VNode {
  return h(
    "label",
    { key, class: CHOICE.root(className) },
    h("input", { key: "control", type, ...input, class: CHOICE.input }),
    h(
      "span",
      { key: "mark", class: CHOICE.mark(type) },
      type === "radio"
        ? h("span", { class: RADIO.dot })
        : h(
            "svg",
            { viewBox: "0 0 12 12", "aria-hidden": "true", class: "size-3" },
            h("path", { d: CHECKBOX.markPath, fill: "none", stroke: "currentColor", "stroke-width": 2 }),
          ),
    ),
    h(
      "span",
      { key: "body", class: CHOICE.body },
      h("span", { key: "title", "data-part": "title", class: CHOICE.title }, showMarks(title)),
      !!detail && h("span", { key: "detail", "data-part": "detail", class: CHOICE.detail }, showMarks(detail)),
    ),
  );
}

/**
 * "Other": a last card, and after it the text box for the reader's own answer. The box is shown by CSS from the
 * card's live state, so it cannot fall out of step with it; it is never disabled and has no rules of its own (a
 * hidden control cannot report one): the reader checks it when the card is chosen.
 */
function otherCards(type: "radio" | "checkbox", required: boolean, other: SchemaOther, place: Place): VNode[] {
  return [
    card({
      key: "other",
      type,
      title: other.label,
      detail: other.detail,
      class: SCHEMA_FORM.otherCard,
      input: {
        id: `${place.id}-other`,
        name: place.name,
        value: "",
        "data-field": place.index,
        "data-other": true,
        // as on every radio of its group; a checkbox is never required itself
        required: type === "radio" && required,
      },
    }),
    h("input", {
      key: "other-text",
      type: "text",
      id: `${place.id}-other-text`,
      name: `${place.name}:other`,
      "data-field-other": place.index,
      "aria-label": `${other.label}: ${place.label}`,
      "aria-describedby": place.errorId,
      class: inputClass({ class: SCHEMA_FORM.otherText }),
    }),
  ];
}

/** The markup of a Fieldset around option cards. Its notes describe the group, and so does its error. */
function groupBlock(field: SelectField | MultiselectField, place: Place, cards: (VNode | false)[]): VNode {
  return h(
    "fieldset",
    {
      key: place.name,
      id: place.id,
      disabled: place.disabled,
      "aria-describedby": joinIds(place.hintId, place.errorId),
      "data-invalid": !!place.error,
      class: FIELDSET.root(),
    },
    h(
      "legend",
      { key: "label", "data-part": "label", class: cn(FIELDSET.legend, place.quiet && "sr-only") },
      place.label,
      mark(field.required),
    ),
    h("div", { key: "body", "data-part": "body", class: FIELDSET.body() }, cards),
    notes(place, field.detail, FIELDSET),
  );
}

/** Whether a single choice is drawn as cards: a short list, one that explains its options, or one with "Other". */
const asCards = (field: SelectField) =>
  field.options.length <= SCHEMA_CARDS_MAX || !!field.other || field.options.some((o) => !!o.detail);

/** A key per option, from its value: a choice the reader made stays with what it means if the list changes. */
const optionKeys = (field: SelectField | MultiselectField) =>
  keysOf(field.options.map((o) => o.value)).map((k) => `o:${k}`);

function selectBlock(field: SelectField, place: Place): VNode {
  const keys = optionKeys(field);
  if (!asCards(field)) {
    const invalid = !!place.error;
    return fieldBlock(
      place,
      field,
      h(
        "span",
        { key: "control", class: SELECT.root() },
        h(
          "select",
          { ...wiring(place), key: undefined, required: field.required, class: SELECT.select({ invalid }) },
          // the first option is "nothing chosen": a select cannot be empty any other way
          h("option", { key: "none", value: "" }, field.required ? "Choose one" : "No answer"),
          field.options.map((o, n) =>
            h("option", { key: keys[n], value: o.value, selected: o.value === field.default }, showMarks(o.label)),
          ),
        ),
        h(
          "svg",
          { viewBox: "0 0 12 12", "aria-hidden": "true", class: SELECT.chevron },
          h("path", { d: SELECT.chevronPath, fill: "none", stroke: "currentColor", "stroke-width": 1.5 }),
        ),
      ),
    );
  }
  const shared = { name: place.name, "data-field": place.index, required: field.required };
  return groupBlock(field, place, [
    // a radio, once chosen, cannot be cleared: an optional question gets a way to say nothing
    !field.required &&
      card({
        key: "none",
        type: "radio",
        title: "No answer",
        input: { id: `${place.id}-none`, ...shared, value: "", checked: field.default === undefined },
      }),
    ...field.options.map((o, n) =>
      card({
        key: keys[n],
        type: "radio",
        title: o.label,
        detail: o.detail,
        input: { id: `${place.id}-${n}`, ...shared, value: o.value, checked: o.value === field.default },
      }),
    ),
    ...(field.other ? otherCards("radio", field.required, field.other, place) : []),
  ]);
}

function multiselectBlock(field: MultiselectField, place: Place): VNode {
  const keys = optionKeys(field);
  return groupBlock(field, place, [
    ...field.options.map((o, n) =>
      card({
        key: keys[n],
        type: "checkbox",
        title: o.label,
        detail: o.detail,
        input: {
          id: `${place.id}-${n}`,
          name: place.name,
          "data-field": place.index,
          value: o.value,
          checked: field.default?.includes(o.value) === true,
        },
      }),
    ),
    ...(field.other ? otherCards("checkbox", field.required, field.other, place) : []),
  ]);
}

function unsupportedBlock(field: UnsupportedField, place: Place): VNode {
  const note = callout({
    // without an answer to a required field the form cannot be sent: that is what blocks it
    status: field.required ? "blocked" : "idle",
    title: "This field cannot be shown here",
    detail: showMarks(blank(field.label) ? field.reason : `${field.label}: ${field.reason}`),
    live: false,
  });
  return h(
    "div",
    { key: place.name, class: FIELD.root() },
    { ...note, key: "control" },
    notes(place, undefined, FIELD),
  );
}

/**
 * The fields of a form an agent asks for, as native controls: one block per field, in order. It draws no `<form>`:
 * put it in yours (with `novalidate`, so `submit` always fires), read it with `readSchemaForm`, and pass the
 * `errors` that gives back in here. Every control of field number `n` has `data-field="${n}"` and the id
 * `${idPrefix}-${n}`. Its `name` is made of the form's id and the field (`q:0:text:email`), never the bare key,
 * which is the agent's word (a form answers to the names of its controls): find a control by its field number,
 * not by name. What a control holds belongs to the reader and stays with its field (the key and the kind of
 * field): drawing again never changes it, and a field that is new starts from its own default. To show another
 * question in the same place, give it another `idPrefix` (or remount it): keys alone can repeat.
 */
export function schemaForm({ fields, errors, idPrefix, disabled, label, class: className }: SchemaFormProps): VNode {
  // a lone field with no title is the question itself: its key is not a name anyone should read
  const stands = !!label && fields.length === 1 && (fields[0].label === fields[0].key || blank(fields[0].label));
  // A block is its field, wherever it stands: what was typed never ends up under another field. Agents reuse keys
  // from one question to the next ("question_0"), so the form's own id is part of it: a new `idPrefix` is a new form.
  const keys = keysOf(fields.map((field) => `${field.type}:${field.key}`));
  const blocks = fields.map((field, n) => {
    const id = `${idPrefix}-${n}`;
    const error = errorOf(errors, field.key);
    const place: Place = {
      name: `${idPrefix}:${keys[n]}`,
      index: String(n),
      id,
      // a property called "" with no title has no words at all: a control is never left without a name
      // the words are the agent's: a mark that would show them in another order is written out
      label: showMarks(stands ? label : blank(field.label) ? UNNAMED : field.label),
      quiet: stands,
      error,
      disabled,
      hintId: field.type !== "unsupported" && field.detail ? `${id}-hint` : undefined,
      errorId: error ? `${id}-error` : undefined,
    };
    if (field.type === "text") return textBlock(field, place);
    if (field.type === "number") return numberBlock(field, place);
    if (field.type === "boolean") return booleanBlock(field, place);
    if (field.type === "select") return selectBlock(field, place);
    if (field.type === "multiselect") return multiselectBlock(field, place);
    return unsupportedBlock(field, place);
  });
  return h("div", { "data-schema-form": "", class: SCHEMA_FORM.root(className) }, blocks);
}

/* ── reading the page ──────────────────────────────────────────────────────── */

/** What the reader needs of an `<input>`, a `<textarea>` or a `<select>`, whichever it is. */
interface Control extends HTMLElement {
  type: string;
  value: string;
  checked: boolean;
  validity?: ValidityState;
  setCustomValidity?(message: string): void;
}

/** Stands for text the browser holds but will not hand over (half a date, letters in a number box): never valid. */
const UNREADABLE = "?";

const isBox = (el: Element) => el.localName === "input" && /^(?:radio|checkbox)$/.test((el as Control).type);
const textOf = (el: Element | undefined): string => {
  if (!el) return "";
  const control = el as Control;
  // such a control reports an empty value: read as empty, an optional field would be sent as "no answer"
  if (control.validity?.badInput) return UNREADABLE;
  return typeof control.value === "string" ? control.value : "";
};

/** The controls of each field of a schema form under `root`, by field number, and the "Other" text boxes. */
function controlsIn(root: Element) {
  const held = new Map<string, Element[]>();
  const others = new Map<string, Element>();
  for (const el of root.querySelectorAll("[data-field], [data-field-other]")) {
    const other = el.getAttribute("data-field-other");
    if (other !== null) others.set(other, el);
    else {
      const index = el.getAttribute("data-field")!;
      held.set(index, [...(held.get(index) ?? []), el]);
    }
  }
  return { held, others };
}

function rawOf(field: SchemaField, controls: Element[], other: Element | undefined): SchemaRaw {
  const boxes = controls.filter(isBox) as Control[];
  if (field.type === "boolean") return { value: boxes[0]?.checked === true };
  if (field.type === "multiselect" || (field.type === "select" && boxes.length > 0)) {
    const chosen = boxes.filter((box) => box.checked);
    const values = chosen.filter((box) => !box.hasAttribute("data-other")).map((box) => box.value);
    return {
      value: field.type === "multiselect" ? values : (values[0] ?? ""),
      otherChosen: chosen.some((box) => box.hasAttribute("data-other")),
      other: textOf(other),
    };
  }
  return { value: textOf(controls[0]) };
}

/**
 * Reads the controls `schemaForm` drew inside `form` into an answer: `values` to send, and `errors` by field key
 * for what cannot be sent. Controls are found by field number, never by name, so no key an agent chooses can
 * confuse it. Every rule is checked by `readSchemaValues`, not by the browser, so all engines agree. It changes
 * nothing you can see: pass `errors` back into `schemaForm` to show them.
 */
export function readSchemaForm(form: HTMLElement, fields: SchemaField[]): SchemaReadAll {
  const { held, others } = controlsIn(form);
  // whatever was set on a control by hand would block a form that validates natively, long after it was put right
  for (const el of [...held.values()].flat().concat([...others.values()])) (el as Control).setCustomValidity?.("");
  const raw = fields.map((field, n): [string, SchemaRaw] => {
    const index = String(n);
    return [field.key, rawOf(field, held.get(index) ?? [], others.get(index))];
  });
  return readSchemaValues(fields, Object.fromEntries(raw));
}

/**
 * The control to move focus to after a failed read: of the first field that has an error (one `schemaForm` would
 * draw), the text box of "Other" when that is chosen and empty, else the chosen radio, else its first control.
 * `null` when no field with an error has a control that can take focus.
 */
export function firstInvalid(
  root: HTMLElement,
  fields: SchemaField[],
  errors: Record<string, string>,
): HTMLElement | null {
  const { held, others } = controlsIn(root);
  for (let n = 0; n < fields.length; n++) {
    if (errorOf(errors, fields[n].key) === undefined) continue;
    const index = String(n);
    const usable = ((held.get(index) ?? []) as Control[]).filter((control) => !control.matches(":disabled"));
    if (usable.length === 0) continue;
    const boxes = usable.filter(isBox);
    const text = others.get(index) as Control | undefined;
    if (text && text.value.trim() === "" && boxes.some((box) => box.checked && box.hasAttribute("data-other")))
      return text;
    return boxes.find((box) => box.type === "radio" && box.checked) ?? usable[0];
  }
  return null;
}

/**
 * The field a control of a schema form answers, from an event's target: for clearing a field's error once the
 * reader edits it. `undefined` for anything that is not such a control.
 */
export function schemaFieldAt(target: EventTarget | null, fields: SchemaField[]): SchemaField | undefined {
  const el = target as Element | null;
  if (!el || typeof el.getAttribute !== "function") return undefined;
  const index = el.getAttribute("data-field") ?? el.getAttribute("data-field-other");
  return index !== null && /^\d+$/.test(index) ? fields[Number(index)] : undefined;
}
