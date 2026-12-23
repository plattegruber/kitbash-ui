<script lang="ts">
  // A scroll container that stays at its end while the reader is there: a transcript, a feed. Give it a height, or
  // put it in an AppFrame with scroll={false}. Pass the element (bind:element) to scrollToEnd to bring the reader back.
  import { untrack, type Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { attachFollow, followClass, type ScrollFollowOptions } from "../core/ui/follow";

  interface Props extends ScrollFollowOptions, Omit<HTMLAttributes<HTMLDivElement>, "class"> {
    /** The scroll container itself (bindable). */
    element?: HTMLDivElement;
    children?: Snippet;
  }
  let {
    label,
    onPinnedChange,
    threshold,
    hold,
    element = $bindable(),
    class: className,
    children,
    ...rest
  }: Props = $props();
  // The controller reads the props when it needs them, so a new callback, threshold or hold does not start it over:
  // attaching again would pull a reader who had scrolled up back to the end.
  // The node as it was mounted. `element` is the parent's to bind: a parent that does not bind it and spreads its
  // props takes it back on its next update, so nothing here reads it again.
  $effect(() =>
    untrack(() =>
      attachFollow(element!, {
        get threshold() {
          return threshold;
        },
        onPinnedChange: (pinned) => onPinnedChange?.(pinned),
        hold: () => hold?.() === true,
      }),
    ),
  );
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  role={label ? "region" : undefined}
  aria-label={label}
  tabindex="0"
  {...rest}
  bind:this={element}
  class={followClass(className)}
>
  {@render children?.()}
</div>
