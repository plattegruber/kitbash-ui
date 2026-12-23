<script lang="ts">
  import Tooltip from "../../src/svelte/Tooltip.svelte";
  let { swap = false, rich = false, openDelay }: { swap?: boolean; rich?: boolean; openDelay?: number } = $props();
</script>

{#snippet richContent()}Shortcut: <kbd>R</kbd>{/snippet}

<Tooltip content={rich ? richContent : "Shortcut: R"} {openDelay}>
  {#if swap}
    <button id="second">Second</button>
  {:else}
    <input id="first" aria-describedby="hint" />
  {/if}
</Tooltip>
<p id="hint">Hint</p>
