<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import { textureClass, type TextureOptions } from "../core/ui/texture";

  let {
    kind,
    tone,
    class: className,
    ...rest
  }: TextureOptions & Omit<HTMLAttributes<HTMLDivElement>, "class"> = $props();
</script>

<div aria-hidden="true" {...rest} class={textureClass(kind, tone, className)}></div>
