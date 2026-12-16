/**
 * A third demo scene, shared by both docs pages: a cell kitbashed from parts, with everything that moves. A belt
 * turns two corners through an inspection arch; an arm takes rejects off it into quarantine; a rack fills with what
 * passed, put away by its stacker crane; a worker walks the staging area; a drone carries work over the plant room.
 */
import {
  isoAgent,
  isoArm,
  isoBox,
  isoConveyor,
  isoFloor,
  isoLabel,
  isoRack,
  isoRover,
  isoShed,
  isoStation,
  isoZone,
  type IsoSceneProps,
  type Status,
} from "@/core";

export function worksScene({ run, failing, stored }: { run: Status; failing: boolean; stored: number }): IsoSceneProps {
  const moving = run === "running";
  const verify: Status = failing ? "failed" : run;
  return {
    extent: [12, 9, 3.4],
    unit: 30,
    label: `A verification cell: a belt carries work through an inspection arch (${verify}); an arm moves rejects into quarantine; a stacker crane stores passed builds in a rack that holds ${stored} of 9; a worker walks the staging area and a drone flies over the plant room.`,
    parts: [
      isoFloor({ size: [12, 9], title: "CELL V — VERIFY" }),
      isoZone({ at: [0.5, 5.7, 0], size: [3.2, 2.3], fill: "cross", tone: "fail", title: "QUARANTINE" }),
      isoZone({ at: [7.5, 0.4, 0], size: [4.1, 2.3], fill: "dots", tone: "info", title: "STAGING" }),
      isoShed({ at: [0.6, 0.6, 0], size: [3.2, 2, 0.9], roof: "flat", status: run, code: "PR", chimney: false }),
      // its stacker stores what passed while the cell runs; full, it waits with the next build on its carriage
      isoRack({ at: [7.9, 0.8, 0], count: stored, status: stored >= 9 ? "blocked" : run, stacker: true }),
      // clear of the stacker's in-feed, which ends at x 9.98
      isoRack({ at: [10.5, 0.9, 0], axis: "y", bays: 2, count: Math.max(0, stored - 6) }),
      isoConveyor({
        key: "line",
        points: [
          [1, 4.2, 0],
          [5.4, 4.2, 0],
          [5.4, 7.6, 0],
          [10.6, 7.6, 0],
        ],
        items: 6,
        period: 10,
        running: moving,
      }),
      isoStation({ at: [6.2, 3.2, 0], variant: "scanner", status: verify, code: "QA" }),
      // rejects come off the line into a tray beside it, and the arm picks from the tray: a pick in the middle of the
      // running belt would dip through the belt's own crates
      isoBox({ key: "tray", at: [4.6, 5.35, 0], size: [0.45, 0.5, 0.4], tone: "fail", top: "cross", left: "tint" }),
      isoArm({
        key: "arm",
        at: [3.95, 5.25, 0],
        pick: [4.83, 5.6, 0.4],
        place: [2.4, 6.9, 0],
        status: failing ? "running" : "idle",
        carrying: "fail",
      }),
      isoAgent({
        key: "walker",
        route: [
          [8.5, 3.3, 0],
          [8.5, 6.4, 0],
          [11.4, 6.4, 0],
          [11.4, 3.3, 0],
        ],
        status: run,
        period: 10,
      }),
      isoRover({
        key: "drone",
        variant: "drone",
        route: [
          [1.4, 3.3, 2.7],
          [10.6, 3.3, 2.7],
        ],
        loop: "shuttle",
        status: run,
        period: 8,
        carrying: "signal",
        progress: 0.3,
      }),
      isoLabel({ at: [6.8, 3.6, 1.3], title: "Verify", status: verify, detail: failing ? "1 rejected" : "3 checks" }),
      isoLabel({ at: [8.6, 1.1, 1.55], title: "Passed", detail: `${stored} of 9`, rise: 34 }),
      isoLabel({ at: [2.3, 0.8, 1], side: "left", title: "Plant", status: run, rise: 40 }),
    ],
  };
}
