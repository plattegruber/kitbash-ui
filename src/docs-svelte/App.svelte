<script lang="ts">
  // The Svelte shell, exercised end to end with the same simulation as the React docs.
  import {
    STATUSES,
    createToaster,
    formatDuration,
    formatNumber,
    isoAgent,
    isoConveyor,
    isoFloor,
    isoLabel,
    isoPipe,
    isoStack,
    isoStation,
    moveCard,
    nextSort,
    quantile,
    sortRows,
    type Status,
    type TableSort,
    type Verdict,
  } from "@/core";
  import {
    AgentCard,
    Badge,
    Board,
    Button,
    Checkbox,
    CycleStrip,
    DataTable,
    Dialog,
    FactoryFloor,
    Field,
    FlowRibbon,
    Input,
    IsoScene,
    Kbd,
    LoadMatrix,
    LogStream,
    Menu,
    Meter,
    Panel,
    Pipeline,
    RunTape,
    Select,
    Sparkline,
    Stamp,
    Stat,
    StatRow,
    StatusLamp,
    Switch,
    Tab,
    TabList,
    TabPanel,
    Tabs,
    TaskGraph,
    Texture,
    Textarea,
    Timeline,
    Toaster,
    Tooltip,
    TrendChart,
    WorkOrderList,
    YieldGauge,
  } from "@/svelte";
  import { createTheme } from "@/core";
  import { themeState } from "@/svelte";
  import { ORDER_ACTIONS, RUN_COLUMNS, RUN_ROWS, STATIONS } from "../docs/basics";
  import { liftedBeltScene } from "../docs/lifted";
  import { worksScene } from "../docs/works";
  import { yardScene } from "../docs/yard";
  import ChatSection from "./ChatSection.svelte";
  import ChatTailSection from "./ChatTailSection.svelte";
  import DecideSection from "./DecideSection.svelte";
  import ContentSection from "./ContentSection.svelte";
  import FormsSection from "./FormsSection.svelte";
  import LayoutSection from "./LayoutSection.svelte";
  import Section from "./Section.svelte";
  import WorkQueue from "./WorkQueue.svelte";
  import WorkStats from "./WorkStats.svelte";
  import WorkTodos from "./WorkTodos.svelte";
  import WorkWorkspace from "./WorkWorkspace.svelte";
  import PaneBoardPanel from "./PaneBoardPanel.svelte";
  import FoldCopy from "./FoldCopy.svelte";
  import FoldGroups from "./FoldGroups.svelte";
  import FoldUsage from "./FoldUsage.svelte";
  import SelectableFloorPanel from "./SelectableFloorPanel.svelte";
  import SelectableGraphPanel from "./SelectableGraphPanel.svelte";

  const toaster = createToaster();
  let formTitle = $state("");
  let formTouched = $state(false);
  let formStation = $state("Build");
  let formReview = $state(true);
  let formMissing = $derived(formTouched && !formTitle.trim());
  let dialogOpen = $state(false);
  let tableSort = $state<TableSort | undefined>({ column: "duration", direction: "desc" });
  let tableSelected = $state("R-2293");
  function submitOrder(e: SubmitEvent) {
    e.preventDefault();
    formTouched = true;
    if (!formTitle.trim()) return;
    toaster.push({
      title: `Queued “${formTitle.trim()}”`,
      detail: `Starts at ${formStation}${formReview ? ", with human review" : ""}.`,
      status: "queued",
    });
    formTitle = "";
    formTouched = false;
  }
  function orderAction(id: string) {
    if (id === "scrap") dialogOpen = true;
    else
      toaster.push({
        title: id === "retry" ? "Retry dispatched" : "Requeued",
        detail: "WO-1093 · Builder-1",
        status: id === "retry" ? "running" : "queued",
      });
  }
  import { BOARD_CARDS, BOARD_COLUMNS, PLAN, SCHEDULE } from "../docs/project";
  import { CRITTER_CARDS, critterCardFigure } from "../docs/kit-samples";
  import { floorItems, initialState, step } from "../docs/sim";

  const HOURS = Array.from({ length: 24 }, (_, i) => `${String((i + 15) % 24).padStart(2, "0")}:00`);
  const VERDICTS: Verdict[] = ["pass", "rework", "fail", "hold"];

  // the page's theme: follows the system until the reader picks one, and keeps that choice
  const theme = createTheme({ storageKey: "kitbash.docs.theme" });
  const page = themeState(theme);
  const dark = $derived(page.current.theme === "dark");
  let live = $state(true);
  let sim = $state.raw(initialState());
  let pending = $state(false);
  let stampN = $state(0);
  let selected = $state("WO-1093");
  let cards = $state.raw(BOARD_CARDS);
  let boardSelected = $state("WO-1093");

  $effect(() => {
    if (!live) return;
    const t = setInterval(() => (sim = step(sim)), 1400);
    return () => clearInterval(t);
  });

  const run: Status = $derived(live ? "running" : "idle");
  const yieldRatio = $derived(sim.shipped / sim.entered);
  const p50 = $derived(quantile(sim.cycle, 0.5));
  const wip = $derived(sim.stations.reduce((n, s) => n + (s.queue ?? 0), 0));
  const stage = $derived(live ? Math.floor(sim.tick / 3) % 5 : -1);
  const matrix = ["Plan", "Build", "Test", "Review"].map((name, r) => ({
    id: name,
    label: name,
    values: HOURS.map((_, c) =>
      Math.min(
        1,
        Math.max(0.04, 0.5 + Math.sin((c + r * 5) / 3.2) * 0.38 + (r === 1 ? 0.18 : 0) + Math.cos(c * (r + 2)) * 0.1),
      ),
    ),
  }));
