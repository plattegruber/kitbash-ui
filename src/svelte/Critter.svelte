<script lang="ts">
  import { critter, type CritterProps } from "../core/critter/critter";
  import View from "./View.svelte";

  let props: CritterProps = $props();
</script>

<View node={critter(props)} />
