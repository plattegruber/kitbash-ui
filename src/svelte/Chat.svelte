<script lang="ts">
  // A whole chat with an agent in one panel: the session's title, status and options in the header, the transcript
  // following its end, and under it what waits on the reader, the plan and the composer. It fills the height its
  // parent gives it. All it holds is where the reader is; the chat itself is `state`, and what the reader does comes
  // back through the callbacks.
  import { untrack, type Snippet } from "svelte";
  import {
    attachAnnouncer,
    attachJump,
    CHAT,
    chatAnnouncements,
    chatAttention,
    chatCommands,
    chatHeader,
    chatHold,
    chatJump,
    chatOptionMenus,
    chatSummary,
    followChat,
    questionInView,
    type ChatAnnouncer,
    type ChatOptions,
  } from "../core/chat/chat";
  import { composerLabel } from "../core/chat/chat-composer";
  import type { ChatState } from "../core/chat/chat-model";
  import ChatComposer from "./ChatComposer.svelte";
  import ChatPlan from "./ChatPlan.svelte";
  import ChatThread from "./ChatThread.svelte";
  import Menu from "./Menu.svelte";
  import Panel from "./Panel.svelte";
  import ScrollFollow from "./ScrollFollow.svelte";
  import View from "./View.svelte";

  type Props = ChatOptions<string | Snippet>;
  let {
    state: chat,
    label,
    level = 3,
    agent,
    draft = $bindable(),
    defaultDraft,
    onDraftChange,
    onSubmit,
    onStop,
    onAnswer,
    onOptionChange,
    onOpen,
    onCopy,
    composerStart,
    composerEnd,
    composerHint,
    commands,
    onCommand,
    class: className,
  }: Props = $props();

  let root: HTMLDivElement;
  let said: HTMLDivElement;
  let scroller = $state<HTMLDivElement>();
  let box = $state<HTMLTextAreaElement>();
  let pinned = $state(true);
  let seen = $state(false);
  const summary = $derived(chatSummary(chat));
  const options = $derived(chat.options);
  const menus = $derived(chatOptionMenus(options));
  const who = $derived(agent ?? chat.agent);

  $effect(() => untrack(() => attachJump(root, { scroller: () => scroller ?? null })));

  let announcer: ChatAnnouncer | undefined;
  $effect(() =>
    untrack(() => {
      const made = attachAnnouncer(said);
      announcer = made;
      return () => {
        announcer = undefined;
        made.cleanup();
      };
    }),
  );
  // For each new state, once it is drawn and before the scroller follows it: what happened is said aloud, what the
  // reader sent is brought into view, and a question that opened is kept in front of a reader who is at the end (a
  // chat that arrives with one open shows it).
  let before: ChatState | null = null;
  $effect(() => {
    const next = chat;
    untrack(() => {
      const prev = before;
      before = next;
      announcer?.announce(chatAnnouncements(prev, next));
      followChat(scroller ?? null, prev, next, prev === null || pinned);
    });
  });

  // whether the reader has the oldest question in front of them: the jump button then leads to the end instead
  const look = () => void (seen = questionInView(scroller ?? null, summary.oldestQuestionId));
  $effect(() => {
    void pinned;
    look();
  });
</script>

<div bind:this={root} class="contents">
  <Panel fill flush {level} title={summary.title ?? label} class={CHAT.root(className)}>
    {#snippet actions()}
      <View node={chatHeader(summary)} />
      {#if onOptionChange}
        {#each menus as menu (menu.id)}
          <span role="group" aria-label={menu.name}>
            <Menu
              label={menu.label}
              items={menu.items}
              size="sm"
              variant="ghost"
              align="end"
              onSelect={(value) => onOptionChange(menu.id, value)}
            />
          </span>
        {/each}
      {/if}
    {/snippet}
    {#snippet footer()}
      <div class={CHAT.footer}>
        <View node={chatAttention(summary) ?? []} />
        <ChatPlan entries={chat.plan ?? []} />
        <ChatComposer
          bind:element={box}
          turn={chat.turn}
          questions={summary.questions}
          label={composerLabel(who)}
          placeholder={composerLabel(who)}
          bind:value={draft}
          defaultValue={defaultDraft}
          onChange={onDraftChange}
          {onSubmit}
          {onStop}
          start={composerStart}
          end={composerEnd}
          hint={composerHint}
          commands={commands ?? chatCommands(chat)}
          {onCommand}
        />
      </div>
    {/snippet}
    <ScrollFollow
      bind:element={scroller}
      {label}
      class={CHAT.scroll}
      onPinnedChange={(now) => (pinned = now)}
      onscroll={look}
      hold={() => chatHold(scroller ?? null)}
    >
      <ChatThread
        items={chat.items}
        turn={chat.turn}
        agent={who}
        level={level + 1}
        loading={chat.loading}
        {onAnswer}
        {onOpen}
        {onCopy}
        composer={() => box ?? null}
        class={CHAT.thread}
      />
    </ScrollFollow>
    <div class={CHAT.jump}><View node={chatJump(summary, pinned, seen) ?? []} /></div>
    <div bind:this={said}></div>
  </Panel>
</div>
