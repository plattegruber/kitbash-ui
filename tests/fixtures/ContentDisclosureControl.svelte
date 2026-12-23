<script lang="ts">
  import Disclosure from "../../src/svelte/Disclosure.svelte";
  let { open, onOpenChange, onCopy }: { open?: boolean; onOpenChange?: (open: boolean) => void; onCopy?: () => void } =
    $props();
</script>

{#snippet summary()}Ran 3 commands <button type="button" onclick={onCopy}>Copy</button> <a href="#log">log</a>{/snippet}
<Disclosure {summary} {open} {onOpenChange}>Body</Disclosure>
