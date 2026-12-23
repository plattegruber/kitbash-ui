<script lang="ts">
  import ExternalLink from "../../src/svelte/ExternalLink.svelte";
  let {
    text,
    ...rest
  }: {
    href: string;
    text?: string;
    schemes?: string[];
    onOpen?: (href: string) => void | Promise<void>;
    onclick?: (e: MouseEvent) => void;
    class?: string;
    "data-id"?: string;
  } = $props();
</script>

{#snippet label()}{text}{/snippet}
<ExternalLink {...rest} children={text === undefined ? undefined : label} />
