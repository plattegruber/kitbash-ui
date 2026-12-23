<script lang="ts">
  import type { Snippet } from "svelte";
  import { icon } from "../core/ui/icon";
  import { STAT_HOW, statClass, statParts, type StatOptions } from "../core/ui/stat";
  import Tooltip from "./Tooltip.svelte";
  import View from "./View.svelte";

  // `children` is the slot under the value, typically a <Sparkline />.
  let { class: className, children, ...head }: StatOptions & { children?: Snippet } = $props();
  const parts = $derived(statParts(head));
</script>

<div class={statClass(className)}>
  {#if head.how}
    <div class={STAT_HOW.row}>
      <View node={parts.label} />
      <Tooltip content={head.how}>
        <button type="button" data-part="how" aria-label={STAT_HOW.name(head.label)} class={STAT_HOW.button}>
          <View node={icon({ name: "info" })} />
        </button>
      </Tooltip>
    </div>
  {:else}
    <View node={parts.label} />
  {/if}
  <View node={parts.figure} />
  {#if parts.note}<View node={parts.note} />{/if}
  {@render children?.()}
</div>
