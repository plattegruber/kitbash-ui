# Kitbash

A UI library for engineers building software development factories: agent fleets, pipelines, work queues and
the control rooms around them.

- **2D components** — buttons, status lamps, pipelines, agent cards, work-order lists, log streams, meters, stamps.
- **Charts** — trend, sparkline, yield gauge, run tape, flow ribbon, cycle strip, load matrix. Hand-written SVG.
- **Project views** — a kanban board with WIP limits, a schedule timeline and a task dependency graph.
- **Agent chat** — a chat with a coding agent over the Agent Client Protocol: the transcript, tool calls, the plan,
  and the questions the agent asks (permissions, forms, pages to open), with the answers sent back.
- **Isometric kit** — line-drawn parts on a shared grid: stations, conveyors, crates, stacks, agents, rovers that
  drive a route, a gantry crane, buildings (hall, tank, tower), beacons, labels and pipes. Plus `FactoryFloor`,
  which draws a whole line from data.

## One core, thin shells

All drawing, geometry, logic, class recipes and prop types live in `src/core`, which is plain TypeScript with no
framework. `src/react` and `src/svelte` are thin shells that render what the core returns. The same component
names and props work in both, and the core can also emit an HTML/SVG string for servers or pages with no framework.

| Layer                    | What it is                                                    |
| ------------------------ | ------------------------------------------------------------- |
| `src/styles/kitbash.css` | Tokens, textures, motion. Tailwind v4. Light and dark themes. |
| `src/core`               | Framework-free. Depends only on `clsx` and `tailwind-merge`.  |
| `src/react`              | React 19. React Aria Components for tabs and tooltip.         |
| `src/svelte`             | Svelte 5 (runes). No extra dependencies.                      |

## Run the docs

```sh
npm install
npm run dev        # React showcase at /, Svelte showcase at /svelte.html, both on a simulated live line
npm run build      # typecheck (tsc + svelte-check) and production build
npm run check      # types, design-rule checker, unit, DOM and mounted-shell tests, formatting
npm run a11y       # axe-core in a real browser over every page, light and dark
npm run e2e        # the chat on both docs pages, driven in a real browser against a scripted agent
npm run registry:consumer  # installs a few registry items into an empty folder and compiles them there
```

`/factory.html` is **The Shed**, a demo of a personal software factory: one engineer's agents spec, build and
test changes to their side projects and wait for them to review. It is entirely simulated (`src/factory/sim.ts`),
but it answers: approve or send back a pull request, ask the foreman for something, change the policies.
`/setups.html` puts the chat with the foreman first: five setups (`src/setups/`) showing how different engineers
might talk to the same crew. Pocket is a phone chat, Terminal is slash commands in a tmux pane, Studio is chat
beside a live canvas, Crew is one thread that fans out to sub-agents, and Digest is a morning letter of decisions.
Each page drives a real Kitbash chat store from a canned script (`src/setups/engine.ts`).
`.github/workflows/pages.yml` publishes the setups to GitHub Pages as the front page, with The Shed at
`factory.html` and the docs at `docs.html`.

CI (`.github/workflows/ci.yml`) runs all of the above and fails if the generated registry or `llms.txt` is stale.

## Use it

Kitbash is source you own, not a package you pin. When you pull a newer copy, read [CHANGELOG.md](CHANGELOG.md)
first: its upgrade notes list what can change an app that already uses Kitbash. Install it with the
[shadcn CLI](https://ui.shadcn.com/docs/cli), one component at a time or all at once. Add the registry to your
`components.json`:

```json
{
  "registries": {
    "@kitbash": "https://raw.githubusercontent.com/plattegruber/kitbash-ui/main/r/{name}.json"
  }
}
```

```sh
npx shadcn@latest add @kitbash/react-board      # one component, plus the core files and theme it needs
npx shadcn@latest add @kitbash/svelte-timeline  # the same for Svelte
npx shadcn@latest add @kitbash/react            # everything for React (or @kitbash/svelte)
```

Items are named `react-<component>`, `svelte-<component>` and `core-<part>`; `registry.json` lists them all.
Files land in `kitbash/` inside your source folder and keep their layout (`kitbash/core`, `kitbash/react`,
`kitbash/svelte`, `kitbash/styles`). They import each other with relative paths, so you can move the folder.
Then import `kitbash/styles/fonts.css` and `kitbash/styles/kitbash.css` once, and edit anything: restyle a token in
the CSS, or open a component's core file and change its markup. `kitbash.css` tells Tailwind to scan the folder it is
in (`@source ".."`), so the components' class names are generated wherever the folder sits.

### From a checkout, in a Vite, Electron or Tauri app

To follow Kitbash as it changes instead of copying it, point your app at a checkout (a sibling folder or a git
submodule). This is what it takes, and all of it; it was tried in a fresh Vite app for each shell (types, build, and
the page in Chromium), not inside Electron or Tauri, whose renderers are Vite apps like it.

```ts
// vite.config.ts (React; for Svelte use svelte() and dedupe ["svelte"])
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@kitbash": fileURLToPath(new URL("../kitbash-ui/src", import.meta.url)) },
    // Kitbash's files import react from the checkout's own node_modules: without this the page has two Reacts and
    // the first hook fails ("Cannot read properties of null (reading 'useSyncExternalStore')")
    dedupe: ["react", "react-dom"],
  },
});
```

```css
/* your app's CSS, once */
@import "@kitbash/styles/fonts.css";
@import "@kitbash/styles/kitbash.css";
```

```jsonc
// tsconfig.json
{
  "compilerOptions": {
    "paths": {
      "@kitbash/*": ["../kitbash-ui/src/*"],
      // only when your @types/react is not the checkout's version: one copy of React's types for both
      "react": ["./node_modules/@types/react"],
      "react/*": ["./node_modules/@types/react/*"],
      "react-dom": ["./node_modules/@types/react-dom"],
      "react-dom/*": ["./node_modules/@types/react-dom/*"],
    },
  },
}
```

Then `import { Panel } from "@kitbash/react"` (or `@kitbash/svelte`), and `@kitbash/core` for the rest. Run `npm ci` in
the checkout once: its files find their own packages (`clsx`, `react-aria-components`, the fonts) there. Tailwind
then scans the whole checkout, docs included, so the CSS is larger than with registry items.

`createTheme()` holds the page's light or dark theme: it sets `data-theme` on the root element (all that Kitbash's
styles read), follows the system until the reader chooses, and keeps the choice under `storageKey`. Read it with
`useTheme(theme)` in React and `themeState(theme).current` in Svelte:

