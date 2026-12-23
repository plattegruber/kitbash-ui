<script lang="ts">
  // A chat without ACP: the same samples, copy and order as the React docs (src/docs/chat-tail-section.tsx), through
  // the Svelte shell. The one primary button of the section is the chat's Send; the chip's remove button and Dictate
  // are the app's own, and are not primary.
  import { CODE_INLINE_CLASS } from "@/core";
  import { Badge, Button, Chat, chatState, CodeBlock, Icon, Panel, StatusLamp } from "@/svelte";
  import {
    CHAT_TAIL_TEXT,
    CHAT_TAIL_WIRING,
    CHAT_TAIL_WIRING_SVELTE,
    dictationHint,
    pageChatTail,
    TRANSCRIBE_MS,
    TRANSCRIPT,
    withTranscript,
    type Dictation,
  } from "../docs/chat-tail";
  import { CHAT_COMMANDS } from "../docs/decide-samples";
  import Section from "./Section.svelte";

  let { code }: { code: string } = $props();

  const tail = pageChatTail();
  const live = chatState(tail.chat);
  let context = $state(true);
  let dictation = $state<Dictation>("idle");
  let seconds = $state(0);
  // the composer's text is the app's, so a transcript can be written into it
  let draft = $state("");
  // the clock runs only while it records; the transcription ends by itself, and writes what it heard into the box
  $effect(() => {
    if (dictation === "recording") {
      const timer = setInterval(() => seconds++, 1000);
      return () => clearInterval(timer);
    }
    if (dictation === "transcribing") {
      const timer = setTimeout(() => {
        draft = withTranscript(draft, TRANSCRIPT);
        dictation = "idle";
      }, TRANSCRIBE_MS);
      return () => clearTimeout(timer);
    }
  });
  function dictate() {
    if (dictation === "recording") return void (dictation = "transcribing");
    seconds = 0;
    dictation = "recording";
  }
</script>

<Section id="chat-messages" {code} title="Plain chat" lede={CHAT_TAIL_TEXT.lede}>
  <div class="grid gap-4 md:grid-cols-3">
    <Panel code="CW-01" title="Chat · whole messages" class="md:col-span-2">
      <div class="h-[32rem]">
        <Chat
          level={4}
          state={live.current}
          label={CHAT_TAIL_TEXT.label}
          bind:draft
          commands={CHAT_COMMANDS}
          onSubmit={(text) => tail.send(text, context ? CHAT_TAIL_TEXT.context : undefined)}
          composerStart={context ? chip : undefined}
          composerHint={dictationHint(dictation, seconds)}
        >
          {#snippet composerEnd()}
            {#if dictation === "recording"}<StatusLamp status="running" label="Recording" hideLabel />{/if}
            <Button
              size="sm"
              variant="ghost"
              aria-pressed={dictation === "recording"}
              pending={dictation === "transcribing"}
              onclick={dictate}
            >
              <Icon name="mic" />{CHAT_TAIL_TEXT.dictate}
            </Button>
          {/snippet}
        </Chat>
      </div>
    </Panel>
    <Panel code="CW-02" title="Wiring">
      <div class="flex min-w-0 flex-col gap-2">
        <p class="text-sm leading-6 text-ink-2">
          <code class={CODE_INLINE_CLASS}>upsertMessages</code> adds each message, or replaces the one with its id where
          it stands. The reader's own message is shown at once by
          <code class={CODE_INLINE_CLASS}>startTurn</code>, and confirmed, not repeated, when the poll brings it back.
          With no <code class={CODE_INLINE_CLASS}>onStop</code> there is no Stop.
        </p>
        <CodeBlock code={CHAT_TAIL_WIRING} title="tail.ts" language="ts" copy />
        <CodeBlock code={CHAT_TAIL_WIRING_SVELTE} title="WorkOrderChat.svelte" language="svelte" copy />
      </div>
    </Panel>
  </div>
</Section>

{#snippet chip()}
  <span class="inline-flex items-center">
    <Badge>{CHAT_TAIL_TEXT.context}</Badge>
    <Button size="icon-sm" variant="ghost" aria-label={CHAT_TAIL_TEXT.remove} onclick={() => (context = false)}>
      <Icon name="close" />
    </Button>
  </span>
{/snippet}
