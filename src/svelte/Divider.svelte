<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import { DIVIDER, type DividerOptions } from "../core/ui/divider";

  let {
    label,
    class: className,
    ...rest
  }: DividerOptions & Omit<HTMLAttributes<HTMLElement>, "class" | "children"> = $props();
</script>

{#if label}
  <div role="separator" aria-label={label} {...rest} class={DIVIDER.root(className)}>
    <span data-part="label" aria-hidden="true" class={DIVIDER.label}>{label}</span>
  </div>
{:else}
  <hr {...rest} class={DIVIDER.rule(className)} />
{/if}
