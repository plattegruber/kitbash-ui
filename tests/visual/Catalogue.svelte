<script lang="ts">
  // The Svelte shell's drawing of the catalogue: the same frame and items as react.tsx.
  import {
    Critter,
    CycleStrip,
    FactoryFloor,
    FlowRibbon,
    IsoScene,
    LoadMatrix,
    RunTape,
    Sparkline,
    TaskGraph,
    Timeline,
    TrendChart,
    YieldGauge,
  } from "@/svelte";
  import type { Component } from "svelte";
  import type { ChartName, Shot } from "./catalogue";
  import { PAGE_STYLE, SHOT_CLASS, SHOT_STYLE } from "./frame";

  let { shots }: { shots: Shot[] } = $props();
  const CHARTS: Record<ChartName, Component<any>> = {
    trend: TrendChart,
    sparkline: Sparkline,
    matrix: LoadMatrix,
    cycle: CycleStrip,
    flow: FlowRibbon,
    gauge: YieldGauge,
    tape: RunTape,
    timeline: Timeline,
    graph: TaskGraph,
  };
</script>

<main style={PAGE_STYLE}>
  {#each shots as shot (shot.name)}
    <section data-shot={shot.name} data-once={shot.once || undefined} class={SHOT_CLASS} style={SHOT_STYLE}>
      {#each shot.items as item, i (i)}
        {#if item.kind === "scene" && item.width}
          <div style="width: {item.width}px"><IsoScene {...item.scene} /></div>
        {:else if item.kind === "scene"}
          <IsoScene {...item.scene} />
        {:else if item.kind === "floor"}
          <FactoryFloor {...item.floor} />
        {:else if item.kind === "critter"}
          <Critter {...item.critter} />
        {:else}
          {@const Chart = CHARTS[item.chart]}
          <div style="width: {item.width}px"><Chart {...item.props} /></div>
        {/if}
      {/each}
    </section>
  {/each}
</main>
