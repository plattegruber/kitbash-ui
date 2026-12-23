/**
 * The isometric kit's demos, shared by both docs pages: the part gallery (one small scene per part), the cell composed
 * by hand and its source. Each page renders these with its own panels; the codes are the same on both.
 */
import {
  STATUSES,
  isoAgent,
  isoArm,
  isoBeacon,
  isoBox,
  isoConveyor,
  isoCrane,
  isoCritter,
  isoFloor,
  isoLabel,
  isoMast,
  isoPipe,
  isoRack,
  isoRover,
  isoShed,
  isoStack,
  isoStation,
  isoTank,
  isoTower,
  isoZone,
  type IsoSceneProps,
  type Status,
} from "@/core";
import { liftedBeltScene } from "./lifted";

/** One part in the gallery: a small scene, captioned with the part's name and what it is for. */
export interface GalleryPart {
  /** The panel's code, the same on both pages. */
  code: string;
  /** The part's function name, or names. */
  name: string;
  note: string;
  /** Two columns wide: for a part shown in its variants side by side. */
  wide?: boolean;
  scene: IsoSceneProps;
}

export function partGallery({
  run,
  live,
  tankLevel,
  towerLoad,
  traffic,
}: {
  run: Status;
  live: boolean;
  /** How full the running tank is, 0–1. */
  tankLevel: number;
  /** The tower's load, 0–1. */
  towerLoad: number;
  /** The serving mast's traffic, 0–1. */
  traffic: number;
}): GalleryPart[] {
  return [
    {
      code: "I-01",
      name: "isoBox",
      note: "The solid everything is made of. Per-face fills.",
      scene: {
        extent: [3, 3, 1.4],
        unit: 30,
        label: "Three boxes with different fills",
        parts: [
          isoBox({ at: [0, 1.6, 0], size: [1.2, 1.2, 1.2] }),
          isoBox({
            at: [1.5, 1.6, 0],
            size: [1.2, 1.2, 0.7],
            tone: "signal",
            top: "solid",
            left: "tint",
            right: "dense",
          }),
          isoBox({
            at: [1.5, 0, 0],
            size: [1.2, 1.2, 1],
            tone: "info",
            top: "dots",
            left: "hatch",
            right: "cross",
          }),
        ],
      },
    },
    {
      code: "I-02",
      name: "isoStation",
      note: "machine · press · scanner (test, review) · arm (work by hand) · dock · gate (approval, policy check). Only a running one moves; a gate's boom swings when it opens or closes.",
      wide: true,
      scene: {
        extent: [13, 2.2, 2],
        unit: 21,
        label: "Station variants: machine, press, scanner, arm, dock and gate",
        parts: (["machine", "press", "scanner", "arm", "dock", "gate"] as const).map((variant, i) =>
          isoStation({
            at: [i * 2.2, 0.1, 0],
            variant,
            status: variant === "dock" ? "done" : run,
            load: 0.7,
            code: `0${i + 1}`,
          }),
        ),
      },
    },
    {
      code: "I-03",
      name: "isoConveyor",
      note: "Flow between stations. `period` sets speed; it moves only while its `status` is running (the default), and a stopped belt keeps its crates where they are.",
      scene: {
        extent: [4, 2.6, 1],
        unit: 30,
        label: "Two conveyors",
        parts: [
          isoConveyor({ at: [0, 0.2, 0], length: 4, status: run, items: 4 }),
          isoConveyor({
            at: [0, 1.7, 0],
            length: 4,
            status: "failed",
            tone: "fail",
            crateFill: "cross",
            items: 2,
          }),
        ],
      },
    },
    {
      code: "I-04",
      name: "isoConveyor · lifted",
      note: "A belt with `at` above z 0 stands on stilts, no more than 2 apart: a cart drives under it between them.",
      scene: liftedBeltScene({ live }),
    },
    {
      code: "I-05",
      name: "isoConveyor · points",
      note: "A belt that turns corners. Crates ride round the turntables and sort past whatever stands in the bend.",
      wide: true,
      scene: {
        extent: [8, 3.4, 1],
        unit: 26,
        label: "A belt with two corners",
        parts: [
          isoBox({ at: [3.05, 0.2, 0], size: [1.3, 1.2, 1], tone: "info", left: "tint" }),
          isoConveyor({
            points: [
              [0.4, 0.6, 0],
              [2.4, 0.6, 0],
              [2.4, 2.8, 0],
              [5, 2.8, 0],
              [5, 0.6, 0],
              [7.6, 0.6, 0],
            ],
            status: run,
            items: 7,
            period: 12,
          }),
        ],
      },
    },
    {
      code: "I-06",
      name: "isoArm",
      note: "Picks work up and puts it down. It swings only while running. On its belts' beat (period = a belt's period ÷ items), it takes the crate that reaches the end of one and puts it down as the next starts on the other.",
      scene: {
        extent: [4.3, 2.4, 1.9],
        unit: 30,
        label: "A robot arm between two belts",
        parts: [
          isoConveyor({ at: [0, 1.4, 0], length: 1.5, items: 1, period: 4, status: run }),
          isoConveyor({ at: [2.7, 1.4, 0], length: 1.5, items: 1, period: 4, status: run }),
          // 0.2 in from the end of the belt in and the start of the belt out, where their crates stop and start
          isoArm({
            at: [1.75, 1, 0],
            pick: [1.3, 1.75, 0.4],
            place: [2.9, 1.75, 0.4],
            status: run,
            carrying: "signal",
            period: 4,
          }),
        ],
      },
    },
    {
      code: "I-07",
      name: "isoRack",
      note: "Storage that fills from the bottom shelf. Dotted slots are room to spare. stacker: a crane in the aisle in front stores work while running; the hatched slot is the one it fills next.",
      scene: {
        extent: [3.9, 1.6, 1.8],
        unit: 30,
        label: `A rack with 5 of 9 slots full and a stacker crane in front of it (${run}), and a short rack`,
        parts: [
          isoRack({ at: [0.1, 0.1, 0], count: 5, stacker: true, status: run }),
          isoRack({ at: [2.9, 0.2, 0], axis: "y", bays: 2, levels: 2, count: 4, tone: "ok", status: "done" }),
        ],
      },
    },
    {
      code: "I-08",
      name: "isoRover",
      note: "cart · drone. A cart faces the way it drives; a drone flies at the height of its route. They move only while running.",
      wide: true,
      scene: {
        extent: [7.4, 2.2, 2.4],
        unit: 30,
        label:
          "A cart on a loop round a machine, a blocked cart parked off the loop, and a drone flying over a second machine",
        parts: [
          isoBox({ at: [1.3, 0.75, 0], size: [0.8, 0.5, 0.9], tone: "info", left: "tint" }),
          isoBox({ at: [4.9, 0.4, 0], size: [1.6, 1.4, 1.2], tone: "neutral" }),
          isoRover({
            variant: "drone",
            route: [
              [4.2, 1.1, 1.9],
              [7.1, 1.1, 1.9],
            ],
            loop: "shuttle",
            status: run,
            carrying: "info",
            period: 4,
          }),
          isoRover({
            route: [
              [0.5, 0.4, 0],
              [2.9, 0.4, 0],
              [2.9, 1.6, 0],
              [0.5, 1.6, 0],
            ],
            status: run,
            carrying: "signal",
            period: 6,
          }),
          // parked in a bay off the loop: a cart that stops on the loop is in the way of the one that runs on it
          isoRover({ route: [[3.6, 1.9, 0]], status: "blocked" }),
        ],
      },
    },
    {
      code: "I-09",
      name: "isoCrane",
      note: "A gantry. The trolley carries work across the span.",
      scene: {
        extent: [3.4, 1.6, 2.3],
        unit: 26,
        label: "A gantry crane over a stack",
        parts: [
          isoCrane({ at: [0.2, 0.1, 0], span: 3, status: run, carrying: "info", height: 1.8, period: 3.5 }),
          isoStack({ at: [0.6, 0.6, 0], count: 3 }),
        ],
      },
    },
    {
      code: "I-10",
      name: "isoZone",
      note: "Painted floor. dots = staging, hatch = provisional, cross = quarantine.",
      scene: {
        extent: [2.4, 4.4, 0.4],
        unit: 28,
        label: "Three floor zones",
        // each title runs along its zone's near-left edge, 2 long: room for it at this unit
        parts: [
          isoFloor({ size: [2.4, 4.4], grid: "none" }),
          isoZone({ at: [0.2, 0.2, 0], size: [2, 1.2], fill: "dots", tone: "info", title: "STAGE" }),
          isoZone({ at: [0.2, 1.6, 0], size: [2, 1.2], fill: "hatch", tone: "warn", title: "TRIAL" }),
          isoZone({ at: [0.2, 3, 0], size: [2, 1.2], fill: "cross", tone: "fail", title: "SCRAP" }),
        ],
      },
    },
    {
      code: "I-11",
      name: "isoShed",
      note: "sawtooth: the roof glazing lights up · flat: the roof fans spin. It smokes while running.",
      wide: true,
      scene: {
        extent: [6.4, 2, 2],
        unit: 26,
        label: "Two halls: a sawtooth roof and a flat roof with fans",
        parts: [
          isoShed({ at: [0.2, 0.1, 0], size: [2.6, 1.8, 0.8], status: run, code: "H1" }),
          isoShed({
            at: [3.5, 0.1, 0],
            size: [2.7, 1.8, 0.8],
            roof: "flat",
            status: run,
            code: "SV",
            chimney: false,
          }),
        ],
      },
    },
    {
      code: "I-12",
      name: "isoTank · isoTower",
      note: "Something that fills up; something that oversees.",
      scene: {
        extent: [3.6, 1.6, 2.6],
        unit: 24,
        label: "Two tanks and a control tower",
        parts: [
          isoTank({
            at: [0.1, 0.1, 0],
            radius: 0.6,
            height: 1.3,
            status: run,
            level: tankLevel,
          }),
          isoTank({ at: [1.4, 0.1, 0], radius: 0.6, height: 1.3, level: 0.3 }),
          isoTower({
            at: [2.7, 0.3, 0],
            size: [0.9, 0.9, 2.2],
            status: run,
            load: towerLoad,
          }),
        ],
      },
    },
    {
      code: "I-13",
      name: "isoMast",
      note: "Where shipped work serves the world. Rings run out while it serves, more with traffic; a failed dish sags.",
      scene: {
        extent: [3.4, 2.9, 3],
        unit: 32,
        label: `Three masts: one ${run === "running" ? "serving" : "idle"}, one rate-limited, one down`,
        parts: [
          isoMast({
            at: [0.1, 2, 0],
            height: 2.6,
            status: run,
            traffic,
            code: "P1",
          }),
          isoMast({ at: [1.3, 1, 0], height: 2.2, status: "blocked", facing: "y" }),
          isoMast({ at: [2.5, 0, 0], height: 2.6, status: "failed" }),
        ],
      },
    },
    {
      code: "I-14",
      name: "isoStack · isoCrate",
      note: "Queue depth as a pile of work.",
      scene: {
        extent: [3.4, 2, 1.6],
        unit: 30,
        label: "Stacks of 3, 9 and 14",
        parts: [
          isoStack({ at: [0, 0.6, 0], count: 3 }),
          isoStack({ at: [1.2, 0.6, 0], count: 9, tone: "signal" }),
          isoStack({ at: [2.4, 0.6, 0], count: 14, tone: "warn" }),
        ],
      },
    },
    {
      code: "I-15",
      name: "isoAgent",
      note: "Workers. Hover while working; give one a `route` and it walks.",
      scene: {
        extent: [2.6, 1.6, 1.3],
        unit: 34,
        label: "Three agents",
        parts: [
          isoAgent({ at: [0.2, 0.6, 0], status: run }),
          isoAgent({ at: [1.1, 0.6, 0], status: "blocked" }),
          isoAgent({ at: [2, 0.6, 0], status: "idle" }),
        ],
      },
    },
    {
      code: "I-16",
      name: "isoBeacon",
      note: "One lamp per state.",
      scene: {
        extent: [3.2, 0.6, 1],
        unit: 34,
        label: "Beacons for each status",
        parts: STATUSES.map((s, i) => isoBeacon({ at: [0.2 + i * 0.55, 0.3, 0], status: s, height: 0.7 })),
      },
    },
    {
      code: "I-17",
      name: "isoLabel",
      note: "Callouts always face the reader.",
      scene: {
        extent: [2.4, 1.6, 2.2],
        unit: 30,
        label: "A labelled box",
        parts: [
          isoBox({ at: [0.4, 0.2, 0], size: [1.2, 1.2, 0.8], left: "tint", tone: "ok" }),
          isoLabel({ at: [1, 0.8, 0.8], title: "Review", detail: "9 queued", status: "queued" }),
        ],
      },
    },
    {
      code: "I-18",
      name: "isoPipe · isoFloor",
      note: "Routes on the ground: rework, data. Points above the floor run a pipe overhead, on legs where it runs far.",
      scene: {
        extent: [4, 3, 1.4],
        unit: 28,
        label:
          "Two buildings on a floor: a pipe overhead on a leg feeds one from the other, and a route on the floor flows back",
        parts: [
          isoFloor({ size: [4, 3] }),
          isoBox({ at: [0.2, 0.3, 0], size: [0.7, 0.8, 1.1] }),
          isoBox({ at: [3.1, 0.3, 0], size: [0.7, 0.8, 1.1] }),
          isoPipe({
            points: [
              [0.9, 0.7, 0.8],
              [3.1, 0.7, 0.8],
            ],
            tone: "info",
            flow: live,
          }),
          isoPipe({
            points: [
              [3.45, 1.1, 0],
              [3.45, 2.4, 0],
              [0.55, 2.4, 0],
              [0.55, 1.1, 0],
            ],
            tone: "warn",
            flow: live,
          }),
        ],
      },
    },
    {
      code: "I-24",
      name: "isoCritter",
      note: "A critter on the floor, in the pose of its work. Only a running one moves; `select` makes it a thing to press.",
      scene: {
        extent: [3.4, 1.6, 1.5],
        unit: 32,
        label: `Three critters on a floor: one ${run === "running" ? "editing" : "idle"}, one blocked, one idle`,
        parts: [
          isoFloor({ size: [3.4, 1.6] }),
          isoCritter({ at: [0.3, 0.5, 0], name: "builder-07", status: run, pose: "edit" }),
          isoCritter({ at: [1.45, 0.5, 0], name: "tester-03", status: "blocked" }),
          isoCritter({ at: [2.6, 0.5, 0], name: "planner-01" }),
        ],
      },
    },
  ];
}

