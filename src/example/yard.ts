// The yard: the buildings that stand for the factory's slow processes, each showing its state its
// own way. The hall smokes while the line runs, the tower lights floors with load, the tank is today's budget.
import { isoFloor, isoLabel, isoRover, isoShed, isoTank, isoTower, type IsoSceneProps, type Status } from "@/core";

export function yardScene({ run, load, budgetLeft }: { run: Status; load: number; budgetLeft: number }): IsoSceneProps {
  const tank: Status = budgetLeft <= 0 ? "blocked" : budgetLeft < 0.2 ? "queued" : "done";
  return {
    extent: [10.2, 6.4, 3.4],
    unit: 26,
    label: `The yard: the night-shift hall (${run}), the foreman's tower at ${Math.round(load * 100)}% load, and the budget tank with ${Math.round(budgetLeft * 100)}% of today's money left. A courier cart drives between them.`,
    parts: [
      isoFloor({ size: [10.2, 6.4], title: "YARD" }),
      isoShed({ at: [0.6, 0.7, 0], size: [3.2, 2, 0.9], status: run, code: "NS" }),
      isoTower({ at: [4.6, 0.8, 0], status: run, load, code: "FM" }),
      isoTank({ at: [7.2, 0.9, 0], level: Math.max(0, budgetLeft), status: tank }),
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
      isoLabel({ at: [2.2, 0.9, 1.4], side: "left", title: "Night shift", status: run, rise: 30 }),
      isoLabel({ at: [5.1, 1.2, 2.6], title: "Foreman", detail: `${Math.round(load * 100)}% load`, status: run }),
      isoLabel({ at: [7.8, 1.4, 1.6], title: "Budget", detail: `${Math.round(budgetLeft * 100)}% left`, status: tank }),
    ],
  };
}
