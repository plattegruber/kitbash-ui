<script lang="ts">
  // A hall to pan and zoom, a critter at each station: the same panel as the React docs (src/docs/select-demos.tsx).
  import { IsoScene, PanZoom, Panel, Segmented } from "@/svelte";
  import { crewScene, crewSpotlights } from "../docs/crew";
  import { describeChoice } from "../docs/select-samples";
  import type { SimState } from "../docs/sim";

  let { sim }: { sim: SimState } = $props();
  let selected = $state("build");
  let spotlight = $state("");
  let zoom = $state("fitted");
</script>

<Panel code="I-25" title="Pan and zoom a hall; a critter at each station" flush>
  <PanZoom
    label="The hall: drag to pan, pinch to zoom"
    spotlight={spotlight || undefined}
    onViewChange={({ scale, fitted }) => (zoom = fitted ? "fitted" : `${Math.round(scale * 100)}%, yours`)}
    class="h-96 border-b border-line text-ink"
  >
    <IsoScene {...crewScene({ stations: sim.stations, selected })} onSelect={(id) => (selected = id)} />
  </PanZoom>
  <div class="flex flex-wrap items-center gap-x-4 gap-y-2 p-3">
    <Segmented
      label="Spotlight"
      name="svelte-spotlight"
      size="sm"
      max={3}
      options={crewSpotlights(sim.stations)}
      value={spotlight}
      onChange={(value) => (spotlight = value)}
    />
    <span class="text-xs leading-5 text-ink-2">
      Selected: <span class="text-ink">{describeChoice(selected, sim.stations, [], [])}</span>. View:
      <span class="num text-ink">{zoom}</span>. Drag or scroll to pan; pinch, or scroll with Ctrl or ⌘ held, to zoom
      about the pointer. A spotlight moves the view while it is not yours; Fit gives it back.
    </span>
  </div>
</Panel>
