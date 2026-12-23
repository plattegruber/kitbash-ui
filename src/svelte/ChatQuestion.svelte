<script lang="ts">
  // One question on its own, outside a transcript: the card while it is open, one line once it has ended. A form's
  // mistakes are kept here and shown under its fields, and the card starts over when another question is handed to it.
  // In a transcript, ChatThread draws the questions itself.
  import { untrack } from "svelte";
  import { chatQuestion, type ChatQuestionOptions } from "../core/chat/chat-question";
  import {
    attachChat,
    heldEdited,
    heldInvalid,
    questionErrors,
    questionHeld,
    type ChatThreadHeld,
  } from "../core/chat/chat-thread";
  import View from "./View.svelte";

  let { question, onAnswer, onOpen, ...props }: ChatQuestionOptions = $props();
  const id = $props.id();
  // What is held follows the question: kept while it is the same one, started over when another stands in its place.
  // `kept` is what was held last time; `changes` counts what the reader did to it since.
  let kept: ChatThreadHeld | undefined;
  let changes = $state(0);
  const held = $derived.by(() => {
    void changes;
    return (kept = questionHeld(kept, question));
  });
  const hold = (next: ChatThreadHeld) => {
    if (next === kept) return;
    kept = next;
    changes++;
  };
  let el: HTMLDivElement;
  // The controller reads the props when something happens, so a new question or handler does not attach it again:
  // attaching again would make a card that is already there deaf for a moment.
  $effect(() =>
    untrack(() =>
      attachChat(el, {
        items: () => [question],
        onAnswer: (questionId, answer) => onAnswer(questionId, answer),
        onInvalid: (questionId, messages) => hold(heldInvalid(held, questionId, messages)),
        onEdit: (questionId, fieldKey) => hold(heldEdited(held, questionId, fieldKey)),
        get onOpen() {
          return onOpen;
        },
      }),
    ),
  );
</script>

<div bind:this={el} class="contents">
  {#key held.epoch}
    <View
      node={chatQuestion({
        ...props,
        question,
        idPrefix: `${id}-${held.epoch}`,
        errors: questionErrors(held.errors, question.id),
      })}
    />
  {/key}
</div>
