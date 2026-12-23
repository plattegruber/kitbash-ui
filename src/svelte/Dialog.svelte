<script lang="ts">
  // A modal on the native <dialog>: the browser provides the focus trap, Escape and the inert page behind.
  import type { Snippet } from "svelte";
  import { buttonClass } from "../core/ui/button";
  import { DIALOG, isBackdropClick, type DialogOptions } from "../core/ui/dialog";

  interface Props extends DialogOptions<string | Snippet> {
    children?: Snippet;
  }
  let { open, onClose, title, footer, side, class: className, children }: Props = $props();
  let el: HTMLDialogElement;
  const id = $props.id();
  $effect(() => {
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  });
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={el}
  aria-labelledby={id}
  class={DIALOG.root({ side, class: className })}
  oncancel={(e) => {
    e.preventDefault();
    onClose();
  }}
  onclick={(e) => isBackdropClick(e) && onClose()}
>
  <header data-part="header" class={DIALOG.header}>
    <h2 {id} data-part="title" class={DIALOG.title}>{title}</h2>
    <button
      type="button"
      aria-label="Close"
      onclick={onClose}
      class={buttonClass({ variant: "ghost", size: "sm", class: DIALOG.close })}
    >
      <svg viewBox="0 0 12 12" aria-hidden="true" class="size-2.5">
        <path d="M2 2 10 10M10 2 2 10" fill="none" stroke="currentColor" stroke-width="1.5" />
      </svg>
    </button>
  </header>
  <div data-part="body" class={DIALOG.body}>{@render children?.()}</div>
  {#if footer}
    <footer data-part="footer" class={DIALOG.footer}>
      {#if typeof footer === "string"}{footer}{:else}{@render footer()}{/if}
    </footer>
  {/if}
</dialog>
