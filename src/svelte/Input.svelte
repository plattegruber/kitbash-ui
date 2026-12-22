<script lang="ts">
  import type { HTMLInputAttributes } from "svelte/elements";
  import {
    inputClass,
    suggestionList,
    suggestionsId,
    type InputOptions,
    type InputSuggestOptions,
  } from "../core/ui/field";
  import View from "./View.svelte";

  let {
    invalid,
    size,
    width,
    suggestions,
    class: className,
    value = $bindable(),
    ...rest
  }: InputOptions & InputSuggestOptions & Omit<HTMLInputAttributes, "class" | "size" | "width"> = $props();
  const base = $props.id();
  const list = suggestionsId(base);
  const suggest = $derived(suggestions !== undefined && suggestions.length > 0);
</script>

<input
  {...rest}
  list={suggest ? list : rest.list}
  bind:value
  aria-invalid={invalid ? true : rest["aria-invalid"]}
  class={inputClass({ invalid, size, width, class: className })}
/>
{#if suggest && suggestions}<View node={suggestionList(list, suggestions)} />{/if}
