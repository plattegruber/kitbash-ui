<script lang="ts">
  // Bound, as Svelte controls it; a function binding whose setter may refuse the change.
  import Disclosure from "../../src/svelte/Disclosure.svelte";
  let { allow = true, onOpenChange }: { allow?: boolean; onOpenChange?: (open: boolean) => void } = $props();
  let open = $state(false);
</script>

<Disclosure
  summary="Thinking"
  bind:open={
    () => open,
    (next) => {
      if (allow) open = next ?? false;
    }
  }
  {onOpenChange}
>
  Body
</Disclosure>
<output>{open ? "open" : "closed"}</output>
<button type="button" onclick={() => (open = !open)}>Flip</button>
