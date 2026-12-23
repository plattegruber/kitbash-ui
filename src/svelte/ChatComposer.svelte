<script lang="ts">
  // The box a reader writes to the agent in, and the one button beside it: Send while the agent is idle, Stop while a
  // turn runs (the same button, so focus stays on it). Enter sends and Shift+Enter adds a line; the line under the box
  // says so. While a turn runs the text can still be written and is kept; without `onStop` the button stays Send and
  // waits for the turn to end. `disabled` is for a chat with no session.
  // Everything else a <textarea> takes goes to the text area, and `element` is the text area; `class` is the root's.
  import { untrack, type Snippet } from "svelte";
  import type { HTMLTextareaAttributes } from "svelte/elements";
  import {
    attachComposer,
    attachComposerButton,
    CHAT_COMPOSER,
    composerEnterKey,
    composerHint,
    composerState,
    isAppleKeyboard,
    isCoarsePointer,
    restoredDraft,
    sendComposer,
    setComposerText,
    writeComposerText,
    type ChatComposerOptions,
  } from "../core/chat/chat-composer";
  import { cn } from "../core/cn";
  import {
    attachCommands,
    commandBoxAttrs,
    commandList,
    COMMANDS,
    COMMANDS_CLOSED,
    type CommandMenu,
  } from "../core/ui/commands";
  import { icon } from "../core/ui/icon";
  import InputGroup from "./InputGroup.svelte";
  import View from "./View.svelte";

  type Owned = keyof ChatComposerOptions | "rows" | "children" | "aria-label" | "bind:value" | "bind:this";
  interface Props extends ChatComposerOptions<string | Snippet>, Omit<HTMLTextareaAttributes, Owned> {
    /** The text area itself (bindable). */
    element?: HTMLTextAreaElement;
  }
  let {
    value = $bindable(),
    defaultValue,
    onChange,
    onSubmit,
    onStop,
    turn,
    questions,
    label,
    disabled,
    submitOn,
    start,
    end,
    hint,
    commands,
    onCommand,
    element = $bindable(),
    class: className,
    ...rest
  }: Props = $props();
  const id = $props.id();
  const listId = `${id}-commands`;
  let menu = $state.raw<CommandMenu>(COMMANDS_CLOSED);
  const offered = $derived(commands !== undefined);
  // The text while nobody else holds it. A value that is not bound lasts only until the parent renders again, so it
  // cannot be the one place the text lives.
  let own = $state(untrack(() => defaultValue) ?? "");
  // What the text area starts with. After that it is never Svelte's to write: a text you hold is written by
  // `writeComposerText`, so the caret stays where the reader had it.
  const initial = untrack(() => value ?? own);
  const now = $derived(composerState({ turn, questions, stop: onStop !== undefined }));
  // what the pointer and the keyboard are is only known in the page
  let coarse = $state(false);
  let apple = $state(false);
  $effect(() => {
    coarse = isCoarsePointer();
    apple = isAppleKeyboard();
  });

  let button: HTMLButtonElement;
  // The text area as it was mounted. `element` is the parent's to bind: one that does not bind it, and spreads its
  // props, takes the value back whenever they change, so nothing here reads it after the start.
  let box: HTMLTextAreaElement;
  // The controllers read the props when a key or the button is pressed, so they are attached once.
  $effect(() =>
    untrack(() => {
      const el = (box = element!);
      // first, so an Enter that takes a command is the menu's and never also a send
      const offCommands = attachCommands(el, {
        commands: () => commands ?? [],
        listId,
        onMenu: (next) => (menu = next),
        onCommand: (picked) => onCommand?.(picked),
      });
      // the text is the reader's: it is written the way typing writes it, so whoever holds it hears of the change
      const send = (text: string) =>
        sendComposer(text, (sent) => onSubmit(sent), {
          clear: () => setComposerText(el, ""),
          restore: (sent) => setComposerText(el, restoredDraft(sent, el.value)),
        });
      const offKeys = attachComposer(el, {
        onSubmit: send,
        canSubmit: () => now.submit,
        get submitOn() {
          return submitOn;
        },
      });
      const offButton = attachComposerButton(button, {
        action: () => now.action,
        onSend: () => send(el.value),
        onStop: () => onStop?.(),
      });
      // what the reader writes goes to whoever holds the text
      const input = () => {
        own = value = el.value;
        onChange?.(el.value);
      };
      el.addEventListener("input", input);
      return () => {
        offCommands();
        offKeys();
        offButton();
        el.removeEventListener("input", input);
      };
    }),
  );
  // a text you hold is written into the box when it changes, and sized again where the browser does not do it; the box
  // then holds it, so a text you stop holding stays where it is, as in React
  $effect(() => {
    const text = value ?? own;
    untrack(() => {
      writeComposerText(box, text);
      own = text;
    });
  });
</script>

<div class={CHAT_COMPOSER.root(cn(offered && COMMANDS.anchor, className))}>
  {#if offered}<View node={commandList({ id: listId, menu })} />{/if}
  <div class={CHAT_COMPOSER.row}>
    <InputGroup {start} {end} class={CHAT_COMPOSER.group}>
      <textarea
        {...rest}
        {...offered ? commandBoxAttrs(menu, listId) : {}}
        bind:this={element}
        rows="1"
        aria-label={label}
        aria-describedby="{id}-hint"
        enterkeyhint={composerEnterKey(submitOn, coarse)}
        {disabled}
        value={initial}
        class={CHAT_COMPOSER.control}></textarea>
    </InputGroup>
    <button
      bind:this={button}
      type="button"
      data-part="action"
      {disabled}
      aria-disabled={now.disabled || undefined}
      class={CHAT_COMPOSER.action(now.variant)}
    >
      <View node={icon({ name: now.icon })} />{now.label}
    </button>
  </div>
  <p id="{id}-hint" data-part="hint" class={CHAT_COMPOSER.hint}>
    {composerHint(submitOn, coarse, { submit: now.submit, apple, hint })}
  </p>
</div>
