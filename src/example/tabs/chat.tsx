// Chat: the foreman, in Kitbash's own Chat component, in a column narrow enough to read (44rem). Beside it, the crew
// it directs (the foreman's critter follows the chat while a turn runs) and the line itself, so an ask that files
// work shows up as a crate at the inbox. A suggestion goes into the box (the app holds the draft), so Send stays the
// one primary button.
import { useState } from "react";
import { chatActivity, type ChatActivity } from "@/core";
import { Chat, Critter, FactoryFloor, LogStream, Pane, Panes, StatusLamp } from "@/react";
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
  "2xl": "19rem minmax(0,44rem) minmax(0,1fr)",
  xl: "19rem minmax(0,44rem) minmax(0,1fr)",
  lg: "19rem minmax(0,44rem) minmax(20rem,1fr)",
  sm: "19rem minmax(0,44rem) minmax(0,1fr)",
} as const;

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
        <Pane id="chat-crew" label="Crew" collapsed={!three} className="flex flex-col">
          <CrewList crew={crew} activity={activity} big />
          <Waiting sim={sim} />
          <Try onPick={setDraft} />
        </Pane>
        <Pane label="Conversation" scroll={false} className="min-h-[32rem]">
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
          />
        </Pane>
        <Pane label={floor ? "On the floor" : "Around the chat"} scroll={!three} className="flex flex-col">
          {floor ? <Floor sim={sim} unit={three ? 30 : 26} /> : null}
          {three ? (
            // the line's own log under it, so what the chat sets going can be read as well as seen
            <section aria-label="What just happened" className="flex min-h-48 flex-1 flex-col">
              <h3 className="label flex items-center gap-2 border-b border-line bg-surface px-3.5 py-2 text-ink-3">
                <span className="text-ink">What just happened</span>
                <span>· the line, live</span>
              </h3>
              <LogStream lines={sim.log.slice(-40)} live={lineStatus(sim) === "running"} className="min-h-0 flex-1" />
            </section>
          ) : (
            <>
              <div className={floor ? "grid grid-cols-2 border-b border-line" : "flex flex-col"}>
                <Try onPick={setDraft} />
                <Waiting sim={sim} />
              </div>
              <section className="flex flex-col gap-2 px-3.5 py-3">
                <h3 className="label text-ink-3">The crew</h3>
                <CrewList crew={crew} activity={activity} compact={floor} />
              </section>
            </>
          )}
        </Pane>
      </Panes>
    </>
  );
}

/** The line, with the order the foreman filed last followed in signal: ask for work and watch it arrive. */
function Floor({ sim, unit }: { sim: FactoryState; unit: number }) {
  const filed =
    sim.lastFiled !== undefined && sim.orders.some((o) => o.n === sim.lastFiled) ? `#${sim.lastFiled}` : undefined;
  return (
    <section aria-label="The line" className="tx-grid flex flex-col border-b border-line text-ink">
      <p className="label flex items-center gap-2 border-b border-line bg-surface px-3.5 py-2 text-ink-3">
        <span className="text-ink">Line 1</span>
        <span>· select anything to open it in the control room</span>
        {filed ? <span className="num ml-auto text-signal-ink">following {filed}</span> : null}
      </p>
      <div className="flex justify-center px-2 py-1">
        <FactoryFloor
          fit
          unit={unit}
          rovers={0}
          title="LINE 1"
          stations={stations(sim)}
          items={floorItems(sim)}
          highlight={filed}
          onSelect={(id) => (location.hash = href("control-room", selArg(picked(id))))}
          className="w-full max-w-[64rem]"
        />
      </div>
    </section>
  );
}

function Try({ onPick }: { onPick: (text: string) => void }) {
  return (
    <section className="flex flex-col gap-2 border-line px-3.5 py-3 max-xl:border-b xl:border-r 2xl:border-r-0 2xl:border-b">
      <h3 className="label text-ink-3">Try</h3>
      <ul className="flex flex-col gap-1">
        {TRY.map((t) => (
          <li key={t}>
            <button
              type="button"
              onClick={() => onPick(t)}
              className="w-full border border-line bg-surface px-2.5 py-1.5 text-left text-sm leading-5 text-ink-2 outline-none hover:border-ink hover:text-ink focus-visible:focus-ring"
            >
              {t}
            </button>
          </li>
        ))}
      </ul>
      <p className="text-xs leading-5 text-ink-3">Fills the box; press Send. Type “/” for commands.</p>
    </section>
  );
}

function Waiting({ sim }: { sim: FactoryState }) {
  const queue = waitingOnYou(sim);
  return (
    <section className="flex flex-col gap-2 border-b border-line px-3.5 py-3 xl:border-b-0 2xl:border-b">
      <h3 className="label text-ink-3">Waiting on you</h3>
      {queue.length ? (
        <ul className="flex flex-col gap-1.5">
          {queue.map((o) => (
            <li key={o.n} className="flex items-baseline gap-2 text-sm leading-5">
              <a href={href("review", o.n)} className="num shrink-0 text-ink underline underline-offset-2">
                #{o.n}
              </a>
              <span className="min-w-0 truncate text-ink-2">{o.task.title}</span>
              <span className="num ml-auto shrink-0 text-xs text-ink-3">{duration(sim.tick - o.since)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-2">Nothing.</p>
      )}
    </section>
  );
}

/** One row per agent. The foreman takes its status, pose and task from the chat while a turn runs. */
function CrewList({
  crew,
  activity,
  compact,
  big,
}: {
  crew: Agent[];
  activity: ChatActivity;
  compact?: boolean;
  /** The larger critter, in its own pane. */
  big?: boolean;
}) {
  return (
    <ul className={compact ? "grid grid-cols-2 gap-x-4 gap-y-2.5" : "flex flex-col"}>
      {crew.map((a) => {
        const chatting = a.name === "foreman" && activity.status === "running";
        const status = chatting ? activity.status : a.status;
        const task = chatting && activity.detail ? `Chat: ${activity.detail}` : a.task;
        return (
          <li
            key={a.name}
            className={
              compact
                ? "flex min-w-0 items-start gap-2.5"
                : "flex min-w-0 items-start gap-2.5 border-b border-line px-3.5 py-2.5"
            }
          >
            <Critter size={big ? "lg" : "md"} name={a.name} status={status} pose={crewPose(a, activity)} />
            <span className="flex min-w-0 flex-col gap-0.5">
              <StatusLamp size="sm" status={status} label={a.name} className="num text-xs" />
              <span className="line-clamp-2 text-xs leading-4 text-ink-3">{task}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
