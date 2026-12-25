<script lang="ts">
  import { DataTable, Dialog, Disclosure, FactoryFloor, IsoScene, PanZoom } from "@/svelte";
  import { flushSync } from "svelte";
  import { extentOf, sceneParts, TABLE_COLUMNS, tableRows, type MotionSpec } from "./scene";

  let spec = $state<MotionSpec | null>(null);
  // tanks, table: a press selects the tank or the row, as an app would
  const choose = (selected: string) => {
    if (spec) spec = { ...spec, selected };
  };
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
  {:else if spec.kind === "table"}
    <DataTable label="Rows" columns={TABLE_COLUMNS} rows={tableRows(spec)} selected={spec.selected} onSelect={choose} />
  {:else}
    <IsoScene
      label={spec.kind}
      extent={extentOf(spec)}
      unit={spec.unit ?? 40}
      parts={sceneParts(spec)}
      onSelect={spec.kind === "tanks"
        ? choose
        : spec.kind === "group" || spec.kind === "movers"
          ? (id) => (window.picked = [...(window.picked ?? []), id])
          : undefined}
    />
  {/if}
{/snippet}

{#snippet box(spec: MotionSpec)}
  <div id="box" hidden={spec.hidden} style="width: 1000px">
    {#if spec.pan}
      <PanZoom label="The yard" spotlight={spec.pan.spotlight} style="height: {spec.pan.height}px">
        {@render drawing(spec)}
      </PanZoom>
    {:else}
      {@render drawing(spec)}
    {/if}
  </div>
{/snippet}

{#if spec?.wrap === "details"}
  <details id="wrap">
    <summary>Floor</summary>
    {@render box(spec)}
  </details>
{:else if spec?.wrap === "dialog"}
  <Dialog open={!!spec.open} title="Floor" onClose={() => {}}>
    <div id="wrap">{@render box(spec)}</div>
  </Dialog>
{:else if spec?.wrap === "disclosure"}
  <Disclosure id="wrap" summary="Floor">
    {@render box(spec)}
  </Disclosure>
{:else if spec}
  {@render box(spec)}
{/if}
