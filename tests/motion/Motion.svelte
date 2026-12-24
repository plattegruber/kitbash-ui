<script lang="ts">
  import { FactoryFloor, IsoScene, PanZoom } from "@/svelte";
  import { flushSync } from "svelte";
  import { parts, type MotionSpec } from "./scene";

  let spec = $state<MotionSpec | null>(null);
  window.motion = {
    show: (next) => {
      spec = next;
      flushSync();
    },
  };
</script>

{#snippet drawing(spec: MotionSpec)}
  {#if spec.kind === "floor"}
    <FactoryFloor {...spec.floor!} onSelect={() => {}} />
  {:else}
    <IsoScene
      label={spec.kind}
      extent={[8, 4, 3]}
      unit={spec.unit ?? 40}
      parts={parts(spec.kind, spec.status, spec.convoy, spec.inner, spec)}
    />
  {/if}
{/snippet}

{#if spec}
  <div id="box" hidden={spec.hidden} style="width: 1000px">
    {#if spec.pan}
      <PanZoom label="The yard" spotlight={spec.pan.spotlight} style="height: {spec.pan.height}px">
        {@render drawing(spec)}
      </PanZoom>
    {:else}
      {@render drawing(spec)}
    {/if}
  </div>
{/if}