```tsx
export const theme = createTheme({ storageKey: "works.theme" }); // once, outside any component

const { theme: drawn } = useTheme(theme);
<Switch checked={drawn === "dark"} onChange={(on) => theme.set(on ? "dark" : "light")}>
  Night
</Switch>;
```

The examples below use this repo's own paths (`@/core`, `@/react`); in your project they are
`@/kitbash/core/...` and `@/kitbash/react/...`, or the `index.ts` barrels if you installed everything.

React:

```tsx
import "@/styles/kitbash.css";
import { isoFloor, isoStation, isoConveyor } from "@/core";
import { FactoryFloor, IsoScene, Panel, StatusLamp } from "@/react";

<Panel title="Line 1" actions={<StatusLamp status="running" />}>
  <FactoryFloor
    stations={[
      { id: "intake", label: "Intake", status: "done", variant: "dock", queue: 7 },
      { id: "build", label: "Build", status: "running", variant: "press", load: 0.83, agents: 2 },
      { id: "test", label: "Test", status: "failed", load: 0.71, queue: 3 },
      { id: "ship", label: "Ship", status: "idle", variant: "dock" },
    ]}
    rework={{ from: "test", to: "build", active: true }}
  />
</Panel>;
```

Svelte:

```svelte
<script lang="ts">
  import { isoFloor, isoStation, isoConveyor } from "@/core";
  import { IsoScene, Panel, StatusLamp } from "@/svelte";
</script>

<Panel title="Cell B">
  {#snippet actions()}<StatusLamp status="running" />{/snippet}
  <IsoScene
    extent={[8, 4, 2.4]}
    label="Build cell"
    parts={[
      isoFloor({ size: [8, 4] }),
      isoStation({ at: [1, 1, 0], variant: "press", status: "running" }),
      isoConveyor({ at: [3, 1.65, 0], length: 2.6 }),
      isoStation({ at: [5.6, 1, 0], status: "queued", load: 0.4 }),
    ]}
  />
</Panel>
```

No framework:

```ts
import { factoryFloor, isoScene, toHtml } from "@/core";
const svg = toHtml(isoScene(factoryFloor({ stations }), "floor-1"));
```

Set `data-theme="dark"` on `<html>` for the dark theme.

### Project views

A kanban `Board` (WIP limits, drag-and-drop, keyboard moves), a `Timeline` (schedule with dependencies) and a
`TaskGraph` (dependency graph). The board is controlled: it reports a move, you apply it.

```tsx
import { moveCard, type BoardCard } from "@/core";
import { Board } from "@/react";

const [cards, setCards] = useState<BoardCard[]>(initial);

<Board
  label="Work orders by stage"
  columns={[
    { id: "building", label: "Building", limit: 3 },
    { id: "review", label: "Review", limit: 2 },
  ]}
  cards={cards}
  onMove={(id, column, beforeId) => setCards((c) => moveCard(c, id, column, beforeId))}
/>;
```

Drag with a mouse, press and hold on a touch screen, or focus a card and press `Shift` + arrow keys. Leave out `onMove` for a read-only board.

### More floor parts

```ts
isoRover({
  route: [
    [1, 4, 0],
    [9, 4, 0],
  ],
  loop: "shuttle",
  status: "running",
  carrying: "info",
}); // drives a route
isoCrane({ at: [1, 4, 0], span: 4.5, status: "running", carrying: "info" }); // gantry; put belts or stacks under it
isoShed({ at: [1, 1, 0], status: "running", code: "H1" }); // a hall: lit glazing, smokes while running
isoTank({ at: [7, 1, 0], level: 0.6 }); // something that fills up
isoTower({ at: [5, 1, 0], status: "running", load: 0.8 }); // something that oversees; floors light with load
```

