// Control room: the whole fleet at once. One selection runs through seven views of the same state (the floor, the
// crew, a board, a timeline, a graph, load and a table), and one inspector shows whatever is selected in any of them.
import { useEffect, useMemo, useState } from "react";
import {
  attentionPrimary,
  nextSort,
  quantile,
  sortRows,
  type BoardCard,
  type PipelineStage,
  type TableSort,
  type TaskNode,
  type TimelineRow,
} from "@/core";
import {
  AgentCard,
  AttentionCard,
  Badge,
  Board,
  Button,
  Callout,
  DataTable,
  EmptyState,
  FactoryFloor,
  IsoScene,
  KeyValues,
  LoadMatrix,
  LogStream,
  Meter,
  Panel,
  Pipeline,
  RunTape,
  Segmented,
  Sparkline,
  Stat,
  StatRow,
  StatusLamp,
  TaskGraph,
  Timeline,
  UsageList,
  WorkOrderList,
} from "@/react";
import {
  LIMITS,
  STAGES,
  TIERS,
  agents,
  capped,
  floorItems,
  lineStatus,
  stations,
  waitingOnYou,
  type Agent,
  type FactoryState,
  type Order,
} from "../sim";
import { ACTIVITY, HOURS, money, ref } from "../state";
import { STORE_SLOTS, yardScene } from "../yard";
import { href, type TabProps } from "./tab";

const LENSES = [
  { value: "floor", label: "Floor" },
  { value: "crew", label: "Crew" },
  { value: "board", label: "Board" },
  { value: "timeline", label: "Timeline" },
  { value: "graph", label: "Graph" },
  { value: "load", label: "Load" },
  { value: "table", label: "Table" },
] as const;
type Lens = (typeof LENSES)[number]["value"];

/** What is selected, in any view: an agent by name, an order by number, or a station by stage. */
type Selection = { kind: "agent"; id: string } | { kind: "order"; n: number } | { kind: "station"; id: string };

/** An id a view reported, as a selection: orders are "#418", stations are stage ids. */
function picked(id: string): Selection {
  if (id.startsWith("#")) return { kind: "order", n: Number(id.slice(1)) };
  if (STAGES.some((s) => s.id === id)) return { kind: "station", id };
  return { kind: "agent", id };
}

/** True while the window is narrow: the lens switch keeps four cells and puts the rest in its "More" select. */
function useNarrow(query = "(max-width: 40rem)") {
  const [narrow, setNarrow] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setNarrow(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [query]);
  return narrow;
}

