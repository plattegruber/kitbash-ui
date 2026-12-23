<script lang="ts">
  // Content: the same samples, copy and order as the React docs (src/docs/kit-sections.tsx), through the Svelte shell.
  import { CODE_INLINE_CLASS, LINK_CLASS, cn } from "@/core";
  import {
    Button,
    Callout,
    CodeBlock,
    Diff,
    Disclosure,
    Divider,
    EmptyState,
    Icon,
    IdentityPlate,
    KeyValues,
    Markdown,
    Panel,
  } from "@/svelte";
  import {
    CALLOUTS,
    CALLOUT_ACTION,
    CALLOUT_NOTICE,
    CODE_INLINE,
    CODE_OUTPUT,
    CODE_SAMPLE,
    DIFF_HUNKS,
    DIFF_SAME,
    DIFF_SMALL,
    DISCLOSURE_TEXT,
    DIVIDER_LABEL,
    EMPTY_TEXT,
    ICON_BUTTONS,
    ICON_NAMES,
    MARKDOWN_REPLY,
    MARKDOWN_STREAM,
    MARKDOWN_TITLE,
    PLAN_STEPS,
    PLATE_AGENTS,
    RUN_FACTS,
    RUN_FACTS_INLINE,
  } from "../docs/kit-samples";
  import CritterCrew from "./CritterCrew.svelte";
  import CritterPoses from "./CritterPoses.svelte";
  import CodeActions from "./CodeActions.svelte";
  import Section from "./Section.svelte";

  let { code }: { code: string } = $props();

  const ICON_SIZES = [12, 14, 16] as const;
  let reruns = $state(0);
  // what the one-line Markdown handed the app to open
  let opened = $state("");
</script>

