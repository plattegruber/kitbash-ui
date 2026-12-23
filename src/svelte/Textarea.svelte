<script lang="ts">
  // A native <textarea>. With `autosize` it starts one line tall and grows with its text. With `commands`, typing "/"
  // lists them above the box: the arrow keys move, Enter or Tab takes one, Escape closes the list and keeps the text.
  import { untrack } from "svelte";
  import type { HTMLTextareaAttributes } from "svelte/elements";
  import {
    attachCommands,
    commandBoxAttrs,
    commandList,
    COMMANDS,
    COMMANDS_CLOSED,
    type CommandMenu,
  } from "../core/ui/commands";
  import { textareaClass, type TextareaOptions } from "../core/ui/field";
  import View from "./View.svelte";

  interface Props extends TextareaOptions, Omit<HTMLTextareaAttributes, "class"> {
    /** The text area itself (bindable). */
    element?: HTMLTextAreaElement;
  }
  let {
    invalid,
    autosize,
    rows,
    class: className,
    value = $bindable(),
    commands,
    onCommand,
    element = $bindable(),
    ...rest
  }: Props = $props();
  const uid = $props.id();
  const listId = `${uid}-commands`;
  let menu = $state.raw<CommandMenu>(COMMANDS_CLOSED);
  const offered = $derived(commands !== undefined);
  // The controller reads the props when something happens, so it is attached once while there are commands.
  $effect(() => {
    if (!offered || !element) return;
    const el = element;
    return untrack(() => {
      const off = attachCommands(el, {
        commands: () => commands ?? [],
        listId,
        onMenu: (next) => (menu = next),
        onCommand: (id) => onCommand?.(id),
      });
      return () => {
        off();
        menu = COMMANDS_CLOSED;
      };
    });
  });
</script>

{#snippet field()}
  <!-- One row is where an autosize text area starts; a `rows` passed on as `undefined` must not undo that. -->
  <textarea
    {...rest}
    {...offered ? commandBoxAttrs(menu, listId) : {}}
    bind:this={element}
    rows={rows ?? (autosize ? 1 : undefined)}
    bind:value
    aria-invalid={invalid ? true : rest["aria-invalid"]}
    class={textareaClass({ invalid, autosize, class: className })}></textarea>
{/snippet}

{#if offered}
  <div class={COMMANDS.anchor}>
    <View node={commandList({ id: listId, menu })} />
    {@render field()}
  </div>
{:else}
  {@render field()}
{/if}
