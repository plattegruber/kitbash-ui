<script lang="ts">
  // Lists the reader edits in place, controls that share a row, text on a texture. Same samples as src/docs/list-demos.tsx.
  import { Button, CheckItem, Field, Input, ItemGroup, Select, TagInput, TextureText } from "@/svelte";
  import {
    checkRepo,
    HOUR_ITEMS,
    HOUR_PLACES,
    HOUR_UNITS,
    LIST_TEXT,
    REPOS,
    REPOS_DEFAULT,
    type HourItem,
  } from "../docs/list-samples";
</script>

{#snippet row(it: HourItem)}
  <CheckItem title={it.title} href={it.href} detail={it.detail} value={it.value} checked={it.done}>
    <Button size="sm" variant="ghost" aria-label="Skip: {it.title}">Skip</Button>
  </CheckItem>
{/snippet}

<div class="grid gap-x-6 gap-y-5 md:grid-cols-2">
  <div class="flex min-w-0 flex-col gap-5">
    <Field label={LIST_TEXT.repos.label} hint={LIST_TEXT.repos.hint}>
      <TagInput name="repos" defaultValue={REPOS_DEFAULT} suggestions={REPOS} check={checkRepo} />
    </Field>
    <div class="flex flex-col gap-2">
      <span class="label text-ink-3">{LIST_TEXT.row.caption}</span>
      <div class="flex flex-wrap items-end gap-3">
        <Field label={LIST_TEXT.row.from}><Input width="auto" class="num w-20" value="09:00" /></Field>
        <Field label={LIST_TEXT.row.to}>
          <Select width="auto">
            {#each HOUR_UNITS as u (u)}<option>{u}</option>{/each}
          </Select>
        </Field>
        <Field label={LIST_TEXT.row.unit}>
          <Select width="auto">
            {#each HOUR_PLACES as u (u)}<option>{u}</option>{/each}
          </Select>
        </Field>
      </div>
    </div>
  </div>
  <div class="flex min-w-0 flex-col gap-5">
    <ItemGroup
      level={4}
      title={LIST_TEXT.hour.title}
      empty={LIST_TEXT.hour.empty}
      items={HOUR_ITEMS}
      itemKey={(it) => it.id}
      item={row}
    />
    <div class="flex flex-col gap-2">
      <span class="label text-ink-3">{LIST_TEXT.texture.caption}</span>
      <div
        class="tx-dots flex min-w-0 items-baseline gap-2 rounded-sm border border-line bg-surface px-3 py-2 text-sm leading-5 text-ink-3"
      >
        <span class="min-w-0 flex-1">
          <TextureText>{LIST_TEXT.texture.title}</TextureText>
          <TextureText class="text-xs text-ink-2">{LIST_TEXT.texture.detail}</TextureText>
        </span>
        <TextureText class="num text-xs">{LIST_TEXT.texture.time}</TextureText>
      </div>
    </div>
  </div>
</div>
