<script lang="ts">
  import Disclosure from "../../src/svelte/Disclosure.svelte";
  let {
    open,
    defaultOpen,
    onOpenChange,
    rich = false,
  }: { open?: boolean; defaultOpen?: boolean; onOpenChange?: (open: boolean) => void; rich?: boolean } = $props();
</script>

{#snippet richSummary()}<b>Ran</b> 3 commands{/snippet}
<Disclosure
  summary={rich ? richSummary : "Thinking"}
  {open}
  {defaultOpen}
  {onOpenChange}
  name="steps"
  id="d1"
  class="mt-2"
>
  <p>Body text</p>
</Disclosure>
