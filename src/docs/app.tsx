import { useEffect, useMemo, useReducer, useState } from "react";
import {
  STATUSES,
  cn,
  createToaster,
  formatDuration,
  formatNumber,
  moveCard,
  nextSort,
  quantile,
  sortRows,
  type Status,
  type TableSort,
  type TextureKind,
  type Verdict,
  type WorkOrder,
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
} from "@/react";
import { createTheme } from "@/core";
import { useTheme } from "@/react";
import { MoverPanel, PaneBoardPanel, PanZoomPanel, SelectableFloorPanel, SelectableGraphPanel } from "./select-demos";
import { CopyButtonDemo, ItemGroupDemo, UsageListDemo } from "./fold-demos";
import { ORDER_ACTIONS, RUN_COLUMNS, RUN_ROWS, STATIONS } from "./basics";
import { ChatSection } from "./chat-section";
import { ChatTailSection } from "./chat-tail-section";
import { DecideSection } from "./decide-section";
import { ContentSection, FormsSection, LayoutSection } from "./kit-sections";
import { CRITTER_CARDS, critterCardFigure } from "./kit-samples";
import { Caption, SceneScroll, Section } from "./parts";
import { AttentionQueueDemo, CollapsibleDemo, StatRowDemo, WorkspaceCardDemo } from "./work-demos";
import { CELL_SOURCE, cellScene, partGallery, type GalleryPart } from "./gallery";
import { siteScene } from "./site";
import { worksScene } from "./works";
import { yardScene } from "./yard";

const toaster = createToaster();
import { BOARD_CARDS, BOARD_COLUMNS, PLAN, SCHEDULE } from "./project";
import { floorItems, initialState, step } from "./sim";

function useFactorySim(live: boolean) {
  const [state, tick] = useReducer(step, undefined, initialState);
  useEffect(() => {
    if (!live) return;
    const t = setInterval(tick, 1400);
    return () => clearInterval(t);
  }, [live]);
  return state;
}

const HOURS = Array.from({ length: 24 }, (_, i) => `${String((i + 15) % 24).padStart(2, "0")}:00`);

/** The page's theme: follows the system until the reader picks one, and keeps that choice. */
const theme = createTheme({ storageKey: "kitbash.docs.theme" });

