<script lang="ts">
  // The install smoke page (scripts/install-smoke.mjs) for a fresh SvelteKit app, as an app would write it: it holds
  // the state and hands Kitbash components the data. Copied to src/routes, beside the installed src/kitbash folder.
  import { onMount } from "svelte";
  import { createChatState, upsertMessages } from "../kitbash/core/chat/chat-model";
  import { createChat } from "../kitbash/core/chat/chat-store";
  import { isoShed } from "../kitbash/core/iso/buildings";
  import { isoConveyor, isoFloor } from "../kitbash/core/iso/parts";
  import { isoStation } from "../kitbash/core/iso/station";
  import { moveCard, type BoardCard } from "../kitbash/core/ui/board";
  import Board from "../kitbash/svelte/Board.svelte";
  import Button from "../kitbash/svelte/Button.svelte";
  import Chat from "../kitbash/svelte/Chat.svelte";
  import { chatState } from "../kitbash/svelte/chat-state";
  import Critter from "../kitbash/svelte/Critter.svelte";
  import FactoryFloor from "../kitbash/svelte/FactoryFloor.svelte";
  import IsoScene from "../kitbash/svelte/IsoScene.svelte";
  import TrendChart from "../kitbash/svelte/TrendChart.svelte";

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

  let at = $state(1);
  let cards = $state<BoardCard[]>([
    { id: "WO-1", title: "Parse the manifest", status: "running", column: "doing" },
    { id: "WO-2", title: "Write the changelog", status: "queued", column: "todo" },
    { id: "WO-3", title: "Pin the fonts", status: "done", column: "done" },
  ]);
  const chat = createChat({
    initial: upsertMessages(createChatState(), [
      { messageId: "m1", from: "user", text: "Does it install?" },
      { messageId: "m2", from: "agent", text: "It **does**: three apps, built and served." },
    ]),
  });
  const live = chatState(chat);
  // the page says when it has hydrated, so the smoke test moves the crate only once Svelte is listening
  onMount(() => {
    document.documentElement.dataset.smoke = "hydrated";
  });
</script>

<main class="flex flex-col gap-6 p-6">
  <section data-smoke="critter"><Critter name="Smoke" status="running" label="Smoke, running" /></section>
  <section data-smoke="chart">
    <TrendChart
      label="Builds per hour"
      series={[{ id: "builds", label: "Builds", data: [3, 5, 4, 8, 6, 9] }]}
      xLabels={["09", "10", "11", "12", "13", "14"]}
    />
  </section>
  <section data-smoke="served">
    <FactoryFloor
      stations={[
        { id: "build", label: "Build", status: "running", variant: "press" },
        { id: "ship", label: "Ship", status: "idle", variant: "dock" },
      ]}
      items={[{ id: "WO-9", at: "build", status: "running" }]}
    />
  </section>
  <section data-smoke="floor">
    <FactoryFloor
      stations={[...STATIONS]}
      items={[{ id: "WO-1", at: ORDER[at % ORDER.length], status: "running" }]}
      highlight="WO-1"
      rovers={1}
    />
    <Button variant="secondary" onclick={() => (at += 1)}>Advance</Button>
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
      {cards}
      onMove={(id, column, before) => (cards = moveCard(cards, id, column, before))}
    />
  </section>
  <section data-smoke="chat" class="h-96">
    <Chat
      state={live.current}
      label="Smoke chat"
      onSubmit={(text) => {
        const turn = chat.startTurn([{ type: "text", text }]);
        chat.endTurn(turn, { kind: "stop", reason: "end_turn" });
      }}
    />
  </section>
</main>
