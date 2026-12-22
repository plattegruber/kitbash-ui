// Projects: the work rather than the workers. A list of repos, then the chosen one's live orders as a board and its
// plan as a timeline and a graph, with its health beside. The side panes fold away to give the plan the room.
import { useState } from "react";
import { cn, paneToggle, quantile, type BoardCard } from "@/core";
import {
  Badge,
  Board,
  Button,
  CycleStrip,
  KeyValues,
  Pane,
  Panel,
  Panes,
  Sparkline,
  Stat,
  StatRow,
  StatusLamp,
  TaskGraph,
  Timeline,
  YieldGauge,
} from "@/react";
import { PROJECTS } from "../content";
import { NOW_WEEK, ROADMAPS } from "../roadmaps";
import { STAGES } from "../sim";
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
  const i = PROJECTS.indexOf(project);
  const orders = sim.orders.filter((o) => o.task.repo === project.id);
  const steps = ROADMAPS[project.id] ?? [];
  const shipped = 12 + ((i * 17) % 23) + sim.shipped.filter((x) => x.repo === project.id).length;
  const cycle = sim.cycle.filter((_, k) => (k + i) % 3 !== 0);
  const firstPass = 0.78 + ((i * 7) % 18) / 100;
  const cards: BoardCard[] = orders.map((o) => ({
    id: ref(o),
    title: o.task.title,
    status: o.status,
    column: o.stage,
    age: `${sim.tick - o.born}m`,
    progress: o.status === "running" ? o.progress : undefined,
    tags: [o.task.kind],
    href: o.stage === "review" ? href("review", o.n) : undefined,
  }));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-2">
        <h2 className="label min-w-0 flex-1 truncate text-ink">Projects · {project.id}</h2>
        {/* the simulation's projects are made up; this one is not */}
        <a
          href="live.html"
          className="label shrink-0 text-xs text-ink-2 underline underline-offset-4 outline-none hover:text-ink focus-visible:focus-ring max-sm:hidden"
        >
          Live: Kitbash's own CI as a factory
        </a>
        <Button
          size="sm"
          variant="ghost"
          {...paneToggle({ controls: ["projects-list", "projects-health"], collapsed: folded })}
          onClick={() => setFolded((f) => !f)}
        >
          {folded ? "Show side panels" : "Hide side panels"}
        </Button>
      </div>
      <Panes columns="15rem minmax(0,1fr) 19rem" className="min-h-0 flex-1">
        <Pane id="projects-list" label="Projects" collapsed={folded}>
          <ul className="py-1">
            {PROJECTS.map((p) => {
              const mine = sim.orders.filter((o) => o.task.repo === p.id);
              const status = projectStatus(mine);
              return (
                <li key={p.id}>
                  <a
                    href={href("projects", p.id)}
                    aria-current={p === project ? "page" : undefined}
                    className={cn(
                      "flex flex-col gap-0.5 border-l-2 px-3.5 py-2 outline-none focus-visible:focus-ring",
                      p === project ? "border-ink bg-sunk" : "border-transparent hover:bg-sunk",
                    )}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-ink">{p.id}</span>
                      <span className="num text-xs text-ink-3">{mine.length} open</span>
                    </span>
                    <StatusLamp size="sm" status={status} label={WORDS[status]} className="text-xs" />
                  </a>
                </li>
              );
            })}
          </ul>
        </Pane>

        <Pane label={`${project.id}: work and plan`} className="flex flex-col gap-4 p-4">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg leading-6 font-semibold text-ink">{project.id}</h3>
              <Badge>{project.lang}</Badge>
              <Badge variant="outline">{project.tests} tests</Badge>
            </div>
            <p className="text-sm text-ink-2">{project.about}</p>
          </div>
          <Panel level={4} code="P-01" title="On the floor now" flush>
            <Board
              label={`Open orders for ${project.id}`}
              className="p-3"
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
        </Pane>

        <Pane
          id="projects-health"
          label={`${project.id}: health`}
          collapsed={folded}
          className="flex flex-col gap-4 p-4"
        >
          <h3 className="label text-ink-3">Health</h3>
          <StatRow columns={2}>
            <Stat label="Shipped" value={String(shipped)} unit="30d" delta={0.12}>
              <Sparkline
                data={sim.shippedByDay.map((v) => Math.max(0, Math.round(v / 3 + ((i * 3) % 4) - 1)))}
                label={`Pull requests shipped per day in ${project.id}`}
              />
            </Stat>
            <Stat label="Open" value={String(orders.length)} />
          </StatRow>
          <div className="flex justify-center">
            <YieldGauge label="First pass" value={firstPass} target={0.9} caption={`tests in ${project.id}`} />
          </div>
          <CycleStrip
            label={`Minutes from idea to merged in ${project.id}`}
            values={cycle}
            limit={240}
            format={(m) => `${Math.floor(m / 60)}h ${Math.round(m % 60)}m`}
          />
          <KeyValues
            items={[
              { label: "p50 to merged", value: `${Math.round(quantile(cycle, 0.5))}m`, numeric: true },
              { label: "Language", value: project.lang },
              { label: "Tests", value: String(project.tests), numeric: true },
            ]}
          />
        </Pane>
      </Panes>
    </div>
  );
}
