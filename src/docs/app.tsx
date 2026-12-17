import { useEffect, useMemo, useReducer, useState } from "react";
import {
  STATUSES,
  cn,
  createToaster,
  formatDuration,
  formatNumber,
  isoAgent,
  isoArm,
  isoBeacon,
  isoBox,
  isoConveyor,
  isoCrane,
  isoFloor,
  isoLabel,
  isoMast,
  isoPipe,
  isoRack,
  isoRover,
  isoShed,
  isoStack,
  isoStation,
  isoTank,
  isoTower,
  isoZone,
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
import { PaneBoardPanel, SelectableFloorPanel, SelectableGraphPanel } from "./select-demos";
import { CopyButtonDemo, ItemGroupDemo, UsageListDemo } from "./fold-demos";
import { ORDER_ACTIONS, RUN_COLUMNS, RUN_ROWS, STATIONS } from "./basics";
import { ChatSection } from "./chat-section";
import { ChatTailSection } from "./chat-tail-section";
import { DecideSection } from "./decide-section";
import { ContentSection, FormsSection, LayoutSection } from "./kit-sections";
import { CRITTER_CARDS, critterCardFigure } from "./kit-samples";
import { Caption, Section } from "./parts";
import { AttentionQueueDemo, CollapsibleDemo, StatRowDemo, WorkspaceCardDemo } from "./work-demos";
import { liftedBeltScene } from "./lifted";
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
            <div className="relative tx-grid flex justify-center overflow-x-auto px-2 py-4 text-ink">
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
            </div>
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
              <div className="grid grid-cols-5 gap-2">
                {(
                  [
                    ["hatch", "in progress"],
                    ["hatch-dense", "shade"],
                    ["cross", "scrap"],
                    ["dots", "waiting"],
                    ["grid", "floor"],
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
            <Part name="isoBox" note="The solid everything is made of. Per-face fills.">
              <IsoScene
                extent={[3, 3, 1.4]}
                unit={30}
                label="Three boxes with different fills"
                parts={[
                  isoBox({ at: [0, 1.6, 0], size: [1.2, 1.2, 1.2] }),
                  isoBox({
                    at: [1.5, 1.6, 0],
                    size: [1.2, 1.2, 0.7],
                    tone: "signal",
                    top: "solid",
                    left: "tint",
                    right: "dense",
                  }),
                  isoBox({
                    at: [1.5, 0, 0],
                    size: [1.2, 1.2, 1],
                    tone: "info",
                    top: "dots",
                    left: "hatch",
                    right: "cross",
                  }),
                ]}
              />
            </Part>
            <Part
              name="isoStation"
              note="machine · press · scanner (test, review) · arm (work by hand) · dock · gate (approval, policy check). Only a running one moves; a gate's boom swings when it opens or closes."
              wide
            >
              <IsoScene
                extent={[13, 2.2, 2]}
                unit={21}
                label="Station variants: machine, press, scanner, arm, dock and gate"
                parts={(["machine", "press", "scanner", "arm", "dock", "gate"] as const).map((variant, i) =>
                  isoStation({
                    at: [i * 2.2, 0.1, 0],
                    variant,
                    status: variant === "dock" ? "done" : run,
                    load: 0.7,
                    code: `0${i + 1}`,
                  }),
                )}
              />
            </Part>
            <Part name="isoConveyor" note="Flow between stations. `period` sets speed.">
              <IsoScene
                extent={[4, 2.6, 1]}
                unit={30}
                label="Two conveyors"
                parts={[
                  isoConveyor({ at: [0, 0.2, 0], length: 4, running: live, items: 4 }),
                  isoConveyor({
                    at: [0, 1.7, 0],
                    length: 4,
                    running: false,
                    tone: "fail",
                    crateFill: "cross",
                    items: 2,
                  }),
                ]}
              />
            </Part>
            <Part
              name="isoConveyor · lifted"
              note="A belt with `at` above z 0 stands on stilts, no more than 2 apart: a cart drives under it between them."
            >
              <IsoScene {...liftedBeltScene({ live })} />
            </Part>
            <Part
              name="isoConveyor · points"
              note="A belt that turns corners. Crates ride round the turntables and sort past whatever stands in the bend."
              wide
            >
              <IsoScene
                extent={[8, 3.4, 1]}
                unit={26}
                label="A belt with two corners"
                parts={[
                  isoBox({ at: [3.05, 0.2, 0], size: [1.3, 1.2, 1], tone: "info", left: "tint" }),
                  isoConveyor({
                    points: [
                      [0.4, 0.6, 0],
                      [2.4, 0.6, 0],
                      [2.4, 2.8, 0],
                      [5, 2.8, 0],
                      [5, 0.6, 0],
                      [7.6, 0.6, 0],
                    ],
                    running: live,
                    items: 7,
                    period: 12,
                  }),
                ]}
              />
            </Part>
            <Part
              name="isoArm"
              note="Picks work up and puts it down. It swings only while running. On its belts' beat (period = a belt's period ÷ items), it takes the crate that reaches the end of one and puts it down as the next starts on the other."
            >
              <IsoScene
                extent={[4.3, 2.4, 1.9]}
                unit={30}
                label="A robot arm between two belts"
                parts={[
                  isoConveyor({ at: [0, 1.4, 0], length: 1.5, items: 1, period: 4, running: live }),
                  isoConveyor({ at: [2.7, 1.4, 0], length: 1.5, items: 1, period: 4, running: live }),
                  // 0.2 in from the end of the belt in and the start of the belt out, where their crates stop and start
                  isoArm({
                    at: [1.75, 1, 0],
                    pick: [1.3, 1.75, 0.4],
                    place: [2.9, 1.75, 0.4],
                    status: run,
                    carrying: "signal",
                    period: 4,
                  }),
                ]}
              />
            </Part>
            <Part
              name="isoRack"
              note="Storage that fills from the bottom shelf. Dotted slots are room to spare. stacker: a crane in the aisle in front stores work while running; the hatched slot is the one it fills next."
            >
              <IsoScene
                extent={[3.9, 1.6, 1.8]}
                unit={30}
                label={`A rack with 5 of 9 slots full and a stacker crane in front of it (${run}), and a short rack`}
                parts={[
                  isoRack({ at: [0.1, 0.1, 0], count: 5, stacker: true, status: run }),
                  isoRack({ at: [2.9, 0.2, 0], axis: "y", bays: 2, levels: 2, count: 4, tone: "ok", status: "done" }),
                ]}
              />
            </Part>
            <Part
              name="isoRover"
              note="cart · drone. A cart faces the way it drives; a drone flies at the height of its route. They move only while running."
              wide
            >
              <IsoScene
                extent={[7.4, 2.2, 2.4]}
                unit={30}
                label="Two carts on a loop round a machine, and a drone flying over it"
                parts={[
                  isoBox({ at: [1.3, 0.75, 0], size: [0.8, 0.5, 0.9], tone: "info", left: "tint" }),
                  isoBox({ at: [4.9, 0.4, 0], size: [1.6, 1.4, 1.2], tone: "neutral" }),
                  isoRover({
                    variant: "drone",
                    route: [
                      [4.2, 1.1, 1.9],
                      [7.1, 1.1, 1.9],
                    ],
                    loop: "shuttle",
                    status: run,
                    carrying: "info",
                    period: 4,
                  }),
                  isoRover({
                    route: [
                      [0.5, 0.4, 0],
                      [2.9, 0.4, 0],
                      [2.9, 1.6, 0],
                      [0.5, 1.6, 0],
                    ],
                    status: run,
                    carrying: "signal",
                    period: 6,
                  }),
                  isoRover({
                    route: [
                      [0.5, 0.4, 0],
                      [2.9, 0.4, 0],
                      [2.9, 1.6, 0],
                      [0.5, 1.6, 0],
                    ],
                    status: "blocked",
                    progress: 0.9,
                  }),
                ]}
              />
            </Part>
            <Part name="isoCrane" note="A gantry. The trolley carries work across the span.">
              <IsoScene
                extent={[3.4, 1.6, 2.3]}
                unit={26}
                label="A gantry crane over a stack"
                parts={[
                  isoCrane({ at: [0.2, 0.1, 0], span: 3, status: run, carrying: "info", height: 1.8, period: 3.5 }),
                  isoStack({ at: [0.6, 0.6, 0], count: 3 }),
                ]}
              />
            </Part>
            <Part name="isoZone" note="Painted floor. dots = staging, hatch = provisional, cross = quarantine.">
              <IsoScene
                extent={[4.4, 2.4, 0.4]}
                unit={28}
                label="Three floor zones"
                parts={[
                  isoFloor({ size: [4.4, 2.4], grid: "none" }),
                  isoZone({ at: [0.2, 0.2, 0], size: [1.2, 2], fill: "dots", tone: "info", title: "STAGE" }),
                  isoZone({ at: [1.6, 0.2, 0], size: [1.2, 2], fill: "hatch", tone: "warn", title: "TRIAL" }),
                  isoZone({ at: [3, 0.2, 0], size: [1.2, 2], fill: "cross", tone: "fail", title: "SCRAP" }),
                ]}
              />
            </Part>
            <Part
              name="isoShed"
              note="sawtooth: the roof glazing lights up · flat: the roof fans spin. It smokes while running."
              wide
            >
              <IsoScene
                extent={[6.4, 2, 2]}
                unit={26}
                label="Two halls: a sawtooth roof and a flat roof with fans"
                parts={[
                  isoShed({ at: [0.2, 0.1, 0], size: [2.6, 1.8, 0.8], status: run, code: "H1" }),
                  isoShed({
                    at: [3.5, 0.1, 0],
                    size: [2.7, 1.8, 0.8],
                    roof: "flat",
                    status: run,
                    code: "SV",
                    chimney: false,
                  }),
                ]}
              />
            </Part>
            <Part name="isoTank · isoTower" note="Something that fills up; something that oversees.">
              <IsoScene
                extent={[3.6, 1.6, 2.6]}
                unit={24}
                label="Two tanks and a control tower"
                parts={[
                  isoTank({
                    at: [0.1, 0.1, 0],
                    radius: 0.6,
                    height: 1.3,
                    status: run,
                    level: sim.stations[3].load ?? 0.5,
                  }),
                  isoTank({ at: [1.4, 0.1, 0], radius: 0.6, height: 1.3, level: 0.3 }),
                  isoTower({
                    at: [2.7, 0.3, 0],
                    size: [0.9, 0.9, 2.2],
                    status: run,
                    load: sim.stations[2].load ?? 0.6,
                  }),
                ]}
              />
            </Part>
            <Part
              name="isoMast"
              note="Where shipped work serves the world. Rings run out while it serves, more with traffic; a failed dish sags."
            >
              <IsoScene
                extent={[3.4, 2.9, 3]}
                unit={32}
                label={`Three masts: one ${run === "running" ? "serving" : "idle"}, one rate-limited, one down`}
                parts={[
                  isoMast({
                    at: [0.1, 2, 0],
                    height: 2.6,
                    status: run,
                    traffic: Math.min(1, sim.throughput[23] / 24),
                    code: "P1",
                  }),
                  isoMast({ at: [1.3, 1, 0], height: 2.2, status: "blocked", facing: "y" }),
                  isoMast({ at: [2.5, 0, 0], height: 2.6, status: "failed" }),
                ]}
              />
            </Part>
            <Part name="isoStack · isoCrate" note="Queue depth as a pile of work.">
              <IsoScene
                extent={[3.4, 2, 1.6]}
                unit={30}
                label="Stacks of 3, 9 and 14"
                parts={[
                  isoStack({ at: [0, 0.6, 0], count: 3 }),
                  isoStack({ at: [1.2, 0.6, 0], count: 9, tone: "signal" }),
                  isoStack({ at: [2.4, 0.6, 0], count: 14, tone: "warn" }),
                ]}
              />
            </Part>
            <Part name="isoAgent" note="Workers. Hover while working; give one a `route` and it walks.">
              <IsoScene
                extent={[2.6, 1.6, 1.3]}
                unit={34}
                label="Three agents"
                parts={[
                  isoAgent({ at: [0.2, 0.6, 0], status: run }),
                  isoAgent({ at: [1.1, 0.6, 0], status: "blocked" }),
                  isoAgent({ at: [2, 0.6, 0], status: "idle" }),
                ]}
              />
            </Part>
            <Part name="isoBeacon" note="One lamp per state.">
              <IsoScene
                extent={[3.2, 0.6, 1]}
                unit={34}
                label="Beacons for each status"
                parts={STATUSES.map((s, i) => isoBeacon({ at: [0.2 + i * 0.55, 0.3, 0], status: s, height: 0.7 }))}
              />
            </Part>
            <Part name="isoLabel" note="Callouts always face the reader.">
              <IsoScene
                extent={[2.4, 1.6, 2.2]}
                unit={30}
                label="A labelled box"
                parts={[
                  isoBox({ at: [0.4, 0.2, 0], size: [1.2, 1.2, 0.8], left: "tint", tone: "ok" }),
                  isoLabel({ at: [1, 0.8, 0.8], title: "Review", detail: "9 queued", status: "queued" }),
                ]}
              />
            </Part>
            <Part name="isoPipe · isoFloor" note="Routes on the ground: rework, data.">
              <IsoScene
                extent={[3, 3, 0.6]}
                unit={28}
                label="A floor with a flowing route"
                parts={[
                  isoFloor({ size: [3, 3], grid: "dots" }),
                  isoPipe({
                    points: [
                      [0.5, 0.5, 0],
                      [2.5, 0.5, 0],
                      [2.5, 2.5, 0],
                      [0.8, 2.5, 0],
                    ],
                    tone: "warn",
                    flow: live,
                  }),
                ]}
              />
            </Part>
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <Panel code="I-09" title="Compose your own cell" flush className="lg:col-span-3">
              <div className="relative tx-grid flex h-full items-center justify-center overflow-x-auto p-3 text-ink">
                <IsoScene
                  extent={[11, 7.4, 2.6]}
                  unit={30}
                  label="A two-line build cell that merges into one test station"
                  className="shrink-0"
                  parts={[
                    isoFloor({ size: [11, 7.4], title: "CELL B — MERGE" }),
                    isoStation({ at: [1, 0.8, 0], variant: "press", status: run, code: "B1" }),
                    isoStation({
                      at: [1, 4.4, 0],
                      variant: "press",
                      status: sim.incident ? "blocked" : run,
                      code: "B2",
                    }),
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
            <Panel code="I-10" title="Source" flush className="lg:col-span-2">
              <Code>{`<IsoScene
  extent={[11, 7.4, 2.6]}
  label="Build cell"
  parts={[
    isoFloor({ size: [11, 7.4], title: "CELL B" }),

    isoStation({ at: [1, 0.8, 0], variant: "press",
      status: "running", code: "B1" }),
    isoConveyor({ at: [3, 1.45, 0], length: 4.65,
      items: 3, period: 5 }),
    isoConveyor({ at: [6.6, 2.15, 0], axis: "y",
      length: 2.9, reverse: true }),

    isoStation({ at: [7.65, 0.8, 0],
      status: "running", load: 0.71, code: "T1" }),
    isoStack({ at: [7.7, 3.3, 0], count: queue }),
    isoAgent({ at: [3.4, 3, 0], status: "running" }),

    isoPipe({ tone: "warn", dashed: true,
      flow: reworking, points: route }),
    isoLabel({ at: [7.9, 1, 1.3], title: "Test",
      detail: "3 queued", status: "running" }),
  ]}
/>

// The same call works in React and Svelte.
// Or let data draw the whole line:
<FactoryFloor stations={stations}
  rework={{ from: "test", to: "build" }} />`}</Code>
            </Panel>
          </div>
          <Panel code="I-11" title="A yard: rovers, a crane and buildings" flush className="mt-4">
            <div className="relative tx-grid flex justify-center overflow-x-auto p-3 text-ink">
              <IsoScene
                {...yardScene({
                  run,
                  blocked: !!sim.incident,
                  load: sim.stations[2].load ?? 0.6,
                  queue: sim.stations[3].queue ?? 3,
                })}
                className="shrink-0"
              />
            </div>
          </Panel>
          <Panel
            code="I-13"
            title="Kitbashed: a bent belt, an arm, a scanner, racks, zones, a drone"
            flush
            className="mt-4"
          >
            <div className="relative tx-grid flex justify-center overflow-x-auto p-3 text-ink">
              <IsoScene
                {...worksScene({
                  run,
                  failing: sim.incident?.kind === "failed",
                  stored: 3 + (sim.shipped % 7),
                })}
                className="shrink-0"
              />
            </div>
          </Panel>
          {/* ── Things to click on a floor that fits its width ── */}
          <div className="mt-4">
            <SelectableFloorPanel sim={sim} />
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

function Part({
  name,
  note,
  wide,
  children,
}: {
  name: string;
  note: string;
  /** Two columns wide: for a part shown in its variants side by side. */
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Panel flush className={wide ? "md:col-span-2" : undefined}>
      <div className="tx-grid flex h-44 items-center justify-center p-2 text-ink">{children}</div>
      <div className="border-t border-line px-3 py-2">
        <div className="num text-xs font-medium text-ink">{name}</div>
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
  return <WorkOrderList items={orders} selectedId={selected} onSelect={setSelected} />;
}

function BoardDemo() {
  const [cards, setCards] = useState(BOARD_CARDS);
  const [selected, setSelected] = useState("WO-1093");
  return (
    <Board
      label="Work orders by stage"
      columns={BOARD_COLUMNS}
      cards={cards}
      selectedId={selected}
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
      selectedId={selected}
      onSelect={setSelected}
      onSort={(c) => setSort((s) => nextSort(s, c))}
    />
  );
}
