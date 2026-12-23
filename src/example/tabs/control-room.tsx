// Control room: one operator board, built from Kitbash components as they come. Each panel answers one question an
// operator asks, and its title says which. The line and the yard show where work piles up; every station, crate,
// building and worker in them is a button. One selection runs through every panel and lives in the address
// (#control-room/order/418); the inspector, a pane of its own, shows everything about it.
import { memo, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  attentionPrimary,
  buttonClass,
  chatActivity,
  critter,
  LINK_CLASS,
  nextSort,
  quantile,
  sortRows,
  type ChatState,
  type FloorItem,
  type FloorStation,
  type LogLine,
  type Run,
  type TableColumn,
  type TableSort,
  type WorkOrder,
} from "@/core";
import {
  AgentCard as AgentCardBase,
  AttentionCard,
  Badge,
  Button,
  CycleStrip as CycleStripBase,
  DataTable,
  Dialog,
  Divider,
  EmptyState,
  FactoryFloor,
  FlowRibbon as FlowRibbonBase,
  IsoScene,
  KeyValues,
  LogStream,
  Markdown,
  Meter as MeterBase,
  Pane,
  Panel,
  Panes,
  Pipeline,
  RunTape as RunTapeBase,
  Sparkline as SparklineBase,
  Stamp,
  Stat,
  StatRow,
  StatusLamp,
  TrendChart as TrendChartBase,
  UsageList as UsageListBase,
  WorkOrderList,
  YieldGauge as YieldGaugeBase,
} from "@/react";
import { useMedia, useWidth, type Width } from "../media";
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
  shownStatus,
  stagesFor,
  stations,
  stuck,
  waitingOnYou,
  why,
  type Agent,
  type FactoryState,
  type Order,
  type Shipped,
  type StageId,
} from "../sim";
import { DAYS, money, ref } from "../state";
import { STORE_SLOTS, yardScene, type YardInputs } from "../yard";
import { href, type TabProps } from "./tab";

// Drawings re-render only when what they show changes: a tick that moves one number leaves the rest alone.
const same = <P,>(a: P, b: P) => JSON.stringify(a) === JSON.stringify(b);
const AgentCard = memo(AgentCardBase, same);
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
const NEWLINE = String.fromCharCode(10);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
/** The address that inspects what a drawing or a list reported ("#418", "smith-a", "test", "yard:budget"). */
const inspect = (id: string) => href("control-room", selArg(picked(id)));

/** The board and the inspector, side by side: the inspector is its own pane, so it stays in view. */
const COLUMNS: Record<Width, string> = {
  "2xl": "minmax(0,1fr) 26rem",
  xl: "minmax(0,1fr) 24rem",
  lg: "minmax(0,1fr) 21rem",
  sm: "minmax(0,1fr) 21rem",
};

export function ControlRoom({ sim, act, decide, arg, chat }: TabProps) {
  const width = useWidth();
  const sel = parseSel(arg);
  const crew = useMemo(() => agents(sim), [sim]);
  const focus = focusOf(sel, sim, crew);
  const select: Select = (id) => (location.hash = inspect(id));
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

  // said when the selection changes, and again when what is selected moves on (a stage, a status, shipped); not on
  // every tick
  const [said, setSaid] = useState("");
  const topic = `${key ?? ""}|${subjectState(sel, sim)}`;
  useEffect(() => setSaid(announce(sel, sim)), [topic]); // eslint-disable-line react-hooks/exhaustive-deps

  const phone = width === "sm";
  // the widest board: a column of its own for what needs you, the tests and the yard, and the two figure panels side
  // by side, each wide enough for its three figures in a row (StatRow goes three across at 42rem)
  const roomy = useMedia("(min-width: 113rem)");
  // wide enough for the log to stand beside the line, so neither leaves room unused around it
  const beside = useMedia("(min-width: 90rem)");
  const live = lineStatus(sim) === "running";
  const needs = <NeedsYou sim={sim} decide={decide} act={act} />;
  const tests = <Tests runs={sim.runs.slice(-60)} failing={sim.orders.filter((o) => o.status === "failed").length} />;
  const yard = (
    <Yard
      sim={sim}
      crew={crew}
      selected={focus.yard ?? (sel?.kind === "agent" && sel.id === "foreman" ? "tower" : undefined)}
      select={select}
      narrow={roomy || phone}
    />
  );
  const inspector = <Inspector sim={sim} crew={crew} sel={sel} select={select} act={act} decide={decide} />;
  const line = <LinePanel sim={sim} focus={focus} select={select} phone={phone} />;
  const crewPanel = <Crew sim={sim} crew={crew} sel={sel} chat={chat} />;
  const stuckPanel = <Stuck sim={sim} focus={focus} select={select} phone={phone} />;
  const log = (beside: boolean) => <Log lines={sim.log.slice(-40)} live={live} beside={beside} />;
  // wide: the log stands beside the line, as tall as it; narrower, under it beside the table
  const middle = beside ? (
    <>
      <div className="flex gap-3">
        <div className="w-full max-w-3xl min-w-0">{line}</div>
        {/* the log takes the line's height and scrolls inside it, rather than growing the row */}
        <div className="relative min-w-96 flex-1">
          <div className="absolute inset-0 flex">{log(true)}</div>
        </div>
      </div>
      {crewPanel}
      {stuckPanel}
    </>
  ) : (
    <>
      {line}
      {crewPanel}
      <div className="grid gap-3 xl:grid-cols-2">
        {stuckPanel}
        {log(false)}
      </div>
    </>
  );

  return (
    <>
      <h2 className="sr-only">Control room</h2>
      <SkipLinks />
      <p role="status" className="sr-only">
        {said}
      </p>
      <Panes columns={COLUMNS[width]}>
        <Pane label="The board">
          <div className="flex flex-col gap-3 p-3">
            {phone ? needs : null}
            <Figures figures={figures(sim)} together={!roomy} />
            {roomy ? (
              <div className="flex gap-3">
                <div className="flex w-80 shrink-0 flex-col gap-3">
                  {needs}
                  {tests}
                  <YardPanel>{yard}</YardPanel>
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-3">{middle}</div>
              </div>
            ) : (
              middle
            )}
            <section aria-label="Over time" className="grid gap-3 md:grid-cols-2">
              {roomy ? null : <YardPanel>{yard}</YardPanel>}
              {roomy ? null : tests}
              <OverTime spendByDay={sim.spendByDay} budget={sim.budget} cycle={sim.cycle.slice(-30)} />
            </section>
          </div>
        </Pane>
        <Pane label="Inspector" collapsed={phone}>
          {phone ? null : (
            <div className="flex flex-col gap-3 p-3">
              {roomy ? null : needs}
              <InspectorPanel sim={sim} sel={sel} clear={clear}>
                {inspector}
              </InspectorPanel>
            </div>
          )}
        </Pane>
      </Panes>
      {phone ? (
        <Dialog open={!!sel} onClose={clear} title={subject(sel, sim)} side="bottom">
          <div id="inspector">{inspector}</div>
        </Dialog>
      ) : null}
    </>
  );
}