export function ControlRoom({ sim, act, decide, arg }: TabProps) {
  const lens: Lens = LENSES.some((l) => l.value === arg) ? (arg as Lens) : "floor";
  const [sel, setSel] = useState<Selection>();
  const narrow = useNarrow();
  const crew = agents(sim);
  const queue = waitingOnYou(sim);
  const lead = attentionPrimary(queue.map(() => ({ status: "blocked" as const })));
  const working = crew.filter((a) => a.status === "running").length;
  const select = (id: string) => setSel(picked(id));
  const selectedId = sel?.kind === "order" ? `#${sel.n}` : sel?.id;

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-4 px-4 pt-4 pb-16">
      <h2 className="sr-only">Control room</h2>
      {capped(sim) ? (
        <Callout
          status="blocked"
          title="Daily budget reached: the line has stopped"
          detail={`Agents spent ${money(sim.spend)} of today's $${sim.budget}. Work in progress is kept.`}
        >
          <Button size="sm" variant="secondary" onClick={() => act({ type: "budget", by: 5 })}>
            Raise the cap to ${sim.budget + 5}
          </Button>
        </Callout>
      ) : null}

      <Headline sim={sim} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_23rem]">
        <Panel
          level={3}
          code="L-01"
          title="The fleet"
          flush
          className="min-w-0"
          actions={
            <Segmented
              label="View the fleet as"
              name="lens"
              size="sm"
              max={narrow ? 3 : undefined}
              value={lens}
              options={[...LENSES]}
              onChange={(v) => (location.hash = href("control-room", v))}
            />
          }
        >
          <p className="label border-b border-line px-3.5 py-2 text-ink-3">
            {working} of {crew.length} agents working · {TIERS[sim.tier].label} tier · select anything to inspect it
          </p>
          <LensView lens={lens} sim={sim} crew={crew} selectedId={selectedId} select={select} decide={decide} />
        </Panel>

        <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-4 lg:self-start">
          <Panel level={3} code="Y-01" title="Needs you" actions={<Badge>{queue.length}</Badge>}>
            {queue.length === 0 ? (
              <p className="text-sm text-ink-2">Nothing waits on you. The line runs on its own.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {queue.slice(0, 3).map((o, i) => (
                  <li key={o.n}>
                    <AttentionCard
                      level={4}
                      status="blocked"
                      title={`#${o.n} ${o.task.title}`}
                      detail={`${o.task.repo} · waiting ${sim.tick - o.since}m`}
                      primary={i === lead}
                      actions={(variant) => (
                        <>
                          <Button size="sm" variant={variant} onClick={() => decide(o.n, "pass")}>
                            Approve
                          </Button>
                          <a
                            href={href("review", o.n)}
                            className="label px-1 text-ink-2 underline underline-offset-2 hover:text-ink"
                          >
                            Review
                          </a>
                        </>
                      )}
                    />
                  </li>
                ))}
                {queue.length > 3 ? (
                  <li>
                    <a href={href("review")} className="label text-ink-2 underline underline-offset-2 hover:text-ink">
                      {queue.length - 3} more in Review
                    </a>
                  </li>
                ) : null}
              </ul>
            )}
          </Panel>
          <Panel
            level={3}
            code="Y-02"
            title="Inspector"
            actions={
              sel ? (
                <Button size="sm" variant="ghost" onClick={() => setSel(undefined)}>
                  Clear
                </Button>
              ) : null
            }
          >
            <Inspector sim={sim} crew={crew} sel={sel} select={select} />
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Headline({ sim }: { sim: FactoryState }) {
  const queue = waitingOnYou(sim);
  const p50 = quantile(sim.cycle, 0.5);
  const recent = sim.cycle.slice(-30);
  return (
    <StatRow columns={4}>
      <Stat label="Shipped today" value={String(sim.shippedToday)} unit="PRs" delta={0.18}>
        <Sparkline data={sim.shippedByDay} label="Pull requests shipped per day, last 30 days" />
      </Stat>
      <Stat label="Waiting on you" value={String(queue.length)} unit={`of ${LIMITS.review}`}>
        <Meter
          size="sm"
          label="Review queue"
          hideLabel
          value={queue.length / (LIMITS.review ?? 5)}
          tone={queue.length >= (LIMITS.review ?? 5) ? "warn" : "info"}
        />
      </Stat>
      <Stat label="Spent today" value={money(sim.spend)} delta={-0.06} lowerIsBetter>
        <Meter
          size="sm"
          label="Today's budget"
          hideLabel
          value={Math.min(1, sim.spend / sim.budget)}
          valueLabel={`cap $${sim.budget}`}
          tone={sim.spend / sim.budget > 0.85 ? "warn" : "info"}
          active={lineStatus(sim) === "running"}
        />
      </Stat>
      <Stat
        label="Idea to merged, p50"
        value={`${Math.floor(p50 / 60)}h ${Math.round(p50 % 60)}m`}
        delta={-0.11}
        lowerIsBetter
      >
        <Sparkline data={recent} tone="info" label="Minutes from idea to merged, last 30 orders" />
      </Stat>
    </StatRow>
  );
}

interface LensProps {
  lens: Lens;
  sim: FactoryState;
  crew: Agent[];
  selectedId?: string;
  select: (id: string) => void;
  decide: TabProps["decide"];
}

