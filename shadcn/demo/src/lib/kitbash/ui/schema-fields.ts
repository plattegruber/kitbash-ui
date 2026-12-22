/**
 * The pure half of the schema form: a flat JSON-Schema subset in, a list of fields out, and the one place where what a
 * control holds (text) becomes an answer and is checked against the field's rules. No DOM, no markup: `schema-form`
 * draws these fields, a custom UI can use them on its own, and jsdom, browsers and tests all get the same verdicts.
 */

export interface SchemaChoice {
  value: string;
  label: string;
  detail?: string;
}

/** The free-text companion of a choice field ("Other"): its answer is sent under its own `key`. */
export interface SchemaOther {
  key: string;
  label: string;
  detail?: string;
}

/** The string formats the subset knows. */
export type SchemaFormat = "email" | "uri" | "date" | "date-time";

export interface TextField {
  type: "text";
  key: string;
  /** The field's title, or its key when the schema gave none. */
  label: string;
  detail?: string;
  required: boolean;
  format?: SchemaFormat;
  /** Counted in characters as a person sees them (code points). */
  minLength?: number;
  maxLength?: number;
  /** A JSON-Schema pattern: an unanchored search, not the whole value. */
  pattern?: string;
  default?: string;
}

export interface NumberField {
  type: "number";
  key: string;
  label: string;
  detail?: string;
  required: boolean;
  /** Whole numbers only. */
  integer: boolean;
  /** Inclusive. */
  min?: number;
  /** Inclusive. */
  max?: number;
  default?: number;
}

export interface BooleanField {
  type: "boolean";
  key: string;
  label: string;
  detail?: string;
  /** A boolean is always answered (true or false), so this only says the key must be present. */
  required: boolean;
  default?: boolean;
}

export interface SelectField {
  type: "select";
  key: string;
  label: string;
  detail?: string;
  required: boolean;
  options: SchemaChoice[];
  default?: string;
  /** Set when the form offers "Other" with free text next to the options. */
  other?: SchemaOther;
}

export interface MultiselectField {
  type: "multiselect";
  key: string;
  label: string;
  detail?: string;
  required: boolean;
  options: SchemaChoice[];
  /** Fewest choices allowed; a chosen Other counts as one. */
  minItems?: number;
  /** Most choices allowed; a chosen Other counts as one. */
  maxItems?: number;
  default?: string[];
  other?: SchemaOther;
}

/** A property this form cannot draw. If it is required the form cannot be accepted. */
export interface UnsupportedField {
  type: "unsupported";
  key: string;
  label: string;
  required: boolean;
  /** Why, in words a person can read. */
  reason: string;
}

export type SchemaField = TextField | NumberField | BooleanField | SelectField | MultiselectField | UnsupportedField;
export type SchemaValue = string | number | boolean | string[];

/** What one control holds, as text: a string, a switch position or the chosen values, plus the Other box. */
export interface SchemaRaw {
  value: string | boolean | string[];
  /** The text typed next to "Other". Ignored unless `otherChosen`. */
  other?: string;
  /** True when "Other" is the chosen radio, or a ticked checkbox. */
  otherChosen?: boolean;
}

/** The answer of one field: zero, one or two keys (a field with Other can answer under its companion key). */
export interface SchemaRead {
  values: Record<string, SchemaValue>;
  /** Why the field cannot be sent as it is; absent when it is fine. */
  error?: string;
}

/** The answer of a whole form. `errors` is keyed by field key. */
export interface SchemaReadAll {
  values: Record<string, SchemaValue>;
  valid: boolean;
  errors: Record<string, string>;
}

const FORMATS: readonly string[] = ["email", "uri", "date", "date-time"];

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const words = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value : undefined;
const count = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : undefined;
const finite = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

// Both readers below answer `undefined` when the schema gave no list (null, missing or empty), `null` when the list
// cannot be read, and otherwise the choices. An empty string is never a choice: to every control it means "no answer".

/** Titled choices: `oneOf` / `anyOf` of `{ const, title, description? }`. */
function titledChoices(list: unknown): SchemaChoice[] | null | undefined {
  if (!Array.isArray(list) || list.length === 0) return undefined;
  const out: SchemaChoice[] = [];
  for (const entry of list) {
    if (!isObject(entry) || typeof entry.const !== "string") return null;
    if (entry.const === "" || out.some((o) => o.value === entry.const)) continue;
    const detail = words(entry.description);
    out.push({ value: entry.const, label: words(entry.title) ?? entry.const, ...(detail !== undefined && { detail }) });
  }
  return out;
}

