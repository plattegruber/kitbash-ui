<script lang="ts">
  // One choice from a short list: a Fieldset of radios. The arrow keys and the form value are the browser's own.
  // Bind or pass `value`, or leave it out and read the form.
  import type { HTMLFieldsetAttributes } from "svelte/elements";
  import { onFormReset } from "../core/ui/fieldset";
  import { RADIO, type RadioGroupOptions } from "../core/ui/radio";
  import Fieldset from "./Fieldset.svelte";
  import Radio from "./Radio.svelte";

  type Props = RadioGroupOptions &
    Omit<HTMLFieldsetAttributes, "class" | "name" | "disabled" | "onchange" | "children">;
  let { name, options, value = $bindable(), defaultValue, onChange, required, ...rest }: Props = $props();
  const current = $derived(value ?? defaultValue);
</script>

<!-- A form reset puts the radios back to `defaultValue` natively; the value held here has to follow them. -->
<Fieldset {...rest} {required} {@attach (el) => onFormReset(el, () => (value = defaultValue))}>
  {#each options as o (o.value)}
    <Radio
      {name}
      value={o.value}
      {required}
      disabled={o.disabled}
      checked={current === o.value}
      defaultChecked={defaultValue === o.value}
      onchange={() => {
        value = o.value;
        onChange?.(o.value);
      }}
    >
      <span class={RADIO.text}>
        <span data-part="label">{o.label}</span>
        {#if o.detail}<span data-part="detail" class={RADIO.detail}>{o.detail}</span>{/if}
      </span>
    </Radio>
  {/each}
</Fieldset>
