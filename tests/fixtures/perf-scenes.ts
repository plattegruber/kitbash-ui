// The scenes the performance budget measures (tests/perf-budget.test.ts counts what each costs, scripts/perf.mjs
// times the heaviest): the docs' scenes and the example's, at a few states of their simulations, and two built to be
// heavy. Each is made from fixed inputs, so what it draws is the same on every machine.
import {
  factoryFloor,
  isoArm,
  isoConveyor,
  isoFloor,
  isoRover,
  type FloorItem,
  type FloorStation,
  type IsoChild,
  type Status,
  type Vec3,
} from "../../src/core";
import {
  floorItems as docsItems,
  initialState as docsStart,
  step as docsStep,
  type SimState,
} from "../../src/docs/sim";
import { siteScene } from "../../src/docs/site";
import { worksScene } from "../../src/docs/works";
import { yardScene } from "../../src/docs/yard";
import {
  agents,
  capped,
  floorItems,
  initialState,
  lineStatus,
  stations,
  step,
  type FactoryState,
} from "../../src/example/sim";
import { STORE_SLOTS, yardScene as exampleYard, type YardInputs } from "../../src/example/yard";
import { docsFloor } from "./docs-floor";

// for scripts/perf.mjs, which bundles this module and draws its scenes with them
export { isoScene, toHtml } from "../../src/core";

/** A scene to measure: what `isoScene` takes, less the id. */
export interface PerfScene {
  name: string;
  extent: [number, number, number];
  parts: IsoChild[];
  unit?: number;
  label: string;
}

const docsAt = (ticks: number): SimState => {
  let s = docsStart();
  for (let i = 0; i < ticks; i++) s = docsStep(s);
  return s;
};
const exampleAt = (ticks: number): FactoryState => {
  let s = initialState();
  for (let i = 0; i < ticks; i++) s = step(s, "12:00:00");
  return s;
};

/**
 * What `make` returns with the page's clock at 0. The docs yard keeps its rovers between calls and stops or starts them
 * with setRouteStatus, which reads the page's clock (in Node, `performance.now()`): where a rover stops would otherwise
 * depend on when the scene was made.
 */
function atTimeZero<T>(make: () => T): T {
  Object.defineProperty(performance, "now", { value: () => 0, configurable: true, writable: true });
  try {
    return make();
  } finally {
    delete (performance as { now?: unknown }).now;
  }
}

/** The docs page's scenes for its simulation `sim`, with `run` as the page's play button gives it. */
function docsScenes(sim: SimState, tag: string): PerfScene[] {
  const run: Status = "running";
  const floor = factoryFloor({
    title: "LINE 1 — MAIN",
    rovers: 1,
    items: docsItems(sim.orders),
    highlight: sim.orders[0]?.id,
    stations: sim.stations,
    rework: { from: "test", to: "build", active: sim.incident?.station === "test" },
  });
  return [
    { name: `docs floor ${tag}`, ...floor },
    {
      name: `docs yard ${tag}`,
      ...atTimeZero(() =>
        yardScene({
          run,
          blocked: !!sim.incident,
          load: sim.stations[2].load ?? 0.6,
          queue: sim.stations[3].queue ?? 3,
        }),
      ),
    },
    {
      name: `docs works ${tag}`,
      ...worksScene({ run, failing: sim.incident?.kind === "failed", stored: 3 + (sim.shipped % 7) }),
    },
    {
      name: `docs site ${tag}`,
      ...siteScene({ stations: sim.stations.filter((s) => ["build", "test", "ship"].includes(s.id)), live: true }),
    },
  ];
}

