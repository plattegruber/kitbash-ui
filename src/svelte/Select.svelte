<script lang="ts">
  // A native <select> with Kitbash's border and chevron. Pass <option> elements as children.
  import type { Snippet } from "svelte";
  import type { HTMLSelectAttributes } from "svelte/elements";
  import { SELECT, type InputOptions } from "../core/ui/field";

  let {
    invalid,
    size,
    width,
    class: className,
    value = $bindable(),
    children,
    ...rest
  }: InputOptions & Omit<HTMLSelectAttributes, "class" | "size"> & { children?: Snippet } = $props();
</script>

<span class={SELECT.root(className, width)}>
  <select
    {...rest}
    bind:value
    aria-invalid={invalid ? true : rest["aria-invalid"]}
    class={SELECT.select({ invalid, size })}
  >
    {@render children?.()}
  </select>
  <svg viewBox="0 0 12 12" aria-hidden="true" class={SELECT.chevron}>
    <path d={SELECT.chevronPath} fill="none" stroke="currentColor" stroke-width="1.5" />
  </svg>
</span>
