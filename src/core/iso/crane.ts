import { STATUS_META, type Status, type Tone } from "../status";
import { h } from "../vnode";
import { drawBeacon, drawBox } from "./parts";
import { checkAxis, checkNumber, checkPoint, checkStatus, checkTone } from "./iso-internal";
import { add, ratio } from "./iso-math";
import { project, type Vec3 } from "./projection";
import type { IsoPart } from "./scene";

const INK = "var(--color-ink)";

export interface IsoCraneProps {
  /** Far corner of the footprint. */
  at?: Vec3;
  /** Distance between the two end frames, along `axis`. */
  span: number;
  /** The line the span runs along (as a belt's or a rack's `axis`): its beam lies along it, and its trolley travels along it. Default "x". */
  axis?: "x" | "y";
  /** Footprint across the span. Default 1.4. */
  width?: number;
  /**
   * Height of the beam, at least 1.55. Default 2.1. The load hangs with its bottom 0.9 or more over the floor, clear of a
   * belt's crates, a stack of up to 8, a cart and a walking isoAgent.
   */
  height?: number;
  /** Default "idle". The trolley travels only while running. */
  status?: Status;
  /** Tone of the crate on the hook. Omit for an empty hook, which hangs where the load's top would be. */
  carrying?: Tone;
  /** Seconds for the trolley to cross the span, a finite number more than 0. Default 5. */
  period?: number;
  /**
   * 0–1: the fraction of the span at which a stopped trolley stands (any status but running) until it has run. One that
   * stops stays where it is, and sets off from there when it runs again (as the shells play it, with `attachMotion`).
   * Not a share of work done.
   */
  progress?: number;
  key?: string;
}

/**
 * A gantry crane: two end frames, a beam and a trolley that carries work across. Place it over belts, docks or
 * stacks of up to 8 crates, and let carts and workers drive and walk under it: its load clears them. Returns its
 * pieces as separate parts (each frame's two legs and its crossbar, the beam on top, and the trolley with its load
 * under the beam), so whatever stands or drives underneath, across the span or along it, sorts between them.
 */