`<FactoryFloor rovers={1} />` adds a cart shuttling along the aisle. A rover's `route` needs at least one waypoint
(one means parked) and a pipe at least two points; fewer is an error that names the part.

### Tracked work items

Pass `items` and each one becomes a crate waiting on the belt into its station. Change an item's `at` and the
crate travels along the belt, into the machine and out the other side. `highlight` picks one out to follow.
A station shows up to four crates in a row; with more waiting, the last place becomes a pile marked `+N`, and
the highlighted crate always keeps a place in the row. `placeItems` is that rule as a pure function.

```tsx
<FactoryFloor
  stations={stations}
  items={[
    { id: "WO-1093", at: "build", status: "running" },
    { id: "WO-1094", at: "test", status: "queued" },
  ]}
  highlight="WO-1093"
/>
```

### Forms, overlays and tables

The plain parts of an app, in the same hand. All of them sit on native elements, so focus, Escape and form
submission behave the way the platform does.

```tsx
import { createToaster, nextSort, sortRows } from "@/core";
import { Checkbox, DataTable, Dialog, Field, Input, Menu, Select, Toaster } from "@/react";

const toaster = createToaster(); // one per app; push from anywhere

<Field label="Title" error={missing ? "A work order needs a title." : undefined}>
  <Input value={title} invalid={missing} onChange={(e) => setTitle(e.target.value)} />
</Field>
<Menu label="Order actions" items={[{ id: "retry", label: "Retry run" }, { id: "scrap", label: "Scrap", danger: true }]} onSelect={run} />
<Dialog open={open} onClose={() => setOpen(false)} title="Scrap WO-1093?" footer={<Button variant="danger">Scrap</Button>}>…</Dialog>
<DataTable label="Recent runs" columns={columns} rows={sortRows(rows, sort)} sort={sort} onSort={(c) => setSort(nextSort(sort, c))} onSelect={open} />
<Toaster toaster={toaster} /> {/* once, near the root */}
```

Sorting, like card moves, is reported rather than performed: the table tells you which header was pressed and
`sortRows` / `nextSort` are there if you want the default behaviour.

A `pending` button stays focusable and announces itself as busy, but ignores presses, including the form
submission a `type="submit"` button would cause. `disabled` is the native attribute and is yours alone.

### More form controls, content and layout

The rest of what an app's plain screens need, on the same rules. Every one is in both shells and on both docs pages
(sections Forms, Content and Layout).

- **Forms**: `Fieldset` (a group with one legend, hint and error), `Radio` / `RadioGroup`, `Choice` (a radio or
  checkbox drawn as a card with a description), `Segmented` (a few exclusive options in a row), `InputGroup` (an
  input with an icon, a prefix, a unit or a button inside its border), and `Textarea` with `autosize`.
- **Content**: `Icon` (25 drawn icons), `Callout` (a message in the status vocabulary, with actions), `Disclosure`
  (native `<details>`), `CodeBlock` with a copy button, `Diff`, `KeyValues`, `EmptyState`, `Divider`,
  `IdentityPlate`, and `Markdown`.
- **Layout**: `AppFrame` (a bar, an aside and a dock around one region that scrolls), `ScrollFollow` (a container that stays at its
  end while the reader is there, and leaves them alone when they scroll up), `Panel` with `footer`, `fill` and
  `scroll`, `Dialog` as a sheet (`side="right"` or `"bottom"`), and `Menu` that opens upwards and can tick items.

```tsx
<AppFrame bar={<Toolbar />} dock={<Composer />} scroll={false}>
  <ScrollFollow label="Transcript" onPinnedChange={setAtEnd}>
    <Markdown text={reply} live={stillArriving} />
  </ScrollFollow>
</AppFrame>
```

`Markdown` is for text you did not write, such as an agent's reply. Raw HTML in it is shown as text, links and
images go through an allowlist of URL schemes (`safeHref`, `safeImageSrc`), and every prefix of a reply draws, so it
can be rendered while it arrives: pass `live` and the text ends in a cursor. A text that only grew is not parsed
again from the start; blocks that were already complete keep their elements. It covers CommonMark's everyday
subset plus tables, task lists and strikethrough. There is no syntax highlighting, and no setext headings,
reference links or footnotes.

With `inline`, `Markdown` draws one line in a `span`, in the size and colour of what holds it: emphasis, code and
links only, block syntax as text, line ends as spaces. Use it for a title, an option's label or a table cell whose
words someone else wrote (`<Markdown inline text={decision.title} className="font-medium" />`).