</script>

<div class="tx-grain min-h-screen bg-paper text-ink">
  <header class="sticky top-0 z-20 border-b border-ink bg-paper">
    <div class="mx-auto flex min-h-12 max-w-[1180px] flex-wrap items-center gap-x-4 gap-y-1 px-5 py-1.5">
      <span class="label text-lg font-bold tracking-[0.18em]">Kitbash</span>
      <Badge tone="signal">Svelte<span class="max-sm:hidden">&nbsp;shell</span></Badge>
      <a href="./" class="label text-ink-3 outline-none hover:text-ink focus-visible:focus-ring max-sm:hidden">
        React docs →
      </a>
      <div class="ml-auto flex items-center gap-3">
        <Switch bind:checked={live}><span class="label">Running</span></Switch>
        <Switch checked={dark} onChange={(on) => theme.set(on ? "dark" : "light")}>
          <span class="label">Night</span>
        </Switch>
      </div>
    </div>
  </header>

  <main class="relative z-1 mx-auto flex max-w-[1180px] flex-col gap-16 px-5 pt-8 pb-24">
    <div class="flex flex-col gap-4">
      <div class="flex flex-col gap-2 pb-2">
        <h1 class="text-3xl font-medium tracking-tight">The same core, rendered by Svelte 5.</h1>
        <p class="max-w-2xl text-sm leading-6 text-ink-2">
          Every drawing, class recipe and prop type on this page comes from <span class="num text-ink">src/core</span>.
          The Svelte files only render what the core returns and wire up events.
        </p>
      </div>

      <Panel level={2} code="A-00" title="Line 1 · live" flush>
        {#snippet actions()}
          {#if sim.incident}<Badge tone={sim.incident.kind === "failed" ? "fail" : "warn"} variant="solid">
              {sim.incident.kind === "failed" ? "Test failing" : "Awaiting approval"}
            </Badge>{/if}
          <StatusLamp
            status={live ? (sim.incident ? sim.incident.kind : "running") : "idle"}
            label={live ? undefined : "Paused"}
          />
        {/snippet}
        <div class="relative tx-grid flex justify-center overflow-x-auto px-2 py-4 text-ink">
          <FactoryFloor
            rovers={1}
            items={floorItems(sim.orders)}
            highlight={sim.orders[0].id}
            title="LINE 1 — MAIN"
            stations={live
              ? sim.stations
              : sim.stations.map((s) => ({ ...s, status: s.variant === "dock" ? s.status : ("idle" as Status) }))}
            rework={{ from: "test", to: "build", active: sim.incident?.station === "test" }}
            class="shrink-0"
          />
        </div>
        <StatRow class="border-t border-line">
          <Stat label="Shipped today" value={formatNumber(sim.shipped)} unit="PRs" delta={0.124}>
            <Sparkline data={sim.throughput} label="Throughput, last 24 hours" format={(v) => `${v}/h`} />
          </Stat>
          <Stat label="First-pass yield" value={(yieldRatio * 100).toFixed(1)} unit="%" delta={-0.011}>
            <Meter
              size="sm"
              value={yieldRatio}
              target={0.95}
              tone={yieldRatio < 0.93 ? "warn" : "ok"}
              label="Yield vs target"
              hideLabel
            />
          </Stat>
          <Stat label="Cycle time p50" value={formatDuration(p50)} delta={-0.082} lowerIsBetter>
            <Sparkline
              data={sim.cycle.slice(-30)}
              tone="info"
              label="Recent cycle times"
              format={(v) => formatDuration(v)}
            />
          </Stat>
          <Stat label="Work in progress" value={String(wip)} unit="orders" delta={0}>
            <Meter
              size="sm"
              value={wip / 50}
              tone="info"
              active={live}
              valueLabel={`${wip} / 50`}
              label="WIP limit"
              hideLabel
            />
          </Stat>
        </StatRow>
      </Panel>
    </div>

    <Section
      id="components"
      code="01"
      title="Components"
      lede="The controls and readouts of a control room. Native elements where one exists, so keyboard and screen-reader behaviour comes with them."
    >
      <div class="grid gap-4 md:grid-cols-2">
        <Panel code="C-01" title="Button · Badge · Kbd · Tooltip · Switch">
          <div class="flex flex-col gap-4">
            <div class="flex flex-wrap items-center gap-3">
              <Button
                variant="primary"
                {pending}
                onclick={() => {
                  pending = true;
                  setTimeout(() => (pending = false), 1800);
                }}
              >
                {pending ? "Dispatching…" : "Dispatch run"}
              </Button>
              <Button>Pause line</Button>
              <Button variant="danger">Scrap order</Button>
              <Button size="sm" disabled>Disabled</Button>
            </div>
            <div class="flex flex-wrap items-center gap-3">
              <Badge>main</Badge>
              <Badge tone="signal" variant="hatch">draft</Badge>
              <Badge tone="fail" variant="solid">3 failing</Badge>
              <span class="flex items-center gap-1 text-sm text-ink-2">Dispatch <Kbd>⌘</Kbd><Kbd>↵</Kbd></span>
              <Tooltip content="Stops intake. Work already on the line finishes.">
                <Button size="sm" variant="ghost">Hover for a hint</Button>
              </Tooltip>
              <Switch checked>Auto-merge</Switch>
            </div>
          </div>
        </Panel>

        <Panel code="C-02" title="Status · Texture · Stamp">
          <div class="flex flex-col gap-4">
            <div class="grid grid-cols-3 gap-x-4 gap-y-2">
              {#each STATUSES as s}<StatusLamp status={s} />{/each}
            </div>
            <div class="grid grid-cols-5 gap-2">
              <Texture kind="hatch" tone="signal" class="h-6 rounded-xs border border-current" />
              <Texture kind="dots" tone="info" class="h-6 rounded-xs border border-current" />
              <Texture kind="hatch-dense" tone="ok" class="h-6 rounded-xs border border-current" />
              <Texture kind="hatch" tone="warn" class="h-6 rounded-xs border border-current" />
              <Texture kind="cross" tone="fail" class="h-6 rounded-xs border border-current" />
            </div>
            <div class="flex h-14 items-center gap-6 overflow-hidden pl-2">
              {#key stampN}<Stamp verdict={VERDICTS[stampN % 4]} by="QA-2 · 14:02" />{/key}
              <Button size="sm" onclick={() => stampN++}>Stamp next verdict</Button>
            </div>
          </div>
        </Panel>

        <Panel code="C-03" title="Pipeline · Meter" class="md:col-span-2">
          <div class="flex flex-col gap-5">
            <Pipeline
              stages={["Plan", "Build", "Test", "Review", "Ship"].map((label, i) => ({
                id: label.toLowerCase(),
                label,
                status:
                  i < stage
                    ? "done"
                    : i === stage
                      ? sim.incident?.station === label.toLowerCase()
                        ? sim.incident.kind
                        : "running"
                      : i === stage + 1 && live
                        ? "queued"
                        : "idle",
              }))}
            />
            <div class="grid gap-4 md:grid-cols-3">
              <Meter label="Build" value={sim.agents[1].progress ?? 0} active={live} />
              <Meter label="Token budget" value={0.72} target={0.8} tone="info" valueLabel="1.44M / 2M" />
              <Meter label="Error budget" value={0.94} target={0.8} tone="fail" valueLabel="94% burned" />
            </div>
          </div>
        </Panel>

        <Panel code="C-04" title="Agent card" class="md:col-span-2">
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {#each sim.agents as a (a.name)}
              <AgentCard
                name={a.name}
                role={a.role}
                status={live ? a.status : "idle"}
                task={a.task}
                progress={a.task ? a.progress : undefined}
                meta={[
                  { label: "Tokens", value: formatNumber(a.tokens) },
                  { label: "Station", value: a.station },
                ]}
              />
            {/each}
          </div>
          <div class="mt-4 flex flex-col gap-2 border-t border-line pt-4">
            <span class="label text-ink-3">critter · the worker drawn in place of its plate</span>
            <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {#each CRITTER_CARDS as card (card.name)}
                {@const a = sim.agents.find((x) => x.name === card.name)!}
                {@const status = live ? a.status : "idle"}
                <AgentCard
                  name={a.name}
                  role={a.role}
                  {status}
                  task={a.task}
                  progress={a.task ? a.progress : undefined}
                  figure={critterCardFigure(card, status)}
                />
              {/each}
            </div>
          </div>
        </Panel>

        <Panel code="C-05" title="Work order list" flush>
          {#snippet actions()}<Badge>{sim.orders.length} open</Badge>{/snippet}
          <WorkOrderList items={sim.orders} selectedId={selected} onSelect={(id) => (selected = id)} />
        </Panel>

        <Panel code="C-06" title="Log stream" flush>
          {#snippet actions()}<StatusLamp status={run} label={live ? "Tailing" : "Paused"} />{/snippet}
          <LogStream lines={sim.log} {live} class="h-[281px]" />
        </Panel>

        <Panel code="C-07" title="Tabs" class="md:col-span-2">
          <Tabs>
            <TabList aria-label="Work order detail">
              <Tab id="plan">Plan</Tab>
              <Tab id="diff">Diff</Tab>
              <Tab id="checks">Checks</Tab>
            </TabList>
            <TabPanel id="plan" class="text-sm leading-6 text-ink-2">
              Four steps across two files. Estimated 9 minutes and 180k tokens.
            </TabPanel>
            <TabPanel id="diff" class="num text-xs leading-5 text-ink-2">
              <span class="text-ok">+ retries = 3</span><br /><span class="text-fail">− no retries</span>
            </TabPanel>
            <TabPanel id="checks" class="flex flex-wrap gap-4">
              <StatusLamp status="done" label="Lint" /><StatusLamp status="running" label="Tests · 38s" /><StatusLamp
                status="queued"
                label="Review"
              />
            </TabPanel>
          </Tabs>
        </Panel>

        <Panel code="C-08" title="Form fields">
          <form class="flex flex-col gap-4" onsubmit={submitOrder}>
            <Field
              label="Title"
              error={formMissing ? "A work order needs a title." : undefined}
              hint="One line. The planner writes the rest."
            >
              <Input
                bind:value={formTitle}
                invalid={formMissing}
                placeholder="Add retry with backoff"
                onblur={() => (formTouched = true)}
              />
            </Field>
            <Field label="Start at">
              <Select bind:value={formStation}>
                {#each STATIONS as s (s)}<option>{s}</option>{/each}
              </Select>
            </Field>
            <Field label="Notes">
              <Textarea placeholder="Constraints, links, acceptance checks" />
            </Field>
            <Checkbox bind:checked={formReview}>Require human review before ship</Checkbox>
            <div><Button type="submit" size="sm">Queue work order</Button></div>
          </form>
        </Panel>

        <Panel code="C-09" title="Dialog, menu and toasts">
          <div class="flex flex-col gap-4">
            <div class="flex flex-wrap items-center gap-3">
              <Menu label="Order actions" items={ORDER_ACTIONS} onSelect={orderAction} />
              <Button onclick={() => (dialogOpen = true)}>Open dialog</Button>
              <Button
                variant="ghost"
                onclick={() =>
                  toaster.push({
                    title: "Tests failed on WO-1094",
                    detail: "3 of 212 specs. Stays until dismissed.",
                    status: "failed",
                  })}
              >
                Raise a failure
              </Button>
            </div>
            <p class="text-sm leading-6 text-ink-2">
              The menu opens with <Kbd>↓</Kbd> and closes with <Kbd>Esc</Kbd>. The dialog is the native element, so
              focus stays inside it. Failures stay until dismissed; everything else leaves after five seconds.
            </p>
            <Dialog open={dialogOpen} onClose={() => (dialogOpen = false)} title="Scrap WO-1093?">
              The branch is kept for seven days, then deleted. Two downstream orders that wait on this one will be
              blocked.
              {#snippet footer()}
                <Button onclick={() => (dialogOpen = false)}>Keep it</Button>
                <Button
                  variant="danger"
                  onclick={() => {
                    dialogOpen = false;
                    toaster.push({ title: "WO-1093 scrapped", detail: "Branch kept for 7 days.", status: "idle" });
                  }}
                >
                  Scrap order
                </Button>
              {/snippet}
            </Dialog>
          </div>
        </Panel>

        <Panel code="C-10" title="Data table" flush class="md:col-span-2">
          <DataTable
            label="Recent runs"
            columns={RUN_COLUMNS}
            rows={sortRows(RUN_ROWS, tableSort)}
            sort={tableSort}
            selectedId={tableSelected}
            onSelect={(id) => (tableSelected = id)}
            onSort={(c) => (tableSort = nextSort(tableSort, c))}
          />
        </Panel>

        <!-- Parts an app had to build itself -->
        <Panel code="C-11" title="Attention card · queue" class="md:col-span-2"><WorkQueue /></Panel>
        <Panel code="C-12" title="Collapsible"><WorkTodos /></Panel>
        <Panel code="C-13" title="Workspace card · External link"><WorkWorkspace /></Panel>
        <Panel code="C-14" title="Stat row" flush class="md:col-span-2"><WorkStats /></Panel>

        <!-- Round two: groups that fold, usage, copy -->
        <Panel code="C-15" title="Item group · Needs you" class="md:col-span-2"><FoldGroups /></Panel>
        <Panel code="C-16" title="Usage list"><FoldUsage /></Panel>
        <Panel code="C-17" title="Copy button"><FoldCopy /></Panel>
      </div>
    </Section>

    <FormsSection code="02" />
    <ContentSection code="03" />
    <LayoutSection code="04" />
    <ChatSection code="05" />
    <ChatTailSection code="05.1" />
    <DecideSection code="05.2" />

    <Section
      id="charts"
      code="06"
      title="Charts"
      lede="Six chart forms for flow, quality and capacity. One axis each, direct labels, hover readouts, and a table for screen readers."
    >
      <div class="grid gap-4 md:grid-cols-6">
        <Panel code="G-01" title="Trend chart" class="md:col-span-4">
          <TrendChart
            label="Work orders shipped and reworked per hour"
            xLabels={HOURS}
            series={[
              { id: "shipped", label: "Shipped", data: sim.throughput },
              { id: "rework", label: "Rework", data: sim.rework },
            ]}
            target={{ value: 16, label: "Target 16/h" }}
          />
        </Panel>
        <Panel code="G-02" title="Yield gauge" class="md:col-span-2">
          <YieldGauge
            class="pt-2 [&>svg]:mx-auto"
            value={yieldRatio}
            target={0.95}
            label="First pass"
            caption={`${sim.shipped} of ${sim.entered} merged`}
          />
        </Panel>
        <Panel code="G-03" title="Flow ribbon" class="md:col-span-3">
          <FlowRibbon
            label="Work orders surviving each stage"
            stages={[
              ["Intake", 1],
              ["Planned", 0.97],
              ["Built", 0.9],
              ["Tested", 0.78],
              ["Shipped", 0.74],
            ].map(([label, k]) => ({
              id: String(label),
              label: String(label),
              count: Math.round(sim.entered * Number(k)),
            }))}
          />
        </Panel>
        <Panel code="G-04" title="Cycle strip" class="md:col-span-3">
          <CycleStrip values={sim.cycle} limit={900} label="Cycle time per work order" height={200} />
        </Panel>
        <Panel code="G-05" title="Run tape" class="md:col-span-3">
          <RunTape runs={sim.runs} label="Recent runs" />
        </Panel>
        <Panel code="G-06" title="Load matrix" class="md:col-span-3">
          <LoadMatrix label="Station utilisation by hour" rowHeading="Station" columns={HOURS} rows={matrix} />
        </Panel>
      </div>
    </Section>

    <Section
      id="project"
      code="07"
      title="Project views"
      lede="Three ways to look at the same work: where it sits, when it runs and what it waits for. All three read the same `status`, so a blocked order looks blocked everywhere."
    >
      <div class="grid gap-4 md:grid-cols-5">
        <Panel code="P-01" title="Board" class="md:col-span-5">
          {#snippet actions()}<span class="label flex items-center gap-1.5 text-ink-3 max-sm:hidden">
              Drag, or focus a card and press <Kbd>Shift</Kbd><Kbd>←</Kbd><Kbd>→</Kbd>
            </span>{/snippet}
          <Board
            label="Work orders by stage"
            columns={BOARD_COLUMNS}
            {cards}
            selectedId={boardSelected}
            onSelect={(id) => (boardSelected = id)}
            onMove={(id, column, before) => (cards = moveCard(cards, id, column, before))}
          />
        </Panel>
        <Panel code="P-02" title="Timeline" class="md:col-span-2">
          <Timeline label="Schedule for the session migration, 09:00 to 17:00" {...SCHEDULE} />
        </Panel>
        <Panel code="P-03" title="Task graph" class="md:col-span-3">
          <TaskGraph label="Plan for the session migration: tasks and what each waits for" nodes={PLAN} />
        </Panel>
      </div>
      <!-- Things to click in a graph, and a board in a narrow pane -->
      <SelectableGraphPanel />
      <PaneBoardPanel />
    </Section>

    <Section
      id="iso"
      code="08"
      title="Isometric kit"
      lede="Composable parts on a shared grid. Each part is a plain function; position with `at: [x, y, z]` and the scene depth-sorts for you. Parts read the same `status` as the 2D components."
    >
      <div class="flex flex-col gap-4">
        <Panel code="I-01" title="Compose your own cell" flush>
          <div class="relative tx-grid flex justify-center overflow-x-auto p-3 text-ink">
            <IsoScene
              extent={[11, 7.4, 2.6]}
              unit={30}
              label="A two-line build cell that merges into one test station"
              class="shrink-0"
              parts={[
                isoFloor({ size: [11, 7.4], title: "CELL B — MERGE" }),
                isoStation({ at: [1, 0.8, 0], variant: "press", status: run, code: "B1" }),
                isoStation({ at: [1, 4.4, 0], variant: "press", status: sim.incident ? "blocked" : run, code: "B2" }),
                isoConveyor({ at: [3, 1.45, 0], length: 4.65, running: live, items: 3, period: 5 }),
                isoConveyor({
                  at: [3, 5.05, 0],
                  length: 3.6,
                  running: live && !sim.incident,
                  items: 2,
                  tone: sim.incident ? "warn" : "signal",
                }),
                isoConveyor({
                  at: [6.6, 2.15, 0],
                  axis: "y",
                  length: 2.9,
                  reverse: true,
                  running: live && !sim.incident,
                  items: 2,
                  tone: sim.incident ? "warn" : "signal",
                }),
                isoStation({ at: [7.65, 0.8, 0], status: run, load: sim.stations[3].load, code: "T1" }),
                isoStack({ at: [7.7, 3.3, 0], count: sim.stations[3].queue ?? 4 }),
                isoAgent({ at: [3.4, 3, 0], status: run }),
                isoAgent({ at: [4.3, 3.4, 0], status: sim.incident ? "blocked" : "idle" }),
                isoPipe({
                  points: [
                    [9.65, 1.8, 0],
                    [10.4, 1.8, 0],
                    [10.4, 6.6, 0],
                    [2, 6.6, 0],
                    [2, 6.45, 0],
                  ],
                  tone: "warn",
                  dashed: true,
                  flow: !!sim.incident,
                }),
                isoLabel({ at: [1.2, 1, 1.46], title: "Build A", status: run }),
                isoLabel({
                  at: [1.2, 4.6, 1.46],
                  side: "left",
                  title: "Build B",
                  status: sim.incident ? "blocked" : run,
                }),
                isoLabel({
                  at: [7.9, 1, 1.3],
                  title: "Test",
                  detail: `${sim.stations[3].queue ?? 0} queued`,
                  status: run,
                }),
              ]}
            />
          </div>
        </Panel>

        <Panel code="I-02" title="A yard: rovers, a crane and buildings" flush>
          <div class="relative tx-grid flex justify-center overflow-x-auto p-3 text-ink">
            <IsoScene
              {...yardScene({
                run,
                blocked: !!sim.incident,
                load: sim.stations[2].load ?? 0.6,
                queue: sim.stations[3].queue ?? 3,
              })}
              class="shrink-0"
            />
          </div>
        </Panel>
        <Panel code="I-03" title="Kitbashed: a bent belt, an arm, a scanner, racks, zones, a drone" flush>
          <div class="relative tx-grid flex justify-center overflow-x-auto p-3 text-ink">
            <IsoScene
              {...worksScene({
                run,
                failing: sim.incident?.kind === "failed",
                stored: 3 + (sim.shipped % 7),
              })}
              class="shrink-0"
            />
          </div>
        </Panel>
        <Panel code="I-04" title="A lifted belt: a cart drives under it between the stilts" flush>
          <div class="relative tx-grid flex justify-center overflow-x-auto p-3 text-ink">
            <IsoScene {...liftedBeltScene({ live })} class="shrink-0" />
          </div>
        </Panel>
        <!-- Things to click on a floor that fits its width -->
        <SelectableFloorPanel {sim} />
      </div>
    </Section>
  </main>
</div>
<Toaster {toaster} />
