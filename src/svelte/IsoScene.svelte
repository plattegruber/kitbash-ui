<script lang="ts">
  // The isometric canvas. Pass `parts` built with the core's iso* functions, in any order.
  import { attachMotion } from "../core/iso/motion";
  import { isoScene, type IsoSceneProps } from "../core/iso/scene";
  import { attachSelect, type SelectHandlers } from "../core/ui/selectable";
  import View from "./View.svelte";

  let { onSelect, ...props }: Omit<IsoSceneProps, "selectable"> & SelectHandlers = $props();
  const id = $props.id();
  let el: HTMLDivElement;
  $effect(() => attachSelect(el, { onSelect: (id) => onSelect?.(id) }));
  $effect(() => attachMotion(el));
</script>

<div bind:this={el} class="contents"><View node={isoScene({ ...props, selectable: !!onSelect }, `bl${id}`)} /></div>
