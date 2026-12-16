// Chat: the foreman, in Kitbash's own Chat component. Beside it, the crew it directs and what waits on the reader.
// A suggestion goes into the box (the app holds the draft), so Send stays the one primary button.
import { useState } from "react";
import { Chat, IdentityPlate, Pane, Panes, StatusLamp } from "@/react";
import { COMMANDS, TRY } from "../foreman";
import { agents, waitingOnYou } from "../sim";
import { href, type TabProps } from "./tab";

export function ChatTab({ sim, foreman, chat }: TabProps) {
  const [draft, setDraft] = useState("");
  const crew = agents(sim);
  const queue = waitingOnYou(sim);
  return (
    <>
      <h2 className="sr-only">Chat</h2>
      <Panes columns="minmax(0,1fr) 20rem">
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
        <Pane label="Around the chat" className="flex flex-col">
          <section className="flex flex-col gap-2 border-b border-line px-3.5 py-3">
            <h3 className="label text-ink-3">Try</h3>
            <ul className="flex flex-col gap-1">
              {TRY.map((t) => (
                <li key={t}>
                  <button
                    type="button"
                    onClick={() => setDraft(t)}
                    className="w-full border border-line bg-surface px-2.5 py-1.5 text-left text-sm leading-5 text-ink-2 outline-none hover:border-ink hover:text-ink focus-visible:focus-ring"
                  >
                    {t}
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-xs leading-5 text-ink-3">Fills the box; press Send. Type “/” for commands.</p>
          </section>
          <section className="flex flex-col gap-2 border-b border-line px-3.5 py-3">
            <h3 className="label text-ink-3">Waiting on you</h3>
            {queue.length ? (
              <ul className="flex flex-col gap-1.5">
                {queue.map((o) => (
                  <li key={o.n} className="flex items-baseline gap-2 text-sm leading-5">
                    <a href={href("review", o.n)} className="num shrink-0 text-ink underline underline-offset-2">
                      #{o.n}
                    </a>
                    <span className="min-w-0 truncate text-ink-2">{o.task.title}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-2">Nothing.</p>
            )}
          </section>
          <section className="flex flex-col gap-2 px-3.5 py-3">
            <h3 className="label text-ink-3">The crew</h3>
            <ul className="flex flex-col gap-2.5">
              {crew.map((a) => (
                <li key={a.name} className="flex items-start gap-2.5">
                  <IdentityPlate name={a.name} size="sm" active={a.status === "running"} />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <StatusLamp size="sm" status={a.status} label={a.name} className="num text-xs" />
                    <span className="truncate text-xs leading-4 text-ink-3">{a.task}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </Pane>
      </Panes>
    </>
  );
}