/** Untitled choices (`enum`), labelled by the legacy `enumNames` when that list fits. */
function plainChoices(list: unknown, names: unknown): SchemaChoice[] | null | undefined {
  if (!Array.isArray(list) || list.length === 0) return undefined;
  if (!list.every((v) => typeof v === "string")) return null;
  const labels = Array.isArray(names) && names.length === list.length ? names : [];
  const out: SchemaChoice[] = [];
  list.forEach((value: string, i) => {
    if (value === "" || out.some((o) => o.value === value)) return;
    out.push({ value, label: words(labels[i]) ?? value });
  });
  return out;
}

function fieldOf(key: string, prop: unknown, required: boolean): SchemaField {
  const title = isObject(prop) ? words(prop.title) : undefined;
  const unsupported = (reason: string): UnsupportedField => ({
    type: "unsupported",
    key,
    label: title ?? key,
    required,
    reason,
  });
  if (!isObject(prop)) return unsupported("This field has no definition.");
  const detail = words(prop.description);
  const base = { key, label: title ?? key, ...(detail !== undefined && { detail }), required };

  if (prop.type === "string") {
    const titled = titledChoices(prop.oneOf); // oneOf wins over enum
    const options = titled === undefined ? plainChoices(prop.enum, prop.enumNames) : titled;
    if (options === null) return unsupported("The choices of this field could not be read.");
    if (options !== undefined) {
      if (options.length === 0) return unsupported("This field has no choices.");
      const preset = typeof prop.default === "string" && options.some((o) => o.value === prop.default);
      return { type: "select", ...base, options, ...(preset && { default: prop.default as string }) };
    }
    const format = FORMATS.includes(prop.format as string) ? (prop.format as SchemaFormat) : undefined;
    const minLength = count(prop.minLength);
    const maxLength = count(prop.maxLength);
    const pattern = typeof prop.pattern === "string" && prop.pattern !== "" ? prop.pattern : undefined;
    const preset = typeof prop.default === "string" && prop.default !== "" ? prop.default : undefined;
    return {
      type: "text",
      ...base,
      ...(format !== undefined && { format }),
      ...(minLength !== undefined && { minLength }),
      ...(maxLength !== undefined && { maxLength }),
      ...(pattern !== undefined && { pattern }),
      ...(preset !== undefined && { default: preset }),
    };
  }

  if (prop.type === "number" || prop.type === "integer") {
    const integer = prop.type === "integer";
    const min = finite(prop.minimum);
    const max = finite(prop.maximum);
    const given = finite(prop.default);
    const preset = given !== undefined && (!integer || Number.isSafeInteger(given)) ? given : undefined;
    return {
      type: "number",
      ...base,
      integer,
      ...(min !== undefined && { min }),
      ...(max !== undefined && { max }),
      ...(preset !== undefined && { default: preset }),
    };
  }

  if (prop.type === "boolean")
    return { type: "boolean", ...base, ...(typeof prop.default === "boolean" && { default: prop.default }) };

  if (prop.type === "array") {
    const items = prop.items;
    if (!isObject(items)) return unsupported("This list does not say what can be chosen.");
    if (items.type !== undefined && items.type !== null && items.type !== "string")
      return unsupported("This list holds something other than choices, which cannot be shown here.");
    const titled = titledChoices(items.anyOf); // anyOf wins over enum
    const options = titled === undefined ? plainChoices(items.enum, items.enumNames ?? prop.enumNames) : titled;
    if (options === null) return unsupported("The choices of this field could not be read.");
    if (options === undefined || options.length === 0) return unsupported("This list has no choices.");
    const minItems = count(prop.minItems);
    const maxItems = count(prop.maxItems);
    const given: unknown[] | undefined = Array.isArray(prop.default) ? prop.default : undefined;
    const preset = given ? options.filter((o) => given.includes(o.value)).map((o) => o.value) : [];
    return {
      type: "multiselect",
      ...base,
      options,
      ...(minItems !== undefined && { minItems }),
      ...(maxItems !== undefined && { maxItems }),
      ...(preset.length > 0 && { default: preset }),
    };
  }

  return unsupported(
    typeof prop.type === "string"
      ? `Fields of type "${prop.type}" cannot be shown here.`
      : "This field does not say what kind of answer it takes.",
  );
}

