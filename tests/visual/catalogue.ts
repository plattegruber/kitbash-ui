/**
 * What the screenshot tests draw (`npm run visual`): a fixed catalogue, apart from the docs pages, which change
 * often. Each shot is one row of items drawn side by side and compared with its baseline in `baselines/`. Change a
 * shot here only on purpose: its baseline has to be made again (`npm run visual:update`), and looked at.
 *
 * Framework-free: `react.tsx` and `Catalogue.svelte` draw the same list with their shell's components. Shots marked
 * `both` are drawn by both shells and compared with the same baseline, so the shells must agree to the pixel.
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
  isoCrate,
  isoFloor,
  isoGroup,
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
  type CritterProps,
  type CycleStripProps,
  type FactoryFloorProps,
  type FlowRibbonProps,
  type IsoSceneProps,
  type IsoStationProps,
  type LoadMatrixProps,
  type Run,
  type RunTapeProps,
  type SparklineProps,
  type Status,
  type TaskGraphProps,
  type TimelineProps,
  type TrendChartProps,
  type YieldGaugeProps,
} from "@/core";

export interface ChartProps {
  trend: TrendChartProps;
  sparkline: SparklineProps;
  matrix: LoadMatrixProps;
  cycle: CycleStripProps;
  flow: FlowRibbonProps;
  gauge: YieldGaugeProps;
  tape: RunTapeProps;
  timeline: TimelineProps;
  graph: TaskGraphProps;
}
export type ChartName = keyof ChartProps;

export type Item =
  /** `width`: drawn in a box this many px wide, with `fit`, as a scene shown small in an app's panel. */
  | { kind: "scene"; scene: IsoSceneProps; width?: number }
  | { kind: "floor"; floor: Omit<FactoryFloorProps, "selectable"> }
  | { [K in ChartName]: { kind: "chart"; chart: K; props: ChartProps[K]; width: number } }[ChartName]
  | { kind: "critter"; critter: CritterProps };

export interface Shot {
  /** The baseline's file name, without theme and moment. */
  name: string;
  items: Item[];
  /** Drawn by the Svelte shell too, against the same baseline. */
  both?: boolean;
  /** Photographed in the light theme only, and still: the same parts again at another unit. Keeps the baselines small. */
  once?: boolean;
  /** Photographed with motion reduced (`prefers-reduced-motion`), on a page of its own: where each mover stands still. */
  reduced?: boolean;
}

const scene = (props: IsoSceneProps): Item => ({ kind: "scene", scene: props });
const UNITS = [32, 16] as const;
/** Every status: for the parts whose every status shows (stations, beacons, labels, agents). */
const ALL: readonly Status[] = STATUSES;
/** The five every part draws differently (queued draws as idle on most): for the rest, to keep the baselines small. */
const STOPPED: readonly Status[] = ["running", "idle", "blocked", "failed", "done"];

/** One scene per status, side by side: the part drawn by `parts`, framed by `extent`. */
const perStatus = (
  name: string,
  unit: number,
  statuses: readonly Status[],
  extent: IsoSceneProps["extent"],
  parts: (status: Status) => IsoSceneProps["parts"],
): Shot => ({
  name: `${name}-u${unit}`,
  items: statuses.map((status) => scene({ extent, unit, label: `${name}, ${status}`, parts: parts(status) })),
});

const VARIANTS: NonNullable<IsoStationProps["variant"]>[] = ["machine", "press", "scanner", "arm", "dock", "gate"];

