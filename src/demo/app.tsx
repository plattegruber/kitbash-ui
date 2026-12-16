// A small app built only from Kitbash components: one simulated line, five views, one selected work order
// that is followed everywhere, and a chat with a scripted agent. Phone first.
import { useEffect, useReducer, useState } from "react";
import { STATUS_META, formatDuration, formatNumber, quantile, type BoardCard, type Status } from "@/core";
import {
  AgentCard,
  Badge,
  Board,
  Button,
  Chat,
  CycleStrip,
  FactoryFloor,
  LogStream,
  Meter,
  Panel,
  Pipeline,
  RunTape,
  Sparkline,
  Stat,
  StatusLamp,
  Switch,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  TrendChart,
  useChat,
  WorkOrderList,
  YieldGauge,
} from "@/react";
import { createTheme } from "@/core";
import { useTheme } from "@/react";
import { pageChatSim } from "../docs/chat-sim";
import { floorItems, initialState, step } from "../docs/sim";

const HOURS = Array.from({ length: 24 }, (_, i) => `${String((i + 15) % 24).padStart(2, "0")}:00`);
const STAGES = ["Intake", "Plan", "Build", "Test", "Review", "Ship"];
const LIMITS: Record<string, number> = { Plan: 2, Build: 3, Test: 2, Review: 2 };

/** The app's theme: follows the system until the reader picks one, and keeps that choice. */
const theme = createTheme({ storageKey: "kitbash.demo.theme" });

