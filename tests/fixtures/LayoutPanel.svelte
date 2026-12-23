<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import Panel from "../../src/svelte/Panel.svelte";
  let {
    actions = false,
    footer = false,
    rich = false,
    title,
    ...rest
  }: Omit<HTMLAttributes<HTMLElement>, "class"> & {
    title?: string;
    rich?: boolean;
    code?: string;
    actions?: boolean;
    footer?: boolean;
    flush?: boolean;
    fill?: boolean;
    scroll?: boolean;
    level?: 2 | 3 | 4 | 5;
    class?: string;
  } = $props();
</script>

{#snippet richTitle()}<b>Runs</b>{/snippet}
{#snippet actionsSlot()}<button>Rerun</button>{/snippet}
{#snippet footerSlot()}<span>3 of 12</span>{/snippet}

<Panel
  {...rest}
  title={rich ? richTitle : title}
  actions={actions ? actionsSlot : undefined}
  footer={footer ? footerSlot : undefined}
>
  <p>Body</p>
</Panel>