function LensView({ lens, sim, crew, selectedId, select, decide }: LensProps) {
  switch (lens) {
    case "floor":
      return <FloorLens sim={sim} crew={crew} selectedId={selectedId} select={select} />;
    case "crew":
      return (
        <ul className="grid gap-3 p-3.5 sm:grid-cols-2 xl:grid-cols-3">
          {crew.map((a) => (
            <li key={a.name} className="flex flex-col gap-2">
              <AgentCard
                name={a.name}
                role={a.role}
                status={a.status}
                task={a.task}
                progress={a.progress}
                meta={[
                  { label: "Station", value: a.station },
                  { label: "Tokens", value: `${(a.tokens / 1000).toFixed(0)}k` },
                ]}
                className={selectedId === a.name ? "outline-2 outline-offset-2 outline-ink" : undefined}
              />
              <Button size="sm" variant="ghost" aria-pressed={selectedId === a.name} onClick={() => select(a.name)}>
                Inspect {a.name}
              </Button>
            </li>
          ))}
        </ul>
      );
    case "board":
      return (
        <Board
          label="Open orders by station"
          className="p-3.5"
          columns={STAGES.map((s) => ({ id: s.id, label: s.label, limit: LIMITS[s.id] }))}
          cards={boardCards(sim)}
          selectedId={selectedId}
          onSelect={select}
          onAction={(id, action) => {
            const n = Number(id.slice(1));
            if (action === "approve") decide(n, "pass");
            else location.hash = href("review", n);
          }}
        />
      );
    case "timeline": {
      const { rows, start, end, ticks } = timeline(sim);
      return (
        <div className="p-3.5">
          <Timeline
            label="Every open order from when it was filed, by status"
            rows={rows}
            start={start}
            end={end}
            ticks={ticks}
            now={sim.tick}
            format={(t) => (t === sim.tick ? "now" : `${Math.round(t - sim.tick)}m`)}
          />
        </div>
      );
    }
    case "graph":
      return (
        <div className="p-3.5">
          <TaskGraph
            label="The line as a graph: each station, what it holds and where its work goes"
            nodes={graph(sim)}
            selected={selectedId}
            onSelect={select}
          />
        </div>
      );
    case "load":
      return (
        <div className="flex flex-col gap-5 p-3.5">
          <LoadMatrix
            label="When each agent works, by hour of the day"
            rows={ACTIVITY}
            columns={HOURS}
            rowHeading="Agent"
          />
          <div className="grid gap-5 md:grid-cols-2">
            <UsageList
              label="Tokens by agent today"
              columns={["Tokens", "Status"]}
              rows={crew.map((a) => ({
                name: a.name,
                values: [`${(a.tokens / 1000).toFixed(0)}k`, a.status],
                share: a.tokens / Math.max(...crew.map((c) => c.tokens)),
                status: a.status,
              }))}
            />
            <RunTape label="The last test runs: failures cross-hatched, rework hatched" runs={sim.runs.slice(-60)} />
          </div>
        </div>
      );
    case "table":
      return <OrderTable sim={sim} selectedId={selectedId} select={select} />;
  }
}

function FloorLens({ sim, crew, selectedId, select }: Omit<LensProps, "lens" | "decide">) {
  const line = lineStatus(sim);
  const working = crew.filter((a) => a.status === "running").length;
  const yard = useMemo(
    () =>
      yardScene({
        run: line === "idle" ? "idle" : capped(sim) ? "blocked" : "running",
        load: working / crew.length,
        budgetLeft: 1 - sim.spend / sim.budget,
        // each shipped build's artifacts go into the store; a full store is sent off and starts again
        stored: sim.shippedToday % (STORE_SLOTS + 1),
        // production serves what has shipped: busy with what shipped in the last hour, still while the line is paused
        prod: sim.shippedToday === 0 ? "idle" : sim.running ? "running" : "done",
        traffic: Math.min(1, sim.shipped.filter((s) => sim.tick - s.tick < 60).length / 4),
      }),
    [line, sim, working, crew.length],
  );
  return (
    <>
      <div className="tx-grid flex justify-center overflow-hidden px-1 py-2 text-ink">
        <FactoryFloor
          fit
          unit={26}
          title="LINE 1"
          stations={stations(sim)}
          items={floorItems(sim)}
          rework={{
            from: "test",
            to: "build",
            active: sim.orders.some((o) => o.stage === "test" && o.status === "failed"),
          }}
          rovers={1}
          selected={selectedId}
          onSelect={select}
          className="w-full max-w-[60rem]"
        />
      </div>
      <div className="grid border-t border-line md:grid-cols-2">
        <div className="tx-grid flex justify-center border-line px-1 py-2 max-md:border-b md:border-r">
          <IsoScene {...yard} fit className="w-full max-w-[26rem]" />
        </div>
        <div className="flex min-h-48 flex-col">
          <p className="label border-b border-line px-3.5 py-2 text-ink-3">Line log</p>
          <LogStream lines={sim.log.slice(-40)} live={line === "running"} className="max-h-64 min-h-0 flex-1" />
        </div>
      </div>
    </>
  );
}

