[← README](../README.md)

# Build your first factory

From nothing to a working factory in four steps: a production line drawn from your data, a yard of buildings
around it, a part of your own, and the rules that keep it honest. About fifteen minutes.

It starts where the README's [Quick start](../README.md#quick-start) ends: the registry added, the components
installed and the stylesheet imported. Every sample on this page is a file in this repository (`src/docs/guide/` and
`tests/guide-vault.test.ts`), type-checked and run by `npm run check`; `tests/guide.test.tsx` fails if this page and
those files ever differ. The samples import this repository's barrels (`@/core`, `@/react`); in an app that
installed everything (`npx shadcn@latest add @kitbash/react`) they are `@/kitbash/core` and `@/kitbash/react`. They
are React; the Svelte spelling is at the end of step 1.

## 1. A line from your data

`FactoryFloor` draws a whole line from two arrays: `stations`, one per stage in line order, and `items`, the work
moving through it. Pick each station's `variant` by what the stage does: `dock` where work enters or leaves, `press`
to build or transform, `scanner` to test or inspect, `gate` for an approval or a review, `arm` for an agent working
by hand, `machine` for anything else.

Kitbash knows six statuses: `idle`, `queued`, `running`, `blocked`, `failed` and `done`. Your app has its own words.
Map them once, at the edge of your app, and nothing past that line needs to know yours:

<!-- sample: src/docs/guide/line.ts -->

```ts
import type { FloorItem, FloorStation, Status } from "@/core";

// Your app's own words for the state of a job...
export type JobState = "waiting" | "working" | "needs-review" | "errored" | "merged";
export interface Job {
  id: string;
  stage: string;
  state: JobState;
}

// ...mapped onto Kitbash's six, once, at the edge of your app
const STATUS: Record<JobState, Status> = {
  waiting: "queued",
  working: "running",
  "needs-review": "blocked",
  errored: "failed",
  merged: "done",
};
export const toItems = (jobs: Job[]): FloorItem[] =>
  jobs.map((j) => ({ id: j.id, at: j.stage, status: STATUS[j.state] }));

// One station per stage, in line order, each drawn by what the stage does
export const STATIONS: FloorStation[] = [
  { id: "intake", label: "Intake", status: "done", variant: "dock", queue: 3 },
  { id: "build", label: "Build", status: "running", variant: "press", load: 0.8, agents: 2 },
  { id: "test", label: "Test", status: "running", variant: "scanner" },
  { id: "review", label: "Review", status: "blocked", variant: "gate" },
  { id: "ship", label: "Ship", status: "idle", variant: "dock" },
];

export const JOBS: Job[] = [
  { id: "PR-412", stage: "build", state: "working" },
  { id: "PR-415", stage: "test", state: "working" },
  { id: "PR-409", stage: "review", state: "needs-review" },
  { id: "PR-418", stage: "intake", state: "waiting" },
  { id: "PR-401", stage: "ship", state: "merged" },
];
```

Then the component. `highlight` is the job this view is about (the run on screen); `selected` is the reader's choice.
Passing `onSelect` turns every station and every crate into a button that reports its id; keep the id in state and
hand it back as `selected`:

<!-- sample: src/docs/guide/first-floor.tsx -->

```tsx
import { FactoryFloor } from "@/react";
import { useState } from "react";
import { JOBS, STATIONS, toItems, type Job } from "./line";

export function FirstFloor({ jobs = JOBS, following }: { jobs?: Job[]; following?: string }) {
  const [selected, setSelected] = useState<string>();
  return (
    <FactoryFloor
      stations={STATIONS}
      items={toItems(jobs)}
      highlight={following} // the one job this view is about
      selected={selected} // the reader's choice: a station's id or a job's
      onSelect={(id) => setSelected((was) => (was === id ? undefined : id))}
      unit={24}
    />
  );
}
```

![The line from step 1: an intake dock, PR-412, the job this view follows, flagged with a pennant on the belt into a press, a scanner testing PR-415, a review gate with its boom down and PR-409 waiting before it, and an idle shipping dock, in a U](./assets/guide-1-floor.png)