/**
 * Turns the form schema an agent sends (an object schema with flat, primitive `properties`) into fields, in the
 * schema's key order. It never throws: anything that is not such a schema gives `[]`, and a property it cannot draw
 * becomes an `unsupported` field that says why.
 */
export function schemaFields(schema: unknown): SchemaField[] {
  try {
    if (!isObject(schema) || !isObject(schema.properties)) return [];
    if (schema.type !== undefined && schema.type !== null && schema.type !== "object") return [];
    const properties = schema.properties;
    const required = new Set<unknown>(Array.isArray(schema.required) ? schema.required : []);
    return Object.keys(properties).map((key) => {
      try {
        return fieldOf(key, properties[key], required.has(key));
      } catch {
        return {
          type: "unsupported",
          key,
          label: key,
          required: required.has(key),
          reason: "This field could not be read.",
        };
      }
    });
  } catch {
    return [];
  }
}

// The same test a browser applies to <input type="email">, so every environment agrees.
const EMAIL =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
// What <input type="datetime-local"> holds: wall time with no zone, seconds optional.
const LOCAL_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3})\d*)?)?$/;
const ISO_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-](\d{2}):(\d{2}))$/;
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

function realDate(year: number, month: number, day: number): boolean {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
const realTime = (hours: number, minutes: number, seconds: number): boolean =>
  hours <= 23 && minutes <= 59 && seconds <= 59;

/** A date-time control's value as an ISO 8601 instant, or null when it is not a real moment. */
function instant(value: string): string | null {
  const iso = ISO_TIME.exec(value);
  if (iso) {
    const [, y, mo, d, h, mi, s, oh = "0", om = "0"] = iso;
    const real = realDate(+y, +mo, +d) && realTime(+h, +mi, +s) && realTime(+oh, +om, 0);
    return real && !Number.isNaN(Date.parse(value)) ? value : null;
  }
  const local = LOCAL_TIME.exec(value);
  if (!local) return null;
  const [, y, mo, d, h, mi, s = "0", ms = "0"] = local;
  if (!realDate(+y, +mo, +d) || !realTime(+h, +mi, +s)) return null;
  const date = new Date(0);
  date.setFullYear(+y, +mo - 1, +d);
  date.setHours(+h, +mi, +s, +ms.padEnd(3, "0"));
  if (Number.isNaN(date.getTime())) return null;
  const out = date.toISOString();
  return /^\d{4}-/.test(out) ? out : null; // years outside 0000–9999 are written in a form no date-time accepts
}

function isUri(value: string): boolean {
  if (/\s/.test(value)) return false;
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const amount = (n: number) => (n === 1 ? "one" : String(n));
const one = (key: string, value: SchemaValue): Record<string, SchemaValue> => Object.fromEntries([[key, value]]);
const fail = (error: string, values: Record<string, SchemaValue> = {}): SchemaRead => ({ values, error });
const rawText = (raw: SchemaRaw): string => (typeof raw.value === "string" ? raw.value : "");
const otherText = (raw: SchemaRaw): string => (typeof raw.other === "string" ? raw.other : "");

function readText(field: TextField, raw: SchemaRaw): SchemaRead {
  let value = rawText(raw);
  if (value.trim() === "") return field.required ? fail("Enter an answer") : { values: {} };
  if (field.format) value = value.trim(); // an address or a date never has spaces around it
  if (field.format === "email" && !EMAIL.test(value)) return fail("Enter an email address");
  if (field.format === "uri" && !isUri(value)) return fail("Enter a full address, such as https://example.com");
  if (field.format === "date") {
    const parts = DATE.exec(value);
    if (!parts) return fail("Enter a date as YYYY-MM-DD");
    if (!realDate(+parts[1], +parts[2], +parts[3])) return fail("That date does not exist");
  }
  if (field.format === "date-time") {
    const moment = instant(value);
    if (moment === null) return fail("Enter a date and a time");
    value = moment;
  }
  const length = [...value].length;
  if (field.minLength !== undefined && length < field.minLength)
    return fail(`At least ${plural(field.minLength, "character")}`);
  if (field.maxLength !== undefined && length > field.maxLength)
    return fail(`At most ${plural(field.maxLength, "character")}`);
  if (field.pattern !== undefined) {
    let pattern: RegExp | null = null;
    try {
      pattern = new RegExp(field.pattern, "u");
    } catch {
      // a pattern that does not compile cannot be checked: the agent gets the value as typed
    }
    if (pattern && !pattern.test(value)) return fail("This does not match the expected format");
  }
  return { values: one(field.key, value) };
}

function readNumber(field: NumberField, raw: SchemaRaw): SchemaRead {
  const text = rawText(raw).trim();
  const ask = field.integer ? "Enter a whole number" : "Enter a number";
  if (text === "") return field.required ? fail(ask) : { values: {} };
  const value = NUMBER.test(text) ? Number(text) : NaN;
  if (!Number.isFinite(value)) return fail(ask);
  if (field.integer && !Number.isInteger(value)) return fail(ask);
  if (field.integer && !Number.isSafeInteger(value)) return fail("That number is too large");
  if (field.min !== undefined && value < field.min) return fail(`Enter ${field.min} or more`);
  if (field.max !== undefined && value > field.max) return fail(`Enter ${field.max} or less`);
  return { values: one(field.key, value === 0 ? 0 : value) }; // never -0
}

const OTHER_EMPTY = "Type your own answer, or choose something else";

function readSelect(field: SelectField, raw: SchemaRaw): SchemaRead {
  if (field.other && raw.otherChosen) {
    const text = otherText(raw);
    return text.trim() === "" ? fail(OTHER_EMPTY) : { values: one(field.other.key, text) };
  }
  const value = rawText(raw);
  if (value.trim() === "") return field.required ? fail("Choose one") : { values: {} };
  if (!field.options.some((o) => o.value === value)) return fail("Choose one of the listed options");
  return { values: one(field.key, value) };
}

function readMultiselect(field: MultiselectField, raw: SchemaRaw): SchemaRead {
  const given: unknown[] = Array.isArray(raw.value) ? raw.value : typeof raw.value === "string" ? [raw.value] : [];
  const chosen = field.options.filter((o) => given.includes(o.value)).map((o) => o.value);
  const other = field.other && raw.otherChosen ? field.other : undefined;
  const text = other ? otherText(raw) : "";
  if (other && text.trim() === "") return fail(OTHER_EMPTY);
  const total = chosen.length + (other ? 1 : 0);
  if (total === 0) {
    if (!field.required) return { values: {} };
    // a required list is sent as an empty list, and is never enough: a required question needs at least one answer
    return fail(`Choose at least ${amount(Math.max(1, field.minItems ?? 1))}`, one(field.key, []));
  }
  if (field.minItems !== undefined && total < field.minItems) return fail(`Choose at least ${amount(field.minItems)}`);
  if (field.maxItems !== undefined && total > field.maxItems) return fail(`Choose at most ${amount(field.maxItems)}`);
  const entries: [string, SchemaValue][] = [[field.key, chosen]];
  if (other) entries.push([other.key, text]);
  return { values: Object.fromEntries(entries) };
}

/**
 * Reads one field: what goes into the answer under which key, or why it cannot be sent. Every rule of the field is
 * checked here and nowhere else. An empty optional field gives no key at all; a boolean always gives its key.
 */
export function readSchemaValue(field: SchemaField, raw: SchemaRaw): SchemaRead {
  const held: SchemaRaw = raw ?? { value: "" };
  if (field.type === "text") return readText(field, held);
  if (field.type === "number") return readNumber(field, held);
  if (field.type === "boolean") return { values: one(field.key, held.value === true || held.value === "true") };
  if (field.type === "select") return readSelect(field, held);
  if (field.type === "multiselect") return readMultiselect(field, held);
  return field.required ? fail("This question cannot be answered here") : { values: {} };
}

/** Reads a whole form. A field with no entry in `raw` is read as an empty control. */
export function readSchemaValues(fields: SchemaField[], raw: Record<string, SchemaRaw>): SchemaReadAll {
  const values: [string, SchemaValue][] = [];
  const errors: [string, string][] = [];
  for (const field of fields) {
    const held = Object.hasOwn(raw, field.key) ? raw[field.key] : { value: "" };
    const read = readSchemaValue(field, held);
    values.push(...Object.entries(read.values));
    if (read.error !== undefined) errors.push([field.key, read.error]);
  }
  return { values: Object.fromEntries(values), valid: errors.length === 0, errors: Object.fromEntries(errors) };
}