export function isoCrane({
  at = [0, 0, 0],
  span,
  axis = "x",
  width = 1.4,
  height = 2.1,
  status = "idle",
  carrying,
  period = 5,
  progress = 0.5,
  key,
}: IsoCraneProps): IsoPart[] {
  // room for both frames and the trolley between them
  if (!(span >= 1.06 && Number.isFinite(span)))
    throw new Error("isoCrane: `span` must be a finite number of world units, at least 1.06");
  checkPoint("isoCrane", "at", at);
  checkNumber("isoCrane", "width", width, 0, true);
  checkAxis("isoCrane", "axis", axis);
  checkStatus("isoCrane", "status", status);
  if (carrying !== undefined) checkTone("isoCrane", "carrying", carrying);
  // under 1.55 the load would hang into what passes under it, or above the beam
  if (!(height >= 1.55 && Number.isFinite(height)))
    throw new Error("isoCrane: `height` must be a finite number of world units, at least 1.55");
  if (!(period > 0 && Number.isFinite(period)))
    throw new Error("isoCrane: `period` must be a finite number of seconds, more than 0");
  const [x, y, z] = at;
  const alongX = axis === "x";
  const POST = 0.16;
  // (along the span, across it, up) → world
  const P = (a: number, c: number, up: number): Vec3 => (alongX ? [x + a, y + c, z + up] : [x + c, y + a, z + up]);
  const S = (a: number, c: number, up: number): Vec3 => (alongX ? [a, c, up] : [c, a, up]);
  const F = (a: number, c: number): [number, number] => (alongX ? [a, c] : [c, a]);
  const meta = STATUS_META[status];
  const BEAM = height + 0.14;
  const T = 0.44; // trolley length
  // the rope: long enough to bring the load down to just over what stands or moves under the crane (a walking
  // isoAgent, 0.88 with its antenna, is the tallest), and no further
  const CLEAR = 0.92;
  const hang = Math.max(0.15, height - 0.12 - 0.38 - CLEAR);
  const low = height - 0.12 - hang - (carrying ? 0.38 : 0.12); // the bottom of the load, or of the hook

  // An end frame is three parts: its two legs and the crossbar on them. As one, its box ran from leg to leg, so a belt
  // laid along the span between them shared it and was sorted by centres, a leg drawn on the wrong side of it; each
  // leg on its own is wholly in front of or behind such a belt, and the crossbar wholly over it.
  const frame = (a: number, name: string): IsoPart[] => [
    ...[0, width - POST].map((c, n): IsoPart => ({
      at: P(a, c, 0),
      footprint: F(POST, POST),
      height,
      layer: 0,
      key: key && `${key}-${name}-${n ? "b" : "a"}`,
      render: (ctx) => drawBox(ctx, { at: P(a, c, 0), size: S(POST, POST, height), right: "dense" }),
    })),
    {
      at: P(a, 0, height),
      footprint: F(POST, width),
      height: 0.14,
      layer: 0,
      key: key && `${key}-${name}-bar`,
      render: (ctx) => drawBox(ctx, { at: P(a, 0, height), size: S(POST, width, 0.14), right: "solid" }),
    },
  ];

  const lamp: IsoPart = {
    at: P(span - POST / 2, width - POST / 2, BEAM),
    footprint: [0, 0],
    height: 0.6,
    layer: 0,
    key: key && `${key}-lamp`,
    render: (ctx) => drawBeacon(ctx, { at: P(span - POST / 2, width - POST / 2, BEAM), status }),
  };

  const beam: IsoPart = {
    at: P(0, (width - 0.26) / 2, BEAM),
    footprint: F(span, 0.26),
    height: 0.2,
    layer: 0,
    key,
    render: (ctx) =>
      drawBox(ctx, {
        at: P(0, (width - 0.26) / 2, BEAM),
        size: S(span, 0.26, 0.2),
        tone: meta.tone,
        left: alongX ? (status === "idle" ? "paper" : "tint") : "paper",
        right: alongX ? "dense" : status === "idle" ? "hatch" : "tint",
      }),
  };

  // The trolley runs between the frames under the beam; its load hangs below it.
  const trolley: IsoPart = {
    at: P(POST, (width - 0.4) / 2, low),
    footprint: F(span - POST * 2, 0.4),
    height: height + 0.08 - low,
    layer: 0,
    key: key && `${key}-trolley`,
    render: (ctx) => {
      const { unit, offset } = ctx;
      const a0 = POST + 0.15,
        a1 = span - POST - 0.15 - T;
      const c = (width - 0.4) / 2;
      const from = project(add(offset, P(a0, c, 0)), unit),
        to = project(add(offset, P(a1, c, 0)), unit);
      const dx = to[0] - from[0],
        dy = to[1] - from[1];
      const [cx, cy] = project(add(offset, P(a0 + T / 2, width / 2, height - 0.12)), unit);
      const drop = hang * unit;
      const still = ratio(progress);
      // Stopped, its travel pauses (from the moment of it at which it stands where `progress` puts it), so one that
      // stops stays where it is and sets off from there; with motion reduced, or before it has run, it stands there.
      return h(
        "g",
        {
          style: {
            "--iso-dx": `${dx.toFixed(1)}px`,
            "--iso-dy": `${dy.toFixed(1)}px`,
            transform: `translate(${(dx * still).toFixed(1)}px, ${(dy * still).toFixed(1)}px)`,
            animation: meta.active
              ? `iso-travel ${period}s ease-in-out infinite alternate`
              : `iso-travel ${period}s ease-in-out ${(-easedAt(still) * period).toFixed(3)}s infinite alternate paused`,
          },
        },
        h("line", { x1: cx, y1: cy, x2: cx, y2: cy + drop, stroke: INK, "stroke-width": 1.25 }),
        carrying
          ? drawBox(ctx, {
              key: "load",
              at: P(a0 + T / 2 - 0.19, width / 2 - 0.19, height - 0.12 - hang - 0.38),
              size: [0.38, 0.38, 0.38],
              tone: carrying,
              top: "tint",
              left: "tint",
              right: "hatch",
            })
          : h("path", {
              key: "hook",
              d: `M${cx} ${cy + drop}v4a3.5 3.5 0 1 1-6 0`,
              fill: "none",
              stroke: INK,
              "stroke-width": 1.5,
            }),
        drawBox(ctx, {
          at: P(a0, c, height - 0.12),
          size: S(T, 0.4, 0.2),
          tone: meta.tone,
          top: status === "idle" ? "paper" : "solid",
          right: "dense",
        }),
      );
    },
  };
  return [...frame(0, "far"), trolley, beam, ...frame(span - POST, "near"), lamp];
}

/** The moment (0–1 of a trip) at which `ease-in-out`, the trolley's easing, has gone `p` of the way. */
function easedAt(p: number): number {
  // cubic-bezier(0.42, 0, 0.58, 1): both coordinates as functions of the curve's parameter
  const bez = (s: number, a: number, b: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (bez(mid, 0, 1) < p) lo = mid;
    else hi = mid;
  }
  return bez((lo + hi) / 2, 0.42, 0.58);
}
