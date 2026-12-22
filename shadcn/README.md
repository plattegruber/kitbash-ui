# Kitbash for shadcn/ui

Components for software factory UIs that shadcn/ui does not have, in shadcn/ui's own look. They read the theme
variables you already set (`--card`, `--border`, `--muted-foreground` …), so they match your app, light and dark. If
you like Kitbash's drafting-table style, one more file puts it on your whole app.

**This is a prototype.** React only. Checked with shadcn's `base-nova` style (a new app's default, on Base UI) and
`new-york-v4` (Radix). The addresses below work once this folder is on `main`.

## Add a component

```bash
npx shadcn@latest add https://raw.githubusercontent.com/plattegruber/kitbash-ui/main/shadcn/r/factory-floor.json
```

| Item             | What it is                                                                          |
| ---------------- | ----------------------------------------------------------------------------------- |
| `factory-floor`  | An isometric production line drawn from data: work rides the belts between stations |
| `critter`        | A small worker drawn from its name, posed by what it is doing                       |
| `run-tape`       | Recent runs, one bar each: height is duration, texture is the outcome               |
| `flow-ribbon`    | Where work survives from stage to stage, and where it falls out                     |
| `cycle-strip`    | How long each unit of work took, with p50, p95 and a limit                          |
| `task-graph`     | Tasks and what they wait for                                                        |
| `status-icon`    | Six states of work, each its own shape and colour                                   |
| `agent-chat`     | A whole session with a coding agent. Brings the four below                          |
| `agent-tool`     | One tool call: a row that opens to its output and diffs                             |
| `agent-plan`     | What the agent means to do                                                          |
| `agent-question` | A permission, a form or a page to open, answered exactly once                       |
| `agent-markdown` | Markdown an agent wrote, safe while it is still arriving                            |
| `look`           | Optional: the Kitbash style (below)                                                 |

Components land in `components/ui`, and the drawing and chat logic behind them in `lib/kitbash`.

```tsx
<FactoryFloor
  stations={[
    { id: "spec", label: "Spec", status: "done", variant: "arm" },
    { id: "build", label: "Build", status: "running", variant: "press" },
  ]}
  items={[{ id: "PR-214", at: "build", status: "running" }]}
/>

<Critter name="builder-04" status="running" pose="edit" />
```

State is always one of `idle`, `queued`, `running`, `blocked`, `failed` or `done`. Its colours are variables you can
set: `--status-queued`, `--status-running`, `--status-blocked` and `--status-done`; failed is your `--destructive`.

### Agent chat

shadcn/ui has the pieces of a chat (Message, Bubble, MessageScroller). `agent-chat` puts them together and adds what a
coding agent needs: tool calls, diffs, plans, permissions, forms. It draws a store: `createAcpChat()` speaks the
[Agent Client Protocol](https://agentclientprotocol.com), and `createChat()` with `upsertMessages()` takes messages
from your own backend.

```tsx
const state = useAgentChat(chat)

<AgentChat
  state={state}
  name="builder-04"
  onSend={(text) => link.send(text)}
  onStop={link.stop}
  onAnswer={chat.answer}
  className="h-[640px]"
/>
```

Give it a height; the transcript scrolls inside it. `demo/src/agent-sim.ts` connects one to a scripted agent.

## Add the look

```bash
npx shadcn@latest add https://raw.githubusercontent.com/plattegruber/kitbash-ui/main/shadcn/r/look.json
```

```ts
import "./index.css";
import "@/lib/kitbash/look.css";
```

It sets shadcn's theme variables to Kitbash's palette and restyles Button, Card, Badge, Input and the rest by their
`data-slot`, so the components you already have change with these. Nothing in your components is edited: delete the
import and the app is as it was. While it is on, its rules win over utility classes that set the same thing (a
`rounded-xl` on a Card, for one).

## Working on it

```
src/        what we write: ui/ (components), lib/ (the chart host), look/
items.mjs   what each item holds, and the variables and keyframes it brings
build.mjs   takes the drawing and chat logic from ../src/core, keeps what the items use, and renames Kitbash's tokens to
            shadcn's; stops if one is left over
r/          generated: the registry
demo/       a stock shadcn app holding the files as the CLI would install them. components/ui and lib/kitbash hold
            generated files; App.tsx, agent-sim.ts and stock.css are the demo's own
```

```bash
npm run shadcn
```

```bash
cd shadcn/demo && npm install && npm run dev
```

`npm test` fails when `r/` or the demo is behind the source.

The stock components in `demo/src/components/ui` are copied from [shadcn/ui](https://github.com/shadcn-ui/ui) (MIT).