function isoShots(unit: number): Shot[] {
  const at = (x: number, y: number, z = 0): [number, number, number] => [x, y, z];
  return [
    ...VARIANTS.map((variant) => ({
      ...perStatus(`station-${variant}`, unit, ALL, [2.2, 2.2, 1.6], (status) => [
        isoStation({ at: at(0.1, 0.1), variant, status, load: 0.7, code: "B2" }),
      ]),
      both: unit === 32 && (variant === "gate" || variant === "arm"),
    })),
    {
      name: `station-reverse-u${unit}`,
      items: VARIANTS.map((variant) =>
        scene({
          extent: [2.2, 2.2, 1.6],
          unit,
          label: `${variant}, reversed`,
          parts: [isoStation({ at: at(0.1, 0.1), variant, status: "running", reverse: true, code: "R1" })],
        }),
      ),
    },
    {
      name: `box-u${unit}`,
      items: [
        scene({
          extent: [3, 3, 1.4],
          unit,
          label: "Boxes with each fill",
          parts: [
            isoBox({ at: at(0, 1.6), size: [1.2, 1.2, 1.2] }),
            isoBox({
              at: at(1.5, 1.6),
              size: [1.2, 1.2, 0.7],
              tone: "signal",
              top: "solid",
              left: "tint",
              right: "dense",
            }),
            isoBox({ at: at(1.5, 0), size: [1.2, 1.2, 1], tone: "info", top: "dots", left: "hatch", right: "cross" }),
          ],
        }),
        scene({
          extent: [3.4, 1, 0.6],
          unit,
          label: "Crates in each tone",
          parts: (["neutral", "signal", "info", "ok", "warn", "fail"] as const).map((tone, i) =>
            isoCrate({ at: at(0.2 + i * 0.55, 0.3), tone, fill: i % 2 ? "hatch" : "tint" }),
          ),
        }),
        scene({
          extent: [3.4, 2, 1.6],
          unit,
          label: "Stacks of 3, 9 and 14",
          parts: [
            isoStack({ at: at(0, 0.6), count: 3 }),
            isoStack({ at: at(1.2, 0.6), count: 9, tone: "signal" }),
            isoStack({ at: at(2.4, 0.6), count: 14, tone: "warn" }),
          ],
        }),
        scene({
          extent: [3.2, 0.6, 1],
          unit,
          label: "A beacon for each status",
          parts: ALL.map((status, i) => isoBeacon({ at: at(0.2 + i * 0.55, 0.3), status, height: 0.7 })),
        }),
      ],
    },
    {
      name: `conveyor-u${unit}`,
      items: [
        scene({
          extent: [4, 3.4, 1],
          unit,
          label: "A running belt, a stopped scrap belt, a reversed belt",
          parts: [
            isoConveyor({ at: at(0, 0.2), length: 4, items: 4 }),
            isoConveyor({ at: at(0, 1.4), length: 4, status: "failed", tone: "fail", crateFill: "cross", items: 2 }),
            isoConveyor({ at: at(0, 2.6), length: 4, reverse: true, tone: "info", items: 2, period: 3 }),
          ],
        }),
        scene({
          extent: [4.6, 3.4, 1.4],
          unit,
          label: "A lifted belt and a cart under it",
          parts: [
            isoConveyor({ key: "over", at: at(0.3, 1.3, 1), length: 4, items: 3 }),
            isoRover({
              key: "cart",
              route: [at(1.4, 0.2), at(1.4, 3.2)],
              loop: "shuttle",
              period: 3,
              status: "running",
              carrying: "info",
            }),
          ],
        }),
      ],
    },
    {
      name: `conveyor-path-u${unit}`,
      both: unit === 32,
      items: [
        scene({
          extent: [8, 3.4, 1],
          unit,
          label: "A belt with two corners round a box",
          parts: [
            isoBox({ at: at(3.05, 0.2), size: [1.3, 1.2, 1], tone: "info", left: "tint" }),
            isoConveyor({
              points: [at(0.4, 0.6), at(2.4, 0.6), at(2.4, 2.8), at(5, 2.8), at(5, 0.6), at(7.6, 0.6)],
              items: 7,
              period: 12,
            }),
          ],
        }),
      ],
    },
    perStatus("arm", unit, STOPPED, [4.3, 2.4, 1.9], (status) => [
      isoConveyor({ at: at(0, 1.4), length: 1.5, items: 1, period: 4, status }),
      isoConveyor({ at: at(2.7, 1.4), length: 1.5, items: 1, period: 4, status }),
      isoArm({
        at: at(1.75, 1),
        pick: at(1.3, 1.75, 0.4),
        place: at(2.9, 1.75, 0.4),
        status,
        carrying: "signal",
        period: 4,
      }),
    ]),
    perStatus("rack", unit, STOPPED, [2.4, 1.4, 1.8], (status) => [
      isoRack({ at: at(0.1, 0.1), count: 5, stacker: true, status }),
    ]),
    {
      name: `rack-variants-u${unit}`,
      items: [
        scene({
          extent: [3.6, 1.6, 1.8],
          unit,
          label: "Racks: along y, over-full, empty",
          parts: [
            isoRack({ at: at(0.1, 0.2), axis: "y", bays: 2, levels: 2, count: 4, tone: "ok", status: "done" }),
            isoRack({ at: at(1, 0.2), bays: 2, levels: 2, count: 9, tone: "warn" }),
            isoRack({ at: at(2.3, 0.2), bays: 2, levels: 3, count: 0 }),
          ],
        }),
      ],
    },
    perStatus("mast", unit, STOPPED, [1.4, 1.4, 3], (status) => [
      isoMast({ at: at(0.3, 0.3), height: 2.6, status, traffic: 0.6, code: "P1" }),
    ]),
    {
      name: `mast-variants-u${unit}`,
      items: [0, 0.5, 1].map((traffic) =>
        scene({
          extent: [1.4, 1.4, 2.4],
          unit,
          label: `A mast facing y, traffic ${traffic}`,
          parts: [isoMast({ at: at(0.3, 0.3), height: 2.2, status: "running", traffic, facing: "y" })],
        }),
      ),
    },
    perStatus("shed", unit, STOPPED, [3, 2, 2], (status) => [
      isoShed({ at: at(0.2, 0.1), size: [2.6, 1.8, 0.8], status, code: "H1" }),
    ]),
    perStatus("shed-flat", unit, STOPPED, [3, 2, 1.4], (status) => [
      isoShed({ at: at(0.2, 0.1), size: [2.7, 1.8, 0.8], roof: "flat", status, code: "SV", chimney: false }),
    ]),
    perStatus("tank-tower", unit, STOPPED, [2.8, 1.6, 2.6], (status) => [
      isoTank({ at: at(0.1, 0.1), radius: 0.6, height: 1.3, status, level: 0.6 }),
      isoTower({ at: at(1.6, 0.3), size: [0.9, 0.9, 2.2], status, load: 0.5, code: "T" }),
    ]),
    {
      name: `tank-levels-u${unit}`,
      items: [undefined, 0, 0.3, 1].map((level) =>
        scene({
          extent: [1.4, 1.4, 1.6],
          unit,
          label: `A tank, level ${level ?? "none"}`,
          parts: [isoTank({ at: at(0.1, 0.1), radius: 0.6, height: 1.3, level })],
        }),
      ),
    },
    perStatus("crane", unit, STOPPED, [3.4, 1.6, 2.3], (status) => [
      isoCrane({ at: at(0.2, 0.1), span: 3, status, carrying: "info", height: 1.8, period: 3.5 }),
      isoStack({ at: at(0.6, 0.6), count: 3 }),
    ]),
    {
      name: `crane-variants-u${unit}`,
      items: [
        scene({
          extent: [1.6, 3.4, 2.3],
          unit,
          label: "A crane along y with an empty hook over a belt",
          parts: [
            isoConveyor({ at: at(0.45, 0), axis: "y", length: 3.4, items: 2 }),
            isoCrane({ at: at(0.1, 0.2), span: 3, axis: "y", status: "running", progress: 0.3 }),
          ],
        }),
      ],
    },
    {
      // a belt laid along the span, between the legs: each leg in front of the belt or behind it as it stands
      name: `crane-along-belt-u${unit}`,
      items: [
        scene({
          extent: [9, 3, 2.6],
          unit,
          label: "A crane along a belt that runs between its legs",
          parts: [
            isoConveyor({ at: at(0.5, 1.15), length: 8, status: "running", items: 4 }),
            isoCrane({ at: at(2.5, 0.8), span: 4, status: "running", carrying: "info" }),
          ],
        }),
      ],
    },
    {
      name: `rover-u${unit}`,
      both: unit === 32,
      items: [
        scene({
          extent: [7.4, 2.2, 2.4],
          unit,
          label: "Two carts round a machine and a drone over a block",
          parts: [
            isoBox({ at: at(1.3, 0.75), size: [0.8, 0.5, 0.9], tone: "info", left: "tint" }),
            isoBox({ at: at(4.9, 0.4), size: [1.6, 1.4, 1.2], tone: "neutral" }),
            isoRover({
              variant: "drone",
              route: [at(4.2, 1.1, 1.9), at(7.1, 1.1, 1.9)],
              loop: "shuttle",
              status: "running",
              carrying: "info",
              period: 4,
            }),
            isoRover({
              route: [at(0.5, 0.4), at(2.9, 0.4), at(2.9, 1.6), at(0.5, 1.6)],
              status: "running",
              carrying: "signal",
              period: 6,
            }),
            isoRover({
              route: [at(0.5, 0.4), at(2.9, 0.4), at(2.9, 1.6), at(0.5, 1.6)],
              status: "blocked",
              progress: 0.9,
            }),
          ],
        }),
      ],
    },
    perStatus("agent", unit, ALL, [1, 1, 1], (status) => [isoAgent({ at: at(0.3, 0.3), status })]),
    perStatus("iso-critter", unit, ALL, [1, 1, 1.5], (status) => [
      isoCritter({ at: at(0.25, 0.25), name: "builder-07", status }),
    ]),
    {
      name: `agent-route-u${unit}`,
      items: [
        scene({
          extent: [4, 2, 1.4],
          unit,
          label: "An agent walking between two machines",
          parts: [
            isoBox({ at: at(0.1, 0.1), size: [1, 1, 1], tone: "info", left: "tint" }),
            isoBox({ at: at(2.9, 0.1), size: [1, 1, 1] }),
            isoAgent({
              route: [at(1.4, 1.5), at(2.6, 1.5), at(2.6, 0.5)],
              loop: "shuttle",
              status: "running",
              period: 3,
            }),
          ],
        }),
      ],
    },
    {
      name: `floor-u${unit}`,
      items: [
        scene({
          extent: [4.4, 2.4, 0.4],
          unit,
          label: "Three zones on a floor",
          parts: [
            isoFloor({ size: [4.4, 2.4], grid: "none" }),
            isoZone({ at: at(0.2, 0.2), size: [1.2, 2], fill: "dots", tone: "info", title: "STAGE" }),
            isoZone({ at: at(1.6, 0.2), size: [1.2, 2], fill: "hatch", tone: "warn", title: "TRIAL" }),
            isoZone({ at: at(3, 0.2), size: [1.2, 2], fill: "cross", tone: "fail", title: "SCRAP" }),
          ],
        }),
        scene({
          extent: [3, 3, 0.6],
          unit,
          label: "A dotted floor with a flowing route",
          parts: [
            isoFloor({ size: [3, 3], grid: "dots", title: "BAY 2" }),
            isoPipe({ points: [at(0.5, 0.5), at(2.5, 0.5), at(2.5, 2.5), at(0.8, 2.5)], tone: "warn", flow: true }),
          ],
        }),
        scene({
          extent: [4.2, 2, 1.6],
          unit,
          label: "A gridded floor, a dashed route and a pipe overhead between two blocks",
          parts: [
            isoFloor({ size: [4.2, 2] }),
            isoBox({ at: at(0.2, 0.4), size: [1, 1, 1.2], tone: "info", left: "tint" }),
            isoBox({ at: at(3, 0.4), size: [1, 1, 1.2] }),
            isoPipe({ points: [at(1.2, 0.9, 0.9), at(3, 0.9, 0.9)], tone: "info" }),
            isoPipe({ points: [at(0.4, 1.7), at(3.8, 1.7)], tone: "neutral", dashed: true }),
          ],
        }),
      ],
    },
    {
      name: `label-u${unit}`,
      items: [
        ...ALL.map((status) =>
          scene({
            extent: [1.6, 1.6, 1.2],
            unit,
            label: `A label, ${status}`,
            parts: [
              isoBox({ at: at(0.3, 0.3), size: [1, 1, 0.6], left: "tint", tone: "ok" }),
              isoLabel({ at: at(0.8, 0.8, 0.6), title: "Review", detail: "9 queued", status }),
            ],
          }),
        ),
        scene({
          extent: [1.6, 1.6, 1.2],
          unit,
          label: "A selected label on the left",
          parts: [
            isoBox({ at: at(0.3, 0.3), size: [1, 1, 0.6] }),
            isoLabel({ at: at(0.8, 0.8, 0.6), title: "Ship", side: "left", selected: true, rise: 40 }),
          ],
        }),
      ],
    },
    {
      name: `group-u${unit}`,
      items: [
        scene({
          extent: [4.6, 2.6, 2.2],
          unit,
          label: "A machine built from a group, beside a belt",
          parts: [
            isoGroup({ at: at(0.2, 0.2), key: "reactor" }, [
              isoBox({ size: [2, 2, 0.3] }),
              isoBox({ at: at(0.5, 0.5, 0.3), size: [1, 1, 1.4], tone: "info" }),
              isoLabel({ at: at(1, 1, 1.7), title: "Reactor", status: "running" }),
            ]),
            isoConveyor({ at: at(2.4, 0.85), length: 2.2, items: 2 }),
          ],
        }),
      ],
    },
  ];
}

