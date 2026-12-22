// Control room: one operator board. Each panel answers one question an operator asks, and its title says which. The
// line and the yard are the hero: they show where work piles up fastest, and every station, crate and building in
// them is a button. One selection runs through every panel and lives in the address (#control-room/order/418); the
// inspector shows everything about it. Panels highlight what the selection touches; none of them filters.
import { createContext, memo, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  attentionPrimary,
  chatActivity,
  cn,
  nextSort,
  quantile,
  sortRows,
  type ChatState,
  type FloorItem,
  type FloorStation,
  type TableColumn,
  type TableSort,
} from "@/core";
import {
  AttentionCard,
  Badge,
  Button,
  Collapsible,
  Critter as CritterBase,
  CycleStrip as CycleStripBase,
  DataTable,
  Dialog,
  EmptyState,
  FactoryFloor,
  FlowRibbon as FlowRibbonBase,
  Icon,
  IsoScene,
  KeyValues,
  LogStream,
  Meter as MeterBase,
  Panel,
  Pipeline,
  RunTape as RunTapeBase,
  Sparkline as SparklineBase,
  Stamp,
  Stat,
  StatRow,
  StatusLamp,
  Tooltip,
  TrendChart as TrendChartBase,
  UsageList as UsageListBase,
  YieldGauge as YieldGaugeBase,
} from "@/react";
import { useWidth, type Width } from "../media";
import { crewPose, focusOf, parseSel, picked, selArg, type Focus, type Selection } from "../selection";
import {
  LIMITS,
  STAGES,
  TIERS,
  agents,
  burnPerHour,
  capIn,
  capped,
  costPerPR,
  costPerPRByDay,
  duration,
  firstPass,
  floorItems,
  lineStatus,
  median,
  stagesFor,
  stations,
  waitingOnYou,
  why,
  type Agent,
  type FactoryState,
  type Order,
  type StageId,
} from "../sim";
import { DAYS, money, ref } from "../state";
import { STORE_SLOTS, yardScene, type YardInputs } from "../yard";
import { href, type TabProps } from "./tab";

// Drawings re-render only when what they show changes: a tick that moves one number leaves the rest alone.
const same = <P,>(a: P, b: P) => JSON.stringify(a) === JSON.stringify(b);
const Critter = memo(CritterBase, same);
const CycleStrip = memo(CycleStripBase, same);
const FlowRibbon = memo(FlowRibbonBase, same);
const Meter = memo(MeterBase, same);
const RunTape = memo(RunTapeBase, same);
const Sparkline = memo(SparklineBase, same);
const TrendChart = memo(TrendChartBase, same);
const UsageList = memo(UsageListBase, same);
const YieldGauge = memo(YieldGaugeBase, same);

type Select = (id: string) => void;
const stageLabel = (id: StageId) => STAGES.find((s) => s.id === id)!.label;
const tokensText = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : `${Math.round(n / 1000)}k`);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const LINK = "label text-ink-2 underline underline-offset-2 outline-none hover:text-ink focus-visible:focus-ring";