export function App() {
  const [live, setLive] = useState(true);
  const dark = useTheme(theme).theme === "dark";
  const [sim, tick] = useReducer(step, undefined, initialState);
  const [picked, setPicked] = useState<string>();
  // kept here, above the tabs: the Chat screen is unmounted while another view shows
  const [draft, setDraft] = useState("");

  useEffect(() => {
    if (!live) return;
    const t = setInterval(tick, 1400);
    return () => clearInterval(t);
  }, [live]);

  // Follow the picked order; when it ships and is replaced, fall back to the first one.
  const followed = sim.orders.find((o) => o.id === picked) ?? sim.orders[0];
  const line: Status = !live ? "idle" : sim.incident ? sim.incident.kind : "running";
  const yieldRatio = sim.shipped / sim.entered;
  const p50 = quantile(sim.cycle, 0.5);
  const wip = sim.orders.filter((o) => o.stage !== "Ship").length;
  const stations = live
    ? sim.stations
    : sim.stations.map((s) => ({ ...s, status: s.variant === "dock" ? s.status : ("idle" as Status) }));
  const cards: BoardCard[] = sim.orders.map((o) => ({ ...o, column: o.stage ?? "Intake", tags: undefined }));

  return (
    <div className="tx-grain min-h-screen bg-paper text-ink">
      <header className="sticky top-0 z-20 border-b border-ink bg-paper">
        <div className="mx-auto flex min-h-12 max-w-3xl flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5">
          <svg viewBox="0 0 24 24" className="size-6 shrink-0" aria-hidden>
            <path
              d="M12 2 21 7v10l-9 5-9-5V7Z"
              fill="var(--color-surface)"
              stroke="var(--color-ink)"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <path
              d="M3 7l9 5 9-5M12 12v10"
              fill="none"
              stroke="var(--color-ink)"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </svg>
          <h1 className="label text-base font-bold tracking-[0.16em]">Line 1</h1>
          <StatusLamp
            status={line}
            label={
              sim.incident && live
                ? `${sim.incident.station} ${STATUS_META[sim.incident.kind].label.toLowerCase()}`
                : undefined
            }
          />
          <div className="ml-auto flex items-center gap-3">
            <Switch checked={live} onChange={setLive}>
              <span className="label">Run</span>
            </Switch>
            <Switch checked={dark} onChange={(on) => theme.set(on ? "dark" : "light")}>
              <span className="label">Night</span>
            </Switch>
          </div>
        </div>
      </header>

      <main className="relative z-1 mx-auto max-w-3xl px-3 pt-1 pb-16">
        <Tabs>
          <TabList aria-label="Views">
            <Tab id="floor">Floor</Tab>
            <Tab id="board">Board</Tab>
            <Tab id="agents">Agents</Tab>
            <Tab id="runs">Runs</Tab>
            <Tab id="chat">Chat</Tab>
          </TabList>

          <TabPanel id="floor" className="flex flex-col gap-3">
            <Panel level={2} code="A-01" title="Main line" flush actions={<Badge tone="signal">{followed.id}</Badge>}>
              <div className="tx-grid flex justify-center overflow-hidden px-1 py-2 text-ink">
                <FactoryFloor
                  unit={22}
                  title="LINE 1"
                  stations={stations}
                  items={floorItems(sim.orders)}
                  highlight={followed.id}
                  rovers={1}
                  rework={{ from: "test", to: "build", active: sim.incident?.station === "test" }}
                />
              </div>
              <div className="grid grid-cols-2 border-t border-line">
                <Stat
                  className="border-r border-b border-line p-3"
                  label="Shipped today"
                  value={formatNumber(sim.shipped)}
                  unit="PRs"
                  delta={0.124}
                >
                  <Sparkline data={sim.throughput} label="Throughput, last 24 hours" format={(v) => `${v}/h`} />
                </Stat>
                <Stat
                  className="border-b border-line p-3"
                  label="First-pass yield"
                  value={(yieldRatio * 100).toFixed(1)}
                  unit="%"
                  delta={-0.011}
                >
                  <Meter
                    size="sm"
                    value={yieldRatio}
                    target={0.95}
                    tone={yieldRatio < 0.93 ? "warn" : "ok"}
                    label="Yield vs target"
                    hideLabel
                  />
                </Stat>
                <Stat
                  className="border-r border-line p-3"
                  label="Cycle time p50"
                  value={formatDuration(p50)}
                  delta={-0.082}
                  lowerIsBetter
                >
                  <Sparkline
                    data={sim.cycle.slice(-30)}
                    tone="info"
                    label="Recent cycle times"
                    format={(v) => formatDuration(v)}
                  />
                </Stat>
                <Stat className="p-3" label="In progress" value={String(wip)} unit="orders">
                  <Meter
                    size="sm"
                    value={wip / 8}
                    tone="info"
                    active={live}
                    valueLabel={`${wip} / 8`}
                    label="Work in progress against the limit"
                    hideLabel
                  />
                </Stat>
              </div>
            </Panel>

            <Panel
              level={2}
              code="A-02"
              title={`Following ${followed.id}`}
              actions={<StatusLamp status={followed.status} size="sm" />}
            >
              <p className="mb-3 text-sm leading-5 text-ink">{followed.title}</p>
              <Pipeline
                size="sm"
                stages={STAGES.map((label, i) => {
                  const at = STAGES.indexOf(followed.stage ?? "Intake");
                  return { id: label, label, status: i < at ? "done" : i === at ? followed.status : "idle" };
                })}
              />
            </Panel>

            <Panel
              level={2}
              code="A-03"
              title="Work orders"
              flush
              actions={<span className="label text-ink-3">Tap to follow</span>}
            >
              <WorkOrderList items={sim.orders} selectedId={followed.id} onSelect={setPicked} />
            </Panel>
          </TabPanel>

          <TabPanel id="board" className="flex flex-col gap-3">
            <Panel
              level={2}
              code="B-01"
              title="Board"
              actions={<span className="label text-ink-3">Live · swipe →</span>}
            >
              <Board
                label="Work orders by stage"
                columns={STAGES.map((s) => ({ id: s, label: s, limit: LIMITS[s] }))}
                cards={cards}
                selectedId={followed.id}
                onSelect={setPicked}
              />
            </Panel>
            <p className="px-1 text-xs leading-5 text-ink-3">
              Cards move as the line works. Tap one to follow it; it is the orange crate on the floor.
            </p>
          </TabPanel>

          <TabPanel id="agents" className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              {sim.agents.map((a) => (
                <AgentCard
                  key={a.name}
                  name={a.name}
                  role={a.role}
                  status={live ? a.status : "idle"}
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
              level={2}
              code="C-01"
              title="Log"
              flush
              actions={<StatusLamp status={live ? "running" : "idle"} label={live ? "Tailing" : "Paused"} size="sm" />}
            >
              <LogStream lines={sim.log} live={live} className="h-64" />
            </Panel>
          </TabPanel>

          <TabPanel id="runs" className="flex flex-col gap-3">
            <Panel level={2} code="D-01" title="Shipped and reworked per hour">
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
            <div className="grid gap-3 sm:grid-cols-2">
              <Panel level={2} code="D-02" title="First-pass yield">
                <YieldGauge
                  className="pt-2 [&>svg]:mx-auto"
                  value={yieldRatio}
                  target={0.95}
                  label="First pass"
                  caption={`${sim.shipped} of ${sim.entered} merged`}
                />
              </Panel>
              <Panel level={2} code="D-03" title="Cycle time">
                <CycleStrip values={sim.cycle} limit={900} label="Cycle time per work order" height={190} />
              </Panel>
            </div>
            <Panel level={2} code="D-04" title="Last runs">
              <RunTape runs={sim.runs} label="Recent runs" />
            </Panel>
          </TabPanel>

          <TabPanel id="chat" className="flex flex-col gap-3">
            <ChatScreen draft={draft} onDraftChange={setDraft} />
          </TabPanel>
        </Tabs>

        <footer className="mt-8 flex items-center gap-3 border-t border-line pt-3">
          <span className="label text-ink-3">Built with Kitbash · simulated data</span>
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          >
            Top ↑
          </Button>
        </footer>
      </main>
    </div>
  );
}

/** The session starts once: the first time the Chat view is shown. */
let chatStarted = false;

/**
 * A chat with the scripted agent of the docs. The chat lives in the store, not in this component: leave the view
 * with a question open and it is still waiting when you come back.
 */
function ChatScreen({ draft, onDraftChange }: { draft: string; onDraftChange: (text: string) => void }) {
  const sim = pageChatSim();
  const state = useChat(sim.chat);
  // a new session is a new chat: the key drops any half-filled form of the one before
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (chatStarted) return;
    chatStarted = true;
    void sim.restart();
  }, [sim]);
  return (
    <>
      <div className="h-[calc(100dvh-11rem)] min-h-96">
        <Chat
          key={run}
          level={2}
          state={state}
          label="Chat with the build agent"
          draft={draft}
          onDraftChange={onDraftChange}
          onSubmit={sim.link.send}
          onStop={sim.link.stop}
          onAnswer={sim.chat.answer}
          onOptionChange={sim.link.setOption}
        />
      </div>
      <div className="flex items-center gap-3 px-1">
        <p className="text-xs leading-5 text-ink-3">A scripted agent: it asks, and waits for you.</p>
        <Button
          size="sm"
          className="ml-auto shrink-0"
          data-chat-replay
          onClick={() => {
            onDraftChange("");
            setRun((n) => n + 1);
            void sim.restart();
          }}
        >
          Replay
        </Button>
      </div>
    </>
  );
}