/** Parts that sort among each other: a cart in front of a crane over a belt, a drone over a hall and a tower. */
const yard = (unit: number): Shot => ({
  name: `yard-u${unit}`,
  items: [
    scene({
      extent: [9, 5, 3],
      unit,
      label: "A yard: a hall, a tower, a crane over a belt, a cart and a drone",
      parts: [
        isoFloor({ size: [9, 5], title: "YARD" }),
        isoShed({ at: [0.3, 0.3, 0], size: [2.6, 1.8, 0.8], status: "running", code: "H1" }),
        isoTower({ at: [3.4, 0.4, 0], size: [0.9, 0.9, 2.2], status: "running", load: 0.75 }),
        isoConveyor({ at: [4.8, 2.6, 0], length: 3.8, items: 3, period: 5 }),
        isoCrane({ at: [5, 2.2, 0], span: 3, status: "running", carrying: "warn", height: 2, period: 4 }),
        isoRack({ at: [5, 0.3, 0], count: 7, bays: 4, status: "blocked" }),
        // its near lane clear of the mast, the belt and the crane's near legs, which it drove through at 3.4
        isoRover({
          route: [
            [0.6, 3.85, 0],
            [8.4, 3.85, 0],
            [8.4, 4.5, 0],
            [0.6, 4.5, 0],
          ],
          status: "running",
          carrying: "info",
          period: 8,
        }),
        isoRover({
          variant: "drone",
          route: [
            [0.5, 1.2, 2.2],
            [4.5, 1.2, 2.2],
          ],
          loop: "shuttle",
          status: "running",
          period: 4,
        }),
        isoAgent({ at: [3.6, 2.2, 0], status: "running" }),
        isoMast({ at: [0.4, 2.6, 0], height: 2.2, status: "running", traffic: 1 }),
        isoLabel({ at: [3.85, 0.85, 2.2], title: "Scheduler", detail: "75%", status: "running" }),
      ],
    }),
  ],
});

