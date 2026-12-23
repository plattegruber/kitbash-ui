<script lang="ts">
  // A section that opens and closes, whose header row also holds actions that stay pressable while it is closed. The
  // toggle is a native <button> inside the heading; the body is `hidden` while closed. With no children, the title
  // is shown without a toggle: for a body only some items have, pass `children={has ? body : undefined}` with a
  // snippet declared beside the tag (content inside the tag is always a body). For a plain section with nothing
  // beside its title, use Disclosure (native <details>).
  // Controlled, a press is a request, as in React: `onOpenChange` is told, and the toggle follows `open` as the parent
  // has it. Bound (bind:open), the press writes the binding too; a function pair can refuse it:
  // bind:open={() => open, (next) => { if (ok) open = next; }}. Not bound, it stays as the prop says until the app
  // applies the change.
  import { untrack, type Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { COLLAPSIBLE, collapsibleIds, type CollapsibleOptions } from "../core/ui/collapsible";
  import { icon } from "../core/ui/icon";
  import View from "./View.svelte";

  interface Props
    extends CollapsibleOptions<string | Snippet>, Omit<HTMLAttributes<HTMLDivElement>, "class" | "title"> {
    children?: Snippet;
  }
  let {
    title,
    actions,
    detail,
    open = $bindable(),
    // What the parent passes. Svelte gives a prop that is written to a local copy when it is not bound; this name is
    // never written, so it reads the parent's value, and an unbound `open` does not move on by itself.
    open: given,
    defaultOpen,
    onOpenChange,
    level = 3,
    class: className,
    children,
    ...rest
  }: Props = $props();
  const base = $props.id();
  const ids = collapsibleIds(base);
  let own = $state(untrack(() => defaultOpen ?? false));
  const shown = $derived(given ?? own);
  function toggle() {
    const next = !shown;
    if (given === undefined) own = next;
    else open = next;
    onOpenChange?.(next);
  }
</script>

{#snippet content(part: string | Snippet)}{#if typeof part === "string"}{part}{:else}{@render part()}{/if}{/snippet}

{#snippet titleText()}
  <span data-part="title" class={COLLAPSIBLE.title}>
    {@render content(title)}
  </span>
{/snippet}

<div {...rest} class={COLLAPSIBLE.root(className)}>
  <div data-part="header" class={COLLAPSIBLE.header}>
    <svelte:element this={`h${level}`} id={ids.title} class={COLLAPSIBLE.heading}>
      {#if children}
        <button
          type="button"
          aria-expanded={shown}
          aria-controls={ids.body}
          class={COLLAPSIBLE.toggle}
          onclick={toggle}
        >
          <View node={icon({ name: "chevron-right", class: COLLAPSIBLE.chevron })} />
          {@render titleText()}
        </button>
      {:else}
        <span class={COLLAPSIBLE.still}>
          <span aria-hidden="true" class={COLLAPSIBLE.gap}></span>
          {@render titleText()}
        </span>
      {/if}
    </svelte:element>
    {#if actions}<div data-part="actions" class={COLLAPSIBLE.actions}>{@render content(actions)}</div>{/if}
  </div>
  {#if detail}
    <div data-part="detail" class={COLLAPSIBLE.detail}>
      {@render content(detail)}
    </div>
  {/if}
  {#if children}
    <div id={ids.body} data-part="body" hidden={!shown} class={COLLAPSIBLE.body}>{@render children()}</div>
  {/if}
</div>
