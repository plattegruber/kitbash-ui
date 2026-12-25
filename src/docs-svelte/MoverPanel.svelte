<script lang="ts">
  // A cart, a drone and an agent that select, followed by a spotlight: the same panel as the React docs
  // (src/docs/select-demos.tsx).
  import { IsoScene, PanZoom, Panel, Segmented } from "@/svelte";
  import { describeMover, moverOptions, moverScene } from "../docs/movers";

  let selected = $state("cart-1");
</script>

<Panel code="I-26" title="Follow a cart, a drone or an agent" flush>
  <div class="grid md:grid-cols-[1fr_14rem]">
    <PanZoom
      label="The floor: drag to pan, pinch to zoom"
      spotlight={selected || undefined}
      class="h-80 border-line text-ink max-md:border-b md:border-r"
    >
      <IsoScene {...moverScene({ run: "running" })} onSelect={(id) => (selected = id)} />
    </PanZoom>
    <div class="flex flex-col gap-2 p-3 text-sm">
      <Segmented
        label="Follow"
        name="svelte-movers"
        size="sm"
        options={moverOptions}
        value={selected}
        onChange={(value) => (selected = value)}
        class="flex-wrap"
      />
      <span class="label text-ink-3">Selected</span>
      <span class="text-ink">{describeMover(selected)}</span>
      <span class="text-xs leading-5 text-ink-2">
        Press a mover in the drawing, or choose one here: the frame follows it round its route until you drag. A mover
        is not a stop for the keyboard, so the list is how a keyboard reaches it.
      </span>
    </div>
  </div>
</Panel>
