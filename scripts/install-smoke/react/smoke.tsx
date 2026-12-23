"use client";
// The interactive half of the install smoke page (scripts/install-smoke.mjs), as an app would write it: it holds the
// state, and hands Kitbash components the data. Copied beside the installed kitbash/ folder of a fresh Vite or Next
// app. In Next it is a client component because it holds state and builds scene parts, which carry functions.
import { useEffect, useMemo, useState } from "react";
import { createChatState, upsertMessages } from "./kitbash/core/chat/chat-model";
import { createChat } from "./kitbash/core/chat/chat-store";
import { isoShed } from "./kitbash/core/iso/buildings";
import { isoConveyor, isoFloor } from "./kitbash/core/iso/parts";
import { isoStation } from "./kitbash/core/iso/station";
import { moveCard, type BoardCard } from "./kitbash/core/ui/board";
import { Board } from "./kitbash/react/board";
import { Button } from "./kitbash/react/button";
import { Chat } from "./kitbash/react/chat";
import { FactoryFloor } from "./kitbash/react/factory-floor";
import { IsoScene } from "./kitbash/react/iso-scene";
import { useChat } from "./kitbash/react/use-chat";

const STATIONS = [
  { id: "intake", label: "Intake", status: "done", variant: "dock" },
  { id: "build", label: "Build", status: "running", variant: "press", load: 0.8 },
  { id: "test", label: "Test", status: "queued", variant: "scanner" },
  { id: "ship", label: "Ship", status: "idle", variant: "dock" },
] as const;
const ORDER = STATIONS.map((s) => s.id);

const COLUMNS = [
  { id: "todo", label: "To do" },
  { id: "doing", label: "Doing", limit: 2 },
  { id: "done", label: "Done" },
];
const CARDS: BoardCard[] = [
  { id: "WO-1", title: "Parse the manifest", status: "running", column: "doing" },
  { id: "WO-2", title: "Write the changelog", status: "queued", column: "todo" },
  { id: "WO-3", title: "Pin the fonts", status: "done", column: "done" },
];

export function Smoke() {
  const [at, setAt] = useState(1);
  const [cards, setCards] = useState(CARDS);
  const chat = useMemo(
    () =>
      createChat({
        initial: upsertMessages(createChatState(), [
          { messageId: "m1", from: "user", text: "Does it install?" },
          { messageId: "m2", from: "agent", text: "It **does**: three apps, built and served." },
        ]),
      }),
    [],
  );
  const state = useChat(chat);
  // the page says when it has hydrated, so the smoke test moves the crate only once React is listening
  useEffect(() => {
    document.documentElement.dataset.smoke = "hydrated";
  }, []);

  return (
    <>
      <section data-smoke="floor">
        <FactoryFloor
          stations={[...STATIONS]}
          items={[{ id: "WO-1", at: ORDER[at % ORDER.length], status: "running" }]}
          highlight="WO-1"
          rovers={1}
        />
        <Button variant="secondary" onClick={() => setAt((n) => n + 1)}>
          Advance
        </Button>
      </section>
      <section data-smoke="scene">
        <IsoScene
          extent={[9, 4, 2]}
          label="Smoke cell"
          parts={[
            isoFloor({ size: [9, 4] }),
            isoStation({ at: [0.5, 1, 0], variant: "press", status: "running" }),
            isoConveyor({ at: [2.5, 1.65, 0], length: 2, status: "running" }),
            isoShed({ at: [5, 0.5, 0], status: "running" }),
          ]}
        />
      </section>
      <section data-smoke="board">
        <Board
          label="Smoke board"
          columns={COLUMNS}
          cards={cards}
          onMove={(id, column, before) => setCards((c) => moveCard(c, id, column, before))}
        />
      </section>
      <section data-smoke="chat" className="h-96">
        <Chat
          state={state}
          label="Smoke chat"
          onSubmit={(text) => {
            const turn = chat.startTurn([{ type: "text", text }]);
            chat.endTurn(turn, { kind: "stop", reason: "end_turn" });
          }}
        />
      </section>
    </>
  );
}