/** What the selected thing is doing, in a word: the status line speaks again when it changes. */
function subjectState(sel: Selection | undefined, sim: FactoryState): string {
  if (sel?.kind !== "order") return "";
  const o = sim.orders.find((x) => x.n === sel.n);
  return o ? `${o.stage}:${shownStatus(o, sim)}` : sim.shipped.some((x) => x.n === sel.n) ? "shipped" : "gone";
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

/** What the inspector is about, as its title. */
function subject(sel: Selection | undefined, sim: FactoryState): string {
  if (!sel) return "Line 1 today";
  if (sel.kind === "order") {
    const o = sim.orders.find((x) => x.n === sel.n);
    const s = sim.shipped.find((x) => x.n === sel.n);
    return `#${sel.n} ${o?.task.title ?? s?.title ?? ""}`.trim();
  }
  if (sel.kind === "agent") return sel.id;
  if (sel.kind === "station") return `${stageLabel(sel.id)} station`;
  return YARD_TITLE[sel.id];
}

// —— skip links: the drawings hold some 25 buttons; these get a keyboard past them ——

function SkipLinks() {
  const go = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    const el = document.getElementById(id);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "nearest" });
  };
  return (
    <nav aria-label="Jump to" className="absolute top-2 left-3 z-20 flex gap-2">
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
          className={buttonClass({ size: "sm", class: "sr-only focus:not-sr-only" })}
        >
          {text}
        </a>
      ))}
    </nav>
  );
}

// —— K-01, K-02: six numbers ——

/** The six numbers, worked out once per tick: the panels draw again only when one of them changes. */
function figures(sim: FactoryState) {
  const queue = waitingOnYou(sim);
  const recent = sim.cycle.slice(-30);
  const p50 = median(recent);
  const before = median(sim.cycle.slice(-60, -30));
  const perPR = costPerPRByDay(sim);
  return {
    shipped: sim.shippedToday,
    shippedByDay: sim.shippedByDay,
    // whole days only: today is not over, so it is shown against them and not compared
    shippedMean: mean(sim.shippedByDay.slice(0, 29)),
    p50,
    p95: quantile(recent, 0.95),
    p50Before: before,
    recent,
    fp: firstPass(sim.runs.slice(-60)),
    waiting: queue.length,
    oldest: queue[0] ? sim.tick - queue[0].since : 0,
    spend: sim.spend,
    budget: sim.budget,
    burn: burnPerHour(sim),
    capIn: capIn(sim),
    capped: capped(sim),
    running: lineStatus(sim) === "running",
    perPR: costPerPR(sim),
    perPRBefore: mean(perPR.slice(0, 29)),
    perPRByDay: perPR,
  };
}
type FigureSet = ReturnType<typeof figures>;

/** How each figure is counted, for the reader who asks: a button in the panel's header opens it. */
function HowCounted({ what, text }: { what: string; text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {/* sm: an action in a panel's header, which a md button would make taller than its 40px row */}
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        How counted<span className="sr-only">: {what}</span>
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={`How ${what} are counted`}>
        <Markdown text={text} />
      </Dialog>
    </>
  );
}

/**
 * The six figures: flow, then you and cost. Side by side when each panel can hold its three in a row; narrower, one
 * panel holds all six, so no row ends in an empty cell.
 */
