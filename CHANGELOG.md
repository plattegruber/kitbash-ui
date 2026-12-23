# Changelog

Kitbash is copied into your repository (shadcn registry or a checkout), so there are no package versions yet. Entries
are by date and by the commit on `main` they end at. Each change names the feedback item it answers (`#12`), from the
notes written while building Works. **Upgrade notes** list what can change an app that already uses Kitbash; read them
before you pull.

## Unreleased: the v1 API freeze

One name per idea, every prop a shell takes documented on a core type, and the kit's plumbing out of the public API.
These are clean renames with no deprecated aliases: TypeScript names each one that an app still uses.

### Upgrade notes

- **`selectedId` is now `selected`** on `Board`, `DataTable` and `WorkOrderList` (`board({ selected })`,
  `dataTable({ selected })`, `workOrderList({ selected })` in the core), as on `TaskGraph` and `FactoryFloor`.
  `selectedId` is no longer read, so a selection passed under the old name stops showing until you rename it.
- **`StatusLamp` `showLabel` is now `hideLabel`**, with the opposite meaning, as on `Meter`. Replace
  `showLabel={false}` with `hideLabel` (`statusLamp({ hideLabel: true })`) and drop `showLabel={true}`.
- **`Meter`'s deprecated `ariaLabel` is removed.** Use `label`, with `hideLabel` if the name should not be drawn.
- **`Choice` `description` is now `detail`**, as on `RadioOption`, `CheckItem` and the rest. The line under the
  title is `data-part="detail"` (was `description`) in `Choice` and in a schema form's cards: change a
  `[&_[data-part=description]]` restyle to `[&_[data-part=detail]]`. `CHOICE.description` is `CHOICE.detail`.
- **`Disclosure` `onToggle` is now `onOpenChange`** (same `(open) => void`), as on `Collapsible` and `AttentionCard`.
- **Times are seconds.** `Tooltip` `delay` (ms) is `openDelay` in seconds, default 0.3: `delay={500}` becomes
  `openDelay={0.5}`. `toaster.push({ timeout })` (ms) is `toaster.push({ duration })` in seconds: `timeout: 8000`
  becomes `duration: 8`; `duration: 0` still keeps the toast until it is dismissed.
- **`isoConveyor({ running })` is now `isoConveyor({ status })`**, for a straight belt and a belt given `points`
  alike. Leave it out for a running belt (the default); replace `running: false` with the status the belt is in
  ("idle", "blocked", "failed" …). Any status but running stops it, its crates where they stand.
- **`InputGroup`**: `inputGroupControlClass({ multiline: true })` is `inputGroupControlClass({ autosize: true })`,
  the word `Textarea` uses.
- **Recipes renamed:** `ATTENTION` → `ATTENTION_CARD`, `FRAME` → `APP_FRAME`, and the selectable ring classes
  `SELECT_CLASS` / `SELECT_RING_CLASS` → `SELECTABLE_CLASS` / `SELECTABLE_RING_CLASS` (`SELECT` is still the native
  select). `dividerClass({ class: x })` is removed: write `DIVIDER.rule(x)`.
- **Types renamed:** the core `Toaster` (what `createToaster()` returns) is `ToasterStore`, so it no longer shares a
  name with the `Toaster` component. React's `CheckboxProps`, `SwitchProps`, `ChatProps` and `ChatComposerProps` are
  now type aliases over the core types: `interface X extends ChatProps` still works, declaration merging does not.
- **Options types describe the whole component.** `DialogOptions`, `CollapsibleOptions`, `DisclosureOptions` and
  `ItemGroupOptions` now carry their required props (`open`/`onClose`/`title`, `title`, `summary`,
  `title`/`items`/`item`). A value you typed with one of them to hand to a recipe (`DIALOG.root({ side })`) may no
  longer type-check: type it as `Pick<DialogOptions, "side" | "class">`, or drop the annotation. `ItemGroup`
  `itemKey` returns a string or a number.
- **`Chat` `draft`** is the composer's text whenever it is passed, and a new value replaces what is in the box, in
  both shells. If you passed `draft` without `onDraftChange` only to set the starting text, pass `defaultDraft`
  instead. In Svelte without `bind:draft`, a parent that works `draft` out again (spread props from a new object)
  also puts it back over the reader's text: bind it, or use `defaultDraft`. React `Chat` with `onDraftChange`: a
  `draft` of `undefined` no longer empties the box; pass `""` to empty it.
- **`ChatComposer`**: remove any `stop` prop (it did nothing; React passed it to the `<textarea>`). Stop shows when
  there is an `onStop`.
- **`LinkHandlers.onOpen`** (and the `onOpen` of `Markdown`, `ExternalLink` and `CheckItem`) is typed
  `(href) => void | Promise<void>`, like the chat's. An arrow that returns a value (`(href) => (opened = href)`) no
  longer type-checks: write `(href) => void (opened = href)`.
- **Svelte `Disclosure`, `Collapsible` and `AttentionCard` given `open` one way** (`open={x}`, not bound) no longer
  open or close by themselves: a press is a request, as in React. `onOpenChange` is told, and the component follows
  `open` as the parent has it. Apply the change there (`onOpenChange={(next) => (x = next)}`), or bind it
  (`bind:open={x}`), which works as before; a function binding can still refuse the change.
- **`Disclosure`'s summary text is `data-part="summary"`** (was `label`), named for its prop as a `Panel`'s title is
  `title`, and as `disclosure()` already drew it. Change a `[&_[data-part=label]]` restyle on a `Disclosure` to
  `[&_[data-part=summary]]`. (`label` stays what it is in the chat's disclosures: the word "Thought" or "Plan".)
- **Svelte `Tooltip` requires its trigger** (`children`), as React's does: svelte-check names a `Tooltip` without one.
- **React `ScrollFollowProps` is a type alias** over the core's `ScrollFollowOptions`: an interface that extends it
  still works, declaration merging does not. `AttentionCardOptions` and `InputGroupOptions` take a `Content` type
  parameter (and `AttentionCardOptions` a second, `Lead`, for `actions`); left out it is `unknown`.
- **No longer exported from the core** (the kit's internal plumbing): `ISO_COS`, `ISO_SIN`, `add`, `ratio`,
  `shownDuring`, `visibilityFrames`, `shareLegs`, `MotionLeg`, `mastRings`, `moreBox`, `pennantBox`, `COUNT_LAYER`,
  `FLOOR_SLOTS`, `wrapLayer`, `routeAround`, `critterPlanParts`, `CRITTER_COLOUR`, `critterCtx`, `CritterCtxInit`,
  `TOUCH_HOLD_MS`. To draw a part of your own use `project`, `planeMatrix`, `silhouette` and the `draw*` helpers. In
  installed source they are still in `iso/iso-math.ts`, `iso/iso-internal.ts` and `critter/critter-internal.ts`.

### Added

- **Every prop a shell takes is on a documented core type**, so `llms.txt` lists it: `PanelOptions`,
  `CollapsibleOptions`, `ItemGroupOptions`, `DialogOptions`, `TabsOptions` (and `TabList`, `Tab`, `TabPanel`),
  `TooltipOptions`, `TextureOptions`, `AppFrameOptions`, `DividerOptions`, `PaneOptions`, `DisclosureOptions`,
  `CheckboxOptions`, `SwitchOptions`, `RadioGroupOptions.onChange`, `SegmentedOptions.onChange`, `CheckItemOptions`,
  `ToasterOptions`, `ChatOptions`, `ChatComposerOptions`, `ChatQuestionOptions`, `ChatThreadOptions`,
  `ChartOptions` (React `ChartProps<P>`), `CodeBlockOptions`, `SchemaFormOptions`, `ScrollFollowOptions`,
  `AttentionCardOptions.badges` and `actions`, `ExternalLinkOptions.onOpen`, `InputGroupOptions.start` and `end`,
  `TagInputOptions.value`, `defaultValue` and `onChange`, `TextareaOptions.commands` and `onCommand`, `class` on
  `CheckboxOptions` and `SwitchOptions`, `DataTableHandlers`, `WorkOrderListHandlers` and `MenuHandlers`
  (`attachMenu(root, handlers)` takes one). A slot typed `Content` takes a `ReactNode` in React and a string or
  `Snippet` in Svelte. React `Tabs` documents its shared props and still forwards React Aria's others.
- **`Chat` `defaultDraft`**: the text the composer starts with when the box holds its text itself, like
  `ChatComposer`'s `defaultValue`.
- **`FactoryFloor` `label`**: the scene's accessible name. Without it the floor still names itself from its stations.
- Every iso part's `depth` and default `status` is documented: movers (`isoArm`, `isoAgent`, `isoRover`, routes,
  `isoConveyor`) default to "running"; buildings, stations, `isoCrane` and `isoMast` to "idle"; `isoRack` has none
  (no beacon, its stacker parked). Doc comments too for `size` on `StatusLamp`, `Segmented`, `Input`, `InputGroup`
  and `Meter`, `StatOptions.unit`, `TagInputHandlers.check`, `STATUS_META`, `badgeTextClass`, `BUTTON_CONTENT_CLASS`,
  `statClass`, `BoardCard.tags` and `selected`.
- `tooltipDelayMs(openDelay)` turns a tooltip's delay in seconds into the milliseconds a timer takes.
- `openLink(onOpen, href)` hands a link to an app's opener the way the kit's links do: one that throws or rejects
  means not opened, and goes no further.
- Doc comments that say what a word means where it is not a `Status`: `LogLine.level` and `StampProps.verdict` are the
  component's own vocabulary; a route's and an `isoCrane`'s `progress` is where a stopped mover stands along its way;
  an `isoTank`'s `level` is its fill (0–1); `axis` (the line a belt, a crane or a rack runs along) is not a mast's
  `facing` (where its dish points). `ChatOptions.draft` and `ChatComposerOptions.value` say to bind them in Svelte.
- **Tooling: Firefox and WebKit.** `npm run browsers` checks the built site in Firefox and WebKit: both docs pages,
  the example's five tabs and an inspect route, and `live.html`, in light and dark and once with reduced motion. No
  page or console errors; every scene and chart drew (a size, marks, no `NaN`); the iso loops run and a rover and a
  belt's crate really move; a selectable `FactoryFloor` answers Tab and the arrows; the docs' chat sends and shows the
  reply. CI runs it as the `browsers` job (run `npx playwright install firefox webkit` once first).
- **Tooling: the shells cannot drift.** `tests/shell-parity.test.ts` reads both shells' props with the TypeScript
  compiler and fails when React and Svelte offer different components, a prop only one shell takes, a shared prop from
  a different core type or required in one shell only, or a prop declared in a shell instead of on a core type.
- **Tooling: textures in every engine.** `npm run browsers` also counts each texture's stripes across its width in
  Firefox and WebKit, in both themes (`BROWSERS_ONLY=textures` runs it alone). `npm run perf` takes `PERF_WAIT` (how
  long a page may take to show its first scene); each run has a deadline and a failed page is not run again, so a
  hung page cannot outlast CI's job.
- **Tooling: a performance budget.** `tests/perf-budget.test.ts` counts what 17 fixed scenes cost (parts drawn,
  copies per mover, `@keyframes` rules, markup bytes, poses asked, `relate()` comparisons) and fails when any goes more
  than 15% past today's value, or when nothing is counted; `PERF_PRINT=1` prints new numbers after a change that makes
  scenes cheaper. `npm run perf` times the heaviest scene in Node, and the Control Room and docs page in Chromium at
  4× CPU throttle, as ratios to a reference workload run beside them, so a slow runner does not fail it; it catches
  only large slowdowns, and the counted test is the tight budget. CI runs both.

### Fixed

- **The textures repeat in Firefox.** `tx-hatch`, `tx-hatch-dense`, `tx-cross` and `tx-belt` painted a stripe or two,
  or broken dashes, wherever the element was more than a few pixels tall (a pending `Button`, the board's warn bar,
  hatched legend swatches, a tall belt): Firefox paints a repeating gradient wrongly in any space but sRGB, and a
  `color-mix()` stop moves it to oklab. Each repeating gradient now interpolates `in srgb`; Chromium and Safari look
  the same, and browsers without `in srgb` (or `color-mix()`) still get the stripes at full strength. Markup is
  unchanged; if you installed the theme with the shadcn CLI, reinstall it (`r/theme.json`) for the fix.
- Svelte `Panel` `title` and `Tooltip` `content` take a snippet, as they take markup in React; Svelte `Panel`
  `actions`/`footer`, `Collapsible` `actions`, `AppFrame` `bar`/`aside`/`dock` and `Dialog` `footer` take a plain
  string as well as a snippet.
- A `draft` (or `ChatComposer` `value`) the app stops passing leaves the box as it is in both shells; Svelte used to
  fall back to what the reader had typed before.
- A link opener that throws or rejects no longer escapes the click; the link is simply not opened. This now holds
  for `ExternalLink` and a `CheckItem`'s title in both shells too.
- Svelte `AttentionCard` `actions` and `badges`, `InputGroup` `start` and `end`, `ChatComposer` `start` and `end`
  and `Chat` `composerStart` and `composerEnd` take a plain string as well as a snippet, as they take any `ReactNode`
  in React. `actions` may still be a snippet given the lead's variant.
- A toast with a duration longer than a browser timer can hold (`duration: Infinity`) stays until dismissed, as `0`
  does; it used to vanish at once.
- `llms.txt` lists only what the core's barrel exports: no names you could not import (the critter-parts constants
  such as `BODY_PARTS`), no empty sections for internal files.