export function App() {
  const dark = useTheme(theme).theme === "dark";
  const [live, setLive] = useState(true);
  const sim = useFactorySim(live);

  const yieldRatio = sim.shipped / sim.entered;
  const p50 = quantile(sim.cycle, 0.5); // the same function the cycle strip uses, so the headline matches the chart
  const wip = sim.stations.reduce((n, s) => n + (s.queue ?? 0), 0);
  const run: Status = live ? "running" : "idle";

  return (
    <div className="tx-grain min-h-screen bg-paper text-ink">
      <header className="sticky top-0 z-20 border-b border-ink bg-paper">
        <div className="mx-auto flex min-h-12 max-w-[1180px] flex-wrap items-center gap-x-4 gap-y-1 px-5 py-1.5">
          <a href="#top" className="flex items-center gap-2 outline-none focus-visible:focus-ring">
            <Mark />
            <span className="label text-lg font-bold tracking-[0.18em]">Kitbash</span>
          </a>
          {/* more links than a tablet has room for: the row scrolls sideways instead of widening the page */}
          <nav className="relative label ml-4 hidden min-w-0 flex-1 basis-0 gap-3 overflow-x-auto px-1 py-2 whitespace-nowrap text-ink-3 [scrollbar-width:none] md:flex xl:gap-4">
            <a href="./svelte.html" className="text-signal-ink outline-none focus-visible:focus-ring">
              Svelte →
            </a>
            {[
              ["#foundations", "Foundations"],
              ["#components", "Components"],
              ["#forms", "Forms"],
              ["#content", "Content"],
              ["#layout", "Layout"],
              ["#chat", "Chat"],
              ["#charts", "Charts"],
              ["#project", "Project"],
              ["#iso", "Isometric"],
              ["#agents", "For agents"],
            ].map(([href, label]) => (
              <a
                key={href}
                href={href}
                className="outline-none transition-colors hover:text-ink focus-visible:focus-ring"
              >
                {label}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-4">
            <Switch checked={live} onChange={setLive}>
              <span className="label">
                <span className="max-sm:hidden">Line </span>running
              </span>
            </Switch>
            <Switch checked={dark} onChange={(on) => theme.set(on ? "dark" : "light")}>
              <span className="label">
                Night<span className="max-sm:hidden"> shift</span>
              </span>
            </Switch>
          </div>
        </div>
      </header>

      <main id="top" className="relative z-1 mx-auto flex max-w-[1180px] flex-col gap-20 px-5 pt-10 pb-24">
        {/* ── Hero ── */}
        <section className="flex flex-col gap-6">
          <div className="flex flex-col gap-3">
            <span className="label text-signal-ink">UI kit for software factories · v0.1</span>
            <h1 className="max-w-3xl text-4xl leading-[1.1] font-medium tracking-tight text-balance md:text-5xl">
              Raw stock for the people building the machines that build software.
            </h1>
            <p className="max-w-2xl text-base leading-7 text-ink-2">
              Kitbash is a component library for agent fleets, pipelines and work queues: controls, textured charts and
              an isometric kit that draws the state of your line. A framework-free TypeScript core with thin React and
              Svelte shells, styled with Tailwind v4. You copy the source and own it.
            </p>
          </div>

          <Panel
            level={2}
            code="A-00"
            title="Line 1 · live"
            flush
            actions={
              <>
                {sim.incident && (
                  <Badge tone={sim.incident.kind === "failed" ? "fail" : "warn"} variant="solid">
                    {sim.incident.kind === "failed" ? "Test failing" : "Awaiting approval"}
                  </Badge>
                )}
                <StatusLamp
                  status={live ? (sim.incident ? sim.incident.kind : "running") : "idle"}
                  label={live ? undefined : "Paused"}
                />
              </>
            }
          >
            <SceneScroll className="px-2 py-4">
              <FactoryFloor
                title="LINE 1 — MAIN"
                rovers={1}
                items={floorItems(sim.orders)}
                highlight={sim.orders[0].id}
                stations={
                  live
                    ? sim.stations
                    : sim.stations.map((s) => ({ ...s, status: s.variant === "dock" ? s.status : ("idle" as Status) }))
                }
                rework={{ from: "test", to: "build", active: sim.incident?.station === "test" }}
                className="shrink-0"
              />
            </SceneScroll>
            <StatRow className="border-t border-line">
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
        </section>

        {/* ── Principles ── */}
        <section className="grid gap-x-8 gap-y-6 md:grid-cols-3">
          {[
            [
              "Motion means compute",
              "Only things that are actively working move. A pulsing lamp, a flowing belt, a rolling digit: each one is a fact. Nothing animates for decoration, and all of it stops under reduced-motion.",
            ],
            [
              "Texture carries meaning",
              "Hatch is in progress. Cross-hatch is scrap. Dots are waiting. The same three textures mean the same thing on a button, a chart and a machine, so state never depends on colour alone.",
            ],
            [
              "One loud colour",
              "The page is ink on paper. Signal orange is reserved for what is moving right now, and status colours for status. If everything is orange, the line is on fire.",
            ],
            [
              "Drawn, not floated",
              "Hairlines, registration ticks and hard offsets instead of blur shadows and glass. Elevation is two pixels of travel that a button physically spends when you press it.",
            ],
            [
              "One vocabulary",
              "Six states: idle, queued, running, blocked, failed, done. Every component takes the same `status` prop and renders it the same way, in 2D and in isometric.",
            ],
            [
              "Readable by agents",
              "Plain functions, literal class names, semantic tokens, one prop shape per idea, and an AGENTS.md that states the rules. A model can compose it without guessing.",
            ],
          ].map(([title, body], i) => (
            <div key={title} className="flex flex-col gap-1.5 border-t border-ink pt-3">
              <span className="num text-[11px] text-ink-3">P-{String(i + 1).padStart(2, "0")}</span>
              <h3 className="text-base font-semibold">{title}</h3>
              <p className="text-sm leading-6 text-ink-2">{body}</p>
            </div>
          ))}
        </section>

        {/* ── Foundations ── */}
        <Section
          id="foundations"
          code="01"
          title="Foundations"
          lede="Tokens are semantic and live in one CSS file. Components never contain a hex value."
        >
          <div className="grid gap-4 md:grid-cols-2">
            <Panel code="F-01" title="Colour roles">
              <div className="grid grid-cols-4 gap-2">
                {[
                  ["paper", "bg-paper"],
                  ["surface", "bg-surface"],
                  ["sunk", "bg-sunk"],
                  ["line", "bg-line"],
                  ["ink", "bg-ink"],
                  ["ink-2", "bg-ink-2"],
                  ["ink-3", "bg-ink-3"],
                  ["signal", "bg-signal"],
                  ["info", "bg-info"],
                  ["ok", "bg-ok"],
                  ["warn", "bg-warn"],
                  ["fail", "bg-fail"],
                ].map(([name, cls]) => (
                  <div key={name} className="flex flex-col gap-1">
                    <div className={cn("h-9 rounded-xs border border-ink", cls)} />
                    <span className="num text-[11px] text-ink-2">{name}</span>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex items-center gap-3 border-t border-line pt-3">
                <span className="label text-ink-3">Series, fixed order</span>
                {["bg-series-1", "bg-series-2", "bg-series-3", "bg-series-4"].map((c, i) => (
                  <span key={c} className="num flex items-center gap-1 text-[11px] text-ink-2">
                    <span className={cn("size-3", c)} />
                    {i + 1}
                  </span>
                ))}
              </div>
            </Panel>

            <Panel code="F-02" title="Textures">
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    ["hatch", "in progress"],
                    ["hatch-dense", "shade"],
                    ["cross", "scrap"],
                    ["dots", "waiting"],
                  ] as [TextureKind, string][]
                ).map(([kind, meaning]) => (
                  <div key={kind} className="flex flex-col gap-1">
                    <Texture kind={kind} className="h-14 rounded-xs border border-ink bg-surface" />
                    <span className="num text-[11px] text-ink">{kind}</span>
                    <span className="label text-ink-3">{meaning}</span>
                  </div>
                ))}
              </div>
              <div className="mt-4 grid grid-cols-5 gap-2 border-t border-line pt-3">
                {(["signal", "info", "ok", "warn", "fail"] as const).map((tone, i) => (
                  <Texture
                    key={tone}
                    kind={(["hatch", "dots", "hatch-dense", "hatch", "cross"] as const)[i]}
                    tone={tone}
                    className="h-6 rounded-xs border border-current"
                  />
                ))}
              </div>
            </Panel>

            <Panel code="F-03" title="Status vocabulary">
              <div className="grid grid-cols-3 gap-x-4 gap-y-3">
                {STATUSES.map((s) => (
                  <StatusLamp key={s} status={s} />
                ))}
              </div>
              <p className="mt-3 border-t border-line pt-3 text-sm leading-6 text-ink-2">
                Each state has its own shape and colour. Only <span className="num text-ink">running</span> pulses.
              </p>
            </Panel>

            <Panel code="F-04" title="Type">
              <div className="flex flex-col gap-2.5">
                <div className="flex items-baseline gap-3">
                  <span className="label w-16 text-ink-3">Label</span>
                  <span className="label text-ink">Station 04 · Review</span>
                </div>
                <div className="flex items-baseline gap-3">
                  <span className="label w-16 text-ink-3">Body</span>
                  <span className="text-sm">IBM Plex Sans for anything you read.</span>
                </div>
                <div className="flex items-baseline gap-3">
                  <span className="label w-16 text-ink-3">Data</span>
                  <span className="num text-sm">WO-1093 · 6m 03s · 212,900 tok</span>
                </div>
                <div className="flex items-baseline gap-3">
                  <span className="label w-16 text-ink-3">Figure</span>
                  <span className="num text-3xl leading-9 font-medium">93.4%</span>
                </div>
              </div>
            </Panel>
          </div>
        </Section>

        {/* ── Components ── */}
        <Section
          id="components"
          code="02"
          title="Components"
          lede="The controls and readouts of a control room. Native elements where one exists, so keyboard and screen-reader behaviour comes with them."
        >
          <div className="grid gap-4 md:grid-cols-2">
            <Panel code="C-01" title="Button">
              <Controls />
            </Panel>

            <Panel code="C-02" title="Badge · Kbd · Tooltip · Switch">
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge>main</Badge>
                  <Badge tone="info">sonnet-5-5</Badge>
                  <Badge tone="signal" variant="hatch">
                    draft
                  </Badge>
                  <Badge tone="fail" variant="solid">
                    3 failing
                  </Badge>
                  <Badge tone="ok" variant="solid">
                    merged
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <span className="flex items-center gap-1 text-sm text-ink-2">
                    Dispatch <Kbd>⌘</Kbd>
                    <Kbd>↵</Kbd>
                  </span>
                  <Tooltip content="Stops intake. Work already on the line finishes.">
                    <Button size="sm" variant="ghost">
                      Hover for a hint
                    </Button>
                  </Tooltip>
                  <Switch defaultChecked>Auto-merge</Switch>
                  <Switch>Require approval</Switch>
                </div>
              </div>
            </Panel>

            <Panel code="C-03" title="Pipeline" className="md:col-span-2">
              <PipelineDemo incident={sim.incident?.station} tick={sim.tick} live={live} />
            </Panel>

            <Panel code="C-04" title="Meter">
              <div className="flex flex-col gap-4">
                <Meter label="Build" value={sim.agents[1].progress ?? 0} active={live} />
                <Meter label="Token budget" value={0.72} target={0.8} tone="info" valueLabel="1.44M / 2M" />
                <Meter label="Error budget" value={0.94} target={0.8} tone="fail" valueLabel="94% burned" />
              </div>
            </Panel>

            <Panel code="C-05" title="Stamp">
              <StampDemo />
            </Panel>

            <Panel code="C-06" title="Agent card" className="md:col-span-2">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {sim.agents.map((a) => (
                  <AgentCard
                    key={a.name}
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
                ))}
              </div>
              <div className="mt-4 flex flex-col gap-2 border-t border-line pt-4">
                <Caption>critter · the worker drawn in place of its plate</Caption>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {CRITTER_CARDS.map((card) => {
                    const a = sim.agents.find((x) => x.name === card.name)!;
                    const status = live ? a.status : "idle";
                    return (
                      <AgentCard
                        key={card.name}
                        name={a.name}
                        role={a.role}
                        status={status}
                        task={a.task}
                        progress={a.task ? a.progress : undefined}
                        figure={critterCardFigure(card, status)}
                      />
                    );
                  })}
                </div>
              </div>
            </Panel>

            <Panel code="C-07" title="Work order list" flush actions={<Badge>{sim.orders.length} open</Badge>}>
              <QueueDemo orders={sim.orders} />
            </Panel>

            <Panel
              code="C-08"
              title="Log stream"
              flush
              actions={<StatusLamp status={live ? "running" : "idle"} label={live ? "Tailing" : "Paused"} />}
            >
              <LogStream lines={sim.log} live={live} className="h-[281px]" />
            </Panel>

            <Panel code="C-09" title="Tabs" className="md:col-span-2">
              <Tabs>
                <TabList aria-label="Work order detail">
                  <Tab id="plan">Plan</Tab>
                  <Tab id="diff">Diff</Tab>
                  <Tab id="checks">Checks</Tab>
                </TabList>
                <TabPanel id="plan" className="text-sm leading-6 text-ink-2">
                  Four steps across two files. Estimated 9 minutes and 180k tokens.
                </TabPanel>
                <TabPanel id="diff" className="num text-xs leading-5 text-ink-2">
                  <span className="text-ok">
                    + export async function dispatch(event, {"{"} retries = 3 {"}"}) {"{"}
                  </span>
                  <br />
                  <span className="text-fail">− export async function dispatch(event) {"{"}</span>
                </TabPanel>
                <TabPanel id="checks" className="flex flex-wrap gap-4">
                  <StatusLamp status="done" label="Lint" />
                  <StatusLamp status="done" label="Types" />
                  <StatusLamp status="running" label="Tests · 38s" />
                  <StatusLamp status="queued" label="Review" />
                </TabPanel>
              </Tabs>
            </Panel>

            <Panel code="C-10" title="Form fields">
              <FormDemo />
            </Panel>

            <Panel code="C-11" title="Dialog, menu and toasts">
              <OverlayDemo />
            </Panel>

            <Panel code="C-12" title="Data table" flush className="md:col-span-2">
              <TableDemo />
            </Panel>

            {/* ── Parts an app had to build itself ── */}
            <Panel code="C-13" title="Attention card · queue" className="md:col-span-2">
              <AttentionQueueDemo />
            </Panel>
            <Panel code="C-14" title="Collapsible">
              <CollapsibleDemo />
            </Panel>
            <Panel code="C-15" title="Workspace card · External link">
              <WorkspaceCardDemo />
            </Panel>
            <Panel code="C-16" title="Stat row" flush className="md:col-span-2">
              <StatRowDemo />
            </Panel>

            {/* ── Round two: groups that fold, usage, copy ── */}
            <Panel code="C-17" title="Item group · Needs you" className="md:col-span-2">
              <ItemGroupDemo />
            </Panel>
            <Panel code="C-18" title="Usage list">
              <UsageListDemo />
            </Panel>
            <Panel code="C-19" title="Copy button">
              <CopyButtonDemo />
            </Panel>
          </div>
        </Section>

        <FormsSection />
        <ContentSection />
        <LayoutSection />
        <ChatSection />
        <ChatTailSection />
        <DecideSection />

        {/* ── Charts ── */}
        <Section
          id="charts"
          code="07"
          title="Charts"
          lede="Seven chart forms for flow, quality and capacity (two more live under Project views). One axis each, direct labels, hover readouts, and a table for screen readers."
        >
          <div className="grid gap-4 md:grid-cols-6">
            <Panel code="G-01" title="Trend chart · throughput per hour" className="md:col-span-4">
              <TrendChart
                label="Work orders shipped and reworked per hour over the last 24 hours"
                xLabels={HOURS}
                series={[
                  { id: "shipped", label: "Shipped", data: sim.throughput },
                  { id: "rework", label: "Rework", data: sim.rework },
                ]}
                target={{ value: 16, label: "Target 16/h" }}
              />
            </Panel>
            <Panel code="G-02" title="Yield gauge" className="md:col-span-2">
              <YieldGauge
                className="pt-2 [&>svg]:mx-auto"
                value={yieldRatio}
                target={0.95}
                label="First pass"
                caption={`${sim.shipped} of ${sim.entered} merged`}
              />
            </Panel>
            <Panel code="G-03" title="Flow ribbon · where work falls out" className="md:col-span-3">
              <FlowRibbon
                label="Work orders surviving each stage"
                stages={[
                  { id: "in", label: "Intake", count: sim.entered },
                  { id: "plan", label: "Planned", count: Math.round(sim.entered * 0.97) },
                  { id: "build", label: "Built", count: Math.round(sim.entered * 0.9) },
                  { id: "test", label: "Tested", count: Math.round(sim.entered * 0.78) },
                  { id: "ship", label: "Shipped", count: Math.round(sim.entered * 0.74) },
                ]}
              />
            </Panel>
            <Panel code="G-04" title="Cycle strip · time to merge" className="md:col-span-3">
              <CycleStrip values={sim.cycle} limit={900} label="Cycle time per work order" height={200} />
            </Panel>
            <Panel code="G-05" title="Run tape · last runs" className="md:col-span-3">
              <RunTape runs={sim.runs} label="Recent runs" />
              <Legend
                items={[
                  ["bg-ink/80", "Passed"],
                  ["tx-cross text-fail border border-fail", "Failed"],
                  ["tx-hatch-dense text-warn border border-warn", "Rework"],
                ]}
              />
            </Panel>
            <Panel code="G-06" title="Load matrix · utilisation by station" className="md:col-span-3">
              <LoadMatrix
                label="Station utilisation by hour"
                columns={HOURS}
                rows={["Plan", "Build", "Test", "Review"].map((name, r) => ({
                  id: name,
                  label: name,
                  values: HOURS.map((_, c) =>
                    Math.min(
                      1,
                      Math.max(
                        0.04,
                        0.5 + Math.sin((c + r * 5) / 3.2) * 0.38 + (r === 1 ? 0.18 : 0) + Math.cos(c * (r + 2)) * 0.1,
                      ),
                    ),
                  ),
                }))}
              />
              <Legend
                items={[
                  ["bg-ink", "Load = ink area"],
                  ["bg-signal", "Saturated ≥ 90%"],
                ]}
              />
            </Panel>
          </div>
        </Section>

        {/* ── Project views ── */}
        <Section
          id="project"
          code="08"
          title="Project views"
          lede="Three ways to look at the same work: where it sits, when it runs and what it waits for. All three read the same `status`, so a blocked order looks blocked everywhere."
        >
          <div className="grid gap-4 md:grid-cols-5">
            <Panel
              code="P-01"
              title="Board"
              className="md:col-span-5"
              actions={
                <span className="label flex items-center gap-1.5 text-ink-3 max-sm:hidden">
                  Drag, or focus a card and press <Kbd>Shift</Kbd>
                  <Kbd>←</Kbd>
                  <Kbd>→</Kbd>
                </span>
              }
            >
              <BoardDemo />
            </Panel>
            <Panel code="P-02" title="Timeline" className="md:col-span-2">
              <Timeline label="Schedule for the session migration, 09:00 to 17:00" {...SCHEDULE} />
              <Legend
                items={[
                  ["bg-ink", "Done"],
                  ["bg-signal", "Running"],
                  ["tx-dots text-info", "Queued"],
                  ["tx-hatch text-warn", "Blocked"],
                ]}
              />
            </Panel>
            <Panel code="P-03" title="Task graph" className="md:col-span-3">
              <TaskGraph label="Plan for the session migration: tasks and what each waits for" nodes={PLAN} />
            </Panel>
          </div>
          {/* ── Things to click in a graph, and a board in a narrow pane ── */}
          <SelectableGraphPanel />
          <PaneBoardPanel />
        </Section>

        {/* ── Iso ── */}
        <Section
          id="iso"
          code="09"
          title="Isometric kit"
          lede="Composable parts on a shared grid. Each part is a plain function; position with `at: [x, y, z]` and the scene depth-sorts for you. Parts read the same `status` as the 2D components."
        >
          <div className="grid gap-4 md:grid-cols-4">
            {partGallery({
              run,
              live,
              tankLevel: sim.stations[3].load ?? 0.5,
              towerLoad: sim.stations[2].load ?? 0.6,
              traffic: Math.min(1, sim.throughput[23] / 24),
            }).map(({ scene, ...part }) => (
              <Part key={part.code} {...part}>
                <IsoScene {...scene} />
              </Part>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <Panel code="I-19" title="Compose your own cell" flush fill className="lg:col-span-3">
              <SceneScroll className="h-full p-3">
                <IsoScene
                  {...cellScene({
                    run,
                    blocked: !!sim.incident,
                    testLoad: sim.stations[3].load,
                    testQueue: sim.stations[3].queue,
                  })}
                  fit
                />
              </SceneScroll>
            </Panel>
            <Panel code="I-20" title="Source" flush fill className="lg:col-span-2">
              <Code>{CELL_SOURCE}</Code>
            </Panel>
          </div>
          <Panel code="I-21" title="A yard: rovers, a crane and buildings" flush className="mt-4">
            <SceneScroll className="p-3">
              <IsoScene
                {...yardScene({
                  run,
                  blocked: !!sim.incident,
                  load: sim.stations[2].load ?? 0.6,
                  queue: sim.stations[3].queue ?? 3,
                })}
                className="shrink-0"
              />
            </SceneScroll>
          </Panel>
          <Panel
            code="I-22"
            title="Kitbashed: a bent belt, an arm, a scanner, racks, zones, a drone"
            flush
            className="mt-4"
          >
            <SceneScroll className="p-3">
              <IsoScene
                {...worksScene({
                  run,
                  failing: sim.incident?.kind === "failed",
                  stored: 3 + (sim.shipped % 7),
                })}
                className="shrink-0"
              />
            </SceneScroll>
          </Panel>
          <Panel
            code="I-23"
            title="A line on a site: FactoryFloor without its floor, in a larger scene"
            flush
            className="mt-4"
          >
            <SceneScroll className="p-3">
              <IsoScene
                {...siteScene({
                  stations: sim.stations.filter((s) => ["build", "test", "ship"].includes(s.id)),
                  live,
                })}
                className="shrink-0"
              />
            </SceneScroll>
          </Panel>
          {/* ── Things to click on a floor that fits its width ── */}
          <div className="mt-4">
            <SelectableFloorPanel sim={sim} />
          </div>
          {/* ── A hall larger than its panel, in a frame to pan and zoom ── */}
          <div className="mt-4">
            <PanZoomPanel sim={sim} />
          </div>
          {/* ── Movers that select, followed by a spotlight ── */}
          <div className="mt-4">
            <MoverPanel />
          </div>
        </Section>

        {/* ── Agents ── */}
        <Section
          id="agents"
          code="10"
          title="For agents"
          lede="The library is written to be read and composed by a coding model as much as by a person."
        >
          <div className="grid gap-4 md:grid-cols-3">
            {[
              [
                "AGENTS.md",
                "The rules, stated once: which tokens exist, what each texture and status means, when motion is allowed, and how to add a component.",
              ],
              [
                "llms.txt",
                "A flat index of every core function with its purpose and full props, so a model can pick the right part without reading the source.",
              ],
              [
                "registry.json",
                "A shadcn registry with one item per component, generated from the import graph. `npx shadcn add @kitbash/react-board` copies that component and the core files it needs into your repo, so the model edits real files, not a black-box package.",
              ],
            ].map(([name, body]) => (
              <Panel key={name} title={name}>
                <p className="text-sm leading-6 text-ink-2">{body}</p>
              </Panel>
            ))}
          </div>
        </Section>
      </main>

      <footer className="relative z-1 border-t border-ink">
        <div className="mx-auto flex max-w-[1180px] items-center gap-3 px-5 py-4">
          <Mark />
          <span className="label text-ink-3">Kitbash · MIT · cut to length, finish to taste</span>
        </div>
      </footer>
      <Toaster toaster={toaster} />
    </div>
  );
}

/* ── docs-only helpers ─────────────────────────────────────────────────── */

function Mark() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
      <path
        d="M12 2 21 7v10l-9 5-9-5V7Z"
        fill="var(--color-surface)"
        stroke="var(--color-ink)"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M12 12 21 7v10l-9 5Z"
        fill="var(--color-signal)"
        stroke="var(--color-ink)"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M3 7l9 5" stroke="var(--color-ink)" strokeWidth="1.5" />
    </svg>
  );
}

/** One part of the gallery (`partGallery`): its scene, then its code, name and note under a rule. */
function Part({ code, name, note, wide, children }: Omit<GalleryPart, "scene"> & { children: React.ReactNode }) {
  return (
    <Panel flush className={wide ? "md:col-span-2" : undefined}>
      <div className="flex h-44 items-center justify-center p-2 text-ink">{children}</div>
      <div className="border-t border-line px-3 py-2">
        <div className="flex items-baseline gap-2">
          <span className="num text-[11px] text-ink-3">{code}</span>
          <span className="num text-xs font-medium text-ink">{name}</span>
        </div>
        <div className="text-xs leading-5 text-ink-3">{note}</div>
      </div>
    </Panel>
  );
}

function Code({ children }: { children: string }) {
  return (
    <pre className="relative num h-full overflow-x-auto bg-sunk p-3.5 text-[11.5px] leading-[18px] text-ink-2">
      {children}
    </pre>
  );
}

function Legend({ items }: { items: [swatch: string, label: string][] }) {
  return (
    <div className="mt-3 flex flex-wrap gap-4 border-t border-line pt-2.5">
      {items.map(([swatch, label]) => (
        <span key={label} className="label flex items-center gap-1.5 text-ink-2">
          <span className={cn("size-3", swatch)} />
          {label}
        </span>
      ))}
    </div>
  );
}

function Controls() {
  const [pending, setPending] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="primary"
          pending={pending}
          onClick={() => {
            setPending(true);
            setTimeout(() => setPending(false), 1800);
          }}
        >
          {pending ? "Dispatching…" : "Dispatch run"}
        </Button>
        <Button>Pause line</Button>
        <Button variant="danger">Scrap order</Button>
        <Button variant="ghost">View logs</Button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="primary">
          Retry
        </Button>
        <Button size="sm">Requeue</Button>
        <Button size="sm" disabled>
          Disabled
        </Button>
      </div>
      <p className="text-sm leading-6 text-ink-2">
        Press one. The shadow is the button's travel; a pending action shows a moving hatch.
      </p>
    </div>
  );
}

function PipelineDemo({ incident, tick, live }: { incident?: string; tick: number; live: boolean }) {
  const at = live ? Math.floor(tick / 3) % 5 : -1;
  const ids = ["plan", "build", "test", "review", "ship"];
  const labels = ["Plan", "Build", "Test", "Review", "Ship"];
  const details = ["0m 41s", "4m 12s", "1m 08s", "Awaiting", "—"];
  return (
    <div className="flex flex-col gap-5">
      <Pipeline
        stages={ids.map((id, i) => ({
          id,
          label: labels[i],
          detail: i < at ? details[i] : undefined,
          status:
            i < at
              ? "done"
              : i === at
                ? incident === id
                  ? id === "test"
                    ? "failed"
                    : "blocked"
                  : "running"
                : i === at + 1 && live
                  ? "queued"
                  : "idle",
        }))}
      />
      <Pipeline
        size="sm"
        stages={[
          { id: "a", label: "Lint", status: "done" },
          { id: "b", label: "Types", status: "done" },
          { id: "c", label: "Unit", status: "failed" },
          { id: "d", label: "E2E", status: "idle" },
          { id: "e", label: "Deploy", status: "idle" },
        ]}
      />
    </div>
  );
}

function StampDemo() {
  const verdicts: Verdict[] = ["pass", "rework", "fail", "hold"];
  const [n, setN] = useState(0);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex h-16 items-center gap-6 overflow-hidden pl-2">
        <Stamp key={n} verdict={verdicts[n % 4]} by="QA-2 · 14:02" />
        <div className="flex gap-4">
          {verdicts
            .filter((v) => v !== verdicts[n % 4])
            .map((v) => (
              <Stamp key={v} verdict={v} settled className="scale-75" />
            ))}
        </div>
      </div>
      <div>
        <Button size="sm" onClick={() => setN(n + 1)}>
          Stamp next verdict
        </Button>
      </div>
    </div>
  );
}

function QueueDemo({ orders }: { orders: WorkOrder[] }) {
  const [selected, setSelected] = useState("WO-1093");
  return <WorkOrderList items={orders} selected={selected} onSelect={setSelected} />;
}

function BoardDemo() {
  const [cards, setCards] = useState(BOARD_CARDS);
  const [selected, setSelected] = useState("WO-1093");
  return (
    <Board
      label="Work orders by stage"
      columns={BOARD_COLUMNS}
      cards={cards}
      selected={selected}
      onSelect={setSelected}
      onMove={(id, column, before) => setCards((c) => moveCard(c, id, column, before))}
    />
  );
}

function FormDemo() {
  const [title, setTitle] = useState("");
  const [touched, setTouched] = useState(false);
  const [station, setStation] = useState("Build");
  const [review, setReview] = useState(true);
  const missing = touched && !title.trim();
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (!title.trim()) return;
        toaster.push({
          title: `Queued “${title.trim()}”`,
          detail: `Starts at ${station}${review ? ", with human review" : ""}.`,
          status: "queued",
        });
        setTitle("");
        setTouched(false);
      }}
    >
      <Field
        label="Title"
        error={missing ? "A work order needs a title." : undefined}
        hint="One line. The planner writes the rest."
      >
        <Input
          value={title}
          invalid={missing}
          placeholder="Add retry with backoff"
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => setTouched(true)}
        />
      </Field>
      <Field label="Start at">
        <Select value={station} onChange={(e) => setStation(e.target.value)}>
          {STATIONS.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </Select>
      </Field>
      <Field label="Notes">
        <Textarea placeholder="Constraints, links, acceptance checks" />
      </Field>
      <Checkbox checked={review} onChange={setReview}>
        Require human review before ship
      </Checkbox>
      <div>
        <Button type="submit" size="sm">
          Queue work order
        </Button>
      </div>
    </form>
  );
}

