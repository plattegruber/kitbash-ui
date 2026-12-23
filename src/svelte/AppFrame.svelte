<script lang="ts">
  // A full-height app layout in which one region scrolls: bar on top, optional aside, content above a pinned dock.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { APP_FRAME, type AppFrameOptions } from "../core/ui/frame";

  interface Props extends AppFrameOptions<string | Snippet>, Omit<HTMLAttributes<HTMLDivElement>, "class"> {
    children?: Snippet;
  }
  let {
    bar,
    aside,
    side,
    dock,
    scroll = true,
    landmarks = true,
    class: className,
    children,
    ...rest
  }: Props = $props();
</script>

{#snippet content(part: string | Snippet)}{#if typeof part === "string"}{part}{:else}{@render part()}{/if}{/snippet}

<div {...rest} class={APP_FRAME.root(className)}>
  {#if bar}
    <svelte:element this={landmarks ? "header" : "div"} data-part="bar" class={APP_FRAME.bar}>
      {@render content(bar)}
    </svelte:element>
  {/if}
  <div class={APP_FRAME.body}>
    {#if aside}
      <svelte:element this={landmarks ? "aside" : "div"} data-part="aside" class={APP_FRAME.aside(side)}>
        {@render content(aside)}
      </svelte:element>
    {/if}
    <svelte:element this={landmarks ? "main" : "div"} data-part="main" class={APP_FRAME.main}>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div data-part="content" tabindex={scroll ? 0 : undefined} class={scroll ? APP_FRAME.scroll : APP_FRAME.fill}>
        {@render children?.()}
      </div>
      {#if dock}<div data-part="dock" class={APP_FRAME.dock}>{@render content(dock)}</div>{/if}
    </svelte:element>
  </div>
</div>
