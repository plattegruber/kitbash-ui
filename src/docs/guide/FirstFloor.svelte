<script lang="ts">
  import { FactoryFloor } from "@/svelte";
  import { JOBS, STATIONS, toItems, type Job } from "./line";

  let { jobs = JOBS, following }: { jobs?: Job[]; following?: string } = $props();
  let selected = $state<string>();
</script>

<FactoryFloor
  stations={STATIONS}
  items={toItems(jobs)}
  highlight={following}
  {selected}
  onSelect={(id) => (selected = selected === id ? undefined : id)}
  unit={24}
/>