/** The example's yard inputs for a state, as the Control Room works them out (`Yard` in its tab). */
function yardInputs(sim: FactoryState): YardInputs {
  const crew = agents(sim);
  const line = lineStatus(sim);
  const live = sim.running && !capped(sim);
  const working = crew.filter((a) => a.status === "running").length;
  const janitor = crew.find((a) => a.name === "janitor");
  const lastHour = sim.shipped.filter((s) => sim.tick - s.tick < 60).length;
  const shipping = sim.orders.some((o) => o.stage === "ship") || sim.shipped.some((s) => sim.tick - s.tick < 2);
  const last = sim.shipped.at(-1);
  return {
    hall: janitor?.status ?? "idle",
    hallDetail: sim.policies.night ? "next 02:00" : "off",
    run: line === "idle" ? "idle" : capped(sim) ? "blocked" : working ? "running" : "idle",
    load: working / crew.length,
    busy: `${working}/${crew.length}`,
    budgetLeft: Math.round(Math.max(0, 1 - sim.spend / sim.budget) * 20) / 20,
    moneyLeft: `$${Math.max(0, sim.budget - sim.spend).toFixed(0)}`,
    stored: Math.min(STORE_SLOTS, sim.shippedToday),
    lastStored: last ? `#${last.n}` : undefined,
    moving: live && shipping ? "running" : "idle",
    prod: live && lastHour ? "running" : lastHour || sim.shippedToday ? "done" : "idle",
    lastHour,
    traffic: Math.min(1, lastHour / 4),
  };
}

/** The example's Control Room scenes for a state: its floor (LINE 1) and its yard. */
function exampleScenes(sim: FactoryState, tag: string): PerfScene[] {
  const floor = factoryFloor({
    title: "LINE 1",
    stations: stations(sim),
    items: floorItems(sim),
    rework: {
      from: "test",
      to: "build",
      active: sim.orders.some((o) => o.stage === "test" && o.status === "failed"),
    },
  });
  return [
    { name: `example floor ${tag}`, ...floor },
    { name: `example yard ${tag}`, ...exampleYard(yardInputs(sim)) },
  ];
}

// A cell: a belt in, an arm on the belts' beat, a belt out, on a 2.6 × 1.6 plot at (x, y)
const cell = (x: number, y: number, key: string): IsoChild[] => [
  isoConveyor({ key: `${key}-in`, at: [x, y + 0.9, 0], axis: "x", length: 0.9, items: 1, period: 4 }),
  isoArm({
    key: `${key}-arm`,
    at: [x + 0.95, y + 0.15, 0],
    pick: [x + 0.7, y + 1.25, 0.4],
    place: [x + 1.9, y + 1.25, 0.4],
    carrying: "signal",
    period: 4,
  }),
  isoConveyor({
    key: `${key}-out`,
    points: [
      [x + 1.7, y + 1.25, 0],
      [x + 2.6, y + 1.25, 0],
    ],
    items: 1,
    period: 4,
  }),
];
/** Three by three cells from (x0, y0), `dx` and `dy` apart. */
export const grid = (x0: number, y0: number, dx: number, dy: number) =>
  [0, 1, 2].flatMap((i) => [0, 1, 2].flatMap((j) => cell(x0 + dx * i, y0 + dy * j, `c${i}${j}`)));
export const square = (a: number, b: number): [Vec3, ...Vec3[]] => [
  [a, a, 0],
  [b, a, 0],
  [b, b, 0],
  [a, b, 0],
];

/**
 * A floor of nine cells with four carts and a drone: 9 arms, 18 belts, 2 carts on a circuit round the cells, 2 shuttles
 * across them, a drone climbing over them. The heaviest scene measured.
 */
export const nineCells = (): IsoChild[] => [
  isoFloor({ size: [14, 14] }),
  ...grid(1.4, 1.4, 4, 4),
  isoRover({ key: "cart0", route: square(0.7, 12.7), period: 16 }),
  isoRover({ key: "cart1", route: square(0.7, 12.7), period: 16, delay: 8, carrying: "info" }),
  isoRover({
    key: "cart2",
    route: [
      [4.7, 0.7, 0],
      [4.7, 12.7, 0],
    ],
    loop: "shuttle",
    period: 6,
  }),
  isoRover({
    key: "cart3",
    route: [
      [0.7, 8.7, 0],
      [12.7, 8.7, 0],
    ],
    loop: "shuttle",
    period: 4,
    carrying: "signal",
  }),
  isoRover({
    key: "drone",
    variant: "drone",
    route: [
      [2, 2, 0.3],
      [2, 2, 3],
      [11, 11, 3],
      [11, 11, 0.3],
    ],
    loop: "shuttle",
    period: 4,
  }),
];