Change a job's `stage` and its crate rides the belts there, into each machine and out the other side. Each crate
shows its status by texture or glyph as well as colour: hatched while running, dotted while queued, crossed when
failed. With five stations or more the line folds into a U; `layout="line"` keeps it straight.

**In Svelte** the props and the core are the same; only the framework's idioms change: `class` for `className`,
`$state` for `useState`, `onSelect` spelled the same.

<!-- sample: src/docs/guide/FirstFloor.svelte -->

```svelte
<script lang="ts">
  import { FactoryFloor } from "@/svelte";
  import { JOBS, STATIONS, toItems, type Job } from "./line";

  let { jobs = JOBS, following }: { jobs?: Job[]; following?: string } = $props();
  let selected = $state<string>();
</script>

<FactoryFloor
  stations={STATIONS}
  items={toItems(jobs)}
  highlight={following}
  {selected}
  onSelect={(id) => (selected = selected === id ? undefined : id)}
  unit={24}
/>
```

## 2. A yard around it

`factoryFloor()` is the function behind the component. It returns scene props (`extent`, `parts`, `label`), so you can
add parts of your own and hand the lot to `IsoScene`. It takes the component's props; what the component did for you,
you now do yourself: pass `selectable: true` to make its stations and crates buttons, and `onSelect` to the scene.

Here a yard stands behind the line, at negative `y`, and each building shows a state of its own: a hall lights its
glazing and smokes while it runs (`isoShed`), a tower lights floors with load (`isoTower`), a tank shows how full it
is (`isoTank`), a rack fills its slots with stored work and, with `stacker`, a crane puts more away while it runs
(`isoRack`), and a mast sends out rings with the traffic it serves (`isoMast`). A cart (`isoRover`) shuttles along
the aisle between them.

<!-- sample: src/docs/guide/first-yard.tsx -->

```tsx
import {
  factoryFloor,
  isoFloor,
  isoLabel,
  isoMast,
  isoRack,
  isoRover,
  isoShed,
  isoTank,
  isoTower,
  isoZone,
  type IsoChild,
} from "@/core";
import { IsoScene } from "@/react";
import { useState } from "react";
import { JOBS, STATIONS, toItems, type Job } from "./line";

export function FirstYard({ jobs = JOBS }: { jobs?: Job[] }) {
  const [selected, setSelected] = useState<string>();
  // the line as scene props: its parts sit on its own floor, from [0, 0, 0] to [w, d]
  const line = factoryFloor({ stations: STATIONS, items: toItems(jobs), selected, selectable: true });
  const [w, d] = line.extent;
  const busy = STATIONS.some((s) => s.status === "running") ? "running" : "idle";
  // the yard: a strip of floor 6 deep behind the line (−y), each building showing a state of its own
  const yard: IsoChild[] = [
    isoFloor({ at: [0, -6, 0], size: [w, 6] }),
    isoShed({ at: [0.6, -5.6, 0], size: [3, 2, 0.9], status: busy, code: "H1" }), // lit and smoking while it runs
    isoTower({ at: [4.4, -5.4, 0], status: busy, load: 0.6 }), // the scheduler: floors light with load
    isoTank({ at: [6.3, -5.6, 0], level: 0.4 }), // the cache: how full it is
    isoRack({ at: [8.7, -5.6, 0], bays: 4, count: 7, status: busy, stacker: true }), // stored builds
    isoMast({ at: [12, -5.4, 0], facing: "y", status: busy, traffic: 0.7 }), // what shipped, serving
    isoZone({ at: [w - 3.8, -3.2, 0], size: [3.4, 1.1], fill: "dots", title: "staging" }), // where work waits
    isoRover({
      route: [
        [0.8, -1.4, 0],
        [w - 1, -1.4, 0],
      ],
      loop: "shuttle",
      period: 8,
      status: busy,
      carrying: "info",
    }),
    isoLabel({ at: [2.1, -4.6, 1.3], title: "Build hall", detail: "2 agents", status: busy }),
    isoLabel({ at: [7.1, -4.8, 1.6], title: "Cache", detail: "40%" }),
    isoLabel({ at: [12.4, -5, 3], title: "API", detail: "70% traffic", status: busy }),
  ];
  return (
    <IsoScene
      // the area you mean to frame; parts outside it (the yard, at −y) grow the frame, so nothing is cut off
      extent={[w, d, 3]}
      unit={22}
      label={`Behind the line, a yard: a build hall, the scheduler, a cache, stored builds, the API. ${line.label}`}
      parts={[...yard, ...line.parts]}
      onSelect={(id) => setSelected((was) => (was === id ? undefined : id))}
    />
  );
}
```

