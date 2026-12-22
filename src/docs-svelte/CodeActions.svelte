<script lang="ts">
  // Content: a reply whose shell blocks can be run. Same samples as src/docs/list-demos.tsx.
  import { Markdown } from "@/svelte";
  import { CODE_ACTION_REPLY, LIST_TEXT } from "../docs/list-samples";
  let ran = $state("");
</script>

<span class="label text-ink-3">{LIST_TEXT.code.caption}</span>
<Markdown
  level={3}
  text={CODE_ACTION_REPLY}
  codeActions={(block) =>
    block.language === "sh" && [
      { label: LIST_TEXT.code.run, icon: "terminal", onAction: ({ code }) => (ran = code.replace(/\n/g, " && ")) },
    ]}
/>
{#if ran}<span class="num text-xs text-ink-2">run("{ran}")</span>{/if}
