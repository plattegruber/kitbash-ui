<script lang="ts">
  import {
    attachWorkOrderList,
    workOrderList,
    type WorkOrderListHandlers,
    type WorkOrderListProps,
  } from "../core/ui/work-order-list";
  import View from "./View.svelte";

  let { onSelect, ...props }: Omit<WorkOrderListProps, "selectable"> & WorkOrderListHandlers = $props();
  let el: HTMLDivElement;
  $effect(() => attachWorkOrderList(el, { onSelect: (id) => onSelect?.(id) }));
</script>

<div bind:this={el}><View node={workOrderList({ ...props, selectable: !!onSelect })} /></div>
