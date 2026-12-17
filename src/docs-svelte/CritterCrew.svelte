<script lang="ts">
  // CN-09: the crew beside their names, one critter at every size, a contact sheet, colour, and two kits of one's own. Same
  // samples and copy as CritterCrewDemo in src/docs/critter-demos.tsx.
  import { CRITTER_KIT, CRITTER_PX, cn, type CritterSize } from "@/core";
  import { CodeBlock, Critter, StatusLamp } from "@/svelte";
  import KITS_SOURCE from "../docs/critter-kits.ts?raw";
  import {
    CRITTER_CREW,
    CRITTER_NAMES,
    CRITTER_PAINTED,
    CRITTER_PARTY,
    CRITTER_TEAM,
    CRITTER_TEXT,
    CRITTER_TINT_NAME,
    PARTY_KIT,
    TEAM_KIT,
  } from "../docs/kit-samples";

  const SIZES: CritterSize[] = ["sm", "md", "lg", "xl"];
</script>

{#snippet caption(text: string)}<span class="label text-ink-3">{text}</span>{/snippet}

<div class="flex flex-col gap-5">
  <div class="grid gap-x-8 gap-y-5 lg:grid-cols-[minmax(0,1fr)_auto]">
    <div class="flex min-w-0 flex-col gap-2">
      {@render caption("Crew · md, beside a name and a lamp")}
      <ul class="grid gap-x-4 gap-y-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {#each CRITTER_CREW as c (c.name)}
          <li class="flex min-w-0 items-center gap-2.5">
            <Critter name={c.name} kind={c.kind} status={c.status} pose={c.pose} />
            <div class="min-w-0 flex-1">
              <div class="num truncate text-xs font-medium text-ink">{c.name}</div>
              <div class="label truncate text-ink-3">{c.role}{c.pose ? ` · ${c.pose}` : ""}</div>
            </div>
            <StatusLamp status={c.status} />
          </li>
        {/each}
      </ul>
    </div>
    <div class="flex flex-col gap-2">
      {@render caption("sm · md · lg · xl")}
      <div class="flex items-end gap-4">
        {#each SIZES as size (size)}
          <div class="flex flex-col items-center gap-1.5">
            <Critter name="planner-01" {size} />
            <span class="num text-[11px] text-ink-3">{CRITTER_PX[size]}</span>
          </div>
        {/each}
      </div>
    </div>
  </div>
  <p class="max-w-3xl text-sm leading-6 text-ink-2">{CRITTER_TEXT.crew}</p>

  <div class="flex flex-col gap-2 border-t border-line pt-4">
    {@render caption(`Contact sheet · ${CRITTER_NAMES.length} names at lg, idle`)}
    <ul class="grid grid-cols-4 gap-x-2 gap-y-3 sm:grid-cols-6 md:grid-cols-8 xl:grid-cols-12">
      {#each CRITTER_NAMES as name (name)}
        <li class="flex min-w-0 flex-col items-center gap-1">
          <Critter {name} size="lg" />
          <span class="num w-full truncate text-center text-[11px] text-ink-2">{name}</span>
        </li>
      {/each}
    </ul>
  </div>

  <div class="flex flex-col gap-2 border-t border-line pt-4">
    {@render caption("Colour · every tint, then paint over it")}
    <ul class="flex flex-wrap items-end gap-x-3 gap-y-3">
      {#each CRITTER_KIT.tints ?? [] as t (t.id)}
        <li class="flex w-18 flex-col items-center gap-1">
          <Critter name={CRITTER_TINT_NAME} traits={{ tint: t.id }} size="lg" />
          <span class="num w-full truncate text-center text-[11px] text-ink-2">{t.id}</span>
        </li>
      {/each}
      {#each CRITTER_PAINTED as c (c.caption)}
        <li class={cn("flex w-18 flex-col items-center gap-1", c.inText && "text-series-3")}>
          <Critter name={c.name} paint={c.paint} size="lg" />
          <span class="num w-full truncate text-center text-[11px] text-ink-2">{c.caption}</span>
        </li>
      {/each}
    </ul>
    <p class="max-w-3xl text-sm leading-6 text-ink-2">{CRITTER_TEXT.colour}</p>
  </div>

  <div class="grid gap-x-6 gap-y-4 border-t border-line pt-4 lg:grid-cols-2">
    <div class="flex min-w-0 flex-col gap-2">
      {@render caption("Your own kit · PARTY_KIT")}
      <ul class="flex flex-wrap gap-x-4 gap-y-3">
        {#each CRITTER_PARTY as c (c.name)}
          <li class="flex flex-col items-center gap-1">
            <Critter
              name={c.name}
              status={c.status}
              pose={c.pose}
              kit={PARTY_KIT}
              traits={{ topper: "party-hat" }}
              size="lg"
            />
            <span class="num text-[11px] text-ink-2">{c.pose ?? c.status}</span>
          </li>
        {/each}
      </ul>
      {@render caption("Your own generator · TEAM_KIT")}
      <ul class="flex flex-wrap gap-x-2 gap-y-3">
        {#each CRITTER_TEAM as name (name)}
          <li class="flex w-18 flex-col items-center gap-1">
            <Critter {name} kit={TEAM_KIT} size="lg" />
            <span class="num w-full truncate text-center text-[11px] text-ink-2">{name}</span>
          </li>
        {/each}
      </ul>
      <p class="text-sm leading-6 text-ink-2">{CRITTER_TEXT.kit}</p>
    </div>
    <CodeBlock title="critters.ts" language="ts" code={KITS_SOURCE} copy class="min-w-0 [&_pre]:max-h-96" />
  </div>
</div>
