<script lang="ts">
  import { onDestroy, type Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";
  import { TABS, nextTabIndex, type TabOptions } from "../core/ui/tabs";
  import { getTabs } from "./tabs-context";

  // Other attributes (aria-label for a tab that is only an icon, title, data-*) pass through to the button.
  type Own = "class" | "id" | "disabled" | "type" | "role" | "tabindex" | "onclick" | "onkeydown";
  interface Props extends TabOptions, Omit<HTMLButtonAttributes, Own> {
    children?: Snippet;
  }
  let { id, disabled, class: className, children, ...rest }: Props = $props();
  const tabs = getTabs();
  // The list decides which tab is current, so a disabled or missing selection falls back to an enabled tab. It reads
  // the id when it needs it: a tab kept in place with another id (an unkeyed list whose ids changed) stays current.
  onDestroy(
    tabs.register(
      () => id,
      () => !!disabled,
    ),
  );
  const isSelected = $derived(tabs.current === id);

  function onkeydown(e: KeyboardEvent & { currentTarget: HTMLButtonElement }) {
    const all = [...e.currentTarget.parentElement!.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)')];
    const next = nextTabIndex(e.key, all.indexOf(e.currentTarget), all.length);
    if (next === null) return;
    e.preventDefault();
    all[next].focus();
    // focus alone leaves a tab that is half out of a scrolling list where it is
    all[next].scrollIntoView?.({ block: "nearest", inline: "nearest" });
    tabs.select(all[next].dataset.tab!);
  }
</script>

<button
  {...rest}
  type="button"
  role="tab"
  id="{tabs.baseId}-tab-{id}"
  data-tab={id}
  aria-selected={isSelected}
  aria-controls="{tabs.baseId}-panel-{id}"
  tabindex={isSelected ? 0 : -1}
  data-selected={isSelected ? "" : undefined}
  {disabled}
  class={TABS.tab(className)}
  onclick={() => tabs.select(id)}
  {onkeydown}
>
  {@render children?.()}
  <span aria-hidden="true" class={TABS.marker}></span>
</button>
