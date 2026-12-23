<script lang="ts" generics="P">
  // Hosts any core chart function: measures the width, tracks the pointer, and renders the drawing,
  // the hover readout and the screen-reader table the function returns. Use it for your own ChartFns too.
  import { CHART_TIP_CLASS, type ChartOptions } from "../core/charts/kit";
  import { cn } from "../core/cn";
  import View from "./View.svelte";

  let { chart, props, class: className }: ChartOptions<P> = $props();
  const id = $props.id();
  let width = $state(320);
  let pointer = $state<{ x: number; y: number } | null>(null);
  const model = $derived(
    chart(props, { width: Math.max(1, Math.floor(width)), pointer, id: `bl${id.replace(/[^a-zA-Z0-9]/g, "")}` }),
  );
</script>

<div
  class={cn("relative w-full", className)}
  role="presentation"
  bind:clientWidth={width}
  onpointermove={(e) => {
    const r = e.currentTarget.getBoundingClientRect();
    pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
  }}
  onpointerleave={() => (pointer = null)}
>
  <View node={model.svg} />
  {#if model.tip}
    <div
      aria-hidden="true"
      class={cn(CHART_TIP_CLASS, model.tip.flip ? "-translate-x-[calc(100%+8px)]" : "translate-x-2")}
      style="left:{model.tip.x}px;top:{model.tip.y}px"
    >
      {#if model.tip.title}<div class="opacity-70">{model.tip.title}</div>{/if}
      {#each model.tip.rows as row}
        <div class="flex items-center gap-1.5">
          {#if row.color}<span class="inline-block h-0.5 w-2.5" style="background:{row.color}"></span>{/if}
          <span>{row.label}</span>
          {#if row.value !== undefined}<span class="ml-auto pl-3 font-semibold">{row.value}</span>{/if}
        </div>
      {/each}
    </div>
  {/if}
  {#if model.table}
    <div class="sr-only">
      <table>
        <caption>{model.table.caption}</caption>
        {#if model.table.head}<thead>
            <tr>
              {#each model.table.head as c}<th>{c}</th>{/each}
            </tr>
          </thead>{/if}
        <tbody>
          {#each model.table.rows as r}<tr>
              {#each r as c}<td>{c}</td>{/each}
            </tr>{/each}
        </tbody>
      </table>
    </div>
  {/if}
</div>
