// What the page `npm run e2e` drives to watch motion over time (scripts/e2e-motion.mjs): one drawing at a time, a
// FactoryFloor, a crane, a belt, a convoy, a selectable group or selectable tanks (or a selectable DataTable, a movable Board or a
// selectable WorkOrderList), in a box the script can hide and show (and in a
// PanZoom, if asked), given its props by `window.motion.show(spec)`.
import {
  h,
  isoAgent,
  isoBox,
  isoConveyor,
  isoCrane,
  isoFloor,
  isoGroup,
  isoLabel,
  isoRack,
  isoRover,
  isoShed,
  isoTank,
  moveCard,
  relate,
  selectTarget,
  type BoardCard,
  type BoardColumn,
  type FactoryFloorProps,
  type IsoChild,
  type IsoPart,
  type Status,
  type TableColumn,
  type TableRow,
  type Vec3,
  type WorkOrder,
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
/** How a convoy is drawn: each cart held by an object of its own (`own`), or drones over the circuit (`drone`). */
export interface ConvoyStyle {
  own?: boolean;
  drone?: boolean;
}
const carts = (convoy: Convoy, status: Status, { own, drone }: ConvoyStyle = {}) =>
  convoy.map(([delay, progress], k) =>
    isoRover(
      {
        route: drone ? (CIRCUIT.map(([x, y]) => [x, y, 1.2]) as typeof CIRCUIT) : CIRCUIT,
        period: CONVOY_PERIOD,
        delay,
        progress,
        status,
        variant: drone ? "drone" : "cart",
        key: `cart${k}`,
      },
      // (one of its own: a new object on every render, as an app that makes one per cart would)
      { held: own ? {} : LINE },
    ),
  );

export interface MotionSpec {
  /**
   * floor: a FactoryFloor with `floor` as its props; crane, belt: one over a floor, `status` its status; convoy: carts
   * on one circuit, held by one object, `status` their status; rack: a rack with a stacker, `count` crates in it;
   * group: the docs' selectable group round a belt `length` long ("line"), beside a hall ("hall"); tanks: tanks A, B
   * and C in a row and Z far in front of them, each with a label that selects it (a press selects it); movers: a cart
   * ("cart"), a drone ("drone") and an agent ("agent") that each select their id, round a box, `status` their status;
   * table: a selectable DataTable of `rows`, sortable by name (a press selects the row); board: a Board of `cards` in
   * columns "a", "b" and "c" (a move is applied with `moveCard` and kept in `window.moves`); orders: a selectable
   * WorkOrderList of `rows`.
   */
  kind: "floor" | "crane" | "belt" | "convoy" | "rack" | "group" | "tanks" | "movers" | "table" | "board" | "orders";
  /** table, orders: the ids of its rows, in order. Default "a", "b" and "c". */
  rows?: string[];
  /** board: each card's id and its column, in order, and the id of an action the card carries, if any. */
  cards?: [id: string, column: string, action?: string][];
  /** tanks: which of "a", "b", "c" and "z" stand. Default all four. */
  tanks?: string[];
  /** tanks, table: the one selected. */
  selected?: string;
  /** group: the belt's length. */
  length?: number;
  floor?: FactoryFloorProps;
  convoy?: Convoy;
  /** convoy: a box stands inside the circuit (added while they stand, it cuts their copies otherwise). */
  inner?: boolean;
  /** convoy: each cart held by an object of its own. */
  own?: boolean;
  /** convoy: drones over the circuit (alone, one is drawn as one copy; round the inner box, taller, as several). */
  drone?: boolean;
  status?: Status;
  /** rack: how many crates it holds (8 bays, 4 levels). */
  count?: number;
  /** All but floor: the scene's unit. Default 40. */
  unit?: number;
  /** The box holding the drawing is hidden (as a closed Collapsible's body is). */
  hidden?: boolean;
  /**
   * The box is in a native `<details>` ("details") or the kit's `Disclosure` ("disclosure"), `#wrap`, closed at first and
   * left to the reader: the script opens and closes it by its summary. Or in the kit's `Dialog` ("dialog"), open while
   * `open`, the box in `#wrap` in its body.
   */
  wrap?: "details" | "disclosure" | "dialog";
  /** The `Dialog` round the box is open (`wrap: "dialog"`). */
  open?: boolean;
  /** The drawing is in a PanZoom this tall (px), with this spotlight. */
  pan?: { height: number; spotlight?: string };
}

/** The scene's extent: a group's floor is as long as its belt. */
export const extentOf = (spec: MotionSpec): Vec3 =>
  spec.kind === "group" ? [(spec.length ?? 16) + 2, 6, 2] : spec.kind === "tanks" ? [10, 10, 2] : [8, 4, 3];

/** table: its columns, and its rows by id. */
export const TABLE_COLUMNS: TableColumn[] = [{ id: "n", label: "Name", sortable: true }];
export const tableRows = (spec: MotionSpec): TableRow[] =>
  (spec.rows ?? ["a", "b", "c"]).map((id) => ({ id, cells: { n: `Row ${id}` } }));

/** board: its columns, its cards, and the spec once a card is moved (as an app applies `onMove`). */
export const BOARD_COLUMNS: BoardColumn[] = ["a", "b", "c"].map((id) => ({ id, label: `Column ${id}` }));
export const boardCards = (spec: MotionSpec): BoardCard[] =>
  (spec.cards ?? []).map(([id, column, action]) => ({
    id,
    column,
    title: `Card ${id}`,
    status: "queued",
    actions: action ? [{ id: action, label: action }] : undefined,
  }));
export const boardMoved = (spec: MotionSpec, id: string, column: string, before?: string): MotionSpec => {
  window.moves = [...(window.moves ?? []), `${id}>${column}${before ? `<${before}` : ""}`];
  const cards = moveCard(boardCards(spec), id, column, before);
  return { ...spec, cards: cards.map((c) => [c.id, c.column, c.actions?.[0]?.id]) };
};
/** orders: its rows. */
export const orderRows = (spec: MotionSpec): WorkOrder[] =>
  (spec.rows ?? ["a", "b", "c"]).map((id) => ({ id, title: `Order ${id}`, status: "queued" }));

/** What a scene of `spec` holds, for any kind but floor, table, board and orders. */
export const sceneParts = (spec: MotionSpec): IsoChild[] =>
  spec.kind === "group"
    ? group(spec.length ?? 16)
    : spec.kind === "tanks"
      ? tanks(spec.tanks ?? Object.keys(TANKS), spec.selected)
      : spec.kind === "movers"
        ? movers(spec.status)
        : parts(spec.kind as "crane" | "belt" | "convoy" | "rack", spec.status, spec.convoy, spec.inner, spec);

/** Seconds a mover of `movers` takes to go round once. */
export const MOVER_CYCLE = 4;
/**
 * A cart round a box (drawn in several copies, in front of it and behind it), a drone over it and an agent that walks
 * by it, each selecting its own id, on one cycle of `MOVER_CYCLE` s.
 */
const movers = (status: Status = "running"): IsoChild[] => [
  isoFloor({ size: [8, 4] }),
  isoBox({ at: [3, 1.4, 0], size: [1.4, 0.5, 0.9], key: "box" }),
  isoRover({ route: CIRCUIT, period: MOVER_CYCLE, status, select: "cart", key: "cart" }),
  isoRover({
    route: CIRCUIT.map(([x, y]) => [x + 0.2, y + 0.9, 1.4]) as typeof CIRCUIT,
    period: MOVER_CYCLE,
    delay: 1,
    status,
    variant: "drone",
    carrying: "info",
    select: "drone",
    key: "drone",
  }),
  isoAgent({
    route: [
      [1.2, 3.3, 0],
      [6.6, 3.3, 0],
    ],
    loop: "shuttle",
    period: MOVER_CYCLE / 2,
    status,
    select: "agent",
    key: "agent",
  }),
];

/** A machine you built, made selectable as components.md says: its label's button and its body, one id. */
const group = (length: number): IsoChild[] => {
  const line = isoGroup({ at: [1, 1, 0], key: "line" }, [
    isoConveyor({ at: [0, 0, 0], length, status: "idle", items: 0, key: "belt" }),
    isoLabel({ at: [0.3, 0.35, 0.4], title: "Line A", select: "line", key: "label" }),
  ]);
  return [
    isoFloor({ size: [length + 2, 6] }),
    { ...line, render: (ctx) => h("g", selectTarget("line"), line.render(ctx)) },
    isoShed({ at: [2, 3.5, 0], label: { title: "Hall", select: "hall" }, key: "hall" }),
  ];
};

const TANKS: Record<string, Vec3> = { a: [1, 1, 0], b: [4, 1, 0], c: [7, 1, 0], z: [8, 8, 0] };
/** Hand-placed tanks, each labelled with a button that selects it: a selected one's label is drawn last. */
const tanks = (ids: string[], selected?: string): IsoChild[] => [
  isoFloor({ size: [10, 10] }),
  ...ids.map((id) =>
    isoTank({ at: TANKS[id], key: id, label: { title: id.toUpperCase(), select: id, selected: selected === id } }),
  ),
];

export const parts = (
  kind: "crane" | "belt" | "convoy" | "rack",
  status: Status = "running",
  convoy: Convoy = [],
  inner = false,
  style: ConvoyStyle & { count?: number } = {},
): IsoChild[] => [
  isoFloor({ size: [8, 4] }),
  ...(kind === "rack"
    ? [isoRack({ at: [1, 0.6, 0], bays: 8, levels: 4, count: style.count ?? 0, status, stacker: true, key: "rack" })]
    : kind === "convoy"
      ? [
          ...carts(convoy, status, style),
          inner && isoBox({ at: [3, 1.32, 0], size: [1, 0.18, style.drone ? 1.6 : 0.9], key: "inner" }),
        ]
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
export function convoyTruth(
  convoy: Convoy,
  a: number,
  b: number,
  fa: number,
  fb: number,
  style: ConvoyStyle = {},
): -1 | 0 | 1 | null {
  const [p, q] = [carts(convoy, "idle", style)[a], carts(convoy, "idle", style)[b]];
  const box = (m: IsoPart, f: number) => {
    const { at, size } = m.travel!.pose(f);
    return { min: at, max: [at[0] + size[0], at[1] + size[1], at[2] + size[2]] as Vec3 };
  };
  return relate(box(p, fa), box(q, fb));
}

declare global {
  interface Window {
    motion: { show: (spec: MotionSpec | null) => void; ready?: string };
    /** board: the moves the app applied, as "id>column<before". */
    moves?: string[];
    /** What the drawing selected, in order (a group's, the movers'). */
    picked?: string[];
    convoyTruth: typeof convoyTruth;
  }
}
