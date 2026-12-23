<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { TABS, type TabListOptions } from "../core/ui/tabs";

  interface Props extends TabListOptions, Omit<HTMLAttributes<HTMLDivElement>, "class"> {
    children?: Snippet;
  }
  let { label, class: className, children, ...rest }: Props = $props();
</script>

<div role="tablist" aria-label={label} {...rest} class={TABS.list(className)}>{@render children?.()}</div>
