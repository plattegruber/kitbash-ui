// Review: the pull requests waiting on the reader, oldest first. One open at a time (#review/418), with its change,
// its checks and what the builder says it did. Approve is the view's one primary action.
import { useState } from "react";
import {
  Badge,
  Button,
  DataTable,
  Diff,
  Dialog,
  EmptyState,
  Field,
  KeyValues,
  Markdown,
  Pane,
  Panel,
  Panes,
  Pipeline,
  RunTape,
  Stamp,
  StatusLamp,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Textarea,
  YieldGauge,
} from "@/react";
import { changeFor, PROJECTS } from "../content";
import { useMedia } from "../media";
import { duration, firstPass, stagesFor, waitingOnYou, type FactoryState, type Order } from "../sim";
import { href, type TabProps } from "./tab";

const NEWLINE = String.fromCharCode(10);

export function Review({ sim, decide, arg }: TabProps) {
  const queue = waitingOnYou(sim);
  const open = queue.find((o) => String(o.n) === arg) ?? queue[0];
  const recent = sim.verdict && sim.tick - sim.verdict.tick < 4 ? sim.verdict : undefined;
  // wide enough for the change and its evidence side by side; narrower, they are tabs
  const wide = useMedia("(min-width: 90rem)");
  const stamp = recent ? (
    <Stamp
      verdict={recent.verdict}
      by={`you · #${recent.n} ${recent.verdict === "pass" ? "merged" : "sent back to build"}`}
    />
  ) : null;
  return (
    <>
      <h2 className="sr-only">Review</h2>
      <Panes columns="24rem minmax(0,1fr)">
        <Pane label="Pull requests">
          <div className="flex flex-col gap-3 p-3">
            <Panel level={3} title="Waiting on you" flush actions={<Badge>{queue.length}</Badge>}>
              <DataTable
                label="Pull requests waiting on you, oldest first"
                empty="Nothing waits on you."
                columns={[
                  { id: "n", label: "PR" },
                  { id: "title", label: "Title" },
                  { id: "waiting", label: "Waiting", numeric: true },
                ]}
                rows={queue.map((o) => ({
                  id: String(o.n),
                  cells: {
                    n: `#${o.n}`,
                    title: o.task.title,
                    waiting: duration(sim.tick - o.since),
                  },
                }))}
                selectedId={open ? String(open.n) : undefined}
                onSelect={(n) => (location.hash = href("review", n))}
              />
            </Panel>
            <Panel level={3} title="Shipped today" flush actions={<Badge>{sim.shipped.length}</Badge>}>
              <DataTable
                label="Pull requests shipped today, latest first"
                columns={[
                  { id: "n", label: "PR" },
                  { id: "title", label: "Title" },
                  { id: "by", label: "Merged by" },
                ]}
                rows={[...sim.shipped].reverse().map((s) => ({
                  id: String(s.n),
                  cells: { n: `#${s.n}`, title: s.title, by: s.by === "you" ? "you" : "policy" },
                }))}
              />
            </Panel>
          </div>
        </Pane>
        <Pane label="The open pull request">
          <div className="flex flex-col gap-3 p-3">
            {stamp && !(wide && open) ? stamp : null}
            {open ? (
              <PullRequest key={open.n} sim={sim} o={open} decide={decide} wide={wide} stamp={stamp} />
            ) : (
              <EmptyState
                title="Nothing to review"
                detail="Orders come here when their tests pass and no policy merges them on their own."
              />
            )}
          </div>
        </Pane>
      </Panes>
    </>
  );
}

function PullRequest({
  sim,
  o,
  decide,
  wide,
  stamp,
}: {
  sim: FactoryState;
  o: Order;
  decide: TabProps["decide"];
  /** The change and its evidence side by side, not in tabs. */
  wide: boolean;
  /** The last decision you made, stamped at the top of the evidence. */
  stamp: React.ReactNode;
}) {
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState("");
  const change = changeFor(o.task);
  const project = PROJECTS.find((p) => p.id === o.task.repo);
  const runs = sim.runs.filter((r) => r.label === `#${o.n}`);
  const around = runs.length >= 3 ? runs : sim.runs.slice(-60);
  const checks = (
    <>
      <KeyValues
        items={[
          { label: "Tests", value: `${project?.tests ?? 40} passed, 0 failed`, numeric: true },
          { label: "Lint", value: "clean" },
          { label: "Spent", value: `$${o.cost.toFixed(2)}`, numeric: true },
          { label: "Built by", value: "smith-a, checked by inspector" },
        ]}
      />
      {wide ? (
        <YieldGauge
          value={firstPass(around)}
          target={0.9}
          label="First pass"
          caption={runs.length >= 3 ? `runs of #${o.n}` : "the line's last 60 runs"}
        />
      ) : null}
      <RunTape label={`Test runs of #${o.n} and the line around it`} runs={around} />
    </>
  );
  const notes = o.task.notes?.length ? (
    <Markdown text={o.task.notes.map((n) => `- ${n}`).join(NEWLINE)} />
  ) : (
    <Markdown text="The builder left no notes: the change is small enough to read." />
  );
  const diff = <Diff path={change.path} oldText={change.old} newText={change.next} />;
  return (
    <>
      <Panel
        level={3}
        code={`#${o.n}`}
        title={o.task.title}
        actions={
          <>
            <Badge>{o.task.repo}</Badge>
            <Badge>{o.task.kind}</Badge>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <StatusLamp
            status="blocked"
            label={`Needs you · waiting ${duration(sim.tick - o.since)} · ${o.rework ? `sent back ${o.rework}×` : "first try"}`}
          />
          <Pipeline stages={stagesFor(o, sim.tick)} />
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => decide(o.n, "pass")}>
              Approve and merge
            </Button>
            <Button variant="secondary" onClick={() => setSending(true)}>
              Send back…
            </Button>
          </div>
        </div>
      </Panel>

      {wide ? (
        <div className="flex gap-3">
          <Panel level={4} title="The change" flush className="min-w-0 flex-1">
            {diff}
          </Panel>
          <div className="flex w-96 shrink-0 flex-col gap-3">
            {stamp}
            <Panel level={4} title="Checks">
              <div className="flex flex-col gap-4">{checks}</div>
            </Panel>
            <Panel level={4} title="Notes">
              {notes}
            </Panel>
          </div>
        </div>
      ) : (
        <Panel level={4} title="The change and its evidence">
          <Tabs>
            <TabList aria-label={`Pull request #${o.n}`}>
              <Tab id="change">Change</Tab>
              <Tab id="checks">Checks</Tab>
              <Tab id="notes">Notes</Tab>
            </TabList>
            <TabPanel id="change">{diff}</TabPanel>
            <TabPanel id="checks">
              <div className="flex flex-col gap-4">{checks}</div>
            </TabPanel>
            <TabPanel id="notes">{notes}</TabPanel>
          </Tabs>
        </Panel>
      )}

      <Dialog
        open={sending}
        onClose={() => setSending(false)}
        title={`Send #${o.n} back to build`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setSending(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                decide(o.n, "rework", note.trim() || undefined);
                setSending(false);
                setNote("");
              }}
            >
              Send back
            </Button>
          </>
        }
      >
        <Field label="What should change?" hint="The builders read this before they pick it up again. Optional.">
          <Textarea autosize rows={1} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </Dialog>
    </>
  );
}
