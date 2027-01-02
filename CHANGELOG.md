# Changelog

Kitbash is copied into your repository (shadcn registry or a checkout). Releases are tagged on GitHub (`v1.0.0`), and
the registry can be read from a tag as well as from `main` (see the README's Quick start). Each entry names the
feedback item it answers (`#12`), from the notes written while building Works. **Upgrade notes** list what can change
an app that already uses Kitbash; read them before you pull.

## Unreleased

A bug hunt on the isometric kit at 1.0.0 (depth order with roaming movers, labels at every unit, motion across updates,
every input, three browsers) found 30 problems, and a second hunt on the fixed kit found 14 more (with three found in
review), and a third round cleared what the reviewers left. A third hunt found 14 more, mostly in `PanZoom`, and four
more turned up in review. A fourth hunt found 14 more, mostly edge cases, and three more turned up in review. A fifth
hunt found 5, and review turned up 4 more. A sixth hunt found 7, and review turned up 5 more. A seventh found 3, and review turned up 1 more; an eighth found 3, and review turned up 1 more; a ninth found 5, and review turned up 1 more. These are the fixes.

### Upgrade notes

- **Depth order.**
  - `isoStation({ variant: "gate" })` with a depth below about 1.62 now draws a narrower strip: 0.38 at depth 1.3,
    widening to the full 0.7 at 1.62. The post, boom, rest and lamp stay where they were. Deeper gates, including
    FactoryFloor's, are unchanged.
  - In scenes with movers on several clocks, a copy may now be drawn at a different place in the order where a loop
    used to be broken. The keys of copies are unchanged.
- **FactoryFloor labels**, with or without `items`:
  - Labels may stand taller or lower, or hang left of their pole (`side: "left"`). On every floor they keep clear of
    the codes, and each label's place allows for its widest default second line.
  - With `items`, they also keep clear of every place work can rest, whether or not anything rests there. At units
    16–20, with eight or more stations, the stack of poles can be much taller.
  - Counts may move. The crew at a turned-into scanner, gate or arm stands 0.8 out instead of 0.3.
  - A label's plate still narrows to its own words, so a left-hung plate's left edge moves with them while its pole
    stays put.
  - Where a label's pole ran up through another label's point, pole or plate (in a U, mostly at units 12–32), the
    label now stands lower, on its other side, or on a pole that steps across (see `isoLabel`'s `step` under Added).
    A stepped label draws a `path` (key `step`) from its point, and its `leader` line starts 6 px above the point,
    where the step ends. Floors whose labels came within 2 px of no other label draw exactly as before.
  - At units below 12, a floor whose labels could not all be kept clear now hangs every label to the right of its pole,
    on poles that may step up to 120 px across, and the stack of labels can stand much taller. Floors whose labels
    were all kept clear, and every floor from unit 12 up, draw as before.
  - In a scene whose `unit` differs from `factoryFloor`'s, codes, labels and counts follow the scene's unit, and codes
    may disappear. Pass the same `unit` to both to keep the old drawing.
  - Pinned snapshots of floors need re-pinning.
- **FactoryFloor rows follow arrival order.** An app that relied on the order of `items` to set a crate's place in its
  row (to put urgent work first, say) will see crates keep their places instead. Call `arrivalOrder` yourself, or sort
  after it, if you need another order. Crates on show carry a new `data-place` attribute, so markup tests of a floor
  with `items` change.
- **Stopped movers.**
  - A stopped FactoryFloor's carts are now paused movers rather than still parts at parking. They are drawn where they
    stopped, and the scene may draw more than one copy of a cart.
  - Every copy of a mover carries `data-mover` (its key, `k:<key>`, or its place in the scene), and copies of movers on
    one clock whose order with each other turns on how far apart they are also carry `data-line` (and so does what such
    a mover draws apart from itself on its route, a drone's mark on the floor). Markup snapshots of scenes with movers
    change; the drawing is otherwise the same.
  - Movers in one line that set off together while they stand apart otherwise than their clocks put them (carts on one
    circuit whose `delay` and `progress` disagree, the first time they run) now step to their clocks' spacing as they
    set off instead of gliding there over a few seconds. A mover that sets off while others of its line run joins
    their clock at once instead of catching up. Movers in no line (FactoryFloor's carts, crates on separate belts, a
    cart on a route wholly in front of another's) catch up as before.
  - Held movers on one cycle held by different objects are now ordered against each other as if they stopped
    together, where neither stays wholly on one side of the other's route. A scene with several such movers (crates on
    two stopped belts of one period whose routes overlap on screen) may draw their copies in another order or cut them
    otherwise.
  - A stopped `isoCrane` trolley now carries a paused `iso-travel` animation and a base transform at `progress`,
    instead of a static translate. It draws in the same place, give or take a subpixel. Under reduced motion a running
    crane's trolley stands at `progress`.
  - Reduced motion now also sets `transition-delay: 0s`, so delayed transitions in a scene happen at once.
- **Inputs that used to draw something now throw:**
  - a negative `isoFloor` `size`, an `isoCrane` `width` ≤ 0, an `isoLane` `size` ≤ 0, an `isoScene` `unit` ≤ 0 or a
    negative `extent`;
  - a `FloorStation.queue` that is negative or not finite;
  - a `FloorStation.label`, a `title` or a `detail` that is not a string, or an item with no `id`;
  - any status, tone, fill, variant or axis word outside its vocabulary;
  - an `isoStack` whose `count` and `max` are both Infinity.

  Map server data onto `Status` (and the other vocabularies) at the edge of your app. Shares and counts that were
  already safe draw as before: a NaN `load`, `level`, `progress` or `traffic`, rack `bays`/`count`, tower `floors`,
  belt `items`, `rovers`, and an `isoStack` `count` or `max` that is NaN or Infinity.

- **Same ids.** `FactoryFloor` with `onSelect`, or a `selected` that is not null, throws if a station id equals an item
  id. Prefix one of them (`"stage-2"`, `"job-2"`).
- **Error texts changed:** `isoZone` `size`; `isoStation` `size` (now "must be finite and at least …"); `isoCrane`
  `span`; `isoConveyor` `length`/`period`; `isoArm` `at`/`pick`/`place`. New errors end with `(got <value>)`.
- **Themes on an inner element.** To restyle the light theme of an inner element that carries `data-theme`, set your
  `--bl-*` values on `:root, [data-theme="light"]`, not on `:root` alone. A `--color-*` you re-point yourself (which
  docs/theming.md advises against) applies on the page but not inside such an element.
- **Wide details.** A label whose `detail` has CJK, Hangul, full-width, emoji or other non-Latin signs now has a wider
  plate, which in FactoryFloor can raise the label's pole. Labels with only Latin, Greek or Cyrillic details draw
  exactly as before, unless the detail holds combining marks (an accent written as a second sign), joined emoji or a
  flag: those count as the one sign they draw, so the plate may be slightly narrower.
- **FactoryFloor labels and crews.** Where a station label covered a crew (`agents`), it now stands elsewhere: on a
  taller pole, or hung on its other side, so the scene can grow taller (the visual catalogue's U at unit 24 is 20 px
  taller). Floors without `agents`, or whose labels came nowhere near a crew, place their labels exactly as before.
- **FactoryFloor frame.** A floor whose leftmost or rightmost label sets the frame can have a `viewBox` (and without
  `fit` a `width`) a few px wider than before: room for that label's widest words, so the frame no longer changes as
  statuses and loads do.
- **Repeated station ids.** A `FactoryFloor` whose `stations` repeat an id now throws: give each station an id of its
  own.
- **`arrivalOrder` returns copies.** If you call `factoryFloor` yourself, it now gets new objects holding only `id`,
  `at` and `status`. Compare items by `id`, not by identity, and do not expect other fields you put on an item to come
  back.
- **Floor markup.** A floor's tracked crates carry an `opacity` in their style and transition, and the newest crate
  buried in a pile is drawn under the top one. Tests that pin a floor's markup need re-pinning; nothing else on screen
  changes.
- **`isoArm`'s ring** is now a part of its own, in the pedestal's `apart`, keyed `${key}-floor`. On the floor it is a
  ground marking; on a raised `at`, or in an `isoGroup` raised off the floor, it is a flat part on what the arm stands
  on. The pedestal part (`${key}-base`) no longer draws it, and an arm station draws it on its pad. An app that read
  the ring from the pedestal's markup, or styled `-base`, should look at the `-floor` part instead.
- **FactoryFloor frame, again.** On a floor that is not `selectable`, every label now counts its focus ring in the
  frame, so the frame stays still as `selected` changes. Where a label sets the frame, the `viewBox` (and without `fit`
  the `width`) can be up to 3 px larger than before.
- **Agents at small units.** Under unit 32, `isoAgent`'s antenna, its ball (the status lamp) and its bob shrink in
  proportion to the unit; from 32 up nothing changes. A moving agent's group carries `--iso-bob` in its style, and the
  `iso-hover` keyframes read it (default 3px). An app that copied the `kitbash.css` keyframes needs the new `iso-hover`.
- **Queue piles at a turn.** Where a U turns into a scanner, a gate or an arm, that station's queue pile (`queue`)
  stands 0.3 units further out.
- **FactoryFloor carts park and start in new places.** On floors with 2 or 3 `rovers`, the first cart parks halfway
  along its aisle, the second a sixth of the way and the third five sixths; the second cart's delay is a third of its
  trip, also with 2 carts; on a line with a `title`, the first cart starts slightly further left. Floors with one cart
  are unchanged. A `line` floor still gets deeper for a second and a third cart, so the drawing moves in its frame when
  `rovers` changes; the carts keep their places on the floor.
- **Buried crates are in the markup.** Every crate buried in a pile is drawn by `isoLane` as a `<use>` of a drawing of
  its look in the lane's `<defs>`. Tests or scripts that read crate markup should resolve `use` and skip `<defs>`.
- **Ground markings in a raised `isoGroup`** are now one element, keyed `${key}-ground` (unkeyed if the group has no
  key). Before, each was its own element in the ground layer, keyed `${groupKey}/${partKey}`. The marks inside keep
  their own keys; groups on the floor are unchanged. An app that found one of these markings by its old key should look
  inside the `-ground` element.

- **Focus rings and selection outlines keep their width on screen.** The rings drawn by `selectArea` and crates, and
  the selection outlines of stations and crates, now carry `vector-effect="non-scaling-stroke"` and an inline
  `stroke-width`. A `stroke-width` you set on them from your own CSS no longer applies: override the inline style, or
  draw your own ring with `screenStroke`. In a scene with `fit` drawn smaller or larger than its own size, they are now
  2px (a crate's 1.5px) on screen rather than scaled with the scene.
- **A press holds a `PanZoom` still.** While a press is held on its content, a glide under way stops where it is drawn,
  and a spotlight or a fit waits until the press ends (and happens then if the press was only a click).
- **Movers spread by `delay` stand somewhere else when still.** A mover that has a `delay` and no `progress` now
  stands where its `delay` puts it, not at its route's start, with reduced motion while it runs, and, held by an object
  (a convoy), before it has run, with motion on too. In FactoryFloor this moves only the second and third worker of a
  crew a little along their short walk. To keep a mover at its start, give it `progress: 0`. `setRouteStatus` now
  always returns a `progress` when it sets a mover off (`0` if it had none), and with `{ reduced: true }` stopping a
  mover that had no `progress` writes the place its `delay` gave it into `progress`. An app that compares these props
  by value will see the new field.
- **Inputs that used to draw something now throw.** `IsoScene` without a `label`, or with `""`, whitespace only or a
  non-string, throws: give every scene a label that says what it shows. An `isoLabel` (or a part's `label`) with
  `select` and an empty title, no `status` and no `detail` throws: give a label you can press a title. `FactoryFloor`
  with `label={null}` or another non-string throws: leave it out for the default name.
- **Iso label markup.** The title and detail `<text>` elements gained `data-part` attributes. Anything that compares
  the markup exactly, such as a snapshot or a hash, needs updating.
- **Movers in a group's box.** A mover passing through an `isoGroup`'s box, but not through any of its parts, may now
  be drawn at a different place in the order: in front of or behind the whole group, as the parts it can overlap say.
  Markup, keys (`group/key` for a grouped mover) and the group's `footprint` and `height` are unchanged.
- **Lapped travels you wrote.** With motion reduced, a `lapped` travel's still copy is now expected in the lap its
  clock is in at the page's time 0, not always the first, as `IsoTravel.copy` now says. Movers whose `delay` lies
  within one cycle are unaffected.
- **PanZoom and CSS motion.** Something that moves by your app's own CSS transition or `@keyframes` animation is no
  longer set aside while a `spotlight` measures it. The view stays where it is and follows it once its transition or
  animation ends; in Chrome and Firefox it used to go straight to where it would stop.
- **Focus ring geometry.** A `FactoryFloor` or `isoLane` crate's focus ring and selection mark are now evenly spaced
  hexagons, drawn round the crate's middle by a CSS `transform: scale(...)` on the `polygon` instead of their own
  `points`. At 100% the ring is 6 px out all round (it was 8.3 px at the top and sides and 4.2 px at the bottom, at unit
  32), the mark 2.5 px. If you restyled these polygons, do not set a `transform` on them. The ring `rect` that
  `selectArea` draws now carries `x`, `y`, `width`, `height` and `rx` in its `style`, as CSS `calc()` with
  `var(--pan-zoom-scale, 1)`, which override its attributes: restyle its geometry in CSS.
- **Selected labelled parts.** A part whose `label` is `selected` now draws an extra `<polygon>` (key `selected`) after
  its body, inside the body's press target (`data-select`). With no `select` on the label, its body is wrapped in a
  `<g>` while it is selected. Pinned snapshots of selected labelled parts need re-pinning.
- **Label order.** Among labels you place yourself, the selected one now comes last in the markup. Its button moves to
  the end for Home/End and for screen-reader order; focus stays on it. FactoryFloor's labels keep line order.
- **Mast rings.** A running `isoMast`'s rings no longer carry `vector-effect="non-scaling-stroke"`. Their group sets
  `--iso-ring-w` and their line follows the drawing's scale, so in a `PanZoom` zoomed in they are drawn thicker.
- **Stacker styles.** A running stacker's `--iso-dx`, `--iso-dy` and `--iso-lift` became `--iso-stack-dx`,
  `--iso-stack-dy` and `--iso-stack-lift`, with an inline `transform` and `transition`. The carriage runs the
  `iso-stack` loop, and the `iso-lift` keyframes are gone. kitbash.css registers `--iso-stack-at`, `--iso-stack-dx`,
  `--iso-stack-dy` and `--iso-stack-lift` with `@property`. Restyles or tests that read the old names need updating.
- **Movers passing a group with moving parts or nested groups.** A mover passing an `isoGroup` that holds a moving
  part (a drone, a cart, a belt's crates), or a nested `isoGroup` with a label, a zone or a roaming mover, may now be
  drawn at a different place in the order. It may also get a different number of copies: where it had `c-0` and `c-1`,
  it may now have one, keyed `c`. Markup snapshots of such scenes need updating. Props and defaults are unchanged.
- **Stacker place.** A running `isoRack` stacker's group now has a `data-place` attribute naming the slot it stores
  into. Nothing changes on screen; update markup snapshots that include it.
- **Chosen outlines.** The ink outline (the `polygon` keyed `selected`) of a selected hand-placed `isoStation`,
  `isoTower` or `isoRack`, and of a chosen `FactoryFloor` press, is a different polygon. Update markup or screenshot
  snapshots that show one.
- **Chosen outlines are their own part.** A chosen part's outline `polygon` is no longer the last child of the part's
  own group: a part of its own draws it just after the part, keyed `<key>-selected` (on `FactoryFloor`,
  `<station id>-selected`). With `select` (or a selectable `FactoryFloor`) it sits in its own `[data-select]` target for
  the same id. A chosen part with no `select` no longer gets a group put round its body. Choosing or unchoosing leaves
  the body's markup untouched, but neighbouring parts may change places in the drawing order where they were free to.
  Update markup snapshots and any code that looked for the outline inside the part's element.
- **`isoCrane` returns nine parts instead of five.** Each end frame is now its two legs and its crossbar, keyed
  `<key>-far-a`, `<key>-far-b`, `<key>-far-bar` and the same for `near`; `<key>-far` and `<key>-near` are gone. Code that
  counts the crane's parts or finds a frame by key needs updating, and screenshots of a crane over a belt laid along its
  span change.
- **Fewer mover copies.** A packed belt, belts that meet on screen, a stopped belt and a one-way convoy render fewer
  copies of their movers, so the copies' keys (`<key>-crate3-1`) and visibility keyframes change. Update snapshot tests
  of scene markup; what is drawn does not change.
- **Stacker values in grid units.** The stacker's inline `--iso-stack-dx`, `--iso-stack-dy` and `--iso-stack-lift` are
  plain numbers in grid units (`-0.866`, not `-34.6px`), and a new `--iso-stack-u` (the scene's unit in px, never
  transitioned) sits on the stacker group and its carriage; the transforms multiply by it. kitbash.css registers the
  three as `syntax: "<number>"` with `initial-value: 0`. If you copied kitbash.css, take the new `@property` blocks: the
  old `<length>` registration does not draw the stacker's run.
- **FactoryFloor labels with `items`.** With `items`, labels keep clear of all three crew places at every station,
  staffed or not. On a floor where a station has fewer than three `agents`, labels can stand higher or step aside once,
  and the frame can grow with them; reshoot screenshot tests of such floors. Without `items`, labels still keep clear
  only of the crew there now.
- **Outline placement in `drawOrder`.** A chosen part's outline (`<key>-selected`) is now placed once the rest of the
  scene is sorted. It is still just after its body when nothing else is near, but a test that pinned its index among
  other parts may see it move. Choosing a part can also change the listed order of parts that never overlap on screen,
  so a test comparing `drawOrder` with and without `selected` should ignore those pairs. A group holding a chosen part
  is ordered by its box without the outline, the same as unchosen. A part behind a chosen part on supports may be listed
  before `<key>-selected` together with its legs or stilts, and a part in front of it after it.
- **`PanZoom` `spotlight`: visible copies and loops.** When some of the elements carrying the spotlit id are hidden
  with `visibility`, the view now frames only the visible ones (all of them if none is visible, as before). A spotlit
  element that moves by an endless running animation (on it or on what holds it) is now followed every frame, where
  before it was framed once where it was measured. If your own content puts a `data-select` id inside a looping CSS
  animation that moves it and you want the view still, spotlight an element outside the loop.
- **`attachSelect` held presses.** In every selectable drawing (`IsoScene`, `FactoryFloor`, `TaskGraph`), a pointer
  press that went down on something selectable and was let go within 8 px now selects it even when the click lands
  outside it, because the drawing moved or swapped elements under the hand. Before, such a click selected nothing.
  Clicks from the keyboard or from script are unchanged.
- **Arrow keys in a selectable drawing.** An arrow now goes to the nearest thing that lies more that way than across
  (or in line with it), so a few presses between things that stand diagonally go somewhere else (in the docs'
  `FactoryFloor`, 4 of 52). Nothing to do unless a test pins a particular arrow path through such a scene.
- **`Board` drags carry their own type.** A card's drag now carries `application/x-kitbash-card` as well as
  `text/plain`, and `Board` ignores `dragover` and `drop` without it. A test that fires synthetic drag events at a
  `Board` should pass the `dataTransfer` from `dragstart` on to `dragover` and `drop`. Code that reads `text/plain` from
  a dropped card is unchanged.
- **Spotlight on large things.** `PanZoom`'s `spotlight` on something large (more than about two fifths of the frame
  at the fit) now shows it less close, so that all of it is in the frame.

### Added

- **Movers you can select.** `isoRover` (a cart or a drone) and `isoAgent` (walking a route or standing) take `select`.
  A press on the mover selects that id through `onSelect` (`IsoScene`, `attachSelect`), wherever it is on its route.
  Each copy the scene draws carries the id, and only the copy on show takes the press. The press area reaches 4 px past
  what the mover draws and is at least 24 px each way, and a press that stays put selects what it went down on even
  when the mover drove on from under it, so a moving cart can still be pressed. A mover is not a keyboard stop: give the
  same id a control too, such as a list or `Segmented` beside the scene, or a label with `select`.
- **A `PanZoom` spotlight follows a mover.** Give a `PanZoom` the id of a running cart, drone or agent as its
  `spotlight` and the view moves in on it over 700 ms, then keeps it in the middle of the frame every animation frame,
  at one scale chosen from its size. A label that selects the same id is not what the view follows. Spotlight another
  mover and the view moves over to it. Following stops at once when the reader takes the view (Fit gives it back), the
  spotlight goes, the mover stops (it is then framed where it stands), the frame or the tab is hidden, or the frame is
  cleaned up, and it pauses while the frame is scrolled out of sight. Nothing runs while nothing that moves is
  spotlit. With `prefers-reduced-motion` the movers stand still and the view frames one where it stands; turned off
  again, following picks up. Both docs pages show this in panel I-26.
- `attachWorkOrderList(root, { onSelect })`: the DOM controller behind `WorkOrderList`, for an app that renders
  `workOrderList()` itself. It routes row presses and keeps keyboard focus in the list. Attach it once and call the
  cleanup function it returns.
- `attachDataTable(root, { onSort, onSelect })`: the DOM controller behind `DataTable`, for an app that renders
  `dataTable()` itself. It routes header and row presses and keeps keyboard focus in the table. Attach it once and call
  the cleanup function it returns.
- `isoCritter({ at, name, status, pose, size, select })`: a critter standing on the floor of a scene, for the worker
  beside its station. It is the critter `critter()` draws from the same name, whole, scaled with the scene's `unit`
  (`size` is in world units; default 1.5, the 48 px critter at unit 32) and drawn in the detail of the critter size
  nearest to that. `seed`, `kind`, `traits`, `kit`, `paint` and `still` pass through. With `select`, a press on it
  selects that id, as a press on a labelled part's body does; give the id a button too (a label with `select`).
- `PanZoom` (React and Svelte), for a scene larger than its panel: the frame fits its content until the reader moves
  it; a drag or the wheel pans, a pinch or Ctrl/⌘ + wheel zooms about the pointer, and −, + and Fit are buttons in its
  corner (with the keyboard on them: arrows, `+`, `-`, `0`). The click that ends a drag is swallowed, so panning
  selects nothing. `spotlight` (a `data-select` id) glides the view to that thing while the view is not the reader's.
  `onViewChange` reports `{ scale, fitted }`; `maxZoom` limits zooming in. In the core: `attachPanZoom`,
  `panZoomControls`, the `PAN_ZOOM` class recipes, and the pure helpers `fitView`, `zoomRange`, `zoomAbout`, `panBy`,
  `pinchView`, `wheelZoom`, `isDrag`, `spotlightView`, `revealView`, `keepInFrame`, `viewTransform` and `zoomPercent`.
- `isoRover` takes an optional second argument, `{ held }`, for a cart of your own that should stop where it stands
  and catch up with the page's clock when it starts again. `held` is an object (null is as not given). Give carts that
  stop together, such as a convoy on one circuit, the same object: they are drawn in order with each other where their
  `progress` puts them before they have run, and wherever they stop. Carts on one cycle each held by an object of its
  own are drawn in order with each other too, before they have run and wherever one change stops them all; stopped at
  moments of their own, only where one stays wholly on one side of the other's route. (Carts whose `delay` and
  `progress` put them apart differently move to the spacing their clocks give them as they first set off, each as
  little as it can. Give carts on one circuit a `progress` that agrees with their `delay` and they set off without a
  step.)
- `arrivalOrder(items, before)`: the pure helper FactoryFloor uses to keep each station's row in the order crates
  arrived, for an app that draws with `factoryFloor()` directly.
- `isoLabel({ step })`, and a part's `label.step`: the leader rises 6 px from the point, steps across that many px
  (negative: to the left) and rises on to the flag. For a leader that would otherwise run through something in its
  way; FactoryFloor uses it where a label's pole cannot rise straight past another label.
- `IsoLaneCrate.place`: a lane's crate can name where it rests (drawn as `data-place`); it glides only when that
  changes.
- `screenStroke(px)`: attributes for an SVG line `px` pixels wide on screen however the drawing is scaled. Use it for
  focus rings and selection marks of your own, alongside `SELECTABLE_RING_CLASS`.
- `revealView(view, box, frame, margin, avoid)` takes an optional `avoid` list of `PanZoomBox` boxes (a new type) to
  keep what it reveals clear of.
- `PanZoom`'s content carries `--pan-zoom-scale`, the scale it is drawn at. It is written at most every 120 ms while
  the scale changes, because each write restyles the whole content.
- A label you place yourself (`isoLabel`, or a part's `label`, such as `isoTank({ label })`) takes `details`: the other
  words its second line may show, for example `details: ["100%"]`. The label keeps room on screen for the widest of
  them, so a scene whose label reaches past `extent` no longer moves each time a ticking `detail` changes width: inside
  `PanZoom` the content stays put, and with `fit` the drawing stays at one scale. The plate is still drawn for the
  current `detail`. FactoryFloor's labels already worked this way and now use the same prop.
- An iso label's two lines carry `data-part="title"` and `data-part="detail"`, so you can restyle them with
  `[&_[data-part=detail]]:…`.
- `IsoTravel.still`, optional: for a mover you write, the fraction of its cycle where it stands with motion reduced.
  Leave it out when that is `clock.delay ÷ clock.seconds`.
- A theme set on an inner element now themes everything inside it: `createTheme({ root: panel })`, or `data-theme` on
  any element, gives a dark panel in a light page or a light panel in a dark page, nested too, charts, scenes and
  critters included. Give that element a ground (`bg-paper` or `bg-surface`). The `dark:` variant and `tx-grain` still
  follow any dark ancestor (docs/theming.md).

### Fixed

- After `chat.reset()` or a new `chat.start()`, late `setOption` replies no longer change the model or
  add a failure notice, even when the session id is reused.
- `themeFromCss` reads a selector anywhere in a list such as `:root, [data-theme="light"]`, so `checkTheme`
  checks the colours in that rule.
- `@kitbash/react` now builds with the ES2017 target of a fresh Next.js app. `checkTheme` still reads
  `var()` fallbacks written over several lines.
- **Depth order with roaming movers.**
  - When the draw order has a loop with no right answer (three things each partly in front of the next, such as a
    drone skimming a mast's rings), the scene now breaks it among those pieces only. Movers elsewhere in the scene no
    longer jump ahead of things they stand behind.
  - When a loop runs through movers' copies, the scene gives way first on the order between movers on different
    clocks, and only then between movers that keep time. Two workers on one clock no longer swap places for a moment
    when unrelated drones are added.
  - A mover that shares a clock with one running more laps of the shared cycle is now checked as often as that one, so
    a brief pass between them is no longer drawn in the wrong order.
  - With `prefers-reduced-motion`, an `isoRover`, a roaming `isoAgent` or a belt's crate whose cycle is shared with a
    mover on another clock now shows the copy for where its `progress` puts it. A cart parked behind a shed is no
    longer drawn on its roof.
  - An `isoStation` with `variant: "gate"` and a depth of 1.3 to about 1.6 no longer draws its post or rest over a
    worker or cart passing in front.
- **FactoryFloor labels, counts and crews.**
  - With `items`, station labels no longer hide the work queued or resting at a station, or take its clicks. This
    includes the back row of a U at units 16–24 and the work on a front-row dock.
  - Labels no longer cover a station's code. A label that would need a taller pole hangs to the left of it instead,
    where that keeps it lower.
  - A label's pole no longer runs up through another label's point, pole or plate. In a U, the front row's stations
    stand right under the back row's on screen, so with presses, scanners, arms or gates, and with some mixes of
    variants (seven or eight stations at units 16–24, or a wide CJK detail at 24), a front-row pole rose straight
    through the back-row label's point and pole, less than a pixel from it. Every label's pole and point now keep 2 px
    from every other label's point, pole and plate, at units 4–48, in a line or a U, with Latin, CJK or emoji words.
  - Below unit 12, a label's pole no longer runs through another label's point, pole or plate either. At units 4–10
    the labels stand far taller and wider than the stations, and a pole that had stepped round the point over it could
    take the room the next pole needed (62 of 1,500 random floors; five scanners in a U at `unit={7}`). Where that
    happens, the poles are now swept from right to left, each stepped across just left of the one before it and hung
    to its right. Below unit 4 this is not promised: from about 3.7 down, no layout keeps them clear on every floor
    (where a U turns, a gate's lamp stands less than a pole's first 6 px rise under the dock's point over it). The
    docs now name 4 as the floor, which leaves a margin.
  - Below about unit 11.5, the ring inside a belt's turn (`isoConveyor` with `points`, FactoryFloor's corners) and on a
    turned station's table no longer gets a negative radius (`r="-2.6"` at unit 4), which browsers report as an error.
    It is left out where it has no room.
  - Labels stay put as work arrives at or leaves a dock where the line turns, and as a station's status or load
    changes.
  - A pile's count no longer stands on a station's code, or on the station before its pile.
  - Where the line turns into a scanner, a gate or an arm, its crew no longer stands on the station's code or on the
    queue's pile.
  - `factoryFloor()`'s parts placed in an `IsoScene` at a different `unit` are drawn for that unit: codes on all
    stations or none, labels and counts placed for it. Before, the guide's yard at `unit={22}` painted every code but 02.
- **Motion over time.**
  - A scene shown from a hidden box (a closed Collapsible, a pane), or one whose reader turns reduced motion off, now
    runs its loops on the page's clock, in step with the rest of the page (`attachMotion`).
  - A stopped mover stops where it is: a belt's crates, FactoryFloor's carts (`rovers`) and an `isoCrane`'s trolley.
    Set going again, it catches up with the page's clock over a moment rather than jumping.
  - Carts given one `held` object are drawn in the right order against each other once they have run and stopped,
    whatever their `delay` and `progress`. Before, two carts on one circuit (period 8, delays 0 and 4, progress 0 and
    0.1) stopped 5.2–5.75 s into their cycle were drawn the wrong way round. Such carts each get one more copy, for
    where they stand before they have run. And `attachMotion` shows the copy for where a stopped cart stands when the
    scene cuts its copies otherwise as it stops, when the renderer moves them, and after it stood once before.
  - A stopped mover stays where it stopped when an update gives it a copy it did not have (a part added beside its
    route while it stands): the new copy stands with its others (`attachMotion`). Before, the new copy stood where the
    mover's `progress` puts it, so the cart was drawn twice, or jumped there.
  - A stopped mover also stays where it stopped when an update makes every copy of it anew (a drone alone is drawn as
    one copy, and as several once a tall part stands by its route, so all its keys change), and when that happens in
    the update that stops it or sets it off. Each copy names its mover (`data-mover`), and `attachMotion` keeps where
    each mover stands by that name. Before, it jumped to where its `progress` puts it. A new copy of one of two carts
    on one circuit with the same `progress` no longer stands where the other cart stopped, nor a cart new in one of two
    scenes rendered into one element (without a shell) where the other scene's cart of the same key stopped.
  - Movers on one clock whose order with each other turns on how far apart they are (carts on one circuit, a drone over
    them) set off as one (`data-line`): each as far behind its clock as the others, so they stay in order, running or
    stopped, while they come back onto it. Before, carts whose `delay` and `progress` put them apart differently each
    came onto the clock at a pace of its own the first time they set off, and for up to 2.7 s of an 8 s cycle were drawn
    in the wrong order, or drove into each other. They now move to the spacing their clocks give them as they set off,
    each by at most half of what the two spacings differ by (for two carts). A mover that sets off while others of its
    line run goes on their clock at once. One that stays wholly on one side of the other's route is in no line: it is
    drawn in order however far apart they are, and catches up on its own, without a step. A drone's mark on the floor
    sets off with its drone, step and all, and stays under it; and a drone's rotors, which spin while it stands, are its
    own, not others of its line already running (it would have gone onto the clock at once).
  - Carts on one cycle held by objects of their own (each `isoRover` given its own `held`) are drawn in order with each
    other before they have run, and wherever one change stops them all. Before, they were ordered only where one stayed
    wholly on one side of the other's route, so two such carts on one circuit could be drawn the wrong way round
    wherever they met.
  - FactoryFloor keeps each station's row in the order crates arrived, whatever order `items` comes in, so a later
    crate no longer cuts in front of waiting ones.
  - Crates resting at a station stay in place when `unit` changes, a station is added or removed, or the line turns
    into a U.
  - With reduced motion, a crate sent on lands where it goes in one change instead of hopping through the stations on
    its way.
- **Inputs.** Iso parts throw an error that names the part and the prop when they cannot draw what they are given.
  Before, they drew NaN or Infinity, drew a broken shape, threw a bare TypeError, or hung the tab (an `isoFloor` or a
  scanner given an Infinity size). Errors name nested props (`label.status`, `crates[2].at`, `stations[1].status`,
  `items[0].id`), and an `isoConveyor` with a bad `width` or `at` names that prop, not `route`. The new inputs are
  checked too: an `isoRover`'s `held` that is not an object, and a lane crate's `place` that is not a string.
- **Same ids.** `FactoryFloor` framed both a station and an item that shared an id, and reported the same id for both;
  where the reader selects, it now throws an error naming the id.
- **Wide text.** `isoLabel` measures its `detail` sign by sign, as it already measured its `title`. A detail in CJK,
  Hangul, full-width characters or emoji now stays inside its plate and inside the scene's frame; before, it ran up to
  30 px past the plate. This covers a part's own `label` and `FactoryFloor` station labels.
- **PanZoom.** A press in the frame that was let go outside it before it had moved far enough to be a drag (a press
  near the frame's edge, a quick flick out) was never heard to end: the view then followed the pointer with no button
  held, and the next click was swallowed. `attachPanZoom` now hears the release on the document.
- **Docs.** The large scenes scroll sideways inside their panel on a phone instead of shrinking their labels to 4–5
  px, and a station or crate reached with the keyboard is scrolled into view.
- **Second hunt: motion.**
  - `attachMotion` no longer lets a held mover that sets off (`isoRover(…, { held })`) carry along another mover
    running on the same `period` and `delay`, such as a cart doing its rounds under a drone or a belt's crate under a
    held cart. The other mover stays on the page's clock with one copy on show, instead of vanishing, showing twice or
    riding the catch-up.
  - Safari (WebKit): a stopped belt's crates (`isoConveyor`) and held carts stand where they stopped and catch up from
    there. They used to jump back when they stopped and again when they set off.
  - A stopped mover drawn in order with one that is not held (the crates on an `isoArm`'s belts, a crate beside a cart
    without `held`) catches up with the clock when they run again, instead of jumping onto it.
  - Firefox stops the page's clock while nothing animates; `attachMotion` now goes by the real time then. A crate sent
    on across an idle `FactoryFloor` glides instead of landing at once; a belt, held cart or FactoryFloor cart that
    sets off after standing a while catches up from where it stood instead of jumping ahead; and movers no longer
    stand still for good after a catch-up.
  - `isoRover`'s `held` now says that held movers on one cycle are taken to have all run or none.
  - `npm run e2e`'s motion check runs in Firefox and WebKit too (`ENGINE=firefox` or `ENGINE=webkit`).
- **Second hunt: depth order.**
  - With motion reduced, movers on one clock (`isoRover`, a roaming `isoAgent`, a belt's crates) are drawn in the order
    they stand in where their `progress` puts them, including one standing on a corner, which faces its next leg.
    Before, two that never met while moving could be drawn in any order there, and a drone over a cart could go
    behind it.
  - The dashed ring round an `isoArm`'s base, and round the arm of `isoStation({ variant: "arm" })`, is drawn under a
    worker or cart standing on it beside the pedestal, not over it, including in an `isoGroup` that stands on
    something.
  - In an `isoGroup` whose `at` is raised (a group standing on a platform, a plinth or a roof), what is painted on its
    floor shows on what the group stands on: an `isoZone`, an `isoPipe` on the floor, a drone's mark, an `isoArm`'s
    ring and a route's `track`, over that surface and under the workers and carts on it. Before, they were painted
    under the platform. Nested groups too; with a group `depth`, they are still drawn before the group.
- **Second hunt: FactoryFloor.**
  - A crate sent to a station whose row is full travels to that station's pile and goes in under the crate on top;
    before, it vanished where it stood. The same holds for any `isoLane` crate that becomes `hidden`, if it is the last
    buried in its spot in `crates`. Buried crates keep their place (`IsoLaneCrate.place`), so they glide in and out of
    a pile. A crate sent to a pile while the previous arrival there is still on its way cuts that one's glide short.
  - An item moved by changing it in place (a Svelte 5 `$state` list, or a React app that changes an item and passes a
    new array) joins the back of its station's row instead of jumping to the front. Items may be instances of a
    class, including one with `$state` fields.
  - Station labels keep each station's crew (`agents`) in sight, as they already did for codes, resting work, pennants
    and counts. In a U, a front-row label could hang over the crew in front of a back-row station.
  - With `fit`, a station's status or load changing no longer rescales the whole floor (a gate at the right end going
    from "Needs you" to "Running" pushed the page under it down by 16 px). Each label counts in the frame at the width
    of the widest words its second line can show.
  - With `onSelect`, a click on a pile's "+N" count selects the crate it counts on; on a selectable `isoLane` too.
  - `factoryFloor` throws an error naming the station and the id (or, for stations without one, that it must be given)
    when two stations share an id. Before, items at that id went to the first station only, and both stations reported
    the same id to `onSelect`.
  - `FloorStation.agents` now says that at most three workers are drawn; give a larger crew's size in `detail`.
  - The frame (its `viewBox`, and with `fit` its scale) stays still when `selected` changes, also on a floor that is
    not `selectable`.
  - The carts stay where they are when `rovers` changes: each keeps its lane, route, clock and parking place whatever
    the count.
  - Crews (`agents`) no longer overlap the piles (the queue's and the tracked work's) at any `unit` from 4 up. At unit
    4, an agent's 9 px antenna used to reach over a whole station.
  - A crate sent to a pile finishes its glide there and goes in, even when another is sent to the same pile with it or
    less than 690 ms after it. This applies to `items`, and to `isoLane` crates with `hidden`.
  - `live.html` no longer gives two stages one id when a repeated job name meets one that ends in a number ("Build",
    "Build", "Build 2").
- **Third hunt: PanZoom.**
  - `PanZoom` stays with its `spotlight`. If the spotlit crate is sent on in the same update, the view goes straight to
    where it is going. It also follows a thing sent on after it was spotlit, and moves in on one that arrives after
    `spotlight` named it. A drift of a few pixels (a label whose text grows) does not move the view.
  - A `PanZoom` inside a box that is hidden and shown (a `Collapsible`, `Panes`) keeps its view while hidden. It shows
    from the first frame fitted, or as the reader left it, instead of painting at full size and gliding 700 ms to the
    fit on every open.
  - Dragging, pinching or scrolling a `PanZoom` while it glides (after Fit, a spotlight or a zoom button) moves the
    content from where it is drawn, instead of jumping to where the glide was going. A press that is only a click lets
    the glide carry on.
  - A `PanZoom` no longer moves its content from under a press: what it would do meanwhile (follow the spotlight, fit
    to a new size) waits until the press ends.
  - What a key moves focus to inside a `PanZoom` is brought into view clear of the −, + and Fit controls. If the view
    is gliding at the time (to a spotlight, to the fit), focus is kept in sight at the glide's end.
  - Focus rings and selection outlines in scenes, on a `FactoryFloor` and in a `TaskGraph` stay 2px on screen (a
    crate's selection outline 1.5px) at every zoom of a `PanZoom`, and in scenes with `fit`. Before, they grew to 12px
    at 600% and thinned below 2px when zoomed out. Under a hand that zooms, they reach their width a moment after the
    zoom.
- **Third hunt: motion.**
  - With `prefers-reduced-motion`, an `isoRover` or a roaming `isoAgent` that runs, spread along its route by `delay`
    and given no `progress`, now stands where its `delay` puts it. Before, every such mover stood at the start of its
    route, one on top of the other: two carts half a circuit apart were drawn as one. Movers held by an object
    (`isoRover(props, { held })`, a convoy) stay there as they stop and set off. A mover with a `progress` still stands
    there.
  - A scene shown from a hidden box (a closed Collapsible opening, a pane shown) now paints its first frame with every
    loop on the page's clock. Before, that one frame showed each loop at the start of its cycle (a FactoryFloor's cart
    100–200 px from where it then stood). In all three engines.
  - In Chromium, a FactoryFloor cart, a crane's trolley or a belt set going again right after a long task (around 80 ms
    of script) no longer steps back 12–15 px for one frame before it moves on.
  - A cart stopped again by the very next change after it was set off, before a frame had shown it moving, now stays
    where it stood. Before, in Chromium, it stopped up to 20 px back.
- **Third hunt: labels and scene inputs.**
  - `isoScene` / `IsoScene` with a missing, empty, blank or non-string `label` used to draw an image with no usable
    accessible name. It now throws an error naming `isoScene` and `label`.
  - `isoLabel` with `select` and no words in its `title`, `status` or `detail` used to draw a button with no name. It
    now throws an error naming `isoLabel` and `title`.
  - `factoryFloor` / `FactoryFloor` with a non-string `label` (including `null`) throws an error naming
    `factoryFloor`. A `label` of only whitespace gets the floor's default name, as `""` already did.
  - Docs (I-25, "Pan and zoom a hall"): the workers in the back row are no longer covered by the front row's labels.
- **Fourth hunt: depth order.**
  - A mover that comes into an `isoGroup`'s box without entering any of its parts is now ordered by the parts it
    passes, not by the group's centre. The box can reach it because a member's route grew it (a worker walking an
    aisle) or because the group was given a `size` and `height`. A cart beside a dock, in a worker's aisle, is no longer
    drawn under the dock's pad, and a shed beside its road stays behind it.
  - With `prefers-reduced-motion`, a mover whose cycle is shared with movers on other clocks, and whose `delay` is a
    whole cycle or more, or below 0, now shows the copy for the lap its clock is in when the page starts, as the others
    do. A worker on a 2 s route with `delay: 2.39` is drawn as it is with `delay: 0.39`, no longer over the one in front.
  - With `prefers-reduced-motion`, two movers on one route, one standing where its `progress` puts it, stay in the order
    they stand in when a mover on another clock crosses their route. Before, with a cart on a 6 s shuttle beside
    workers on 8 s, the one behind was drawn over the edge of the one in front.
- **Fourth hunt: PanZoom.**
  - A click on the content while a zoom button, `+`/`−` or an arrow key glides the view lets the glide carry on from
    where the click held it. Before, the view jumped to the end of the glide in one frame.
  - Two fingers that rest on the content and lift without moving no longer count as a drag: the glide or spotlight
    they held goes on. Before, the view stayed where it was held, and Fit showed disabled.
  - When the content shrinks under a view the reader moved (a `FactoryFloor` that loses stations), a strip of it stays
    in the frame, even mid-drag. Before, the frame could be left showing nothing.
  - A thing moved by your app's own CSS transition or animation keeps moving while it is spotlit in Safari. Before, a
    transition jumped to its end and an animation snapped back to its start.
  - Focus rings stay close to what they frame at every zoom (`selectArea` labels, `TaskGraph` nodes, a crate's ring and
    selection mark). They stood 17 px off at 600% and sat on the outline when zoomed far out.
- **Fourth hunt: parts.**
  - A running `isoRack` with `stacker` no longer jumps a slot (or a shelf) when `count` changes while it is out at the
    rack. It glides on to the new slot in 600 ms, wherever it is in its cycle, in every browser.
  - A selected label (`selected`, on `isoLabel` or on a part's `label`) is drawn over every other label. A label beside
    it no longer covers it or takes its clicks. docs/components.md now says that labels you place yourself are not kept
    apart, and how to separate them: `rise`, `side: "left"`, `step`, or more room between the parts.
  - A part whose `label` is `selected` (a tower, tank, shed, rack, mast or station) is outlined in ink round its body,
    as a selected FactoryFloor station is. Choosing it redraws nothing else of the part: its loops and any glide under
    way carry on.
  - A running `isoMast`'s rings stay apart when the scene is drawn small (`fit` in a narrow box, a small `unit`).
  - `isoGroup` given a single part, or nothing, where its list of parts goes throws an error that names `isoGroup` and
    `parts`, instead of a bare TypeError.
- **Fifth hunt: depth order.**
  - A mover passing an `isoGroup` that holds a moving part is no longer drawn under the group's buildings at moments
    the moving part is elsewhere (a cart under a shed while a drone in the group flies far off). A moving part whose
    cycle fits a whole number of times into the mover's counts where it is at each moment; one on another clock counts
    only where nothing else in the group says which side the mover is on.
  - An `isoGroup` nested in another keeps track of its parts when it has a label, a zone or a roaming mover, and so
    does a copy of a group (`{ ...group, render }`, the docs' way to make a machine you built selectable). Movers
    passing in front of those parts are no longer drawn under them (a cart under a labelled shed).
  - When a mover passes in front of one part of an `isoGroup` and behind another, the group, drawn as one, goes on the
    side where the mover overlaps the group's parts more on screen, not the side the group's centre would give. No
    order is right for such a mover; one beside a part whose box is much larger than what it draws (a press's frame)
    can still land on the wrong side.
- **Fifth hunt: PanZoom.**
  - Two fingers that rest on the content and jitter by less than `PAN_ZOOM_DRAG` (4 px), as a real touch screen's
    fingers do, are a tap again, not a pinch: a glide to the fit or the `spotlight` they held goes on when they lift,
    and Fit stays disabled. A pinch starts once the fingers spread, close or carry their midpoint by `PAN_ZOOM_DRAG`.
  - After a pinch, the finger left on the content carries the view at once, with no 4 px hitch.
  - What the wheel, the arrow keys, the zoom buttons or Fit do while a pointer holds the content is kept; before, the
    next move of that pointer undid it. A glide they set off stops where it is drawn when the hand moves, and the hand
    carries the content on from there.
  - Fit, + and − answer while a finger or the mouse drags the content (pressed with another pointer, or with Enter).
    Before, the click was taken for the drag's own and swallowed.
- **Fifth hunt: parts.**
  - A hand-placed `isoStation` whose `label` is `selected` is framed round its whole machine, as a chosen
    `FactoryFloor` station of the same `variant` is; a `scanner`, `gate` or `arm` used to get only a ring round its pad.
    An `arm` is framed to the height its arm stands, whatever the station's `size`. A chosen `press`, in `FactoryFloor`
    too, is framed up to the top of its crossbar.
  - A selected `isoTower` is framed round its cab as well as its shaft, and the cab no longer hides the outline. A
    selected `isoRack` is framed round its shelves rather than up to its beacon.
  - A running `isoRack` with `stacker` no longer slides off its slot for 600 ms when the scene's `unit` changes (a
    layout that switches `unit` as its column narrows). It glides only when `count` moves it to a new slot.
  - docs/components.md says how to make a machine you built selectable (`selectTarget` on its body and a label with
    `select`), and the `code` example on `isoStation` fits on every variant at the default unit.
- **Sixth hunt: depth order.**
  - A chosen part's ink outline (a `label` with `selected: true` on `isoStation`, `isoTower`, `isoShed`, `isoTank`,
    `isoRack` or `isoMast`, and the station named by `FactoryFloor`'s `selected`) takes its own place in the depth
    order, always just after the part it frames. A tower behind a chosen arm, scanner or gate station no longer covers
    the outline's back edge, and a chosen tower's outline no longer crosses a shed in front of it. Lamps, a gate's raised
    boom and a chimney still stand over the outline's far edges.
  - `isoCrane`: a belt laid along the span, between the legs, is drawn in front of the far legs and behind the near
    ones. The far frame's front leg used to go behind the belt and the near frame's back leg over its rollers.
- **Sixth hunt: belts.**
  - A belt packed with crates no longer draws each crate once for every crate on it. `isoConveyor` with many `items`
    close together, straight or along `points`, drew items² copies: 60 long with 46 crates made 2,116 copies (2.7 MB of
    markup, about 12 frames a second), and a U path 40 long made 961. Each crate is now about two copies (91 for those
    46, 132 KB), still in order round the turns and against anything passing.
  - Two packed belts that meet on screen, one lifted over the other or side by side, no longer cut each other's crates
    at every crate's jump: two 25-crate belts crossing drew 1,250 copies and now draw 98. A stopped belt and a one-way
    convoy (`loop: "once"`) draw fewer copies too.
- **Sixth hunt: stacker.**
  - An `isoRack` stacker whose `count` changed while it was stopped (any `status` but `running`, or the rack full)
    sets off from the in-feed when it runs again. It used to appear at the slot it stored into before it stopped, a bay
    and a shelf away, then slide 600 ms to the new one.
  - A running stacker whose `count` and the scene's `unit` change in one update glides from its slot as drawn at the
    new unit; it used to start up to 35 px past the rack's end. Sent to a new slot mid-glide, it carries on at its speed.
- **Sixth hunt: PanZoom and FactoryFloor.**
  - `PanZoom`'s `spotlight` frames all of what it names: it still moves in to 2.5 times the fit, but less where that
    would leave part of the thing out (8 px in from the frame's edges). A selectable group round a long belt used to show
    the belt's middle with its button off-screen. Something too large to frame whole even at the fit keeps its label's
    button in the frame. `spotlightView(centre, frame, fit, size?)` takes the thing's size for a frame of your own.
  - In Firefox, a spotlight on a station whose arm swings or whose critter works no longer moves the view each time the
    content updates: the spotlit thing is measured by the shapes it draws.
  - `FactoryFloor` with `items`: labels and the scene's frame stand still when a station's `agents` goes between none
    and some. At unit 20 a crew of two going to none used to move four labels by 40–94 px and shrink the frame by 40 px.
    An `agents` that is not a number still puts nobody at the station.
- **Seventh hunt.**
  - A belt's crates no longer sink into their belt beside a chosen part (a `label` with `selected`, or FactoryFloor's
    `selected` station). The belt along its near side used to hide crates part of each trip, and for good with reduced
    motion: under a crane's trolley or a slab crossing the belt, beside a chosen tower with a default belt, beside any
    chosen part with a belt narrower than 0.6. A cart on a deck pressed against a chosen machine did the same.
  - Choosing a part no longer changes how anything else is drawn: same copies, same picture. The outline is drawn over
    everything round it that stands behind it, and under what stands in front, including a raised part on its own
    supports (a walkway or slab on leg boxes, an `isoConveyor` lifted with `at`'s z on its stilts, an `isoCrane`'s bar),
    also when something stands in front of the chosen part. Where no order can put the outline on the right side of
    everything round it, it gives up only the sides that cover least of its frame: a crate passing within its band can
    cover a short stretch of it.
  - In a selectable drawing (`IsoScene` with `onSelect`, `TaskGraph`, `FactoryFloor`), when the thing with keyboard
    focus leaves the drawing, focus goes to the thing nearest where it was last drawn, in a zoomed or panned `PanZoom`
    too. A selected hand-placed label (drawn last) used to hand focus to the front-most label in the scene, however far
    away; a `FactoryFloor` crate that leaves now hands it to the crate beside it in its row.
- **Eighth hunt.**
  - A `PanZoom` whose `spotlight` follows a moving cart, drone or agent inside a box that is hidden and shown again (a
    `Collapsible`, a collapsed `Pane`, a `Dialog`) is on it, at its follow scale, from the first frame it is drawn, and
    follows it from there. It used to paint the unfitted scene at 100% (or, opened again, the old view) while its plate
    already read the follow scale, then zoom in over 700 ms.
  - With motion reduced, in Firefox and Safari, a `PanZoom` shown from a hidden box no longer paints its first frame
    unfitted at 100% before jumping to its fit or spotlight. Its content now transitions only while it glides
    (`transition-none` on the content element).
  - A selectable `DataTable` (one given `onSelect`) keeps keyboard focus when the row that has it leaves: focus moves to
    the row now in its place (the next one, or the one before when the last row left; with no rows left, a sort button,
    else the table). It no longer falls to the page. When rows re-sort, focus stays on its own row, and focus the
    reader or the app moves elsewhere stays there. Call `blur()` before changing the rows, not after: a `blur()` after
    the change in the same handler looks exactly like the row leaving.
- **Ninth hunt.**
  - A `PanZoom` inside a closed `Disclosure`, a native `<details>` or a `hidden="until-found"` box opens straight onto
    the view it should show: on a mover it follows with `spotlight`, or at the fit, from the first frame painted, with
    no ease. Before, a followed mover was up to about 340 px off and eased in over about 650 ms, and a `spotlight`
    changed or removed while closed glided into place on open. It now behaves as it did in a closed `Collapsible`,
    `Dialog` or `display: none` box, whether the reader opens it or the app does.
  - A `DataTable` with `onSelect` whose focused row leaves in the same update that hides the table leaves focus where
    the page puts it. Before, the next change to `rows` could pull focus back onto a row after the reader had moved on.
  - In a selectable drawing (`IsoScene`, `FactoryFloor`, `TaskGraph` with `onSelect`), an arrow key goes to the nearest
    thing that lies that way on screen, not to something almost straight above or below. ArrowLeft from a label goes to
    the label level with it on the left, even when another stands a little left and well below. When nothing lies that
    way, the arrow still goes to the nearest thing on that side.
  - A `Board` keeps keyboard focus when the app moves, reorders or removes cards. The focused card keeps it wherever it
    goes (in Svelte, a reorder in its column used to lose it); focus on one of a card's `actions` stays on that button.
    When the focused card leaves, focus goes to the next card in its column, else the one before, else the first card
    of the nearest column, else the board. It no longer falls to the page, and focus moved elsewhere stays there.
  - A selectable `WorkOrderList` keeps keyboard focus on its row when rows move; when that row leaves, focus goes to
    the next row, else the one before, else the list.
  - A `Board` drag that the app cuts short (it moves or removes the held card) ends cleanly. Before, the column's
    dashed drop outline and insertion bar stayed until the next drag, and a link or file dropped on the board later was
    applied as a move of that card.

## 1.0.0 (2026-12-23)

The first tagged release. Kitbash 1.0 is the isometric kit (stations, belts, arms, racks, masts, carts, drones and
`FactoryFloor`, sorted in three dimensions and moved by plain CSS), the agent chat (over ACP or fed whole messages),
the 2D kit (controls, forms, boards, tables, Markdown), critters, the SVG charts, and the React and Svelte shells over
one framework-free core. From here the version follows semver over the documented API: what `llms.txt` lists, the
props on the core types, the `data-part` hooks, and the tokens in `docs/theming.md`. A breaking change to any of
them waits for 2.0 and is deprecated in a 1.x release first. Markup beyond the `data-part` hooks, and exactly how a
drawing looks, are not part of that promise: re-pin snapshots when you update. Start with the [README](./README.md),
then [`docs/first-factory.md`](./docs/first-factory.md); coding agents read [`AGENTS.md`](./AGENTS.md) and
[`llms.txt`](./llms.txt).

### Upgrading from main before 1.0

These notes take you from the round one commit (`f13966a`, 2026-12-15) to 1.0 in one pass; skip any note about
something your app does not use. Where a name changed twice, only the 1.0 name is given. Renames have no deprecated
aliases: TypeScript names each one that an app still uses. If your app still imports `billet.css`, start with
**Tooling**.

#### Isometric kit

- **Re-pin every snapshot or hash of a scene.** Most drawings changed: every scene is a little taller (the frame
  holds the floor slab's bottom edge) and grows past `extent` to hold whatever reaches beyond it (a tall mast, a drone,
  a mover's whole route, parts in an `isoGroup`); scenes with movers draw fewer copies, so their markup, copy keys
  (`key-N`; a rover that drives along y is drawn turned and keyed `key-0`, `key-1` …, not `key-slot3`) and
  `iso-vis-*` keyframes changed; lamps scale with `unit` below 32. `FactoryFloor` draws differently throughout: crews
  at running stations walk, the front row is turned (`reverse`), station codes are on every station or none (none
  below about unit 31), labels stand on their stations and on taller poles where two would meet, crates show their
  status on their faces and lids, each rover drives a lane of its own (a line is 0.35 deeper with two rovers, 0.85
  with three), and the summary counts items, not `queue`, when `items` are given. If you sized a container around an
  old frame, check it.
- **`FactoryFloor` with `items` is wider** when its first station is not a dock: 1.7 more on the left, where the work
  waiting there stands. Let the floor take the scene's width rather than sizing a box around it by hand.
- **Scenes sort in three dimensions.** `IsoPart` has a `height`, and every built-in part sets it, so a cart drives
  under a crane beam and a drone flies over a roof. A part you wrote without `height` is treated as reaching all the
  way up, as before; give it one to let things pass over or under it. An `isoGroup` without `size` or `height` is
  sorted by the box round its parts (it was a point at `at`); give both to keep a box of your own.
- **`IsoPart.expand` is replaced by `travel`** (`{ pose(f), copy(show, look, key) }`), and `depthBands` and
  `visibilityFrames` are gone. Only a part you wrote that moves needs changing: return the box it fills at each
  fraction of its cycle from `pose`, and a copy shown only during `show` from `copy` (`routeMotion` builds both for a
  route; `docs/first-factory.md` has a worked mover). A stopped `isoRover` has no `travel` and is sorted as the box
  it stands in.
- **Parts return their separate pieces.** Spread each into `parts` as before; code that counts parts, or reads a
  piece from a part's markup, should look again:
  - `isoCrane` returns five parts (two frames, the trolley, the beam and the lamp). Its load hangs from a fixed
    clearance, its bottom 0.92 over the floor (it was 0.72 at the default height), clear of a cart and a walking
    `isoAgent`.
  - `isoTower` returns its cab in `apart`. Walk `apart` if you walk a tower's parts.
  - A straight `isoConveyor`'s crates are in the belt's `apart`, and its `height` no longer includes them.
  - `isoStation` `dock` is a pad (0.22 high) with its strip and lamp in `apart`. The strip and the dock's bed are at
    belt height (top at z 0.4): raise anything you stood on a dock's pad to z 0.4.
  - `isoGroup` draws its labels and zones in their own layers: they are in the group's `apart`, keyed
    `<group key>/<their key>`.
- **`isoConveyor({ running })` is now `isoConveyor({ status })`.** Leave it out for a running belt (the default);
  replace `running: false` with the status the belt is in ("idle", "blocked", "failed" …). A stopped belt's crates
  stand where they were when it stopped (or where the page's clock had them when it was drawn stopped), no longer at
  fixed places. A straight belt's crates ride from 0.2 inside each end (was 0.23), at most as many as fit 0.7 apart; a
  belt too short for one carries none.
- **Parts throw for sizes they cannot draw**, naming the part and the prop, where they drew broken shapes: an `isoTank`
  `radius` or `height` of 0 or less; an `isoTower` `size` under `[0.4, 0.4, 0.8]`; an `isoShed` `size` under
  `[0.8, 0.8, 0.4]` or `bays` under 1; an `isoCrate` `size` of 0 or less; an `isoBox` `size` that is negative or not
  finite; an `isoCrane` `height` under 1.55, `span` under 1.06 or a `period` that is not a finite number above 0; an
  `isoStation` smaller than its variant needs (a press 0.8 × 0.7, any station 0.1 high); an `isoConveyor` `length` or
  `period` not above 0; and a `period` of `Infinity` on any mover. Check the sizes and periods you compute.
- **`isoPipe` with points above the floor** draws an overhead pipe on legs, sorted among the machines, where it drew a
  floating line under everything. Give every point z 0 to keep a line on the ground.
- **`isoFloor` leaves out a `title` that does not fit along its edge.** Shorten it or make the floor larger.
- **Unkeyed scene parts are named by their slot in `parts`**, counting falsy entries, so `cond && part` turning on or
  off no longer renames the parts after it. A part in a nested list is named `<slot>.<place>`. Every unkeyed part
  remounts once when you pull this.
- **`isoGroup` lifts out a mover that only passes its parts.** A travelling child whose route never enters the group's
  other parts is drawn as a part of the scene, not inside the group's `<g>`; its keys stay `group/key`, its copies
  `group/key-N`. Select a grouped mover by its key, not through the group's element.
- **`FactoryFloor` lane markup.** Each lane's window is only as tall as its crates need (give your own `isoLane` a
  `height` no taller than that). The followed crate's pennant is drawn twice, in its crate and again in a
  `<g key="flags">` clipped above the lane: CSS or tests that select it find two copies. A pile's `+N` count is a part
  of its own (`<lane key>-counts`) in the lane's `apart`, not `more-<id>` text inside the lane, and each label's pole
  is a part (`<label key>-pole`). Crates in a U carry `data-leg` on their moves along x and y. A `selected` item is
  never buried in a pile, so passing the same id to `highlight` is no longer needed (#24).
- **A selectable drawing is one Tab stop.** `TaskGraph`, `FactoryFloor` and `IsoScene` with `onSelect` take Tab once
  and the arrow keys, Home and End inside (`attachSelect` sets `tabindex="-1"` on every button and link but one, and
  default-prevents those keys unless Shift, Alt, Ctrl or Meta is held). A test that Tabs through nodes or crates
  should Tab once, then use the arrows. A selectable crate's button holds an invisible
  `<rect fill="none" pointer-events="visible">` as the first child of its innermost moving group.
- **`isoStation` lives in `iso/station.ts`** (it was in `iso/parts.ts`). From the barrel nothing changes; change a
  direct import of `../core/iso/parts` for it to `../core/iso/station`.
- **Neutral solid faces are in shade** (`--color-shade`) instead of ink, and an idle station pad's side is hatched, so
  in the dark theme an idle part is no longer its own brightest thing.
- **If you followed `main` between round one and 1.0** and used parts added in that time, these reached their final
  shape late: `isoArm` returns its pedestal, its swing and (while it runs `carrying`) its crate, and defaults to
  `period` 4, a belt's beat (set `period: 3.6` for the old timing); `isoStation` `arm`, `scanner` and `gate` keep
  their arm, arch or boom in `apart` (a scanner needs a height of at least 0.9); a belt given `points` keeps its
  crates on it, from 0.2 inside each end and at least 0.75 apart; `isoZone` leaves out a `title` that does not fit and
  throws for a `size` without area; `armDrawing` is no longer exported (use `isoArm`).

#### Chat

- **`Chat` `draft` is the composer's text whenever it is passed**, and a new value replaces what is in the box, in both
  shells (it was only the starting text). If you passed `draft` to restore a saved draft, pass `defaultDraft` instead.
  To hold the text yourself, pass `draft` with `onDraftChange` (Svelte: `bind:draft`); in Svelte, a parent that works
  `draft` out again without binding it (spread props from a new object) also puts it back over the reader's text. In
  React with `onDraftChange`, a `draft` of `undefined` no longer empties the box: pass `""`.
- **React `ChatComposer` writes `value` into the box itself** rather than controlling the textarea through React, and
  keeps the caret where it was. A parent that refuses an edit (by not updating `value`) no longer reverts what is in
  the box: pass the value you want instead.
- **`ChatComposer`: remove any `stop` prop** (it did nothing; React passed it to the `<textarea>`). Stop shows when
  there is an `onStop`.
- **`Chat` lists the agent's slash commands.** When the reader types "/" in a chat whose agent advertises commands
  (`state.commands`), the composer offers them. Pass `commands={[]}` to keep the old behaviour, or your own list.
- **`ChatAnswer` has a new member, `{ type: "text", text }`** (a question's free-text answer). A `switch` over
  `answer.type` needs a case for it; TypeScript points it out.

#### Components and forms

- **`selectedId` is now `selected`** on `Board`, `DataTable` and `WorkOrderList` (`board({ selected })` and so on in
  the core), as on `TaskGraph` and `FactoryFloor`. `selectedId` is no longer read, so a selection passed under the old
  name stops showing until you rename it. The selected row of a `DataTable` and the marker of a selectable
  `WorkOrderList` are ink, not signal orange.
- **`StatusLamp` `showLabel` is now `hideLabel`**, with the opposite meaning: replace `showLabel={false}` with
  `hideLabel` and drop `showLabel={true}`. A lamp whose label is hidden reads your `label`.
- **`Meter` is named with `label`; `ariaLabel` is gone.** For a meter whose name should not be drawn (inside a
  `Stat`), pass `label` with `hideLabel` (#29).
- **`Choice` `description` is now `detail`**, as on `RadioOption` and `CheckItem`. The line under the title is
  `data-part="detail"` in `Choice` and in a schema form's cards: change a `[&_[data-part=description]]` restyle to
  `[&_[data-part=detail]]`. `CHOICE.description` is `CHOICE.detail`.
- **`Disclosure` `onToggle` is now `onOpenChange`** (same `(open) => void`), as on `Collapsible` and `AttentionCard`.
  Its summary text is `data-part="summary"` (was `label`): change a `[&_[data-part=label]]` restyle on a `Disclosure`
  to `[&_[data-part=summary]]`. The chat's own disclosures keep `label` for the word "Thought" or "Plan".
- **Times are seconds.** `Tooltip` `delay` (ms) is `openDelay` in seconds, default 0.3: `delay={500}` becomes
  `openDelay={0.5}`. `toaster.push({ timeout })` (ms) is `toaster.push({ duration })` in seconds: `timeout: 8000`
  becomes `duration: 8`; `duration: 0` keeps the toast until it is dismissed.
- **`InputGroup`**: `inputGroupControlClass({ multiline: true })` is
  `inputGroupControlClass({ autosize: true })`, the word `Textarea` uses.
- **Recipes renamed:** `ATTENTION` → `ATTENTION_CARD`, `FRAME` → `APP_FRAME`, `SELECT_CLASS` / `SELECT_RING_CLASS` →
  `SELECTABLE_CLASS` / `SELECTABLE_RING_CLASS` (`SELECT` is still the native select). `dividerClass({ class: x })` is
  removed: write `DIVIDER.rule(x)`.
- **The native input of `Checkbox`, `Switch`, `Radio`, `Choice` and `Segmented` lies over what is drawn, unseen,**
  instead of being clipped to a pixel. If you use the recipes (`CHECKBOX`, `SWITCH`, `RADIO`, `CHOICE`, `SEGMENTED`)
  with markup of your own, keep `root` on the element around the input. In a test, drop `force` (#53).
- **A `Stat`'s figure row is `data-part="figure"` and wraps** its unit and change onto a second line in a narrow cell;
  its label has `min-w-0`. Restyle the number alone with `[&_[data-part=figure]>[data-part=value]]`.
- **`Callout` without a `status`** is a neutral notice (info icon, hairline border, read as a status). If you used
  `status="queued"` or `"idle"` for a plain notice, drop the status (#31).
- **`Select`, `ExternalLink` and a `Panel`'s actions shrink in a flex row** (`min-w-0`): remove `min-w-0 flex-1` /
  `shrink-0` workarounds, and check that a select you meant to stay wide still is. A chrome-styled `ExternalLink`
  (`label` on it or around it) stays on one line and ends in an ellipsis; in prose it still wraps (#23).
- **`Panes`: the rule between panes** is drawn before every pane that follows a shown one, so a collapsed first pane
  leaves no rule at the edge. A selector of yours on the old `not-first:` rule needs updating (#37).
- **`Board` columns are named groups, not landmarks** (`div role="group"`, the title row a `div`, not a `section` and a
  `header`), so two boards with the same column names can share a page. Select columns by `[data-column]` (and the
  title row by `[data-part=column-header]`). A drag or touch-hold that starts on a button or form control inside a card
  no longer lifts the card.
- **`LinkHandlers.onOpen`** (and the `onOpen` of `Markdown`, `ExternalLink` and `CheckItem`) is typed
  `(href) => void | Promise<void>`. An arrow that returns a value (`(href) => (opened = href)`) no longer type-checks:
  write `(href) => void (opened = href)`.

#### Charts

- **`CycleStrip`: the p50 and p95 labels are drawn from their left edge** (no `text-anchor`) at positions worked out
  to keep them inside the chart and apart (`cycleStripLabels`). A style or test that read their anchor needs updating.
- **`TaskGraph`: hovering the selected node no longer dims the rest.** Hovering any other node dims as before (#25).

#### Critters

- **If you followed `main` and used critters** (new in 1.0; see Added), they are now tinted by default: each name is
  dealt one of six body tints. For the plain look, pin `traits={{ tint: "plain" }}`, or pass a kit without tints
  (`kit={{ ...CRITTER_KIT, tints: [] }}`). In the dark theme critters are lit bodies in a dark line rather than a
  cream line on near-black; set the `--color-critter-*` tokens to change it.

#### Theme and CSS

- **The dark theme is warm graphite, and frames are drawn softer than text.** Dark `paper`, `surface`, `sunk`, `ink`,
  `ink-2`, `ink-3` and `line` changed. A new token, `edge` (`border-edge`, `var(--color-edge)`), draws frames (panels,
  menus, dialogs, toasts, buttons, meter tracks, control boxes, table headers): the ink in light, a muted line in dark.
  `shadow-plate` uses `--bl-plate`, near-black in dark. State keeps `border-ink`. In your own components use
  `border-edge` for a frame and `border-ink` for state; nothing changes in light.
- **If you override tokens in `:root` after importing `kitbash.css`, set them in `[data-theme="dark"]` too**, or your
  light value replaces the dark one. `docs/theming.md` lists every token.
- **The `grid` texture is gone** (`tx-grid`, `TextureKind` `"grid"`): it meant nothing. Drop it; an `isoFloor`'s own
  grid (`grid: "grid"`) is unchanged.
- **New keyframes, `iso-wave` and `iso-wait`** (mast rings and the arm). Copy both if you ship your own copy of the
  keyframes, or reinstall the theme item.

#### Shells and types

- **Every React file starts with `"use client";`**, so a Next.js server page can import Kitbash components directly.
  The shadcn CLI copies the line whatever `rsc` says; outside a server-components app it does nothing.
- **Repeated keys draw in both shells.** Both shells key children with `childKeys` from the core: the first keeps
  `k:<key>`, the n-th repeat is `r<n>:<key>` (Svelte used to throw). If you rendered a list with `list.map(render)`,
  write `render(list)`: the renderer no longer takes an index.
- **Svelte `Disclosure`, `Collapsible` and `AttentionCard` given `open` one way** (`open={x}`, not bound) no longer open
  or close by themselves: a press is a request, as in React. Apply it in `onOpenChange`
  (`onOpenChange={(next) => (x = next)}`), or bind it (`bind:open={x}`), which works as before.
- **Svelte `Tooltip` requires its trigger** (`children`), as React's does.
- **Types renamed:** the core `Toaster` (what `createToaster()` returns) is `ToasterStore`. React's `CheckboxProps`,
  `SwitchProps`, `ChatProps`, `ChatComposerProps` and `ScrollFollowProps` are type aliases over the core types:
  `interface X extends ChatProps` still works, declaration merging does not.
- **Options types describe the whole component.** `DialogOptions`, `CollapsibleOptions`, `DisclosureOptions` and
  `ItemGroupOptions` carry their required props, so a value you typed with one to hand to a recipe
  (`DIALOG.root({ side })`) may no longer type-check: type it as `Pick<DialogOptions, "side" | "class">`, or drop the
  annotation. `ItemGroup` `itemKey` returns a string or a number. `AttentionCardOptions` and `InputGroupOptions` take
  a `Content` type parameter (`AttentionCardOptions` a second, `Lead`, for `actions`); left out it is `unknown`.
- **No longer exported from the core** (the kit's plumbing): `ISO_COS`, `ISO_SIN`, `add`, `visibilityFrames`,
  `FLOOR_SLOTS`, `wrapLayer`, `routeAround` and `TOUCH_HOLD_MS`; if you followed `main`, also `ratio`, `shownDuring`,
  `shareLegs`, `MotionLeg`, `mastRings`, `moreBox`, `pennantBox`, `COUNT_LAYER`, `critterPlanParts`,
  `CRITTER_COLOUR`, `critterCtx` and `CritterCtxInit`, which were exported for a while. To draw a part of your own
  use `project`, `planeMatrix`, `silhouette` and the `draw*` helpers. In installed source they are still in
  `iso/iso-math.ts`, `iso/iso-internal.ts` and `critter/critter-internal.ts`.

#### Tooling

- **Billet is now Kitbash**, at [plattegruber/kitbash-ui](https://github.com/plattegruber/kitbash-ui). Class names,
  tokens, component names and props are unchanged. What an app changes:
  - The stylesheet: import `styles/kitbash.css` in place of `styles/billet.css` (and `styles/fonts.css` as before).
  - From the registry: in `components.json`, replace the `@billet` entry with
    `"@kitbash": "https://raw.githubusercontent.com/plattegruber/kitbash-ui/main/r/{name}.json"` (or `v1.0.0` in place
    of `main` to stay on this release). New items land in `kitbash/`, not `billet/`: rename your `billet/` folder and
    its imports before you add or update items, or the two copies sit side by side.
  - From a checkout: clone `kitbash-ui` and point the alias (and tsconfig `paths`) at `../kitbash-ui/src`
    (`docs/checkout.md` uses `@kitbash`; an app may keep its own alias name).
  - The docs pages keep the theme under `kitbash.docs.theme`, so a reader's theme choice there resets once.
- **The three demo pages are one example app.** `app.html`, `factory.html` and `setups.html` are gone; `example.html`
  takes their place and is the front page on GitHub Pages, so links to the old pages stop working. Build it as one file
  with `vite build --mode single-example` (`single-app` and `single-factory` are gone). Code you copied from the old
  demos is in `src/example/` (`sim.ts`, `engine.ts`, `foreman.ts`, `yard.ts`).

### Added

#### Isometric kit

- **New parts:**
  - `isoArm`: a robot arm that picks at `pick` and places at `place` (within 1.15 of its base) while it runs, with
    `carrying`. Between two belts it hands work along when it keeps their beat: `period` = the belt's `period` ÷
    `items`, `delay` 0, `pick` 0.2 in from the in-belt's end and `place` 0.2 in from the out-belt's start, the belts'
    `tone` on the crate; the crate that reaches the end is the one it lifts. Placing onto a stopped belt or a pad,
    stand an `isoCrate` on `place` (its `at` 0.18 back along x and y) and give the stopped belt `items: 0`.
  - `isoRack`: a storage rack whose slots fill with `count` crates; empty slots read as capacity. With
    `stacker: true`, a crane in the aisle along its near face puts work away from an in-feed pad while it runs, once
    per `period` (default 4 s), and parks, waits or stops by `status`.
  - `isoMast`: a lattice mast with a dish, for where shipped work serves the world. Rings run out while it runs (one
    to three with `traffic`, 0–1); blocked dots the dish, failed crosses it. `height` (default 3, at least 1.5),
    `facing` and a short `code`.
  - `isoZone`: a painted floor area (`fill: "dots" | "hatch" | "cross"`) with an optional `title`, drawn under
    everything but the floor.
  - `isoRover({ variant: "drone" })`: a quadcopter that flies its route at its waypoints' height, casting a mark on
    the floor, with an optional slung crate (`carrying`).
  - `isoAgent({ route })`: a worker that walks a route while it runs, with the rover's `loop`, `period`, `delay` and
    `progress`.
  - `isoStation` variants `scanner` (a gantry with pass and fail lamps), `arm` (an arm on a pad) and `gate` (a boom
    where work waits for a decision: raised while work passes and once it has, dotted while it waits, crossed when
    rejected), and `reverse`, which turns a station's flow.
  - `isoConveyor({ points })`: a belt that turns corners, its legs, turntables and crates as separate parts. A belt
    lifted off the floor (`at` or `points` above z 0) stands on stilts that carts drive between, and `isoPipe` above
    the floor runs overhead on legs.
  - `isoShed({ roof: "flat" })`: a flat roof with fans per bay that spin while the shed runs.
- **`label`** on `isoShed`, `isoTank`, `isoTower`, `isoRack`, `isoMast` and `isoStation`
  (`{ title, detail?, status?, select? }`): a flag on the part's own top, showing its status unless you give one. With
  `select` the flag is the part's button, and a click on the part selects it too. A building states its drawn
  footprint and height for anything else you stand on it.
- **Routes:** `setRouteStatus(props, status)` changes a rover's or an agent's status and keeps its place (stopping, it
  stands where it is; starting, it sets off from there), under reduced motion too; pass `{ reduced }` as its fourth
  argument for an app with its own motion switch. `track` paints the route on the floor as a dashed lane.
- **`FactoryFloor`:**
  - `label`, the scene's accessible name (without it the floor names itself from its stations), and
    `factoryFloor({ floor: false })`, the line without its slab and title, to stand in a larger scene with
    `isoGroup({ key }, factoryFloor({ …, floor: false }).parts)`.
  - Stations take `variant: "gate"` (a blocked gate with no `detail` reads "Needs you"), `"scanner"` and `"arm"`.
    Work rides through scanners, gates and docks, under the arch and the raised boom, and waits in front of a lowered
    one; it passes beside an arm's base, never through it. `highlight` draws a solid signal lid and a pennant.
  - The crew at a running station walks its stretch of floor; front-row stations face the reader.
- **For parts of your own:** `IsoPart.apart` (pieces sorted on their own, like a dock's lamp or a hall's chimney),
  `IsoPart.loose` (a part whose box is the space it moves through), and on `IsoTravel` a `clock`
  (`{ seconds, delay, held? }`) and `lapped`, so a mover you write is ordered against the built-in ones at every
  moment; `IsoPose.hidden` for a moment it is not there. `routeMotion` builds a route's `travel`; `relate(a, b)`,
  `IsoBox` and `drawOrder` test the order; `labelWidth(text, px)` measures a title; `isoLane` takes `only` (crate ids)
  for a lane in front of a part that crates pass behind; `placeItems` takes `slots`.
- **The scene orders movers as they move.** Movers on one clock, or on cycles with a small common multiple (a 4 s cart
  and a 6 s drone, every 12 s), are ordered at every moment; others wherever one moves wholly behind, in front of or
  over another. Give crossing routes periods with small whole ratios.
- **`attachMotion(root)`** keeps the scenes under `root` moving right across updates: loops on the page's clock and
  glides smooth however the renderer updates them. The shells call it; call it yourself when you render with `toHtml`.
- **`reuse(prev, next)`** keeps every subtree that has not changed, so a renderer passes over it. `IsoScene` and
  `FactoryFloor` use it in both shells: a page that redraws every second re-renders only what changed.
- **Crates are easier to press**: a tracked crate takes the pointer over up to 24×24 px around it. For your own small
  parts: `hitBox(own, under)`, `selectHit(box)` and `HIT_MIN`.
- **A selectable drawing is one stop for the keyboard.** In `TaskGraph`, `FactoryFloor` and `IsoScene` with
  `onSelect`, Tab comes in on the `selected` thing (else the first) and goes on out; the arrow keys move to the nearest
  node, station or crate that way, Home and End to the first and last, Enter and Space select. Focus stays in the
  drawing while items move. Screen readers still read every button.
- Every iso part's `depth` and default `status` is documented: movers default to "running"; buildings, stations,
  `isoCrane` and `isoMast` to "idle"; `isoRack` has none.

#### Chat

- **A draft the app holds**, for dictation: `Chat` takes `draft` with `onDraftChange` (Svelte: `bind:draft`), or
  `defaultDraft` for the starting text. Sending clears it through `onDraftChange("")`. In the core:
  `writeComposerText`, `caretAfter`.
- **A decision card** (#33), built on `ChatQuestion`, so an agent's question and an app's own decision look the same:
  options take `detail` and `recommended`; `ask.other: { label, placeholder? }` adds a free-text answer
  (`{ type: "text", text }`; a blank one is refused); `decisionQuestion(…)` makes a question an app shows itself and
  `answeredQuestion(question, answer)` closes it. Over ACP a text answer is never offered.
- **Slash commands** (#34): `commands: { id, label, detail? }[]` and `onCommand(id)` on `Chat`, `ChatComposer` and
  `Textarea`. Typing "/" lists them above the box; arrows, Home and End move, Enter or Tab writes `/label ` and reports
  the command, Escape closes the list. In the core: `attachCommands`, `commandToken`, `filterCommands`,
  `commandList`, and `chatCommands(state)` for the agent's own.
- **`chatActivity(state)`**: what an agent is doing right now (asking, a tool kind, thinking, speaking), ready for a
  critter's `pose`.

#### Components and forms

- **`ItemGroup`**: a heading with a count over a list that folds after `limit` items (default 3) behind "Show N more".
  `count` can be the server's total; `expanded` + `onExpandedChange` (Svelte `bind:expanded`); `empty` (#35).
- **`UsageList`**: usage in rows (a name, figures, a share bar, an optional status) as a real table with visually
  hidden headers (`columns`) (#38).
- **`CopyButton`**: copies `text`, then says "Copied" or "Copy failed" and announces it. In the core: `createCopy`,
  `copyWords`, `COPY_CONFIRM_MS` (#39).
- **`CheckItem`**, one row of a checklist: a checkbox, a title that may be a link (`href`, `onOpen`), a `detail`, a
  `value` and one action (#51).
- **`TagInput`**, a field for a short list of values: Enter, a comma, a paste or leaving the field adds what is typed;
  `check` refuses a value with a sentence and leaves it in the box; `suggestions`, `value` / `defaultValue` /
  `onChange`, and with a `name` one form entry per value (#54).
- **`TextureText`** (`textureTextClass()`): a chip of the ground's colour (`ground="surface" | "paper" | "sunk"`)
  behind text on a `tx-dots` or `tx-hatch` row (#52).
- **`Pane collapsed`**: a collapsed pane leaves the grid and the others take its room. Spread
  `paneToggle({ controls, collapsed })` on your toggle for `aria-controls` and `aria-expanded`. In the core:
  `panesColumns`, `splitTracks`, `attachPanes` (#37).
- **Board cards** take `reference` (what the card shows, `WO-1093`, while `id` stays the key) (#28) and
  `actions: { id, label }[]`, small buttons reported by `Board` `onAction(cardId, actionId)` (#36).
- **`Markdown`**: `onOpen(href)` for an app that opens links itself (core: `attachLinks`) (#26); `inline` for one line
  of inline syntax in a `span` that takes its size and colour from what holds it (#30); `codeActions` puts buttons in
  the header of the fences you choose, with the code as written (`codeBlock({ actions })`, `attachCodeActions`) (#50).
- **`Segmented`**: `max` keeps that many cells and puts the rest in a "More" select; an option's `count` sits in a
  fixed-width box so a ticking count does not move the cells (#32).
- **`Stat`**: `note`, a short line under the figure, and `how`, an info button by the label that opens a tooltip
  saying how the figure is counted; `statParts()` returns the pieces. **`StatRow` `columns={6}`**: two, three or six
  across by width.
- **`width="auto"`** on `Input`, `Select` and `InputGroup`, for several in one wrapping row (#55).
- **`Meter` `hideLabel`** (#29), and **`agentCard({ figure })`**: something drawn in place of the identity plate, such
  as `critter({ name, status, frame: "plate" })`.
- `tooltipDelayMs(openDelay)` turns a delay in seconds into a timer's milliseconds; `openLink(onOpen, href)` hands a
  link to an app's opener the way the kit's links do.

#### Critters

- **`critter({ name, status, pose })`** / **`Critter`**: each worker drawn as a small character seeded from its name
  (bots, pods, beasts, carts, and `kind: "human"`), 24–96 px. Status sets its lamp and whether it moves; `pose` is any
  word for what it is doing, drawn as posture, held props and a corner mark. Pin looks with `traits` or `seed`; extend
  with `extendCritterKit`, and check a kit in a test with `lintCritterKit`.
- **Critter colour**: tokens `--color-critter-line`, `-face`, `-shade`, `-detail`, `-eye` and six identity tints
  `--color-critter-1` to `-6`, in both themes. Each name is dealt a tint (`tint` trait); `critter({ paint })` repaints
  any role in tokens; a kit can carry its own `tints` and `paint`. The lamp stays the status's.

#### Theme and CSS

- **`checkTheme(tokens)`** checks your own theme against the token contract: missing or unreadable `--bl-*` tokens,
  every contrast pair with its ratio and minimum, and whether critter tints stay calmer than the status tones. Feed it
  `getComputedStyle(document.documentElement)` with `THEME_TOKENS`, or a stylesheet through
  `themeFromCss(css, selector)`; `contrastRatio(a, b)` for any two colours (`@kitbash/core-theme-check`).
- **`--color-edge`** (`border-edge`) for frames and **`--color-shade`** for a face in shade on an isometric part.

#### Shells and types

- **Every prop a shell takes is on a documented core type**, so `llms.txt` lists it (`PanelOptions`, `DialogOptions`,
  `TabsOptions`, `TooltipOptions`, `ChatOptions`, `ChartOptions` and the rest; React `ChartProps<P>`). A slot typed
  `Content` takes a `ReactNode` in React and a string or `Snippet` in Svelte. Doc comments say what a word means where
  it is not a `Status` (`LogLine.level`, `StampProps.verdict`, a route's `progress`, an `isoTank`'s `level`, `axis`
  and `facing`).
- **Kitbash installs into fresh Next.js and SvelteKit apps**: the README shows the minimal `components.json` and which
  stylesheet line to replace, and a server page can render `<FactoryFloor stations items />`, a chart or a `Critter`.

#### Tooling

- `npm run browsers` checks the built site in Firefox and WebKit (both docs pages, the example, `live.html`; both
  themes and reduced motion), including each texture's stripes; CI runs it (`npx playwright install firefox webkit`
  once first).
- `tests/shell-parity.test.ts` fails when React and Svelte offer different components or props, or a shell declares a
  prop that is not on a core type.
- `tests/perf-budget.test.ts` counts what fixed scenes cost and fails past 15% of today's value (`PERF_PRINT=1`
  prints new numbers); `npm run perf` times the heaviest scenes against a reference workload (`PERF_WAIT`).
- `npm run install:smoke` installs items with the shadcn CLI into fresh Vite + React, Next.js and SvelteKit apps and
  checks them in Chromium. `npm run visual` photographs what the core draws against `tests/visual/baselines/`
  (`npm run visual:update` remakes them); CI uploads `visual-differences` on failure.
- The rule checker holds the example app to the kit as it ships (`EXAMPLE_STOCK` in `scripts/rules-lib.mjs`) and
  refuses an animation longhand in the core; the registry build fails if an exported type is missing from `llms.txt`.

#### Docs and the example app

- **Build your first factory** (`docs/first-factory.md`): from the Quick start to a `FactoryFloor` from your own data,
  a yard around it, and a part of your own with a mover, tested with `drawOrder`. Every sample is a type-checked file.
- **A new README with pictures**, and guides linked from it: `docs/acp-chat.md`, `docs/components.md`,
  `docs/checkout.md`, `docs/theming.md`, `docs/critters.md`, `docs/tauri.md` and `docs/verification.md`.
- **The example app** (`example.html`, the Pages front page): a simulated software factory in five tabs (Control Room,
  Chat, Review, Projects, Settings), built only from Kitbash components as they come, with every view linkable
  (`#control-room/order/418`), and audited by `npm run a11y` in both themes. Read it as a reference for composing a
  factory UI.
- **`live.html`**: a real repository's GitHub Actions as a factory, its statuses mapped onto the six, with a labelled
  recording to fall back on (`?fixture=1`; `?repo=owner/name` for another public repo).
- Both docs pages show the whole isometric part gallery and every new component.

### Fixed

#### Isometric kit

- **Movers are drawn in the right order.** A rover or a walking agent is sorted as a box and switches copies at the
  moment it passes an edge, so it is never drawn over something it has gone behind; a cart passes under a crane's beam
  and load; carts one after another, and a convoy round a loop, never cross through each other; a blocked cart at a
  crossing is sorted by where it stands; a mover inside an `isoGroup` passes in front of and behind what it passes; a
  mover stopped on a corner shows one copy. After an update a mover's copies stay on one clock. A crane's load clears
  the belts and stacks under it, and a stack under a crane is no longer drawn over the trolley.
- **Scenes are cheaper**: a mover whose place in the order does not change is drawn once (the docs page runs 658
  animations where it ran 1,775), and depth sorting is 3 to 4 times faster on busy scenes.
- `isoTower`'s cab sorts correctly, and a short tower or tank no longer draws windows at negative sizes; conveyor
  rollers on a short belt turn the right way; `isoShed` with fractional `bays` keeps its roof inside its wall; a
  machine station draws only the vent slots that fit; a `NaN` load, level or progress counts as 0.
- `isoShed`, `isoTower` and station codes that do not fit are left out instead of painted over an edge; an
  `isoTower` code no longer has windows drawn through it.
- Floor titles and label plates are measured by letter, so wide letters and CJK or emoji stay inside their edge.
- A scene frames the whole of an `isoPipe` that runs past `extent`; `IsoCtx.offset`'s docs no longer tell you to add
  the offset yourself (the draw helpers do).
- Crates in a lane, and on a reversed belt, are drawn near over far; under reduced motion a belt's crates no longer
  stand in one place.
- **`FactoryFloor`:**
  - Labels never overlap at any `unit` from 14 to 64, in either layout, stand on their station, and stand clear of
    the work riding across a U's turned pads; a narrow container no longer needs `layout="line"`.
  - A pile's `+N` count is never hidden or crossed by a label, a pole or the pennant.
  - Crates show their status by more than colour: hatched sides only while running, dots while queued, a cross when
    failed, the status glyph on the lid when blocked, done or idle.
  - In a U, work changes rows only on the belt across, at one pace along each leg, and is not painted over the station
    where the line turns. A crate sent on while still gliding carries on at its speed, and one moved as its lane
    reorders glides instead of jumping.
  - Keyboard focus follows a tracked item when it moves or leaves the floor instead of falling to the page, and a
    focus ring on a crate is never cut at its top.
  - The rework loop runs on the floor; the keyboard meets stations in line order; rovers no longer park on the title,
    drive through piles or each other, and move on a U of one column; crews no longer stand in front of codes, walk
    through the belt or overlap when out of step; the belt into a stopped station no longer keeps signal-orange
    crates; a dock's lamp is no longer covered by a tall part behind it; work waiting at a first station stands on the
    floor; a front-row dock's pile clears its label; `rovers: NaN` or a fraction no longer draws `NaN` or a cart off
    the floor; an empty floor no longer has negative width.

#### Components and forms

- A test can press a `Checkbox`, `Switch`, `Radio`, `Choice` or `Segmented` cell: Playwright's `check()` works without
  `force` (#53).
- A link opener that throws or rejects no longer escapes the click (`Markdown`, `ExternalLink`, `CheckItem`).
- A toast with a duration longer than a browser timer can hold (`duration: Infinity`) stays until dismissed.
- React `Tabs` no longer crashes ("Cannot change the id of an item") when a layout with other tabs replaces it in the
  same place, and Svelte `Tabs` shows its panel there (#27).

#### Charts

- `CycleStrip`: a p50 close to the p95 near the left edge no longer runs its label off the chart.

#### Theme and CSS

- **The textures repeat in Firefox.** `tx-hatch`, `tx-hatch-dense`, `tx-cross` and `tx-belt` painted a stripe or two
  wherever the element was more than a few pixels tall; each repeating gradient now interpolates `in srgb`. Markup is
  unchanged; if you installed the theme with the shadcn CLI, reinstall it (`r/theme.json`).

#### Shells and types

- React scenes (`IsoScene`, `FactoryFloor`, `TaskGraph`) attach their motion and selection before the first paint, so
  a scene mounted from a timer no longer shows a frame out of phase.
- The React renderer writes `colSpan` and `rowSpan`, so an empty `DataTable` no longer warns in development.
- A Svelte `ChatComposer` whose `value` the app stops passing leaves the box as it is; it used to fall back to what
  the reader had typed before.
- Svelte slots take a plain string as well as a snippet where React takes any `ReactNode`: `Panel` `actions` and
  `footer`, `Collapsible` `actions`, `AppFrame` `bar`/`aside`/`dock`, `Dialog` `footer`, `AttentionCard` `actions`
  and `badges`, `InputGroup` `start` and `end`, `ChatComposer` `start` and `end`, `Chat` `composerStart` and
  `composerEnd`; Svelte `Panel` `title` and `Tooltip` `content` take a snippet.

#### Tooling

- `llms.txt` lists exactly what the core's barrel exports: nothing you could not import, and no type left out (it
  missed `IsoConveyorPathProps` and `ChatAnswer`).

## Before 1.0

Before the first release, entries were by date and by the commit on `main` they end at. Everything up to 1.0 is in
the 1.0.0 entry above; what follows is the round before it.

### 2026-12-15: round one, `f13966a` (Works feedback #1–#22)

#### Upgrade notes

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

#### Added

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

#### Fixed

- `Markdown` dropped links with a custom scheme (#2).
- An `isoLabel` at the edge of a `FactoryFloor` (`layout="line"`, small `unit`) was clipped (#4).
- Screen-reader-only text inside an unpositioned scroller could make the page scroll by itself (#1).

#### Docs

- README:
  - "From a checkout, in a Vite, Electron or Tauri app": the alias, `dedupe`, the two CSS imports, and when to pin
    React's types (#5).
  - "Your states, in six words": mapping an app's states onto the six statuses, and why needs-you work goes in a queue
    rather than a seventh status (#11).
  - A queue of `AttentionCard`s keeps one primary button (#10).
  - "A toast or a callout" (#22).
  - "A chat without ACP" (#6).

#### Tooling

- The rule checker:
  - Reads a hex value as a colour only where a colour is expected, so `"#431"` passes (#3).
  - A new `scroll-anchor` rule fails a scroller that is not positioned (#1).
- `npm run a11y` fails a page whose screen-reader-only text sits in a scroller it is not positioned against.
- Vitest and Prettier skip `.claude/` (coding agents' worktrees).
