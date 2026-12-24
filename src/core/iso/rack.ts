import type { Status, Tone } from "../status";
import { h, type VNode } from "../vnode";
import { withLabel } from "./part-label";
import { drawBeacon, drawBox, type IsoPartLabel } from "./parts";
import { checkAxis, checkLabel, checkPoint, checkStatus, checkTone } from "./iso-internal";
import { add } from "./iso-math";
import { project, type Vec3 } from "./projection";
import type { IsoCtx, IsoPart } from "./scene";

export interface IsoRackProps {
  /** Far-bottom corner. The rack is 0.62 deep. */
  at?: Vec3;
  /** The line its long side runs along, as a belt's or a crane's `axis` (a mast's `facing` is where its dish points). Default "x". */
  axis?: "x" | "y";
  /** Slots along its length, 0.5 each, at least 1: the rack is `bays` × 0.5 + 0.08 long. Default 3. */
  bays?: number;
  /**
   * Shelves, 0.5 apart, at least 1: the rack is `levels` × 0.5 + 0.05 high, its beacon 0.45 over its near end. Default 3.
   */
  levels?: number;
  /** How many slots hold a crate, filled from the bottom shelf up. More than fit: the top row turns dense ("and more"). */
  count: number;
  /** Tone of the crates. Default info. */
  tone?: Tone;
  /**
   * Adds a beacon on top: the store's own state (full, blocked …). Default none: no beacon, and a `stacker` stays
   * parked as when idle.
   */
  status?: Status;
  /**
   * Adds a stacker crane in an aisle along the near face that stores work while status is running; keep the aisle
   * clear. The aisle is 0.45 deep and runs 0.5 past the rack's near end, where an in-feed pad takes work in (end a
   * belt there). It stores into the slot after the last full one: as `count` changes, it glides on to the new slot,
   * wherever it is in its cycle.
   */
  stacker?: boolean;
  /** Seconds per store cycle with stacker. Default 4. */
  period?: number;
  /** A label standing on its top, its status this one's; with `select`, a click on it selects it too. */
  label?: IsoPartLabel;
  /**
   * Fix the draw order by hand: a number compared with the middle (x + y + z) of every other object's box, higher
   * drawn in front. Leave it out and the scene sorts by boxes, which is right unless parts intersect.
   */
  depth?: number;
  key?: string;
}

const SLOT = 0.5,
  DEPTH = 0.62,
  SHELF = 0.5,
  POST = 0.08,
  BOARD = 0.05,
  CRATE = 0.36;
/** The stacker's aisle: how deep it is, and how far it runs past the rack's near end (the in-feed pad). */
const AISLE = 0.45,
  FEED = 0.5;
/** The stacker: its bogie (along, across, up), its carriage platform, the half-gap between its two mast posts. */
const BOGIE: Vec3 = [0.44, 0.3, 0.06],
  DECK = 0.4,
  DECK_T = 0.03,
  MAST = 0.21,
  MAST_RISE = 0.15;

/**
 * Storage you can count from across the room: an artifact store, a backlog, a cache of built images. Slots fill
 * from the bottom shelf up; an empty slot is dotted (capacity waiting to be used).
 */
