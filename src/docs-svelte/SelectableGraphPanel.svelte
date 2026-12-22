<script lang="ts">
  // A task graph to click: the same panel as the React docs (src/docs/select-demos.tsx).
  import { Panel, TaskGraph } from "@/svelte";
  import { LINKED_PLAN } from "../docs/select-samples";

  let selected = $state("api");
  const node = $derived(LINKED_PLAN.find((n) => n.id === selected));
</script>

<Panel code="P-04" title="Task graph to click">
  <TaskGraph
    label="Plan for the session migration: select a task"
    nodes={LINKED_PLAN}
    {selected}
    onSelect={(id) => (selected = id)}
  />
  <p class="mt-3 text-xs leading-5 text-ink-2">
    Selected: <span class="text-ink">{node?.label}</span>. Click a task, or Tab into the graph, move with the arrow keys
    and press Enter. Spec and Ship carry an <code class="num">href</code>, so they are links.
  </p>
</Panel>
