// The Shed: a personal software factory, as one engineer might build it for their own side projects.
// Everything moves and answers, and none of it is real: a simulation in ./sim drives the page.
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  createToaster,
  formatDuration,
  formatNumber,
  inputGroupControlClass,
  quantile,
  type PipelineStage,
  type Status,
} from "@/core";
import {
  AgentCard,
  Badge,
  Button,
  Callout,
  CycleStrip,
  DataTable,
  Dialog,
  Diff,
  EmptyState,
  FactoryFloor,
  FlowRibbon,
  Icon,
  InputGroup,
  IsoScene,
  Kbd,
  KeyValues,
  LoadMatrix,
  LogStream,
  Markdown,
  Menu,
  Meter,
  Panel,
  Pipeline,
  RunTape,
  ScrollFollow,
  Segmented,
  Sparkline,
  Stamp,
  Stat,
  StatusLamp,
  Switch,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Textarea,
  Timeline,
  Toaster,
  TrendChart,
  WorkOrderList,
  YieldGauge,
} from "@/react";
import { FIRST_MESSAGE, MORNING_BRIEF, PROJECTS, SUGGESTIONS, changeFor, foremanReply, type Task } from "./content";
import {
  LIMITS,
  STAGES,
  TIERS,
  agents,
  approve,
  capped,
  file,
  floorItems,
  initialState,
  lineStatus,
  raiseBudget,
  sendBack,
  setPolicy,
  setRunning,
  setTier,
  stations,
  step,
  waitingOnYou,
  workOrders,
  type FactoryState,
  type Order,
  type Policies,
  type Tier,
} from "./sim";
import { yardScene } from "./yard";

const toaster = createToaster();
const clock = () => new Date().toLocaleTimeString("en-GB", { hour12: false });
const money = (v: number) => `$${v.toFixed(2)}`;
const TICK_MS = 1500;

type Action =
  | { type: "tick" }
  | { type: "approve"; n: number }
  | { type: "back"; n: number; note?: string }
  | { type: "file"; task: Task }
  | { type: "run"; on: boolean }
  | { type: "tier"; tier: Tier }
  | { type: "policy"; key: keyof Policies; on: boolean }
  | { type: "budget"; by: number };

function reduce(s: FactoryState, a: Action): FactoryState {
  switch (a.type) {
    case "tick":
      return step(s, clock());
    case "approve":
      return approve(s, a.n, clock());
    case "back":
      return sendBack(s, a.n, clock(), a.note);
    case "file":
      return file(s, a.task, clock());
    case "run":
      return setRunning(s, a.on);
    case "tier":
      return setTier(s, a.tier);
    case "policy":
      return setPolicy(s, a.key, a.on);
    case "budget":
      return raiseBudget(s, a.by);
  }
}

interface Msg {
  id: number;
  from: "you" | "foreman";
  text: string;
  live?: boolean;
}

const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);
const DAYS = Array.from({ length: 30 }, (_, i) => (i === 29 ? "Today" : `${29 - i}d ago`));
// When each agent works, by hour: the builders follow their owner's evenings, the janitor works nights.
const ACTIVITY = [
  { id: "foreman", peak: [7, 8, 19, 20, 21] },
  { id: "smith-a", peak: [9, 10, 11, 20, 21, 22, 23] },
  { id: "smith-b", peak: [0, 1, 2, 21, 22, 23] },
  { id: "inspector", peak: [1, 2, 3, 10, 11, 22, 23] },
  { id: "scribe", peak: [4, 5, 12] },
  { id: "janitor", peak: [2, 3, 4, 5] },
].map(({ id, peak }, r) => ({
  id,
  label: id,
  values: HOURS.map((_, h) => {
    const near = Math.min(...peak.map((p) => Math.min(Math.abs(p - h), 24 - Math.abs(p - h))));
    return Math.max(0, Math.min(1, 1 - near * 0.28 + (((h * 7 + r * 13) % 10) - 5) / 40));
  }),
}));

