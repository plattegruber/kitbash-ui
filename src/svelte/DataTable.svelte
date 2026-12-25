<script lang="ts">
  import { attachDataTable, dataTable, type DataTableHandlers, type DataTableProps } from "../core/ui/data-table";
  import View from "./View.svelte";

  let { onSort, onSelect, ...props }: Omit<DataTableProps, "selectable"> & DataTableHandlers = $props();
  let el: HTMLDivElement;
  $effect(() =>
    attachDataTable(el, {
      onSort: (column) => onSort?.(column),
      onSelect: (id) => onSelect?.(id),
    }),
  );
</script>

<div bind:this={el}><View node={dataTable({ ...props, selectable: !!onSelect })} /></div>
