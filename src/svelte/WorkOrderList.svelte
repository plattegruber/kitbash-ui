<script lang="ts">
  import { workOrderList, type WorkOrderListHandlers, type WorkOrderListProps } from "../core/ui/work-order-list";
  import View from "./View.svelte";

  let { onSelect, ...props }: Omit<WorkOrderListProps, "selectable"> & WorkOrderListHandlers = $props();
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div
  onclick={(e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>("[data-id]")?.dataset.id;
    if (id) onSelect?.(id);
  }}
>
  <View node={workOrderList({ ...props, selectable: !!onSelect })} />
</div>
