<script lang="ts">
  // Components: a workspace card is a Panel with a status lamp, badges and rows that link out.
  import { Badge, ExternalLink, Panel, StatusLamp } from "@/svelte";
  import { WORKSPACE } from "../docs/work-samples";

  let opened = $state("");
</script>

<div class="flex flex-col gap-3">
  <Panel level={4} title={WORKSPACE.name} flush>
    {#snippet actions()}<StatusLamp status={WORKSPACE.status} />{/snippet}
    <div class="flex flex-wrap gap-1.5 border-b border-line px-3.5 py-2.5">
      {#each WORKSPACE.badges as b (b)}<Badge>{b}</Badge>{/each}
    </div>
    <ul>
      {#each WORKSPACE.tabs as tab (tab.href)}
        <li class="flex items-center gap-2.5 border-b border-line px-3.5 py-2 last:border-b-0">
          <StatusLamp size="sm" status={tab.status} hideLabel />
          <ExternalLink href={tab.href} onOpen={(href) => void (opened = href)} class="text-sm">
            {tab.title}
          </ExternalLink>
        </li>
      {/each}
    </ul>
  </Panel>
  <p class="text-sm leading-6 text-ink-2">
    {WORKSPACE.note}
    {#if opened}<span class="num text-ink">onOpen("{opened}")</span>{/if}
  </p>
</div>