function OrderTable({ sim, selectedId, select }: Omit<LensProps, "lens" | "decide" | "crew">) {
  const [sort, setSort] = useState<TableSort>({ column: "stage", direction: "desc" });
  const rank = (o: Order) => STAGES.findIndex((s) => s.id === o.stage);
  const rows = sim.orders.map((o) => ({
    id: ref(o),
    cells: {
      id: { text: ref(o), sortValue: o.n },
      title: o.task.title,
      repo: o.task.repo,
      stage: { text: STAGES[rank(o)].label, sortValue: rank(o) },
      status: { text: o.status, status: o.status },
      age: { text: `${sim.tick - o.born}m`, sortValue: sim.tick - o.born },
      cost: { text: money(o.cost), sortValue: o.cost },
    },
  }));
  return (
    <DataTable
      label="Open orders"
      columns={[
        { id: "id", label: "Order", sortable: true, width: "5rem" },
        { id: "title", label: "Title" },
        { id: "repo", label: "Repo", sortable: true },
        { id: "stage", label: "Station", sortable: true },
        { id: "status", label: "Status", sortable: true },
        { id: "age", label: "Age", numeric: true, sortable: true },
        { id: "cost", label: "Spent", numeric: true, sortable: true },
      ]}
      rows={sortRows(rows, sort)}
      sort={sort}
      onSort={(c) => setSort(nextSort(sort, c))}
      selectedId={selectedId}
      onSelect={select}
    />
  );
}