## Unreleased: the isometric kit

### Upgrade notes

- **Every React file starts with `"use client";`**, so a Next.js app-router server page can import Kitbash
  components directly. The shadcn CLI copies the line whatever `rsc` says; outside a server-components app it does
  nothing.
- **A drawing with `onSelect` (`TaskGraph`, `FactoryFloor`, `IsoScene`) is one Tab stop**: `attachSelect` sets
  `tabindex="-1"` on every button and link in it but one, and takes the arrow keys, Home and End (default-prevented,
  so the page does not scroll; with Shift, Alt, Ctrl or Meta they are left alone). A test that Tabs through nodes or
  crates should Tab once, then use the arrows. The `<svg>` can briefly get `tabindex="-1"` and `outline-style: none`
  while it holds focus for a crate passing through a machine. A selectable crate's button holds a new invisible
  `<rect fill="none" pointer-events="visible">`, the first child of its innermost moving group.
- **If you override tokens in `:root` after importing `kitbash.css`, set them in `[data-theme="dark"]` too**, or your
  light value replaces the dark one (the later rule wins). This was always true; `docs/theming.md` now says so.
- **A `Stat`'s figure row has `data-part="figure"` and wraps** its unit and change onto a second line instead of
  overflowing a narrow cell; its label has `min-w-0`. `[data-part=figure]>[data-part=value]` is the stable hook for
  the value.
- **The selected row of a `DataTable` and the marker of a selectable `WorkOrderList` are ink**, not signal orange, as
  selected state is everywhere else.
- **`isoGroup` lifts out a mover that only passes its parts.** A travelling child whose route never enters the
  group's other parts (a cart on its rounds, an agent walking about) is now drawn as a part of the scene, in front of
  and behind what it passes, not inside the group's `<g>`. Its keys stay scoped `group/key`, its copies are
  `group/key-N`. Select a grouped mover by its key, not through the group's element. A mover that rides on the
  group's parts (a belt's crates) stays in the group, whose box now grows to hold its route.
- **Scenes with movers draw fewer copies**, so their markup, copy keys (`key-N`) and `iso-vis-*` keyframes change.
  Re-pin any snapshot or hash of a scene with movers.
- **Parts throw for sizes they cannot draw**, naming the part and the prop: an `isoTank` `radius` or `height` of 0 or
  less; an `isoTower` `size` under `[0.4, 0.4, 0.8]`; an `isoShed` `size` under `[0.8, 0.8, 0.4]` or `bays` under 1;
  an `isoRack` `bays` or `levels` under 1 (0 was drawn as 1); an `isoCrate` `size` of 0 or less; an `isoBox` `size`
  that is negative or not finite; an `isoCrane` `height` under 1.55. A crane's load hangs 0.07 higher.
- **`isoTower` returns its cab as a separate part in `apart`.** If you walk a tower's parts, include `apart`.
- **`FactoryFloor` paints station codes on every station or on none** (none below about unit 31), and an arm's, a
  gate's, a scanner's and a press's label moved onto the station. Pinned snapshots of a floor change.
- **`isoFloor` and `isoZone` leave out a `title` that does not fit along their edge.** Shorten it or make the area
  larger.
- **Neutral solid faces are in shade** (`--color-shade`, new) instead of ink, and an idle station pad's side is
  hatched. In the dark theme an idle part is no longer its own brightest thing.

- **The `grid` texture is gone.** `tx-grid` and `TextureKind` `"grid"` meant nothing (rule 4: textures mean
  things), and the docs and the example no longer put scenes on graph paper. If you used `tx-grid` or
  `<Texture kind="grid">`, drop it; an `isoFloor`'s own grid (`grid: "grid"`) is unchanged.
- **`FactoryFloor` lane markup.** Each lane's window is only as tall as its crates need (taller where a resting
  crate's focus ring reaches past the lane's far side), so it no longer shows crates passing just behind it; give
  `isoLane` a `height` no taller than its crates need for the same. The followed crate's pennant is drawn inside its
  crate in the lane's `crates` group, and a copy in a new `<g key="flags">` after it, clipped by a single even-odd
  path (`…-flag`) to above the lane's window: CSS or tests that select the pennant find two copies. Every crate in a U
  carries `data-leg` on its moves along x and y. Pinned snapshots of floors with tracked items change.
- **`FactoryFloor` with `items`: pile counts no longer move labels.** Labels stand where they would with no tracked
  items, so floors whose labels rose for counts have lower poles. Each label's pole and point are drawn by a part of
  their own (`<label key>-pole`, under the counts), and a pile's count is a part of its own (`<lane key>-counts`) in
  the lane's `apart`: code that looked for the `more-<id>` text inside a lane should look there. In a U, a turned
  dock rests its tracked work up the leg of its strip in line with the belt across, and pinned snapshots of U floors
  with `items` change.
- **Repeated keys draw in both shells.** Two siblings with one `key` (two items with one id, two stations with one id)
  used to make the Svelte shell throw and leave a stale drawing, while React warned. Both shells now key children with
  `childKeys` from the core: the first keeps `k:<key>`, the n-th repeat is `r<n>:<key>`. If you rendered a list with
  `list.map(render)`, write `render(list)`: the renderer no longer takes an index.
- **`FactoryFloor` arm stations draw their arm in a new place**: in front of the line, or inside the turn where the
  line turns on one, so tracked work passes beside the base. Pinned snapshots of floors with arm stations change.
