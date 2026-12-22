<script lang="ts">
  // Text that stands on a texture (tx-dots, tx-hatch …), on a chip of the ground's colour so it can be read.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { textureTextClass, type TextureTextOptions } from "../core/ui/texture";

  let {
    ground,
    class: className,
    children,
    ...rest
  }: TextureTextOptions & Omit<HTMLAttributes<HTMLSpanElement>, "class"> & { children?: Snippet } = $props();
</script>

<span {...rest} class={textureTextClass({ ground, class: className })}>{@render children?.()}</span>
