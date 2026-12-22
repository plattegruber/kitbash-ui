<script lang="ts">
  // Forms: the same samples, copy and order as the React docs (src/docs/kit-sections.tsx), through the Svelte shell.
  import { INPUT_GROUP, inputGroupControlClass } from "@/core";
  import {
    Button,
    Checkbox,
    Choice,
    Field,
    Fieldset,
    Icon,
    Input,
    InputGroup,
    Kbd,
    Panel,
    Radio,
    RadioGroup,
    Segmented,
    Select,
    Switch,
    Textarea,
  } from "@/svelte";
  import {
    FIELD_TEXT,
    GATE_CHOICES,
    GROUP_TEXT,
    MERGE_DEFAULT,
    MERGE_OPTIONS,
    NOTIFY_OPTIONS,
    RANGE_DEFAULT,
    RANGE_OPTIONS,
    REVIEW_DEFAULT,
    REVIEW_OPTIONS,
    RUNNER_POOLS,
    RUNNER_POOL_DEFAULT,
    VIEW_DEFAULT,
    VIEW_OPTIONS,
    WORKSPACE_CHOICES,
  } from "../docs/kit-samples";
  import { QUEUE_DEFAULT, QUEUE_MAX, QUEUE_VIEWS } from "../docs/decide-samples";
  import ListDemos from "./ListDemos.svelte";
  import Section from "./Section.svelte";
  import WorkSuggest from "./WorkSuggest.svelte";

  let { code }: { code: string } = $props();
  // radios are grouped by name across the whole document, so the names here start with an id of this instance
  const uid = $props.id();

  let pool = $state(RUNNER_POOL_DEFAULT);
  const offline = $derived(!RUNNER_POOLS.find((p) => p.value === pool)?.online);

  let filter = $state(GROUP_TEXT.filter.value);
  let message = $state("");
  let sent = $state("");
  let filterInput = $state<HTMLInputElement>();
  let composer = $state<HTMLTextAreaElement>();
</script>

<Section
  id="forms"
  {code}
  title="Forms"
  lede="Native controls, drawn. A Field or a Fieldset wires the label, the hint and the error to what is inside it; the keyboard and the form value stay the browser's own."
