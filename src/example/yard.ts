// The yard: the buildings that stand for the factory's slow processes, each showing its state its
// own way. The hall smokes while the line runs, the tower lights floors with load, the tank is today's budget, a
// stacker crane puts each shipped build's artifacts away in the store, and the mast is production, serving what shipped.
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
  run: Status;
  load: number;
  budgetLeft: number;
  /** Today's money left, already formatted ("$13.58"). */
  moneyLeft: string;
  /** Builds whose artifacts are in the store, 0 to STORE_SLOTS. */
  stored: number;
  /** Production: running while it serves what shipped. */
  prod: Status;
  /** 0–1: how busy production is. */
  traffic: number;
  /** Pull requests shipped in the last hour. */
  lastHour: number;
  /** Whether the night shift is on. */
  night: boolean;
  /** The building the reader has open. */
  selected?: YardPick;
}

export function yardScene({
  run,
  load,
  budgetLeft,
  moneyLeft,
  stored,
  prod,
  traffic,
  lastHour,
  night,
  selected,
}: YardInputs): IsoSceneProps {
  const tank: Status = budgetLeft <= 0 ? "blocked" : budgetLeft < 0.2 ? "queued" : "done";
  return {
    extent: [11.2, 6.4, 3.4],
    unit: 22,
    label: `The yard: the night-shift hall (${run}), the foreman's tower at ${Math.round(load * 100)}% load, and the budget tank with ${Math.round(budgetLeft * 100)}% of today's money left. An artifact store holds ${stored} of ${STORE_SLOTS} shipped builds, put away by a stacker crane. A courier cart drives between them, and the production mast (${prod}) serves what shipped, at ${Math.round(traffic * 100)}% of its capacity.`,
    parts: [
      isoFloor({ size: [11.2, 6.4], title: "YARD" }),
      isoShed({ at: [0.6, 0.7, 0], size: [3.2, 2, 0.9], status: run, code: "NS" }),
      isoTower({ at: [4.6, 0.8, 0], status: run, load, code: "FM" }),
      isoTank({ at: [7.2, 0.9, 0], level: Math.max(0, budgetLeft), status: tank }),
      // past the tank, its aisle along the open side and its in-feed towards the road
      isoRack({ at: [9.3, 0.8, 0], axis: "y", count: stored, status: run, stacker: true, period: 4.5 }),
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
        status: run,
        carrying: "signal",
        period: 12,
      }),
      isoLabel({
        at: [2.2, 0.9, 1.4],
        side: "left",
        title: "Night shift",
        detail: night ? "02:00" : "off",
        status: run,
        rise: 30,
        select: "yard:hall",
        selected: selected === "hall",
      }),
      isoLabel({
        at: [5.1, 1.2, 2.6],
        title: "Foreman",
        detail: `${Math.round(load * 100)}% load`,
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
        detail: `${stored} of ${STORE_SLOTS}`,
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
