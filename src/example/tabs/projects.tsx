// Projects: the work rather than the workers. A list of repos, then the chosen one's live orders as a board and its
// plan as a timeline and a graph, with its health beside, read from what shipped today. The side panes fold away to
// give the plan the room.
import { useState } from "react";
import { buttonClass, paneToggle, type BoardCard } from "@/core";
import {
  Badge,
  Board,
  Button,
  CycleStrip,
  DataTable,
  EmptyState,
  KeyValues,
  Pane,
  Panel,
  Panes,
  Stat,
  StatRow,
  TaskGraph,
  Timeline,
  YieldGauge,
} from "@/react";
import { PROJECTS } from "../content";
import { NOW_WEEK, ROADMAPS } from "../roadmaps";
import { duration, median, STAGES } from "../sim";
import { projectStatus, ref } from "../state";
import { href, type TabProps } from "./tab";

const WORDS = {
  failed: "Test failing",
  blocked: "Needs you",
  running: "Building",
  queued: "Queued",
  idle: "Quiet",
  done: "Done",
};

export function Projects({ sim, arg }: TabProps) {
  const [folded, setFolded] = useState(false);
  const project = PROJECTS.find((p) => p.id === arg) ?? PROJECTS[0];
  const orders = sim.orders.filter((o) => o.task.repo === project.id);
  const steps = ROADMAPS[project.id] ?? [];
  // health, from what this project shipped today: nothing here is made up for the page
  const shipped = sim.shipped.filter((s) => s.repo === project.id);
  const minutes = shipped.flatMap((s) => (s.minutes ? [s.minutes] : []));
  const tested = shipped.filter((s) => s.testFails !== undefined);
  const firstTry = tested.filter((s) => s.testFails === 0).length;
  const cards: BoardCard[] = orders.map((o) => ({
    id: ref(o),
    title: o.task.title,
    status: o.status,
    column: o.stage,
    age: duration(sim.tick - o.born),
    progress: o.status === "running" ? o.progress : undefined,
    tags: [o.task.kind],
    href: o.stage === "review" ? href("review", o.n) : undefined,
  }));

  return (
    <>
      <h2 className="sr-only">Projects</h2>
      <Panes columns="20rem minmax(0,1fr) 20rem">
        <Pane id="projects-list" label="Projects" collapsed={folded}>
          <div className="p-3">
            <Panel level={3} title="Projects" flush>
              <DataTable
                label="Projects, with their open orders and how they stand"
                columns={[
                  { id: "name", label: "Project" },
                  { id: "open", label: "Open", numeric: true },
                ]}
                rows={PROJECTS.map((p) => {
                  const mine = sim.orders.filter((o) => o.task.repo === p.id);
                  const status = projectStatus(mine);
                  return {
                    id: p.id,
                    cells: { name: { text: `${p.id} · ${WORDS[status]}`, status }, open: String(mine.length) },
                  };
                })}
                selectedId={project.id}
                onSelect={(id) => (location.hash = href("projects", id))}
              />
            </Panel>
          </div>
        </Pane>

        <Pane label={`${project.id}: work and plan`}>
          <div className="flex flex-col gap-3 p-3">
            <Panel
              level={3}
              title={`${project.id} · ${project.about}`}
              actions={
                <>
                  <Badge>{project.lang}</Badge>
                  <Badge>{project.tests} tests</Badge>
                  {/* the simulation's projects are made up; this one is not */}
                  <a href="live.html" className={buttonClass({ size: "sm", variant: "ghost" })}>
                    Live: Kitbash's own CI
                  </a>
                  {/* sm: an action in a panel's header, which a md button would make taller than its row */}
                  <Button
                    size="sm"
                    variant="ghost"
                    {...paneToggle({ controls: ["projects-list", "projects-health"], collapsed: folded })}
                    onClick={() => setFolded((f) => !f)}
                  >
                    {folded ? "Show side panels" : "Hide side panels"}
                  </Button>
                </>
              }
            >
              <Board
                label={`Open orders for ${project.id}`}
                columns={STAGES.map((s) => ({ id: s.id, label: s.label }))}
                cards={cards}
              />
            </Panel>
            <Panel level={4} code="P-02" title="Plan · next weeks">
              <Timeline
                label={`The plan for ${project.id}, by week`}
                rows={steps.map((s) => ({ ...s }))}
                start={0}
                end={12}
                now={NOW_WEEK}
                ticks={[0, 2, 4, 6, 8, 10, 12].map((w) => ({ at: w, label: w === NOW_WEEK ? "now" : `wk ${w}` }))}
                format={(t) => `week ${t.toFixed(1)}`}
              />
            </Panel>
            <Panel level={4} code="P-03" title="What waits on what">
              <TaskGraph
                label={`The steps of the ${project.id} plan and what each waits for`}
                nodes={steps.map((s) => ({ id: s.id, label: s.label, status: s.status, after: s.after }))}
              />
            </Panel>
          </div>
        </Pane>

        <Pane id="projects-health" label={`${project.id}: health`} collapsed={folded}>
          <div className="flex flex-col gap-3 p-3">
            <Panel level={3} title="Health · today" flush>
              <StatRow columns={2}>
                <Stat label="Shipped" value={String(shipped.length)} unit="today" />
                <Stat label="Open" value={String(orders.length)} unit="orders" />
              </StatRow>
            </Panel>
            {tested.length ? (
              <Panel level={4} title="First pass">
                <YieldGauge
                  label="First pass"
                  value={firstTry / tested.length}
                  target={0.9}
                  caption={`${firstTry} of ${tested.length} shipped today`}
                />
              </Panel>
            ) : null}
            <Panel level={4} title="Idea → merged">
              {minutes.length ? (
                <div className="flex flex-col gap-3">
                  <CycleStrip
                    label={`Minutes from idea to merged for what ${project.id} shipped today`}
                    values={minutes}
                    limit={240}
                    format={(m) => duration(m)}
                  />
                  <KeyValues items={[{ label: "p50", value: duration(median(minutes)), numeric: true }]} />
                </div>
              ) : (
                <EmptyState title="Nothing shipped yet today" />
              )}
            </Panel>
          </div>
        </Pane>
      </Panes>
    </>
  );
}
