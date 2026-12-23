// What the page `npm run e2e` drives to watch motion over time (scripts/e2e-motion.mjs): one drawing at a time, a
// FactoryFloor, a crane, a belt or a convoy, in a box the script can hide and show, given its props by
// `window.motion.show(spec)`.
import {
  isoBox,
  isoConveyor,
  isoCrane,
  isoFloor,
  isoRover,
  relate,
  type FactoryFloorProps,
  type IsoChild,
  type IsoPart,
  type Status,
  type Vec3,
} from "@/core";

/** A convoy's carts: `delay` and `progress` of each, on one circuit of `CONVOY_PERIOD` s. */
export type Convoy = [delay: number, progress: number][];
export const CONVOY_PERIOD = 8;
const CIRCUIT: [Vec3, ...Vec3[]] = [
  [1, 1, 0],
  [6, 1, 0],
  [6, 1.8, 0],
  [1, 1.8, 0],
];
/** What the carts of a convoy are held by: one object, the same on every render (they stop together). */
const LINE = {};
const carts = (convoy: Convoy, status: Status) =>
  convoy.map(([delay, progress], k) =>
    isoRover({ route: CIRCUIT, period: CONVOY_PERIOD, delay, progress, status, key: `cart${k}` }, { held: LINE }),
  );

export interface MotionSpec {
  /**
   * floor: a FactoryFloor with `floor` as its props; crane, belt: one over a floor, `status` its status; convoy: carts
   * on one circuit, held by one object, `status` their status.
   */
  kind: "floor" | "crane" | "belt" | "convoy";
  floor?: FactoryFloorProps;
  convoy?: Convoy;
  /** convoy: a box stands inside the circuit (added while they stand, it cuts their copies otherwise). */
  inner?: boolean;
  status?: Status;
  /** The box holding the drawing is hidden (as a closed Collapsible's body is). */
  hidden?: boolean;
}

export const parts = (
  kind: "crane" | "belt" | "convoy",
  status: Status = "running",
  convoy: Convoy = [],
  inner = false,
): IsoChild[] => [
  isoFloor({ size: [8, 4] }),
  ...(kind === "convoy"
    ? [...carts(convoy, status), inner && isoBox({ at: [3, 1.32, 0], size: [1, 0.18, 0.9], key: "inner" })]
    : [
        kind === "crane"
          ? isoCrane({ at: [1, 1, 0], span: 6, status, carrying: "info", key: "crane" })
          : isoConveyor({ at: [0.5, 1, 0], length: 7, items: 3, period: 4, status, key: "belt" }),
      ]),
];

/**
 * Which of two carts of a convoy is drawn first where they stand, `fa` and `fb` of the cycle: -1 the first, 1 the
 * second, 0 either (they do not overlap on screen).
 */
export function convoyTruth(convoy: Convoy, a: number, b: number, fa: number, fb: number): -1 | 0 | 1 | null {
  const [p, q] = [carts(convoy, "idle")[a], carts(convoy, "idle")[b]];
  const box = (m: IsoPart, f: number) => {
    const { at, size } = m.travel!.pose(f);
    return { min: at, max: [at[0] + size[0], at[1] + size[1], at[2] + size[2]] as Vec3 };
  };
  return relate(box(p, fa), box(q, fb));
}

declare global {
  interface Window {
    motion: { show: (spec: MotionSpec | null) => void; ready?: string };
    convoyTruth: typeof convoyTruth;
  }
}