export function isoRack({
  at = [0, 0, 0],
  axis = "x",
  bays = 3,
  levels = 3,
  count,
  tone = "info",
  status,
  stacker = false,
  period = 4,
  label,
  depth,
  key,
}: IsoRackProps): IsoPart {
  checkPoint("isoRack", "at", at);
  checkAxis("isoRack", "axis", axis);
  checkTone("isoRack", "tone", tone);
  if (status !== undefined) checkStatus("isoRack", "status", status);
  if (label) checkLabel("isoRack", label, "label.");
  if (stacker && !(period > 0 && Number.isFinite(period)))
    throw new Error("isoRack: `period` must be a finite number of seconds, more than 0");
  // a bay or level count that is not a number falls back to the default, as one missing would; one that is not whole
  // is rounded; one that rounds to none cannot be drawn
  for (const [name, v] of [
    ["bays", bays],
    ["levels", levels],
  ] as const)
    if (Number.isFinite(v) && !(Math.round(v) >= 1)) throw new Error(`isoRack: \`${name}\` must be at least 1`);
  const nb = Number.isFinite(bays) ? Math.max(1, Math.round(bays)) : 3,
    nl = Number.isFinite(levels) ? Math.max(1, Math.round(levels)) : 3;
  const [x, y, z] = at;
  const alongX = axis === "x";
  const length = nb * SLOT + POST;
  const height = nl * SHELF + BOARD;
  // (along, across, up) → world
  const P = (a: number, c: number, u: number): Vec3 => (alongX ? [x + a, y + c, z + u] : [x + c, y + a, z + u]);
  const S = (a: number, c: number, u: number): Vec3 => (alongX ? [a, c, u] : [c, a, u]);
  const capacity = nb * nl;
  const filled = Number.isFinite(count) ? Math.max(0, Math.min(capacity, Math.round(count))) : 0;
  const over = count > capacity;
  const full = filled >= capacity;
  // the stacker's state: no status is idle; a full rack has nowhere to put work, whatever the status
  const mode = stackerMode(stacker ? (status ?? "idle") : undefined, full);
  // the slot it stores into next, and where along the aisle that is: the middle of the crate there
  const target = Math.min(filled, capacity - 1);
  const bay = target % nb,
    level = Math.floor(target / nb);
  const slotMid = POST + bay * SLOT + SLOT / 2;
  const crateAt = (b: number, u: number) =>
    P(POST + b * SLOT + (SLOT - POST - CRATE) / 2 + POST / 2, (DEPTH - CRATE) / 2, u);
  const rack: IsoPart = {
    at,
    footprint: alongX ? [length, DEPTH] : [DEPTH, length],
    height: height + (status ? 0.6 : 0),
    layer: 0,
    depth,
    key,
    render: (ctx) => {
      const post = (a: number, c: number) =>
        drawBox(ctx, { at: P(a, c, 0), size: S(POST, POST, height), right: "dense" });
      const out: VNode[] = [post(0, 0), post(length - POST, 0)];
      for (let l = 0; l < nl; l++) {
        const u = l * SHELF;
        out.push(
          drawBox(ctx, {
            at: P(0, 0, u),
            size: S(length, DEPTH, BOARD),
            top: "paper",
            right: "solid",
            // the empty slots of this shelf, dotted: room still to fill
            decals: {
              top: Array.from({ length: nb }, (_, b) => (l * nb + b >= filled ? b : -1))
                .filter((b) => b >= 0)
                .map((b) =>
                  h("rect", {
                    key: `free${b}`,
                    ...(alongX
                      ? { x: (POST + b * SLOT + 0.04) * ctx.unit, y: 0.08 * ctx.unit }
                      : { x: 0.08 * ctx.unit, y: (POST + b * SLOT + 0.04) * ctx.unit }),
                    width: (alongX ? SLOT - 0.12 : DEPTH - 0.16) * ctx.unit,
                    height: (alongX ? DEPTH - 0.16 : SLOT - 0.12) * ctx.unit,
                    fill: `url(#${ctx.pid}-dots-neutral)`,
                    stroke: "var(--color-ink-3)",
                    "stroke-width": 1,
                    "stroke-dasharray": "2 2",
                  }),
                ),
            },
          }),
        );
        // crates on this shelf, the far ones first
        for (let b = 0; b < nb; b++) {
          const n = l * nb + b;
          if (n >= filled) continue;
          out.push(
            drawBox(ctx, {
              at: crateAt(b, u + BOARD),
              size: [CRATE, CRATE, CRATE],
              tone,
              top: over && l === nl - 1 ? "dense" : "tint",
              left: over && l === nl - 1 ? "dense" : "tint",
              right: "solid",
            }),
          );
        }
        // the slot being stored into, hatched: provisional until the app counts the crate in
        if (mode === "store" && l === level)
          out.push(
            h(
              "g",
              { key: "storing" },
              drawBox(ctx, {
                at: crateAt(bay, u + BOARD),
                size: [CRATE, CRATE, CRATE],
                tone,
                top: "hatch",
                left: "hatch",
                right: "hatch",
              }),
            ),
          );
      }
      out.push(
        drawBox(ctx, { at: P(0, 0, nl * SHELF), size: S(length, DEPTH, BOARD), top: "paper", right: "solid" }),
        post(0, DEPTH - POST),
        post(length - POST, DEPTH - POST),
      );
      if (status) out.push(drawBeacon(ctx, { at: P(length - POST / 2, DEPTH - POST / 2, height), status }));
      return h("g", null, out);
    },
  };
  // its label stands on its top shelf at the far end, away from its beacon; chosen, its shelves are framed, not the
  // beacon over them (as a tower's mast is not)
  const top = P(Math.min(0.3, length / 2), DEPTH / 2, height);
  const frame: [Vec3, Vec3] = [at, [...rack.footprint, height]];
  if (!mode) return withLabel(rack, label, top, status, frame);
  const home = length + FEED / 2;
  // The aisle sorts on its own, wholly in front of the rack's near face, so the two order cleanly. Its box is still:
  // the stacker moves inside it with CSS and never leaves it, and lets its crate go at the rack's face.
  const aisle: IsoPart = {
    at: P(0, DEPTH, 0),
    footprint: alongX ? [length + FEED, AISLE] : [AISLE, length + FEED],
    height: height + MAST_RISE,
    layer: 0,
    depth,
    key: key && `${key}-aisle`,
    render: (ctx) => {
      const mid = DEPTH + AISLE / 2;
      const [rx0, ry0] = project(add(ctx.offset, P(0.03, mid, 0)), ctx.unit),
        [rx1, ry1] = project(add(ctx.offset, P(length + FEED - 0.03, mid, 0)), ctx.unit);
      // where it stands and how high its carriage is: parked at the in-feed, at the target slot (failed), or just
      // short of the in-feed while work waits on the pad (queued)
      const along = mode === "failed" ? slotMid : mode === "queued" ? length - SLOT / 2 : home;
      const lift = mode === "failed" ? level * SHELF : 0;
      const carrying = mode === "store" || mode === "failed" || mode === "held";
      return h(
        "g",
        null,
        drawBox(ctx, {
          key: "pad",
          at: P(length, DEPTH, 0),
          size: S(FEED, AISLE, 0.02),
          top: "dots",
          left: "dense",
          right: "dense",
        }),
        h("line", {
          key: "rail",
          x1: rx0,
          y1: ry0,
          x2: rx1,
          y2: ry1,
          stroke: "var(--color-ink)",
          "stroke-width": 1,
        }),
        drawStacker(ctx, {
          P,
          S,
          along,
          lift,
          top: height + MAST_RISE,
          carrying: carrying ? tone : undefined,
          motion:
            mode === "store"
              ? {
                  period,
                  slot: target,
                  shift: project(S(slotMid - home, 0, 0), 1),
                  rise: level * SHELF,
                }
              : undefined,
        }),
        // work waiting its turn on the pad
        mode === "queued" &&
          h(
            "g",
            { key: "waiting" },
            drawBox(ctx, {
              at: P(home - CRATE / 2, mid - CRATE / 2, 0.02),
              size: [CRATE, CRATE, CRATE],
              tone,
              top: "tint",
              left: "tint",
              right: "solid",
            }),
          ),
      );
    },
  };
  return withLabel({ ...rack, apart: [aisle] }, label, top, status, frame);
}

