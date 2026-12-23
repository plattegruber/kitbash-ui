<script lang="ts">
  // The form a person would write by hand with the form components, one control kind at a time: what `schemaForm`
  // must be indistinguishable from. The React twin is in shells-schema-form.test.tsx; keep the two alike.
  import Callout from "../../src/svelte/Callout.svelte";
  import Choice from "../../src/svelte/Choice.svelte";
  import Field from "../../src/svelte/Field.svelte";
  import Fieldset from "../../src/svelte/Fieldset.svelte";
  import Input from "../../src/svelte/Input.svelte";
  import Select from "../../src/svelte/Select.svelte";
  import Switch from "../../src/svelte/Switch.svelte";
  import Textarea from "../../src/svelte/Textarea.svelte";
  let { kind }: { kind: string } = $props();
</script>

{#if kind === "text"}
  <Field label="Title" hint="Shown in the list" required><Input name="t" required /></Field>
{:else if kind === "text-error"}
  <Field label="Title" error="Enter an answer"><Input name="t" invalid /></Field>
{:else if kind === "textarea"}
  <Field label="Title"><Textarea name="t" autosize /></Field>
{:else if kind === "number"}
  <Field label="Count" error="Enter a number"><Input type="number" name="n" invalid /></Field>
{:else if kind === "switch"}
  <Switch name="b" class="self-start">Notify me</Switch>
{:else if kind === "select"}
  <Field label="Branch" hint="Pick one" required>
    <Select name="s" required>
      <option value="">Choose one</option>
      {#each [0, 1, 2, 3, 4, 5, 6] as n (n)}<option value={`v${n}`}>Choice {n}</option>{/each}
    </Select>
  </Field>
{:else if kind === "select-error"}
  <Field label="Branch" error="Choose one">
    <Select name="s" invalid>
      <option value="">No answer</option>
      {#each [0, 1, 2, 3, 4, 5, 6] as n (n)}<option value={`v${n}`}>Choice {n}</option>{/each}
    </Select>
  </Field>
{:else if kind === "radios"}
  <Fieldset label="Branch" hint="Where to merge" required>
    <Choice name="s" value="v0" title="Choice 0" detail="The first" required />
    <Choice name="s" value="v1" title="Choice 1" required />
  </Fieldset>
{:else if kind === "radios-error"}
  <Fieldset label="Branch" error="Choose one">
    <Choice name="s" value="" title="No answer" checked />
    <Choice name="s" value="v0" title="Choice 0" detail="The first" />
    <Choice name="s" value="v1" title="Choice 1" />
  </Fieldset>
{:else if kind === "checkboxes"}
  <Fieldset label="Checks" hint="Any number">
    <Choice type="checkbox" name="m" value="v0" title="Choice 0" detail="The first" />
    <Choice type="checkbox" name="m" value="v1" title="Choice 1" />
  </Fieldset>
{:else if kind === "other"}
  <Fieldset label="Checks">
    <Choice type="checkbox" name="m" value="v0" title="Choice 0" detail="The first" />
    <Choice type="checkbox" name="m" value="v1" title="Choice 1" />
    <Choice type="checkbox" name="m" value="" title="Other" detail="Type your own answer" class="peer/other" />
    <Input name="m_custom" aria-label="Other: Checks" class="hidden peer-has-checked/other:block" />
  </Fieldset>
{:else if kind === "unsupported"}
  <Callout status="blocked" title="This field cannot be shown here" detail="Attachment: No." />
{/if}