- **The native input of `Checkbox`, `Switch`, `Radio`, `Choice` and `Segmented` lies over what is drawn, unseen,**
  instead of being clipped to a pixel. If you use the recipes (`CHECKBOX`, `SWITCH`, `RADIO`, `CHOICE`, `SEGMENTED`)
  with markup of your own, keep `root` on the element around the input: it is what the input is placed against. In a
  test, drop `force` (#53).
- **The dark theme is warm graphite, and frames are drawn softer than text.** Dark `paper`, `surface`, `sunk`, `ink`,
  `ink-2`, `ink-3` and `line` changed: a warm charcoal in place of the cold blue-black, with panels lifted a shade.
  A new token, `edge` (`border-edge`, `var(--color-edge)`), draws frames: panels and their corner marks, menus,
  dialogs, toasts, buttons, meter tracks, switch, checkbox and radio boxes, the frame bar, table headers. It is the ink
  in light and a muted line in dark. `shadow-plate` now uses `--bl-plate`, near-black in dark rather than cream.
  State keeps `border-ink` (focus, checked, selected, hover), so it still reads loudest. In your own components,
  use `border-edge` for a frame and keep `border-ink` for state; nothing changes in light.
- **`isoStation` `scanner`, `gate` and `dock` are a pad and a strip.** The part's own box is now the pad only (height
  0.22); the strip across it, the scanner's posts, bar and arch, the gate's rest, boom and post, and the dock's lamp are
  in its `apart` and sort separately. If you read a pad station's `height`, or look for its boom or arch inside the main
  part, read `apart` instead. The strip, and a dock's bed, are at belt height (top at z 0.4): `FactoryFloor`'s tracked
  crates on a dock stand on that bed, so raise anything you stood on a dock's pad to z 0.4. A gate's post stands a
  little further back from its strip, and a scanner's bar sweeps above the crates under it, so drawings of these
  stations (and pinned snapshots of floors with them) change.
- **Critters are tinted by default.** Each name is now dealt one of six body tints, where every critter was drawn on
  the plain surface. For the old look, pin `traits={{ tint: "plain" }}`, or pass a kit without tints
  (`kit={{ ...CRITTER_KIT, tints: [] }}`). In dark mode critters are now drawn as lit bodies in a dark line rather
  than a cream line on near-black; set the `--color-critter-*` tokens to change it.
- **`FactoryFloor` arm stations follow their neighbours' statuses.** A stopped belt out of a running arm shows one still
  crate at its start (where the arm's crate lands and stays) instead of its own crates frozen along it; the belt out of
  an arm that is stopped, or has nothing to carry, runs empty; an arm first or last in the line lifts from or sets down
  on a still crate on its pad. Snapshots of such floors change.
- **`FactoryFloor` labels that would meet stand on taller poles**, so at small units (below about 24) or with long
  titles a floor can be taller. Floors whose labels never met draw exactly as before.
- **A scene frames every part.** `IsoScene` grows its frame past `extent` to hold whatever reaches beyond it (a tall
  mast, a drone above the extent, a mover's whole route, parts in an `isoGroup`); a scene whose parts all sit inside
  `extent` keeps exactly the frame it had. If you sized a container around an old, clipped frame, check it.
- **`isoPipe` with points above the floor** used to draw a floating line under everything; it now draws an overhead pipe
  on legs, sorted among the machines. Give every point z 0 to keep a line on the ground.
- **`isoArm` keeps its belts' beat.** Its default `period` is 4 (was 3.6), a default belt's, and at `delay` 0 it lets
  go on a belt's beat, so it runs slightly off where it did. With `carrying` it also draws the next crate waiting on
  `pick` from when it lets go until it grips. Between belts give it `period` = the belt's `period` ÷ `items` and
  `delay` 0; off that beat, its waiting crate and the belt's own meet at the belt's end. Its crate is 0.36 wide like a
  belt's (was 0.3). An arm that relied on 3.6 s should set `period: 3.6`.
- **A straight `isoConveyor`'s crates are parts of their own**, in the belt's `apart` (as on a belt given by `points`),
  and ride from 0.2 inside each end (was 0.23), so `pick` and `place` 0.2 in hold for both kinds of belt; the belt's
  `height` no longer includes them. A lifted belt's stilts and a drone's floor mark are in `apart` too (keys
  `<key>-stilt…`, on a `points` belt `<key>-leg<i>-stilt…`, and `<key>-mark`). Code that read crates from the belt's
  markup, or walks `apart` by key, should look again.
- **`isoStation({ variant: "arm" })` returns its arm in `apart`** (keys `<key>-arm-base`, `<key>-arm`,
  `<key>-arm-load`): the station's own part is its pad, 0.22 high, and its code stands in a right-hand corner of it.
  Code that read the arm from the station's markup should look in `apart`. The `armDrawing` export is removed; use
  `isoArm`.
- **`FactoryFloor` markup changed**: tracked crates' faces and lid glyphs, the rework loop's route, the order of station
  labels in the document, the summary when `items` are given (item counts, not `queue`), the rover start in a titled
  line, a front-row dock's label, and `arm` stations (their pads stand 0.2 in from each side of their bay, the belts
  along x reach 0.2 further to meet them and carry 1 crate, not 2, without `items`). Snapshots need renewing.
- **New keyframes**: `isoMast` rings animate with `iso-wave` (every ring now has the largest ring's `r` and an inline
  `scale` for its rest size), and `isoArm` uses `iso-wait`. Copy both if you ship your own copy of the keyframes.
- **`FactoryFloor` with `items` is wider** when its first station is not a dock: 1.7 more on the left, where the work
  waiting there stands. A page that sized a box around the floor by hand should let it take the scene's width.
- **A stopped belt's crates stand where they were when it stopped**, or where the page's clock had them when it was
  drawn stopped: no longer at fixed places along it.
- **Scenes sort in three dimensions.** `IsoPart` has a new `height`; every built-in part sets it, so a cart under a
  crane beam, a crate under a raised conveyor and a drone over a roof are drawn in the right order. A part you wrote
  without `height` is treated as reaching all the way up, which is how it sorted before; give it a `height` to let
  things pass over or under it.
- **`IsoPart.expand` is replaced by `travel`** (`{ pose(f), copy(show, look, key) }`). Only a part you wrote that
  moved needs changing: return the box it fills at each fraction of its cycle from `pose`, and a copy shown only
  during `show` from `copy`. `depthBands` is gone; `visibilityFrames` now writes three decimals.
- **`isoCrane` returns five parts** (two frames, the trolley, the beam and the lamp) instead of two. Spread it into
  `parts` as before; a test that counted its parts needs the new number.
- **`isoArm` returns three parts while it runs with `carrying`** (its pedestal, its swing and the crate it carries,
  which travels), two otherwise. Spread it into `parts` as before. It is taller where it serves a belt: the crate it
  carries swings clear of a belt's crates, so its pedestal is 1.1 high when it picks or places at 0.4 (0.8 from the
  floor). Check what stands within its reach against the higher links.
- **`isoStation({ variant: "scanner" })` needs a height of at least 0.9** (its bar sweeps between the belt and the
  arch), and every station at least 0.1. The scanner and arm stations draw their `code` on the top of the pad, in the
  near left corner; a code that does not fit there at the scene's `unit` is left out.
- **`isoZone` throws for a `size` without area**, instead of drawing negative shapes. (`isoRack` with a `NaN` in
  `bays` or `levels` now uses the default 3 instead of drawing `NaN`.)
- **Every scene is a little taller**: the frame now holds the floor slab's bottom edge, which was cut off. Pinned
  snapshots of a scene need re-pinning.
- **`isoGroup` draws its labels and zones in their own layers.** A label or a zone inside a group used to be drawn
  with the group's machines, so a machine could be drawn over its own label. Code that read a group's `render`
  output finds those in the group's `apart` parts now, keyed `<group key>/<their key>`, so two of one machine in a
  scene do not give two labels one key.
- **A part that cannot draw now says so**: `isoStation` throws when `size` is too small for its variant (a press
  needs 0.8 × 0.7), `isoCrane` when `span` is under 1.06 (the trolley has no room), and `isoConveyor` when `length`
  or `period` is not above 0. A straight belt carries at most as many crates as fit 0.7 apart, so its crates never
  overlap; a belt too short for one carries none.
- **`isoStation` lives in `iso/station.ts`** (it was in `iso/parts.ts`). From the barrel nothing changes; a direct
  import (`../core/iso/parts`) changes to `../core/iso/station`.
- **`FactoryFloor` draws differently**: crews at running stations walk, the front row is turned (`reverse`), and a
  lane sorts as the crates in it (0.36 high) rather than as its whole volume. Each rover drives a lane of its own, so
  a line with two rovers is 0.35 deeper, and with three 0.85. Pinned snapshots of a floor need re-pinning.
- **Unkeyed scene parts are named by their slot in `parts`**, counting falsy entries, so `cond && part` turning on
  or off no longer renames every part after it (which remounted them and dropped their transitions). A part in a
  nested list is named `<slot>.<place>`; every unkeyed part remounts once when you pull this.
- **A stopped mover is a still part**: `isoRover` and a routed `isoAgent` have no `travel` while they do not move,
  and are sorted as the box they stand in. A test that read `travel` off a stopped one needs to check for it.
- **A belt given `points` keeps its crates on it and holds them when it stops**: they ride from 0.2 inside its start
  to 0.2 inside its end (they hung half off each end), at least 0.75 apart (`items` beyond that are left out), and a
  stopped belt pauses them where they are instead of setting them down evenly spaced, as its `running` prop says.
- **`isoGroup` without `size` or `height` is sorted by the box round its parts** (it was a point at `at`, reaching
  all the way up). Give `size` and `height` to keep a box of your own.
- **`isoCrane` hangs its load from a fixed clearance**: the bottom of the load is 0.85 over the floor (it was 0.72 at
  the default height), clear of a belt's crates and a stack of up to 8. A crane under 1.55 high keeps a short rope.
