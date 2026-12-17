<script module lang="ts">
  import { applyControlDefaults, isEditableInput, textareaDefault, type VNode } from "../core/vnode";

  /** Elements that never have content: rendered without a children block. */
  const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
  const CONTROL = new Set(["input", "textarea", "option", "details"]);

  /**
   * Form controls are the reader's. What a view writes on them (`value` on an input, `checked`, `selected` on an
   * option) is where the control starts and what `form.reset()` goes back to: those are left out here and written
   * by `control` (the code the React renderer runs too), so rendering again never overwrites what was typed or chosen.
   */
  function controlAttrs(node: VNode): Record<string, unknown> {
    const { tag, attrs } = node;
    const out: Record<string, unknown> = {};
    const editable = isEditableInput(node);
    for (const key in attrs) {
      const v = attrs[key];
      if (tag === "input" && (key === "checked" || (editable && key === "value"))) continue;
      if (tag === "option" && key === "selected") continue;
      // asked for through `opener`, so a view that stops passing it does not close what is open
      if (tag === "details" && key === "open") continue;
      // as text, a number is written as an attribute: the property (`minLength`, `rows`, `size`) throws on a value it dislikes
      out[key] = typeof v === "number" && key !== "value" ? String(v) : v;
    }
    return out;
  }
  // On a server no action runs: the attributes go out as the view wrote them, which is the markup `toHtml` makes.
  const onServer = () => typeof document === "undefined";
  const attrsOf = (n: VNode) => (onServer() || !CONTROL.has(n.tag) ? n.attrs : controlAttrs(n));
  /** A textarea's text goes out in the markup from a server (Svelte writes `value` inside it); in the page `control` writes it. */
  const serverText = (n: VNode) => (onServer() ? textareaDefault(n) : undefined);

  /** Hands an `<input>`, a `<textarea>` or a `<select>` the defaults of its VNode, when it appears and whenever the VNode is a new one. */
  function control(el: Element, node: VNode) {
    applyControlDefaults(el, node, true);
    return { update: (next: VNode) => applyControlDefaults(el, next, false) };
  }

  /** `open` on `<details>` asks for it to be opened; it is not a state to hold. Runs when the request appears, not on every render. */
  function opener(el: HTMLDetailsElement, open: boolean) {
    let asked = false;
    const apply = (wanted: boolean) => {
      if (wanted && !asked) el.open = true;
      asked = wanted;
    };
    apply(open);
    return { update: apply };
  }
</script>

<script lang="ts">
  // Turns a core VNode (or a list of them) into DOM. Keyed, so elements and their running animations survive updates.
  import { untrack } from "svelte";
  import { childKeys, styleToString, type VChild } from "../core/vnode";
  import Self from "./View.svelte";

  let { node, svg: inherited = false }: { node: VChild | VChild[]; svg?: boolean } = $props();
  // Whether this stands inside an <svg> is settled when it is made: it never moves out of one. Read once, so the
  // elements of a tree do not hang on their parents (a new root would otherwise have every one of them checked again).
  const svg = untrack(() => inherited);
  // unique among siblings, as the React renderer keys them: a key that repeats would otherwise throw
  const keys = $derived(childKeys(Array.isArray(node) ? node : typeof node === "string" ? [] : node.children));
</script>

{#if Array.isArray(node)}{#each node as c, i (keys[i])}<Self node={c} {svg} />{/each}{:else if typeof node === "string"}{node}{:else if node.tag === "input"}<svelte:element this={node.tag} {...attrsOf(node)} use:control={node} style={styleToString(node.style) || undefined} />{:else if VOID.has(node.tag)}<svelte:element this={node.tag} {...attrsOf(node)} style={styleToString(node.style) || undefined} />{:else if node.tag === "textarea"}<textarea {...attrsOf(node)} value={serverText(node)} use:control={node} style={styleToString(node.style) || undefined}></textarea>{:else if node.tag === "select"}<select {...attrsOf(node)} use:control={node} style={styleToString(node.style) || undefined}>{#each node.children as c, i (keys[i])}<Self node={c} {svg} />{/each}</select>{:else if node.tag === "details"}<details {...attrsOf(node)} use:opener={"open" in node.attrs} style={styleToString(node.style) || undefined}>{#each node.children as c, i (keys[i])}<Self node={c} {svg} />{/each}</details>{:else}{@const inSvg = svg || node.tag === "svg"}<svelte:element this={node.tag} xmlns={inSvg ? "http://www.w3.org/2000/svg" : undefined} {...attrsOf(node)} style={styleToString(node.style) || undefined}>{#each node.children as c, i (keys[i])}<Self node={c} svg={inSvg} />{/each}</svelte:element>{/if}
