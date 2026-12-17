/**
 * A tiny framework-free description of markup. Core functions return VNodes; each shell (React, Svelte, …)
 * has a ~30-line renderer for them, and `toHtml` turns them into a string for servers or plain pages.
 */
export type StyleMap = Record<string, string | number | undefined>;

export interface VNode {
  tag: string;
  /** Real DOM/SVG attribute names (`class`, `stroke-width`, `aria-label`). */
  attrs: Record<string, string | number>;
  /** CSS properties in kebab-case, including custom properties. */
  style?: StyleMap;
  /** Stable identity among siblings, so renderers keep elements (and their running animations) alive. */
  key?: string;
  children: VChild[];
}
export type VChild = VNode | string;

type AttrValue = string | number | boolean | null | undefined | StyleMap;
export type VInput = VChild | number | null | undefined | false | VInput[];

/** Create a VNode. Falsy attributes and children are dropped; `style` is an object; `key` is lifted out. */
export function h(tag: string, attrs?: Record<string, AttrValue> | null, ...children: VInput[]): VNode {
  const node: VNode = { tag, attrs: {}, children: [] };
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "key") node.key = String(v);
    else if (k === "style") node.style = v as StyleMap;
    else node.attrs[k] = v === true ? "" : (v as string | number);
  }
  const push = (c: VInput) => {
    if (Array.isArray(c)) c.forEach(push);
    else if (c !== null && c !== undefined && c !== false) node.children.push(typeof c === "number" ? String(c) : c);
  };
  children.forEach(push);
  return node;
}

const sameValues = (a: Record<string, unknown> | undefined, b: Record<string, unknown> | undefined) => {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
};

/**
 * `next`, with every subtree that describes the same markup as `prev` did at its place handed back as `prev`'s own
 * object. A renderer keeps what it made for a VNode it has seen before, so a view drawn again with little changed
 * (a scene on a dashboard that updates every second) costs a walk over plain objects rather than a new render.
 * Children are matched by `key` (a key that repeats, in order), and by position when they have none. Neither tree is
 * changed.
 */
export function reuse<T extends VChild>(prev: VChild | undefined, next: T): T {
  if (prev === undefined || prev === next || typeof prev === "string" || typeof next === "string") return next;
  if (prev.tag !== next.tag || prev.key !== next.key) return next;
  // a key that repeats among siblings is matched in order: the second "A" now with the second "A" before
  const keyed = new Map<string, VNode[]>();
  for (const c of prev.children)
    if (typeof c !== "string" && c.key !== undefined) keyed.set(c.key, [...(keyed.get(c.key) ?? []), c]);
  const met = new Map<string, number>();
  let same =
    prev.children.length === next.children.length &&
    sameValues(prev.attrs, next.attrs) &&
    sameValues(prev.style, next.style);
  let moved = false;
  const children = next.children.map((c, i) => {
    let old: VChild | undefined = prev.children[i];
    if (typeof c !== "string" && c.key !== undefined) {
      const n = met.get(c.key) ?? 0;
      met.set(c.key, n + 1);
      old = keyed.get(c.key)?.[n];
    }
    const kept = reuse(old, c);
    if (kept !== prev.children[i]) same = false;
    if (kept !== c) moved = true;
    return kept;
  });
  if (same) return prev as T;
  return (moved ? { ...(next as VNode), children } : next) as T;
}

/**
 * The key a renderer gives each child of a list, unique among them: `t:<i>` for text, `i:<i>` for a node without a
 * key, `k:<key>` for one with. A key that repeats among siblings (two items with one id) is made unique rather than
 * left to the framework, which would throw (Svelte) or warn (React): the n-th repeat is `k:<key>~<n>`. Every renderer
 * keys children with this, so a list draws the same in each shell, duplicates and all.
 */
export function childKeys(children: readonly VChild[]): string[] {
  const used = new Set<string>();
  const repeats = new Map<string, number>();
  return children.map((c, i) => {
    if (typeof c === "string") return `t:${i}`;
    if (c.key === undefined) return `i:${i}`;
    const base = `k:${c.key}`;
    let key = base;
    let n = repeats.get(base) ?? 0;
    // a sibling whose own key reads like a repeat ("A~1") is passed over too: every key in the list stays unique
    while (used.has(key)) key = `${base}~${++n}`;
    repeats.set(base, n);
    used.add(key);
    return key;
  });
}

