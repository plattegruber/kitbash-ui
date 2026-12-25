/**
 * A demo scene shared by both docs pages: a cart, a drone and an agent going about a small floor, each selecting its
 * own id. A list beside the scene selects the same ids (a mover is never a stop for the keyboard), and the frame round
 * it spotlights the one chosen, following it round its loop.
 */
import { isoAgent, isoFloor, isoRover, isoStation, type IsoSceneProps, type Status } from "@/core";

/** The movers by id, with what the list beside the scene calls each. */
export const MOVERS = [
  { id: "cart-1", label: "Cart 1" },
  { id: "drone-1", label: "Drone 1" },
  { id: "agent-1", label: "Agent 1" },
] as const;

/** The option for no spotlight, and one per mover: for the `Segmented` beside the frame. */
export const moverOptions = [
  { value: "", label: "Whole floor" },
  ...MOVERS.map((m) => ({ value: m.id, label: m.label })),
];

/** What the reader chose, in words. */
export const describeMover = (id: string) => MOVERS.find((m) => m.id === id)?.label ?? "Nothing selected";

/** Two stations at the back, a cart on a circuit in front of them, a drone flying the aisle and an agent walking the front. */
export function moverScene({ run }: { run: Status }): IsoSceneProps {
  return {
    extent: [11, 7.4, 3],
    unit: 32,
    label:
      "A small floor: two stations at the back, a cart driving a circuit in front of them, a drone flying the aisle between, an agent walking the front",
    parts: [
      isoFloor({ size: [11, 7.4] }),
      isoStation({ at: [2, 0.6, 0], variant: "press", status: run, label: { title: "Build" }, key: "build" }),
      isoStation({ at: [7, 0.6, 0], variant: "dock", status: "idle", label: { title: "Ship" }, key: "ship" }),
      isoRover({
        variant: "drone",
        route: [
          [1.5, 3.2, 1.6],
          [9.5, 3.2, 1.6],
        ],
        loop: "shuttle",
        period: 6,
        status: run,
        select: "drone-1",
        key: "drone-1",
      }),
      isoRover({
        route: [
          [1, 4.2, 0],
          [10, 4.2, 0],
          [10, 5.8, 0],
          [1, 5.8, 0],
        ],
        period: 12,
        status: run,
        carrying: "info",
        track: true,
        select: "cart-1",
        key: "cart-1",
      }),
      isoAgent({
        route: [
          [2, 6.8, 0],
          [9, 6.8, 0],
        ],
        loop: "shuttle",
        period: 6,
        status: run,
        select: "agent-1",
        key: "agent-1",
      }),
    ],
  };
}
