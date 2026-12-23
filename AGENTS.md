# Working in Kitbash

Kitbash is a UI library for software factory UIs. This file is the contract. If you are a coding agent,
follow it exactly; if a request conflicts with it, say so instead of improvising.

`llms.txt` lists every core function and prop type. Read it before writing code that uses Kitbash.

## Architecture: one core, thin shells

```
src/styles/kitbash.css   tokens, textures, keyframes: the only file with raw colour values
src/core/               framework-free TypeScript: ALL drawing, geometry, logic, class recipes and prop types
  vnode.ts              h() and VNode: a plain description of markup; toHtml() serialises it; reuse() keeps
                        what did not change between two renders, so shells pass over it
  ui/<component>.ts     2D components, one file each: view functions (data in, VNode out) and class recipes
  ui/board.ts           kanban: board() draws, attachBoard() adds drag, touch and keyboard to the DOM, moveCard() updates
  ui/field.ts …         form recipes (inputClass, SELECT, CHECKBOX, FIELD), DIALOG, dataTable(), menu() + attachMenu(),
                        createToaster() + toastList()
  ui/markdown.ts        markdown() for text you did not write: raw HTML is text, URLs go through safeHref / safeImageSrc
                        codeActions puts buttons on its fences, attachCodeActions() makes them answer
  ui/tag-input.ts       a short list of values as chips: addTags(), tagChips(), attachTagInput()
  ui/follow.ts          attachFollow(): a scroll container that stays at its end while the reader is there
  ui/pan-zoom.ts        a frame to pan and zoom a drawing in: fitView(), zoomAbout() … are the arithmetic,
                        attachPanZoom() reads the gestures, panZoomControls() draws its buttons
  ui/commands.ts        a command menu for a text box: commandToken(), filterCommands(), commandList(), attachCommands()
  ui/selectable.ts      selectButton(), selectArea(), selectTarget() mark what selects what inside a chart or a scene;
                        attachSelect() makes the drawing answer clicks, Enter and Space (TaskGraph, FactoryFloor)
  ui/schema-fields.ts   a JSON Schema's properties as form fields, and reading typed values back out of the controls
  ui/schema-form.ts     schemaForm() draws those fields as native controls; readSchemaForm() and firstInvalid() read them
  ui/marks.ts           showMarks(): text someone else wrote, with marks that reorder letters written out
  chat/                 agent chat, one session per store
    chat-model.ts       ChatState (plain JSON) and the pure updates to it
    chat-store.ts       createChat(): holds a state, opens and settles questions, tells subscribers
    acp.ts              the Agent Client Protocol mapped to the model and back, pure; no SDK import
    acp-chat.ts         createAcpChat() (a store whose methods are an ACP client's handlers) and connectAcpChat()
    chat-message.ts     chatMessage(), chatThought(): text, and what a message carries besides (image, link, file)
    chat-tool.ts        chatTool(): one row that opens to the evidence; tool-icon.ts names the icon of each kind
    chat-question.ts    chatQuestion(): the card while open, one line once ended; attachQuestion(), the answer guard
    chat-plan.ts        chatPlan(): the plan as one row that opens to the list
    chat-composer.ts    CHAT_COMPOSER, composerState(), attachComposer(): the box and its one button (Send or Stop)
    chat-thread.ts      chatThread() draws the transcript; attachChat() makes all of it answer
    chat-summary.ts     chatSummary(): what a whole chat says about itself (status, plan, usage, questions), pure
    chat.ts             the frame of a whole chat: header, attention row, jump buttons, announcements,
                        followChat(), and chatFrames() (a store's state once per animation frame)
    chat-activity.ts    chatActivity(): what the agent is doing right now (asking, a tool kind, thinking), for a critter
  charts/               one pure function per chart: (props, env) => { svg, tip, table }
  critter/              critter(): a worker drawn from its name; pose is an open word for its shape, status owns colour
                        and motion; CRITTER_KIT, extendCritterKit(), lintCritterKit()
  iso/                  projection maths, scene, parts (isoBox, isoStation …), rover, crane, buildings, factoryFloor
src/react/              React 19 shell, one file per component: renders core output, wires events and children
src/svelte/             Svelte 5 shell: the same component names and props
r/                      generated shadcn registry: one item per component (do not edit by hand)
src/docs/               React showcase (index.html) and the shared simulation; chat-sim.ts and chat-sim.json are the
                        scripted ACP agent both docs pages and `npm run e2e` talk to
src/docs-svelte/        Svelte showcase (svelte.html)
src/example/            the example app (example.html, React): a simulated software factory in five tabs, built only
                        from the barrels as an app would be; the Pages front page
```

