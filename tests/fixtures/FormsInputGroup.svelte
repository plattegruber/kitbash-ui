<script lang="ts">
  import { inputGroupControlClass } from "../../src/core/ui/input-group";
  import InputGroup from "../../src/svelte/InputGroup.svelte";
  let {
    bare = false,
    unit,
    invalid,
    size,
    onmousedown,
  }: {
    bare?: boolean;
    unit?: string;
    invalid?: boolean;
    size?: "sm" | "md";
    onmousedown?: (e: MouseEvent) => void;
  } = $props();
</script>

{#snippet start()}<span>$</span>{/snippet}
{#snippet end()}<button type="button">Go</button>{/snippet}

<InputGroup
  id="amount"
  data-testid="group"
  class="max-w-64"
  {invalid}
  {size}
  {onmousedown}
  start={bare ? undefined : start}
  end={bare ? undefined : (unit ?? end)}
>
  <input class={inputGroupControlClass()} name="amount" />
</InputGroup>
