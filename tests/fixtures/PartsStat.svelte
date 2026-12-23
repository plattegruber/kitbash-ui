<script lang="ts">
  import Stat from "../../src/svelte/Stat.svelte";
  import type { StatOptions } from "../../src/core/ui/stat";
  let props: StatOptions = $props();
</script>

<Stat {...props}><span data-testid="slot">slot</span></Stat>