/**
 * Chosen parts beside a belt, with motion reduced, in both shells: an arm station under a gantry crane, a tower over a belt's start.
 * Their outlines give way to every other order, so each crate stands on its belt (one was drawn under it for good).
 */
const chosenBesideBelt: Shot = {
  name: "chosen-beside-belt",
  both: true,
  reduced: true,
  items: [
    scene({
      extent: [6.2, 5.8, 3.2],
      unit: 32,
      label: "A chosen arm station beside a belt, under a crane",
      parts: [
        isoFloor({ size: [6.2, 5.8] }),
        isoConveyor({
          at: [2.4, 1.8, 0],
          axis: "y",
          length: 3.6,
          width: 1,
          items: 2,
          period: 4,
          status: "running",
          key: "b0",
        }),
        isoStation({
          at: [0.8, 3.9, 0],
          size: [1.6, 1.4, 1.2],
          variant: "arm",
          status: "running",
          label: { title: "Pick", selected: true },
          key: "ch",
        }),
        isoCrane({
          at: [0.3, 1.8, 0],
          span: 5.6,
          width: 2.6,
          height: 3,
          status: "running",
          carrying: "info",
          period: 6,
          key: "cr",
        }),
      ],
    }),
    scene({
      extent: [5.6, 5, 3],
      unit: 32,
      label: "A chosen tower beside a belt",
      parts: [
        isoFloor({ size: [5.6, 5] }),
        isoTower({
          at: [2, 2, 0],
          size: [1.8, 1.6, 2.6],
          load: 0.5,
          status: "running",
          label: { title: "Tw", selected: true },
          key: "b",
        }),
        isoConveyor({ at: [0.8, 3.6, 0], axis: "x", length: 4.5, status: "running", items: 4, period: 4, key: "by" }),
      ],
    }),
  ],
};

