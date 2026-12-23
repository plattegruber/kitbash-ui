<script lang="ts">
  // A floor to click that takes the width it is given: the same panel as the React docs (src/docs/select-demos.tsx).
  import { FactoryFloor, Panel } from "@/svelte";
  import { describeChoice } from "../docs/select-samples";
  import { floorItems, type SimState } from "../docs/sim";
  import SceneScroll from "./SceneScroll.svelte";

  let { sim }: { sim: SimState } = $props();
  let selected = $state("build");
  const items = $derived(floorItems(sim.orders));
</script>

<Panel code="I-23" title="Select a station or an item; fit the width" flush>
  <div class="grid md:grid-cols-[1fr_14rem]">
    <SceneScroll class="p-3">
      <FactoryFloor
        fit
        unit={24}
        title="LINE 1 — MAIN"
        stations={sim.stations}
        {items}
        {selected}
        onSelect={(id) => (selected = id)}
      />
    </SceneScroll>
    <div class="flex flex-col gap-1 border-line p-3 text-sm max-md:border-t md:border-l">
      <span class="label text-ink-3">Selected</span>
      <span class="text-ink">{describeChoice(selected, sim.stations, sim.orders, items)}</span>
      <span class="mt-2 text-xs leading-5 text-ink-2">
        Click a station or a crate, or Tab into the floor, move with the arrow keys and press Enter. The drawing takes
        the width it is given.
      </span>
    </div>
  </div>
</Panel>
