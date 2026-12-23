<script lang="ts">
  import { FactoryFloor, IsoScene } from "@/svelte";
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

{#if spec}
  <div id="box" hidden={spec.hidden} style="width: 1000px">
    {#if spec.kind === "floor"}
      <FactoryFloor {...spec.floor!} onSelect={() => {}} />
    {:else}
      <IsoScene
        label={spec.kind}
        extent={[8, 4, 3]}
        unit={40}
        parts={parts(spec.kind, spec.status, spec.convoy, spec.inner, spec)}
      />
    {/if}
  </div>
{/if}
