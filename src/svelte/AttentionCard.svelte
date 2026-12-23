<script lang="ts">
  // Something that needs its owner: status lamp, title, detail, badges, actions, and a body that opens and closes. In
  // a queue, set `primary` on one card only (attentionPrimary(items) picks it) and give its leading action the
  // variant the `actions` snippet is given.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import {
    ATTENTION_CARD,
    attentionLead,
    attentionTitle,
    type AttentionCardOptions,
    type AttentionLead,
  } from "../core/ui/attention-card";
  import Collapsible from "./Collapsible.svelte";
  import View from "./View.svelte";

  interface Props extends AttentionCardOptions, Omit<HTMLAttributes<HTMLElement>, "class" | "title"> {
    /** Under the detail: model, branch, counts (Badges). */
    badges?: Snippet;
    /** Beside the title, pressable while the body is closed. Given the variant of the leading action: "primary" on the card that holds the view's one (`primary`), else "secondary". */
    actions?: Snippet<[AttentionLead]>;
    /** The body that opens and closes: the evidence, the diff, the plan. Left out, the card has no toggle. */
    children?: Snippet;
  }
  let {
    status,
    title,
    detail,
    primary,
    badges,
    actions,
    open = $bindable(),
    defaultOpen,
    onOpenChange,
    level,
    class: className,
    children,
    ...rest
  }: Props = $props();
  const lead = $derived(attentionLead(primary));
</script>

{#snippet head()}<View node={attentionTitle({ status, title })} />{/snippet}
{#snippet actionsSlot()}{@render actions?.(lead)}{/snippet}
{#snippet detailSlot()}
  {#if detail}<p data-part="text" class={ATTENTION_CARD.detail}>{detail}</p>{/if}
  {#if badges}<div data-part="badges" class={ATTENTION_CARD.badges}>{@render badges()}</div>{/if}
{/snippet}

<article {...rest} data-status={status} class={ATTENTION_CARD.root(className)}>
  <span aria-hidden="true" class={ATTENTION_CARD.edge(status)}></span>
  <Collapsible
    title={head}
    actions={actions ? actionsSlot : undefined}
    detail={detail || badges ? detailSlot : undefined}
    bind:open
    {defaultOpen}
    {onOpenChange}
    {level}
    {children}
  />
</article>