<!-- A quiet caption over one sample inside a panel. -->
{#snippet caption(text: string)}<span class="label text-ink-3">{text}</span>{/snippet}

<Section
  id="content"
  {code}
  title="Content"
  lede="What a run leaves behind, ready to read: messages in the status vocabulary, code, diffs, facts and agent replies. Markdown renders into the `prose` class, which styles any long-form block."
>
  <div class="grid gap-4 md:grid-cols-2">
    <Panel code="CN-01" title="Icon" class="md:col-span-2">
      <div class="flex flex-col gap-4">
        <ul class="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-8">
          {#each ICON_NAMES as name (name)}
            <li class="flex flex-col items-center gap-2 rounded-xs border border-line px-1 py-3">
              <Icon {name} size={16} />
              <span class="num text-[11px] text-ink-2">{name}</span>
            </li>
          {/each}
        </ul>
        <div class="flex flex-wrap items-center gap-x-8 gap-y-4 border-t border-line pt-3.5">
          <div class="flex items-end gap-4">
            {#each ICON_SIZES as size (size)}
              <span class="flex flex-col items-center gap-1.5">
                <Icon name="terminal" {size} />
                <span class="num text-[11px] text-ink-3">{size}</span>
              </span>
            {/each}
          </div>
          <div class="flex items-center gap-2.5">
            {#each ICON_BUTTONS as b, i (b.label)}
              {#if i < 2}
                <Button size="icon" aria-label={b.label}><Icon name={b.icon} size={14} /></Button>
              {:else}
                <Button size="icon-sm" aria-label={b.label}><Icon name={b.icon} /></Button>
              {/if}
            {/each}
          </div>
          <p class="min-w-56 flex-1 text-sm leading-6 text-ink-2">
            Drawn for a 12 px square, in the colour of the text around them. Beside a word an icon is decoration; alone
            it needs a <span class="num text-ink">label</span>, and an icon button an accessible name.
          </p>
        </div>
      </div>
    </Panel>

    <Panel code="CN-02" title="Disclosure · Divider">
      <div class="flex flex-col gap-1.5">
        <Disclosure summary={DISCLOSURE_TEXT.plan.summary}>
          <ol class="list-decimal pl-5 text-sm leading-6 text-ink-2">
            {#each PLAN_STEPS as step (step)}<li>{step}</li>{/each}
          </ol>
        </Disclosure>
        <Disclosure summary={DISCLOSURE_TEXT.output.summary} defaultOpen>
          <p class="text-sm leading-6 text-ink-2">{DISCLOSURE_TEXT.output.body}</p>
        </Disclosure>
        <!-- The action sits in the body. A button inside the summary row is a control inside a control: axe rejects it
             (nested-interactive) and a screen reader may never reach it. -->
        <Disclosure summary={DISCLOSURE_TEXT.step.summary} defaultOpen>
          <div class="flex flex-wrap items-center gap-3">
            <Button size="sm" onclick={() => reruns++}>{DISCLOSURE_TEXT.step.action}</Button>
            {#if reruns > 0}<span class="num text-xs text-ink-3">reran {reruns}×</span>{/if}
            <span class="min-w-48 flex-1 text-xs leading-5 text-ink-3">{DISCLOSURE_TEXT.step.body}</span>
          </div>
        </Disclosure>
        <Divider label={DIVIDER_LABEL} class="mt-3" />
        <Disclosure summary="R-2291 · shipped 11:40">
          <p class="text-sm leading-6 text-ink-2">Merged to main after one rework at Test.</p>
        </Disclosure>
        <Divider class="mt-2" />
        <p class="pt-2 text-xs leading-5 text-ink-3">
          A native <span class="num">details</span> element: the browser brings the keyboard, the state and
          find-in-page. A plain rule is an <span class="num">hr</span>; a captioned one is a separator named by its
          caption.
        </p>
      </div>
    </Panel>

    <Panel code="CN-03" title="Callout">
      <div class="flex flex-col gap-2.5">
        {#each CALLOUTS as c (c.status)}<Callout {...c} />{/each}
        <!-- no status: a notice, not a state -->
        <Callout title={CALLOUT_NOTICE.title} detail={CALLOUT_NOTICE.detail} />
        <!-- on a phone the buttons go under the text instead of squeezing it into a narrow column -->
        <Callout
          status={CALLOUT_ACTION.status}
          title={CALLOUT_ACTION.title}
          detail={CALLOUT_ACTION.detail}
          class="max-sm:flex-wrap max-sm:[&>[data-part=actions]]:basis-full max-sm:[&>[data-part=actions]]:pl-5.5"
        >
          {#each CALLOUT_ACTION.actions as action (action)}<Button size="sm">{action}</Button>{/each}
        </Callout>
      </div>
    </Panel>

    <Panel code="CN-04" title="Code block · inline code" class="md:col-span-2">
      <div class="grid gap-x-6 gap-y-4 md:grid-cols-2">
        <div class="flex min-w-0 flex-col gap-2">
          {@render caption("Title, language and copy · long lines scroll")}
          <CodeBlock {...CODE_SAMPLE} copy />
        </div>
        <div class="flex min-w-0 flex-col gap-2">
          {@render caption("Wrap · copy beside the code")}
          <CodeBlock code={CODE_OUTPUT} label="Test output" wrap copy />
          <p class="pt-1 text-sm leading-6 text-ink-2">
            Inside a sentence, code is a chip: run <code class={cn(CODE_INLINE_CLASS, "whitespace-nowrap")}>
              {CODE_INLINE}
            </code> before you open the order for review.
          </p>
        </div>
      </div>
    </Panel>

    <Panel code="CN-05" title="Diff" class="md:col-span-2">
      <div class="grid gap-x-6 gap-y-4 md:grid-cols-2">
        <div class="flex min-w-0 flex-col gap-2">
          {@render caption("One change")}
          <Diff {...DIFF_SMALL} />
          {@render caption("Nothing changed")}
          <Diff path={DIFF_SAME.path} oldText={DIFF_SAME.text} newText={DIFF_SAME.text} />
        </div>
        <div class="flex min-w-0 flex-col gap-2">
          {@render caption("Several hunks")}
          <Diff {...DIFF_HUNKS} />
        </div>
      </div>
    </Panel>

    <Panel code="CN-06" title="Key values · Identity plate">
      <div class="flex flex-col gap-4">
        <KeyValues items={RUN_FACTS} />
        <KeyValues layout="inline" items={RUN_FACTS_INLINE} class="border-t border-line pt-3.5" />
        <div class="grid grid-cols-2 gap-3 border-t border-line pt-3.5">
          {#each PLATE_AGENTS as a (a.name)}
            <div class="flex min-w-0 items-center gap-2.5">
              <IdentityPlate name={a.name} active={a.active} />
              <div class="min-w-0">
                <div class="num truncate text-xs font-medium text-ink">{a.name}</div>
                <div class="label text-ink-3">{a.role}</div>
              </div>
            </div>
          {/each}
        </div>
        <!-- Each run of words is one flex item, so the gap never lands between a name and its comma. -->
        <p class="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs leading-5 text-ink-2">
          <span>Built by</span>
          <IdentityPlate size="sm" name={PLATE_AGENTS[1].name} active />
          <span><span class="num text-ink">{PLATE_AGENTS[1].name}</span>, reviewed by</span>
          <IdentityPlate size="sm" name={PLATE_AGENTS[3].name} />
          <span class="num text-ink">{PLATE_AGENTS[3].name}</span>
        </p>
      </div>
    </Panel>

    <!-- An empty state fills the region it stands in for: the two share the height the row gives the panel. -->
    <Panel code="CN-07" title="Empty state" fill>
      <div class="flex h-full flex-col gap-3">
        <EmptyState title={EMPTY_TEXT.action.title} detail={EMPTY_TEXT.action.detail} class="flex-1">
          <Button size="sm">{EMPTY_TEXT.action.button}</Button>
        </EmptyState>
        <EmptyState title={EMPTY_TEXT.plain.title} detail={EMPTY_TEXT.plain.detail} class="flex-1" />
      </div>
    </Panel>

    <Panel code="CN-08" title="Markdown" class="md:col-span-2">
      <!-- The panel's title is an h3, so the reply's `##` headings are level 4: `#` would be 3. One column on a phone,
           or the grid track grows to the widest table or code line. -->
      <div class="grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-3">
        <Markdown class="min-w-0 md:col-span-2" level={3} text={MARKDOWN_REPLY} />
        <div class="flex min-w-0 flex-col gap-2 border-line max-md:border-t max-md:pt-4 md:border-l md:pl-6">
          {@render caption("Streaming · the text stops mid-sentence")}
          <Markdown level={3} live text={MARKDOWN_STREAM} />
          {@render caption("One line · inline, its links opened by the app")}
          <Markdown inline class="text-sm font-medium" text={MARKDOWN_TITLE} onOpen={(href) => void (opened = href)} />
          {#if opened}<span class="num text-xs text-ink-2">onOpen("{opened}")</span>{/if}
          <CodeActions />
          <p class="mt-2 border-t border-line pt-3 text-xs leading-5 text-ink-3">
            The text is untrusted and may be half-arrived: raw HTML is shown as text, and every prefix of a reply draws.
            A link outside <span class="num text-ink-2">prose</span> takes
            <span class="num text-ink-2">LINK_CLASS</span>, like
            <a href="#forms" class={LINK_CLASS}>this one</a>.
          </p>
        </div>
      </div>
    </Panel>

    <Panel code="CN-09" title="Critter · crew, sizes, kit" class="md:col-span-2">
      <CritterCrew />
    </Panel>

    <Panel code="CN-10" title="Critter · poses" class="md:col-span-2">
      <CritterPoses />
    </Panel>
  </div>
</Section>