**The core never imports a framework. Shells never contain drawing, geometry or status logic.**
If you are about to compute a coordinate, pick a colour or branch on a status inside `src/react` or
`src/svelte`, stop: it belongs in `src/core`.

Stack: TypeScript (strict) · Tailwind CSS v4 · React 19 with React Aria Components (tabs and tooltip only) ·
Svelte 5 (runes). Charts and scenes are custom SVG drawn by the core: do not add a chart or 3D library.

**The example app uses Kitbash as it ships.** In `src/example`, components are not restyled from outside (no
`[&_[data-part=…]]` restyles, no arbitrary sizes, colours or shadows on them) and nothing imitates a component by
hand. App code is layout, data and wiring. If the example needs something the kit lacks, add it to the kit.
The rule checker enforces what a machine can (`EXAMPLE_STOCK` in `scripts/rules-lib.mjs`; until it is on,
`node scripts/check-rules.mjs --example-stock`). Layout values such as `grid-cols-[…]`, `[grid-area:…]` and
`max-h-[…]` stay allowed.

## Rules

1. **Tokens only.** Use the semantic utilities: `bg-paper bg-surface bg-sunk`, `text-ink text-ink-2 text-ink-3`,
   `border-line border-edge border-ink`, `signal info ok warn fail`, `series-1…4`. In SVG use `var(--color-*)`.
   A drawn frame (a panel, a menu, a button, a track) is `border-edge`; `border-ink` is for state that must read
   loudest (focus, checked, selected). They match in light; in dark the frame is softer than the text.
   Never write a hex value, `gray-500`, or an arbitrary colour outside `kitbash.css`.
2. **One status vocabulary.** State is always a `Status`: `idle | queued | running | blocked | failed | done`
   (`src/core/status.ts`). Do not invent `"success"`, `"error"`, `"pending"` or boolean flags like `isFailed`.
   Map your domain's states onto these six at the edge of your app.
3. **Colour is never the only signal.** Each status has a shape (`statusGlyph`) and each tone can carry a texture.
   Pair colour with one of them.
4. **Textures mean things.** `tx-hatch` = in progress / provisional. `tx-cross` = scrap / rejected.
   `tx-dots` = waiting / capacity. `tx-belt` = work happening right now (animated). Do not use them as decoration.
   Text never stands on a bare texture: put each piece in a `TextureText` (`textureTextClass()`).
5. **Motion means compute.** Animate only what is actively working (`STATUS_META[status].active`) or what just
   changed (a value ticking, a stamp landing, a row entering). No idle loops, no hover wiggles, no entrance
   choreography. Durations: 100–200 ms for feedback, up to 700 ms for data. Everything must still make sense with
   `prefers-reduced-motion`.
6. **Signal orange is rationed.** `signal` marks what is moving now, and the single primary action. One primary
   `Button` per view. `signal` is a fill: for small orange text use `text-signal-ink`, which is readable on paper.
7. **Drawn, not floated.** 1px hairlines, 2px radius, hard offset shadows (`shadow-plate`). No blur shadows,
   gradients, glass or rounded-full pills.
8. **Type roles.** Chrome text uses the `label` utility. Anything numeric uses `num` (mono, tabular).
   Prose uses the default sans. Do not set font families directly.
