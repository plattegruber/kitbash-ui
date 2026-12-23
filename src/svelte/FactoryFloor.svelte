<script lang="ts">
  // A whole production line drawn from a `stations` array. With onSelect, stations and items are buttons.
  import { arrivalOrder, factoryFloor, type FactoryFloorProps, type FloorItem } from "../core/iso/factory-floor";
  import type { SelectHandlers } from "../core/ui/selectable";
  import IsoScene from "./IsoScene.svelte";

  let { onSelect, ...props }: Omit<FactoryFloorProps, "selectable"> & SelectHandlers = $props();
  // the items in order of arrival at their stations, from one update to the next
  let order: FloorItem[] | undefined;
  const items = $derived((order = props.items && arrivalOrder(props.items, order)));
</script>

<IsoScene {...factoryFloor({ ...props, items, selectable: !!onSelect })} {onSelect} />
