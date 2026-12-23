<script lang="ts">
  import Stat from "../../src/svelte/Stat.svelte";
  import StatRow from "../../src/svelte/StatRow.svelte";
  let { columns, ...rest }: { columns?: 2 | 3 | 4 | 6; class?: string; "aria-label"?: string } = $props();
</script>

<StatRow {columns} {...rest}>
  <Stat label="Shipped" value="12" />
  <Stat label="Waiting" value="2" />
  <Stat label="Running" value="3" />
</StatRow>
