<script lang="ts" generics="T">
  // A heading with a count over a list that folds after `limit` items (default 3), with a "Show N more" button that
  // becomes "Show fewer". Unfolding moves focus to the first item it revealed; folding leaves it on the button. With
  // no items, the group says so in one line (`empty`).
  // `expanded` behaves like a native Svelte input value: a press moves on even when it is not bound. An app that must
  // be able to refuse a change binds a function pair: bind:expanded={() => expanded, (next) => { if (ok) expanded = next; }}.
  import { tick, untrack, type Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { focusRevealed, ITEM_GROUP, itemGroupFold, itemGroupIds, type ItemGroupOptions } from "../core/ui/item-group";

  interface Props
    extends
      ItemGroupOptions<T, string | Snippet, Snippet<[T, number]>>,
      Omit<HTMLAttributes<HTMLDivElement>, "class" | "title"> {}
  let {
    title,
    items,
    item,
    itemKey,
    count,
    limit = 3,
    expanded = $bindable(),
    defaultExpanded,
    onExpandedChange,
    level = 3,
    empty = "Nothing here.",
    class: className,
    ...rest
  }: Props = $props();
  const base = $props.id();
  const ids = itemGroupIds(base);
  let own = $state(untrack(() => defaultExpanded ?? false));
  const open = $derived(expanded ?? own);
  const fold = $derived(itemGroupFold({ total: items.length, limit, expanded: open }));
  let list = $state<HTMLUListElement>();
  async function toggle() {
    const next = !open;
    const from = fold.shown;
    if (expanded === undefined) own = next;
    else expanded = next;
    onExpandedChange?.(next);
    if (!next) return;
    await tick();
    if (open) focusRevealed(list, from);
  }
</script>

<div {...rest} class={ITEM_GROUP.root(className)}>
  <svelte:element this={`h${level}`} id={ids.title} class={ITEM_GROUP.heading}>
    <span data-part="title" class={ITEM_GROUP.title}>
      {#if typeof title === "string"}{title}{:else}{@render title()}{/if}
    </span>
    <span data-part="count" class={ITEM_GROUP.count}>{count ?? items.length}</span>
  </svelte:element>
  {#if items.length === 0}
    <p data-part="empty" class={ITEM_GROUP.empty}>{empty}</p>
  {:else}
    <ul bind:this={list} id={ids.list} aria-labelledby={ids.title} data-part="items" class={ITEM_GROUP.list}>
      {#each items.slice(0, fold.shown) as it, i (itemKey ? itemKey(it, i) : i)}
        <li data-part="item" class={ITEM_GROUP.item}>{@render item(it, i)}</li>
      {/each}
    </ul>
  {/if}
  {#if fold.more}
    <button
      type="button"
      data-part="more"
      aria-expanded={open}
      aria-controls={ids.list}
      class={ITEM_GROUP.more}
      onclick={toggle}
    >
      {fold.more}
    </button>
  {/if}
</div>