**Opening links in an Electron or Tauri app.** Pass `onOpen` to `Markdown` and `ExternalLink` (and `Chat`): an
ordinary click then calls it with the target (`shell.openExternal`, Tauri's opener) and cancels the click, and a
new-tab click stays the browser's. Do not also catch link clicks at the document, or each click opens twice; if
you must have such a handler for links of your own, skip events that are already `defaultPrevented`.

A chat for agent sessions is built on these: see [Chat over ACP](#chat-over-acp).

### Decisions, commands, and more views than cells

- **A decision outside a chat** is a `ChatQuestion`: `decisionQuestion({ title, detail, options, other })` makes it,
  `answeredQuestion(question, answer)` settles it. An option with a `detail` (what choosing it leads to) makes every
  option a full-width row with its line under it; `recommended` marks one "Recommended" and makes it the primary
  button when the card is told it holds the view's (`primary`). `other` adds an answer in words, `{ type: "text",
text }`; a blank one is refused with a message under the box. ACP has no answer in words: an agent's question never
  offers one, and `acpAnswer` gives `null` for one.
- **Commands**: `Textarea`, `ChatComposer` and `Chat` take `commands` (`{ id, label, detail? }`) and `onCommand`.
  Typing "/" at the start or after a space lists them above the box; the arrow keys move, Enter or Tab takes one
  (the word becomes `/label `), Escape closes the list and keeps the text, and while it is open Enter does not send.
  The box keeps focus: it points at the list with `aria-activedescendant`. A text area cannot be a `combobox` nor
  take `aria-expanded`, so the list being open is said by `aria-controls` and a status line ("2 commands").
- **Segmented with `max`**: the options past it go into a last cell that is a native select ("More", then the rest),
  drawn chosen while the value is one of them; the radios keep their arrow keys and the select is the next stop.
  An option's `count` ("25") is drawn after its label in tabular figures with room for two digits, so a count that
  ticks does not move the cells.

```tsx
const [question, setQuestion] = useState(() =>
  decisionQuestion({ title: "Drop five deliveries?", options, other: { label: "Something else" } }),
);
<ChatQuestion question={question} primary onAnswer={(id, answer) => setQuestion((q) => answeredQuestion(q, answer))} />;
```

### Charts with nothing to show

Every chart accepts an empty array, and the number charts skip values that are not finite. An empty chart is a
dotted baseline with "No data yet" and a label that says so; an unknown `YieldGauge` value shows a dash.
`quantile(values, 0.5)` is the same interpolation `CycleStrip` uses, so a headline figure can match the chart.

### Restyling

You own the files, so anything can be edited. Short of that: every component takes `className` / `class`
(merged last, so yours wins), and inner elements carry `data-part` hooks:

```tsx
<AgentCard className="[&_[data-part=name]]:text-base" … />
<Panel level={2} title="…" /> // heading level fits your page outline
```

### Your states, in six words

Every part speaks the same six statuses, so a lamp, a card, a station and a chart all agree. Map your own states
onto them at the edge of your app by what the reader must do, and keep your own words in `label`, which a lamp
shows, or reads out when its label is hidden:

| Your state                           | Status    | Why                                                                   |
| ------------------------------------ | --------- | --------------------------------------------------------------------- |
| needs you, awaiting approval         | `blocked` | it cannot go on until something outside it happens: here, the reader  |
| waiting on another job, rate-limited | `blocked` | the same, and the label says what it waits for (`"Waiting on WO-12"`) |
| in review, scheduled                 | `queued`  | it will go on by itself                                               |
| broken, stalled with an error        | `failed`  | something went wrong that someone must look at                        |
| merged, shipped                      | `done`    |                                                                       |

`blocked` covers "waiting on you" and "waiting on something else", and the label tells them apart. If your readers
must tell them apart at a glance, put the ones waiting on them in a place of their own (a queue of
`AttentionCard`s) rather than adding a seventh status: the colour would mean two things and the queue already says
"yours".

A queue still holds one primary button. Give it to the card the reader should act on first, and draw the others'
leading actions as secondary; when the first is done, the next one takes it:

```tsx
const lead = attentionPrimary(queue); // the first card waiting on its owner, or -1
queue.map((item, i) => (
  <AttentionCard
    key={item.id}
    status={item.status}
    title={item.title}
    primary={i === lead}
    actions={(variant) => (
      <Button variant={variant} onClick={() => approve(item)}>
        Approve
      </Button>
    )}
  />
));
```

When no card waits on the reader (`-1`), none is primary and the view's own action keeps it.

### A toast or a callout

- A **toast** (`createToaster()`, `<Toaster>`) reports the result of something the reader just did and needs nothing
  more from them: "Retried WO-1093", "Saved". It goes by itself after five seconds; a failed one stays until
  dismissed. Nothing on the page should depend on it being read.
- A **callout** (`<Callout>`) is a state of the page that lasts: a failure with a way out ("Retry"), a warning, a
  decision to make. It sits next to what it is about and stays until that changes or the reader dismisses it.
  Without a `status` it is a notice, which is not a state: "GitHub's hourly limit is used up, this is the last
  known state".

When an action fails, use both only if the reader may have moved on: the toast says it failed, the callout at the
place says what to do.

## Chat over ACP

A chat for one session with a coding agent that speaks the Agent Client Protocol (ACP, protocol version 1): what
the agent streams (text, thinking, tool calls with their diffs and output, a plan, usage) and the questions it stops
to ask. Both docs pages have a Chat section in which a scripted agent plays one session, and the demo app
(`/app.html`) has it as a view. The script, `src/docs/chat-sim.json`, is made of the protocol's own messages.

| Where                                                                  | What                                                                                                                                                                            |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/core/chat/chat-model.ts`, `chat-store.ts`                         | The state of a chat as plain JSON and the pure updates to it. `createChat()` holds one and tells its subscribers.                                                               |
| `src/core/chat/acp.ts`, `acp-chat.ts`                                  | The protocol edge. `createAcpChat()` is a store whose methods are the handlers an ACP client registers; `connectAcpChat()` sends what the reader does. Neither imports the SDK. |
| the other files of `src/core/chat/`, `ui/schema-form.ts`               | The views and their DOM controllers: transcript, question card, plan, composer, and a JSON Schema's properties as native form fields.                                           |
| `Chat`                                                                 | Both shells: the whole chat in one panel. It fills the height its parent gives it.                                                                                              |
| `ChatThread`, `ChatQuestion`, `ChatPlan`, `ChatComposer`, `SchemaForm` | The pieces, for a layout of your own.                                                                                                                                           |
| `useChat(store)` in React, `chatState(store)` in Svelte                | The store's state for rendering, at most once per animation frame.                                                                                                              |

### Wiring

The SDK is yours to install (`@agentclientprotocol/sdk`, with `zod` as its peer); nothing in Kitbash imports it. This
is the wiring that `tests/acp-sdk.test.ts` runs with the SDK at both ends. The two snippets below are compiled as
written and run, mounted in both shells, against an agent built with the SDK (`tests/shells-acp-sdk.test.tsx`):

```ts
import { client, PROTOCOL_VERSION, type InitializeResponse, type Stream } from "@agentclientprotocol/sdk";
import { acpClientCapabilities, connectAcpChat, createAcpChat } from "@/core";

/** `stream` is your transport to the agent: a pair of web streams of parsed JSON-RPC messages. */
export async function agentSession(stream: Stream, cwd: string) {
  const chat = createAcpChat();
  const connection = client({ name: "my-app" })
    .onNotification("session/update", chat.sessionUpdate)
    .onRequest("session/request_permission", chat.requestPermission)
    .onRequest("elicitation/create", chat.elicit)
    .onNotification("elicitation/complete", chat.elicitationComplete)
    .connect(stream);
  // when the connection goes, the chat is told: open questions are withdrawn and a running turn fails
  void connection.closed.then(() => chat.close());

  const init = await connection.agent.request<InitializeResponse>("initialize", {
    protocolVersion: PROTOCOL_VERSION,
    clientCapabilities: acpClientCapabilities(),
  });
  chat.start(await connection.agent.request("session/new", { cwd, mcpServers: [] }), init);
  return { chat, link: connectAcpChat(chat, connection.agent) };
}
```

`request<InitializeResponse>` names the response because the SDK's typed overload of `request` is only chosen when
the params are written out as a literal; with `clientCapabilities` coming from a function, the call falls to the
untyped overload and `init` would be `unknown` (`tests/acp-types.test.ts` pins this, and fails when it stops being
true).

The component around it holds no chat of its own:

```tsx
import type { AcpChat, AcpChatLink } from "@/core";
import { Chat, useChat } from "@/react";

/** `chat` and `link` are what `agentSession()` gave: one store for each session. */
export function AgentChat({ chat, link }: { chat: AcpChat; link: AcpChatLink }) {
  const state = useChat(chat);
  return (
    <div className="h-[40rem]">
      <Chat
        key={chat.sessionId()}
        state={state}
        label="Chat with the build agent"
        onSubmit={link.send}
        onStop={link.stop}
        onAnswer={chat.answer}
        onOptionChange={link.setOption}
      />
    </div>
  );
}
```

In Svelte the state is `chatState(chat).current` and the key is a `{#key chat}` block; the Chat section of
`/svelte.html` shows that file.

### How a question reaches the reader, and the agent its answer

The agent asks with a request and waits. `chat.requestPermission` and `chat.elicit` return a promise, and the SDK
sends what it resolves with as the response. The store opens a question, the transcript draws it as a card, and the
card's buttons call `onAnswer(questionId, answer)`, which you hand to `chat.answer`. A question ends exactly once:

| What happens                                            | `session/request_permission` is answered         | `elicitation/create` is answered |
| ------------------------------------------------------- | ------------------------------------------------ | -------------------------------- |
| The reader picks an option, a rejecting one included    | `{ outcome: { outcome: "selected", optionId } }` |                                  |
| The reader sends the form                               |                                                  | `{ action: "accept", content }`  |
| The reader opens the page of a URL question             |                                                  | `{ action: "accept" }`           |
| The reader presses Skip or Not now                      |                                                  | `{ action: "decline" }`          |
| Stop, or the turn ends cancelled or with an error       | `{ outcome: { outcome: "cancelled" } }`          | `{ action: "cancel" }`           |
| The agent cancels its request, or the connection closes | `{ outcome: { outcome: "cancelled" } }`          | `{ action: "cancel" }`           |

- **Stop** (`link.stop()`) cancels every open permission and the other questions of the turn, and sends
  `session/cancel`. An elicitation that names no session is not part of a turn: Stop and the end of a turn leave it
  open.
- **A form** is drawn from `requestedSchema` with native controls. Values are read back in the schema's types (a
  number is a number, a multi-select an array) and a field left empty is left out. Sent with a mistake, nothing goes
  to the agent: each mistake is shown under its field and focus moves to the first one.
