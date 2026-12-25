[← README](../README.md)

# Components and patterns

The examples use this repository's own import paths (`@/core`, `@/react`, `@/svelte`). In your project they are
`@/kitbash/core/...` and `@/kitbash/react/...` (one file per component), or the `index.ts` barrels if you installed
everything.

## Project views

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

## More floor parts

New to the isometric kit? [Build your first factory](first-factory.md) walks from a `FactoryFloor` to a yard and a
part of your own, step by step.

One floor that uses each of them, laid out so that nothing shares space (the rules for that follow):

```tsx
const parts = [
  isoFloor({ size: [10, 11.5] }),
  isoShed({ at: [1, 1, 0], status: "running", code: "H1", label: { title: "Hall" } }), // a hall: lit glazing, smokes while running
  isoTower({ at: [5, 1, 0], status: "running", load: 0.8 }), // something that oversees; floors light with load
  isoTank({ at: [7, 1, 0], level: 0.6 }), // something that fills up
  isoMast({ at: [8.9, 1, 0], status: "running", traffic: 0.6 }), // where shipped work is served; rings run with traffic
  // drives the aisle in front of the buildings
  isoRover({
    route: [
      [1, 3.5, 0],
      [9, 3.5, 0],
    ],
    loop: "shuttle",
    status: "running",
    carrying: "info",
    track: true, // its route painted on the floor as a dashed lane
  }),
  isoCrane({ at: [1, 4, 0], span: 4.5, status: "running", carrying: "info" }), // gantry; its load clears belts, low stacks, carts and workers under it
  isoRack({ at: [1, 6, 0], count: 7 }), // stored work: slots fill bottom up, empty ones read as capacity
  // walks from the rack and back
  isoAgent({
    at: [1.61, 6.71, 0],
    route: [
      [1.8, 6.9, 0],
      [1.8, 8.4, 0],
    ],
    loop: "shuttle",
    status: "running",
  }),
  isoConveyor({
    points: [
      [3, 7.8, 0],
      [8, 7.8, 0],
      [8, 10, 0],
    ],
    status: "running",
    // the arm's beat (its default period): one crate every 4 s, in the tone the arm carries
    items: 2,
    period: 8,
    tone: "info",
  }), // a belt that turns corners
  // it picks from the staging area and places onto the start of the belt, never into the middle of a running one
  isoArm({ at: [3.65, 6.6, 0], pick: [4.8, 6.6, 0], place: [3.2, 7.8, 0.4], status: "running", carrying: "info" }),
  isoZone({ at: [4.8, 5.6, 0], size: [1.4, 1.2], fill: "dots", title: "staging" }), // a painted area
  isoZone({ at: [0.5, 9, 0], size: [3, 2], fill: "cross", title: "scrap" }),
  // flies over the roofs: higher than the tower's mast
  isoRover({
    variant: "drone",
    route: [
      [1, 1, 3.5],
      [8, 3, 3.5],
    ],
    loop: "shuttle",
    status: "running",
  }),
];
<IsoScene extent={[10, 11.5, 4]} label="The yard" parts={parts} />;
```

Stations come in six variants, by what the stage does: `machine`, `press` (build, transform), `scanner` (test,
inspect: a gantry sweeps what passes under it), `arm` (pick and place across the station), `dock` (ship) and `gate`
(an approval, a review, a policy check: a boom across the belt, raised while work passes and lowered while it waits). Give
`reverse` to one whose work flows the other way. A `scanner`, a `gate` and a `dock` are a pad with a strip across it at
belt height (0.4) (rollers that turn while the station is active, or on a dock chevrons in its status tone), and their tall pieces (the arch, the boom
and post, the lamp) in the part's `apart`, so work rides across the pad between them. `isoShed({ roof: "flat" })` swaps the sawtooth roof for fans that
spin while it runs.

A building, a station, a rack or a mast takes a `label` (`{ title, detail?, status?, select? }`): a flag that stands
on its own top, clear of its chimney or its mast, with the part's status unless you give one. With `select`, the flag
is the part's button for `onSelect` and a click on the part itself selects it too. Give `track` to a rover or a routed
agent and its route is painted on the floor as a dashed lane, under everything that stands on it.

