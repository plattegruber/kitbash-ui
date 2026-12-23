<script lang="ts">
  // A large scene's box, as SceneScroll in src/docs/parts.tsx: it scrolls sideways once its scene would draw smaller
  // than SCENE_MIN_SCALE of its own size. `class` styles the scroller (padding, height); the scene is centred in it.
  import type { Snippet } from "svelte";
  import { cn } from "@/core";
  import { holdSceneScale } from "../docs/scene-scroll";

  let { class: className, children }: { class?: string; children: Snippet } = $props();
</script>

<div class={cn("relative overflow-x-auto text-ink", className)}>
  <div class="flex h-full items-center justify-center" {@attach holdSceneScale}>{@render children()}</div>
</div>