![The same line with a yard behind it: a build hall smoking, a control tower with lit floors, a cache tank, an artifact rack with its stacker crane, an API mast sending rings, a dotted staging area and a cart in the aisle](./assets/guide-2-yard.png)

Positions are `at: [x, y, z]` in grid units, from a part's far corner: `+x` runs down-right, `+y` down-left, `+z` up.
The order of `parts` does not matter: the scene sorts them in three dimensions, so the cart passes in front of the
hall without help, and labels always stay on top. Keep parts side by side, never inside each other, and keep the
space a part claims clear: a rack's stacker aisle is 0.45 deep along its near face and runs 0.5 past its near end, and
a mast's rings fill a slab in front of its dish.

- **`extent`** is the box you mean to frame, from the origin. A part outside it grows the frame, so nothing is cut
  off; here the line's own extent is enough and the yard grows the frame up and to the right.
- **`unit`** is pixels per world unit (default 32). Lower it to fit a wide scene; with `fit` the drawing takes its
  container's width at any size, and `unit` then sets how large labels are against the machines.
- **Labels** (`isoLabel`) are always flat and face the reader; put essential words there, never on a skewed face.
- **Zones** (`isoZone`) are painted floor that draws under everything: `dots` where work waits, `hatch` for
  something provisional, `cross` for scrap.

## 3. A part of your own

A part is a plain object, an `IsoPart`: where it stands (`at`), what it stands on (`footprint`), how tall it is
(`height`), a `layer` (0 for objects) and `render(ctx)`, which returns markup. Draw with `drawBox`, `drawPlane`,
`drawPolygon` and `drawBeacon`: they take points in the same space as `at` and add `ctx.offset` for you, so the part
also works inside an `isoGroup`. `footprint` and `height` are what the scene sorts by, so give the whole box,
whatever sits on top included. A piece that stands apart from the body (a lamp on a post, a chimney) goes in
`apart`, and is sorted on its own:

<!-- sample: src/docs/guide/vault.ts#vault -->

```ts
import {
  drawBeacon,
  drawBox,
  drawPlane,
  h,
  routeMotion,
  STATUS_META,
  type IsoFill,
  type IsoPart,
  type IsoPose,
  type IsoRouteProps,
  type IsoSpan,
  type Status,
  type Vec3,
} from "@/core";

export interface IsoVaultProps {
  /** Far-bottom corner. The vault is 1.2 × 1.2 × 1; its lamp stands 0.4 beyond it along x. */
  at?: Vec3;
  status?: Status;
  key?: string;
}

// what the door says, by texture as well as colour: hatch in progress, dots waiting, cross failed
const DOOR: Partial<Record<Status, IsoFill>> = { running: "hatch", queued: "dots", failed: "cross" };

/** A secrets vault: a squat safe whose door shows its status, and a lamp on a post beside it. */
export function isoVault({ at = [0, 0, 0], status = "idle", key }: IsoVaultProps): IsoPart {
  if (at.length !== 3 || !at.every(Number.isFinite)) throw new Error("isoVault: `at` must be three finite numbers");
  const { tone } = STATUS_META[status];
  const [x, y, z] = at;
  // the lamp stands apart from the safe, so the scene sorts it on its own: a pod can pass behind one, not the other
  const lamp: IsoPart = {
    at: [x + 1.55, y + 0.15, z],
    footprint: [0.1, 0.1],
    height: 1.45, // its post and its lamp
    layer: 0,
    key: key && `${key}-lamp`,
    render: (ctx) => drawBeacon(ctx, { at: [x + 1.6, y + 0.2, z], status, height: 1.3 }),
  };
  return {
    at,
    footprint: [1.2, 1.2], // what it stands on, so the scene can sort it
    height: 1, // how far it reaches up, so a drone can fly over it
    layer: 0,
    key,
    apart: [lamp],
    render: (ctx) =>
      h(
        "g",
        null,
        drawBox(ctx, { at, size: [1.2, 1.2, 1], tone, top: "tint" }),
        // the door, on the face that looks toward +y; its handle is drawn in the face's own flat space
        drawPlane(ctx, {
          plane: "left",
          at: [x + 0.3, y + 1.2, z + 0.85],
          size: [0.6, 0.7],
          fill: DOOR[status] ?? "paper",
          tone,
          decal: h("circle", {
            cx: 0.45 * ctx.unit,
            cy: 0.35 * ctx.unit,
            r: 0.07 * ctx.unit,
            fill: "var(--color-surface)",
            stroke: "var(--color-ink)",
          }),
        }),
      ),
  };
}
```