- **Claude's AskUserQuestion** arrives as a form with `question_0`, `question_0_custom`, and so on. A plain
  string property named `<key>_custom` straight after a choice `<key>` is drawn as that choice's "Other" and sent
  back under its own key, unless either is required. `createAcpChat({ conventions: { otherField: false } })` turns
  that off.
- **A URL question** shows the address and its host. "Open" opens it (`onOpen`, else `window.open`) and only then
  answers `accept`; the card then waits, without counting as a question on the reader, until the agent sends
  `elicitation/complete`. That notification says the page is finished, not that it worked.
- **A press that is an accident is dropped**: the second click of a double click, a held key, and anything within
  400 ms of a question appearing or ending, so an answer meant for one question is not given to the next.
- While a question waits, the header reads "Needs you", a row above the composer names the oldest one and takes the
  reader to it, and that question holds the view's one primary button (a permission whose first option rejects or
  is remembered has none). With none waiting, Send is primary while the chat is idle; while the agent works the
  button is Stop, which is not a primary action.

### What your app must do

- Give each session its own `<Chat>`: a `key` in React, a `{#key}` block in Svelte. What a chat holds itself (the
  draft, a half-filled form, where the reader is) is then not carried into the next session.
- Give `label` a value that is unique among the chats on the page. It names the transcript for assistive
  technology and is the title until the session has one.