/** `{ width: "4px", "--x": 1 }` → `"width:4px;--x:1"` */
export function styleToString(style: StyleMap | undefined) {
  if (!style) return "";
  return Object.entries(style)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}:${v}`)
    .join(";");
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Elements that never have content: HTML has no closing tag for them (`<br></br>` would read as two breaks). */
const VOID = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

/** Serialise a VNode to an HTML/SVG string. */
export function toHtml(node: VChild): string {
  if (typeof node === "string") return esc(node);
  let attrs = "";
  for (const [k, v] of Object.entries(node.attrs)) attrs += ` ${k}="${esc(String(v))}"`;
  if (node.tag === "svg" && !("xmlns" in node.attrs)) attrs += ` xmlns="http://www.w3.org/2000/svg"`;
  const style = styleToString(node.style);
  if (style) attrs += ` style="${esc(style)}"`;
  if (VOID.has(node.tag)) return `<${node.tag}${attrs}>`;
  return `<${node.tag}${attrs}>${node.children.map(toHtml).join("")}</${node.tag}>`;
}

/** Input types whose `value` is what the control submits, never something the reader edits: it stays the view's. */
const FIXED_VALUE = new Set(["button", "checkbox", "hidden", "image", "radio", "reset", "submit"]);

/** Whether `value` on this `<input>` VNode is text the reader edits (a default), not a fixed value the view owns. Types are read as written, in lower case. */
export const isEditableInput = (node: VNode) => node.tag === "input" && !FIXED_VALUE.has(String(node.attrs.type));

/** What the browser reads as the default of a `<textarea>`: the text directly inside it. */
export const textareaDefault = (node: VNode) => node.children.filter((child) => typeof child === "string").join("");

/** Whether each `<option>` of a `<select>` VNode is written `selected`, in document order, through any `<optgroup>`. */
function optionDefaults(node: VNode, out: boolean[] = []): boolean[] {
  for (const child of node.children) {
    if (typeof child === "string") continue;
    if (child.tag === "optgroup") optionDefaults(child, out);
    else if (child.tag === "option") out.push("selected" in child.attrs);
  }
  return out;
}

/**
 * Give a live form control the defaults its VNode writes; both renderers call this, so they cannot disagree. What a
 * view writes on a control (`value` on a text input, the text inside a textarea, `checked`, `selected` on an option)
 * is where the control starts and what `form.reset()` goes back to, never a state the view holds. `first`: the
 * element has just been made, or found in a page that came from a server.
 *
 * - A text input gets the `value` attribute and a textarea its text. The browser shows a new default only while the
 *   reader has typed nothing.
 * - A box, a radio and the options of a select start as written and from then on keep what they show: a default
 *   that changes later is only what reset goes back to. (The browser alone would let a default that moves to
 *   another radio or option take the reader's choice away.) To change one from the view, give it a new `key`.
 */
export function applyControlDefaults(el: Element, node: VNode, first: boolean): void {
  const { attrs } = node;
  if (el.localName === "input") {
    const input = el as HTMLInputElement;
    if (isEditableInput(node)) {
      const value = attrs.value === undefined ? null : String(attrs.value);
      if (value === null) input.removeAttribute("value");
      else if (input.getAttribute("value") !== value) input.setAttribute("value", value);
    }
    if (input.type === "checkbox" || input.type === "radio") {
      const want = "checked" in attrs;
      // Assigning `checked`, even its own value, tells the browser the state is no longer the attribute's to change:
      // a box that already exists keeps what it shows; one that was just made takes the default.
      if (!first) input.checked = input.checked;
      if (input.defaultChecked !== want) input.defaultChecked = want;
    }
  } else if (el.localName === "textarea") {
    const area = el as HTMLTextAreaElement;
    const text = textareaDefault(node);
    if (area.defaultValue !== text) area.defaultValue = text;
  } else if (el.localName === "select") {
    const options = Array.from((el as HTMLSelectElement).options);
    const wants = optionDefaults(node);
    // An option cannot be told to keep its state (assigning `selected` its own value does not count as a choice),
    // so a default that moves would move the choice with it: what is selected now is put back afterwards.
    const shown = first ? null : options.map((option) => option.selected);
    let moved = false;
    options.forEach((option, i) => {
      const want = wants[i] === true;
      if (option.defaultSelected === want) return;
      option.defaultSelected = want;
      moved = true;
    });
    if (shown && moved)
      options.forEach((option, i) => {
        if (option.selected !== shown[i]) option.selected = shown[i];
      });
  }
}
