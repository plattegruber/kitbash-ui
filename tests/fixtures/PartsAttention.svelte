<script lang="ts">
  import type { Status } from "../../src/core/status";
  import type { AttentionLead } from "../../src/core/ui/attention-card";
  import AttentionCard from "../../src/svelte/AttentionCard.svelte";
  let {
    body = false,
    badges = false,
    plain = false,
    ...rest
  }: {
    status: Status;
    title: string;
    detail?: string;
    primary?: boolean;
    body?: boolean;
    badges?: boolean;
    plain?: boolean;
    level?: 2 | 3 | 4 | 5;
    open?: boolean;
    defaultOpen?: boolean;
    onOpenChange?: (open: boolean) => void;
    "data-id"?: string;
  } = $props();
</script>

{#snippet actions(lead: AttentionLead)}
  <button type="button" data-lead={lead}>Approve</button>
{/snippet}
{#snippet badgesSlot()}<span data-badge>main</span>{/snippet}
{#snippet content()}<p>Evidence</p>{/snippet}
<AttentionCard
  {...rest}
  actions={plain ? "Waiting on QA" : actions}
  badges={badges ? (plain ? "main · 3 files" : badgesSlot) : undefined}
  children={body ? content : undefined}
/>