/** How a running stacker goes on to a new slot when the count changes: as it runs between the in-feed and a slot. */
const GLIDE = "600ms cubic-bezier(0.6, 0, 0.35, 1)";

/**
 * What the stacker does. store: one store cycle per period (running, room left). held: parked at the in-feed with a
 * crate it cannot put away (blocked, or work comes to a full rack). failed: stopped at the target slot with its
 * crate. queued: parked empty, work waiting on the pad. parked: at the in-feed, empty (idle, done: no work to put
 * away, full or not).
 */
function stackerMode(status: Status | undefined, full: boolean) {
  if (!status) return null;
  if (status === "idle" || status === "done") return "parked" as const;
  if (full || status === "blocked") return "held" as const;
  if (status === "running") return "store" as const;
  if (status === "failed" || status === "queued") return status;
  return "parked" as const;
}

/**
 * The stacker crane, its bogie at `along` on the aisle's middle line and its carriage `lift` up. With `motion` it
 * runs the store cycle: out to the slot and back, its carriage up to the shelf and down on the same loop (iso-stack),
 * holding its crate from the in-feed to the rack's face (iso-grip). Its resting pose is parked at the in-feed, loaded:
 * what it shows with reduced motion.
 */
function drawStacker(
  ctx: IsoCtx,
  {
    P,
    S,
    along,
    lift,
    top,
    carrying,
    motion,
  }: {
    P: (a: number, c: number, u: number) => Vec3;
    S: (a: number, c: number, u: number) => Vec3;
    along: number;
    lift: number;
    top: number;
    carrying: Tone | undefined;
    /** `slot`: the slot it stores into, which it names (`data-place`); its run (on screen) and lift to there, in units. */
    motion?: { period: number; slot: number; shift: [number, number]; rise: number };
  },
): VNode {
  const mid = DEPTH + AISLE / 2;
  const { unit } = ctx;
  const pt = (a: number, u: number) => project(add(ctx.offset, P(along + a, mid, u)), unit);
  const post = (a: number, k: string) => {
    const [x1, y1] = pt(a, BOGIE[2]),
      [x2, y2] = pt(a, top);
    return h("line", { key: k, x1, y1, x2, y2, stroke: "var(--color-ink)", "stroke-width": 1.5 });
  };
  const deck = BOGIE[2] + lift;
  const [tx1, ty1] = pt(-MAST, top),
    [tx2, ty2] = pt(MAST, top);
  const crate =
    carrying &&
    h(
      "g",
      {
        key: "load",
        style: motion ? { animation: `iso-grip ${motion.period}s step-end infinite` } : undefined,
      },
      drawBox(ctx, {
        at: P(along - CRATE / 2, mid - CRATE / 2, deck + DECK_T),
        size: [CRATE, CRATE, CRATE],
        tone: carrying,
        top: "tint",
        left: "tint",
        right: "solid",
      }),
    );
  return h(
    "g",
    {
      key: "stacker",
      // its loop moves --iso-stack-at, 0 at the in-feed to 1 at the slot, and never reads the slot: a new one (the
      // count changed) is glided to, whatever the moment of its cycle, rather than the path rescaled under it. Its run
      // and lift are in units, times --iso-stack-u (the scene's unit, never glided): another unit draws it at once where
      // it is, and a new slot glides from the old one as it is drawn now. It names the slot, as a lane's crate names its
      // place, so a run and a lift that change with it alone (the rack drawn anew under it) are not glided
      // (attachMotion): it stands at its slot at once
      "data-place": motion && String(motion.slot),
      style: motion && {
        "--iso-stack-dx": motion.shift[0].toFixed(3),
        "--iso-stack-dy": motion.shift[1].toFixed(3),
        "--iso-stack-u": `${unit}px`,
        transform:
          "translate(calc(var(--iso-stack-at) * var(--iso-stack-dx) * var(--iso-stack-u)), calc(var(--iso-stack-at) * var(--iso-stack-dy) * var(--iso-stack-u)))",
        animation: `iso-stack ${motion.period}s infinite`,
        transition: `--iso-stack-dx ${GLIDE}, --iso-stack-dy ${GLIDE}`,
      },
    },
    drawBox(ctx, {
      key: "bogie",
      at: P(along - BOGIE[0] / 2, mid - BOGIE[1] / 2, 0),
      size: S(...BOGIE),
      top: "paper",
      left: "paper",
      right: "dense",
    }),
    post(-MAST, "far"),
    h(
      "g",
      {
        key: "carriage",
        style: motion && {
          "--iso-stack-lift": (-motion.rise).toFixed(3),
          "--iso-stack-u": `${unit}px`,
          transform: "translateY(calc(var(--iso-stack-at) * var(--iso-stack-lift) * var(--iso-stack-u)))",
          animation: `iso-stack ${motion.period}s infinite`,
          transition: `--iso-stack-lift ${GLIDE}`,
        },
      },
      drawBox(ctx, {
        key: "deck",
        at: P(along - DECK / 2, mid - DECK / 2, deck),
        size: S(DECK, DECK, DECK_T),
        top: "paper",
        left: "dense",
        right: "dense",
      }),
      crate,
    ),
    post(MAST, "near"),
    h("line", { key: "head", x1: tx1, y1: ty1, x2: tx2, y2: ty2, stroke: "var(--color-ink)", "stroke-width": 1.5 }),
  );
}
