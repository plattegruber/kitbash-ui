<script lang="ts">
  // CN-10: one critter at xl driven by every control, the facts of what it draws, and every pose at lg. Same samples
  // and copy as CritterPosesDemo in src/docs/critter-demos.tsx.
  import { CODE_INLINE_CLASS, cn, inputGroupControlClass, type CritterKind, type Status } from "@/core";
  import { Button, Critter, Field, Icon, InputGroup, KeyValues, Segmented, Select, Switch } from "@/svelte";
  import {
    CRITTER_BENCH,
    CRITTER_KIND_OPTIONS,
    CRITTER_KIT_OPTIONS,
    CRITTER_STATUS_OPTIONS,
    CRITTER_TEXT,
    critterBenchKit,
    critterPoseGroups,
    critterPoseLabel,
    critterReadout,
    critterStrip,
    nextCritterName,
  } from "../docs/kit-samples";

  const id = $props.id();
  let name = $state(CRITTER_BENCH.name);
  let kind = $state("agent");
  let status = $state<string>(CRITTER_BENCH.status);
  let pose = $state(CRITTER_BENCH.pose);
  let kitName = $state(CRITTER_BENCH.kit);
  let still = $state(false);
  const kit = $derived(critterBenchKit(kitName));
  const out = $derived(
    critterReadout({ name, kind: kind as CritterKind, status: status as Status, pose, kit: kitName, still }),
  );
  const shown = $derived({ name, kind: kind as CritterKind, status: status as Status, pose, kit, still });
</script>

{#snippet caption(text: string)}<span class="label text-ink-3">{text}</span>{/snippet}

<div class="flex flex-col gap-5">
  <div class="grid gap-x-6 gap-y-5 lg:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)]">
    <div class="flex flex-col items-center gap-3">
      <div class="rounded-xs border border-line bg-sunk p-3">
        <Critter {...shown} size="xl" label={out.label} />
      </div>
      <div class="flex items-end gap-3">
        {#each ["lg", "md", "sm"] as const as size (size)}
          <div class="flex flex-col items-center gap-1">
            <Critter {...shown} {size} />
            <span class="num text-[11px] text-ink-3">{size}</span>
          </div>
        {/each}
      </div>
    </div>

    <div class="flex min-w-0 flex-col gap-3">
      <Field label="Name" hint="Type any name: it is drawn at once.">
        <InputGroup>
          <input class={inputGroupControlClass({ class: "num" })} bind:value={name} spellcheck={false} />
          {#snippet end()}
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Another name"
              onclick={() => (name = nextCritterName(name))}
            >
              <Icon name="refresh" />
            </Button>
          {/snippet}
        </InputGroup>
      </Field>
      <div class="flex flex-col gap-1.5">
        {@render caption("Status · colour and motion")}
        <!-- a phone is narrower than six cells: they scroll, with room for the focus ring -->
        <div class="relative -m-1 overflow-x-auto p-1">
          <Segmented
            size="sm"
            label="Status"
            name={`${id}-status`}
            options={CRITTER_STATUS_OPTIONS}
            bind:value={status}
          />
        </div>
      </div>
      <Field label="Pose" hint="A word the kit does not know (standup) takes the status's pose.">
        <Select bind:value={pose}>
          {#each critterPoseGroups(kit, pose) as g (g.label)}
            <optgroup label={g.label}>
              {#each g.words as w (w)}<option value={w}>{w}</option>{/each}
            </optgroup>
          {/each}
        </Select>
      </Field>
      <div class="flex flex-wrap items-end gap-x-5 gap-y-3">
        <div class="flex flex-col gap-1.5">
          {@render caption("Kind")}
          <Segmented size="sm" label="Kind" name={`${id}-kind`} options={CRITTER_KIND_OPTIONS} bind:value={kind} />
        </div>
        <div class="flex flex-col gap-1.5">
          {@render caption("Kit")}
          <Segmented size="sm" label="Kit" name={`${id}-kit`} options={CRITTER_KIT_OPTIONS} bind:value={kitName} />
        </div>
        <Switch bind:checked={still} class="pb-1"><span class="label">Still</span></Switch>
      </div>
    </div>

    <div class="flex min-w-0 flex-col gap-2">
      {@render caption("The pose · shape only")}
      <KeyValues items={out.pose} />
      {@render caption("Traits · store them to keep the look")}
      <KeyValues layout="inline" items={out.traits} class="[&_dd]:text-xs" />
      <code class={cn(CODE_INLINE_CLASS, "mt-1 self-start break-words")}>{out.code}</code>
    </div>
  </div>

  <div class="flex flex-col gap-2 border-t border-line pt-4">
    {@render caption(`Every pose · lg, ${status}`)}
    <ul class="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-7 xl:grid-cols-11">
      {#each critterStrip(kit) as word (word)}
        <li class="min-w-0">
          <button
            type="button"
            aria-pressed={pose === word}
            onclick={() => (pose = word)}
            class={cn(
              "flex w-full cursor-default flex-col items-center gap-1 rounded-xs border px-1 pt-1.5 pb-1 outline-none",
              "transition-colors duration-150 ease-snap hover:border-ink focus-visible:focus-ring",
              pose === word ? "border-ink bg-sunk" : "border-line bg-surface",
            )}
          >
            <Critter {...shown} pose={word} size="lg" />
            <span class="w-full truncate text-center text-xs text-ink">{critterPoseLabel(kit, word)}</span>
            <span class="num w-full truncate text-center text-[11px] text-ink-3">{word}</span>
          </button>
        </li>
      {/each}
    </ul>
    <p class="text-xs leading-5 text-ink-3">{CRITTER_TEXT.note}</p>
  </div>
</div>
