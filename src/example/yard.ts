// The yard: the buildings that stand for the factory's slow processes, each showing its state its
// own way, and only from what the factory is doing: the hall smokes while the janitor sweeps, the tower lights a floor
// for each agent at work, the tank is today's budget, the courier and the stacker crane move only while something
// ships, and the mast is production, serving what shipped in the last hour.
import {
  isoFloor,
  isoLabel,
  isoMast,
  isoRack,
  isoRover,
  isoShed,
  isoTank,
  isoTower,
  type IsoSceneProps,
  type Status,
} from "@/core";

/** Slots in the artifact store: 3 bays of 3 shelves. */
export const STORE_SLOTS = 9;

/** The buildings a reader can open, by the id each label selects ("yard:tower" is the foreman's). */
export type YardPick = "hall" | "tower" | "budget" | "store" | "prod";

export interface YardInputs {
  /** The night shift: the janitor's status (queued until its sweep, running while it sweeps). */
  hall: Status;
  /** What the hall's label says: "02:00", "off". */
  hallDetail: string;
  /** The foreman's tower: the line's status. */
  run: Status;
  /** 0–1: the share of the crew working now. */
  load: number;
  /** The crew working now, already formatted ("4/6"). */
  busy: string;
  budgetLeft: number;
  /** Today's money left, already formatted ("$13.58"). */
  moneyLeft: string;
  /** Builds whose artifacts are in the store, 0 to STORE_SLOTS. */
  stored: number;
  /** The last build put away, as "#417", if any. */
  lastStored?: string;
  /** The courier and the stacker: running while something ships, or just shipped. */
  moving: Status;
  /** Production: running while it serves what shipped in the last hour. */
  prod: Status;
  /** 0–1: how busy production is. */
  traffic: number;
  /** Pull requests shipped in the last hour. */
  lastHour: number;
  /** The building the reader has open. */
  selected?: YardPick;
}

export function yardScene({
  hall,
  hallDetail,
  run,
  load,
  busy,
  budgetLeft,
  moneyLeft,
  stored,
  lastStored,
  moving,
  prod,
  traffic,
  lastHour,
  selected,
}: YardInputs): IsoSceneProps {
  const tank: Status = budgetLeft <= 0 ? "blocked" : budgetLeft < 0.2 ? "queued" : "idle";
  return {
    extent: [11.2, 6.4, 3.4],
    unit: 22,
    label: `The yard: the night-shift hall (${hall}), the foreman's tower with ${busy} of the crew working, and the budget tank with ${Math.round(budgetLeft * 100)}% of today's money left. An artifact store holds the last ${stored} shipped builds, put away by a stacker crane while something ships. A courier cart carries what ships, and the production mast (${prod}) serves it: ${lastHour} shipped in the last hour.`,
    parts: [
      isoFloor({ size: [11.2, 6.4], title: "YARD" }),
      isoShed({ at: [0.6, 0.7, 0], size: [3.2, 2, 0.9], status: hall, code: "NS" }),
      isoTower({ at: [4.6, 0.8, 0], status: run, load, code: "FM" }),
      isoTank({ at: [7.2, 0.9, 0], level: Math.max(0, budgetLeft), status: tank }),
      // past the tank, its aisle along the open side and its in-feed towards the road
      isoRack({ at: [9.3, 0.8, 0], axis: "y", count: stored, status: moving, stacker: true, period: 4.5 }),
      // at the far end of the courier's road: where what shipped is served, its dish out over the end of the yard
      isoMast({ key: "prod", at: [10.1, 4.9, 0], height: 2.4, status: prod, traffic }),
      isoRover({
        key: "courier",
        route: [
          [1.2, 4, 0],
          [8.8, 4, 0],
          [8.8, 5.4, 0],
          [1.2, 5.4, 0],
        ],
        status: moving,
        carrying: "signal",
        period: 12,
      }),
      isoLabel({
        at: [2.2, 0.9, 1.4],
        side: "left",
        title: "Night shift",
        detail: hallDetail,
        status: hall,
        rise: 30,
        select: "yard:hall",
        selected: selected === "hall",
      }),
      isoLabel({
        at: [5.1, 1.2, 2.6],
        title: "Foreman",
        detail: `crew ${busy} busy`,
        status: run,
        select: "yard:tower",
        selected: selected === "tower",
      }),
      isoLabel({
        at: [7.8, 1.4, 1.6],
        title: "Budget",
        detail: `${moneyLeft} left`,
        status: tank,
        select: "yard:budget",
        selected: selected === "budget",
      }),
      isoLabel({
        at: [9.75, 0.9, 1.55],
        title: "Artifacts",
        detail: lastStored ? `last ${lastStored}` : "empty",
        rise: 6,
        select: "yard:store",
        selected: selected === "store",
      }),
      isoLabel({
        at: [10.5, 5.3, 2.9],
        side: "left",
        title: "Prod",
        detail: `${lastHour} in 1h`,
        status: prod,
        rise: 6,
        select: "yard:prod",
        selected: selected === "prod",
      }),
    ],
  };
}
