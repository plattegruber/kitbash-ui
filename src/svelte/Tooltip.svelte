<script lang="ts">
  // Hover/focus hint. Wrap a focusable trigger (a Button, a link); the hint is linked to it with aria-describedby.
  import type { Snippet } from "svelte";
  import { cn } from "../core/cn";
  import { TOOLTIP_CLASS, describeWith, tooltipDelayMs, type TooltipOptions } from "../core/ui/tooltip";

  interface Props extends TooltipOptions<string | Snippet> {
    /** The trigger: a Kitbash `Button` or any focusable element. A tooltip needs one. */
    children: Snippet;
  }
  let { content, openDelay, class: className, children }: Props = $props();
  const id = $props.id();
  let open = $state(false);
  let host: HTMLSpanElement;
  let timer: ReturnType<typeof setTimeout> | undefined;

  // Link the hint to whatever the trigger is now (it may have been swapped), adding to its descriptions.
  let linked: Element | null = null;
  let unlink: (() => void) | undefined;
  const link = () => {
    const trigger = host.querySelector('button, a, input, select, textarea, [tabindex]:not([role="tooltip"])');
    if (trigger === linked) return;
    unlink?.();
    linked = trigger;
    unlink = trigger ? describeWith(trigger, id) : undefined;
  };
  const show = (wait: number) => {
    link();
    clearTimeout(timer);
    timer = setTimeout(() => (open = true), wait);
  };
  const hide = () => {
    clearTimeout(timer);
    open = false;
  };
  $effect(() => {
    link();
    return () => {
      clearTimeout(timer);
      unlink?.();
      linked = null;
    };
  });
</script>

<span
  bind:this={host}
  role="presentation"
  class="relative inline-flex"
  onpointerenter={() => show(tooltipDelayMs(openDelay))}
  onpointerleave={hide}
  onfocusin={() => show(0)}
  onfocusout={hide}
  onkeydown={(e) => e.key === "Escape" && hide()}
>
  {@render children?.()}
  <span
    {id}
    role="tooltip"
    class={cn(
      TOOLTIP_CLASS,
      "pointer-events-none absolute bottom-full left-1/2 z-20 mb-1.5 w-max -translate-x-1/2",
      open ? "animate-enter" : "hidden",
      className,
    )}
  >
    {#if typeof content === "string"}{content}{:else}{@render content()}{/if}
  </span>
</span>
