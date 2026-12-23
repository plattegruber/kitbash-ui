// What the page `npm run e2e` drives to watch motion over time (scripts/e2e-motion.mjs): one drawing at a time, a
// FactoryFloor or a crane, in a box the script can hide and show, given its props by `window.motion.show(spec)`.
import { isoConveyor, isoCrane, isoFloor, type FactoryFloorProps, type IsoChild, type Status } from "@/core";

export interface MotionSpec {
  /** floor: a FactoryFloor with `floor` as its props; crane, belt: one over a floor, `status` its status. */
  kind: "floor" | "crane" | "belt";
  floor?: FactoryFloorProps;
  status?: Status;
  /** The box holding the drawing is hidden (as a closed Collapsible's body is). */
  hidden?: boolean;
}

export const parts = (kind: "crane" | "belt", status: Status = "running"): IsoChild[] => [
  isoFloor({ size: [8, 4] }),
  kind === "crane"
    ? isoCrane({ at: [1, 1, 0], span: 6, status, carrying: "info", key: "crane" })
    : isoConveyor({ at: [0.5, 1, 0], length: 7, items: 3, period: 4, status, key: "belt" }),
];

declare global {
  interface Window {
    motion: { show: (spec: MotionSpec | null) => void; ready?: string };
  }
}