- **Station codes**: a press's code sits on its low base (it ran off it at small units) and a dock now draws its
  code on its pad; a machine leaves out a code too long to fit beside its vents.
- **`isoRover` faces the way it drives**: along y the cart is drawn turned, with its wheels on the right-hand face.
  Rovers that drove along y and were keyed by slot (`key-slot3`) are now keyed `key-0`, `key-1` …

### Changed

- **The example app (`example.html`, the Pages front page) is built only from Kitbash components as they come**, with
  their documented props and no restyling: read it as a reference for composing a factory UI from the kit. It uses
  `Panes` with the inspector in its own `Pane` (a `Dialog side="bottom"` on a phone); `Panel` with `code` and `flush`
  holding `StatRow` / `Stat`; `AgentCard` with `figure={critter({ …, frame: "plate" })}` in a grid that counts its
  columns from the panel's width; selectable `DataTable` and `WorkOrderList`; `KeyValues` and `Divider label` in the
  inspector; a `Menu` in `Chat`'s `composerStart` for suggested prompts; `Choice type="checkbox"` in a `Fieldset` for
  policies. Its project health now counts from the simulation instead of showing fixed numbers.

### Fixed

- **A mover inside `isoGroup` is drawn in front of and behind the buildings it passes**, as outside a group. Before, it
  was sorted as if parked where it starts.
- **`isoGroup` around a `FactoryFloor`'s parts draws each label's pole once**, at the moved position.
- **Two movers on different clocks that cross keep their order** when other movers elsewhere (a drone overhead, a
  far-off arm) bring clocks of their own.
- **Scenes with many movers draw far fewer copies.** A mover whose place in the drawing order does not really change
  is drawn once: a drone over a field of arm cells is 1 copy, where it was 64. The docs page runs 658 animations
  where it ran 1,775, with 98 `@keyframes` rules where it had 636.
- **A cart or a walking `isoAgent` passes under an `isoCrane`'s load** without being drawn through it.
- **An `isoArm`'s status lamp is never hidden by its own links**, in any pose.
- **An `isoTower`'s cab sorts correctly** against parts beside it.
- **Lamps scale with `unit`** (2.5–4.5 px radius), so they no longer dwarf a small scene; unchanged from unit 32 up.
- **A machine station draws only the vent slots that fit its base**, and a scanner's code sits clear of its arch's post.
- **`FactoryFloor` label points stand on the station** (an arm's, a gate's and a scanner's on its lamp, a press's on
  its crossbar) instead of floating over the pad.
- **An `isoStation`'s own `label` stands on its lamp** (arm, gate, scanner) or its crossbar (press), as
  `FactoryFloor`'s do, instead of floating in mid-air. A building's label shows its status (idle when none is given).
- **`setRouteStatus` keeps a mover in place under reduced motion too.** Stopping one there used to move it to where
  the page's clock said it would be. It reads `prefers-reduced-motion` itself; `setRouteStatus(props, status, {
