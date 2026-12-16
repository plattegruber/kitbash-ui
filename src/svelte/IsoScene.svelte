<script lang="ts">
  // The isometric canvas. Pass `parts` built with the core's iso* functions, in any order.
  import { attachMotion } from "../core/iso/motion";
  import { isoScene, type IsoSceneProps } from "../core/iso/scene";
  import { attachSelect, type SelectHandlers } from "../core/ui/selectable";
  import { reuse, type VNode } from "../core/vnode";
  import View from "./View.svelte";

  let { onSelect, ...props }: Omit<IsoSceneProps, "selectable"> & SelectHandlers = $props();
  const id = $props.id();
  let el: HTMLDivElement;
  $effect(() => attachSelect(el, { onSelect: (id) => onSelect?.(id) }));
  $effect(() => attachMotion(el));
  // what did not change since the last update keeps its objects, so Svelte passes over it
  let last: VNode | undefined;
  const node = $derived((last = reuse(last, isoScene({ ...props, selectable: !!onSelect }, `bl${id}`))));
</script>

<div bind:this={el} class="contents"><View {node} /></div>