A part that moves implements `travel`: where it is at each moment of its cycle (`pose`), and a `copy` to draw for one
stretch of it. The scene follows it round, finds each stretch in which it stands in a different place in the order,
and draws one copy per stretch, shown only then, so it passes behind and in front of things in pure CSS.
`routeMotion` does the route, the clock and the CSS for you:

<!-- sample: src/docs/guide/vault.ts#courier -->

```ts
const POD = 0.4;

/** A courier pod that carries a secret along a route. It moves only while running. */
export function isoCourier(props: IsoRouteProps & { key?: string }): IsoPart {
  const motion = routeMotion(props, "isoCourier"); // checks the route; names the part in its errors
  const { tone } = STATUS_META[props.status ?? "running"];
  // the box it fills with its centre on the floor at p
  const pose = (p: Vec3): IsoPose => ({ at: [p[0] - POD / 2, p[1] - POD / 2, p[2]], size: [POD, POD, POD] });
  // one drawing of it, shown only during `show`: the scene asks for one per stretch of its route
  const copy = (show: IsoSpan[] | null, _look: string | undefined, key: string | undefined, laps = 1): IsoPart => {
    const rest = pose(motion.point(motion.still).p);
    return {
      at: rest.at,
      footprint: [POD, POD],
      height: POD,
      layer: 0,
      key,
      render: (ctx) => {
        // drawn round the origin: the carrier moves it along the route
        const pod = drawBox(
          { ...ctx, offset: [0, 0, 0] },
          { at: [-POD / 2, -POD / 2, 0], size: [POD, POD, POD], tone, top: "tint" },
        );
        return motion.carrier(ctx, show, [pod], undefined, laps);
      },
    };
  };
  const still = copy(null, undefined, props.key);
  if (!motion.active) return still; // standing still, it is one box, sorted like anything else
  return {
    ...still,
    travel: { pose: (f) => pose(motion.point(f).p), copy, clock: motion.clock, lapped: true },
  };
}
```

![A secrets vault with a hatched door and its lamp on a post beside it, and a courier pod passing behind both](./assets/guide-3-part.png)

Test it the way the scene sees it: `drawOrder(parts)` returns the order the scene will draw them in, back to front,
copies of movers included. In this repository `npm run rules` checks source files for raw colours; in your app, check
the markup itself, as this test does, along with the rest of the contract: no status draws `NaN`, and a prop the part
cannot draw fails where the part is made, naming the part and the prop:

<!-- sample: tests/guide-vault.test.ts -->