>
  <div class="grid gap-4 md:grid-cols-2">
    <Panel code="FM-01" title="Field · Input · Select · Textarea">
      <div class="flex flex-col gap-4">
        <Field label={FIELD_TEXT.branch.label} hint={FIELD_TEXT.branch.hint}>
          <Input class="num" spellcheck={false} value={FIELD_TEXT.branch.value} />
        </Field>
        <Field label={FIELD_TEXT.title.label} hint={FIELD_TEXT.title.hint} required>
          <Input required placeholder={FIELD_TEXT.title.placeholder} />
        </Field>
        <Field
          label={FIELD_TEXT.pool.label}
          hint={FIELD_TEXT.pool.hint}
          error={offline ? FIELD_TEXT.pool.error : undefined}
        >
          <Select bind:value={pool} invalid={offline}>
            {#each RUNNER_POOLS as p (p.value)}<option value={p.value}>{p.label}</option>{/each}
          </Select>
        </Field>
        <Field label={FIELD_TEXT.brief.label} hint={FIELD_TEXT.brief.hint}>
          <Textarea autosize value={FIELD_TEXT.brief.value} />
        </Field>
        <Field label={FIELD_TEXT.run.label} hint={FIELD_TEXT.run.hint}>
          <Input class="num" readonly value={FIELD_TEXT.run.value} />
        </Field>
      </div>
    </Panel>

    <Panel code="FM-02" title="Radio · Fieldset · Segmented · Switch">
      <div class="flex flex-col gap-5">
        <RadioGroup
          label="Review"
          hint="Who reads the diff before it merges."
          name="{uid}-review"
          options={REVIEW_OPTIONS}
          defaultValue={REVIEW_DEFAULT}
        />
        <Fieldset label="Merge method" orientation="horizontal">
          {#each MERGE_OPTIONS as o (o.value)}
            <Radio name="{uid}-merge" value={o.value} checked={o.value === MERGE_DEFAULT}>{o.label}</Radio>
          {/each}
        </Fieldset>
        <Fieldset label="Notify me when" hint="Sent to the channel of the order.">
          {#each NOTIFY_OPTIONS as o (o.name)}
            <Checkbox name={o.name} checked={o.checked}>{o.label}</Checkbox>
          {/each}
        </Fieldset>
        <div class="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-line pt-4">
          <Segmented label="View" name="{uid}-view" options={VIEW_OPTIONS} defaultValue={VIEW_DEFAULT} />
          <Segmented size="sm" label="Range" name="{uid}-range" options={RANGE_OPTIONS} defaultValue={RANGE_DEFAULT} />
          <Switch name="pause-intake">Pause intake</Switch>
        </div>
        <div class="flex flex-col gap-2 border-t border-line pt-4">
          <span class="label text-ink-3">Segmented · max 3, the rest under More</span>
          <div class="relative overflow-x-auto p-1">
            <Segmented
              size="sm"
              label="Queue"
              name="{uid}-queue"
              options={QUEUE_VIEWS}
              max={QUEUE_MAX}
              defaultValue={QUEUE_DEFAULT}
            />
          </div>
        </div>
      </div>
    </Panel>

    <Panel code="FM-03" title="Choice · option cards" class="md:col-span-2">
      <div class="grid gap-x-6 gap-y-5 md:grid-cols-2">
        <Fieldset label="Workspace" hint="Radio cards share a name: one of them is chosen.">
          {#each WORKSPACE_CHOICES as c (c.value)}
            <Choice
              name="{uid}-workspace"
              value={c.value}
              title={c.title}
              description={c.description}
              checked={c.checked}
              disabled={c.disabled}
            />
          {/each}
        </Fieldset>
        <Fieldset label="Gates" hint="Checkbox cards: any number of them.">
          {#each GATE_CHOICES as c (c.value)}
            <Choice
              type="checkbox"
              name="{uid}-gate"
              value={c.value}
              title={c.title}
              description={c.description}
              checked={c.checked}
              disabled={c.disabled}
            />
          {/each}
        </Fieldset>
      </div>
    </Panel>

    <Panel code="FM-04" title="Input group" class="md:col-span-2">
      <div class="grid gap-x-6 gap-y-4 md:grid-cols-2">
        <div class="grid content-start gap-4 sm:grid-cols-2">
          <Field label={GROUP_TEXT.search.label}>
            <InputGroup>
              {#snippet start()}<Icon name="search" />{/snippet}
              <input type="search" class={INPUT_GROUP.control} placeholder={GROUP_TEXT.search.placeholder} />
              {#snippet end()}<Kbd>{GROUP_TEXT.search.kbd}</Kbd>{/snippet}
            </InputGroup>
          </Field>
          <Field label={GROUP_TEXT.branch.label}>
            <InputGroup>
              {#snippet start()}<span class="num">{GROUP_TEXT.branch.prefix}</span>{/snippet}
              <input
                class={inputGroupControlClass({ class: "num pl-0.5" })}
                spellcheck={false}
                value={GROUP_TEXT.branch.value}
              />
            </InputGroup>
          </Field>
          <Field label={GROUP_TEXT.filter.label}>
            <InputGroup>
              <input bind:this={filterInput} class={INPUT_GROUP.control} bind:value={filter} />
              {#snippet end()}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={GROUP_TEXT.filter.clear}
                  disabled={!filter}
                  onclick={() => {
                    filter = "";
                    filterInput?.focus();
                  }}
                >
                  <Icon name="close" />
                </Button>
              {/snippet}
            </InputGroup>
          </Field>
          <Field label={GROUP_TEXT.budget.label}>
            <InputGroup>
              <input
                class={inputGroupControlClass({ class: "num text-right" })}
                inputmode="numeric"
                value={GROUP_TEXT.budget.value}
              />
              {#snippet end()}<span class="label">{GROUP_TEXT.budget.unit}</span>{/snippet}
            </InputGroup>
          </Field>
        </div>
        <Field
          label={GROUP_TEXT.composer.label}
          hint={sent
            ? `Sent: “${sent}”`
            : "One line tall. It grows with its text to about nine lines; the button stays on the last one."}
        >
          <InputGroup class="items-end">
            <textarea
              bind:this={composer}
              rows="1"
              class={inputGroupControlClass({ multiline: true })}
              placeholder={GROUP_TEXT.composer.placeholder}
              bind:value={message}></textarea>
            {#snippet end()}
              <Button
                size="icon-sm"
                aria-label={GROUP_TEXT.composer.send}
                disabled={!message.trim()}
                onclick={() => {
                  sent = message.trim();
                  message = "";
                  composer?.focus();
                }}
              >
                <Icon name="send" />
              </Button>
            {/snippet}
          </InputGroup>
        </Field>
      </div>
    </Panel>
    <Panel code="FM-05" title="Input · suggestions"><WorkSuggest /></Panel>
    <Panel code="FM-06" title="Tag input · Check item · controls in a row · text on a texture" class="md:col-span-2">
      <ListDemos />
    </Panel>
  </div>
</Section>
