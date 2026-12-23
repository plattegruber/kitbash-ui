"use client";

import { createElement, memo, useRef, type CSSProperties, type ReactElement, type ReactNode } from "react";
import {
  applyControlDefaults,
  childKeys,
  isEditableInput,
  textareaDefault,
  type StyleMap,
  type VChild,
  type VNode,
} from "../core/vnode";

const RENAME: Record<string, string> = {
  class: "className",
  for: "htmlFor",
  tabindex: "tabIndex",
  novalidate: "noValidate",
  minlength: "minLength",
  maxlength: "maxLength",
  readonly: "readOnly",
  inputmode: "inputMode",
  enterkeyhint: "enterKeyHint",
  autocomplete: "autoComplete",
  colspan: "colSpan",
  rowspan: "rowSpan",
};
// The core writes a true boolean attribute as "" (as HTML does); React wants `true` for these.
const BOOLEAN = new Set([
  "disabled",
  "hidden",
  "checked",
  "selected",
  "open",
  "readonly",
  "required",
  "multiple",
  "inert",
  "novalidate",
]);
/** On a server there is no element to hand anything to afterwards: defaults and `open` are written as React's own props. */
const onServer = () => typeof document === "undefined";
const camel = (s: string) => s.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

function toStyle(style: StyleMap): CSSProperties {
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(style)) if (v !== undefined) out[k.startsWith("--") ? k : camel(k)] = v;
  return out as CSSProperties;
}

const textOf = (node: VNode): string =>
  node.children.map((child) => (typeof child === "string" ? child : textOf(child))).join("");

/** The values of the options a `<select>` marks `selected`, in order, through any `<optgroup>`. */
function selectedValues(node: VNode, out: string[] = []): string[] {
  for (const child of node.children) {
    if (typeof child === "string") continue;
    if (child.tag === "optgroup") selectedValues(child, out);
    else if (child.tag === "option" && "selected" in child.attrs) out.push(String(child.attrs.value ?? textOf(child)));
  }
  return out;
}

/** `open` on `<details>` asks for it to be opened; it is not a state to hold. Stable, so React calls it once per request. */
const openDetails = (el: HTMLDetailsElement | null) => {
  if (el) el.open = true;
};

const sameMap = (a: Record<string, unknown> | undefined, b: Record<string, unknown> | undefined) => {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
};
/** Whether two VNodes describe the same markup. Only asked about form controls, which are small. */
function sameNode(a: VChild, b: VChild): boolean {
  if (a === b) return true;
  if (typeof a === "string" || typeof b === "string") return false;
  return (
    a.tag === b.tag &&
    a.key === b.key &&
    a.children.length === b.children.length &&
    sameMap(a.attrs, b.attrs) &&
    sameMap(a.style, b.style) &&
    a.children.every((child, i) => sameNode(child, b.children[i]))
  );
}

function attrProps(node: VNode, skip?: (name: string) => boolean): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node.attrs)) {
    if (skip?.(k)) continue;
    props[RENAME[k] ?? (k.startsWith("aria-") || k.startsWith("data-") ? k : camel(k))] =
      v === "" && BOOLEAN.has(k) ? true : v;
  }
  if (node.style) props.style = toStyle(node.style);
  return props;
}

/** Written again as attributes by hand: React drops a size, rows or cols below 1, and an untrusted schema can say anything. */
const RAW = ["size", "rows", "cols"];
/** Which of the hand-written attributes each control carries, so one that is no longer asked for is taken off. */
const written = new WeakMap<Element, string[]>();

function setAttr(el: Element, name: string, value: string | number | undefined) {
  if (value === undefined) {
    if (el.hasAttribute(name)) el.removeAttribute(name);
  } else if (el.getAttribute(name) !== String(value)) el.setAttribute(name, String(value));
}

/** Give a control the defaults its VNode writes, as the attributes the browser reads them from. */
function applyDefaults(el: Element, node: VNode) {
  const { attrs } = node;
  // the same code as the Svelte renderer runs (see `applyControlDefaults`): the reader's text and choice are never written
  applyControlDefaults(el, node, !written.has(el));
  const before = written.get(el) ?? [];
  const now = RAW.filter((name) => name in attrs);
  for (const name of before) if (!now.includes(name)) el.removeAttribute(name);
  for (const name of now) setAttr(el, name, attrs[name]);
  written.set(el, now);
}

