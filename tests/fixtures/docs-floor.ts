// The floor in docs/components.md ("More floor parts"), part for part: the example authors copy must hold together.
import {
  isoArm,
  isoAgent,
  isoConveyor,
  isoCrane,
  isoMast,
  isoRack,
  isoRover,
  isoShed,
  isoTank,
  isoTower,
  isoZone,
} from "../../src/core";

export const docsFloor = () => [
  isoShed({ at: [1, 1, 0], status: "running", code: "H1" }),
  isoTower({ at: [5, 1, 0], status: "running", load: 0.8 }),
  isoTank({ at: [7, 1, 0], level: 0.6 }),
  isoMast({ at: [8.9, 1, 0], status: "running", traffic: 0.6 }),
  isoRover({
    route: [
      [1, 3.5, 0],
      [9, 3.5, 0],
    ],
    loop: "shuttle",
    status: "running",
    carrying: "info",
  }),
  isoCrane({ at: [1, 4, 0], span: 4.5, status: "running", carrying: "info" }),
  isoRack({ at: [1, 6, 0], count: 7 }),
  isoAgent({
    at: [1.61, 6.71, 0],
    route: [
      [1.8, 6.9, 0],
      [1.8, 8.4, 0],
    ],
    loop: "shuttle",
    status: "running",
  }),
  isoArm({ at: [3.65, 6.6, 0], pick: [4.8, 6.6, 0], place: [3.2, 7.8, 0.4], status: "running", carrying: "info" }),
  isoZone({ at: [4.8, 5.6, 0], size: [1.4, 1.2], fill: "dots", title: "staging" }),
  isoZone({ at: [0.5, 9, 0], size: [3, 2], fill: "cross", title: "scrap" }),
  isoConveyor({
    points: [
      [3, 7.8, 0],
      [8, 7.8, 0],
      [8, 10, 0],
    ],
    status: "running",
    // the arm's beat (its default period): one crate every 4 s
    items: 2,
    period: 8,
  }),
  isoRover({
    variant: "drone",
    route: [
      [1, 1, 3.5],
      [8, 3, 3.5],
    ],
    loop: "shuttle",
    status: "running",
  }),
];
