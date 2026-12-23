<script lang="ts">
  // A segmented control: one choice from a few short options, as joined cells. Native radios underneath, so the arrow
  // keys and the form value are the browser's own. Bind or pass `value` to control it. With `max`, the options past it
  // go into a last cell that is a native select ("More"); it is the next stop after the radios.
  import type { HTMLFieldsetAttributes } from "svelte/elements";
  import { onFormReset } from "../core/ui/fieldset";
  import {
    SEGMENTED,
    SEGMENTED_MORE,
    segmentText,
    splitSegments,
    type SegmentedOption,
    type SegmentedOptions,
  } from "../core/ui/segmented";

  type Props = SegmentedOptions & Omit<HTMLFieldsetAttributes, "class" | "name" | "disabled" | "onchange" | "children">;
  let {
    label,
    name,
    options,
    value = $bindable(),
    defaultValue,
    onChange,
    max,
    size,
    class: className,
    ...rest
  }: Props = $props();
  const current = $derived(value ?? defaultValue);
  const split = $derived(splitSegments(options, max));
  const inMore = $derived(split.more.some((o) => o.value === current));
  const picked = $derived(split.more.find((o) => o.value === current));
  const choose = (next: string) => {
    value = next;
    onChange?.(next);
  };
</script>

{#snippet words(o: SegmentedOption)}
  {o.label}{#if o.count !== undefined && o.count !== ""}<span data-part="count" class={SEGMENTED.count}>
      {`· ${o.count}`}
    </span>{/if}
{/snippet}

<!-- A form reset puts the radios back to `defaultValue` natively; the value held here has to follow them. -->
<fieldset {...rest} class={SEGMENTED.root(className)} {@attach (el) => onFormReset(el, () => (value = defaultValue))}>
  <legend class={SEGMENTED.legend}>{label}</legend>
  {#each split.shown as o (o.value)}
    <label data-part="item" class={SEGMENTED.item(size)}>
      <input
        type="radio"
        {name}
        value={o.value}
        disabled={o.disabled}
        checked={current === o.value}
        defaultChecked={defaultValue === o.value}
        onchange={() => choose(o.value)}
        class={SEGMENTED.input}
      />
      {@render words(o)}
    </label>
  {/each}
  {#if split.more.length > 0}
    <!-- a label like the other cells, so it is the last of them: the hairlines and the rounded end follow -->
    <label data-part="more" data-checked={inMore || undefined} class={SEGMENTED.more(size, inMore)}>
      <!-- only the chosen value is sent with the form: while a radio holds it, the select has no name -->
      <select
        name={inMore ? name : undefined}
        aria-label={SEGMENTED_MORE}
        value={inMore ? current : ""}
        onchange={(e) => choose(e.currentTarget.value)}
        class={SEGMENTED.select}
      >
        <option value="" disabled>{SEGMENTED_MORE}</option>
        {#each split.more as o (o.value)}
          <option value={o.value} disabled={o.disabled}>{segmentText(o)}</option>
        {/each}
      </select>
      <span aria-hidden="true" class={SEGMENTED.shown}>
        {#if picked}{@render words(picked)}{:else}{SEGMENTED_MORE}{/if}
      </span>
      <svg viewBox="0 0 12 12" aria-hidden="true" class={SEGMENTED.chevron}>
        <path d={SEGMENTED.chevronPath} fill="none" stroke="currentColor" stroke-width="1.5" />
      </svg>
    </label>
  {/if}
</fieldset>