/** A FactoryFloor U of eight stations holding thirty items, with two rovers and the rework loop running. */
export function uFloor() {
  const kinds: FloorStation["variant"][] = ["dock", "machine", "press", "arm", "scanner", "gate", "machine", "dock"];
  const states: Status[] = ["queued", "running", "running", "running", "failed", "queued", "running", "done"];
  const floorStations: FloorStation[] = kinds.map((variant, i) => ({
    id: `s${i}`,
    label: `Stage ${i + 1}`,
    variant,
    status: states[i],
    load: (i % 4) / 4,
    queue: i % 3,
    agents: variant === "dock" || variant === "gate" ? 0 : 1 + (i % 2),
    detail: `${i * 3}/9`,
  }));
  const itemStates: Status[] = ["queued", "running", "blocked", "failed", "done"];
  const items: FloorItem[] = Array.from({ length: 30 }, (_, i) => ({
    id: `WO-${100 + i}`,
    at: `s${(i * 5) % 8}`,
    status: itemStates[i % itemStates.length],
  }));
  return factoryFloor({
    title: "LINE U",
    layout: "u",
    stations: floorStations,
    items,
    rovers: 2,
    highlight: "WO-103",
    rework: { from: "s4", to: "s2", active: true },
  });
}

/**
 * Belts packed with crates: a straight belt with as many as it holds, a long one, one that turns twice (a U, 40 long),
 * and two that cross, one lifted over the other. Their crates ride close enough to be ordered against one another; drawn
 * as items² copies (or one belt's crates times the other's), these were the most markup a scene could make from a part.
 */
export const beltScenes = (): PerfScene[] => [
  {
    name: "packed belt",
    extent: [25, 3, 1],
    label: "Packed belt",
    parts: [isoConveyor({ key: "belt", at: [0, 1, 0], length: 25, items: 25 })],
  },
  {
    name: "long belt",
    extent: [60, 3, 1],
    label: "Long belt",
    parts: [isoConveyor({ key: "belt", at: [0, 1, 0], length: 60, items: 46 })],
  },
  {
    name: "U path belt",
    extent: [21, 5, 1],
    label: "Belt in a U",
    parts: isoConveyor({
      key: "belt",
      points: [
        [0, 1, 0],
        [20, 1, 0],
        [20, 4, 0],
        [3, 4, 0],
      ],
    }),
  },
  {
    name: "crossing belts",
    extent: [25, 25, 2],
    label: "One belt lifted over another",
    parts: [
      isoConveyor({ key: "under", at: [0, 10, 0], length: 25, items: 25 }),
      isoConveyor({ key: "over", at: [10, 0, 1.2], axis: "y", length: 25, items: 25 }),
    ],
  },
];

/**
 * Every scene the budget measures. Call it once in a process: the docs yard remembers its rovers from the call before,
 * so a second call can draw them elsewhere.
 */
export function perfScenes(): PerfScene[] {
  return [
    ...docsScenes(docsAt(0), "t0"),
    ...docsScenes(docsAt(40), "t40"),
    { name: "docs floor parts", extent: [10, 11.5, 4], label: "The yard", parts: docsFloor() },
    ...exampleScenes(exampleAt(0), "t0"),
    ...exampleScenes(exampleAt(20), "t20"),
    ...exampleScenes(exampleAt(200), "t200"),
    { name: "nine cells", extent: [14, 14, 4], label: "Nine cells", parts: nineCells() },
    { name: "U of 8, 30 items", ...uFloor() },
    ...beltScenes(),
  ];
}

/** The heaviest scene, the one `npm run perf` times. */
export const HEAVIEST = "nine cells";