9. **Class names are literal.** Write full Tailwind class strings and combine with `cn()`. No string-built class
   names (`bg-${tone}`); use the lookup tables in `status.ts` (`TONE_TEXT`, `TONE_VAR`).
10. **Accessibility.** Use the native element where one exists (`<button>`, `<dialog>`, `<select>`,
    `<input type="checkbox" role="switch">`). Do not hard-code heading levels inside components.
    Charts and scenes take a required `label`; charts return a `table` the shell renders visually hidden.

## One file per component, relative imports

Each component is installable on its own with the shadcn CLI (`@kitbash/react-board` pulls `core-board` and what
that needs). The registry is generated from the import graph, so:

- Inside `src/core`, `src/react` and `src/svelte`, import with **relative paths to the specific file**
  (`../core/ui/button`), never `@/…` and never a barrel. The registry build fails otherwise.
- Shells import only from the core and from their own folder.
- A new file becomes a new registry item automatically. The `index.ts` barrels are for the docs and for people
  who install everything.
- App code and the docs pages may use the barrels (`@/core`, `@/react`, `@/svelte`).

## Core conventions

- A component that is data in, markup out is a **view function** returning a `VNode` (`meter`, `pipeline`,
  `agentCard`). A component that takes children or events exports **class recipes** (`buttonClass`, `PANEL`)
  and its few lines of markup live in each shell.
- Props interfaces are exported as `<Name>Props` (view functions) or `<Name>Options` (recipes) and use `class`,
  not `className`. Every non-obvious prop has a one-line JSDoc comment; these are extracted into `llms.txt`.
- VNode attributes are real DOM names: `class`, `stroke-width`, `aria-label`. `style` is an object with
  kebab-case keys. Give a `key` to anything that appears conditionally or carries an animation, so shells keep
  the element alive across updates.
- Values arrive already formatted (`value="1,284"`, `age="4m 12s"`); ratios are `0–1`; durations are seconds.
- Empty is a normal input. A chart given no data returns `emptyChart(…)` from `charts/kit.ts`; a part that cannot
  draw at all (a pipe with one point) throws an error that names the part and the prop. Never emit `NaN`.
- Keys you set are yours alone: renderers prefix them (`k:`) so they cannot collide with generated ones. Leave a
  scene part unkeyed unless it must survive reordering; the scene names it.
- Interaction that is more than a click (drag-and-drop, roving keys) is a framework-free DOM controller in the
  core that returns a cleanup function (`attachBoard(root, handlers)`); shells call it from an effect.
  State stays with the app: the controller reports intent (`onMove`), a pure helper applies it (`moveCard`).
- Inner elements a consumer may want to restyle carry `data-part="<name>"` (`title`, `id`, `label`, `value` …).
  That is the styling hook: `className="[&_[data-part=title]]:text-base"`. Add one when you add such an element;
  do not add per-part class props.
- One prop shape per idea, everywhere: `status`, `tone`, `label`, `size`, `at`.

## Chat conventions

The chat follows everything above; five things are easy to get wrong. Shells hold no logic: what a chat is comes from
`ChatState` and the core helpers, and a shell keeps only where the reader is (pinned or not, a draft, a form's
mistakes). Controllers attach once and read the latest props when something happens; attaching again on every
render makes a card deaf for a moment and pulls a reader back to the end. A chat holds one primary button: the
oldest open question's, else Send while idle, and none while the agent works (`composerState`, the `primary` prop of
`chatQuestion`). The agent's words go through `showMarks` wherever the reader decides on them (a title, an option, a
path, a command), and through `markdown()` or as text everywhere else, never as markup. In a schema form the `name`
of a control is never the agent's key alone: controls are found by `data-field`, so a key such as `parentNode` cannot
stand in for a member of the form.

## Shell conventions

- Same component names and props in every shell. The only differences are the framework's own idioms:
  React `className` / `children` / `onClick`; Svelte `class` / snippets / `onclick`. Callback props that Kitbash
  defines keep one spelling in both (`onSelect`, `onChange`).
