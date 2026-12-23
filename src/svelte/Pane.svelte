<script lang="ts">
  // One region of Panes. It scrolls on its own and the keyboard can scroll it (`scroll`, default true).
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { PANES, type PaneOptions } from "../core/ui/panes";

  interface Props extends PaneOptions, Omit<HTMLAttributes<HTMLElement>, "class"> {
    children?: Snippet;
  }
  let { label, scroll = true, collapsed, class: className, children, ...rest }: Props = $props();
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<svelte:element
  this={label ? "section" : "div"}
  aria-label={label}
  tabindex={scroll ? 0 : undefined}
  {...rest}
  hidden={collapsed || rest.hidden}
  class={PANES.pane({ scroll, class: className })}
>
  {@render children?.()}
</svelte:element>
