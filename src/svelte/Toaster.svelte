<script lang="ts">
  // Renders a toaster's notifications in the corner. Mount it once, near the root.
  import { toastList, type Toast, type ToasterOptions } from "../core/ui/toast";
  import View from "./View.svelte";

  let { toaster, class: className }: ToasterOptions = $props();
  let toasts = $state.raw<Toast[]>([]);
  $effect(() => {
    toasts = toaster.get();
    return toaster.subscribe(() => (toasts = toaster.get()));
  });
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div
  onclick={(e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>("[data-dismiss]")?.dataset.dismiss;
    if (id) toaster.dismiss(id);
  }}
>
  <View node={toastList({ toasts, class: className })} />
</div>
