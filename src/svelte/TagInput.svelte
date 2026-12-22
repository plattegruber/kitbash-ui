<script lang="ts">
  // A field for a short list of values: repositories, channels, model names. Enter, a comma, a pasted list or leaving the
  // field adds what is typed; a value that `check` refuses stays in the box with the reason under it. With a `name` the
  // form submits one entry per value. Other native attributes go to the <input>. `value` can be bound.
  import type { HTMLInputAttributes } from "svelte/elements";
  import { suggestionList, suggestionsId, type InputSuggestOptions } from "../core/ui/field";
  import { pressInputGroup } from "../core/ui/input-group";
  import { attachTagInput, TAG_INPUT, tagChips, type TagInputOptions } from "../core/ui/tag-input";
  import View from "./View.svelte";

  interface Props
    extends
      TagInputOptions,
      InputSuggestOptions,
      Omit<HTMLInputAttributes, "class" | "size" | "width" | "type" | "value" | "defaultValue" | "children"> {
    /** The list. Pass it with `onChange` or bind it; leave it out and the field keeps its own, from `defaultValue`. */
    value?: readonly string[];
    defaultValue?: readonly string[];
    /** Called with the whole list whenever a value joins or leaves it. */
    onChange?: (values: string[]) => void;
  }
  let {
    value = $bindable(),
    defaultValue,
    onChange,
    check,
    suggestions,
    invalid,
    size,
    width,
    name,
    required,
    class: className,
    ...rest
  }: Props = $props();
  const base = $props.id();
  let root: HTMLDivElement;
  let problem = $state<string | null>(null);
  const values = $derived(value ?? defaultValue ?? []);
  const locked = $derived(!!(rest.disabled || rest.readonly));
  const suggest = $derived(suggestions !== undefined && suggestions.length > 0);
  const chips = $derived(tagChips(values, { size, locked }));
  // the controller reads these when something happens, so it is attached once
  $effect(() =>
    attachTagInput(root, {
      get values() {
        return values;
      },
      get check() {
        return check;
      },
      get locked() {
        return locked;
      },
      onProblem: (why) => (problem = why),
      onChange: (next) => {
        value = next;
        onChange?.(next);
      },
    }),
  );
</script>

<div bind:this={root} class={TAG_INPUT.root({ width, class: className })}>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class={TAG_INPUT.frame({ invalid: invalid || !!problem, size })} onmousedown={pressInputGroup}>
    {#if chips}<View node={chips} />{/if}
    <input
      autocomplete="off"
      {...rest}
      type="text"
      data-tag-draft=""
      list={suggest ? suggestionsId(base) : rest.list}
      required={required && values.length === 0}
      aria-invalid={invalid || problem ? true : rest["aria-invalid"]}
      aria-errormessage={problem ? `${base}-problem` : rest["aria-errormessage"]}
      class={TAG_INPUT.draft(size)}
    />
  </div>
  {#if problem}
    <p id="{base}-problem" role="alert" data-part="problem" class={TAG_INPUT.problem}>{problem}</p>
  {/if}
  <span role="status" data-tag-status="" class={TAG_INPUT.status}></span>
  {#if suggest && suggestions}<View node={suggestionList(suggestionsId(base), suggestions)} />{/if}
  {#if name}
    {#each values as v, i (i)}<input type="hidden" {name} value={v} disabled={rest.disabled} />{/each}
  {/if}
</div>