function OverlayDemo() {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Menu
          label="Order actions"
          items={ORDER_ACTIONS}
          onSelect={(id) =>
            id === "scrap"
              ? setOpen(true)
              : toaster.push({
                  title: id === "retry" ? "Retry dispatched" : "Requeued",
                  detail: "WO-1093 · Builder-1",
                  status: id === "retry" ? "running" : "queued",
                })
          }
        />
        <Button onClick={() => setOpen(true)}>Open dialog</Button>
        <Button
          variant="ghost"
          onClick={() =>
            toaster.push({
              title: "Tests failed on WO-1094",
              detail: "3 of 212 specs. Stays until dismissed.",
              status: "failed",
            })
          }
        >
          Raise a failure
        </Button>
      </div>
      <p className="text-sm leading-6 text-ink-2">
        The menu opens with <Kbd>↓</Kbd> and closes with <Kbd>Esc</Kbd>. The dialog is the native element, so focus
        stays inside it. Failures stay until dismissed; everything else leaves after five seconds.
      </p>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Scrap WO-1093?"
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Keep it</Button>
            <Button
              variant="danger"
              onClick={() => {
                setOpen(false);
                toaster.push({ title: "WO-1093 scrapped", detail: "Branch kept for 7 days.", status: "idle" });
              }}
            >
              Scrap order
            </Button>
          </>
        }
      >
        The branch is kept for seven days, then deleted. Two downstream orders that wait on this one will be blocked.
      </Dialog>
    </div>
  );
}

function TableDemo() {
  const [sort, setSort] = useState<TableSort | undefined>({ column: "duration", direction: "desc" });
  const [selected, setSelected] = useState("R-2293");
  const rows = useMemo(() => sortRows(RUN_ROWS, sort), [sort]);
  return (
    <DataTable
      label="Recent runs"
      columns={RUN_COLUMNS}
      rows={rows}
      sort={sort}
      selected={selected}
      onSelect={setSelected}
      onSort={(c) => setSort((s) => nextSort(s, c))}
    />
  );
}
