<script lang="ts">
  import { attachMenu, menu, type MenuHandlers, type MenuProps } from "../core/ui/menu";
  import View from "./View.svelte";

  let { onSelect, ...props }: MenuProps & MenuHandlers = $props();
  let el: HTMLSpanElement;
  $effect(() => attachMenu(el, { onSelect: (id) => onSelect?.(id) }));
</script>

<span bind:this={el} class="inline-flex"><View node={menu(props)} /></span>