reduced })` is for an app with its own motion switch.
- **Floor and zone titles, and label plates, are measured by letter** (`labelWidth(text, px)`), so wide letters (M,
  W) and signs from another font (CJK, emoji) no longer run past their edge or out of their plate. Ordinary titles
  keep their size.
- **Roaming robots no longer jump across the floor when their status changes**, if you pass their props through
  `setRouteStatus`. The docs yard's rovers now stop where they are during an incident.
- **Docs:** I-08's carts no longer drive through each other; I-20's source is exactly the I-19 cell; I-18 shows a pipe
  overhead beside a flowing route on the floor.

- **The React renderer writes `colspan` and `rowspan` as `colSpan` and `rowSpan`**, so an empty `DataTable` no longer
  warns in development.
- **Tracked work is no longer painted over the station where a U turns out.** A crate passing behind or through a
  machine, press, scanner or gate at the turn used to show over it for a moment; the followed item's pennant still
  shows, and is covered by a crate nearer the reader.
- **Work changing rows in a U moves at one pace along each leg** (along its row, across on the belt where the line
  turns, along the other row), where it was an 85 ms streak along its row. `attachMotion` shares a move's time between
  the translations marked `data-leg` by how far each goes (new `shareLegs(legs)`), and a crate sent somewhere else
  mid-move shares the rest of its way again from where it stands, so it never cuts a corner, and turns back on its
  leg when sent back the way it came. Its showing in a lane, its lift and its set-down move with the legs.
- **A keyboard focus ring on a crate is never cut at its top** (for example on a dock's strips in a U).
- **A pile's count that every place by its pile would put under a label moves just past that label.**
- **Scenes update with less work.** `attachMotion` reads an easing token (`var(--ease-snap)`) once rather than for every
  glider on every update, each read of which made the browser work out every style on the page again: a board with two
  scenes spends about a quarter less script on each update.
- **A pile's `+N` count is never hidden or crossed.** It takes the first of a few places near its pile clear of every
  label, the `highlight` pennant and the other counts, and is drawn over the labels' poles on a surface halo, so a pole
  behind it no longer reads as part of the number. Floors with piles lay out about as fast as without.
- **In a U, tracked work changes rows only on the belt across**, never straight over the open aisle, so it no longer
  vanishes on the way or slides through an arm's base.
- **Tracked work passes beside an arm, never through it.** In `FactoryFloor`, items glide across an `arm` station's pad
  beside its base, forwards and back (a failed test sent back to build no longer slides over the arm), and stay whole
  across the pad. Work waiting on the floor before the first station lifts onto the line as it sets off and sets down
  as it comes back, so it never cuts through a pad. `isoLane` takes `only` (crate ids), for a lane in front of a part
  that crates pass behind: it shows only those crates, from when they turn onto its belt.
- **React scenes start in step.** `IsoScene`, `FactoryFloor` and `TaskGraph` in React attach their motion and selection
  before the first paint, so a scene mounted from a timer or a store update no longer shows one frame with its loops
  out of phase.
- **Labels on a U's turned pads stand clear of the work riding across them.**
- **A test can press a `Checkbox`, `Switch`, `Radio`, `Choice` or `Segmented` cell.** The pointer lands on the real
  input, so Playwright's `check()` and `setChecked()` work without `force`. `npm run e2e` presses every one on both docs
  pages (#53).
- **Work rides through scanners, gates and docks.** In `FactoryFloor` the belt into a `scanner`, `gate` or `dock` and
  the strip across its pad are one run, so crates pass under the scanner's arch, under the gate's raised boom and across
  the dock instead of appearing or vanishing at the pad's edge. While a gate's boom is down its crates wait in front of
  it. First in the line, such a station sends its work out from a crate standing at its start; where the next station
  stands still, or the line ends, what crosses it lands on a crate standing at its end and stays. Stopped stations hold
  their crates still. With `items`, nothing new is drawn.
- **Nothing vanishes at an arm.** In `FactoryFloor`, a running arm whose next station is not running used to set its
  crate down on a stopped belt, where it disappeared; it now lands and stays. An arm hands on only what reaches it (a
  running arm with nothing coming in swings empty), and no belt grows crates beside an arm that is not working. For a
  standalone `isoArm` placing onto a stopped belt or a pad, stand an `isoCrate` on `place` (its `at` 0.18 back along x
  and y) and give the stopped belt `items: 0`. Still crates are never signal: queued at the line's start, done at its
  end.
- **`FactoryFloor` labels never overlap**, at any `unit` from 14 to 64, in either layout, with long or short titles:
  where two would meet, the one on the left stands on a taller pole. Keyboard order and selection are unchanged, and a
  narrow container no longer needs layout `"line"`.
- **Depth sorting is 3 to 4 times faster** on busy scenes (many belts' crates, arms and carts): a dense scene that took
  about 45 ms now takes about 12, the docs works scene about 2 instead of 10. The order and the markup are exactly what
  they were.
- **An arm no longer mimes.** Following the rule (pick at a belt's end, place on the next one's start), the crate that
  reaches the in-belt's end is the one the arm lifts, and the one it sets down rides away; nothing doubles or blinks
  out. The arm's crate is drawn like a belt's crate of its tone, and a crate set down on a straight belt is drawn on
  top of it, not under it. `FactoryFloor`'s arm stations reach their belts' ends, at a U's turn and in the reversed
  front row too, so the crate never jumps between belt and pad; with `items` their gripper is empty. An arm station's
  waiting crate is no longer painted over the pedestal it stands behind.
- `FactoryFloor` crates show their status by more than colour: hatched sides only while running, dots while queued, a
  cross when failed, and the status glyph on the lid when blocked, done or idle. Before, every crate was hatched and
  only a pale tint told them apart.
- A tracked crate sent somewhere new while it is still gliding carries on at the speed it had, instead of stopping for
  a quarter of a second mid-belt, also when the update lands in a glide's last frame; quick successive updates no
  longer push its start back.
- `FactoryFloor`: the rework loop runs on the floor in a line (it ran along the floor's edge) and leaves a turn station
  by its side in a U (it ran under the turn belt); the keyboard meets stations in line order; with `items` the summary
  counts items, not `queue`; and rovers no longer park on the floor title.
- `isoCrane` throws on a `period` that is not a finite number above 0, as `isoRover` does.
- `isoMast` traffic rings read as evenly spaced waves (two of three used to bunch into one thick ring) and stay
  clearly visible as they swell, with a 2px line at any size.
- A scene frames the whole of an `isoPipe` on the floor that runs past `extent`; it framed only its first point.
- Docs: `isoGroup(props, parts)` shows its call shape with an example; buildings state their drawn footprint and height,
  so a label can stand on them; a belt is raised with `at`'s z or its `points`' z (`height` is its thickness); items at
  a first station that is not a dock wait on the floor; on a narrow container a smaller `unit` keeps labels readable.
- A `period` of `Infinity` on `isoArm`, `isoConveyor`, a routed mover or a stacker rack wrote `Infinity` into the
  scene's CSS and stood the part still; it now throws, naming the part and the prop, as 0 and negative periods do.
- In `FactoryFloor`, a gate in the front row hid its raised boom under its own label; the label now stands over the
  boom.
- Two movers on cycles of different lengths whose routes cross (a 4 s cart and a 6 s drone, a belt's crates and a
  walking agent) could be drawn in the wrong order where they met. The scene now follows them over a cycle both keep
  (here 12 s) and orders them at every moment, as it does movers on one clock. Cycles with no small common multiple
  (3.6 s and 4 s) are ordered as before, so give crossing routes periods with small whole ratios. Only the movers
  that meet one on another clock (and those on their own clock that meet them) are followed over the longer cycle,
  so the rest of a busy scene costs no more to sort than before.
- After an update, a mover's copies could run on different clocks: two carts at once, or none, until the scene was
  remounted. The shells now keep a scene's loops on the page's clock (`attachMotion`), and every iso animation keeps
  its delay and play state inside the `animation` shorthand, which React would otherwise reset (the rule checker now
  refuses an animation longhand in the core).
- A mover stopped exactly on a corner (`progress` on a waypoint) showed two copies.
- Crates in a lane, and on a reversed belt, were drawn far over near; under reduced motion a belt's crates all stood
  in one place.
- In `FactoryFloor`, rovers drove through the queue piles, an agent stood inside its station's pile, and the crew
  where the line turns walked through the belt; the belt into a stopped station kept signal-orange crates. A dock
  sorted as tall as its lamp, so crates on its pad could be drawn under it.
- Conveyor rollers on a short belt or a short leg turned backwards or not at all; a short tower or tank drew its
  windows and sight glass at negative sizes; `isoShed` drew roof teeth past its wall for fractional `bays`; an empty
  `FactoryFloor` drew a floor of negative width.
- Keyboard focus on a tracked item now follows it when it moves to another station, or when a renderer moves its
  element to keep the crates in depth order, instead of falling to the page.
- A crate that moved in a lane in the same update as the lane reordered its crates jumped instead of gliding, and a
  crate sent on while it was still gliding jumped to where it was headed first: `attachMotion` now plays every glide
  under a scene itself, from where the crate is at that moment.
- Two movers were drawn in no particular order: a cart over the cart in front of it, an arm's crate under the belt
  crates it swung over. The scene now orders two movers whose cycles are equally long (a convoy on one circuit, a
  belt's crates) as they stand at each moment, and any two others wherever one moves wholly behind, in front of or
  over the other: a drone that lands and takes off over a cart crossing its flight, a cart circling a shuttle. Carts
  one after another on a one-way route, and a convoy round a loop, are cut where the order along the route turns
  over, so the cart at the back is never drawn over the one ahead; a convoy of ten draws 129 copies (it drew 381).
  `FactoryFloor`'s rovers drove through each other in lanes 0.1 apart; on a U of one column they did not move.
  Sorting a scene with movers costs about half what it did in the last round: movers whose routes never meet on
  screen are no longer followed against each other, and an arm's easing is solved directly.
  A belt's crates, which never meet, were cut at each other's jumps back to the start: eight crates drew 64 copies;
  they draw one each again. Carts whose periods differ only by rounding (`6.6 / 1.1`) were not taken for a convoy.
  A stopped bent belt's crates, paused wherever they stood, were ordered as if they still moved against a mover on the
  same period; they now keep time only with each other (`IsoTravel.clock.held`, for a part of your own that pauses).
- A bent belt that stopped snapped its crates to the same places whenever it stopped: `attachMotion` now holds a
  paused loop at the moment it paused, also for a copy the renderer moves or makes while it is paused.
- An arm's carried crate was drawn over the arm's own links when a tall part stood beside the arm: the links were
  sorted by the whole circle they could reach. They are now sorted by the space they sweep between `pick` and `place`,
  and as `loose` (new on `IsoPart`, for a part of your own whose box is the space it moves through): where the order
  closes a loop, what was read from that box along x and y gives way first.
- In `FactoryFloor`, work waiting at a first station that is not a dock stood off the floor; the floor now makes room
  for it (with `items` only). A dock in the front row piled its crates under its own label; they now start at its far
  end, as in the back row. After the line turns, the queue holds three places (`placeItems` takes `slots`), so its
  pile stands clear of the code of the station it turned at.
- `isoShed` and `isoTower` painted a `code` too long for the wall over its edge or under the shed's door; it is now
  left out where it does not fit, as a station's is.
- `llms.txt` left out `IsoConveyorPathProps` (a bent belt's `points`, `items` and `period`) and `ChatAnswer`; the
  registry build now fails if any exported type is missing.
- An arm's carried crate was sorted with the links above it, so a short bin in front of the pick was drawn under the
  crate there. The crate now travels: the scene follows it round the arm's cycle, down into each dip and across.
- In `FactoryFloor`, two of a crew could be drawn in the wrong order when they walked out of step: they now walk one
  row, each in a stretch of its own. A dock's lamp could be covered by a tall part behind it; it is now sorted on its
  own (as are a shed's chimney and lamp, through `apart`), and the dock's lane no longer runs under it.
- A flat-roofed shed with a chimney stood the stack in its first roof fan; that bay now has no fan. The scanner's
  lamps ran off its beam at small sizes and units, and its code was hidden under its own post.
- A `NaN` load, level or progress drew `NaN` into the scene; it now counts as 0. `isoArm` with a `NaN` in `pick` or
  `place` threw an unrelated error; it now names the prop. The crate an arm carries was sorted by a box lower than
  it is drawn while it rose from the pick.
- A rover, a walking agent or any mover could be drawn over something it had gone behind: its place in the order
  was the last object it was in front of, which could come after an object it was behind; it was a point, not a box,
  so its nose crossed corners first; and it switched copies only every 1/240 of its cycle. It now joins the same
  sort as the objects, as a box, and switches at the exact moment it passes an edge.
- A cart under a crane was drawn over the beam and the load; a stack under a crane, over the trolley. A crane's load
  hung into the belts and stacks under it, and was drawn behind a belt's crates.
- A blocked cart waiting at a crossing was sorted as if it swept its whole route: a cart passing behind it was drawn
  over it, depending on which way its route was written.
- `FactoryFloor` with `rovers: NaN` drew `NaN`; a fractional count drew a cart off the floor. Its crews stood in
  front of their stations' codes; they now start past them.
- An `isoTower` with a `code` drew its first row of windows through it below unit 31.
- Keyboard focus on a tracked item fell to the page when the item left the floor; it now goes to the next button in
  the drawing.
- `IsoCtx.offset` said to add the offset yourself; the draw helpers already do, so a part of your own in a group was
  drawn twice as far off. The docs now say so.

### Added

- **A selectable drawing is one stop for the keyboard.** In `TaskGraph`, `FactoryFloor` and `IsoScene` with
  `onSelect`, Tab comes in on the `selected` thing (else the first) and goes on out; the arrow keys move to the
  nearest node, station or crate in that direction, Home and End to the first and last, Enter and Space select.
  Focus stays in the drawing while items move, never on the page. Screen readers still read every button.
- **Crates are easier to press**: a tracked crate takes the pointer over up to 24×24 px around it, less where the
  crate behind is close. For your own small parts: `hitBox(own, under)`, `selectHit(box)` and `HIT_MIN`.
- **Check your own theme against the token contract**: `checkTheme(tokens)` names the `--bl-*` tokens that are
  missing or unreadable, every contrast pair with its ratio and minimum, and whether each critter tint stays calmer
  than the status tones. Feed it `getComputedStyle(document.documentElement)` with `THEME_TOKENS`, or a stylesheet
  through `themeFromCss(css, selector)`; `contrastRatio(a, b)` for any two colours. `docs/theming.md` lists every
  token and the rules (`@kitbash/core-theme-check`).
- **Kitbash installs into fresh Next.js and SvelteKit apps**: the README shows the minimal `components.json`, which
  stylesheet line to replace and where the files land. A server page can render `<FactoryFloor stations items />`, a
  chart or a `Critter` with data.
- **Tooling:** `npm run install:smoke` installs items with the shadcn CLI into fresh Vite + React, Next.js and
  SvelteKit apps and checks them in Chromium (server HTML, hydration, motion); CI runs it. `npm run visual`
  photographs what the core draws (every iso part in its variants and statuses, a yard, `FactoryFloor`, charts,
  critters; both themes, both shells) against `tests/visual/baselines/`; `npm run visual:update` remakes them. On
  failure CI uploads `visual-differences`, with each React shot as the runner drew it in `actual/`, ready to adopt.
- **A `Stat` can say what its figure covers and how it is counted.** `note` puts a short line under the figure in
  the figure's own type ("last 30 · p95 4h 04m", `data-part="note"`). `how` puts a small info button beside the
  label (`data-part="how"`, named "How <label> is counted") that opens a Tooltip with the text, from the keyboard
  too. `statParts()` returns a stat's label, figure and note separately.
- **`StatRow` takes `columns={6}`**: two across in a narrow box, three from `@2xl`, six from `@5xl`. Six across, the
  row tightens its cells and figures itself, so six numbers fit one row without restyling.
- **The example app is held to the kit as it ships**: AGENTS.md says so, and the rule checker flags `data-part`
  restyles and arbitrary type sizes, colours, shadows and radii in `src/example` (`EXAMPLE_STOCK` in
  `scripts/rules-lib.mjs`). Layout values stay free.
- **`setRouteStatus(props, status)`**: change a rover's or an agent's status and it keeps its place. Stopping, it
  stands where it is; starting, it sets off from there. Keep the props you rendered and pass them through it whenever
  the status changes: `cart = setRouteStatus(cart, "blocked")`.
- **`track`** on `isoRover` and on an `isoAgent` with a `route`: the route painted on the floor as a dashed lane under
  everything that stands on it.
- **`label`** on `isoShed`, `isoTank`, `isoTower`, `isoRack`, `isoMast` and `isoStation` (`{ title, detail?, status?,
select? }`): a flag on the part's own top, showing its status unless you give one. With `select` the flag is the
  part's button, and a click on the part selects it too. No more working out building heights for `isoLabel`'s `at`.
- **`factoryFloor({ floor: false })`**: the line without its own slab and title, to stand on a floor of yours in a
  larger scene with `isoGroup({ key }, factoryFloor({ …, floor: false }).parts)`.
- **`--color-shade`** (`var(--color-shade)` in SVG): the fill of a face in shade on an isometric part.

- **Build your first factory** (`docs/first-factory.md`): a 15-minute guide from the README's Quick start to a
  working factory: a `FactoryFloor` from your own data with your states mapped onto the six statuses; a yard around it
  with `factoryFloor()` and `IsoScene`; a part of your own (`render` with `drawBox`/`drawPlane`, `footprint`,
  `height`, `apart`, and a mover with `travel` via `routeMotion`), tested with `drawOrder`; and the rules for motion
  and access. Every sample is a file in the repository that is type-checked and run in React and Svelte, and a test
  fails if the page and the files differ.
- **`live.html`: a real repository's GitHub Actions as a factory.** Each workflow is a `FactoryFloor` line whose
  stations are its jobs (or the steps of its one job), runs in flight are crates at the stage they reached, with a
  `StatRow`, a sortable `DataTable` of runs, a `LogStream` of changes and an inspector. GitHub's statuses map onto the
  six (queued/requested/pending → `queued`, in_progress → `running`, waiting/action_required → `blocked`, success →
  `done`, failure/timed_out/startup_failure → `failed`, cancelled/skipped/neutral/stale → `idle`). It polls at most
  once a minute with `If-None-Match`, shows the requests left, backs off on 403/429, and falls back to a labelled
  recording (`?fixture=1`; `node scripts/record-live.mjs` re-records). `?repo=owner/name` shows another public repo.
- **The example app is one operator board.** The Control Room drops its lenses for a single page that answers "what
  needs me, where is the work stuck, what is it costing": six figures each counted from the simulation (with how it is
  counted a tooltip away, and the window each covers in its caption), what needs you, the line beside its crew (each
  worker's task, tokens and spend, and you with what you approved and sent back), what's stuck (stuck first, then
  longest in stage, with why), the log, tests, the yard, and an inspector for whatever you pick (an order, an agent, a
  station, a part of the yard), kept in the address (`#control-room/order/418`) so Back and links work. Picking an order
  frames its station and flags its crate on the floor. At 1920px and wider it is three columns with no margins. The chat
  is a 44rem transcript between the crew and the floor, which follows the work it files, with the log under it; Review
  puts its evidence beside the diff from 1440px; Settings shows when each agent works and what a tier costs a minute.
  The simulation's money and counts agree with each other: an order's cost is the agent-minutes it took, burn is the
  last hour's, a paused or capped line shows its work held, and "approved by you" plus "by policy" is what shipped.