/**
 * Chosen machines with a raised part behind them on its own supports and something in front, with motion reduced: a
 * walkway on two legs, and a raised belt on its stilts. The outline is drawn over the walkway and the belt along its
 * whole back edge, and under what stands in front (the walkway was drawn over it, as its legs held it back).
 */
const chosenBeforeWalkway: Shot = {
  name: "chosen-before-walkway",
  reduced: true,
  items: [
    scene({
      extent: [4.6, 6.6, 2.4],
      unit: 32,
      label: "A chosen machine before a walkway on legs, a crate in front",
      parts: [
        isoFloor({ size: [4.6, 6.6] }),
        isoStation({
          at: [1, 2, 0],
          size: [1.6, 1.4, 1.2],
          variant: "machine",
          status: "running",
          label: { title: "Build", selected: true },
          key: "c",
        }),
        isoBox({ at: [0.35, 0.5, 1.2], size: [0.5, 6, 0.2], key: "walk" }),
        isoBox({ at: [0.5, 0.7, 0], size: [0.2, 0.2, 1.2], key: "leg0" }),
        isoBox({ at: [0.5, 6.1, 0], size: [0.2, 0.2, 1.2], key: "leg1" }),
        isoBox({ at: [2.8, 2.2, 0], size: [0.6, 0.6, 1], key: "crate" }),
      ],
    }),
    scene({
      extent: [4.6, 6.6, 2.4],
      unit: 32,
      label: "A chosen machine before a raised belt, a machine in front",
      parts: [
        isoFloor({ size: [4.6, 6.6] }),
        isoStation({
          at: [1, 2, 0],
          size: [1.6, 1.4, 1.2],
          variant: "machine",
          status: "running",
          label: { title: "Build", selected: true },
          key: "c",
        }),
        isoConveyor({ at: [0.3, 0.5, 1.2], axis: "y", length: 6, width: 0.5, key: "e" }),
        isoStation({ at: [2.8, 2, 0], size: [1.6, 1.4, 1.2], variant: "machine", key: "d" }),
      ],
    }),
  ],
};