- A shell component for a view function is one line: render `fn(props)`. If it is growing, logic is leaking.
- Every React shell file starts with `"use client";` (each renders through `view.tsx`'s hooks), so a Next page that is
  a server component can render it. `tests/react-client.test.ts` checks it.
- Charts go through the shell's generic `Chart` host, which measures width, tracks the pointer and renders
  `{ svg, tip, table }`.

## Isometric kit

- World space: `+x` runs down-right, `+y` runs down-left, `+z` is up. Positions are `at: [x, y, z]` in grid units.
- A scene is data: `<IsoScene extent label parts={[isoFloor({…}), isoStation({…}), …]} />`. The scene depth-sorts
  `parts`; order in the array does not matter. Falsy entries are skipped, so `cond && isoStack({…})` works.
- Build new machines as functions returning an `IsoPart`: combine built-ins with `isoGroup`, or implement
  `render(ctx)` using `drawBox` / `drawPlane` / `drawPolygon` / `drawBeacon`. Set `footprint` and `height` so
  sorting works. Return an array of parts when pieces must sort separately (`isoCrane` returns its frames, its beam
  and its trolley, so a cart drives under the beam and between the legs), or put the pieces that stand apart in the
  part's `apart` (a shed's chimney and lamp). Labels and zones in an `isoGroup` are drawn in their own layers. A part
  whose box is the space it moves through rather than where it stands (an arm's links) sets `loose`.
- The scene sorts in three dimensions: a part is behind another when it lies wholly beyond it along x or y, or
  wholly below it. Parts that cannot overlap on screen are left free. Only boxes that share space fall back to
  comparing centres, so do not make parts intersect. `drawOrder(parts)` returns the order, for testing a part you wrote.
- Moving parts stay pure CSS. A part that travels (`isoRover`, an `isoAgent` with a `route`, the crate an `isoArm`
  carries) implements `travel`: the scene follows it round its cycle, finds each stretch in which it stands in a
  different place in the order (and each way it faces), and draws one copy per stretch, shown only then. It goes behind
  and in front of things, under beams and over roofs, without a script. Movers whose cycles fit a common one (a convoy
  on one circuit, a belt's crates, a 4 s cart crossing a 6 s drone: every 12 s) are ordered as they stand at each
  moment; two whose cycles do not (3.6 s and 4 s) only where one moves wholly behind, in front of or over the other, so
  give crossing routes cycle lengths with small whole ratios (a shuttle's cycle is twice its `period`). A mover you
  write joins in when its `travel` is `lapped`.
  A stopped mover is a still part where it stands (a stopped belt's crates, FactoryFloor's carts and a crane's trolley
  pause where they are; set going again, they catch up with the page's clock rather than jump). An arm picks from the end of a belt
  and places on its start, never mid-belt; on the belts' beat (its `period` a belt's `period` ÷ `items`, its `delay` 0)
  the crate that reaches the end is the one it lifts, and the one it puts down rides away. Shells keep a scene's motion
  right across updates (`attachMotion`): loops on the page's clock, so a part's phase depends only on the time and its
  `delay`, however often the scene updates or however it came to show, and the glide of an element the renderer moved
  or sent on mid-glide. A crate that names its place (`IsoLaneCrate.place`) glides only when that changes, not when the
  layout moves under it. Write animation timing inside the `animation` shorthand,
  never as a longhand beside it: a renderer that updates the shorthand alone resets the longhand.
- Tracked work is `isoLane`: every lane gets the same list of crates and shows only those inside its own volume.
  A crate whose position changes glides there; between lanes it is hidden, which is how it "enters" a machine.
  `FactoryFloor` does this for you from `items` (`{ id, at: stationId, status }`), each station's row in order of
  arrival (`arrivalOrder`).
- Buildings are not decoration. Each shows state its own way: `isoShed` lights its glazing and smokes while
  running (or spins its roof fans, `roof: "flat"`), `isoTank` shows a level, `isoTower` lights floors with load,
  `isoRack` fills its slots with stored work (and with `stacker`, a crane in the aisle in front puts it away while
  running), `isoMast` serves shipped work to the world (rings run with `traffic`). Pick the one whose metaphor fits.
- Pick a station by what the stage does: `machine` (generic), `press` (build, transform), `scanner` (test, inspect),
  `arm` (pick and place), `dock` (ship), `gate` (an approval, a review, a policy check: its boom is up while work
  passes). `reverse` turns its flow for a station that faces the other way.
- Some parts claim space beyond their box: a mast's rings sort in a slab in front of its dish, a stacker's aisle runs
  along its rack's near face to an in-feed pad. Keep other tall parts out of them, as out of a hall's chimney.
- A worker standing at its machine is `isoCritter`: the critter its name draws anywhere else, at the scene's scale.
  The rules under Critters hold for it. Its `select` makes it a thing to press, never the only way to that id: the
  keyboard reaches a label or a list.
- A scene too large for its panel goes in a `PanZoom`, without `fit`: the frame does the fitting.
- Floor areas are `isoZone` (`dots` waiting, `hatch` provisional, `cross` scrap). They draw under everything but the
  floor, so put machines on them freely.
- Labels (`isoLabel`) are always flat and face the reader. Never put essential text on a skewed face.
- For a standard line, use `FactoryFloor` with data rather than placing parts by hand.

## Critters

- A pose owns shape (joints, eyes, mouth, what the hands hold, the corner mark). Status owns the lamp's colour and
  glyph and whether anything loops. Never colour a critter from a pose word; map severity onto `status` as anywhere
  else, and put your own words for what a worker is doing in `pose`.
- Parts are pure. They paint only with `ctx.paint` and `ctx.outline()` / `ctx.stroke()`, size lines with
  `ctx.line`, `ctx.feature` and `ctx.radius`, move only through `ctx.loop`, and draw no text, ids or `url()`.
- Colour on a critter is identity, never state: a `tint` trait (the theme's `--color-critter-1…6`) or `paint`, role
  by role, in tokens only. Do not tint a critter by its status or pose.
- A custom loop's keyframes start and end at no change and live in the app's CSS.
- Define a kit once at module level, and run `lintCritterKit` on any kit you write, in a test.
- Beside a visible name a critter is decoration. Standalone, give it a `label`.

## Adding or changing a component

1. Write the drawing, logic, classes and props in its own file in `src/core`; export from `src/core/index.ts`.
2. Add the thin wrapper to **both** shells and export it from each `index.ts`.
3. Add it to both docs pages.
4. Add a test in `tests/` for any logic (a pure helper, a DOM controller). A chart goes into the degenerate-input
   list in `tests/charts.test.ts`. If a shell does more than render core output (forwards native attributes,
   holds state, touches ARIA), mount it in `tests/shells.test.tsx`.
5. Run `npm run format && npm run check && npm run registry`. `check` is types, the rule checker
   (`scripts/check-rules.mjs`, which enforces the rules above that a machine can check), tests and formatting;
   `registry` regenerates `registry.json`, `r/*.json` and `llms.txt`. CI runs the same and fails on drift, and also
   runs `npm run registry:consumer`, which compiles a few items installed on their own.
6. Look at it in both shells and both themes (`npm run dev`, then `/` and `/svelte.html`), and run
   `npm run a11y` (axe in a real browser, both themes). If you touched the chat, run `npm run e2e` too. If you
   changed what the core draws (the iso kit, a chart, a critter), run `npm run visual`; when a shot differs on
   purpose, `npm run visual:update` rewrites its baseline: look at the new image before you commit it. A new part or
   chart goes into `tests/visual/catalogue.ts`. New text colours must reach 4.5:1 on paper, surface and
   sunk; `tests/tokens.test.ts` checks the tokens.
7. Add an entry to `CHANGELOG.md` under "Unreleased": what an app can now do, in the words an app author would use,
   with the prop or function names. Anything that can change an app that already uses Kitbash (markup, layout, a
   default, a renamed or deprecated prop) goes under "Upgrade notes" with what to do about it.
