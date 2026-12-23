/**
 * A small demo scene, shared by both docs pages: a belt lifted off the floor on stilts, and a cart that drives under it
 * between them.
 */
import { isoConveyor, isoRover, type IsoSceneProps } from "@/core";

export function liftedBeltScene({ live }: { live: boolean }): IsoSceneProps {
  return {
    extent: [4.6, 3.4, 1.4],
    unit: 30,
    label: "A belt lifted on stilts, and a cart that drives under it between two of them",
    parts: [
      // at z 1: solid from there to its top, on pairs of stilts no more than 2 apart below it
      isoConveyor({ key: "over", at: [0.3, 1.3, 1], length: 4, status: live ? "running" : "idle", items: 3 }),
      // across the floor under it, between the first two pairs of stilts (at x 0.42 and 2.25)
      isoRover({
        key: "cart",
        route: [
          [1.4, 0.2, 0],
          [1.4, 3.2, 0],
        ],
        loop: "shuttle",
        period: 3,
        status: live ? "running" : "idle",
        carrying: "info",
      }),
    ],
  };
}
