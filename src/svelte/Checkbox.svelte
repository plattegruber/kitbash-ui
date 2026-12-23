<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLInputAttributes } from "svelte/elements";
  import { CHECKBOX, type CheckboxOptions } from "../core/ui/field";

  // Everything a native checkbox takes (name, value, required, aria-describedby …) is passed through to the input.
  // `checked` is the state, and can be bound; `defaultChecked` is where it starts and what a form reset goes back to.
  interface Props
    extends CheckboxOptions, Omit<HTMLInputAttributes, "class" | "type" | "checked" | "children" | "onchange"> {
    class?: string;
    children?: Snippet;
  }
  let { checked = $bindable(), onChange, class: className, children, ...rest }: Props = $props();
</script>

<label class={CHECKBOX.root(className)}>
  <input
    {...rest}
    type="checkbox"
    class={CHECKBOX.input}
    bind:checked={() => checked ?? !!rest.defaultChecked, (v) => (checked = v)}
    onchange={(e) => onChange?.(e.currentTarget.checked)}
  />
  <span class={CHECKBOX.box}>
    <svg viewBox="0 0 12 12" aria-hidden="true" class="size-3">
      <path d={CHECKBOX.markPath} fill="none" stroke="currentColor" stroke-width="2" />
    </svg>
  </span>
  {@render children?.()}
</label>