export function App() {
  const [sim, dispatch] = useReducer(reduce, undefined, initialState);
  const [dark, setDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  const [tab, setTab] = useState("orders");
  const [open, setOpen] = useState<number>();
  const [note, setNote] = useState("");
  const [project, setProject] = useState<string>();
  const [msgs, setMsgs] = useState<Msg[]>([{ id: 0, from: "foreman", text: FIRST_MESSAGE }]);
  const [draft, setDraft] = useState("");
  const [typing, setTyping] = useState(false);
  const [now, setNow] = useState(clock);
  const composer = useRef<HTMLTextAreaElement>(null);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);
  useEffect(() => {
    const t = window.setInterval(() => {
      dispatch({ type: "tick" });
      setNow(clock());
    }, TICK_MS);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  // "/" jumps to the composer, as in most chat tools.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== "/" || t.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      composer.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const line = lineStatus(sim);
  const queue = waitingOnYou(sim);
  const crew = agents(sim);
  const full = queue.length >= (LIMITS.review ?? 5);
  const broke = capped(sim);
  const opened = sim.orders.find((o) => o.n === open);
  const p50 = quantile(sim.cycle, 0.5);
  const passed = sim.runs.filter((r) => r.status === "done").length / Math.max(1, sim.runs.length);
  const working = crew.filter((a) => a.status === "running").length;
  const week = sim.spendByDay.slice(-7).reduce((a, b) => a + b, 0);
  const month = sim.spendByDay.reduce((a, b) => a + b, 0);
  const shippedMonth = sim.shippedByDay.reduce((a, b) => a + b, 0);

  const later = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms));

  function decide(n: number, verdict: "pass" | "rework") {
    const o = sim.orders.find((x) => x.n === n);
    if (!o) return;
    if (verdict === "pass") {
      dispatch({ type: "approve", n });
      toaster.push({ title: `Merged #${n} into ${o.task.repo}`, detail: o.task.title, status: "done" });
    } else {
      dispatch({ type: "back", n, note: note.trim() || undefined });
      toaster.push({
        title: `Sent #${n} back to build`,
        detail: note.trim() ? `Note for the smiths: “${note.trim()}”` : "The smiths will pick it up next.",
        status: "queued",
      });
    }
    setNote("");
    setOpen(undefined);
  }

  function ask(raw: string) {
    const text = raw.trim();
    if (!text || typing) return;
    const inbox = sim.orders.filter((o) => o.stage === "inbox").length;
    const reply = foremanReply(text, sim.next, inbox);
    const id = msgs.length;
    setDraft("");
    setTyping(true);
    setMsgs((m) => [...m, { id, from: "you", text }, { id: id + 1, from: "foreman", text: "", live: true }]);
    if (reply.kind === "file") dispatch({ type: "file", task: { repo: reply.repo, kind: "feat", title: reply.title } });
    if (reply.kind === "pause") dispatch({ type: "run", on: false });
    // Stream the answer in, a few characters at a time, after a moment's thought.
    const stream = (shown: number) => {
      const next = Math.min(reply.text.length, shown + 6);
      setMsgs((m) =>
        m.map((x) => (x.id === id + 1 ? { ...x, text: reply.text.slice(0, next), live: next < reply.text.length } : x)),
      );
      if (next < reply.text.length) later(28, () => stream(next));
      else {
        setTyping(false);
        if (reply.kind === "file")
          toaster.push({ title: `Filed #${sim.next} in ${reply.repo}`, detail: reply.title, status: "queued" });
      }
    };
    later(700, () => stream(0));
  }

  function onMenu(id: string) {
    if (id === "pause") {
      dispatch({ type: "run", on: !sim.running });
      toaster.push({
        title: sim.running ? "Line paused" : "Line running",
        detail: sim.running ? "Agents finish their step and stand by." : "Agents are picking work back up.",
        status: sim.running ? "idle" : "running",
      });
    } else if (id === "sweep") {
      dispatch({ type: "file", task: { repo: "dotfiles", kind: "deps", title: "Bump starship 1.24 → 1.25" } });
      toaster.push({ title: "Sweep started", detail: "janitor filed one bump for dotfiles.", status: "running" });
    } else if (id === "brief") setTab("night");
    else if (id === "export")
      toaster.push({ title: "Ledger exported", detail: "shed-ledger-30d.csv · 30 rows", status: "done" });
    else if (id === "stop") {
      dispatch({ type: "run", on: false });
      toaster.push({
        title: "Every agent stopped",
        detail: "Work in progress is kept on its branch.",
        status: "failed",
      });
    }
  }

  const stagesFor = (o: Order): PipelineStage[] => {
    const at = STAGES.findIndex((s) => s.id === o.stage);
    return STAGES.map((s, i) => ({
      id: s.id,
      label: s.label,
      status: i < at ? "done" : i === at ? o.status : "idle",
    }));
  };

  const projectRows = PROJECTS.map((p, i) => {
    const mine = sim.orders.filter((o) => o.task.repo === p.id);
    const status: Status = mine.some((o) => o.status === "failed")
      ? "failed"
      : mine.some((o) => o.stage === "review" || o.status === "blocked")
        ? "blocked"
        : mine.some((o) => o.status === "running")
          ? "running"
          : mine.length
            ? "queued"
            : "idle";
    const words: Record<Status, string> = {
      failed: "Test failing",
      blocked: "Needs you",
      running: "Building",
      queued: "Queued",
      idle: "Quiet",
      done: "Done",
    };
    const shipped = 12 + ((i * 17) % 23) + sim.shipped.filter((x) => x.repo === p.id).length;
    return {
      id: p.id,
      cells: {
        repo: p.id,
        about: p.about,
        lang: p.lang,
        open: { text: String(mine.length), sortValue: mine.length },
        shipped: { text: String(shipped), sortValue: shipped },
        spend: money(1.2 + ((i * 29) % 70) / 10),
        state: { text: words[status], status },
      },
    };
  });
  const picked =
    PROJECTS.find((p) => p.id === project) ??
    PROJECTS.find((p) => sim.orders.some((o) => o.task.repo === p.id && o.stage !== "inbox")) ??
    PROJECTS[0];
  const pickedOrders = sim.orders.filter((o) => o.task.repo === picked.id);
  const yard = useMemo(
    () =>
      yardScene({
        run: line === "idle" ? "idle" : broke ? "blocked" : "running",
        load: working / crew.length,
        budgetLeft: 1 - sim.spend / sim.budget,
      }),
    [line, broke, working, crew.length, sim.spend, sim.budget],
  );

  return (
    <div className="tx-grain min-h-screen bg-paper text-ink">
      <Toaster toaster={toaster} />
      <header className="sticky top-0 z-20 border-b border-ink bg-paper">
        <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-3 px-4">
          <svg viewBox="0 0 24 24" className="size-7 shrink-0" aria-hidden>
            <path
              d="M3 21V10l5-4v4l5-4v4l5-4v15Z"
              fill="var(--color-surface)"
              stroke="var(--color-ink)"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <path d="M18 6V2h3v19" fill="none" stroke="var(--color-ink)" strokeWidth="1.5" />
            <path d="M7 21v-5h4v5" fill="var(--color-signal)" stroke="var(--color-ink)" strokeWidth="1.5" />
          </svg>
          <div className="flex min-w-0 flex-col leading-tight">
            <h1 className="label text-base font-bold tracking-[0.16em] whitespace-nowrap">The Shed</h1>
            <span className="hidden truncate text-xs text-ink-3 sm:block">A software factory for one</span>
          </div>
          <StatusLamp
            className="ml-1"
            status={line}
            label={broke ? "Budget hit" : !sim.running ? "Paused" : full ? "Held for you" : undefined}
          />
          <div className="ml-auto flex items-center gap-4">
            <span className="num hidden text-sm text-ink-2 md:inline" aria-label={`Local time ${now}`}>
              {now}
            </span>
            <Meter
              className="hidden w-40 lg:block"
              size="sm"
              label="Today"
              value={sim.spend / sim.budget}
              valueLabel={`${money(sim.spend)} / $${sim.budget}`}
              tone={sim.spend / sim.budget > 0.85 ? "warn" : "info"}
              active={line === "running"}
            />
            <Switch checked={sim.running} onChange={(on) => dispatch({ type: "run", on })}>
              <span className="label">Run</span>
            </Switch>
            <Switch checked={dark} onChange={setDark} className="hidden sm:flex">
              <span className="label">Night</span>
            </Switch>
            <Menu
              label="Shed"
              size="sm"
              align="end"
              onSelect={onMenu}
              items={[
                { id: "pause", label: sim.running ? "Pause the line" : "Resume the line" },
                { id: "sweep", label: "Run a dependency sweep now" },
                { id: "brief", label: "Read the morning brief" },
                { id: "export", label: "Export the ledger (CSV)" },
                { id: "stop", label: "Stop every agent", danger: true, separator: true },
              ]}
            />
          </div>
        </div>
      </header>

      <main className="relative z-1 mx-auto grid max-w-[1400px] gap-4 px-4 pt-4 pb-16 lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[auto_1fr]">
        <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1">
          {broke ? (
            <Callout
              status="blocked"
              title="Daily budget reached: the line has stopped"
              detail={`Agents spent ${money(sim.spend)} of today's $${sim.budget}. Work in progress is kept and resumes tomorrow, or now if you raise the cap.`}
            >
              <Button size="sm" onClick={() => dispatch({ type: "budget", by: 5 })}>
                Raise cap to ${sim.budget + 5}
              </Button>
            </Callout>
          ) : full ? (
            <Callout
              status="blocked"
              title={`The line is waiting on you: ${queue.length} pull requests to review`}
              detail="Testing holds new work until your queue has room. Approve or send something back, or let more merge on their own under Policies."
            />
          ) : null}

          <Panel
            level={2}
            code="L-01"
            title="The line"
            flush
            actions={
              <span className="label hidden text-ink-3 sm:inline">
                {working} of {crew.length} agents working · {TIERS[sim.tier].label} tier
              </span>
            }
          >
            <div className="tx-grid flex justify-center overflow-hidden px-1 py-2 text-ink">
              <FactoryFloor
                unit={26}
                title="THE SHED"
                stations={stations(sim)}
                items={floorItems(sim)}
                highlight={opened ? `#${opened.n}` : queue[0] ? `#${queue[0].n}` : undefined}
                rovers={1}
                rework={{ from: "test", to: "build", active: sim.orders.some((o) => o.status === "failed") }}
              />
            </div>
            <div className="grid grid-cols-2 border-t border-line md:grid-cols-4">
              <Stat
                className="border-r border-b border-line p-3 md:border-b-0"
                label="Shipped today"
                value={String(sim.shippedToday)}
                unit="PRs"
                delta={0.18}
              >
                <Sparkline data={sim.shippedByDay} label="Shipped per day, last 30 days" format={(v) => `${v}`} />
              </Stat>
              <Stat
                className="border-b border-line p-3 md:border-r md:border-b-0"
                label="Waiting on you"
                value={String(queue.length)}
                unit={`of ${LIMITS.review}`}
              >
                <Meter
                  size="sm"
                  value={queue.length / (LIMITS.review ?? 5)}
                  tone={full ? "warn" : "neutral"}
                  valueLabel={full ? "Line held" : "Room left"}
                  ariaLabel="Review queue against its limit"
                />
              </Stat>
              <Stat
                className="border-r border-line p-3"
                label="Spent today"
                value={money(sim.spend)}
                delta={-0.06}
                lowerIsBetter
              >
                <Meter
                  size="sm"
                  value={sim.spend / sim.budget}
                  target={0.85}
                  tone={sim.spend / sim.budget > 0.85 ? "warn" : "info"}
                  active={line === "running"}
                  valueLabel={`cap $${sim.budget}`}
                  ariaLabel="Spend against the daily cap"
                />
              </Stat>
              <Stat
                className="p-3"
                label="Idea to merged, p50"
                value={formatDuration(p50 * 60)}
                delta={-0.11}
                lowerIsBetter
              >
                <Sparkline
                  data={sim.cycle.slice(-30)}
                  tone="info"
                  label="Minutes from inbox to ship, last 30 orders"
                  format={(v) => formatDuration(v * 60)}
                />
              </Stat>
            </div>
          </Panel>
        </div>

        <aside
          className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-18 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start"
          aria-label="You"
        >
          <Panel
            level={2}
            code="Y-01"
            title="Waiting on you"
            flush
            className="relative"
            actions={
              <Badge tone={full ? "warn" : "neutral"} variant={queue.length ? "solid" : "outline"}>
                {queue.length}
              </Badge>
            }
          >
            {sim.verdict && sim.tick - sim.verdict.tick < 3 && (
              <Stamp
                key={`${sim.verdict.n}-${sim.verdict.tick}`}
                verdict={sim.verdict.verdict}
                by={`you · #${sim.verdict.n}`}
                className="pointer-events-none absolute top-10 right-3 z-10"
              />
            )}
            {queue.length ? (
              <ul className="divide-y divide-line">
                {queue.map((o) => (
                  <li key={o.n} className="flex flex-col gap-2 p-3">
                    <div className="flex items-baseline gap-2">
                      <span className="num text-xs text-ink-3">#{o.n}</span>
                      <Badge>{o.task.repo}</Badge>
                      <span className="num ml-auto text-xs text-ink-3">
                        {sim.tick - o.since + 3}m · {money(o.cost)}
                      </span>
                    </div>
                    <p className="text-sm leading-5">{o.task.title}</p>
                    <div className="flex gap-2">
                      <Button size="sm" variant="secondary" onClick={() => setOpen(o.n)}>
                        Review
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => decide(o.n, "pass")}>
                        <Icon name="check" /> Approve
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                className="m-3"
                title="Nothing needs you"
                detail="Pull requests land here once their tests pass. Go outside."
              />
            )}
          </Panel>

          <Panel
            level={2}
            code="Y-02"
            title="Foreman"
            flush
            actions={
              <StatusLamp size="sm" status={typing ? "running" : "idle"} label={typing ? "Writing" : "Listening"} />
            }
          >
            <ScrollFollow
              label="Conversation with the foreman"
              className="flex h-72 flex-col gap-3 overflow-y-auto p-3"
            >
              {msgs.map((m) =>
                m.from === "you" ? (
                  <div key={m.id} className="ml-8 self-end border border-line bg-sunk px-3 py-2 text-sm leading-5">
                    {m.text}
                  </div>
                ) : (
                  <div key={m.id} className="flex flex-col gap-1">
                    <span className="label text-ink-3">foreman</span>
                    <Markdown text={m.text} live={m.live} level={4} />
                  </div>
                ),
              )}
            </ScrollFollow>
            <form
              className="flex flex-col gap-2 border-t border-line p-3"
              onSubmit={(e) => {
                e.preventDefault();
                ask(draft);
              }}
            >
              <InputGroup
                className="items-end"
                end={
                  <Button
                    size="icon-sm"
                    variant="primary"
                    type="submit"
                    aria-label="Send to the foreman"
                    pending={typing}
                  >
                    <Icon name="send" />
                  </Button>
                }
              >
                <textarea
                  ref={composer}
                  rows={1}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      ask(draft);
                    }
                  }}
                  placeholder="Ask for something to be built…"
                  aria-label="Message the foreman"
                  className={inputGroupControlClass({ multiline: true })}
                />
              </InputGroup>
              <div className="flex flex-wrap items-center gap-1.5">
                {SUGGESTIONS.map((s) => (
                  <Button key={s} type="button" size="sm" variant="ghost" disabled={typing} onClick={() => ask(s)}>
                    {s}
                  </Button>
                ))}
                <span className="ml-auto hidden text-xs text-ink-3 sm:inline">
                  <Kbd>/</Kbd> to type
                </span>
              </div>
            </form>
          </Panel>

          <Panel level={2} code="Y-03" title="Policies">
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Segmented
                  label="Model tier"
                  name="tier"
                  size="sm"
                  value={sim.tier}
                  onChange={(v) => {
                    dispatch({ type: "tier", tier: v as Tier });
                    toaster.push({
                      title: `${TIERS[v as Tier].label} tier`,
                      detail: TIERS[v as Tier].detail,
                      status: "done",
                      timeout: 2500,
                    });
                  }}
                  options={(Object.keys(TIERS) as Tier[]).map((t) => ({ value: t, label: TIERS[t].label }))}
                />
                <span className="text-xs text-ink-3">{TIERS[sim.tier].detail}</span>
              </div>
              {(
                [
                  ["deps", "Merge dependency bumps when tests pass"],
                  ["docs", "Merge docs changes when tests pass"],
                  ["night", "Night shift, 22:00 to 07:00"],
                ] as const
              ).map(([key, text]) => (
                <Switch key={key} checked={sim.policies[key]} onChange={(on) => dispatch({ type: "policy", key, on })}>
                  <span className="text-sm">{text}</span>
                </Switch>
              ))}
              <div className="flex items-end gap-3">
                <Meter
                  className="flex-1"
                  label="Daily cap"
                  value={sim.spend / sim.budget}
                  valueLabel={`${money(sim.spend)} / $${sim.budget}`}
                  tone={sim.spend / sim.budget > 0.85 ? "warn" : "info"}
                  active={line === "running"}
                />
                <Button size="sm" variant="secondary" onClick={() => dispatch({ type: "budget", by: 5 })}>
                  +$5
                </Button>
              </div>
            </div>
          </Panel>
        </aside>
        <Panel level={2} code="L-02" title="Floor office" className="min-w-0 self-start lg:col-start-1 lg:row-start-2">
          <Tabs selected={tab} onChange={setTab}>
            <TabList label="Floor office">
              <Tab id="orders">Orders</Tab>
              <Tab id="projects">Projects</Tab>
              <Tab id="crew">Crew</Tab>
              <Tab id="night">Night shift</Tab>
              <Tab id="ledger">Ledger</Tab>
              <Tab id="log">Log</Tab>
            </TabList>

            <TabPanel id="orders" className="flex flex-col gap-3 pt-3">
              <WorkOrderList
                items={workOrders(sim)}
                selectedId={open ? `#${open}` : undefined}
                onSelect={(id) => setOpen(Number(id.slice(1)))}
              />
              <p className="text-xs leading-5 text-ink-3">
                Every open work order, furthest along first. Select one to see its plan, its change and where it is.
              </p>
            </TabPanel>

            <TabPanel id="projects" className="flex flex-col gap-3 pt-3">
              <DataTable
                label="Repositories the shed works on"
                columns={[
                  { id: "repo", label: "Repo" },
                  { id: "about", label: "What it is" },
                  { id: "lang", label: "Stack", width: "w-24" },
                  { id: "open", label: "Open", numeric: true, width: "w-16" },
                  { id: "shipped", label: "Shipped 30d", numeric: true, width: "w-24" },
                  { id: "spend", label: "Spend 7d", numeric: true, width: "w-24" },
                  { id: "state", label: "State", width: "w-32" },
                ]}
                rows={projectRows}
                selectedId={picked.id}
                onSelect={setProject}
              />
              <Panel level={3} title={picked.id} code={picked.lang} actions={<Badge>{picked.tests} tests</Badge>}>
                {pickedOrders.length ? (
                  <ul className="flex flex-col gap-4">
                    {pickedOrders.map((o) => (
                      <li key={o.n} className="flex flex-col gap-2">
                        <button
                          type="button"
                          className="flex items-baseline gap-2 text-left text-sm hover:underline"
                          onClick={() => setOpen(o.n)}
                        >
                          <span className="num text-ink-3">#{o.n}</span>
                          <span>{o.task.title}</span>
                        </button>
                        <Pipeline size="sm" stages={stagesFor(o)} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState
                    title={`Nothing open in ${picked.id}`}
                    detail="Ask the foreman for something and it lands here."
                  />
                )}
              </Panel>
            </TabPanel>

            <TabPanel id="crew" className="flex flex-col gap-3 pt-3">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {crew.map((a) => (
                  <AgentCard
                    key={a.name}
                    name={a.name}
                    role={a.role}
                    status={a.status}
                    task={a.task}
                    progress={a.progress}
                    meta={[
                      { label: "Tokens", value: formatNumber(a.tokens) },
                      { label: "Station", value: a.station },
                    ]}
                  />
                ))}
              </div>
              <Panel
                level={3}
                code="C-02"
                title="When they work"
                footer={<span className="label text-ink-3">Typical day, last 30 days</span>}
              >
                <LoadMatrix
                  label="How busy each agent is at each hour of the day"
                  rowHeading="Agent"
                  rows={ACTIVITY}
                  columns={HOURS}
                />
              </Panel>
            </TabPanel>

            <TabPanel id="night" className="flex flex-col gap-3 pt-3">
              <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <Panel level={3} code="N-01" title="Morning brief">
                  <Markdown text={MORNING_BRIEF} level={4} />
                </Panel>
                <Panel level={3} code="N-02" title="Yard" flush>
                  <div className="tx-grid flex justify-center overflow-hidden px-1 py-2">
                    <IsoScene {...yard} />
                  </div>
                </Panel>
              </div>
              <Panel level={3} code="N-03" title="Last night">
                <Timeline
                  label="Last night's scheduled jobs, 22:00 to 07:00"
                  start={22}
                  end={31}
                  ticks={[22, 24, 26, 28, 30].map((at) => ({ at, label: `${String(at % 24).padStart(2, "0")}:00` }))}
                  format={(t) =>
                    `${String(Math.floor(t) % 24).padStart(2, "0")}:${String(Math.round((t % 1) * 60)).padStart(2, "0")}`
                  }
                  rows={[
                    { id: "backup", label: "Verify restic snapshots", start: 23, end: 24.1, status: "done" },
                    { id: "sweep", label: "Dependency sweep", start: 26, end: 27.3, status: "done" },
                    { id: "bump", label: "pydantic bump", start: 27.3, end: 27.9, status: "failed", after: ["sweep"] },
                    { id: "flaky", label: "Flaky-test hunt", start: 26.2, end: 27.6, status: "blocked" },
                    { id: "docs", label: "Refresh READMEs", start: 28, end: 29.2, status: "done", after: ["sweep"] },
                    { id: "brief", label: "Morning brief", start: 30.4, end: 31, status: "done", after: ["docs"] },
                  ]}
                />
              </Panel>
            </TabPanel>

            <TabPanel id="ledger" className="flex flex-col gap-3 pt-3">
              <div className="grid grid-cols-2 border border-line md:grid-cols-4">
                <Stat
                  className="border-r border-b border-line p-3 md:border-b-0"
                  label="Spent, 7 days"
                  value={money(week)}
                />
                <Stat
                  className="border-b border-line p-3 md:border-r md:border-b-0"
                  label="Spent, 30 days"
                  value={money(month)}
                />
                <Stat
                  className="border-r border-line p-3"
                  label="Per merged PR"
                  value={money(month / shippedMonth)}
                  delta={-0.09}
                  lowerIsBetter
                />
                <Stat className="p-3" label="Merged, 30 days" value={formatNumber(shippedMonth)} delta={0.21} />
              </div>
              <Panel level={3} code="$-01" title="Spend per day">
                <TrendChart
                  label="Dollars spent on agents per day over the last 30 days, against a $20 daily cap"
                  xLabels={DAYS}
                  series={[{ id: "spend", label: "Spend", data: sim.spendByDay.map((v) => Math.round(v * 100) / 100) }]}
                  target={{ value: sim.budget, label: `Cap $${sim.budget}` }}
                  format={(v) => money(v)}
                />
              </Panel>
              <div className="grid gap-3 md:grid-cols-2">
                <Panel level={3} code="$-02" title="Where ideas fall out">
                  <FlowRibbon
                    label="Of 212 asks in 30 days, how many survived each step to ship"
                    stages={[
                      { id: "asked", label: "Asked", count: 212 },
                      { id: "specd", label: "Spec'd", count: 198 },
                      { id: "built", label: "Built", count: 181 },
                      { id: "tested", label: "Tests pass", count: 166 },
                      { id: "shipped", label: "Shipped", count: 151 },
                    ]}
                  />
                </Panel>
                <Panel level={3} code="$-03" title="Tests pass first time">
                  <YieldGauge
                    className="pt-2 [&>svg]:mx-auto"
                    value={passed}
                    target={0.85}
                    label="First try"
                    caption={`${sim.runs.filter((r) => r.status === "done").length} of ${sim.runs.length} runs`}
                  />
                </Panel>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <Panel level={3} code="$-04" title="Test runs">
                  <RunTape runs={sim.runs} label="Recent test runs, oldest first" />
                </Panel>
                <Panel level={3} code="$-05" title="Idea to merged">
                  <CycleStrip
                    values={sim.cycle}
                    limit={180}
                    format={(v) => formatDuration(v * 60)}
                    label="Minutes from inbox to ship for each order; three hours is the limit"
                    height={170}
                  />
                </Panel>
              </div>
            </TabPanel>

            <TabPanel id="log" className="pt-3">
              <LogStream lines={sim.log} live={line === "running"} className="h-96 border border-line" />
            </TabPanel>
          </Tabs>
        </Panel>
      </main>

      <footer className="relative z-1 mx-auto flex max-w-[1400px] flex-wrap items-center gap-3 border-t border-line px-4 pt-3 pb-8">
        <span className="label text-ink-3">A demo: no agents, no repos, no money. Everything here is simulated.</span>
        <a
          className="label ml-auto text-ink-2 underline underline-offset-4"
          href={import.meta.env.DEV ? "/" : "./docs.html"}
        >
          Built with Kitbash →
        </a>
      </footer>

      <Dialog
        open={!!opened}
        onClose={() => setOpen(undefined)}
        side="right"
        title={opened ? `#${opened.n} · ${opened.task.title}` : ""}
        footer={
          opened?.stage === "review" ? (
            <>
              <Button variant="secondary" onClick={() => decide(opened.n, "rework")}>
                Send back
              </Button>
              <Button variant="primary" onClick={() => decide(opened.n, "pass")}>
                Approve and merge
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={() => setOpen(undefined)}>
              Close
            </Button>
          )
        }
      >
        {opened && <OrderDetail o={opened} tick={sim.tick} stages={stagesFor(opened)} note={note} setNote={setNote} />}
      </Dialog>
    </div>
  );
}

function OrderDetail({
  o,
  tick,
  stages,
  note,
  setNote,
}: {
  o: Order;
  tick: number;
  stages: PipelineStage[];
  note: string;
  setNote: (v: string) => void;
}) {
  const change = changeFor(o.task);
  const project = PROJECTS.find((p) => p.id === o.task.repo);
  const builder = o.n % 2 ? "smith-a" : "smith-b";
  const slug = o.task.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 24)
    .replace(/^-|-$/g, "");
  return (
    <div className="flex flex-col gap-4">
      <Pipeline size="sm" stages={stages} />
      <KeyValues
        layout="inline"
        items={[
          { label: "Repo", value: o.task.repo },
          { label: "Branch", value: `shed/${o.n}-${slug}`, numeric: true },
          { label: "Built by", value: builder },
          { label: "Tests", value: o.stage === "review" ? `${project?.tests ?? 40} passed` : "not yet", numeric: true },
          { label: "Cost", value: money(o.cost), numeric: true },
          { label: "Age", value: formatDuration(Math.max(1, tick - o.born) * 60), numeric: true },
        ]}
      />
      {o.rework > 0 && (
        <Callout
          status="queued"
          live={false}
          title={`Back from rework ${o.rework === 1 ? "once" : `${o.rework} times`}`}
          detail="It failed a test or you sent it back; this is the second attempt."
        />
      )}
      <div className="flex flex-col gap-1">
        <span className="label text-ink-3">{builder} says</span>
        <Markdown
          level={4}
          text={(o.task.notes ?? [`Kept the change to \`${change.path}\``, "No new dependencies"])
            .map((n) => `- ${n}`)
            .join("\n")}
        />
      </div>
      <Diff path={change.path} oldText={change.old} newText={change.next} />
      {o.stage === "review" && (
        <label className="flex flex-col gap-1">
          <span className="label text-ink-2">Note if you send it back</span>
          <Textarea
            autosize
            rows={1}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. keep the old threshold as a fallback"
          />
        </label>
      )}
    </div>
  );
}
