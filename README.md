# kitbash-ui

**2D and isometric 3D UI primitives for software development factories.**
Built for agent fleets, pipelines, work queues, and the control rooms around them. Source you own, not a package you
pin.

[Live example](https://plattegruber.github.io/kitbash-ui/) ·
[**Build your first factory**](./docs/first-factory.md) ·
[Its own CI, live](https://plattegruber.github.io/kitbash-ui/live.html) ·
[Component docs (React)](https://plattegruber.github.io/kitbash-ui/docs.html) ·
[(Svelte)](https://plattegruber.github.io/kitbash-ui/svelte.html) · [`llms.txt`](./llms.txt) ·
[`AGENTS.md`](./AGENTS.md) · [Changelog](./CHANGELOG.md)

![The Control Room of the Kitbash example app: six headline numbers, an isometric factory floor of agent stations, what just happened, and the pull requests waiting on you, split diagonally between the light and dark themes](./docs/assets/hero.png)

> **For coding agents:** Start with [`AGENTS.md`](./AGENTS.md) for architecture and styling rules,
> [`llms.txt`](./llms.txt) for every core function and prop type, and [`registry.json`](./registry.json) for
> installable component slugs. CI fails if `llms.txt` or `registry.json` drifts from source.

---

## What's inside

### Isometric kit

Line-drawn parts on a shared grid: stations (machine, press, scanner, robot arm, dock, gate), conveyors that turn corners,
crates, stacks, racks, floor zones, walking agents, carts and drones on routes, gantry cranes, buildings (hall, tank,
tower), beacons, labels and pipes. The scene sorts them in three dimensions, so a cart drives under a crane beam and
a drone flies over a roof, and all motion is plain CSS that runs only while something is working. `FactoryFloor`
draws a whole production line from data: give it stations and tracked work items, change an item's `at`, and its
crate rides the belt into the next machine.

![The example's factory floor at night: crates of work ride the conveyors from the inbox through spec, build and test while the running stations glow](./docs/assets/floor.gif)

### Agent chat (ACP v1 and polling)

A full session UI for coding agents over the Agent Client Protocol: streaming text, thinking, tool calls with their
diffs, plans, permission prompts, JSON Schema forms and URL elicitations, each answered exactly once. Or feed it
whole messages from your backend with `upsertMessages`, no protocol needed.

![The example's chat: the foreman fans a Node 24 upgrade out to sub-agents, one test fails, and it stops to ask whether to fix it or stay on Node 22, between the crew and the line it is working on](./docs/assets/chat.png)

### Project views

A controlled kanban `Board` (WIP limits; drag with a mouse, a long press or the keyboard), a schedule `Timeline` with
dependencies, and a `TaskGraph`. All three read the same `status`, so a blocked order looks blocked everywhere.

![A board of work orders by stage with WIP limits, a timeline with a now line, and a task graph whose blocked and running steps match the board, in the dark theme](./docs/assets/project-views.png)

### Custom SVG charts

`TrendChart`, `Sparkline`, `YieldGauge`, `RunTape`, `FlowRibbon`, `CycleStrip` and `LoadMatrix`, drawn as plain SVG
by the core with no chart library. One axis each, direct labels, hover readouts, and a table for screen readers.
Every chart handles empty, single-point and non-finite data.

![Throughput trend against a target, a first-pass yield gauge, a flow ribbon of where work falls out, and a cycle-time strip with p50 and p95, in the light theme](./docs/assets/charts.png)

### Critters

Each worker drawn as a small character seeded from its name: bots, pods, beasts, people and carts, from 24 to 96 px,
with no model involved. `status` sets its lamp and whether it moves. `pose` is any word for what it is doing
(`think`, a chat tool kind, your own), drawn as posture, props and a corner mark that reads even when still. Swap
parts, add poses or write your own generator with `extendCritterKit`. Colour has theme tokens of its own
(`--color-critter-*`): each name is dealt a soft identity tint, and `paint` repaints any role per critter.

![Critters seeded from 64 names: bots, pods, beasts, sprouts, crawlers, people and carts, each in the pose of its status](./docs/assets/critters.png)

### 2D control components

Buttons, status lamps, pipelines, agent cards, work-order lists, attention queues, log streams, meters and stamps,
plus native-backed forms, dialogs, sheets, menus, data tables, toasts and streaming Markdown.

---

## Quick start

Install single components or a whole framework shell with the [shadcn CLI](https://ui.shadcn.com/docs/cli). Files
are copied into your codebase and import each other with relative paths, so you can move or edit anything.

**1. Register `@kitbash` in `components.json`:**

```json
{
  "registries": {
    "@kitbash": "https://raw.githubusercontent.com/plattegruber/kitbash-ui/main/r/{name}.json"
  }
}
```

`main` is the latest. To stay on a release, put its tag in place of `main`
(`https://raw.githubusercontent.com/plattegruber/kitbash-ui/v1.0.0/r/{name}.json`): every item, and what it pulls
in, then comes from that release. The [changelog](./CHANGELOG.md) says what changes between releases.

No `components.json` yet? Write this one rather than running `shadcn init`, which would add shadcn's own theme to
your CSS. `aliases` are required by the CLI but Kitbash does not use them; `tailwind.css` is your stylesheet. Kitbash
files are copied as they are whatever `rsc` says (`true` in Next); outside a server-components app their
`"use client"` line does nothing.

```json
{
  "$schema": "https://ui.shadcn.com/schema.json",
  "style": "new-york",
  "rsc": false,
  "tsx": true,
  "tailwind": { "config": "", "css": "src/index.css", "baseColor": "neutral", "cssVariables": true },
  "aliases": { "components": "@/components", "utils": "@/lib/utils", "ui": "@/components/ui", "lib": "@/lib" },
  "registries": { "@kitbash": "https://raw.githubusercontent.com/plattegruber/kitbash-ui/main/r/{name}.json" }
}
```

**2. Add components (or everything):**

```sh
npx shadcn@latest add @kitbash/react-board      # one component, plus the core files and theme it needs
npx shadcn@latest add @kitbash/svelte-timeline  # the same for Svelte 5
npx shadcn@latest add @kitbash/react            # everything for React (or @kitbash/svelte)
```

Items are named `react-<component>`, `svelte-<component>` and `core-<part>` (see [`registry.json`](./registry.json)).
They land in `kitbash/` inside your source folder: `kitbash/core`, `kitbash/react`, `kitbash/svelte`,
`kitbash/styles`.

**3. Import the stylesheet once** (here from a CSS file beside the `kitbash/` folder):

```css
@import "./kitbash/styles/fonts.css";
@import "./kitbash/styles/kitbash.css";
```

`kitbash.css` includes `@source ".."`, so Tailwind v4 scans the folder wherever you put it. Set `data-theme="dark"`
on `<html>` for the dark theme, or let `createTheme()` follow the system and remember the reader's choice.

`kitbash.css` imports Tailwind itself, so these two lines replace your `@import "tailwindcss"`. In a fresh app:

- **Next.js (app router):** make them the whole of `app/globals.css`: the starter's theme there sets its own fonts
  over Kitbash's. Every React file is a client component (`"use client"`), so a server page can render one straight
  away with data (`<FactoryFloor stations={…} items={…} />`, a chart, a critter). Callbacks, state and scene `parts`,
  which carry functions, go in a client component of your own.
- **SvelteKit:** put them in place of `src/routes/layout.css`'s `@import 'tailwindcss'`. The files land in
  `src/kitbash`, outside `$lib`: import them by a relative path (`../kitbash/svelte/IsoScene.svelte`).

`npm run install:smoke` does all of this in a fresh Vite, Next.js and SvelteKit app, and checks that each builds,
renders on the server and hydrates cleanly.

> **Following upstream instead of copying?** See
> [Using Kitbash from a local checkout or git submodule](./docs/checkout.md) for the Vite, Electron and Tauri alias
> and dedupe config. Either way, read the [changelog](./CHANGELOG.md) before you pull a newer copy: its upgrade notes
> list what can change an app that already uses Kitbash.

---

## Usage

The examples import the `index.ts` barrels you get from installing everything, with `@` pointing at your source
folder. With single items, import from the file instead (`@/kitbash/react/factory-floor`).

### React

```tsx
import { FactoryFloor, Panel, StatusLamp } from "@/kitbash/react";

export function LineOverview() {
  return (
    <Panel title="Line 1" actions={<StatusLamp status="running" />}>
      <FactoryFloor
        stations={[
          { id: "intake", label: "Intake", status: "done", variant: "dock", queue: 7 },
          { id: "build", label: "Build", status: "running", variant: "press", load: 0.83, agents: 2 },
          { id: "test", label: "Test", status: "failed", load: 0.71, queue: 3 },
          { id: "ship", label: "Ship", status: "idle", variant: "dock" },
        ]}
        rework={{ from: "test", to: "build", active: true }}
        items={[
          { id: "WO-1093", at: "build", status: "running" },
          { id: "WO-1094", at: "test", status: "queued" },
        ]}
        highlight="WO-1093"
        rovers={1}
      />
    </Panel>
  );
}
```

### Svelte 5

```svelte
<script lang="ts">
  import { isoFloor, isoStation, isoConveyor } from "@/kitbash/core";
  import { IsoScene, Panel, StatusLamp } from "@/kitbash/svelte";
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

### No framework (server-rendered or raw SVG)

```ts
import { factoryFloor, isoScene, toHtml } from "@/kitbash/core";

const svg = toHtml(isoScene(factoryFloor({ stations }), "floor-1"));
```

---

## Architecture: one core, thin shells

All geometry, SVG drawing, state logic, class recipes and prop types live in `src/core` as framework-free
TypeScript. The React and Svelte shells are thin renderers over the same component names and props.

| Layer                    | Responsibility and dependencies                                                                 |
| :----------------------- | :---------------------------------------------------------------------------------------------- |
| `src/styles/kitbash.css` | Design tokens, textures, motion, light and dark themes. Tailwind v4.                            |
| `src/core`               | Framework-free logic, geometry and VNode builders. Depends only on `clsx` and `tailwind-merge`. |
| `src/react`              | React 19 shell. Uses React Aria Components for tabs and tooltips.                               |
| `src/svelte`             | Svelte 5 (runes) shell. No extra dependencies.                                                  |

**Porting to another framework** takes three pieces: a VNode renderer (about 30 lines), a `Chart` host that measures
width and tracks the pointer, and markup for the handful of components that take children or events (button, panel,
form controls, tabs, tooltip, dialog). Everything else is `render(coreFunction(props))`.

---

## Design rules and vocabulary

### Five opinions

1. **Motion means compute.** Only things that are working move.
2. **Texture carries meaning.** Hatch = in progress, cross-hatch = scrap, dots = waiting.
3. **One loud colour.** Signal orange is for what is moving right now.
4. **Drawn, not floated.** Hairlines and hard offsets; no blur, no glass.
5. **One vocabulary.** Six statuses, the same `status` prop everywhere, in 2D and isometric.

### The six statuses

Map your domain's states onto these six at your app's edge, and keep your own words in `label`:

| Status    | Meaning                                | Example domain states                            |
| :-------- | :------------------------------------- | :----------------------------------------------- |
| `idle`    | Ready, no work                         | Standby, parked, empty slot                      |
| `queued`  | Will go on by itself                   | In review, scheduled, waiting for a runner       |
| `running` | Working now                            | Building, streaming, running a tool              |
| `blocked` | Cannot go on until something else does | Needs approval, rate-limited, waiting on `WO-12` |
| `failed`  | Went wrong; someone must look at it    | Errored, crashed, failed check                   |
| `done`    | Finished                               | Merged, shipped, passed                          |

> **Queues and attention:** if readers must tell "waiting on you" from "waiting on another job" at a glance, put
> the ones waiting on them in a queue of `AttentionCard`s (`attentionPrimary(queue)` picks which one holds the
> view's primary button) rather than inventing a seventh status. A view holds one primary button.

### Restyling

You own the source, so edit tokens in `kitbash.css` or a component's files directly. A new palette is a set of `--bl-*`
values; [Theming](./docs/theming.md) lists them and the contrast each must reach, and `checkTheme()` checks yours. For
local overrides, every component merges `className` / `class` last and exposes `data-part` hooks:

```tsx
<AgentCard className="[&_[data-part=name]]:text-base" … />
```

---

## Deep-dive guides

Contracts, edge cases and integration patterns live outside this file:

- **[Build your first factory](./docs/first-factory.md)**: a fifteen-minute walk from nothing to a working factory:
  a `FactoryFloor` from your data, a yard of buildings around it in an `IsoScene`, a part of your own (`render`,
  `apart`, `travel`) and how to test it, and the rules for motion and access.
- **[Chat over ACP and polling](./docs/acp-chat.md)**: wiring `@agentclientprotocol/sdk` (`createAcpChat`,
  `connectAcpChat`), how each permission and elicitation ends, `SchemaForm` conventions, a chat fed by polling
  (`upsertMessages`), and what the chat does not cover.
- **[Components and patterns](./docs/components.md)**: the controlled `Board` and `DataTable` helpers, tracked
  crates (`placeItems`), more isometric parts (`isoRover`, `isoCrane`, `isoArm`, `isoRack`, `isoZone`, buildings) and
  how to kitbash a floor that holds together, forms and
  layout, decisions and slash commands, toasts versus callouts, and the security rules of streaming `Markdown`.
- **[Critters: where they stand](./docs/critters.md)**: why critters are built the way they are, known
  weaknesses, open questions and the next phases.
- **[Using Kitbash from a local checkout or git submodule](./docs/checkout.md)**: Vite, Electron and Tauri aliases,
  React or Svelte dedupe, `tsconfig.json` paths, and the theme helper.
- **[Running in Tauri](./docs/tauri.md)**: an ACP connection in the webview or owned by Rust, capabilities, the
  content security policy (`img-src`), and coming back after a reload. _Not yet run in a Tauri project._
- **[Theming: the token contract](./docs/theming.md)**: every `--bl-*` token a theme defines and what it is for, the
  contrast each must reach, and `checkTheme()` to check your own theme on a page or in a test.
- **[What is checked, and what is not](./docs/verification.md)**: unit and DOM tests, the design-rule checker,
  axe-core in both themes, Chromium end-to-end runs against a scripted ACP agent, and what has never been run (a
  real agent process, Safari, Firefox, Windows, a screen reader).

---

## Local development and demos

```sh
npm install
npm run dev                # React docs at /, Svelte docs at /svelte.html, the example app at /example.html,
                           # GitHub Actions as a factory at /live.html
npm run build              # tsc + svelte-check + production build
npm run check              # types, design-rule checker, unit, DOM and mounted-shell tests, formatting
npm run a11y               # axe-core (WCAG 2.1 A and AA) on every page, light and dark
npm run e2e                # the chat on both docs pages, driven in Chromium against a scripted ACP agent
npm run browsers           # the built site in Firefox and WebKit: errors, drawings, motion, keys, the chat
                           # (once: npx playwright install firefox webkit)
npm run visual             # screenshots of the iso kit, charts and critters against tests/visual/baselines
npm run visual:update      # rewrites the baselines that changed: look at each before committing it
npm run registry           # regenerates registry.json, r/*.json and llms.txt
npm run registry:consumer  # installs a few registry items into an empty folder and compiles them there
npm run install:smoke     # installs a set of items into fresh Vite, Next.js and SvelteKit apps, builds and loads them
```

**The example app** (`/example.html` in `npm run dev`; the front page on
[GitHub Pages](https://plattegruber.github.io/kitbash-ui/)) is a simulated software factory built from Kitbash
components, the way an app would use them (`src/example/`, React). Its five tabs share one simulation:

- **Control Room**: the fleet in seven views (the isometric floor, agent cards, a board, a timeline, a task graph,
  load and a table). Select a station, an order or an agent in any view and the inspector follows it.
- **Chat**: the foreman, a scripted agent with slash commands, sub-agents, plans and questions. What you decide there
  changes the factory.
- **Review**: the pull requests waiting on you, with the diff, the checks and the builder's notes; approve one or
  send it back with a note.
- **Projects**: each repository's live orders, its roadmap as a timeline and a graph, and its health.
- **Settings**: the model tier, merge policies, the daily budget, notifications drawn from a JSON Schema, and a reset.

**Live** (`/live.html`; [on Pages](https://plattegruber.github.io/kitbash-ui/live.html)) is the same kit on real
data: a public repository's GitHub Actions as a factory (`src/live/`, React). Each workflow is a line whose stations
are its jobs (or the steps of its one job), each run a crate at the stage it has reached, with the figures, the runs
as a table and a log of what changed. It reads GitHub's public API from the browser without signing in, at most once
a minute and with conditional requests, shows the hourly budget it has left, and backs off when refused. Add
`?repo=owner/name` for another repository; with `?fixture=1`, or when GitHub cannot be asked, it shows a recording
(`src/live/fixture.json`, made by `node scripts/record-live.mjs`) and says so. GitHub's statuses map onto Kitbash's
six: queued, requested and pending are `queued`; in progress is `running`; waiting and action required are
`blocked`; success is `done`; failure, timed out and startup failure are `failed`; cancelled, skipped, neutral and
stale are `idle`.

The React and Svelte docs (`/`, which is `docs.html` on Pages, and `/svelte.html`) show every component in each
shell on a simulated live line.

CI (`.github/workflows/ci.yml`) runs all of the checks above and fails if the generated registry or `llms.txt` is
stale.

---

## License

MIT
