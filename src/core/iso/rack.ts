import type { Status, Tone } from "../status";
import { h, type VNode } from "../vnode";
import { drawBeacon, drawBox } from "./parts";
import type { Vec3 } from "./projection";
import type { IsoPart } from "./scene";

export interface IsoRackProps {
  /** Far corner. */
  at?: Vec3;
  /** Which way its long side runs. Default "x". */
  axis?: "x" | "y";
  /** Slots along its length. Default 3. */
  bays?: number;
  /** Shelves. Default 3. */
  levels?: number;
  /** How many slots hold a crate, filled from the bottom shelf up. More than fit: the top row turns dense ("and more"). */
  count: number;
  /** Tone of the crates. Default info. */
  tone?: Tone;
  /** Adds a beacon on top: the store's own state (full, blocked …). */
  status?: Status;
  depth?: number;
  key?: string;
}

const SLOT = 0.5,
  DEPTH = 0.62,
  SHELF = 0.5,
  POST = 0.08,
  BOARD = 0.05,
  CRATE = 0.36;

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
  depth,
  key,
}: IsoRackProps): IsoPart {
  // a bay or level count that is not a number falls back to the default, as one missing would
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
  return {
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
              at: P(POST + b * SLOT + (SLOT - POST - CRATE) / 2 + POST / 2, (DEPTH - CRATE) / 2, u + BOARD),
              size: [CRATE, CRATE, CRATE],
              tone,
              top: over && l === nl - 1 ? "dense" : "tint",
              left: over && l === nl - 1 ? "dense" : "tint",
              right: "solid",
            }),
          );
        }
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
}
