<script lang="ts">
  // A section that opens and closes, on native <details>. Native attributes pass through: give several the same
  // `name` and the browser keeps only one of them open.
  // Controlled, a press is a request, as in React: `onOpenChange` is told, and the element follows `open` as the parent
  // has it. Bound (bind:open), the press writes the binding too, and a function pair can refuse it. Not bound, it stays
  // as the prop says until the app applies the change.
  import type { Snippet } from "svelte";
  import type { HTMLDetailsAttributes } from "svelte/elements";
  import { DISCLOSURE, isSummaryPress, type DisclosureOptions } from "../core/ui/disclosure";
  import { icon } from "../core/ui/icon";
  import View from "./View.svelte";

  interface Props
    extends
      DisclosureOptions<string | Snippet>,
      Omit<HTMLDetailsAttributes, "class" | "open" | "ontoggle" | "bind:open"> {
    children?: Snippet;
  }
  let {
    summary,
    open = $bindable(),
    // What the parent passes. Svelte gives a prop that is written to a local copy when it is not bound; this name is
    // never written, so it reads the parent's value, and an unbound `open` does not move on by itself.
    open: given,
    defaultOpen,
    onOpenChange,
    class: className,
    children,
    ...rest
  }: Props = $props();
  // what the element was last known to be, so only a change the reader (or the browser) made is reported
  let known: boolean | undefined;
</script>

<details
  {...rest}
  open={given ?? defaultOpen}
  class={DISCLOSURE.root(className)}
  ontoggle={(e) => {
    // the browser also toggles by itself (find-in-page, a `name` group); a change the prop asked for is not news
    const now = e.currentTarget.open;
    if (now === (given ?? known ?? defaultOpen ?? false)) return;
    known = now;
    if (given !== undefined) open = now;
    onOpenChange?.(now);
  }}
>
  <summary
    class={DISCLOSURE.summary}
    onclick={(e) => {
      // a link or a button inside the summary keeps its own press, as it does when the browser decides
      if (given === undefined || !isSummaryPress(e)) return;
      // controlled: the press is a request, the app (or the binding) decides
      e.preventDefault();
      const next = !given;
      open = next;
      onOpenChange?.(next);
    }}
  >
    <View node={icon({ name: "chevron-right", class: DISCLOSURE.chevron })} />
    <span data-part="summary" class={DISCLOSURE.label}>
      {#if typeof summary === "string"}{summary}{:else}{@render summary()}{/if}
    </span>
  </summary>
  <div data-part="body" class={DISCLOSURE.body}>{@render children?.()}</div>
</details>