/** The cell composed by hand from parts: two build lines that merge into one test station, with a rework route. */
export function cellScene({
  run,
  blocked,
  testLoad,
  testQueue,
}: {
  run: Status;
  /** Line B is held up: its press is blocked, its belts stop and turn amber, and work flows back on the rework route. */
  blocked: boolean;
  /** The test station's load, 0–1, if known. */
  testLoad: number | undefined;
  /** How much waits at the test station, if known. */
  testQueue: number | undefined;
}): IsoSceneProps {
  // part for part, in the order of CELL_SOURCE beside it
  return {
    extent: [11, 7.4, 2.6],
    unit: 30,
    label: "Two build lines merging into one test station",
    parts: [
      isoFloor({ size: [11, 7.4], title: "CELL B — MERGE" }),
      isoStation({ at: [1, 0.8, 0], variant: "press", status: run, code: "B1" }),
      isoStation({ at: [1, 4.4, 0], variant: "press", status: blocked ? "blocked" : run, code: "B2" }),
      isoConveyor({ at: [3, 1.45, 0], length: 4.65, status: run, period: 5 }),
      isoConveyor({
        at: [3, 5.05, 0],
        length: 3.6,
        items: 2,
        status: blocked ? "blocked" : run,
        tone: blocked ? "warn" : "signal",
      }),
      isoConveyor({
        at: [6.6, 2.15, 0],
        axis: "y",
        length: 2.9,
        reverse: true,
        items: 2,
        status: blocked ? "blocked" : run,
        tone: blocked ? "warn" : "signal",
      }),
      isoStation({ at: [7.65, 0.8, 0], status: run, load: testLoad, code: "T1" }),
      isoStack({ at: [7.7, 3.3, 0], count: testQueue ?? 4 }),
      isoAgent({ at: [3.4, 3, 0], status: run }),
      isoAgent({ at: [4.3, 3.4, 0], status: blocked ? "blocked" : "idle" }),
      isoPipe({
        tone: "warn",
        dashed: true,
        flow: blocked,
        points: [
          [9.65, 1.8, 0],
          [10.4, 1.8, 0],
          [10.4, 6.6, 0],
          [2, 6.6, 0],
          [2, 6.45, 0],
        ],
      }),
      isoLabel({ at: [1.2, 1, 1.46], title: "Build A", status: run }),
      isoLabel({ at: [1.2, 4.6, 1.46], side: "left", title: "Build B", status: blocked ? "blocked" : run }),
      isoLabel({ at: [7.9, 1, 1.3], title: "Test", detail: `${testQueue ?? 4} queued`, status: run }),
    ],
  };
}