`isoCritter` stands a [critter](#critters) on the floor: the worker beside the machine it works at, the same one its
name draws in a list or a card elsewhere on the page, whole and in the `pose` of what it is doing. Its `status` owns
its lamp and its motion as on any critter (only `running` loops; `still` stops that too). `at` is the far corner of the
square it stands in, a third of its `size` on a side; `size` is the side of the square it is drawn in, in world units
(default 1.5, the 48 px critter at the default `unit`), so it scales with the scene. With `select`, a press on it
selects that id. It is a target, not a stop for the keyboard, so give the same id a button: a label with `select`, or
a row in a list beside the scene.

```ts
isoStation({ at: [1, 1, 0], status: "running", label: { title: "Build", select: "build" } }),
isoCritter({ at: [3.2, 1.6, 0], name: "builder-07", status: "running", pose: "edit", select: "build" }),
```

Movers take `select` the same way: a cart or a drone (`isoRover`) and an agent, walking a route or standing. A press on
it selects that id wherever it is on its route. The scene draws a mover in several copies, one shown at a time as it
passes behind and in front of things; each carries the id, and only the one shown takes a press. Its press area is a
little larger than what it draws, and a press that stays put selects what it went down on even when the mover drove
on from under it, so a moving cart can still be pressed. It is never a stop for the keyboard (focus would chase it
round the floor), so give the same id a control beside it: a row in a list, a `Segmented`, or a label. Spotlight the
same id in a `PanZoom` and the view follows it.

```tsx
const parts = [
  isoRover({ route: aisle, period: 8, select: "cart-1" }),
  isoAgent({ route: walk, loop: "shuttle", select: "agent-1" }),
];
const [selected, setSelected] = useState("cart-1");

<>
  <PanZoom label="The yard" spotlight={selected || undefined} className="h-80">
    <IsoScene extent={[10, 6, 3]} label="The yard" parts={parts} onSelect={setSelected} />
  </PanZoom>
  <Segmented
    label="Follow"
    name="movers"
    options={[
      { value: "", label: "Whole yard" },
      { value: "cart-1", label: "Cart 1" },
      { value: "agent-1", label: "Agent 1" },
    ]}
    value={selected}
    onChange={setSelected}
  />
</>;
```

A mover stands where `progress` puts it while it is not running. To stop one where it is and set it off again from
there, keep its props and pass them on through `setRouteStatus` whenever its status changes:

```ts
let cart: IsoRoverProps = { route, period: 8 };
cart = setRouteStatus(cart, "blocked"); // stops where it is now
cart = setRouteStatus(cart, "running"); // goes on from there, the way it was heading
```

### Kitbashing a floor that holds together

- Put parts side by side, not inside each other. The scene sorts every part as a box in three dimensions, so a cart
  drives under a crane beam, a crate rides under a raised belt and a drone flies over a roof; two boxes that share
  space fall back to comparing centres, which is where wrong overlaps come from.
- A part's `at` is its far corner, on the floor. A raised belt is lifted by its `at`'s z (or the z of its `points`);
  its `height` is only its thickness above that, solid down to that z, on stilts below it. Movers (`isoRover`, a routed `isoAgent`, conveyor crates) take
  `route` waypoints instead, at the height they travel. Movers whose cycles fit a common one (equally long, or 4 s
  and 6 s: every 12 s; a shuttle's cycle is twice its `period`) are ordered against each other as they move; others
  (3.6 s and 4 s) only where one passes wholly behind, in front of or over the other. So give crossing routes periods
  with small whole ratios. Movers that share an aisle drive lanes of their own: offset their routes across it by at
  least a mover's width and a margin (a cart is 0.46 wide, an agent 0.38), as `FactoryFloor` does for its rovers, or
  they drive through each other.
- An arm reaches 1.15 from the middle of its base and its links swing 0.8 over the higher of `pick` and `place`:
  what it reaches over must be lower, so keep racks and machines out of its reach. It picks from the end of a belt
  and places onto the start of one, never mid-belt: `pick` 0.2 in from the end, `place` 0.2 in from the start, on the
  belts' centre lines. Keep it on the belts' beat and it hands work along: its `period` is the time between two crates
  on a belt (the belt's `period` ÷ `items`), its `delay` 0, and the belts' crates ride at least 1 apart (a straight
  belt at least `items` + 0.5 long). The crate that reaches the end waits there for it, and the one it puts down rides
  away on the next belt. At their defaults an arm keeps the beat of a belt short enough to carry one crate (under
  1.8). Where nothing takes its crate away (a belt that is stopped, a pad), stand an `isoCrate` on `place` (its `at`
  0.18 back from it along x and y): the crate it puts down lands on that one and stays. `FactoryFloor` does all this
  for its `arm` stations: their pads stand 0.2 in from each side, and the belts reach in to meet them. A belt there
  runs when the station it feeds runs, and an arm hands on only what reaches it: a running arm whose belt in brings
  nothing swings empty, the belt out of a stopped one carries nothing, and on a stopped belt out the crate it puts
  down stays on a crate at its start. First in the line, it lifts its work off a crate standing on its pad; last,
  it sets it down on one. Its `scanner`, `gate` and `dock` stations work the same way, in plain sight: the belt into
  one and the strip across it are one run, so a crate rides on through the scanner's arch, under the gate's raised
  boom (and, while the boom is down, waits before it; a done gate's boom is up and its stopped crates stand under it) and across the dock. First in the line, a pad sends its work out from
  a crate standing at its start; where the next station stands still, or the line ends, what crosses it lands on a
  crate standing at its end and stays.
- A mast's rings sort in a slab just in front of its dish (0.1 deep, 1.44 wide and tall, centred on the dish): keep
  other tall parts out of it, as out of a hall's chimney.
- A rack with `stacker` has an aisle 0.45 deep along its near face (+y of an x rack, +x of a y rack), running 0.5
  past its near end to the in-feed pad. Keep the aisle clear and end a belt at the pad.
- `isoGroup` moves a set of parts together and sorts them as one machine, by the box round its parts unless you
  give `size` and `height`; labels, zones and pipes on the floor in it still draw in their own layers. Props come first, then the
  parts, placed in the group's own space: `isoGroup({ at: [6, 2, 0] }, [isoBox({ size: [2, 2, 0.3] }), …])`. In a part of your own,
  `drawBox`, `drawPlane`, `drawPolygon` and `drawBeacon` take points in the part's own space and add the group's
  offset themselves. To make a machine you built selectable, give it an `isoLabel` with `select` (its button, the stop
  for the keyboard) and draw its body as a target for the same id:
  `{ ...group, render: (ctx) => h("g", selectTarget("ship"), group.render(ctx)) }`.
- Zones and pipes lie on the floor under everything, so draw areas first in your head and put machines on them. A
  pipe whose points are above the floor (z > 0) runs overhead instead: a tube on legs, sorted among the machines so a
  cart drives under it. Start and end it at a building's face, not inside it.
- A belt lifted off the floor (`at` or `points` above z 0) stands on a pair of stilts under each end and evenly
  between, no more than 2 apart: route carts under it between them. A drone casts a faint mark on the floor under it.
- Motion is CSS and follows `status`: a part that is not running stands still, so a quiet floor looks quiet.

A `FactoryFloor` line can stand on a floor of yours, in a larger scene: leave out its own floor with `floor: false`
and place its parts with `isoGroup`. Put the rest beside the line or in front of it, not behind: the line's labels
rise over whatever stands behind it.

```tsx
const line = factoryFloor({ stations, rovers: 1, floor: false });
const [w, d] = line.extent;
<IsoScene
  extent={[w + 4, d, 3.6]}
  label="A site"
  parts={[
    isoFloor({ size: [w + 4, d] }),
    isoGroup({ key: "line" }, line.parts),
    isoTank({ at: [w + 2.2, 0.4, 0], level: 0.6, label: { title: "Cache" } }),
    isoMast({ at: [w + 1.8, d - 1.2, 0], status: "running", label: { title: "Live" } }),
  ]}
/>;
```

`<FactoryFloor rovers={1} />` adds a cart shuttling along the aisle. A rover's `route` needs at least one waypoint
(one means parked) and a pipe at least two points; fewer is an error that names the part.

`FactoryFloor`'s station labels never overlap, at any `unit` from 4 up and in either layout: where two would meet, the
one on the left stands on a taller pole, or hangs to the left of its pole where that keeps it lower. No pole runs
through another label's point, pole or plate: a pole that cannot rise straight past one (in a U, a front-row label right
under a back-row one) stops short of it or steps across before it rises. At a small unit, where the labels stand far
taller and wider than the stations, the poles may step further across, each left of the one to its right, and the labels
stack high over the line. Below 4 this is not promised: from about 3.7 down it cannot hold on every floor (where a U
turns, a gate's lamp can stand less than a pole's first rise under the dock's point over it, so no pole could get past),
and 4 leaves a margin over that. The labels never cover a station's code or its crew (`agents`), and with `items` they
keep clear of every place work rests (a queue, a pile, a dock) and of all three places in each crew, whether any rests
or stands there or not, so they stand still as work moves, as the crews start and stop, and as `agents` goes between
none and three. Without `items` they keep clear of the crew there now, so they can move when a crew comes or goes. Each
label takes the room of the widest words its second line can show (by default its status, or its load, or "Needs you" at
a blocked gate), so the scene's frame stands still as they change, and with `fit` the drawing keeps its scale. With
`fit` in a narrow container, a smaller `unit` (16–20) keeps them readable against the machines. The labels, the codes
and the piles' counts are laid out for the `unit` of the scene that draws them: `factoryFloor()`'s parts in a scene of
your own at another `unit` look as they would at that one.

A label you place yourself (`isoLabel`, or a part's `label`) takes the room its words take now. Where it reaches past
the scene's `extent`, it grows the frame, so a second line that ticks ("40%", then "1,204 hits/s") would move the whole
drawing. Give it `details`, the other words that line may show (the widest is enough: `details: ["100%"]`), and it
keeps room for the widest of them, as FactoryFloor's labels do: the frame stands still. The plate is still drawn for
`detail`. Its two lines carry `data-part="title"` and `data-part="detail"`, to restyle them by.

Labels you place yourself are not kept apart from each other, as FactoryFloor's are: two labelled parts a few units
apart (a tower and a mast 4 units apart along x, at a `unit` of 32) can put their labels over each other. Separate them
yourself: a taller pole on one (`rise: 60`), one flag hanging the other way (`side: "left"`), a leader that steps across
before it rises (`step`), or more room between the parts. The selected one (`selected`) is always drawn over the other
labels, so it is never covered and a click on it is its own; the rest are drawn back to front.

### A scene larger than its panel

A hall of thirty stations does not fit a panel at a size its labels can be read at. Put the scene in a `PanZoom`, and
give the frame a height:

```tsx
<PanZoom label="The hall" spotlight={lastFailed} className="h-96">
  <IsoScene extent={[24, 18, 4]} label="The hall" parts={parts} onSelect={setSelected} />
</PanZoom>
```

- The frame fits its content, whole and centred, and fits it again when either changes size, until the reader moves
  it. From then on the view is theirs; Fit hands it back. Leave `fit` off the scene inside: the frame does the fitting.
  In a box that is hidden and shown (a `Collapsible`), it keeps its view and shows it from the first frame, fitted to
  the size it is shown at.
- A drag pans, and so does the wheel, both ways. A pinch, or the wheel with Ctrl or ⌘ held, zooms about the pointer;
  two fingers on a touch screen pinch and carry. The page behind does not scroll or zoom while the pointer is in the
  frame, so do not make one as tall as the window on a page that has to scroll past it. A hand that takes the content
  while it glides takes it where it is drawn; a press that is only a click lets the glide go on. Nor does the frame
  move the content from under a hand that holds it: what it would have done (follow the spotlight, fit) waits until the
  hand lets go.
- The click that ends a drag of more than a few pixels never reaches the content, so panning selects nothing.
- −, + and Fit are buttons in the frame's corner. With the keyboard on them the arrow keys pan, `+` and `-` zoom and
  `0` fits; what a key moves focus to inside the content (a station's label) is brought into the frame, clear of
  those buttons, and kept there if the view is gliding somewhere else.
- `spotlight` is the id of something in the content, as it carries it in `data-select` (a station, an item, an
  `isoCritter`, a rover or an agent with `select`). While it is given and the view is not the reader's, the view moves
  in on that thing: a display nobody is touching shows where something just happened. All of the thing is in the
  frame: two and a half times the fitted size, or less where that would leave some of it out (a selectable group round
  a long belt). What is too large to frame whole even at the fit keeps its label's button in the frame. It stays with
  the thing: to where a crate is going as it glides there, after it when it is sent on later, and to it when it comes
  onto the floor after the spotlight named it. Take it away and the view goes back to the fit.
- A spotlit mover that loops round a route (a running cart, drone or agent) is followed every frame: the view moves in
  on it over 700 ms and then keeps it in the middle of the frame, at one scale chosen from its size, measuring the copy
  of it that is shown (a label that selects the same id stays where it is, and is not what the view follows). Spotlight
  another and the view moves over to it, at a scale chosen for it. Following stops at once when the reader takes the
  view, the spotlight goes, the mover stops (it is then framed where it stands), the frame or the tab is hidden, or the
  frame is cleaned up, and pauses while the frame is scrolled out of sight; nothing runs while nothing that moves is
  spotlit. With `prefers-reduced-motion` the movers stand still, and the view frames one where it stands; let go again,
  it follows again.
- The view glides only when the frame moves it (to a spotlight, to the fit, for a button), never under the reader's
  hand, and not at all with `prefers-reduced-motion`. `onViewChange` reports `{ scale, fitted }`, and `maxZoom`
  (default 6) is how far the reader can zoom in.
- Focus rings and selection marks stay as wide on screen at every zoom (`screenStroke`, which reads the content's
  `--pan-zoom-scale`); everything else is drawn larger as the reader zooms in. Under a hand that zooms, the variable
  is written at most every 120 ms (each write restyles the whole content), so a ring catches up a moment after.

It moves any content, not only a scene (a `TaskGraph`, a diagram of your own). Without a framework, it is
`attachPanZoom(frame, handlers)` on an element with `PAN_ZOOM.root()`, a child marked `data-part="content"`
(`PAN_ZOOM.content`) and `panZoomControls(state)` after it; the arithmetic (`fitView`, `zoomAbout`, `pinchView`,
`spotlightView`, `revealView`, which takes the boxes to keep clear of) is exported for a frame of your own.

## Tracked work items

Pass `items` and each one becomes a crate waiting on the belt into its station (on the pad, for a dock). The first
station has no belt in: unless it is a dock, its items wait on the floor before it, so start a line with a dock to
give them a pad. Change an item's `at` and the crate travels along the belt, into the machine and out the other side.
A crate's status shows in more than its colour: hatched sides while running, dotted while queued, crossed when
failed, and the status glyph on its lid when blocked, done or idle. `highlight` picks one out to follow: it is
drawn in signal with a pennant, a solid lid on sides that keep their texture (solid when its status shows by a glyph).
A station shows up to four crates in a row; with more waiting, the last place becomes a pile marked `+N` on its open
side, away from the row, and the highlighted crate always keeps a place in the row. `placeItems` is that rule as a pure function.
A count never moves a label: the labels stand where they would with no tracked work. The count takes the first of a few
places clear of every label, the pennant and the other counts (its open side, centred over the pile, over the row, a
little higher, then down beside the pile), and is drawn over everything but the labels' boxes, on a halo that breaks a
label's pole passing behind it.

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

## Forms, overlays and tables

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

## More form controls, content and layout

The rest of what an app's plain screens need, on the same rules. Every one is in both shells and on both docs pages
(sections Forms, Content and Layout).

- **Forms**: `Fieldset` (a group with one legend, hint and error), `Radio` / `RadioGroup`, `Choice` (a radio or
  checkbox drawn as a card with a detail line), `Segmented` (a few exclusive options in a row), `InputGroup` (an
  input with an icon, a prefix, a unit or a button inside its border), and `Textarea` with `autosize`.
  `TagInput` holds a short list of values as chips. `width="auto"` on `Input`, `Select` and `InputGroup` lets several
  share a wrapping row.
- **Checklists**: `CheckItem` (a checkbox, a title that may be a link, a detail line, a figure and one action), in an
  `ItemGroup` or a list of your own. `TextureText` keeps words readable on a textured row.
- **Content**: `Icon` (25 drawn icons), `Callout` (a message in the status vocabulary, with actions), `Disclosure`
  (native `<details>`), `CodeBlock` with a copy button, `Diff`, `KeyValues`, `EmptyState`, `Divider`,
  `IdentityPlate`, `Markdown`, and `Critter` (a worker drawn from its name and posed by what it is doing; see
  [Critters](#critters)).
- **Layout**: `AppFrame` (a bar, an aside and a dock around one region that scrolls), `ScrollFollow` (a container that stays at its
  end while the reader is there, and leaves them alone when they scroll up), `PanZoom` (a frame to drag and zoom a
  large drawing in; see [A scene larger than its panel](#a-scene-larger-than-its-panel)), `Panel` with `footer`, `fill` and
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

A chat for agent sessions is built on these: see [Chat over ACP](acp-chat.md).

A short list, a checklist row, and a button on the code an agent wrote:

```tsx
<Field label="Repositories">
  <TagInput
    value={repos}
    onChange={setRepos}
    suggestions={known}
    check={(name) => (known.includes(name) ? null : `No repository called ${name}.`)}
  />
</Field>
<CheckItem title={task.title} href={task.url} detail={task.source} value="25m" checked={task.done} onChange={tick}>
  <Button size="sm" variant="ghost">Skip</Button>
</CheckItem>
<Markdown
  text={reply}
  codeActions={(block) => block.language === "sh" && [{ label: "Run", onAction: ({ code }) => run(code) }]}
/>
```

What `check` refuses stays in the box with its sentence under it. `codeActions` is asked about every code block the
library's parser finds, except one that is still arriving.

## Decisions, commands, and more views than cells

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

## Critters

`<Critter name="planner-01" status="running" pose="thinking" />` draws a worker as a small character seeded from its
name: bots, pods, beasts and crawlers for agents, `kind="human"` for people, `kind="runner"` for carts. Nothing is
generated by a model: a name becomes a critter in well under a millisecond, and the same name always draws the same
one. Sizes are `sm` 24 px (beside a line of text), `md` 32 px (where an identity plate stands), `lg` 48 px (on a card)
and `xl` 96 px; `crop` is `bust` at sm and md, `full` above.

Two props say what it is doing, and they never cross:

- **`status`** is one of the six statuses. It alone colours the chest lamp (which carries the status glyph too),
  sets a face (failed crosses the eyes, blocked widens them) and decides whether anything moves: only `running`
  loops, and `still` stops even that.
- **`pose`** is any word for what it is doing, yours or an agent's: `think`, `read`, a chat tool kind, `triage`. It is
  shape only (how the arms and head sit, the eyes and mouth, what the hands hold, a corner mark that reads at 24 px).
  An unknown word takes the status's own pose, as an unknown tool kind gets no icon.

Beside a visible name a critter is decoration (`aria-hidden`); standalone, give it a `label`. `AgentCard` draws one
in place of its identity plate when you pass it as `figure` (`figure={critter({ name, status, frame: "plate" })}`),
and `chatActivity(state)` turns a chat into `{ status, pose, detail }` for one.

### Colour

A critter paints with five roles, each a theme token of its own: `line` (`--color-critter-line`, the ink), `face`
(`--color-critter-face`, bodies and heads), `shade` (screens, hair, undersides), `detail` (seams, livery, the ground)
and `eye` (sockets and glints, never tinted). They follow the ink and surfaces until a theme sets them, so a theme can
dress its critters apart from its panels.

On top of that, each name is dealt an identity **tint**: one of six soft fills, `--color-critter-1` to `-6`, chosen
in both themes never to read as a status. The `tint` trait names it, so it can be pinned like any part. Then a
critter's own `paint` wins, role by role:

```tsx
<Critter name="builder-07" />                                          // dealt a tint
<Critter name="builder-07" traits={{ tint: "plain" }} />               // the theme's own face
<Critter name="builder-07" paint={{ face: "var(--color-series-3)" }} /> // one critter, any token
<span className="text-series-1"><Critter name="x" paint={{ face: "currentColor" }} /></span>
```

The order is the theme, the kit's `paint`, the tint, then the `paint` prop. Props in the hands and the corner tag
keep the untinted face, so they read against any body; a `face` given in `paint` paints them too. Values are tokens
only (`var(--color-…)` or `currentColor`): anything else throws, naming the role. To brand a crew, give a kit its own
`tints` (and `remove: { tints: [...] }` the built-in ones), or have a generator pin `tint` per team. Colour is
identity, never state: severity still goes in `status`, and the lamp stays the status's.

### Five levels of your own

1. **Props**: `name`, `status`, `pose`, `size`, `crop`, `kind`, `still`, `frame="plate"`, `paint`.
2. **Pinned traits.** `traits={{ plan: "pod", topper: "antenna", tint: "critter-3" }}` pins those and seeds the rest. `seed={worker.id}`
   keeps a renamed worker's look. To keep a look forever, store `critterTraits(name)` (plain JSON) and pass it back
   whole as `traits`.
3. **Poses as data**, inline or as words for the whole app:

   ```ts
   const triage: CritterPose = {
     extends: "read",
     label: "Triaging",
     mark: "bang",
     joints: { head: { turn: -6 } },
     loops: [{ part: "eyes", motion: "scan", period: 1 }],
   };
   <Critter name="inspector" status="running" pose={triage} />; // one-off
   export const CREW_KIT = extendCritterKit(CRITTER_KIT, {
     poses: { triage, "on-call": { extends: "rest", hold: { R: "page" }, mark: "clock", label: "On call" } },
     aliases: { "label-issue": "triage", page: "on-call" },
   });
   // <Critter name="inspector" status="running" pose="label_issue" kit={CREW_KIT} />  → triage, eyes scanning
   ```

   Joints are `body head eyes mouth topper armL armR handL handR legL legR mark`; arms turn 0 hanging, 90 out, 180
   up. Loops play only while running, at most three per pose; a custom `motion` is a keyframe name your own CSS
   defines that starts and ends at no change.

4. **Parts, props and marks** are small draw functions that return `h()` nodes:

   ```ts
   const partyHat: CritterPart = {
     id: "party-hat",
     draw: (c) => {
       const half = c.fix(c.box.w * 0.22, "party-hat half");
       return [
         h("path", { d: `M${-half} 0L0 -9L${half} 0Z`, ...c.outline() }),
         c.lod >= 1 && h("circle", { key: "pom", cx: 0, cy: -9, r: 1.2, ...c.outline(c.paint.shade) }),
       ];
     },
   };
   export const PARTY_KIT = extendCritterKit(CRITTER_KIT, {
     parts: { topper: [partyHat] },
     // a plan that lists its toppers deals the hat only once it is on the list
     plans: CRITTER_PLANS.map((p) =>
       p.slots.topper ? { ...p, slots: { ...p.slots, topper: [...p.slots.topper, "party-hat"] } } : p,
     ),
   });
   ```

   A part paints only with `c.paint` and `c.outline()` / `c.stroke()`, sizes lines with `c.line`, `c.feature` and
   `c.radius`, moves only through `c.loop()`, draws fine detail behind `c.lod`, and draws no text, ids or `url()`.
   Entries with an id already in the kit replace it; `remove: { topper: ["propeller"] }` drops one.

5. **Your own generator.** A `CritterGenome` turns the seed into traits. Wrap the built-in deal (`t.roll()`) rather
   than rewrite it, and use `t.pick` and `t.rng`, never `Math.random`:

   ```ts
   const genome: CritterGenome = (t) => {
     if (t.seed.startsWith("human-")) return t.roll({ kind: "human" });
     if (t.seed.startsWith("tester-")) return t.roll({ pins: { plan: "pod", eyes: "lens", tool: "magnifier" } });
     if (t.seed.startsWith("builder-") && t.rng("hard-hat")() < 1 / 3) return t.roll({ pins: { topper: "hard-hat" } });
     return t.roll();
   };
   export const TEAM_KIT = extendCritterKit(PARTY_KIT, { genome });
   ```

   A new body plan is a `CritterPlan` with `anchors(build)` and `slots`; poses are written against joints, so every
   pose works on it.

**Keep the guard rail.** Put an app's critters in one file (`src/app/critters.ts`), define each kit once at module
level (traits are memoised per kit), and lint it in a test: `expect(lintCritterKit(TEAM_KIT)).toEqual([])`. Lint
draws sample names in every kind, pose, status and size, and names the source of each problem
(`part topper/party-hat: fill "orange" is not a token`). An app-wide wrapper keeps the kit in one place:
`const Crew = (p: CritterProps) => <Critter kit={TEAM_KIT} {...p} />` (in Svelte, a component with the same props).

**What stays stable.** A name keeps its critter across releases while its parts are redrawn. Adding a part to a slot
moves only the names that now prefer it (about one in the slot's number of parts): the deal is a weighted rendezvous
pick per slot, so nothing else reshuffles. Renaming or removing a part is an upgrade note. Store the traits of a look
you must never lose.

## Charts with nothing to show

Every chart accepts an empty array, and the number charts skip values that are not finite. An empty chart is a
dotted baseline with "No data yet" and a label that says so; an unknown `YieldGauge` value shows a dash.
`quantile(values, 0.5)` is the same interpolation `CycleStrip` uses, so a headline figure can match the chart.

## Restyling

You own the files, so anything can be edited. Short of that: every component takes `className` / `class`
(merged last, so yours wins), and inner elements carry `data-part` hooks:

```tsx
<AgentCard className="[&_[data-part=name]]:text-base" … />
<Panel level={2} title="…" /> // heading level fits your page outline
```

## Your states, in six words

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

Your words for what a worker is doing go in a critter's `pose` (shape only); its severity still goes in `status`.
Case, spaces and `_` do not matter, and every chat tool kind has a pose:

| Words                                            | Pose                       |
| ------------------------------------------------ | -------------------------- |
| thinking, plan, planning                         | `think`                    |
| speaking, reply, message, talk                   | `speak`                    |
| reading, open                                    | `read`                     |
| editing, write, writing, delete                  | `edit`                     |
| searching, grep, find                            | `search`                   |
| executing, run, command, terminal, bash, shell   | `execute`                  |
| fetching, download, web, browse                  | `fetch`                    |
| agent, delegating, subagent, handoff             | `delegate`                 |
| testing, check, verify, inspect                  | `test`                     |
| building, compile, make                          | `build`                    |
| shipping, deploy, release, move                  | `ship`                     |
| reviewing, approve                               | `review`                   |
| asking, question, needs-you                      | `ask`                      |
| working, busy, starting, switch_mode, other      | `work`                     |
| waiting · sleeping, paused, off                  | `wait` · `sleep`           |
| idle, ready · finished, merged · broken, crashed | `rest` · `cheer` · `slump` |

With no word, or one the kit does not know, a critter takes its status's pose: idle `rest`, queued `wait`, running
`work`, blocked `ask`, failed `slump`, done `cheer`.

## A toast or a callout

- A **toast** (`createToaster()`, `<Toaster>`) reports the result of something the reader just did and needs nothing
  more from them: "Retried WO-1093", "Saved". It goes by itself after five seconds; a failed one stays until
  dismissed. Nothing on the page should depend on it being read.
- A **callout** (`<Callout>`) is a state of the page that lasts: a failure with a way out ("Retry"), a warning, a
  decision to make. It sits next to what it is about and stays until that changes or the reader dismisses it.
  Without a `status` it is a notice, which is not a state: "GitHub's hourly limit is used up, this is the last
  known state".

When an action fails, use both only if the reader may have moved on: the toast says it failed, the callout at the
place says what to do.