/**
 * A running mast drawn small: fitted into a box at about 0.36, 0.5 and 1 of its size, and at a unit of 12. Its rings
 * swell from one size, a third of a swell apart, and must still read as rings, not one band.
 */
const mastSmall: Shot = {
  name: "mast-small",
  items: [
    ...[0.36, 0.5, 1].map((scale): Item => ({
      kind: "scene",
      width: Math.round(scale * 110),
      scene: {
        extent: [1.4, 1.4, 2.4],
        unit: 32,
        fit: true,
        label: `A mast at ${scale} of its size`,
        parts: [isoMast({ at: [0.3, 0.3, 0], height: 2.2, status: "running", traffic: 1, facing: "y" })],
      },
    })),
    scene({
      extent: [1.4, 1.4, 2.4],
      unit: 12,
      label: "A mast at a unit of 12",
      parts: [isoMast({ at: [0.3, 0.3, 0], height: 2.2, status: "running", traffic: 1, facing: "y" })],
    }),
  ],
};

/** Deterministic numbers: a wave, so the charts have shape without a random source. */
const wave = (n: number, base: number, amp: number, k = 0) =>
  Array.from({ length: n }, (_, i) =>
    Math.round(base + Math.sin((i + k) / 2.3) * amp + Math.cos(i * 0.9 + k) * amp * 0.3),
  );
