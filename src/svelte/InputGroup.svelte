<script lang="ts">
  // One frame around a bare control and what is attached to it. The child is your own <input> or <textarea> carrying
  // inputGroupControlClass() from the core, so every native attribute and binding stays yours:
  //
  //   <InputGroup>
  //     {#snippet start()}<Icon name="search" />{/snippet}
  //     <input class={inputGroupControlClass()} type="search" aria-label="Search runs" />
  //   </InputGroup>
  //
  // For a composer pass inputGroupControlClass({ multiline: true }) to a <textarea rows="1"> and add class="items-end"
  // so the button stays on the last line. A press on the frame or on a plain addon puts the caret in the control.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { INPUT_GROUP, pressInputGroup, type InputGroupOptions } from "../core/ui/input-group";

  interface Props extends InputGroupOptions, Omit<HTMLAttributes<HTMLDivElement>, "class"> {
    /** Shown before the control: an icon, a prefix. */
    start?: Snippet;
    /** Shown after the control: a unit, a Kbd, a button. */
    end?: Snippet;
    children?: Snippet;
  }
  let { start, end, invalid, size, width, class: className, children, onmousedown, ...rest }: Props = $props();
</script>

<!-- A press on the frame or a plain addon goes to the control; your own handler runs first and can cancel it. -->
<div
  {...rest}
  onmousedown={(e) => {
    onmousedown?.(e);
    pressInputGroup(e);
  }}
  class={INPUT_GROUP.root({ invalid, size, width, class: className })}
>
  {#if start}<span data-part="addon" class={INPUT_GROUP.addon}>{@render start()}</span>{/if}
  {@render children?.()}
  {#if end}<span data-part="addon" class={INPUT_GROUP.addon}>{@render end()}</span>{/if}
</div>