export function ControlRoom({ sim, act, decide, arg, chat }: TabProps) {
  const width = useWidth();
  const sel = parseSel(arg);
  const crew = useMemo(() => agents(sim), [sim]);
  const focus = focusOf(sel, sim, crew);
  const select: Select = (id) => (location.hash = href("control-room", selArg(picked(id))));
  const clear = () => (location.hash = href("control-room"));
  const key = selArg(sel);

  // Escape lets go of the selection, unless it belongs to something that uses it (a field, a dialog, a menu)
  useEffect(() => {
    if (!key) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as Element | null;
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (t?.closest?.("input, textarea, select, dialog, [role=menu]")) return;
      location.hash = href("control-room");
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [key]);

  // said once when the selection changes, not on every tick
  const [said, setSaid] = useState("");
  useEffect(() => setSaid(announce(sel, sim)), [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const wide = width === "2xl" || width === "xl";
  const tests = <Tests sim={sim} />;
  const inspector = (
    <Inspector sim={sim} crew={crew} sel={sel} focus={focus} select={select} act={act} decide={decide} />
  );
  const yard = (
    <Yard
      sim={sim}
      crew={crew}
      selected={focus.yard ?? (sel?.kind === "agent" && sel.id === "foreman" ? "tower" : undefined)}
      select={select}
    />
  );

  return (
    <div
      className={cn(
        "grid w-full gap-3 px-3 pt-3 pb-10",
        "[grid-template-areas:'rail'_'strip'_'hero'_'band'_'over']",
        "lg:grid-cols-[minmax(0,1fr)_20rem] lg:[grid-template-areas:'strip_strip'_'hero_rail'_'band_rail'_'over_over']",
        "xl:grid-cols-[minmax(0,1fr)_22rem]",
        "2xl:grid-cols-[21rem_minmax(0,1fr)_25rem] 2xl:[grid-template-areas:'strip_strip_strip'_'rail_hero_insp'_'band_band_insp'_'over_over_over']",
      )}
    >
      <h2 className="sr-only">Control room</h2>
      <SkipLinks />
      <p role="status" className="sr-only">
        {said}
      </p>

      <Strip sim={sim} />

      <div
        className={cn(
          "flex min-w-0 flex-col gap-3 [grid-area:rail]",
          (width === "xl" || width === "lg") && "sticky top-3 max-h-[calc(100dvh-4.75rem)] self-start",
        )}
      >
        <NeedsYou sim={sim} focusOrder={focus.order} select={select} decide={decide} act={act} />
        {width === "2xl" ? tests : null}
        {width === "2xl" ? <Shipped sim={sim} select={select} /> : null}
        {width === "xl" || width === "lg" ? (
          <InspectorPanel sel={sel} clear={clear} className="min-h-0 flex-1">
            {inspector}
          </InspectorPanel>
        ) : null}
      </div>

      <Panel
        id="line"
        tabIndex={-1}
        level={3}
        code="L-01"
        title="Where is work · Line 1"
        flush
        className="outline-none [grid-area:hero]"
        actions={<LineBadges sim={sim} />}
      >
        <div
          className={cn(
            "tx-grid grid text-ink",
            width === "2xl" && "grid-cols-[62fr_38fr]",
            width === "xl" && "grid-cols-[55fr_45fr]",
          )}
        >
          <Line sim={sim} focus={focus} select={select} width={width} />
          {wide ? <div className="flex items-center border-l border-line">{yard}</div> : null}
        </div>
        <Crew sim={sim} crew={crew} focus={focus} sel={sel} select={select} chat={chat} width={width} />
      </Panel>

      <div
        className={cn(
          "grid min-w-0 gap-3 [grid-area:band]",
          width === "2xl" && "grid-cols-[minmax(0,1fr)_minmax(0,30rem)]",
          width === "xl" && "grid-cols-[minmax(0,1fr)_24rem]",
          width === "lg" && "grid-cols-[minmax(0,1fr)_minmax(0,1fr)]",
        )}
      >
        <Stuck sim={sim} focus={focus} select={select} width={width} />
        {width === "sm" ? (
          <Collapsible
            title="What just happened"
            defaultOpen
            level={3}
            className="rounded-sm border border-line bg-surface"
          >
            <LogStream lines={sim.log.slice(-40)} live={lineStatus(sim) === "running"} className="h-64" />
          </Collapsible>
        ) : (
          <Log sim={sim} />
        )}
        {width === "lg" ? (
          <Panel
            level={3}
            code="Y-03"
            title="The yard · money, store, prod"
            flush
            className="col-span-2 mx-auto w-full max-w-[30rem]"
          >
            <div className="tx-grid text-ink">{yard}</div>
          </Panel>
        ) : null}
      </div>

      {width === "2xl" ? (
        <div id="inspector-col" className="relative min-h-[24rem] [grid-area:insp]">
          <InspectorPanel sel={sel} clear={clear} className="absolute inset-0">
            {inspector}
          </InspectorPanel>
        </div>
      ) : null}

      <OverTime sim={sim} width={width} tests={width === "2xl" ? null : tests} yard={width === "sm" ? yard : null} />

      {width === "sm" ? (
        <Dialog open={!!sel} onClose={clear} title="Inspector" side="bottom">
          <div id="inspector" tabIndex={-1} className="outline-none">
            <Level.Provider value={3}>{inspector}</Level.Provider>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}

/** What the status line says when the selection changes. */
function announce(sel: Selection | undefined, sim: FactoryState): string {
  if (!sel) return "Inspecting the whole line";
  if (sel.kind === "order") {
    const o = sim.orders.find((x) => x.n === sel.n);
    return o
      ? `Inspecting #${o.n}: at ${stageLabel(o.stage)}, ${why(o, sim)}, ${sim.tick - o.since} minutes in this stage`
      : `Inspecting #${sel.n}: shipped`;
  }
  if (sel.kind === "station") return `Inspecting the ${stageLabel(sel.id)} station`;
  if (sel.kind === "agent") return `Inspecting ${sel.id}`;
  return `Inspecting the yard: ${YARD_TITLE[sel.id]}`;
}

const YARD_TITLE = { hall: "Night shift hall", budget: "Budget tank", store: "Artifact store", prod: "Production" };

// —— skip links: the drawings hold some 25 buttons; these get a keyboard past them ——

function SkipLinks() {
  const go = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    const el = document.getElementById(id);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "nearest" });
  };
  return (
    <nav aria-label="Jump to" className="absolute top-14 left-3 z-20 flex gap-2">
      {[
        ["needs", "Needs you"],
        ["line", "The line"],
        ["stuck", "What's stuck"],
        ["inspector", "Inspector"],
      ].map(([id, text]) => (
        <a
          key={id}
          href={`#${id}`}
          onClick={go(id)}
          className="label sr-only border border-ink bg-surface px-2 py-1 text-ink focus:not-sr-only focus:focus-ring"
        >
          {text}
        </a>
      ))}
    </nav>
  );
}

// —— K-01: six numbers ——

interface FigureProps {
  label: string;
  value: string;
  unit?: string;
  delta?: number;
  lowerIsBetter?: boolean;
  /** How the figure is counted, for the reader who asks. */
  how: string;
  children?: ReactNode;
}

/** A stat whose slot stands beside its value, so six fit in one short row; the info button says how it is counted. */
function Figure({ how, children, ...stat }: FigureProps) {
  return (
    <Stat
      {...stat}
      className="relative gap-0.5 pr-7 @[56rem]:grid @[56rem]:grid-cols-[auto_minmax(0,1fr)] @[56rem]:items-end @[56rem]:gap-x-3 @[56rem]:[&>[data-part=label]]:col-span-2"
    >
      <div className="min-w-0 pb-1">{children}</div>
      <Tooltip content={how}>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={`How ${stat.label.toLowerCase()} is counted`}
          className="absolute top-1.5 right-1.5"
        >
          <Icon name="info" />
        </Button>
      </Tooltip>
    </Stat>
  );
}

// the stat's own value, not a meter's value label inside its slot
const DENSE =
  "[&_[data-part=grid]>*]:px-3 [&_[data-part=grid]>*]:py-2 [&_[data-part=label]+div>[data-part=value]]:text-2xl [&_[data-part=label]+div>[data-part=value]]:leading-8";

const Strip = memo(function Strip({ sim }: { sim: FactoryState }) {
  const queue = waitingOnYou(sim);
  const recent = sim.cycle.slice(-30);
  const p50 = median(recent);
  const before = median(sim.cycle.slice(-60, -30));
  const days = sim.shippedByDay.slice(0, 29);
  const fp = firstPass(sim.runs.slice(-60));
  const perPR = costPerPRByDay(sim);
  const running = lineStatus(sim) === "running";
  const oldest = queue[0] ? sim.tick - queue[0].since : 0;
  return (
    <section id="figures" aria-label="The fleet in six numbers" className="@container min-w-0 [grid-area:strip]">
      <div className="grid rounded-sm border border-line bg-surface @[86rem]:grid-cols-2">
        <div className="min-w-0 @max-[86rem]:border-b @max-[86rem]:border-line">
          <p className="label border-b border-line px-3 py-0.5 text-ink-3">Flow · fleet, today</p>
          <StatRow columns={3} className={DENSE}>
            <Figure
              label="Shipped today"
              value={String(sim.shippedToday)}
              unit="PRs"
              delta={sim.shippedToday / Math.max(1, mean(days)) - 1}
              how="Pull requests merged today, against the daily mean of the previous 29 days (whole days)"
            >
              <Sparkline height={24} data={sim.shippedByDay} label="Pull requests shipped per day, last 30 days" />
            </Figure>
            <Figure
              label="Idea → merged"
              value={duration(p50)}
              unit="p50"
              delta={before ? p50 / before - 1 : undefined}
              lowerIsBetter
              how="Minutes from filed to merged, median of the last 30 shipped orders, against the 30 before them"
            >
              <span className="num block text-right text-[11px] leading-3 text-ink-3">
                p95 {duration(quantile(recent, 0.95))}
              </span>
              <Sparkline height={18} data={recent} tone="info" label="Minutes from idea to merged, last 30 orders" />
            </Figure>
            <Figure
              label="First pass"
              value={`${Math.round(fp * 100)}%`}
              unit="of last 60"
              how="Test runs that passed on the first try (not failed, not reworked), of the last 60 runs"
            >
              <Meter
                size="sm"
                label="First-pass yield"
                hideLabel
                value={fp}
                target={0.9}
                valueLabel="target 90%"
                tone={fp < 0.9 ? "warn" : "ok"}
              />
            </Figure>
          </StatRow>
        </div>
        <div className="min-w-0 @[86rem]:border-l @[86rem]:border-line">
          <p className="label border-b border-line px-3 py-0.5 text-ink-3">You and cost · fleet, today</p>
          <StatRow columns={3} className={DENSE}>
            <Figure
              label="Waiting on you"
              value={String(queue.length)}
              unit={`of ${LIMITS.review}`}
              how={`Pull requests at your gate. At ${LIMITS.review} the line holds until you review one`}
            >
              <Meter
                size="sm"
                label="Review queue"
                hideLabel
                valueLabel={queue.length ? `oldest ${duration(oldest)}` : "empty"}
                value={queue.length / (LIMITS.review ?? 5)}
                tone={queue.length >= (LIMITS.review ?? 5) ? "warn" : "info"}
              />
            </Figure>
            <Figure
              label="Spent today"
              value={money(sim.spend)}
              unit={`of $${sim.budget}`}
              how={`Today's spend on every agent. At ${money(burnPerHour(sim))}/h the daily cap is reached ${capIn(sim)}`}
            >
              <Meter
                size="sm"
                label="Today's budget"
                hideLabel
                value={Math.min(1, sim.spend / sim.budget)}
                valueLabel={capped(sim) ? "cap reached" : `cap ${capIn(sim)}`}
                tone={sim.spend / sim.budget > 0.85 ? "warn" : "info"}
                active={running}
              />
            </Figure>
            <Figure
              label="Per merged PR"
              value={money(costPerPR(sim))}
              delta={costPerPR(sim) / Math.max(0.01, mean(perPR.slice(0, 29))) - 1}
              lowerIsBetter
              how="Today's spend ÷ pull requests merged today (work still in progress is in the spend), against the 29 days before"
            >
              <Sparkline
                height={24}
                data={perPR}
                format={(v) => money(v)}
                label="Spend per merged pull request, last 30 days"
              />
            </Figure>
          </StatRow>
        </div>
      </div>
    </section>
  );
});

// —— Y-01: what needs you ——

function NeedsYou({
  sim,
  focusOrder,
  select,
  decide,
  act,
}: {
  sim: FactoryState;
  focusOrder?: string;
  select: Select;
  decide: TabProps["decide"];
  act: TabProps["act"];
}) {
  const queue = waitingOnYou(sim);
  const cap = capped(sim);
  const lead = attentionPrimary([
    ...(cap ? [{ status: "blocked" as const }] : []),
    ...queue.map(() => ({ status: "blocked" as const })),
  ]);
  const shown = queue.slice(0, cap ? 2 : 3);
  const count = queue.length + (cap ? 1 : 0);
  return (
    <Panel
      id="needs"
      tabIndex={-1}
      level={3}
      code="Y-01"
      title="Needs you"
      className="shrink-0 outline-none"
      actions={
        <Badge variant={count ? "solid" : "outline"} tone={count ? "warn" : undefined}>
          {count}
        </Badge>
      }
    >
      {count === 0 ? (
        <p className="text-sm text-ink-2">Nothing waits on you. The line runs on its own.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {cap ? (
            <li>
              <AttentionCard
                level={4}
                status="blocked"
                title="Daily budget reached: the line has stopped"
                detail={`Agents spent ${money(sim.spend)} of today's $${sim.budget}. Work in progress is kept.`}
                primary={lead === 0}
                actions={(variant) => (
                  <Button size="sm" variant={variant} onClick={() => act({ type: "budget", by: 5 })}>
                    Raise the cap to ${sim.budget + 5}
                  </Button>
                )}
              />
            </li>
          ) : null}
          {shown.map((o, i) => (
            <li key={o.n}>
              <AttentionCard
                level={4}
                status="blocked"
                title={`#${o.n} ${o.task.title}`}
                primary={i + (cap ? 1 : 0) === lead}
                className={focusOrder === ref(o) ? "outline-2 outline-offset-2 outline-ink" : undefined}
                detail={`${o.task.repo} · waiting ${duration(sim.tick - o.since)} · ${o.rework ? `sent back ${o.rework}×` : "first try"}`}
                actions={(variant) => (
                  <>
                    <Button size="sm" variant={variant} onClick={() => decide(o.n, "pass")}>
                      Approve<span className="sr-only"> #{o.n}</span>
                    </Button>
                    <a href={href("review", o.n)} className={cn(LINK, "px-1")}>
                      Review<span className="sr-only"> #{o.n}</span>
                    </a>
                    <button
                      type="button"
                      aria-pressed={focusOrder === ref(o)}
                      onClick={() => select(ref(o))}
                      className={cn(LINK, "px-1")}
                    >
                      Inspect<span className="sr-only"> #{o.n}</span>
                    </button>
                  </>
                )}
              />
            </li>
          ))}
          {queue.length > shown.length ? (
            <li>
              <a href={href("review")} className={LINK}>
                {queue.length - shown.length} more in Review
              </a>
            </li>
          ) : null}
        </ul>
      )}
    </Panel>
  );
}

// —— T-01: is it passing ——

/** Orders as rows that select them: the number and title, then a line of facts. Fits a narrow rail. */
function OrderList({
  items,
  select,
  selected,
  className,
}: {
  items: { n: number; title: string; status: Agent["status"]; meta: string }[];
  select: Select;
  /** The selected order, as "#418". */
  selected?: string;
  className?: string;
}) {
  return (
    <ul className={cn("flex flex-col", className)}>
      {items.map((o) => (
        <li key={o.n} className="border-b border-line last:border-b-0">
          <button
            type="button"
            aria-current={selected === `#${o.n}` ? "true" : undefined}
            onClick={() => select(`#${o.n}`)}
            className={cn(
              "flex w-full min-w-0 flex-col gap-0.5 px-3.5 py-1.5 text-left outline-none hover:bg-sunk focus-visible:focus-ring focus-visible:-outline-offset-2",
              selected === `#${o.n}` && "bg-sunk shadow-[inset_2px_0_0_var(--color-ink)]",
            )}
          >
            <span className="flex min-w-0 items-center gap-2 text-sm leading-5">
              <StatusLamp size="sm" status={o.status} showLabel={false} />
              <span className="num shrink-0 text-xs text-ink-3">#{o.n}</span>
              <span className="min-w-0 truncate text-ink">{o.title}</span>
            </span>
            <span className="num truncate pl-5 text-[11px] leading-4 text-ink-3">{o.meta}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

// —— S-01: what got done ——

function Shipped({ sim, select }: { sim: FactoryState; select: Select }) {
  const last = [...sim.shipped].reverse().slice(0, 8);
  return (
    <Panel
      level={3}
      code="S-01"
      title="What shipped"
      flush
      scroll
      className="min-h-32 flex-1"
      actions={
        <span className="num text-xs text-ink-3">
          {sim.byYou} you · {sim.byPolicy} policy
        </span>
      }
    >
      <OrderList
        select={select}
        items={last.map((s) => ({
          n: s.n,
          title: s.title,
          status: "done",
          meta: `${s.repo} · ${s.by === "you" ? "approved by you" : "merged by policy"} · ${duration(sim.tick - s.tick)} ago`,
        }))}
      />
    </Panel>
  );
}

const Tests = memo(function Tests({ sim }: { sim: FactoryState }) {
  const runs = sim.runs.slice(-60);
  const fp = firstPass(runs);
  const failing = sim.orders.filter((o) => o.status === "failed").length;
  return (
    <Panel level={3} code="T-01" title="Is it passing" className="shrink-0">
      <div className="flex flex-col gap-2">
        <RunTape height={44} label="The last 60 test runs: failures cross-hatched, rework hatched" runs={runs} />
        <p className="num text-xs text-ink-2">
          {Math.round(fp * 100)}% first pass · {failing} failing now ·{" "}
          {runs.filter((r) => r.status === "blocked").length} reworked
        </p>
      </div>
    </Panel>
  );
});

// —— L-01: the line and the yard ——

function LineBadges({ sim }: { sim: FactoryState }) {
  const held = sim.orders.filter((o) => o.status === "blocked").length;
  return (
    <>
      <Badge>
        <span className="num">WIP {sim.orders.length}</span>
      </Badge>
      <Badge variant={held ? "solid" : "outline"} tone={held ? "warn" : undefined}>
        <span className="num">held {held}</span>
      </Badge>
      <Badge variant="hatch" className="max-sm:hidden">
        {TIERS[sim.tier].label}
      </Badge>
    </>
  );
}

const UNIT: Record<Width, number> = { "2xl": 24, xl: 22, lg: 20, sm: 16 };

const Line = memo(function Line({
  sim,
  focus,
  select,
  width,
}: {
  sim: FactoryState;
  focus: Focus;
  select: Select;
  width: Width;
}) {
  const st = stations(sim);
  const items = floorItems(sim);
  const rework = sim.orders.some((o) => o.stage === "test" && o.status === "failed");
  return (
    <LineScene
      stations={st}
      items={items}
      rework={rework}
      selected={focus.floorSelected}
      highlight={focus.highlight}
      unit={UNIT[width]}
      rovers={width === "sm" ? 0 : 1}
      select={select}
    />
  );
});

/** The floor, drawn again only when what it shows changes. */
const LineScene = memo(
  function LineScene(p: {
    stations: FloorStation[];
    items: FloorItem[];
    rework: boolean;
    selected?: string;
    highlight?: string;
    unit: number;
    rovers: number;
    select: Select;
  }) {
    return (
      <div className="flex min-w-0 justify-center px-1 py-1">
        <FactoryFloor
          fit
          unit={p.unit}
          title="LINE 1"
          stations={p.stations}
          items={p.items}
          rework={{ from: "test", to: "build", active: p.rework }}
          rovers={p.rovers}
          selected={p.selected}
          highlight={p.highlight}
          onSelect={p.select}
          className="w-full"
        />
      </div>
    );
  },
  (a, b) =>
    JSON.stringify([a.stations, a.items, a.rework, a.selected, a.highlight, a.unit, a.rovers]) ===
    JSON.stringify([b.stations, b.items, b.rework, b.selected, b.highlight, b.unit, b.rovers]),
);

const round = (v: number) => Math.round(v * 20) / 20;

function Yard({
  sim,
  crew,
  selected,
  select,
}: {
  sim: FactoryState;
  crew: Agent[];
  selected?: YardInputs["selected"];
  select: Select;
}) {
  const line = lineStatus(sim);
  const working = crew.filter((a) => a.status === "running").length;
  const inputs: YardInputs = {
    run: line === "idle" ? "idle" : capped(sim) ? "blocked" : "running",
    load: round(working / crew.length),
    budgetLeft: round(Math.max(0, 1 - sim.spend / sim.budget)),
    moneyLeft: `$${Math.max(0, sim.budget - sim.spend).toFixed(0)}`,
    // each shipped build's artifacts go into the store; a full store is sent off and starts again
    stored: sim.shippedToday % (STORE_SLOTS + 1),
    // production serves what has shipped: busy with what shipped in the last hour, still while the line is paused
    prod: sim.shippedToday === 0 ? "idle" : sim.running ? "running" : "done",
    lastHour: sim.shipped.filter((s) => sim.tick - s.tick < 60).length,
    traffic: round(Math.min(1, sim.shipped.filter((s) => sim.tick - s.tick < 60).length / 4)),
    night: sim.policies.night,
    selected,
  };
  return <YardScene inputs={inputs} select={select} />;
}

const YardScene = memo(
  function YardScene({ inputs, select }: { inputs: YardInputs; select: Select }) {
    const scene = useMemo(() => yardScene(inputs), [inputs]);
    return (
      <div className="flex w-full min-w-0 justify-center px-1 py-1">
        <IsoScene {...scene} fit onSelect={select} className="w-full" />
      </div>
    );
  },
  (a, b) => JSON.stringify(a.inputs) === JSON.stringify(b.inputs),
);

// —— C-01: the crew ——

function Crew({
  sim,
  crew,
  focus,
  sel,
  select,
  chat,
  width,
}: {
  sim: FactoryState;
  crew: Agent[];
  focus: Focus;
  sel?: Selection;
  select: Select;
  chat: ChatState;
  width: Width;
}) {
  const activity = chatActivity(chat);
  const queue = waitingOnYou(sim);
  const youStatus = queue.length >= (LIMITS.review ?? 5) ? "blocked" : queue.length ? "queued" : "idle";
  const youSelected = sel?.kind === "station" && sel.id === "review";
  const wide = width === "2xl" || width === "xl";
  return (
    <section aria-label="The crew" id="crew" className="border-t border-line bg-surface">
      <h4 className="sr-only">The crew</h4>
      <ul
        className={cn(
          wide
            ? "grid grid-cols-7 divide-x divide-line"
            : "relative flex snap-x snap-mandatory divide-x divide-line overflow-x-auto [&>li]:w-[9.5rem] [&>li]:shrink-0 [&>li]:snap-start",
        )}
      >
        {crew.map((a) => {
          const pressed = sel?.kind === "agent" && sel.id === a.name;
          const related = focus.agents.includes(a.name);
          const foreman = a.name === "foreman" && activity.status === "running";
          return (
            <li key={a.name} className="min-w-0">
              <CrewCell
                big={width === "2xl"}
                name={a.name}
                status={foreman ? "running" : a.status}
                pose={crewPose(a, activity)}
                task={foreman && activity.detail ? `Chat: ${activity.detail}` : (a.task ?? "")}
                progress={a.progress}
                figures={`${tokensText(a.tokens)} tok · ${money(sim.spendBy[a.name] ?? 0)}`}
                pressed={pressed}
                related={related}
                onPress={() => select(a.name)}
              />
            </li>
          );
        })}
        <li className="min-w-0">
          <CrewCell
            big={width === "2xl"}
            name="you"
            human
            status={youStatus}
            pose="review"
            task={
              queue.length
                ? `${queue.length} waiting · oldest ${duration(sim.tick - queue[0].since)}`
                : "Nothing waiting"
            }
            figures={`${sim.byYou} merged today`}
            pressed={youSelected}
            related={youSelected}
            onPress={() => select("review")}
          />
        </li>
      </ul>
    </section>
  );
}

function CrewCell({
  big,
  name,
  human,
  status,
  pose,
  task,
  progress,
  figures,
  pressed,
  related,
  onPress,
}: {
  /** Room for the larger critter. */
  big?: boolean;
  name: string;
  human?: boolean;
  status: Agent["status"];
  pose?: string;
  task: string;
  progress?: number;
  figures: string;
  pressed: boolean;
  related: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onPress}
      className={cn(
        "flex h-full w-full min-w-0 flex-col gap-1 px-2.5 py-2 text-left outline-none hover:bg-sunk focus-visible:focus-ring focus-visible:-outline-offset-2",
        pressed && "bg-sunk",
        // an inset ink frame, which the focus ring (an outline) does not replace
        related && "shadow-[inset_0_0_0_2px_var(--color-ink)]",
      )}
    >
      <span className="flex items-center gap-2">
        <Critter size={big ? "lg" : "md"} name={name} status={status} pose={pose} kind={human ? "human" : undefined} />
        <StatusLamp size="sm" status={status} label={name} className="num min-w-0 text-xs font-medium text-ink" />
      </span>
      <span className="line-clamp-2 min-h-8 text-xs leading-4 text-ink-2">{task}</span>
      {progress !== undefined ? (
        <Meter size="sm" label={`${name} progress`} hideLabel value={progress} active={status === "running"} />
      ) : (
        <span aria-hidden className="h-1.5" />
      )}
      <span className="num text-[11px] leading-4 text-ink-3">{figures}</span>
    </button>
  );
}

// —— O-01: what is stuck ——

const COLUMNS: TableColumn[] = [
  { id: "id", label: "Order", sortable: true, width: "w-16" },
  { id: "title", label: "Title" },
  { id: "repo", label: "Repo", sortable: true },
  { id: "stage", label: "Station", sortable: true },
  { id: "status", label: "Status", sortable: true },
  { id: "inStage", label: "In stage", numeric: true, sortable: true },
  { id: "age", label: "Age", numeric: true, sortable: true },
  { id: "cost", label: "Spent", numeric: true, sortable: true },
  { id: "why", label: "Why" },
];
const NARROW = new Set(["repo", "age", "cost"]);

function Stuck({ sim, focus, select, width }: { sim: FactoryState; focus: Focus; select: Select; width: Width }) {
  const [sort, setSort] = useState<TableSort>({ column: "inStage", direction: "desc" });
  if (width === "sm")
    return (
      <Panel id="stuck" tabIndex={-1} level={3} code="O-01" title="What's stuck" flush className="outline-none">
        <OrderList
          select={select}
          selected={focus.order}
          items={[...sim.orders]
            .sort((a, b) => a.since - b.since)
            .map((o) => ({
              n: o.n,
              title: o.task.title,
              status: o.status,
              meta: `${stageLabel(o.stage)} · ${duration(sim.tick - o.since)} · ${why(o, sim)}`,
            }))}
        />
      </Panel>
    );
  const rank = (o: Order) => STAGES.findIndex((s) => s.id === o.stage);
  const rows = sim.orders.map((o) => ({
    id: ref(o),
    cells: {
      id: { text: ref(o), sortValue: o.n },
      title: o.task.title,
      repo: o.task.repo,
      stage: { text: stageLabel(o.stage), sortValue: rank(o) },
      status: { text: o.status, status: o.status },
      inStage: { text: duration(sim.tick - o.since), sortValue: sim.tick - o.since },
      age: { text: duration(sim.tick - o.born), sortValue: sim.tick - o.born },
      cost: { text: money(o.cost), sortValue: o.cost },
      why: why(o, sim),
    },
  }));
  const columns = width === "2xl" ? COLUMNS : COLUMNS.filter((c) => !NARROW.has(c.id));
  return (
    <Panel
      id="stuck"
      tabIndex={-1}
      level={3}
      code="O-01"
      title="What's stuck · longest in stage first"
      flush
      scroll
      className="h-[17rem] outline-none"
      actions={<span className="num text-xs text-ink-3">{sim.orders.length} open</span>}
    >
      <DataTable
        label="Open orders, longest in stage first"
        columns={columns}
        rows={sortRows(rows, sort)}
        sort={sort}
        onSort={(c) => setSort(nextSort(sort, c))}
        selectedId={focus.order}
        onSelect={select}
        className="[&_td]:py-1.5 [&_td]:whitespace-nowrap [&_td:nth-child(2)]:w-full [&_td:nth-child(2)]:max-w-0 [&_td:nth-child(2)]:truncate [&_th]:py-1.5 [&_th]:whitespace-nowrap"
      />
    </Panel>
  );
}

// —— G-01: what just happened ——

const Log = memo(function Log({ sim }: { sim: FactoryState }) {
  return (
    <Panel
      level={3}
      code="G-01"
      title="What just happened"
      flush
      fill
      className="h-[17rem]"
      actions={<span className="label text-ink-3">fleet · live</span>}
    >
      <LogStream lines={sim.log.slice(-40)} live={lineStatus(sim) === "running"} className="h-full" />
    </Panel>
  );
});

// —— Y-02: the inspector ——

function InspectorPanel({
  sel,
  clear,
  className,
  children,
}: {
  sel?: Selection;
  clear: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Panel
      id="inspector"
      tabIndex={-1}
      level={3}
      code="Y-02"
      title="Inspector"
      scroll
      className={cn("outline-none", className)}
      actions={
        sel ? (
          <Button size="sm" variant="ghost" onClick={clear}>
            Clear<span className="sr-only"> the selection</span>
          </Button>
        ) : (
          <span className="label text-ink-3">select anything</span>
        )
      }
    >
      {children}
    </Panel>
  );
}

interface InspectorProps {
  sim: FactoryState;
  crew: Agent[];
  sel?: Selection;
  focus: Focus;
  select: Select;
  act: TabProps["act"];
  decide: TabProps["decide"];
}

function Inspector(p: InspectorProps) {
  const { sel } = p;
  if (!sel) return <LineToday sim={p.sim} crew={p.crew} />;
  if (sel.kind === "order") return <OrderDetail {...p} n={sel.n} />;
  if (sel.kind === "agent") return <AgentDetail {...p} name={sel.id} />;
  if (sel.kind === "station") return <StationDetail {...p} id={sel.id} />;
  return <YardDetail {...p} id={sel.id} />;
}

/** The level of what the inspector inspects: under its panel's heading (h3), or under the sheet's title (h2) on a phone. */
const Level = createContext<3 | 4>(4);

function Subject({ children }: { children: ReactNode }) {
  const H = useContext(Level) === 3 ? "h3" : "h4";
  return <H className="text-base leading-6 font-semibold text-ink">{children}</H>;
}
function PartHeading({ children }: { children: ReactNode }) {
  const H = useContext(Level) === 3 ? "h4" : "h5";
  return <H className="label text-ink-3">{children}</H>;
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3">
      <PartHeading>{title}</PartHeading>
      {children}
    </div>
  );
}
const Stack = ({ children }: { children: ReactNode }) => <div className="flex flex-col gap-3">{children}</div>;

function LineToday({ sim, crew }: { sim: FactoryState; crew: Agent[] }) {
  const st = stations(sim);
  const total = STAGES.reduce((n, s) => n + sim.stageMinutes[s.id], 0);
  const working = crew.filter((a) => a.status === "running").length;
  const f = sim.flowToday;
  return (
    <Stack>
      <Subject>Line 1 today</Subject>
      <KeyValues
        items={[
          { label: "Working", value: `${working} of ${crew.length} agents`, numeric: true },
          { label: "Burn", value: `${money(burnPerHour(sim))}/h`, numeric: true },
          { label: "Daily cap", value: capIn(sim), numeric: true },
          {
            label: "Merged",
            value: `${sim.byYou + sim.byPolicy} · ${sim.byYou} by you · ${sim.byPolicy} by policy`,
            numeric: true,
          },
          { label: "Sent back", value: String(sim.sentBack), numeric: true },
        ]}
      />
      <Part title="Where time goes">
        <UsageList
          label="Order-minutes by station today"
          columns={["Minutes", "Now"]}
          rows={[...STAGES]
            .sort((a, b) => sim.stageMinutes[b.id] - sim.stageMinutes[a.id])
            .map((s) => ({
              name: s.label,
              values: [`${sim.stageMinutes[s.id]}m`, `${sim.orders.filter((o) => o.stage === s.id).length}`],
              share: sim.stageMinutes[s.id] / Math.max(1, total),
              status: st.find((x) => x.id === s.id)?.status,
            }))}
        />
      </Part>
      <Part title="First-pass flow · shipped today">
        <FlowRibbon
          height={120}
          label="Orders shipped today: how many passed tests, and your review, the first time"
          stages={[
            { id: "built", label: "Shipped", count: f.built },
            { id: "tests", label: "Tests 1st try", count: f.passedFirst },
            { id: "you", label: "You 1st try", count: f.approvedFirst },
          ]}
        />
      </Part>
    </Stack>
  );
}

function OrderDetail({ sim, crew, select, decide, n }: InspectorProps & { n: number }) {
  const o = sim.orders.find((x) => x.n === n);
  const verdict = sim.verdict?.n === n && sim.tick - sim.verdict.tick < 3 ? sim.verdict : undefined;
  const stamp = verdict ? (
    <Stamp key={verdict.tick} verdict={verdict.verdict} by={`you · ${duration(sim.tick - verdict.tick)} ago`} />
  ) : null;
  if (!o) {
    const s = sim.shipped.find((x) => x.n === n);
    return (
      <Stack>
        <Subject>
          #{n} {s ? s.title : ""}
        </Subject>
        {stamp}
        {s ? (
          <>
            <StatusLamp status="done" label="Shipped · it left the floor" />
            <KeyValues
              items={[
                { label: "Repo", value: s.repo },
                { label: "Merged by", value: s.by === "you" ? "you" : "policy" },
                { label: "Shipped", value: `${duration(sim.tick - s.tick)} ago`, numeric: true },
                ...(s.minutes ? [{ label: "Idea → merged", value: duration(s.minutes), numeric: true }] : []),
              ]}
            />
          </>
        ) : (
          <EmptyState title={`#${n} is not on the line`} detail="It shipped before today, or never existed." />
        )}
      </Stack>
    );
  }
  const worker = crew.find((a) => a.order === n);
  const stages = stagesFor(o, sim.tick);
  const runs = sim.runs.filter((r) => r.label === ref(o));
  const lines = sim.log.filter((l) => l.text.includes(ref(o)) || l.text.includes(`order ${n}`)).slice(-5);
  return (
    <Stack>
      <div className="flex flex-col gap-1">
        <StatusLamp status={o.status} label={`${stageLabel(o.stage)} · ${o.status}`} />
        <Subject>
          <span className="num">#{o.n}</span> {o.task.title}
        </Subject>
        <p className="text-sm leading-5 text-ink-2">{why(o, sim)}</p>
      </div>
      {stamp}
      <Pipeline stages={stages} size="sm" />
      <KeyValues
        layout="inline"
        className="[&_dd]:text-xs"
        items={stages.filter((x) => x.detail).map((x) => ({ label: x.label, value: x.detail!, numeric: true }))}
      />
      <KeyValues
        items={[
          { label: "Repo", value: o.task.repo },
          { label: "Kind", value: o.task.kind },
          { label: "In stage", value: duration(sim.tick - o.since), numeric: true },
          { label: "Age", value: duration(sim.tick - o.born), numeric: true },
          { label: "Spent", value: money(o.cost), numeric: true },
          { label: "Sent back", value: `${o.testFails} by tests · ${o.youSentBack} by you`, numeric: true },
        ]}
      />
      {worker ? (
        <button type="button" onClick={() => select(worker.name)} className={cn(LINK, "self-start")}>
          Worked by {worker.name} →
        </button>
      ) : null}
      {o.stage === "review" ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="secondary" onClick={() => decide(o.n, "pass")}>
            Approve #{o.n}
          </Button>
          <a href={href("review", o.n)} className={LINK}>
            Open #{o.n} in Review →
          </a>
        </div>
      ) : null}
      {runs.length ? (
        <Part title="Its test runs">
          <RunTape height={32} label={`Test runs of #${o.n}`} runs={runs} />
        </Part>
      ) : null}
      {lines.length ? (
        <Part title="Its last log lines">
          <KeyValues items={lines.map((l) => ({ label: l.time ?? "", value: `${l.source} ${l.text}` }))} />
        </Part>
      ) : null}
    </Stack>
  );
}

function AgentDetail({ sim, crew, select, name }: InspectorProps & { name: string }) {
  const a = crew.find((x) => x.name === name);
  if (!a) return <EmptyState title="No such agent" />;
  const source = a.name.startsWith("smith") ? "smith" : a.name;
  const lines = sim.log.filter((l) => l.source === source).slice(-5);
  const history = sim.tokenHistory[a.name] ?? [];
  return (
    <Stack>
      <div className="flex items-end gap-3">
        <Critter
          size="xl"
          name={a.name}
          status={a.status}
          pose={crewPose(a)}
          label={`${a.name}, ${a.status}, ${a.role}`}
        />
        <div className="flex min-w-0 flex-col gap-1 pb-2">
          <Subject>{a.name}</Subject>
          <StatusLamp status={a.status} label={`${a.status} · ${a.role}`} />
        </div>
      </div>
      <p className="text-sm leading-5 text-ink-2">{a.task}</p>
      {a.progress !== undefined ? (
        <Meter size="sm" label="Progress" value={a.progress} active={a.status === "running"} />
      ) : null}
      <KeyValues
        items={[
          { label: "Station", value: a.station },
          { label: "Tokens today", value: a.tokens.toLocaleString("en-US"), numeric: true },
          { label: "Spent today", value: money(sim.spendBy[a.name] ?? 0), numeric: true },
          { label: "Last hour", value: `${tokensText(history.reduce((x, y) => x + y, 0))} tokens`, numeric: true },
        ]}
      />
      {a.order !== undefined ? (
        <button type="button" onClick={() => select(`#${a.order}`)} className={cn(LINK, "self-start")}>
          Working on #{a.order} →
        </button>
      ) : null}
      <Part title="Tokens per minute, last hour">
        <Sparkline height={36} data={history} label={`Tokens ${a.name} used per minute, last 60 minutes`} />
      </Part>
      {lines.length ? (
        <Part title="Its last log lines">
          <KeyValues items={lines.map((l) => ({ label: l.time ?? "", value: l.text }))} />
        </Part>
      ) : null}
    </Stack>
  );
}

function StationDetail({ sim, crew, select, id }: InspectorProps & { id: StageId }) {
  const st = stations(sim).find((s) => s.id === id)!;
  const here = sim.orders.filter((o) => o.stage === id).sort((a, b) => a.since - b.since);
  const limit = LIMITS[id];
  const oldest = here[0] ? duration(sim.tick - here[0].since) : "none";
  const fp = firstPass(sim.runs.slice(-60));
  return (
    <Stack>
      <Subject>{st.label} station</Subject>
      <StatusLamp status={st.status} label={st.detail ?? st.status} className="num" />
      {limit ? (
        <Meter
          size="sm"
          label="Holding"
          value={here.length / limit}
          valueLabel={`${here.length} of ${limit}`}
          tone={here.length >= limit ? "warn" : "info"}
        />
      ) : null}
      <KeyValues
        items={[
          ...(limit ? [] : [{ label: "Holding", value: String(here.length), numeric: true }]),
          { label: "Oldest here", value: oldest, numeric: true },
          { label: "Order-minutes today", value: String(sim.stageMinutes[id]), numeric: true },
          {
            label: "Agents",
            value:
              id === "review"
                ? "you"
                : crew
                    .filter((a) => a.station === id)
                    .map((a) => a.name)
                    .join(", ") || "none",
          },
          ...(id === "ship"
            ? [{ label: "Merged today", value: `${sim.byYou} by you · ${sim.byPolicy} by policy`, numeric: true }]
            : []),
        ]}
      />
      {here.length ? (
        <OrderList
          className="-mx-3.5 border-y border-line"
          select={select}
          items={here.map((o) => ({
            n: o.n,
            title: o.task.title,
            status: o.status,
            meta: `${duration(sim.tick - o.since)} here · ${why(o, sim)}`,
          }))}
        />
      ) : (
        <p className="text-sm text-ink-2">Nothing here.</p>
      )}
      {id === "review" && here.length ? (
        <a href={href("review")} className={LINK}>
          Review the oldest ({oldest}) →
        </a>
      ) : null}
      {id === "test" ? (
        <Part title="First pass, last 60 runs">
          <YieldGauge
            className="mx-auto max-w-[14rem]"
            value={fp}
            target={0.9}
            label="First pass"
            caption={`${Math.round(fp * 60)} of 60 first try`}
          />
          <RunTape height={32} label="The last 30 test runs" runs={sim.runs.slice(-30)} />
        </Part>
      ) : null}
    </Stack>
  );
}

function YardDetail({ sim, crew, act, select, id }: InspectorProps & { id: "hall" | "budget" | "store" | "prod" }) {
  if (id === "budget")
    return (
      <Stack>
        <Subject>Budget tank</Subject>
        <Meter
          label="Spent today"
          value={Math.min(1, sim.spend / sim.budget)}
          valueLabel={`${money(sim.spend)} of $${sim.budget}`}
          tone={sim.spend / sim.budget > 0.85 ? "warn" : "info"}
          active={lineStatus(sim) === "running"}
        />
        <KeyValues
          items={[
            { label: "Tier", value: TIERS[sim.tier].label },
            { label: "Rate", value: `$${TIERS[sim.tier].rate.toFixed(4)} per agent-minute`, numeric: true },
            { label: "Burn now", value: `${money(burnPerHour(sim))}/h`, numeric: true },
            { label: "Cap", value: capIn(sim), numeric: true },
          ]}
        />
        <Part title="Spend per day, last 30 days">
          <Sparkline height={36} data={sim.spendByDay} format={(v) => money(v)} label="Spend per day, last 30 days" />
        </Part>
        <Button size="sm" variant="secondary" className="self-start" onClick={() => act({ type: "budget", by: 5 })}>
          Raise the cap to ${sim.budget + 5}
        </Button>
      </Stack>
    );
  if (id === "store") {
    const last = [...sim.shipped].reverse().slice(0, STORE_SLOTS);
    return (
      <Stack>
        <Subject>Artifact store</Subject>
        <p className="text-sm leading-5 text-ink-2">
          Each shipped build's artifacts, put away by the stacker crane. {sim.shippedToday % (STORE_SLOTS + 1)} of{" "}
          {STORE_SLOTS} slots are full; a full store is sent off and starts again.
        </p>
        <OrderList
          className="-mx-3.5 border-y border-line"
          select={select}
          items={last.map((s) => ({
            n: s.n,
            title: s.title,
            status: "done",
            meta: `${s.repo} · ${duration(sim.tick - s.tick)} ago`,
          }))}
        />
      </Stack>
    );
  }
  if (id === "prod") {
    const hour = sim.shipped.filter((s) => sim.tick - s.tick < 60);
    return (
      <Stack>
        <Subject>Production</Subject>
        <KeyValues
          items={[
            { label: "Shipped, last hour", value: String(hour.length), numeric: true },
            { label: "Shipped today", value: String(sim.shippedToday), numeric: true },
          ]}
        />
        <Meter label="Traffic" value={Math.min(1, hour.length / 4)} valueLabel={`${hour.length} of 4 an hour`} />
        {hour.length ? (
          <OrderList
            className="-mx-3.5 border-y border-line"
            select={select}
            items={[...hour].reverse().map((s) => ({
              n: s.n,
              title: s.title,
              status: "done",
              meta: `${s.by === "you" ? "approved by you" : "merged by policy"} · ${duration(sim.tick - s.tick)} ago`,
            }))}
          />
        ) : null}
      </Stack>
    );
  }
  const janitor = crew.find((a) => a.name === "janitor")!;
  return (
    <Stack>
      <Subject>Night shift hall</Subject>
      <div className="flex items-center gap-3">
        <Critter size="sm" name="janitor" status={janitor.status} pose={crewPose(janitor)} />
        <StatusLamp status={janitor.status} label={`janitor · ${janitor.task}`} />
      </div>
      <KeyValues
        items={[
          { label: "Night shift", value: sim.policies.night ? "on, 02:00 on the cheap tier" : "off" },
          { label: "Tokens today", value: janitor.tokens.toLocaleString("en-US"), numeric: true },
          { label: "Spent today", value: money(sim.spendBy.janitor ?? 0), numeric: true },
        ]}
      />
      <a href={href("settings")} className={LINK}>
        Night shift settings →
      </a>
    </Stack>
  );
}

// —— H: over time, below the fold ——

const OverTime = memo(function OverTime({
  sim,
  width,
  tests,
  yard,
}: {
  sim: FactoryState;
  width: Width;
  tests: ReactNode;
  yard: ReactNode;
}) {
  const panels = (
    <>
      <Panel level={3} code="H-01" title="Spend per day vs the cap">
        <TrendChart
          height={150}
          label="Spend per day over the last 30 days, against the daily cap"
          series={[{ id: "spend", label: "Spent", data: sim.spendByDay }]}
          xLabels={DAYS}
          target={{ value: sim.budget, label: `cap $${sim.budget}` }}
          format={(v) => money(v)}
        />
      </Panel>
      <Panel level={3} code="H-02" title="Idea → merged · every order">
        <CycleStrip
          values={sim.cycle}
          limit={240}
          format={(m) => duration(m)}
          label="Minutes from filed to merged for each of the last shipped orders; past 4 hours drawn hollow"
        />
      </Panel>
      {tests}
    </>
  );
  if (width === "sm")
    return (
      <div className="flex flex-col gap-3 [grid-area:over]">
        {yard ? (
          <Collapsible
            title="The yard · money, store, prod"
            level={3}
            className="rounded-sm border border-line bg-surface"
          >
            <div className="tx-grid text-ink">{yard}</div>
          </Collapsible>
        ) : null}
        <Collapsible title="Over time" level={3} className="rounded-sm border border-line bg-surface">
          <div className="flex flex-col gap-3 p-2">{panels}</div>
        </Collapsible>
      </div>
    );
  return (
    <section
      aria-label="Over time"
      className="grid gap-3 [contain-intrinsic-size:auto_22rem] [content-visibility:auto] [grid-area:over] md:grid-cols-2 xl:grid-cols-3"
    >
      {panels}
    </section>
  );
});