const HOURS = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, "0")}:00`);
const RUNS: Run[] = Array.from({ length: 60 }, (_, i) => ({
  id: `r${i}`,
  status: i % 11 === 4 ? "failed" : i % 7 === 2 ? "blocked" : i === 59 ? "running" : "done",
  duration: 60 + ((i * 37) % 140),
  label: `WO-${1000 + i}`,
}));
const clock = (t: number) =>
  `${String(Math.floor(t)).padStart(2, "0")}:${String(Math.round((t % 1) * 60)).padStart(2, "0")}`;

const floors: Shot[] = [
  {
    name: "factory-line-u24",
    items: [
      {
        kind: "floor",
        floor: {
          title: "LINE A",
          unit: 24,
          layout: "line",
          stations: [
            { id: "intake", label: "Intake", status: "done", variant: "dock", queue: 3 },
            { id: "build", label: "Build", status: "running", variant: "press", load: 0.8, agents: 2 },
            { id: "test", label: "Test", status: "blocked", variant: "scanner", load: 0.4, agents: 1 },
            { id: "ship", label: "Ship", status: "idle", variant: "dock" },
          ],
          items: [
            { id: "WO-1", at: "intake", status: "queued" },
            { id: "WO-2", at: "intake", status: "queued" },
            { id: "WO-3", at: "build", status: "running" },
            { id: "WO-4", at: "test", status: "blocked" },
            { id: "WO-5", at: "test", status: "failed" },
            { id: "WO-6", at: "ship", status: "done" },
          ],
          highlight: "WO-3",
        },
      },
    ],
  },
  {
    name: "factory-u-u24",
    both: true,
    items: [
      {
        kind: "floor",
        floor: {
          title: "LINE 1 — MAIN",
          unit: 24,
          rovers: 1,
          stations: [
            { id: "intake", label: "Intake", status: "done", variant: "dock", queue: 7, detail: "7 waiting" },
            { id: "plan", label: "Plan", status: "running", load: 0.46, agents: 1 },
            { id: "build", label: "Build", status: "running", variant: "press", load: 0.83, queue: 5, agents: 2 },
            { id: "test", label: "Test", status: "failed", variant: "scanner", load: 0.71, queue: 3, agents: 1 },
            { id: "review", label: "Review", status: "blocked", variant: "gate", load: 0.2, queue: 9 },
            { id: "fix", label: "Fix", status: "running", variant: "arm", load: 0.5, agents: 1 },
            { id: "ship", label: "Ship", status: "done", variant: "dock", detail: "41 today" },
          ],
          rework: { from: "test", to: "build", active: true },
          items: [
            ...Array.from({ length: 6 }, (_, i) => ({ id: `WO-${10 + i}`, at: "intake", status: "queued" as Status })),
            { id: "WO-20", at: "plan", status: "running" },
            { id: "WO-21", at: "build", status: "running" },
            { id: "WO-22", at: "build", status: "queued" },
            { id: "WO-23", at: "test", status: "failed" },
            { id: "WO-24", at: "review", status: "blocked" },
            { id: "WO-25", at: "fix", status: "running" },
            { id: "WO-26", at: "ship", status: "done" },
          ],
          highlight: "WO-21",
          selected: "review",
        },
      },
    ],
  },
];

const charts: Shot[] = [
  {
    name: "chart-trend",
    both: true,
    items: [
      {
        kind: "chart",
        chart: "trend",
        width: 480,
        props: {
          label: "Shipped and reworked per hour",
          xLabels: HOURS,
          series: [
            { id: "shipped", label: "Shipped", data: wave(24, 14, 5) },
            { id: "rework", label: "Rework", data: wave(24, 4, 2, 3) },
          ],
          target: { value: 16, label: "Target 16/h" },
        },
      },
      { kind: "chart", chart: "sparkline", width: 160, props: { data: wave(24, 14, 5), label: "Throughput" } },
      {
        kind: "chart",
        chart: "sparkline",
        width: 160,
        props: { data: wave(30, 40, 12, 2), tone: "info", area: false, label: "Cycle" },
      },
    ],
  },
  {
    name: "chart-matrix-gauge",
    items: [
      {
        kind: "chart",
        chart: "matrix",
        width: 480,
        props: {
          label: "Utilisation by hour",
          columns: HOURS,
          rows: ["Plan", "Build", "Test", "Review"].map((name, r) => ({
            id: name,
            label: name,
            values: HOURS.map((_, c) =>
              Math.min(1, Math.max(0.04, 0.5 + Math.sin((c + r * 5) / 3.2) * 0.4 + (r === 1 ? 0.2 : 0))),
            ),
          })),
        },
      },
      {
        kind: "chart",
        chart: "gauge",
        width: 240,
        props: { value: 0.91, target: 0.95, label: "First pass", caption: "412 of 452 merged" },
      },
    ],
  },
  {
    name: "chart-flow-cycle",
    items: [
      {
        kind: "chart",
        chart: "flow",
        width: 480,
        props: {
          label: "Work orders surviving each stage",
          stages: [
            { id: "in", label: "Intake", count: 120 },
            { id: "plan", label: "Planned", count: 116 },
            { id: "build", label: "Built", count: 108 },
            { id: "test", label: "Tested", count: 94 },
            { id: "ship", label: "Shipped", count: 89 },
          ],
        },
      },
      {
        kind: "chart",
        chart: "cycle",
        width: 480,
        props: {
          label: "Cycle time per work order",
          limit: 900,
          height: 160,
          values: Array.from({ length: 80 }, (_, i) => 120 + ((i * 97) % 500) + (i % 13 === 0 ? 600 : 0)),
        },
      },
    ],
  },
  {
    name: "chart-tape-timeline",
    items: [
      { kind: "chart", chart: "tape", width: 480, props: { runs: RUNS, label: "Recent runs" } },
      {
        kind: "chart",
        chart: "timeline",
        width: 560,
        props: {
          label: "Schedule, 09:00 to 17:00",
          start: 9,
          end: 17,
          now: 13.4,
          format: clock,
          ticks: [9, 11, 13, 15, 17].map((at) => ({ at, label: clock(at) })),
          rows: [
            { id: "spec", label: "Write the spec", start: 9, end: 10.2, status: "done" },
            { id: "schema", label: "Schema migration", start: 10.2, end: 11.6, status: "done", after: ["spec"] },
            {
              id: "api",
              label: "Session API",
              start: 11.6,
              end: 14.6,
              status: "running",
              progress: 0.6,
              after: ["schema"],
            },
            { id: "ui", label: "Sign-in screens", start: 11.2, end: 13.9, status: "blocked", after: ["spec"] },
            { id: "tests", label: "Integration tests", start: 14.6, end: 15.8, status: "queued", after: ["api", "ui"] },
            { id: "fix", label: "Hotfix", start: 12, end: 12.8, status: "failed" },
            { id: "ship", label: "Canary release", start: 16.5, end: 17, status: "idle", after: ["tests"] },
          ],
        },
      },
    ],
  },
  {
    name: "chart-graph",
    both: true,
    items: [600, 300].map((width) => ({
      kind: "chart" as const,
      chart: "graph" as const,
      width,
      props: {
        label: "Plan: tasks and what each waits for",
        selected: "api",
        nodes: [
          { id: "spec", label: "Spec", status: "done" as const, detail: "planner-01" },
          { id: "schema", label: "Schema", status: "done" as const, detail: "1m 12s", after: ["spec"] },
          { id: "ui", label: "Sign-in", status: "blocked" as const, detail: "needs design", after: ["spec"] },
          { id: "api", label: "Sessions", status: "running" as const, detail: "builder-07", after: ["schema"] },
          { id: "tests", label: "Tests", status: "queued" as const, after: ["api", "ui"] },
          { id: "lint", label: "Lint", status: "failed" as const, after: ["schema"] },
          { id: "ship", label: "Ship", status: "idle" as const, after: ["tests", "lint"] },
        ],
      },
    })),
  },
];

const NAMES = ["planner-01", "builder-07", "tester-03", "reviewer-02", "fixer-11", "shipper-05"];
const critters: Shot[] = [
  {
    name: "critter-status",
    both: true,
    items: ALL.map((status, i) => ({
      kind: "critter",
      critter: { name: NAMES[i], status, size: "lg", label: `${NAMES[i]}, ${status}` },
    })),
  },
  {
    name: "critter-kinds",
    items: (["agent", "human", "runner"] as const).flatMap((kind) =>
      (["thinking", "triage"] as const).map((pose, i) => ({
        kind: "critter" as const,
        critter: {
          name: `${kind}-${i}`,
          kind,
          pose,
          status: "running" as const,
          size: "xl" as const,
          label: `${kind}, ${pose}`,
        },
      })),
    ),
  },
  {
    name: "critter-sizes",
    items: (["sm", "md", "lg", "xl"] as const).map((size) => ({
      kind: "critter" as const,
      critter: {
        name: "builder-07",
        status: "blocked" as const,
        size,
        frame: "plate" as const,
        label: `builder-07, ${size}`,
      },
    })),
  },
];

export const SHOTS: Shot[] = [
  ...UNITS.flatMap((unit) => isoShots(unit).map((shot) => (unit === 32 ? shot : { ...shot, once: true }))),
  yard(32),
  chosenBesideBelt,
  chosenBeforeWalkway,
  mastSmall,
  ...floors,
  ...charts,
  ...critters,
];
