<script lang="ts">
  // A frame to move around a drawing in: an IsoScene or a FactoryFloor too large for its panel. It fits its content
  // until the reader drags, scrolls or pinches it; Fit hands the view back. Give it a height, and the scene no `fit`.
  import { untrack, type Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { PAN_ZOOM, PAN_ZOOM_START, attachPanZoom, panZoomControls, type PanZoomOptions } from "../core/ui/pan-zoom";
  import View from "./View.svelte";

  interface Props extends PanZoomOptions, Omit<HTMLAttributes<HTMLDivElement>, "class"> {
    children?: Snippet;
  }
  let { label, spotlight, maxZoom, onViewChange, class: className, children, ...rest }: Props = $props();
  let frame: HTMLDivElement;
  let shown = $state(PAN_ZOOM_START);
  // The controller reads the props when it needs them, so a new callback or limit does not start it over: attaching
  // again would take the reader's view from them.
  $effect(() =>
    untrack(() =>
      attachPanZoom(frame, {
        get maxZoom() {
          return maxZoom;
        },
        onViewChange: (state) => {
          shown = state;
          onViewChange?.(state);
        },
      }),
    ),
  );
</script>

<div
  role="group"
  aria-label={label}
  {...rest}
  bind:this={frame}
  data-spotlight={spotlight}
  class={PAN_ZOOM.root(className)}
>
  <div data-part="content" class={PAN_ZOOM.content}>{@render children?.()}</div>
  <View node={panZoomControls(shown)} />
</div>
