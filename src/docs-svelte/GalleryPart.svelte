<script lang="ts">
  // One part of the gallery (`partGallery`): its scene, then its code, name and note under a rule. The same markup as
  // the React docs.
  import { IsoScene, Panel } from "@/svelte";
  import type { GalleryPart } from "../docs/gallery";

  let { code, name, note, wide, scene }: GalleryPart = $props();
</script>

<Panel flush class={wide ? "md:col-span-2" : undefined}>
  <div class="tx-grid flex h-44 items-center justify-center p-2 text-ink"><IsoScene {...scene} /></div>
  <div class="border-t border-line px-3 py-2">
    <div class="flex items-baseline gap-2">
      <span class="num text-[11px] text-ink-3">{code}</span>
      <span class="num text-xs font-medium text-ink">{name}</span>
    </div>
    <div class="text-xs leading-5 text-ink-3">{note}</div>
  </div>
</Panel>