```ts
import { drawOrder, isoBox, isoScene, toHtml, type IsoChild, type Status, type Vec3 } from "@/core";
import { describe, expect, it } from "vitest";
import { isoCourier, isoVault } from "../src/docs/guide/vault";

const order = (parts: IsoChild[]) => drawOrder(parts).map((p) => p.key ?? "");
const STATUSES: Status[] = ["idle", "queued", "running", "blocked", "failed", "done"];

describe("isoVault and isoCourier", () => {
  it("sort among other parts: the vault behind a crate in front of it, its lamp on its own", () => {
    const keys = order([
      isoBox({ at: [1, 3, 0], size: [1, 1, 1], key: "crate" }),
      isoVault({ at: [1, 1, 0], key: "v" }),
    ]);
    expect(keys.indexOf("v")).toBeLessThan(keys.indexOf("crate"));
    expect(keys).toContain("v-lamp");
  });

  it("draw a courier going round the vault behind it and in front of it", () => {
    // its near leg passes close enough in front that the two overlap on screen (from 2.8 on they only touch, and the
    // scene leaves a pair that never overlaps in any order)
    const route: [Vec3, ...Vec3[]] = [
      [0.5, 0.5, 0],
      [3.9, 0.5, 0],
      [3.9, 2.6, 0],
      [0.5, 2.6, 0],
    ];
    const keys = order([isoVault({ at: [1.2, 1, 0], key: "v" }), isoCourier({ route, key: "pod" })]);
    const v = keys.indexOf("v");
    expect(keys.slice(0, v).some((k) => k.startsWith("pod"))).toBe(true);
    expect(keys.slice(v + 1).some((k) => k.startsWith("pod"))).toBe(true);
  });

  it("paint in tokens only, and never draw NaN", () => {
    for (const status of STATUSES) {
      const parts = [isoVault({ status }), isoCourier({ route: [[0, 3, 0], [4, 3, 0]], status })]; // prettier-ignore
      const html = toHtml(isoScene({ extent: [5, 5, 2], label: "A vault", parts }, "t"));
      expect(html).not.toMatch(/NaN/);
      expect(html).not.toMatch(/(?:fill|stroke)="(?!none|url\(|var\(|currentColor)/);
    }
  });

  it("name themselves and the prop when they cannot draw", () => {
    expect(() => isoVault({ at: [0, Number.NaN, 0] })).toThrow(/isoVault: `at`/);
    expect(() => isoCourier({ route: [] as never })).toThrow(/isoCourier: `route`/);
  });
});
```

## 4. Motion and access

**Motion means compute.** Animate only what is working right now (`STATUS_META[status].active`, true only for
`running`) or what just changed (a crate gliding to its new station). Every built-in part follows this: a blocked
press stands still, an idle rack's crane is parked, a stopped cart waits where `progress` puts it. Do the same in
yours: `routeMotion` moves the courier only while it runs, and a loop of your own is added only when `active` is
true, in the `animation` shorthand, never in a longhand beside it. No idle loops, no hover wiggles. With
`prefers-reduced-motion`, Kitbash's styles cut every animation short and glides become jumps, so a scene must read
standing still: a status shows in texture and a glyph as well as colour (the door's hatch, the lamp), never only in
motion.

**Access.** A scene is one image with the `label` you give it, so make that a sentence about what it shows. With
`onSelect` it becomes a group of buttons instead, one per station, crate or selectable part, each named with what it
is and its status; Tab reaches each once, and Enter or Space selects as a click does. The reader's choice is framed
in ink and its button marked `aria-current`. A test of that, from `tests/guide.test.tsx`:

<!-- sample: tests/guide.test.tsx#a11y -->

```tsx
it("is a group of named buttons that says which one the reader chose", () => {
  const el = mount(<FirstFloor />);
  const svg = el.querySelector("svg")!;
  expect(svg.getAttribute("role")).toBe("group"); // with onSelect; one image without
  expect(svg.getAttribute("aria-label")).toMatch(/^Factory floor/);
  const build = el.querySelector('[role="button"][data-select="build"]')!;
  expect(build.getAttribute("aria-label")).toMatch(/Build/);
  press(build); // Enter or Space, as a click
  expect(el.querySelector('[data-select="build"][aria-current="true"]')).not.toBeNull();
});
```

![The line with the Build station chosen from the keyboard: its label raised on a hard shadow with the focus ring round it, and the press framed in ink](./assets/guide-4-select.png)

Where to go next: [Components and patterns](./components.md) has every floor part and the rules for a floor that
holds together; [`llms.txt`](../llms.txt) lists every prop; [`AGENTS.md`](../AGENTS.md) has the isometric kit's
rules in full.