function Inspector({
  sim,
  crew,
  sel,
  select,
}: {
  sim: FactoryState;
  crew: Agent[];
  sel?: Selection;
  select: (id: string) => void;
}) {
  if (!sel)
    return (
      <EmptyState
        title="Nothing selected"
        detail="Select a station, an order or an agent in any view: it stays selected as you switch views."
      />
    );
  if (sel.kind === "agent") {
    const a = crew.find((x) => x.name === sel.id);
    if (!a) return null;
    const log = sim.log.filter((l) => l.source === a.name || (a.name.startsWith("smith") && l.source === "smith"));
    return (
      <div className="flex flex-col gap-3">
        <AgentCard name={a.name} role={a.role} status={a.status} task={a.task} progress={a.progress} />
        <KeyValues
          items={[
            { label: "Station", value: a.station },
            { label: "Tokens today", value: a.tokens.toLocaleString("en-US"), numeric: true },
          ]}
        />
        <LogStream lines={log.slice(-12)} live={a.status === "running"} className="max-h-56" />
      </div>
    );
  }
  if (sel.kind === "station") {
    const st = stations(sim).find((s) => s.id === sel.id);
    if (!st) return null;
    const here = sim.orders.filter((o) => o.stage === sel.id);
    return (
      <div className="flex flex-col gap-3">
        <StatusLamp status={st.status} label={`${st.label} · ${st.detail ?? st.status}`} />
        <KeyValues
          items={[
            { label: "Holding", value: String(here.length), numeric: true },
            {
              label: "Limit",
              value: LIMITS[sel.id as Order["stage"]] ? String(LIMITS[sel.id as Order["stage"]]) : "none",
              numeric: true,
            },
            {
              label: "Agents",
              value:
                crew
                  .filter((a) => a.station === sel.id)
                  .map((a) => a.name)
                  .join(", ") || "none",
            },
          ]}
        />
        {here.length ? (
          <WorkOrderList
            items={here.map((o) => ({
              id: ref(o),
              title: o.task.title,
              status: o.status,
              age: `${sim.tick - o.born}m`,
              assignee: o.task.repo,
            }))}
            onSelect={select}
          />
        ) : (
          <p className="text-sm text-ink-2">Empty.</p>
        )}
      </div>
    );
  }
  const o = sim.orders.find((x) => x.n === sel.n);
  if (!o)
    return (
      <EmptyState
        title={`#${sel.n} has shipped`}
        detail="It left the floor. Its line is in the log and the changelog."
      />
    );
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <StatusLamp status={o.status} label={`#${o.n} · ${o.status}`} className="num" />
        <p className="text-sm leading-5 font-medium text-ink">{o.task.title}</p>
      </div>
      <Pipeline stages={stagesFor(o)} size="sm" />
      <KeyValues
        items={[
          { label: "Repo", value: o.task.repo },
          { label: "Kind", value: o.task.kind },
          { label: "Age", value: `${sim.tick - o.born}m`, numeric: true },
          { label: "Spent", value: money(o.cost), numeric: true },
          { label: "Sent back", value: String(o.rework), numeric: true },
        ]}
      />
      {o.stage === "review" ? (
        <a href={href("review", o.n)} className="label text-ink underline underline-offset-2">
          Open #{o.n} in Review →
        </a>
      ) : null}
    </div>
  );
}

// —— views of the state, for the lenses ——

export function stagesFor(o: Order): PipelineStage[] {
  const at = STAGES.findIndex((s) => s.id === o.stage);
  return STAGES.map((s, i) => ({ id: s.id, label: s.label, status: i < at ? "done" : i === at ? o.status : "idle" }));
}

function boardCards(sim: FactoryState): BoardCard[] {
  return sim.orders.map((o) => ({
    id: ref(o),
    title: o.task.title,
    status: o.status,
    column: o.stage,
    assignee: o.task.repo,
    age: `${sim.tick - o.born}m`,
    progress: o.status === "running" ? o.progress : undefined,
    tags: [o.task.kind],
    actions:
      o.stage === "review"
        ? [
            { id: "approve", label: "Approve" },
            { id: "open", label: "Review" },
          ]
        : undefined,
  }));
}

function timeline(sim: FactoryState): {
  rows: TimelineRow[];
  start: number;
  end: number;
  ticks: { at: number; label: string }[];
} {
  const orders = [...sim.orders].sort((a, b) => a.born - b.born);
  const start = Math.min(sim.tick - 60, ...orders.map((o) => o.born));
  const end = sim.tick + 30;
  const rows: TimelineRow[] = orders.map((o) => {
    const left = 1 - STAGES.findIndex((s) => s.id === o.stage) / (STAGES.length - 1);
    return {
      id: ref(o),
      label: `#${o.n} ${o.task.repo}`,
      start: o.born,
      end: Math.max(sim.tick + 2, sim.tick + Math.round(left * 40)),
      status: o.status,
      progress: o.status === "running" ? (sim.tick - o.born) / (sim.tick - o.born + left * 40 + 1) : undefined,
    };
  });
  const ticks: { at: number; label: string }[] = [];
  for (let t = sim.tick - Math.floor((sim.tick - start) / 30) * 30; t <= end; t += 30)
    ticks.push({ at: t, label: t === sim.tick ? "now" : `${t - sim.tick > 0 ? "+" : ""}${t - sim.tick}m` });
  return { rows, start, end, ticks };
}

function graph(sim: FactoryState): TaskNode[] {
  return stations(sim).map((st, i) => ({
    id: st.id,
    label: st.label,
    status: st.status,
    detail: st.detail,
    after: i ? [STAGES[i - 1].id] : undefined,
  }));
}
