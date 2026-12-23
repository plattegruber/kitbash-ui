<script lang="ts">
  // An option card: a title and a detail line on a row you can press anywhere. It is a native radio (cards
  // sharing a `name` are one choice) or, with type="checkbox", a native checkbox; every input attribute passes
  // through. Put a set of them in a Fieldset.
  import type { HTMLInputAttributes } from "svelte/elements";
  import { CHOICE, type ChoiceOptions } from "../core/ui/choice";
  import { CHECKBOX } from "../core/ui/field";
  import { RADIO } from "../core/ui/radio";

  let {
    type = "radio",
    title,
    detail,
    class: className,
    ...rest
  }: ChoiceOptions & Omit<HTMLInputAttributes, "class" | "type" | "title" | "children"> = $props();
</script>

<label class={CHOICE.root(className)}>
  <input {...rest} {type} class={CHOICE.input} />
  <span class={CHOICE.mark(type)}>
    {#if type === "radio"}
      <span class={RADIO.dot}></span>
    {:else}
      <svg viewBox="0 0 12 12" aria-hidden="true" class="size-3">
        <path d={CHECKBOX.markPath} fill="none" stroke="currentColor" stroke-width="2" />
      </svg>
    {/if}
  </span>
  <span class={CHOICE.body}>
    <span data-part="title" class={CHOICE.title}>{title}</span>
    {#if detail}<span data-part="detail" class={CHOICE.detail}>{detail}</span>{/if}
  </span>
</label>