const Figures = memo(function Figures({ figures: f, together }: { figures: FigureSet; together: boolean }) {
  const review = LIMITS.review ?? 5;
  const flowText = [
    `- **Shipped today**: pull requests merged today so far. The line is the last 30 days; today is not over, so it is not compared. The 29 days before it shipped ${f.shippedMean.toFixed(1)} a day.`,
    `- **Idea → merged**: minutes from filed to merged, the median of the last 30 shipped orders, against the median of the 30 before them. The slowest of those 30 (p95) took ${duration(f.p95)}.`,
    "- **First pass**: test runs that passed on the first try (not failed, not reworked), of the last 60 runs. The same window everywhere it is shown; the tick is the 90% target.",
  ];
  const costText = [
    `- **Waiting on you**: pull requests at your gate. At ${review} the line holds until you review one.`,
    `- **Spent today**: today's spend on every agent. At the last hour's burn, ${money(f.burn)}/h, the daily cap is reached ${f.capIn}.`,
    "- **All-in per PR**: everything the fleet spent today (night shift, chat, retries, work still open) ÷ pull requests shipped today, against the mean of the 29 days before. An order's own cost, in the inspector, is only the minutes worked on it.",
  ];
  const flow = [
    <Stat key="shipped" label="Shipped today" value={String(f.shipped)} unit="PRs">
      <Sparkline data={f.shippedByDay} label="Pull requests shipped per day, last 30 days" />
    </Stat>,
    <Stat
      key="cycle"
      label="Idea → merged"
      value={duration(f.p50)}
      unit="p50"
      delta={f.p50Before ? f.p50 / f.p50Before - 1 : undefined}
      lowerIsBetter
    >
      <Sparkline data={f.recent} tone="info" label="Minutes from idea to merged, last 30 orders" />
    </Stat>,
    <Stat key="fp" label="First pass" value={`${Math.round(f.fp * 100)}%`} unit="last 60 runs">
      <Meter
        label="First-pass yield"
        hideLabel
        value={f.fp}
        target={0.9}
        valueLabel="target 90%"
        tone={f.fp < 0.9 ? "warn" : "ok"}
      />
    </Stat>,
  ];
  const cost = [
    <Stat key="waiting" label="Waiting on you" value={String(f.waiting)} unit={`of ${review}`}>
      <Meter
        label="Review queue"
        hideLabel
        valueLabel={f.waiting ? `oldest ${duration(f.oldest)}` : "empty"}
        value={f.waiting / review}
        tone={f.waiting >= review ? "warn" : "info"}
      />
    </Stat>,
    <Stat key="spent" label="Spent today" value={money(f.spend)} unit={`of $${f.budget}`}>
      <Meter
        label="Today's budget"
        hideLabel
        value={Math.min(1, f.spend / f.budget)}
        valueLabel={f.capped ? "cap reached" : f.capIn === "paused" ? "paused" : `cap ${f.capIn}`}
        tone={f.spend / f.budget > 0.85 ? "warn" : "info"}
        active={f.running}
      />
    </Stat>,
    <Stat
      key="perPR"
      label="All-in per PR"
      value={money(f.perPR)}
      delta={f.perPR / Math.max(0.01, f.perPRBefore) - 1}
      lowerIsBetter
    >
      <Sparkline
        data={f.perPRByDay}
        format={(v) => money(v)}
        label="All-in spend per shipped pull request, last 30 days"
      />
    </Stat>,
  ];
  if (together)
    return (
      <section id="figures" aria-label="The fleet in six numbers">
        <Panel
          level={3}
          code="K-01"
          title="Flow, you and cost · today"
          flush
          actions={<HowCounted what="the figures" text={[...flowText, ...costText].join(NEWLINE)} />}
        >
          <StatRow columns={3}>
            {flow}
            {cost}
          </StatRow>
        </Panel>
      </section>
    );
  return (
    <section id="figures" aria-label="The fleet in six numbers" className="grid grid-cols-2 gap-3">
      <Panel
        level={3}
        code="K-01"
        title="Flow · today"
        flush
        actions={<HowCounted what="the flow figures" text={flowText.join(NEWLINE)} />}
      >
        <StatRow columns={3}>{flow}</StatRow>
      </Panel>
      <Panel
        level={3}
        code="K-02"
        title="You and cost · today"
        flush
        actions={<HowCounted what="the figures on you and cost" text={costText.join(NEWLINE)} />}
      >
        <StatRow columns={3}>{cost}</StatRow>
      </Panel>
    </section>
  );
}, same);

// —— Y-01: what needs you ——

