<script lang="ts">
  // Components: five stats in rows of three, the short last row left open; then six across, each saying how it is counted.
  import { Meter, Sparkline, Stat, StatRow } from "@/svelte";
  import { STAT_ROW_SAMPLES, STAT_ROW_TEXT, STAT_SIX_SAMPLES } from "../docs/work-samples";
</script>

<StatRow columns={3}>
  {#each STAT_ROW_SAMPLES as s (s.label)}<Stat {...s} />{/each}
</StatRow>
<p class="border-t border-line px-3.5 py-3 text-sm leading-6 text-ink-2">{STAT_ROW_TEXT.note}</p>
<StatRow columns={6} class="border-t border-line">
  {#each STAT_SIX_SAMPLES as { spark, meter, ...s } (s.label)}
    <Stat {...s}>
      {#if spark}<Sparkline height={18} {...spark} />{/if}
      {#if meter}<Meter size="sm" hideLabel {...meter} />{/if}
    </Stat>
  {/each}
</StatRow>
<p class="border-t border-line px-3.5 py-3 text-sm leading-6 text-ink-2">{STAT_ROW_TEXT.six}</p>