/** The source shown beside the composed cell: the same scene, part for part, as it stands while both lines run. */
export const CELL_SOURCE = `<IsoScene extent={[11, 7.4, 2.6]} unit={30}
  label="Two build lines merging into one test station"
  parts={[
    isoFloor({ size: [11, 7.4],
      title: "CELL B — MERGE" }),
    isoStation({ at: [1, 0.8, 0], variant: "press",
      status: "running", code: "B1" }),
    isoStation({ at: [1, 4.4, 0], variant: "press",
      status: "running", code: "B2" }),
    isoConveyor({ at: [3, 1.45, 0], length: 4.65,
      period: 5 }),
    isoConveyor({ at: [3, 5.05, 0], length: 3.6,
      items: 2 }),
    isoConveyor({ at: [6.6, 2.15, 0], axis: "y",
      length: 2.9, reverse: true, items: 2 }),
    isoStation({ at: [7.65, 0.8, 0], status: "running",
      load: 0.71, code: "T1" }),
    isoStack({ at: [7.7, 3.3, 0], count: 4 }),
    isoAgent({ at: [3.4, 3, 0], status: "running" }),
    isoAgent({ at: [4.3, 3.4, 0], status: "idle" }),
    isoPipe({ tone: "warn", dashed: true,
      points: [[9.65, 1.8, 0], [10.4, 1.8, 0],
        [10.4, 6.6, 0], [2, 6.6, 0], [2, 6.45, 0]] }),
    isoLabel({ at: [1.2, 1, 1.46], title: "Build A",
      status: "running" }),
    isoLabel({ at: [1.2, 4.6, 1.46], side: "left",
      title: "Build B", status: "running" }),
    isoLabel({ at: [7.9, 1, 1.3], title: "Test",
      detail: "4 queued", status: "running" }),
  ]}
/>

// Held up, line B's press and idle agent are "blocked",
// its belts status: "blocked", tone: "warn", and the pipe
// flow: true.

// The same call works in React and Svelte.
// Or let data draw the whole line:
<FactoryFloor stations={stations}
  rework={{ from: "test", to: "build" }} />`;
