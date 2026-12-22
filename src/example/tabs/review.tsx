// Review: the pull requests waiting on the reader, oldest first. One open at a time (#review/418), with its change,
// its checks and what the builder says it did. Approve is the view's one primary action.
import { useState, type ReactNode } from "react";
import { cn } from "@/core";
import {
  Badge,
  Button,
  Diff,
  Dialog,
  EmptyState,
  Field,
  ItemGroup,
  KeyValues,
  Markdown,
  Pane,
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
    <div className="flex items-center gap-3">
      <Stamp verdict={recent.verdict} by="you" />
      <span className="text-sm text-ink-2">
        #{recent.n} {recent.verdict === "pass" ? "merged" : "sent back to build"}
      </span>
    </div>
  ) : null;
  return (
    <>
      <h2 className="sr-only">Review</h2>
      <Panes columns="20rem minmax(0,1fr)">
        <Pane label="Pull requests">
          <ItemGroup
            level={3}
            title="Waiting on you"
            items={queue}
            limit={8}
            empty="Nothing waits on you."
            itemKey={(o) => o.n}
            className="border-b border-line px-3.5 py-3"
            item={(o) => (
              <a
                href={href("review", o.n)}
                aria-current={o === open ? "true" : undefined}
                className={cn(
                  "flex flex-col gap-0.5 border-l-2 py-1.5 pl-2.5 outline-none focus-visible:focus-ring",
                  o === open ? "border-ink" : "border-transparent hover:border-line",
                )}
              >
                <span className="num text-xs text-ink-3">
                  #{o.n} · {o.task.repo} · {sim.tick - o.since}m
                </span>
                <span className="text-sm leading-5 text-ink">{o.task.title}</span>
              </a>
            )}
          />
          <ItemGroup
            level={3}
            title="Shipped"
            items={[...sim.shipped].reverse()}
            itemKey={(s) => s.n}
            className="px-3.5 py-3"
            item={(s) => (
              <span className="flex flex-col gap-0.5 py-1">
                <span className="num text-xs text-ink-3">
                  #{s.n} · {s.repo} · {s.by === "you" ? "by you" : "by policy"}
                </span>
                <span className="text-sm leading-5 text-ink-2">{s.title}</span>
              </span>
            )}
          />
        </Pane>
        <Pane label="The open pull request" className="flex flex-col">
          {stamp && !(wide && open) ? <div className="border-b border-line px-4 py-2.5">{stamp}</div> : null}
          {open ? (
            <PullRequest key={open.n} sim={sim} o={open} decide={decide} wide={wide} stamp={stamp} />
          ) : (
            <EmptyState
              className="m-6"
              title="Nothing to review"
              detail="Orders come here when their tests pass and no policy merges them on their own."
            />
          )}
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
  stamp: ReactNode;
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
          className="mx-auto max-w-[14rem]"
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
    <p className="text-sm text-ink-2">The builder left no notes: the change is small enough to read.</p>
  );
  const diff = <Diff path={change.path} oldText={change.old} newText={change.next} />;
  return (
    <article className="flex flex-col gap-4 px-4 py-4">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusLamp status="blocked" label="Needs you" />
          <Badge>{o.task.repo}</Badge>
          <Badge variant="outline">{o.task.kind}</Badge>
          <span className="num text-xs text-ink-3">
            #{o.n} · waiting {duration(sim.tick - o.since)} · {o.rework ? `sent back ${o.rework}×` : "first try"}
          </span>
        </div>
        <h3 className="text-lg leading-6 font-semibold text-ink">{o.task.title}</h3>
        <Pipeline stages={stagesFor(o, sim.tick)} size="sm" />
      </header>

      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => decide(o.n, "pass")}>
          Approve and merge
        </Button>
        <Button variant="secondary" onClick={() => setSending(true)}>
          Send back…
        </Button>
      </div>

      {wide ? (
        <div className="grid grid-cols-[minmax(0,1fr)_24rem] gap-5">
          <div className="min-w-0">{diff}</div>
          <aside aria-label="Evidence" className="flex flex-col gap-4 border-l border-line pl-5">
            {stamp}
            <h4 className="label text-ink-3">Checks</h4>
            {checks}
            <h4 className="label border-t border-line pt-4 text-ink-3">Notes</h4>
            {notes}
          </aside>
        </div>
      ) : (
        <Tabs>
          <TabList aria-label={`Pull request #${o.n}`}>
            <Tab id="change">Change</Tab>
            <Tab id="checks">Checks</Tab>
            <Tab id="notes">Notes</Tab>
          </TabList>
          <TabPanel id="change">{diff}</TabPanel>
          <TabPanel id="checks" className="flex flex-col gap-4">
            {checks}
          </TabPanel>
          <TabPanel id="notes">{notes}</TabPanel>
        </Tabs>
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
          <Textarea autosize rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </Dialog>
    </article>
  );
}