/**
 * A form control (`input`, `textarea`, `select`). Drawn again only when its VNode says something new, so a control
 * the reader is typing in is not touched at all while the view around it updates.
 */
const Control = memo(
  function Control({ node }: { node: VNode }) {
    const { tag, attrs } = node;
    const editable = isEditableInput(node);
    const server = onServer();
    /** The element exists: from here on its defaults are written by `applyDefaults` alone, after the state is made the reader's. */
    const made = useRef(false);
    const props = attrProps(node, (k) => tag === "input" && (k === "checked" || (editable && k === "value")));
    if (server) {
      // no element to come back to: the page arrives with the defaults in its markup, as `toHtml` would write them
      if (editable && attrs.value !== undefined) props.defaultValue = attrs.value;
      if (tag === "textarea") props.defaultValue = textareaDefault(node);
    } else {
      props.ref = (el: Element | null) => {
        if (!el) return;
        applyDefaults(el, node);
        made.current = true;
      };
    }
    if (tag === "input") {
      // React ticks the box once, when it is made (and leaves a box it finds in the page as the reader left it)
      if ("checked" in attrs && !made.current) props.defaultChecked = true;
      return createElement(tag, props);
    }
    if (tag === "textarea") return createElement(tag, props);
    // The options never say `selected` to React, which would undo the reader's choice on every render: in the page
    // `applyDefaults` marks them; on a server the select names its choice, so the markup arrives with it.
    if (server) {
      const chosen = selectedValues(node);
      if ("multiple" in attrs) props.defaultValue = chosen;
      else if (chosen.length > 0) props.defaultValue = chosen[chosen.length - 1];
    }
    return createElement(tag, props, ...renderList(node.children));
  },
  (a, b) => sameNode(a.node, b.node),
);
const CONTROLS = new Set(["input", "textarea", "select"]);

/**
 * The element made for each VNode. A view that hands back the same VNode object gets the same element, and React
 * skips a subtree whose element is identical: an unchanged part of a long list costs nothing.
 */
const elements = new WeakMap<VNode, ReactElement>();

/**
 * Turn a core VNode (or a list of them) into React elements. VNodes are read as values that never change: rendering
 * the same VNode object again returns the element made for it the first time.
 *
 * Form controls are the reader's. What a view writes on them (`value` on an input, `checked`, `selected` on an
 * option, the text inside a textarea) is where the control starts and what `form.reset()` goes back to; rendering
 * again never overwrites what was typed or chosen. A default that changes later shows in a text control the reader
 * has not typed in; a box, a radio and a select keep what they show (give one a new `key` to start it over).
 * `open` on `<details>` opens it and is never taken back.
 */
export function render(node: VChild | VChild[]): ReactNode {
  if (Array.isArray(node)) return renderList(node);
  // alone, a node is keyed by its own key, if it has one
  return renderNode(node, typeof node !== "string" && node.key !== undefined ? `k:${node.key}` : null);
}

/**
 * Siblings, keyed by `childKeys`, as the Svelte renderer keys them: explicit and positional keys get different
 * prefixes, so a caller's key "1" can never meet sibling number 1, and a key that repeats is made unique.
 */
function renderList(list: VChild[]): ReactNode[] {
  const keys = childKeys(list);
  return list.map((c, i) => renderNode(c, keys[i]));
}

function renderNode(node: VChild, key: string | null): ReactNode {
  if (typeof node === "string") return node;
  const made = elements.get(node);
  // A node without a key of its own is a different element at a different position.
  if (made && made.key === key) return made;

  const { tag } = node;
  let element: ReactElement;
  if (CONTROLS.has(tag)) element = createElement(Control, key === null ? { node } : { key, node });
  else {
    const props = attrProps(node, (k) => (tag === "option" && k === "selected") || (tag === "details" && k === "open"));
    if (key !== null) props.key = key;
    if (tag === "details" && "open" in node.attrs) {
      // the page arrives with it open; in the page the attribute is the reader's, so React is told not to compare it
      if (onServer()) props.open = true;
      else props.ref = openDetails;
      props.suppressHydrationWarning = true;
    }
    element = createElement(tag, props, ...renderList(node.children));
  }
  elements.set(node, element);
  return element;
}

/** With `className` in place of the core's `class`, as React expects. */
export type ReactProps<P> = Omit<P, "class"> & { className?: string };
