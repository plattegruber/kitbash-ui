/** A second demo scene, shared by both docs pages: the newer parts (rover, crane, buildings) working together. */
import {
  isoConveyor,
  isoCrane,
  isoFloor,
  isoLabel,
  isoMast,
  isoPipe,
  isoRover,
  isoShed,
  isoStack,
  isoStation,
  isoTank,
  isoTower,
  type IsoSceneProps,
  type Status,
} from "@/core";

export function yardScene({
  run,
  blocked,
  load,
  queue,
}: {
  run: Status;
  blocked: boolean;
  load: number;
  queue: number;
}): IsoSceneProps {
  const crane: Status = blocked ? "blocked" : run;
  return {
    extent: [12.4, 8.2, 3.5],
    unit: 28,
    label:
      "A receiving yard: a hall, a control tower, two tanks and a mast serving what shipped at the back, and a pipe overhead from the first tank to the hall; a gantry crane over the intake belt and a rover circling the dock at the front.",
    parts: [
      isoFloor({ size: [12.4, 8.2], title: "YARD — RECEIVING" }),
      isoShed({ at: [0.8, 0.8, 0], size: [3.3, 2, 0.9], status: run, code: "H1" }),
      isoTower({ at: [5.1, 0.9, 0], status: run, load, code: "CT" }),
      isoTank({ at: [7.3, 0.8, 0], status: run, level: Math.min(1, queue / 10) }),
      isoTank({ at: [9.4, 0.8, 0], radius: 0.65, height: 1.2, level: 0.35 }),
      // the endpoint: what the dock ships is served from here; an incident rate-limits it
      isoMast({ key: "mast", at: [11.1, 0.7, 0], status: blocked ? "blocked" : run, traffic: load, facing: "y" }),
      // the cache feeds the hall overhead, clear of the rovers' circuit and behind the crane: up from the tank, across,
      // back between the hall and the tower, and down into the hall's side
      isoPipe({
        key: "feed",
        tone: "info",
        flow: run === "running",
        points: [
          [8.1, 2.4, 0.6],
          [8.1, 2.7, 0.6],
          [8.1, 2.7, 1.5],
          [5, 2.7, 1.5],
          [5, 2.7, 0.55],
          [4.1, 2.7, 0.55],
        ],
      }),
      isoCrane({ key: "crane", at: [0.7, 4.3, 0], span: 4.5, width: 1.7, status: crane, carrying: "info" }),
      isoConveyor({ at: [1.2, 4.8, 0], length: 3.4, running: run === "running", items: 2 }),
      isoStack({ at: [5.5, 4.5, 0], count: 3 + queue }),
      isoStation({ at: [7.6, 4.6, 0], variant: "dock", status: run }),
      isoRover({
        key: "rover-a",
        route: [
          [6.9, 3.7, 0],
          [10.9, 3.7, 0],
          [10.9, 7.4, 0],
          [6.9, 7.4, 0],
        ],
        // both stop during an incident: one parked on the other's circuit would be driven through
        status: blocked ? "blocked" : run,
        carrying: "signal",
        period: 11,
      }),
      isoRover({
        key: "rover-b",
        route: [
          [6.9, 3.7, 0],
          [10.9, 3.7, 0],
          [10.9, 7.4, 0],
          [6.9, 7.4, 0],
        ],
        status: blocked ? "blocked" : run,
        period: 11,
        delay: 5.5,
        progress: 0.62,
      }),
      isoLabel({ at: [3.9, 1, 1.3], side: "left", title: "Hall", status: run, rise: 40 }),
      isoLabel({ at: [5.3, 1.1, 2.6], title: "Control", detail: `${Math.round(load * 100)}% load`, status: run }),
      isoLabel({ at: [7.9, 1.3, 1.6], title: "Cache", detail: `${queue} queued`, status: run }),
      isoLabel({ at: [11.5, 1.1, 3.6], title: "Live", status: blocked ? "blocked" : run, rise: 12 }),
      isoLabel({ at: [0.8, 5.9, 2.25], side: "left", title: "Crane", status: crane, rise: 16 }),
    ],
  };
}