- `draft` with `onDraftChange` is the composer's text, held by your app: the box shows it, so a transcript can be
  written into it (the caret stays where the reader had it), and every change comes back. `draft` alone is only the
  text the box starts with. In Svelte, `bind:draft` does the same.
- Pass `onOptionChange` if the reader may change mode or model: without it the header has no menus.
- A store of your own in place of `createChat()` needs `get()` and `subscribe()`, and `get()` must return the same
  object until something changes.
- `SchemaForm` used on its own goes inside your `<form novalidate>`: read it with `readSchemaForm(form, fields)`
  and pass the `errors` back in. A question's own form already has `novalidate`. The `name` of a control is never
  the agent's key alone (it is prefixed, so a key such as `parentNode` or `remove` cannot stand in for a member of
  the form): find a control by `data-field`, the field's number, not by name.
- `ChatThread` used on its own announces nothing to a screen reader; the live regions are in `Chat`.
- An agent's Markdown may name an image at any `http(s)` address, and the chat draws it: the browser then requests
  that address. If the agent reads text you do not trust, limit `img-src` with a content security policy.
- In a webview, pass `onOpen` and `onCopy` (see [Running in Tauri](#running-in-tauri)).

### What is not covered

- @-mentions. (The commands an agent advertises are listed when the reader types "/": `Chat` offers
  `chatCommands(state)` unless you pass `commands` of your own, and `commands={[]}` turns the list off.) An
  attachments UI (`link.send(text, attachments)` takes them; there is no picker), and audio.
- Terminal output as it streams and a subagent's own session: a tool call that has either shows a labelled
  placeholder.
- Paging through `session/load`. A replay into an empty store is handled; paging is not.
- Plans whose entries have ids (the plan is replaced whole each time), compaction, and queueing a second prompt
  while a turn runs (the text stays in the composer until the turn ends).
- The v2 draft of the protocol, and syntax highlighting in code and diffs.
- What the agent may send only to a client that asks for it: `plan_update` and `plan_removed`, compaction,
  subagent sessions and inter-session messages (`acpClientCapabilities()` advertises none of them, and an agent that
  sends one anyway is ignored, the state unchanged), and `fs/*` and `terminal/*` requests (not advertised, and the
  wiring above registers no handler, so the SDK answers that the method is not found).
- Known and left as they are: pressing Stop on several separate occasions sends `session/cancel` each time; the
  composer replaces an `aria-describedby` you pass with its own hint; a single choice with "Other" cannot send
  both an option and a note; while the reader types, the browser's own `maxlength` counts UTF-16 units, so an emoji
  counts as two there (the check made on sending counts code points); a page the browser refused to open cannot be
  told from one it opened. Under touch the buttons that answer, Show, Latest, Send and Stop are
  44 px tall; the header menus, the rows that open a tool or the plan, and copy buttons are smaller.
- Never run: a real agent process (in CI or by hand; the agent at the other end of every test is scripted, with
  the SDK or without), Tauri, Safari, Firefox, Windows, and a screen reader.

### A chat without ACP

An app that is handed whole messages (it polls its backend for the tail of a session, say) needs no protocol edge.
`upsertMessage(state, { messageId, from, text })` adds a message, or replaces the one with that `messageId` where it
stands (text that grew, or was edited); `from` is `user`, `agent` or `thought`, and `parts` may stand in for `text`.
`upsertMessages(state, list)` does that for each message of a list, keeps what is missing from it (a list that is only
the last page slides), and gives back the same state when nothing changed. One message at a time or the whole list
at once, the state is the same.

```ts
import { createChat, upsertMessages, type ChatMessageInput } from "@/core";

const chat = createChat();
let turn: number | undefined;

/** Each poll: the session's messages (or the last page of them) as { messageId, from, text }, and whether it still works. */
export function onPoll(messages: ChatMessageInput[], working: boolean) {
  chat.update((state) => upsertMessages(state, messages));
  if (turn !== undefined && !working) {
    chat.endTurn(turn, { kind: "stop", reason: "end_turn" });
    turn = undefined;
  }
}

/** The reader sent: show it now, and wait for the reply. */
export function send(text: string) {
  turn = chat.startTurn([{ type: "text", text }]);
  void postToBackend(text);
}
```

- `startTurn` shows the reader's words at once, and the chat reads "Working" until `endTurn`, which is also what
  says "Agent finished." and the first sentence of the reply aloud: a message that arrives outside a turn is shown
  but not announced. When the poll brings the reader's message back with the same parts, it confirms the copy already
  shown (which takes the `messageId`) instead of adding it again.
- While a turn runs, the agent's message written last is drawn as text still arriving, as streamed text is.
- `Chat` needs only `state`, `label` and `onSubmit`. Without `onStop` there is no Stop: while a turn runs the button
  reads Send, is `aria-disabled` and secondary, and the draft stays in the box until the turn ends. `onAnswer` is
  only needed where something asks (`chat.ask`).

The composer takes the app's own things: `composerStart` and `composerEnd` on `Chat` (`start` and `end` on
`ChatComposer`) go inside its frame, before and after the text, and `composerHint` (`hint`) replaces the line under
the box while the app owns the state. That line is the box's description and not a live region, so a clock in it
does not chatter; a state that must be heard needs its own signal (a toggle's `aria-pressed`). Where the addons
leave the text too little room, the text takes a line of its own. `Icon` has `mic`; the microphone is the app's,
and Kitbash records nothing. The Plain chat section of both docs pages has a context chip and a Dictate button that
toggles a simulated recording, with a `StatusLamp` while it records.

```tsx
<Chat
  state={useChat(chat)}
  label="Chat about a work order"
  onSubmit={send}
  composerStart={<ContextChip />}
  composerEnd={<DictateButton />}
  composerHint={recording ? `Recording · ${time}. Press Dictate again to finish.` : undefined}
/>
```

In Svelte `composerStart` and `composerEnd` are snippets. To put a transcript into the box, hold the draft: `draft`
with `onDraftChange` (Svelte: `bind:draft`), and write the transcript into it when dictation stops; a reader who
is typing keeps the caret where it was. Not covered: messages are never removed. A change to how the reader's own words begin reads as another transcript
(`chatContinues`): the thread is drawn anew, and what was opened or half-filled in it is let go.

## Running in Tauri

**None of this section has been run.** This repository has no Tauri project and no test for one. What it says about
the SDK and the Claude adapter was read in their packages; what it says about Tauri itself is from memory of its
documentation and was not verified.

What was checked in the packages: the SDK's stable entry imports no `node:` module and needs `MessageChannel`, so
it runs in a webview; `zod` is a required peer; a `Stream` is a pair of web streams of parsed messages; the default
limit for one message is 32 MB. The Claude adapter needs Node 22 or later when run from npm, or ships as standalone
executables of two files that must sit together, and needs a Claude login.

There are two places to put the connection:

1. **In the webview** (quickest to start). Spawn the agent with the shell plugin, build the `Stream` yourself (each
   line of stdout is `JSON.parse`d and enqueued; each outgoing message is written as `JSON.stringify(message)` and a
   newline) and pass it to `agentSession(stream, cwd)` above.
2. **In Rust** (recommended). The connection is owned by the backend and messages are forwarded over a channel; the
   webview has no SDK. Feed the store with what arrives (`chat.sessionUpdate(params)`,
   `chat.requestPermission({ params, requestId })`, `chat.elicit({ params, requestId })`) and send what the
   promises resolve with back through `invoke`. This survives a reload of the webview and keeps the permission to
   spawn out of the page.

Whichever you choose:

- **Capabilities.** Grant spawn with a scope that names only the agent, writing to its stdin, and kill; and the
  opener for URLs.
- **Process lifetime.** Kill the agent when the window closes. A child owned by the webview is orphaned by a reload,
  and its open questions are lost.
- **Finding the agent.** A GUI app does not inherit the shell's `PATH`, so `npx` is unreliable. Prefer the
  standalone executable: ship both of its files, or set `CLAUDE_CODE_EXECUTABLE`.
- **Content security policy.** With `img-src 'self' data:` the images an agent sends as content still show (they
  are `data:` URLs); an image its Markdown names at an `http(s)` address is then not requested and shows as broken.
- **Links and the clipboard.** Pass `onOpen` (links and a question's page go to your opener instead of
  `window.open`) and `onCopy` (your clipboard instead of the page's). If `onOpen` throws or rejects, the page
  counts as not opened and the agent is not told `accept`.
- **A reload.** `ChatState` is plain JSON. To come back after a reload, either keep it and start the store with
  `createAcpChat({ initial: saved })` and `session/resume` (questions that were open come back cancelled: nobody is
  waiting for their answer any more), or start empty and `session/load`; not both, or the history is there twice.

## What is checked, and what is not

- **Checked by tests** (`npm test`): the pure logic (card moves and drop targets, table sorting, toasts, formatting,
  quantiles, the scene's draw order, rover banding, where tracked crates sit); every chart with empty, single-point
  and non-finite data; the DOM controllers (menu and board keyboard behaviour, drag cleanup); the colour tokens'
  contrast in both themes; the rule checker and registry generator themselves; and a small set of **mounted React
  and Svelte components** (a pending submit button, checkbox and switch inside a form, tabs with disabled and
  removed tabs, tooltip descriptions, element keys). For the chat: the state model and store; the ACP edge, against
  messages written out by hand and against the real SDK at both ends (`tests/acp-sdk.test.ts`); the schema form;
  the views and their DOM controllers; both shells mounted through a whole session; both shells mounted and wired as
  in this README to an agent built with the real SDK, the reader acting through the page and the agent's side
  compared (`tests/shells-acp-sdk.test.tsx`); and the scripted agent of the docs, every message of which is put
  through the SDK's own validators.
- **Checked by a script** (`npm run rules`): no raw colours outside `kitbash.css`, no palette classes, no
  string-built class names, no blur or pills, no framework imports in the core, no barrel or alias imports in
  library files, no one-shot transition or animation longer than 700 ms (loops that show work are exempt).
- **Checked by compiling** (`npm run registry:consumer`): fifteen registry items are resolved through their
  `registryDependencies` into an empty folder and type-checked there, so a missing dependency fails the build.
  This does not run the shadcn CLI itself.
- **Checked in a browser** (`npm run a11y`): axe-core, WCAG 2.1 A and AA plus best practices, on the docs pages, the demo app, The Shed and the five setups, in
  both themes, with the menu, dialog, both sheets and a toast open, and the chat in four states (a form with its
  mistakes shown, a permission waiting, the Mode menu open, the session ended). Contrast is judged twice (as drawn,
  and with decorative pseudo-elements removed so more text can be measured) and failures from either pass count.
  About a sixth of text nodes still cannot be judged automatically.
- **Checked end to end** (`npm run e2e`): the Chat section of both docs pages in Chromium, driven by keys, clicks,
  double clicks, taps and the wheel against the scripted agent, with what the agent received compared exactly. The
  session plays to its end; a permission is answered with the keyboard alone; a real double click on Allow answers
  once, a press on the next question in the moment after is dropped, and a double click on Stop does not send a draft;
  a form sent empty shows its mistake, sends nothing and moves focus, and the corrected form arrives as filled in; a
  page question opens its page and waits for the agent; Stop with a permission open cancels it; a question the agent
  takes back ends as withdrawn; Enter sends and Shift+Enter adds a line, and on an emulated 390 px touch screen Enter
  adds a line and the button sends; the transcript follows its end, lets go when the reader scrolls up and comes back
  with Latest; after the last answer the agent's next words are in view, also on that touch screen, where the buttons
  that answer (a form's and a permission's), Show, Latest, Send and Stop are at least 44 px tall; a form whose keys
  are `parentNode`, `setAttribute`, `remove`, `querySelectorAll` and `""` is filled and sent; long unbroken labels do
  not make a 390 px page scroll sideways; there is never more than one primary button in the chat; the console stays
  clean; and in a session of 1,200 rows Svelte's script time for one streamed piece stays within four times React's.
- **Not checked**: the chat has never been run against a real agent process or inside Tauri (see
  [Chat over ACP](#chat-over-acp)); nobody has used this with a screen reader yet; touch dragging has only been run in an emulated
  phone; native drag-and-drop is exercised by hand in Chromium, not in CI; nothing has been run in Safari, Firefox
  or on Windows.

## Opinions

1. **Motion means compute.** Only things that are working move.
2. **Texture carries meaning.** Hatch = in progress, cross-hatch = scrap, dots = waiting.
3. **One loud colour.** Signal orange is for what is moving now.
4. **Drawn, not floated.** Hairlines and hard offsets; no blur, no glass.
5. **One vocabulary.** Six statuses, the same prop everywhere, in 2D and isometric.

## Built to be composed by coding agents

- `AGENTS.md` — the rules and the layering, stated once.
- `llms.txt` — every core function and prop type, generated from the source.
- `registry.json` — theme, core and each shell as copyable items, generated (`npm run registry`).

## Porting to another framework

A shell needs three things: a renderer for `VNode` (about 30 lines), a `Chart` host that measures width and
tracks the pointer, and markup for the handful of components that take children or events (button, badge, panel,
stat, switch, tabs, tooltip, log stream, the form controls and dialog). Everything else is
`render(coreFunction(props))`.

## License

MIT
