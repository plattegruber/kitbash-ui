<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { PANEL, type PanelOptions } from "../core/ui/panel";

  interface Props extends PanelOptions<string | Snippet>, Omit<HTMLAttributes<HTMLElement>, "title" | "class"> {
    children?: Snippet;
  }
  let {
    title,
    code,
    actions,
    footer,
    flush,
    grain,
    fill,
    scroll,
    level = 3,
    class: className,
    children,
    ...rest
  }: Props = $props();
</script>

{#snippet content(part: string | Snippet)}{#if typeof part === "string"}{part}{:else}{@render part()}{/if}{/snippet}

<section {...rest} class={PANEL.root({ grain, fill, scroll, footer: !!footer, class: className })}>
  {#each PANEL.ticks as tick}<span aria-hidden="true" class={tick}></span>{/each}
  {#if title || code || actions}
    <header data-part="header" class={PANEL.header}>
      {#if code}<span data-part="code" class={PANEL.code}>{code}</span>{/if}
      {#if title}
        <svelte:element this={`h${level}`} data-part="title" class={PANEL.title}>
          {@render content(title)}
        </svelte:element>
      {/if}
      {#if actions}<div data-part="actions" class={PANEL.actions}>{@render content(actions)}</div>{/if}
    </header>
  {/if}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div data-part="body" tabindex={scroll ? 0 : undefined} class={PANEL.body({ flush, fill, scroll, footer: !!footer })}>
    {@render children?.()}
  </div>
  {#if footer}<footer data-part="footer" class={PANEL.footer}>{@render content(footer)}</footer>{/if}
</section>