function NeedsYou({ sim, decide, act }: { sim: FactoryState; decide: TabProps["decide"]; act: TabProps["act"] }) {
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
      actions={
        <Badge variant={count ? "solid" : "outline"} tone={count ? "warn" : undefined}>
          {count}
        </Badge>
      }
    >
      {count === 0 ? (
        <EmptyState title="Nothing waits on you" detail="The line runs on its own." />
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
                  // sm: a card's actions share its header row with the title, as the kit's own examples do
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
                detail={`Waiting ${duration(sim.tick - o.since)} · ${o.rework ? `sent back ${o.rework}×` : "first try"}`}
                badges={<Badge>{o.task.repo}</Badge>}
                actions={(variant) => (
                  <>
                    <Button size="sm" variant={variant} onClick={() => decide(o.n, "pass")}>
                      Approve<span className="sr-only"> #{o.n}</span>
                    </Button>
                    <a href={href("review", o.n)} className={buttonClass({ size: "sm", variant: "ghost" })}>
                      Review<span className="sr-only"> #{o.n}</span>
                    </a>
                    <a href={inspect(ref(o))} className={buttonClass({ size: "sm", variant: "ghost" })}>
                      Inspect<span className="sr-only"> #{o.n}</span>
                    </a>
                  </>
                )}
              />
            </li>
          ))}
          {queue.length > shown.length ? (
            <li>
              <a href={href("review")} className={LINK_CLASS}>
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

const Tests = memo(function Tests({ runs, failing }: { runs: Run[]; failing: number }) {
  const fp = firstPass(runs);
  return (
    <Panel level={3} code="T-01" title="Is it passing">
      <div className="flex flex-col gap-3">
        <RunTape label="The last 60 test runs: failures cross-hatched, rework hatched" runs={runs} />
        <KeyValues
          items={[
            { label: `First pass, last ${runs.length}`, value: `${Math.round(fp * 100)}%`, numeric: true },
            { label: "Failing now", value: String(failing), numeric: true },
            {
              label: "Reworked",
              value: String(runs.filter((r) => r.status === "blocked").length),
              numeric: true,
            },
          ]}
        />
      </div>
    </Panel>
  );
}, same);

// —— L-01: the line ——

function LinePanel({ sim, focus, select, phone }: { sim: FactoryState; focus: Focus; select: Select; phone: boolean }) {
  const held = sim.orders.filter((o) => o.status === "blocked").length;
  return (
    <Panel
      id="line"
      tabIndex={-1}
      level={3}
      code="L-01"
      title="Where is work · Line 1"
      flush
      actions={
        <>
          <Badge>WIP {sim.orders.length}</Badge>
          <Badge variant={held ? "solid" : "outline"} tone={held ? "warn" : undefined}>
            held {held}
          </Badge>
        </>
      }
    >
      {/* the drawing fills the width; past this one it would push what follows off the screen */}
      <div className="mx-auto w-full max-w-3xl">
        <LineScene
          stations={stations(sim)}
          items={floorItems(sim)}
          rework={sim.orders.some((o) => o.stage === "test" && o.status === "failed")}
          selected={focus.floorSelected}
          highlight={focus.highlight}
          phone={phone}
          select={select}
        />
      </div>
    </Panel>
  );
}

/** The floor, drawn again only when what it shows changes. */
const LineScene = memo(
  function LineScene(p: {
    stations: FloorStation[];
    items: FloorItem[];
    rework: boolean;
    selected?: string;
    highlight?: string;
    phone: boolean;
    select: Select;
  }) {
    return (
      <FactoryFloor
        fit
        // a phone's width: a smaller unit keeps the labels readable against the machines, as `fit` asks
        unit={p.phone ? 20 : undefined}
        title="LINE 1"
        stations={p.stations}
        items={p.items}
        rework={{ from: "test", to: "build", active: p.rework }}
        selected={p.selected}
        highlight={p.highlight}
        onSelect={p.select}
      />
    );
  },
  (a, b) =>
    JSON.stringify([a.stations, a.items, a.rework, a.selected, a.highlight, a.phone]) ===
    JSON.stringify([b.stations, b.items, b.rework, b.selected, b.highlight, b.phone]),
);

// —— Y-03: the yard ——

function YardPanel({ children }: { children: ReactNode }) {
  return (
    <Panel level={3} code="Y-03" title="The yard · money, store, prod" flush>
      {children}
    </Panel>
  );
}

function Yard({
  sim,
  crew,
  selected,
  select,
  narrow,
}: {
  sim: FactoryState;
  crew: Agent[];
  selected?: YardInputs["selected"];
  select: Select;
  /** In a narrow column: a smaller unit keeps the labels readable against the buildings. */
  narrow: boolean;
}) {
  const line = lineStatus(sim);
  const live = sim.running && !capped(sim);
  const working = crew.filter((a) => a.status === "running").length;
  const janitor = crew.find((a) => a.name === "janitor");
  const lastHour = sim.shipped.filter((s) => sim.tick - s.tick < 60).length;
  // something is on its way out, or just went: the courier carries it and the stacker puts its build away
  const shipping = sim.orders.some((o) => o.stage === "ship") || sim.shipped.some((s) => sim.tick - s.tick < 2);
  const last = sim.shipped.at(-1);
  const inputs: YardInputs = {
    hall: janitor?.status ?? "idle",
    hallDetail: sim.policies.night ? "next 02:00" : "off",
    run: line === "idle" ? "idle" : capped(sim) ? "blocked" : working ? "running" : "idle",
    load: working / crew.length,
    busy: `${working}/${crew.length}`,
    budgetLeft: Math.round(Math.max(0, 1 - sim.spend / sim.budget) * 20) / 20,
    moneyLeft: `$${Math.max(0, sim.budget - sim.spend).toFixed(0)}`,
    stored: Math.min(STORE_SLOTS, sim.shippedToday),
    lastStored: last ? `#${last.n}` : undefined,
    moving: live && shipping ? "running" : "idle",
    // production serves what shipped in the last hour; with nothing new it stands still
    prod: live && lastHour ? "running" : lastHour || sim.shippedToday ? "done" : "idle",
    lastHour,
    traffic: Math.min(1, lastHour / 4),
    selected,
  };
  return <YardScene inputs={inputs} narrow={narrow} select={select} />;
}

const YardScene = memo(
  function YardScene({ inputs, narrow, select }: { inputs: YardInputs; narrow: boolean; select: Select }) {
    const scene = useMemo(() => yardScene(inputs), [inputs]);
    return <IsoScene {...scene} fit unit={narrow ? 16 : undefined} onSelect={select} />;
  },
  (a, b) => a.narrow === b.narrow && JSON.stringify(a.inputs) === JSON.stringify(b.inputs),
);

// —— C-01: the crew ——

function Crew({ sim, crew, sel, chat }: { sim: FactoryState; crew: Agent[]; sel?: Selection; chat: ChatState }) {
  const activity = chatActivity(chat);
  const queue = waitingOnYou(sim);
  const youStatus = queue.length >= (LIMITS.review ?? 5) ? "blocked" : queue.length ? "queued" : "idle";
  const cards = [
    ...crew.map((a) => {
      const foreman = a.name === "foreman" && activity.status === "running";
      const status = foreman ? ("running" as const) : a.status;
      return {
        name: a.name,
        role: a.role,
        status,
        pose: crewPose(a, activity),
        task: foreman && activity.detail ? `Chat: ${activity.detail}` : a.task,
        progress: a.progress,
        meta: [
          { label: "Tokens", value: tokensText(a.tokens) },
          { label: "Spent", value: money(sim.spendBy[a.name] ?? 0) },
        ],
        current: sel?.kind === "agent" && sel.id === a.name,
        to: inspect(a.name),
      };
    }),
    {
      name: "you",
      role: "Reviewer",
      human: true,
      status: youStatus as Agent["status"],
      pose: "review",
      task: queue.length
        ? `${queue.length} waiting · oldest ${duration(sim.tick - queue[0].since)}`
        : "Nothing waiting",
      progress: undefined,
      meta: [
        { label: "Approved", value: String(sim.byYou) },
        { label: "Sent back", value: String(sim.sentBack) },
      ],
      current: sel?.kind === "station" && sel.id === "review",
      to: inspect("review"),
    },
  ];
  return (
    <Panel id="crew" level={3} code="C-01" title="The crew · today">
      {/* as many cards across as the panel has room for, wherever it stands */}
      <div className="@container">
        <ul className="grid grid-cols-2 gap-3 @2xl:grid-cols-3 @4xl:grid-cols-4">
          {cards.map((c) => (
            <li key={c.name} className="min-w-0">
              {/* the selection lives in the address: each card is a link to it (AgentCard has no href of its own) */}
              <a
                href={c.to}
                aria-current={c.current ? "true" : undefined}
                className="block rounded-sm outline-none focus-visible:focus-ring"
              >
                {/* the link's name; the card stays readable inside it */}
                <span className="sr-only">Inspect {c.name}</span>
                <AgentCard
                  name={c.name}
                  role={c.role}
                  status={c.status}
                  task={c.task}
                  progress={c.progress}
                  meta={c.meta}
                  figure={critter({
                    name: c.name,
                    status: c.status,
                    pose: c.pose,
                    kind: "human" in c ? "human" : undefined,
                    frame: "plate",
                  })}
                />
              </a>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}

// —— O-01: what is stuck ——

const COLUMNS_ALL: TableColumn[] = [
  { id: "id", label: "Order", sortable: true },
  { id: "title", label: "Title" },
  { id: "stage", label: "Station", sortable: true },
  { id: "inStage", label: "In stage", numeric: true, sortable: true },
  { id: "why", label: "Why" },
];

function Stuck({ sim, focus, select, phone }: { sim: FactoryState; focus: Focus; select: Select; phone: boolean }) {
  // stuck first, then the longest in its stage; a header sorts by that column instead
  const [sort, setSort] = useState<TableSort | undefined>(undefined);
  const inStage = (o: Order) => sim.tick - o.since;
  const ordered = [...sim.orders].sort(
    (a, b) => Number(stuck(b, sim)) - Number(stuck(a, sim)) || inStage(b) - inStage(a),
  );
  const count = ordered.filter((o) => stuck(o, sim)).length;
  const rank = (o: Order) => STAGES.findIndex((s) => s.id === o.stage);
  const rows = ordered.map((o) => ({
    id: ref(o),
    cells: {
      id: { text: ref(o), sortValue: o.n },
      title: o.task.title,
      stage: { text: stageLabel(o.stage), sortValue: rank(o) },
      inStage: { text: duration(inStage(o)), sortValue: inStage(o) },
      // the order's lamp stands with the reason: what it is doing, and why
      why: { text: why(o, sim), status: shownStatus(o, sim) },
    },
  }));
  return (
    <Panel
      id="stuck"
      tabIndex={-1}
      level={3}
      code="O-01"
      title="What's stuck · then longest in stage"
      flush
      actions={
        <>
          <Badge variant={count ? "solid" : "outline"} tone={count ? "warn" : undefined}>
            {count} stuck
          </Badge>
          <Badge>{sim.orders.length} open</Badge>
        </>
      }
    >
      {phone ? (
        <WorkOrderList
          items={ordered.map((o): WorkOrder => ({
            id: ref(o),
            title: o.task.title,
            status: shownStatus(o, sim),
            stage: stageLabel(o.stage),
            age: duration(inStage(o)),
          }))}
          selectedId={focus.order}
          onSelect={select}
        />
      ) : (
        <DataTable
          label="Open orders: held, failed, waiting on you or waiting 20 minutes and more first, then the longest in stage"
          columns={COLUMNS_ALL}
          rows={sort ? sortRows(rows, sort) : rows}
          sort={sort}
          onSort={(c) => setSort(nextSort(sort ?? { column: "", direction: "asc" }, c))}
          selectedId={focus.order}
          onSelect={select}
        />
      )}
    </Panel>
  );
}

// —— G-01: what just happened ——

const Log = memo(function Log({ lines, live, beside }: { lines: LogLine[]; live: boolean; beside: boolean }) {
  // a log takes the height it is given: beside the line, the line's; elsewhere a fixed one
  return (
    <Panel level={3} code="G-01" title="What just happened" flush fill={beside} className={beside ? "flex-1" : ""}>
      <LogStream lines={lines} live={live} className={beside ? "h-full" : "h-80"} />
    </Panel>
  );
}, same);

// —— Y-02: the inspector ——

function InspectorPanel({
  sim,
  sel,
  clear,
  children,
}: {
  sim: FactoryState;
  sel?: Selection;
  clear: () => void;
  children: ReactNode;
}) {
  return (
    <Panel
      id="inspector"
      tabIndex={-1}
      level={3}
      code="Y-02"
      title={subject(sel, sim)}
      actions={
        sel ? (
          <Button size="sm" variant="ghost" onClick={clear}>
            Clear<span className="sr-only"> the selection</span>
          </Button>
        ) : undefined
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
  select: Select;
  act: TabProps["act"];
  decide: TabProps["decide"];
}

function Inspector(p: InspectorProps) {
  const { sel } = p;
  const body = !sel ? (
    <LineToday sim={p.sim} crew={p.crew} select={p.select} />
  ) : sel.kind === "order" ? (
    <OrderDetail {...p} n={sel.n} />
  ) : sel.kind === "agent" ? (
    <AgentDetail {...p} name={sel.id} />
  ) : sel.kind === "station" ? (
    <StationDetail {...p} id={sel.id} />
  ) : (
    <YardDetail {...p} id={sel.id} />
  );
  return <div className="flex flex-col gap-3">{body}</div>;
}

/**
 * Shipped orders in the inspector, newest first: a table, so a title wraps in the narrow pane instead of being cut
 * short. Every one is done, so no status is drawn.
 */
function ShippedTable({
  sim,
  list,
  label,
  select,
}: {
  sim: FactoryState;
  list: Shipped[];
  label: string;
  select: Select;
}) {
  return (
    <DataTable
      label={label}
      columns={[
        { id: "n", label: "PR" },
        { id: "title", label: "Title" },
        // wide enough for "4h 16m" on one line
        { id: "ago", label: "Ago", numeric: true, width: "w-20" },
      ]}
      rows={list.map((s) => ({
        id: `#${s.n}`,
        cells: { n: `#${s.n}`, title: s.title, ago: duration(sim.tick - s.tick) },
      }))}
      onSelect={select}
    />
  );
}

/** A few log lines, time then who and what. Not a live region: the board's one log is G-01. */
const logItems = (lines: LogLine[], source = true) =>
  lines.map((l) => ({ label: l.time ?? "", value: source ? `${l.source} ${l.text}` : l.text }));

function LineToday({ sim, crew, select }: { sim: FactoryState; crew: Agent[]; select: Select }) {
  const st = stations(sim);
  const total = STAGES.reduce((n, s) => n + sim.stageMinutes[s.id], 0);
  const working = crew.filter((a) => a.status === "running").length;
  const f = sim.flowToday;
  return (
    <>
      <KeyValues
        items={[
          { label: "Working", value: `${working} of ${crew.length} agents`, numeric: true },
          { label: "Tier", value: TIERS[sim.tier].label },
          { label: "Burn, last hour", value: `${money(burnPerHour(sim))}/h`, numeric: true },
          { label: "Daily cap", value: capIn(sim), numeric: true },
          {
            label: "Shipped",
            value: `${sim.shippedToday} · ${sim.byYou} by you · ${sim.byPolicy} by policy`,
            numeric: true,
          },
          { label: "Sent back by you", value: String(sim.sentBack), numeric: true },
        ]}
      />
      <Divider label="Where time goes · order-minutes" />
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
      <Divider label={`First time through · ${f.shipped} shipped`} />
      <FlowRibbon
        label={`Of the ${f.shipped} orders shipped today, ${f.passedFirst} passed their tests the first time, and ${f.approvedFirst} of those were also approved by you or a policy without being sent back`}
        stages={[
          { id: "built", label: "Shipped today", count: f.shipped },
          { id: "tests", label: "Tests passed 1st try", count: f.passedFirst },
          { id: "you", label: "Never sent back", count: f.approvedFirst },
        ]}
      />
      <Divider label="Shipped last" />
      <ShippedTable
        sim={sim}
        list={[...sim.shipped].reverse().slice(0, 5)}
        label="The last five pull requests shipped, newest first"
        select={select}
      />
    </>
  );
}

function OrderDetail({ sim, crew, decide, n }: InspectorProps & { n: number }) {
  const o = sim.orders.find((x) => x.n === n);
  const verdict = sim.verdict?.n === n && sim.tick - sim.verdict.tick < 3 ? sim.verdict : undefined;
  const stamp = verdict ? (
    <Stamp key={verdict.tick} verdict={verdict.verdict} by={`you · ${duration(sim.tick - verdict.tick)} ago`} />
  ) : null;
  const runs = sim.runs.filter((r) => r.label === `#${n}`);
  const lines = sim.log.filter((l) => l.text.includes(`#${n}`) || l.text.includes(`order ${n}`)).slice(-5);
  const history = (
    <>
      {runs.length ? (
        <>
          <Divider label="Its test runs" />
          <RunTape label={`Test runs of #${n}`} runs={runs} />
        </>
      ) : null}
      {lines.length ? (
        <>
          <Divider label="Its last log lines" />
          <KeyValues items={logItems(lines)} />
        </>
      ) : null}
    </>
  );
  if (!o) {
    const s = sim.shipped.find((x) => x.n === n);
    if (!s)
      return <EmptyState title={`#${n} is not on the line`} detail="It shipped before today, or never existed." />;
    return (
      <>
        <StatusLamp status="done" label="Shipped · it left the floor" />
        {stamp}
        {s.trail ? <Pipeline stages={stagesFor({ stage: "ship", status: "done", trail: s.trail }, s.tick)} /> : null}
        <KeyValues
          items={[
            { label: "Repo", value: s.repo },
            { label: "Merged by", value: s.by === "you" ? "you" : "policy" },
            { label: "Shipped", value: `${duration(sim.tick - s.tick)} ago`, numeric: true },
            ...(s.minutes ? [{ label: "Idea → merged", value: duration(s.minutes), numeric: true }] : []),
            ...(s.cost !== undefined ? [{ label: "Spent", value: money(s.cost), numeric: true }] : []),
            ...(s.testFails !== undefined
              ? [{ label: "Sent back", value: `${s.testFails} by tests · ${s.youSentBack ?? 0} by you`, numeric: true }]
              : []),
          ]}
        />
        {history}
      </>
    );
  }
  const worker = crew.find((a) => a.order === n);
  const status = shownStatus(o, sim);
  return (
    <>
      <StatusLamp status={status} label={`${stageLabel(o.stage)} · ${why(o, sim)}`} />
      {stamp}
      {/* each stage with the minutes the order spent there */}
      <Pipeline stages={stagesFor(o, sim.tick)} />
      <KeyValues
        items={[
          { label: "Repo", value: o.task.repo },
          { label: "Kind", value: o.task.kind },
          { label: "In stage", value: duration(sim.tick - o.since), numeric: true },
          { label: "Age", value: duration(sim.tick - o.born), numeric: true },
          { label: "Spent", value: money(o.cost), numeric: true },
          { label: "Sent back", value: `${o.testFails} by tests · ${o.youSentBack} by you`, numeric: true },
          ...(worker ? [{ label: "Worked by", value: worker.name }] : []),
        ]}
      />
      {worker ? (
        <a href={inspect(worker.name)} className={LINK_CLASS}>
          Inspect {worker.name}
        </a>
      ) : null}
      {o.stage === "review" ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" onClick={() => decide(o.n, "pass")}>
            Approve #{o.n}
          </Button>
          <a href={href("review", o.n)} className={LINK_CLASS}>
            Open #{o.n} in Review
          </a>
        </div>
      ) : null}
      {history}
    </>
  );
}

function AgentDetail({ sim, crew, name }: InspectorProps & { name: string }) {
  const a = crew.find((x) => x.name === name);
  if (!a) return <EmptyState title="No such agent" />;
  const source = a.name.startsWith("smith") ? "smith" : a.name;
  const lines = sim.log.filter((l) => l.source === source).slice(-5);
  const history = sim.tokenHistory[a.name] ?? [];
  return (
    <>
      <AgentCard
        name={a.name}
        role={a.role}
        status={a.status}
        task={a.task}
        progress={a.progress}
        figure={critter({ name: a.name, status: a.status, pose: crewPose(a), frame: "plate" })}
      />
      <KeyValues
        items={[
          { label: "Station", value: a.station },
          { label: "Tokens today", value: a.tokens.toLocaleString("en-US"), numeric: true },
          { label: "Spent today", value: money(sim.spendBy[a.name] ?? 0), numeric: true },
          { label: "Last hour", value: `${tokensText(history.reduce((x, y) => x + y, 0))} tokens`, numeric: true },
        ]}
      />
      {a.order !== undefined ? (
        <a href={inspect(`#${a.order}`)} className={LINK_CLASS}>
          Inspect #{a.order}, its work
        </a>
      ) : null}
      <Divider label="Tokens a minute, last hour" />
      <Sparkline data={history} label={`Tokens ${a.name} used per minute, last 60 minutes`} />
      {lines.length ? (
        <>
          <Divider label="Its last log lines" />
          <KeyValues items={logItems(lines, false)} />
        </>
      ) : null}
    </>
  );
}

function StationDetail({ sim, crew, select, id }: InspectorProps & { id: StageId }) {
  const st = stations(sim).find((s) => s.id === id)!;
  const here = sim.orders.filter((o) => o.stage === id).sort((a, b) => a.since - b.since);
  const limit = LIMITS[id];
  const oldest = here[0] ? duration(sim.tick - here[0].since) : "none";
  const fp = firstPass(sim.runs.slice(-60));
  return (
    <>
      <StatusLamp status={st.status} label={st.detail ?? st.status} />
      {limit ? (
        <Meter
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
        <WorkOrderList
          items={here.map((o) => ({
            id: ref(o),
            title: o.task.title,
            status: shownStatus(o, sim),
            age: duration(sim.tick - o.since),
          }))}
          onSelect={select}
        />
      ) : null}
      {id === "review" && here.length ? (
        <a href={href("review")} className={LINK_CLASS}>
          Review the oldest ({oldest})
        </a>
      ) : null}
      {id === "test" ? (
        <>
          <Divider label="First pass, last 60 runs" />
          <YieldGauge value={fp} target={0.9} label="First pass" caption={`${Math.round(fp * 60)} of 60 first try`} />
          <RunTape label="The last 30 test runs" runs={sim.runs.slice(-30)} />
        </>
      ) : null}
    </>
  );
}

function YardDetail({ sim, crew, act, select, id }: InspectorProps & { id: "hall" | "budget" | "store" | "prod" }) {
  if (id === "budget")
    return (
      <>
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
            { label: "Burn, last hour", value: `${money(burnPerHour(sim))}/h`, numeric: true },
            { label: "Cap", value: capIn(sim), numeric: true },
          ]}
        />
        <Divider label="Spend per day, last 30 days" />
        <Sparkline data={sim.spendByDay} format={(v) => money(v)} label="Spend per day, last 30 days" />
        <div>
          <Button variant="secondary" onClick={() => act({ type: "budget", by: 5 })}>
            Raise the cap to ${sim.budget + 5}
          </Button>
        </div>
      </>
    );
  if (id === "store") {
    const full = sim.shippedToday % (STORE_SLOTS + 1);
    return (
      <>
        <KeyValues
          items={[
            { label: "Slots full", value: `${full} of ${STORE_SLOTS}`, numeric: true },
            { label: "Put away by", value: "the stacker crane" },
            { label: "When full", value: "sent off; it starts again" },
          ]}
        />
        <Divider label="Builds in the store" />
        <ShippedTable
          sim={sim}
          list={[...sim.shipped].reverse().slice(0, Math.min(full, STORE_SLOTS))}
          label="Builds in the store, newest first"
          select={select}
        />
      </>
    );
  }
  if (id === "prod") {
    const hour = sim.shipped.filter((s) => sim.tick - s.tick < 60);
    return (
      <>
        <KeyValues
          items={[
            { label: "Shipped, last hour", value: String(hour.length), numeric: true },
            { label: "Shipped today", value: String(sim.shippedToday), numeric: true },
          ]}
        />
        <Meter label="Traffic" value={Math.min(1, hour.length / 4)} valueLabel={`${hour.length} of 4 an hour`} />
        {hour.length ? (
          <ShippedTable
            sim={sim}
            list={[...hour].reverse()}
            label="Shipped in the last hour, newest first"
            select={select}
          />
        ) : null}
      </>
    );
  }
  const janitor = crew.find((a) => a.name === "janitor")!;
  return (
    <>
      <AgentCard
        name={janitor.name}
        role={janitor.role}
        status={janitor.status}
        task={janitor.task}
        figure={critter({ name: "janitor", status: janitor.status, pose: crewPose(janitor), frame: "plate" })}
      />
      <KeyValues
        items={[
          { label: "Night shift", value: sim.policies.night ? "on, 02:00 on the cheap tier" : "off" },
          { label: "Tokens today", value: janitor.tokens.toLocaleString("en-US"), numeric: true },
          { label: "Spent today", value: money(sim.spendBy.janitor ?? 0), numeric: true },
        ]}
      />
      <a href={href("settings")} className={LINK_CLASS}>
        Night shift settings
      </a>
    </>
  );
}

// —— H: over time ——

function OverTime({ spendByDay, budget, cycle }: { spendByDay: number[]; budget: number; cycle: number[] }) {
  return (
    <>
      <Panel level={3} code="H-01" title="Spend per day vs the cap">
        <TrendChart
          label="Spend per day over the last 30 days, against the daily cap"
          series={[{ id: "spend", label: "Spent", data: spendByDay }]}
          xLabels={DAYS}
          target={{ value: budget, label: `cap $${budget}` }}
          format={(v) => money(v)}
        />
      </Panel>
      <Panel level={3} code="H-02" title={`Idea → merged · last ${cycle.length} shipped`}>
        <CycleStrip
          values={cycle}
          limit={240}
          format={(m) => duration(m)}
          label={`Minutes from filed to merged for each of the last ${cycle.length} shipped orders; past 4 hours drawn hollow`}
        />
      </Panel>
    </>
  );
}