- **`Stat` marks its figure `data-part="value"`**, so a dense row can restyle the number alone
  (`[&_[data-part=label]+div>[data-part=value]]:text-2xl`).
- **`isoArm` `carrying`**: between belts, give it the belts' `tone` (a belt's default is signal), or the crate changes
  colour as it is picked and put down. The docs example now does.
- **`FactoryFloor` `highlight`** is described as drawn: a solid signal lid and a pennant, its sides keeping its status
  texture.
- **The Svelte docs page shows the whole isometric part gallery**, with the same panel codes as the React page.
- **Buttons on a Markdown code block.** `<Markdown codeActions={(block) => block.language === "sh" && [{ label: "Run",
onAction: ({ code }) => run(code) }]} />` puts buttons in the header of the fences you choose, nested ones included.
  The blocks are the ones Kitbash's parser reads and `code` is the text as written, so an app no longer cuts messages at
  each fence. A fence still arriving gets no button. `codeBlock({ actions })` draws them on a block of its own;
  outside the shells, `attachCodeActions` makes them work (#50).
- **`CheckItem`, one row of a checklist:** a checkbox, a title that may be a link (`href`, `onOpen`), a `detail` line, a
  `value` and one action (`children`). It fits an `ItemGroup` (#51).
- **`TextureText`, text you can read on a texture.** A chip of the ground's colour (`ground="surface" | "paper" |
"sunk"`) behind each piece of text in a `tx-dots` or `tx-hatch` row; `textureTextClass()` in the core (#52).
- **`TagInput`, a field for a short list of values.** Enter, a comma, a pasted list or leaving the field adds what is
  typed. `check` refuses a value with a sentence, and the value stays in the box to correct, so a typo is not dropped.
  Takes `suggestions`, `value` / `defaultValue` / `onChange`, and with a `name` submits one entry per value (#54).
- **`width="auto"` on `Input`, `Select` and `InputGroup`,** for several in one wrapping row; add a width class
  (`w-20`) to make one narrower. Full width stays the default (#55).
- **Overhead pipes and lifted belts.** `isoPipe` with `points` above the floor runs overhead, a tube on legs that carts
  pass under; an `isoConveyor` lifted off the floor (`at` or `points` above z 0) stands on pairs of stilts, no more than
  2 apart, that carts drive between. Start and end an overhead pipe at a building's face.
- **A drone casts a mark on the floor** under it, so its height reads; what it flies over covers the mark.
- **An `isoArm` between two belts hands work along** when it keeps their beat: give it `period` = the belt's `period` ÷
  `items` and `delay` 0, `pick` 0.2 in from the in-belt's end and `place` 0.2 in from the out-belt's start, with crates
  at least 1 apart. `FactoryFloor` does this for its `arm` stations.
- Both docs pages show a lifted `isoConveyor` on stilts, with a cart driving under it between them.
- **`IsoTravel.lapped`**: a mover you write whose `copy` takes a fourth argument, `laps` (its `show` then spans that
  many of its cycles), is ordered against movers on other clocks at every moment, as the built-in ones are.
- **`isoStation({ variant: "gate" })`**: a boom across the belt where work waits for a decision (an approval, a
  review, a policy check, a freeze). The boom is raised while work passes (`running`) and once it has (`done`), and
  lowered otherwise, filled with dots while work waits (`queued`, `blocked`) and crossed when it is rejected
  (`failed`); it swings only when the status crosses between open and closed. `FactoryFloor` stations take it too
  (`variant: "gate"`), and a blocked gate with no `detail` reads "Needs you". The Review stage of the example
  app and the docs floor are gates now.
- **`isoRack({ stacker: true })`**: a stacker crane in an aisle along the rack's near face puts work away while
  `status` is `running`: it loads at an in-feed pad past the rack's near end (end a belt there), runs out to the next
  free slot, lifts to its shelf and lets the crate go at the face, once per `period` (default 4 s). The slot it fills
  next is hatched until you raise `count`. Queued, work waits on the pad; blocked, or with work for a full rack, it
  parks loaded; failed, it stops at the slot; idle and done, it parks empty. The aisle (0.45 deep, 0.5 longer than the
  rack) sorts on its own, so keep it clear. The docs' verification cell and the example app's yard store with one.
- **`isoMast`**: a lattice mast with a dish, for where shipped work serves the world (a deployed service, a model
  endpoint, a public API). While `status` is `running`, rings run out from the dish, one to three with `traffic`
  (0–1, the share of capacity served); blocked (rate-limited, paused) dots the dish, failed crosses it and the dish
  sags; the lamp on top shows every status as a beacon does. `height` (default 3, at least 1.5), `facing` (`"x"` or
  `"y"`, where the dish points) and a short `code` on its plinth. The rings sort in a slab just in front of the dish,
  so a drone flying past is drawn in front of them or behind the mast; keep other tall parts out of that slab. The
  example app's yard has a production mast, and the docs' receiving yard serves from one.
- **`reuse(prev, next)`**: hands back `next` with every subtree that has not changed since `prev` replaced by the old
  object, so a renderer passes over it. `IsoScene` and `FactoryFloor` use it in both shells: a page that draws again
  every second (a dashboard's simulation tick) now re-renders only the parts of each scene that changed. On the docs
  page this halves the work of each tick.
- **`critter({ name, status, pose })`** / **`Critter`**: draw each worker as a small character seeded from its name:
  bots, pods, beasts, carts, and `kind: "human"` for people, at 24–96 px. Status sets its chest lamp and whether it
  moves; `pose` is any word for what it is doing (`think`, `read`, a chat tool kind, or your own), drawn as posture,
  held props and a corner mark that reads even when still. Pin looks with `traits` or `seed`, add parts, poses and
  your own generator with `extendCritterKit`, and check a kit in a test with `lintCritterKit`.
- **Critter colour.** The theme has critter tokens of its own: `--color-critter-line`, `-face`, `-shade`, `-detail`
  and `-eye` (they follow the ink and surfaces until you set them) and six identity tints, `--color-critter-1` to
  `-6`, in both themes. Each name is dealt a tint (the `tint` trait; pin `tint: "plain"` for none), and
  `critter({ paint })` repaints any role for one critter (`paint={{ face: "var(--color-series-3)" }}`, or
  `currentColor` to take the text colour around it). A kit can carry its own `tints` and `paint`, and a generator
  can deal colour per team. Paint takes tokens only, and the lamp stays the status's.
- **`agentCard({ figure })`**: draw something in place of the identity plate, in its 32 px box. Pass
  `critter({ name, status, frame: "plate" })` to show the worker as its critter; a card without `figure` does not
  install or load the critter.
- **`chatActivity(state)`**: what an agent is doing right now (asking, a tool kind, thinking, speaking), ready for a
  critter's `pose`.
- **`isoRover({ variant: "drone" })`**: a quadcopter that flies its route at the height of its waypoints, rotors
  spinning while it runs, with an optional slung crate (`carrying`).
- **`isoAgent({ route })`**: a worker that walks a route (station to station, to a rack and back) while it runs, with
  the rover's `loop`, `period`, `delay` and `progress`.
- **`attachMotion(root)`**: keeps the motion of the scenes under `root` right across updates: their loops on one
  clock, and their glides smooth however often and however the renderer updates them. The shells call it for you; call it yourself when you render
  scenes with `toHtml` and update them in place.
- **`IsoPart.apart`**: parts that come with a part but are sorted on their own (a dock's lamp, a hall's chimney, a
  group's labels). Use it in a machine you write when a piece of it stands above or beside the rest.
- **`IsoTravel.clock`** (`{ seconds, delay }`): the clock a part you wrote moves by. Movers on cycles equally long are
  ordered against each other at every moment; the built-in movers set it.
- **`IsoPose.hidden`**: a moment at which a part you wrote is not there (an arm's crate before it is picked up). The
  scene draws no copy and orders nothing for it then.
- **`relate(a, b)`** and **`IsoBox`**: which of two boxes the scene draws first, for testing parts you write.
- **`isoArm`**: a robot arm that picks from one point and places at another while it runs (`pick`, `place`, within
  1.15 of its base). It returns its pedestal and its swing as two parts, so it can reach over a belt.
- **`isoStation({ variant: "scanner" })`** (a gantry that sweeps what passes under it, with pass and fail lamps) and
  **`variant: "arm"`** (an arm on a pad that moves work across the station), and **`reverse`**, which turns a
  station's flow (the arm places the other way, the dock's arrows point back).
- **`isoRack`**: a storage rack whose slots fill with `count` crates, bottom up; empty slots read as capacity
  (dotted), and more than it holds shows as a dense top row. An optional `status` adds a beacon.
- **`isoZone`**: a painted floor area (`fill: "dots" | "hatch" | "cross"`) with an optional `title`, drawn under
  everything but the floor.
- **`isoConveyor({ points })`**: a belt that turns corners. Legs run along x or y; it returns the legs, a turntable at
  each bend and its crates as separate parts.
- **`isoShed({ roof: "flat" })`**: a flat roof with fans per bay that spin while the shed runs.
- **`FactoryFloor`**: the crew at a running station walks its stretch of floor; front-row stations face the reader.

## Unreleased: round two (Works feedback #23–#39)

### Upgrade notes

- **Billet is now Kitbash**, and lives at [plattegruber/kitbash-ui](https://github.com/plattegruber/kitbash-ui). Class
  names, tokens, component names and props are unchanged. What an app changes:
  - The stylesheet: import `styles/kitbash.css` in place of `styles/billet.css` (and `styles/fonts.css` as before).
  - From the registry: in `components.json`, replace the `@billet` entry with
    `"@kitbash": "https://raw.githubusercontent.com/plattegruber/kitbash-ui/main/r/{name}.json"`. New items land in
    `kitbash/`, not `billet/`: rename your `billet/` folder and its imports before you add or update items, or the
    two copies will sit side by side.
  - From a checkout: clone `kitbash-ui` and point the alias (and tsconfig `paths`) at `../kitbash-ui/src`. The
    recipe in `docs/checkout.md` uses `@kitbash` as the alias; an app may keep its own alias name.
  - The docs pages keep the theme under `kitbash.docs.theme`, so a reader's theme choice there resets once.
- **The three demo pages are one example app now.** `app.html` (Line 1), `factory.html` (The Shed) and `setups.html`
  (the five chat setups) are gone; `example.html` takes their place and is the front page on GitHub Pages. Links to
  the old pages stop working. To build it as one file, use `vite build --mode single-example`; `single-app` and
  `single-factory` are gone. It keeps its theme under `kitbash.example.theme`. If you copied code from the old demos,
  `src/example/` has the same simulation (`sim.ts`), the same script engine (`engine.ts`) driving a new foreman
  (`foreman.ts`), and the isometric yard (`yard.ts`).
- **`CycleStrip`: the p50 and p95 labels are drawn from their left edge** (no `text-anchor`) at positions worked out
  for them, so they stay inside the chart and clear of each other. A style or test that read their anchor needs
  updating.
- **`Meter`: name it with `label`.** For a meter whose name should not be drawn (inside a `Stat`), pass `label` with
  `hideLabel` (#29). (`ariaLabel` is removed in the v1 API freeze.)
- **`Callout` without a `status`** is now a neutral notice (info icon, hairline border, read as a status). If you
  used `status="queued"` or `"idle"` for a plain notice, drop the status (#31).
- **A chrome-styled `ExternalLink` (`label` on it or around it) stays on one line and ends in an ellipsis** when
  short of room, instead of wrapping. In prose it still wraps (#23).
- **`Select`, `ExternalLink` and a `Panel`'s actions now shrink in a flex row** (`min-w-0`). Remove the
  `min-w-0 flex-1` / `shrink-0` workarounds; check that a select you meant to stay wide still is (#23).
- **`TaskGraph`: hovering the selected node no longer dims the rest.** Hovering any other node dims as before (#25).
- **`FactoryFloor`: a `selected` item is never buried** in a pile, as `highlight` already wasn't. Passing the same id
  to both is no longer needed (#24).
- **`Panes`: the rule between panes** is drawn before every pane that follows a shown one, so a collapsed first pane
  leaves no rule at the edge. A custom selector on the old `not-first:` rule needs updating (#37).
- **`Board`:** a drag or touch-hold that starts on a button or form control inside a card no longer lifts the card.
- **`Board` columns are named groups, not landmarks** (`div role="group"`, the title row a `div`, not a `section` and
  a `header`). Two boards with the same column names can now share a page. Styles or tests that select columns by
  `section` should use `[data-column]` (and `[data-part=column-header]` for the title row).
- **`Chat` lists the agent's slash commands.** When the reader types "/" in a chat whose agent advertises commands
  (`state.commands`), the composer offers them. Pass `commands={[]}` to keep the old behaviour, or your own list.
- **React `ChatComposer` no longer controls its textarea through React.** Kitbash writes `value` into the box itself
  and keeps the caret where it was. A parent that refuses an edit (by not updating `value`) no longer reverts what is
  in the box; correct the text by passing the value you want.
- **Svelte `Chat` / `ChatComposer`: `draft` follows the prop.** A new `draft` replaces the text in the box; before,
  it only set the starting text. Bind it (`bind:draft`) or leave it unchanged after mount.
- **`ChatAnswer` has a new member, `{ type: "text", text }`** (a question's free-text answer). A `switch` over
  `answer.type` in your code needs a case for it; TypeScript will point it out.

### Added

- **`ItemGroup`**: a heading with a count over a list that folds after `limit` items (default 3) behind
  "Show N more" / "Show fewer". `count` can be the server's total. The expanded state is the shell's, or yours
  (`expanded` + `onExpandedChange`; `bind:expanded` in Svelte). Unfolding moves focus to the first revealed item. An
  empty group says so (`empty`) (#35).
- **`UsageList`**: usage in rows (a name, already-formatted figures, a share bar, an optional status), as a real
  table with visually hidden headers (`columns`). Below a narrow width the bar gives way to its percentage (#38).
- **`CopyButton`**: copies `text`, then says "Copied" for 2 s with the done glyph, or "Copy failed" until the next
  press, and announces the result. In the core: `createCopy`, `copyWords`, `COPY_CONFIRM_MS` (#39).
- **`Pane collapsed`**: a collapsed pane leaves the grid and the others take its room. Spread `paneToggle({ controls,
collapsed })` on your "Hide side panels" button for `aria-controls` and `aria-expanded`. In the core:
  `panesColumns`, `splitTracks`, `attachPanes` (#37).
- **Board cards:**
  - `reference`: what the card shows and reads (`WO-1093`) in place of its `id` (`todo:keen-brook:skr.md`). The `id`
    stays the key and what callbacks report (#28).
  - `actions: { id, label }[]`: small secondary buttons in the card. `Board` takes `onAction(cardId, actionId)`.
    Pressing one does not select, drag or move the card (#36).
- **`Markdown`:**
  - `onOpen(href)`: the app opens links itself (Electron, Tauri) without a click handler at the document. Only plain
    clicks are taken; a click already handled (`defaultPrevented`) is left alone. In the core: `attachLinks` (#26).
  - `inline`: one line of inline syntax (emphasis, code, links) in a `span`, with no paragraph. For titles, option
    labels and table cells (#30).
- **`Meter hideLabel`** (#29).
- **A chat draft the app holds**, for dictation: `Chat` takes `draft` with `onDraftChange` (Svelte: `bind:draft`).
  The app can write a transcript into the box while the reader types. Sending clears it through `onDraftChange("")`.
  Without `onDraftChange`, `draft` is the starting text as before. In the core: `writeComposerText`, `caretAfter`.
- **A decision card** (#33), built on `ChatQuestion`, so an agent's question and an app's own decision look the same:
  - Options take `detail` (a line on what choosing it leads to; any detail stacks the options as full-width rows) and
    `recommended` (a visible "Recommended" mark, and the primary button when the card holds the view's primary).
  - `ask.other: { label, placeholder? }` adds a free-text answer ("Something else"), answered as
    `{ type: "text", text }`. A blank answer is refused with a message, and focus returns to the box.
  - `decisionQuestion({ title, detail, options, other })` makes the question an app shows on its own, and
    `answeredQuestion(question, answer)` closes it.
  - Over ACP a text answer is never offered (permissions have no free text) and is refused if handed one.
- **A slash-command menu** for `Textarea`, `ChatComposer` and `Chat` (#34): `commands: { id, label, detail? }[]` and
  `onCommand(id)`. Typing "/" lists them above the box and narrows as you type. Arrows, Home and End move through
  the list. Enter or Tab writes `/label ` into the box and reports the command without sending. Escape closes the
  list and keeps the text. The box keeps its textbox role and points at the list with `aria-activedescendant`. In
  the core: `attachCommands`, `commandToken`, `filterCommands`, `commandList`; for chats, `chatCommands(state)`.
- **`Segmented` past five** (#32):
  - `max` keeps that many options as cells and puts the rest in a last "More" cell, a native select drawn checked when
    the value is one of its options.
  - An option's `count` ("25") is drawn in its own fixed-width box, so a ticking count does not move the cells.

### Fixed

- `CycleStrip`: a p50 near the left edge, close to the p95, no longer runs its label off the chart. The labels are
  centred over their lines when there is room, otherwise set either side, and always kept inside the chart and apart
  (`cycleStripLabels`).
- React `Tabs` no longer crashes ("Cannot change the id of an item") when a layout with other tabs replaces it in the
  same place; no `key` is needed. Svelte `Tabs` in the same situation showed no panel; fixed too (#27).
- A `prose` span (inline `Markdown`) takes its size, line height and colour from what holds it, so a title stays a
  title (#30).

### Docs

- **One example app, `example.html`, in place of the three demos.** A simulated software factory in five tabs over
  one simulation, React only, built from the barrels the way an app would be (`src/example/`):
  - **Control Room**: headline stats, the fleet in seven views (`FactoryFloor` with the yard, `AgentCard`s, `Board`,
    `Timeline`, `TaskGraph`, `LoadMatrix` with `UsageList` and `RunTape`, a sortable `DataTable`) switched by a
    `Segmented` with `max`. One selection (a station, an order or an agent) follows you across views into an
    inspector. Beside it, a queue of `AttentionCard`s with the view's one primary action.
  - **Chat**: the foreman, a scripted agent with slash commands, sub-agents, a plan and questions, whose answers
    approve, send back or file work in the simulation. A pull request it asks about and you settle in Review or the
    Control Room is withdrawn from the chat.
  - **Review**: pull requests waiting on you in an `ItemGroup`, each with its `Pipeline`, a `Diff`, checks and notes in
    `Tabs`, approve as the primary action, and "Send back…" in a `Dialog` with a note.
  - **Projects**: per repository, its live orders on a `Board`, its roadmap as a `Timeline` and a `TaskGraph`, and its
    health (`StatRow`, `YieldGauge`, `CycleStrip`, `KeyValues`) in `Panes` whose side panels fold away.
  - **Settings**: the model tier as `Choice` cards, policies as `Switch`es, a budget in an `InputGroup`, notifications
    drawn from a JSON Schema with `SchemaForm` and read back with `readSchemaForm`, and a reset behind a `Dialog`.
  - Tabs are links with `#tab/arg` hashes, so every view can be linked to (`#control-room/board`, `#review/418`).
    `?pace=0` plays the foreman without pauses.
  - `npm run a11y` audits every Control Room view and the other four tabs in both themes, with a question open and
    answered, the dialogs open and a form showing a mistake.
- **A new README with pictures**: a light and dark view of the example's Control Room, the factory floor running, the
  example's chat, the project views and the charts (in `docs/assets/`), then a quick start, usage in each shell and the design rules.
  The long sections moved into guides, each linked from the README: `docs/acp-chat.md` (Chat over ACP, and a chat
  without it), `docs/components.md`, `docs/checkout.md` (a checkout or submodule, and the theme helper),
  `docs/tauri.md` and `docs/verification.md`. The tests that hold the chat wiring sample word for word now read
  `docs/acp-chat.md`.
- `docs/components.md`: opening links in an Electron or Tauri app (#26); a notice in "A toast or a callout" (#31);
  "Decisions, commands, and more views than cells".
- `docs/acp-chat.md`: a draft the app holds.
- Docs pages: a GitHub rate-limit notice, a one-line Markdown title whose link the app opens, an item group, a usage
  list, a copy button, side panes that collapse, board cards with references and actions, a decision, a composer with
  commands and dictation into its box, and a segmented control with more views than cells. Both pages keep the top
  bar inside a 320 px screen.

## 2026-12-15: round one, `f13966a` (Works feedback #1–#22)

### Upgrade notes

- **Scroll containers are positioned.** Every scroller in Kitbash (`AppFrame` regions, `Panel` bodies, `DataTable`,
  `Dialog` body, `Tabs`, `Board`, `CodeBlock`, `Diff`, `LogStream`, Markdown tables, `ScrollFollow`, the chat plan)
  is now `relative`, so screen-reader-only text inside it cannot make the page scroll away (#1). An absolutely
  positioned element of yours inside one of them is now placed against the scroller.
- **`IsoScene` frames its labels.** The viewBox grows to include every `isoLabel`, so a label near the edge is no
  longer clipped (#4). A scene whose labels reached past the edge is drawn slightly smaller in the same box.
- **`Board`**:
  - It scrolls inside its own width (`@container`) and never widens its pane. Its column minimum follows the board's
    width, not the window's (#20).
  - The scroller is a labelled tab stop, so it can be scrolled from the keyboard.
- **`TaskGraph` markup changes when it can be selected** (`onSelect` or a node `href`): the SVG becomes a group of
  buttons and links. Without those props the markup is unchanged (#9).
- **`StatusLamp`**: a lamp whose label is hidden now reads your `label`, not the bare status word.
- **`Chat`**: `onStop` and `onAnswer` are optional. Without `onStop` a running turn shows a disabled secondary Send
  instead of Stop (`composerState({ stop: false })`, which also returns `disabled`) (#6).

### Added

- **Chat without ACP** (#6):
  - `upsertMessage` / `upsertMessages` take whole messages (`{ messageId, from, text | parts }`). They replace a
    message in place by id, confirm the reader's own copy, and return the same state for the same input, so polling is
    safe. See "A chat without ACP" in `docs/acp-chat.md`.
- **An extensible composer** (#7, #18):
  - `Chat` takes `composerStart` and `composerEnd` slots and a `composerHint`; `ChatComposer` takes `hint`.
  - New `mic` icon.
- **`Panes` / `Pane`**: regions side by side that each scroll, stacking in order below 48rem of their own width (#8).
- **`TaskGraph`**: `onSelect`, `selected`, and `href` per node (a native link). It answers click, Tab, Enter and
  Space (#9).
- **`FactoryFloor` and `IsoScene`** (#19):
  - Stations and items can be selected (`onSelect`, `selected`).
  - `fit` fills the container's width.
  - `isoLabel` takes `select` and `selected`.
  - In the core: `selectable.ts`, with `attachSelect`, `selectButton`, `selectArea` and `selectTarget`.
- **`AttentionCard`**: status lamp, title, detail, badges, actions beside the title, and a body that opens.
  `attentionPrimary(items)` picks the one card that holds the view's primary button (#12, #10).
- **`Collapsible`**: a section that opens and closes with actions beside its title that stay pressable (#16).
- **`ExternalLink`**: a link out with the external icon. It takes `schemes` for app links and `onOpen` for an app that
  opens links itself (#13).
- **`StatRow`**: stats with hairlines between them, 2 to 4 across by the row's own width (#14).
- **`createTheme`**: the page's theme. It follows the system until the reader chooses, and keeps the choice under a
  `storageKey`. Use `useTheme(theme)` in React and `themeState(theme)` in Svelte (#15).
- **`Input suggestions`**: a list of values offered as the reader types, using the native datalist (#21).
- **Board cards**: `href` makes the title a link; `badges` are `{ label, tone, variant, href }` (#20).
- **`Markdown schemes`** and `safeHref(url, schemes)`: the app's own link schemes (`tower://`) are kept.
  `javascript:`, `data:`, `file:` and the like are always refused (#2).
- **`styles/fonts.css`**: the seven font files in one import (#5).
- **`kitbash.css`** declares `@source ".."`, so Tailwind generates Kitbash's classes wherever the folder lives (#5).

### Fixed

- `Markdown` dropped links with a custom scheme (#2).
- An `isoLabel` at the edge of a `FactoryFloor` (`layout="line"`, small `unit`) was clipped (#4).
- Screen-reader-only text inside an unpositioned scroller could make the page scroll by itself (#1).

### Docs

- README:
  - "From a checkout, in a Vite, Electron or Tauri app": the alias, `dedupe`, the two CSS imports, and when to pin
    React's types (#5).
  - "Your states, in six words": mapping an app's states onto the six statuses, and why needs-you work goes in a queue
    rather than a seventh status (#11).
  - A queue of `AttentionCard`s keeps one primary button (#10).
  - "A toast or a callout" (#22).
  - "A chat without ACP" (#6).

### Tooling

- The rule checker:
  - Reads a hex value as a colour only where a colour is expected, so `"#431"` passes (#3).
  - A new `scroll-anchor` rule fails a scroller that is not positioned (#1).
- `npm run a11y` fails a page whose screen-reader-only text sits in a scroller it is not positioned against.
- Vitest and Prettier skip `.claude/` (coding agents' worktrees).
