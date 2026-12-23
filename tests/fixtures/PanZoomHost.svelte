<script lang="ts">
  import type { PanZoomState } from "../../src/core/ui/pan-zoom";
  import PanZoom from "../../src/svelte/PanZoom.svelte";
  let {
    label = "The yard",
    spotlight,
    maxZoom,
    onViewChange,
    things = [],
  }: {
    label?: string;
    spotlight?: string;
    maxZoom?: number;
    onViewChange?: (state: PanZoomState) => void;
    things?: string[];
  } = $props();
</script>

<PanZoom {label} {spotlight} {maxZoom} {onViewChange} class="h-96" id="yard" data-kind="scene">
  {#each things as id (id)}<button type="button" data-select={id}>{id}</button>{/each}
</PanZoom>
