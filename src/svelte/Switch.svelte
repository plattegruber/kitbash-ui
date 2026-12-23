<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLInputAttributes } from "svelte/elements";
  import { SWITCH, type SwitchOptions } from "../core/ui/switch";

  // Everything a native checkbox takes (name, value, required, aria-describedby …) is passed through to the input.
  // `checked` is the state, and can be bound; `defaultChecked` is where it starts and what a form reset goes back to.
  interface Props
    extends SwitchOptions, Omit<HTMLInputAttributes, "class" | "type" | "checked" | "children" | "onchange"> {
    class?: string;
    children?: Snippet;
  }
  let { checked = $bindable(), onChange, class: className, children, ...rest }: Props = $props();
</script>

<label class={SWITCH.root(className)}>
  <input
    {...rest}
    type="checkbox"
    role="switch"
    class={SWITCH.input}
    bind:checked={() => checked ?? !!rest.defaultChecked, (v) => (checked = v)}
    onchange={(e) => onChange?.(e.currentTarget.checked)}
  />
  <span class={SWITCH.track}><span class={SWITCH.handle}></span></span>
  {@render children?.()}
</label>
