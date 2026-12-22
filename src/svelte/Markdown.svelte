<script lang="ts">
  // With `onOpen`, the app opens the text's links itself (attachLinks): no click handler at the document is needed.
  import { attachLinks, type LinkHandlers } from "../core/ui/external-link";
  import { attachCodeActions, markdown, type MarkdownProps } from "../core/ui/markdown";
  import View from "./View.svelte";

  let { onOpen, ...props }: MarkdownProps & LinkHandlers = $props();
  const node = $derived(markdown(props));
  let el = $state<Element>();
  // the controllers read these when something is clicked, so they are attached once per element
  $effect(() => {
    if (!el) return;
    const stop = [
      attachLinks(el, {
        get onOpen() {
          return onOpen;
        },
      }),
      attachCodeActions(el, {
        get text() {
          return props.text;
        },
        get schemes() {
          return props.schemes;
        },
        get live() {
          return props.live;
        },
        get codeActions() {
          return props.codeActions;
        },
      }),
    ];
    return () => stop.forEach((fn) => fn());
  });
</script>

<svelte:element this={node.tag} bind:this={el} {...node.attrs}><View node={node.children} /></svelte:element>
