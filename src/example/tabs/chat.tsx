// Chat: the foreman, in Kitbash's own Chat component, in a column narrow enough to read (44rem). Beside it, the crew
// it directs (the foreman's critter follows the chat while a turn runs) and the line itself, so an ask that files
// work shows up as a crate at the inbox. "Try" in the composer puts a suggestion into the box (the app holds the
// draft), so Send stays the one primary button.
import { useState } from "react";
import { chatActivity, critter, type ChatActivity } from "@/core";
import {
  AgentCard,
  Badge,
  Chat,
  EmptyState,
  FactoryFloor,
  LogStream,
  Menu,
  Pane,
  Panel,
  Panes,
  WorkOrderList,
} from "@/react";
import { COMMANDS, TRY } from "../foreman";
import { useWidth } from "../media";
import { crewPose, picked, selArg } from "../selection";
import {
  agents,
  duration,
  floorItems,
  lineStatus,
  stations,
  waitingOnYou,
  type Agent,
  type FactoryState,
} from "../sim";
import { href, type TabProps } from "./tab";

const COLUMNS = {
  "2xl": "20rem minmax(0,44rem) minmax(0,1fr)",
  xl: "20rem minmax(0,44rem) minmax(0,1fr)",
  lg: "20rem minmax(0,44rem) minmax(20rem,1fr)",
  sm: "20rem minmax(0,44rem) minmax(0,1fr)",
} as const;

const TRY_ITEMS = TRY.map((t, i) => ({ id: String(i), label: t }));

export function ChatTab({ sim, foreman, chat }: TabProps) {
  const [draft, setDraft] = useState("");
  const width = useWidth();
  const activity = chatActivity(chat);
  const crew = agents(sim);
  const three = width === "2xl";
  const floor = width === "2xl" || width === "xl";
  return (
    <>
      <h2 className="sr-only">Chat</h2>
      <Panes columns={COLUMNS[width]}>
        <Pane id="chat-crew" label="Crew" collapsed={!three}>
          {three ? (
            <div className="p-3">
              <Crew crew={crew} activity={activity} />
            </div>
          ) : null}
        </Pane>
        {/* stacked on a phone, the chat still needs room to read and type in */}
        <Pane label="Conversation" scroll={false} className="min-h-128 p-3">
          <Chat
            level={3}
            state={chat}
            label="Chat with the foreman"
            agent={{ name: "foreman" }}
            draft={draft}
            onDraftChange={setDraft}
            onSubmit={foreman.runner.send}
            onStop={foreman.runner.stop}
            onAnswer={foreman.store.answer}
            commands={COMMANDS}
            composerStart={
              // ghost and sm: it sits inside the composer's frame, beside the text, like the kit's own attach button
              <Menu
                side="top"
                variant="ghost"
                size="sm"
                label="Try"
                items={TRY_ITEMS}
                onSelect={(id) => setDraft(TRY[Number(id)])}
              />
            }
          />
        </Pane>
        <Pane label={floor ? "On the floor" : "Around the chat"} scroll={!three}>
          {three ? (
            <div className="flex h-full min-h-0 flex-col gap-3 p-3">
              <Floor sim={sim} />
              <Waiting sim={sim} />
              {/* the line's own log under it, so what the chat sets going can be read as well as seen */}
              <Panel level={3} title="What just happened" flush fill className="min-h-48 flex-1">
                <LogStream lines={sim.log.slice(-40)} live={lineStatus(sim) === "running"} className="h-full" />
              </Panel>
            </div>
          ) : (
            <div className="flex flex-col gap-3 p-3">
              {floor ? <Floor sim={sim} /> : null}
              <Waiting sim={sim} />
              <Crew crew={crew} activity={activity} columns />
            </div>
          )}
        </Pane>
      </Panes>
    </>
  );
}

/** The line, with the order the foreman filed last followed in signal: ask for work and watch it arrive. */
function Floor({ sim }: { sim: FactoryState }) {
  const filed =
    sim.lastFiled !== undefined && sim.orders.some((o) => o.n === sim.lastFiled) ? `#${sim.lastFiled}` : undefined;
  return (
    <Panel
      level={3}
      title="Line 1 · choose anything to inspect it"
      flush
      actions={filed ? <Badge tone="signal">following {filed}</Badge> : undefined}
    >
      {/* the drawing fills the width; past this one it would leave no room for the log */}
      <div className="mx-auto w-full max-w-3xl">
        <FactoryFloor
          fit
          title="LINE 1"
          stations={stations(sim)}
          items={floorItems(sim)}
          highlight={filed}
          onSelect={(id) => (location.hash = href("control-room", selArg(picked(id))))}
        />
      </div>
    </Panel>
  );
}

function Waiting({ sim }: { sim: FactoryState }) {
  const queue = waitingOnYou(sim);
  return (
    <Panel level={3} title="Waiting on you" flush>
      {queue.length ? (
        <WorkOrderList
          items={queue.map((o) => ({
            id: `#${o.n}`,
            title: o.task.title,
            status: "blocked",
            age: duration(sim.tick - o.since),
          }))}
          onSelect={(id) => (location.hash = href("review", id.slice(1)))}
        />
      ) : (
        <EmptyState title="Nothing waits on you" />
      )}
    </Panel>
  );
}

/** One card per agent. The foreman takes its status, pose and task from the chat while a turn runs. */
function Crew({ crew, activity, columns }: { crew: Agent[]; activity: ChatActivity; columns?: boolean }) {
  return (
    <Panel level={3} title="The crew">
      <ul className={columns ? "grid gap-3 md:grid-cols-2" : "flex flex-col gap-3"}>
        {crew.map((a) => {
          const chatting = a.name === "foreman" && activity.status === "running";
          const status = chatting ? activity.status : a.status;
          return (
            <li key={a.name}>
              <AgentCard
                name={a.name}
                role={a.role}
                status={status}
                task={chatting && activity.detail ? `Chat: ${activity.detail}` : a.task}
                progress={a.progress}
                figure={critter({ name: a.name, status, pose: crewPose(a, activity), frame: "plate" })}
              />
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
