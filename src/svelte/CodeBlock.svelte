<script lang="ts">
  import { attachCopy, codeBlock, type CodeBlockOptions } from "../core/ui/code-block";
  import View from "./View.svelte";

  let { onCopy, ...props }: CodeBlockOptions = $props();
  let el: HTMLDivElement;
  $effect(() => attachCopy(el, { onCopy: (text) => onCopy?.(text) }));
</script>

<div bind:this={el} class="contents"><View node={codeBlock(props)} /></div>
