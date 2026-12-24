import { STATUS_META, TONE_VAR, type Status } from "../status";
import { h, type VNode } from "../vnode";
import { checkAxis, checkLabel, checkPoint, checkStatus, mastRings } from "./iso-internal";
import { withLabel } from "./part-label";
import { drawBeacon, drawBox, type IsoPartLabel } from "./parts";
import { ISO_COS, ISO_SIN, add } from "./iso-math";
import { planeMatrix, project, type Vec3 } from "./projection";
import type { IsoCtx, IsoPart } from "./scene";

export interface IsoMastProps {
  /** Far-bottom corner of its plinth. The plinth is 0.8 × 0.8. */
  at?: Vec3;
  /** From the floor to the top of the lattice, where the lamp stands. At least 1.5. Default 3. */
  height?: number;
  /**
   * running = serving requests: rings run out from the dish, one to three with `traffic`. blocked = rate-limited or
   * paused (the dish is dotted); failed = down (the dish is crossed and sags). Default "idle".
   */
  status?: Status;
  /** 0–1: the share of its capacity being served while running. Picks how many rings run, one to three. */
  traffic?: number;
  /** Where the dish points: towards +x or towards +y. Not an `axis` (the line a belt, crane or rack runs along). Default "x". */
  facing?: "x" | "y";
  /** Short reference painted on the plinth. Left out where it does not fit, so keep it to two or three letters. */
  code?: string;
  /** A label standing on its top, its status this one's; with `select`, a click on it selects it too. */
  label?: IsoPartLabel;
  /**
   * Fix the draw order by hand: a number compared with the middle (x + y + z) of every other object's box, higher
   * drawn in front. Leave it out and the scene sorts by boxes, which is right unless parts intersect.
   */
  depth?: number;
  key?: string;
}

const INK = "var(--color-ink)";
/** The plinth: its side and its height. The lattice stands on it, its legs inset by LEG, tapering to TIP square. */
const BASE = 0.8,
  PLINTH = 0.4,
  LEG = 0.1,
  TIP = 0.2;
/** The dish: its radius, how far below the top of the lattice its centre is, and how far in from the plinth's edge. */
const DISH = 0.35,
  DROP = 0.45,
  INSET = 0.22,
  /** The feed, in front of the dish on its axis. */
  FEED = 0.18;
/**
 * The rings: their sizes at rest, the largest first, and how far a ring reaches at the top of its swell (the iso-wave
 * keyframe). Every ring swells from the largest's size, a third of the way apart, so three read as three waves evenly
 * spaced; the sizes that differ are where they stand still, where motion is reduced, so the count still reads.
 */
const RINGS = [0.3, 0.24, 0.18],
  REACH = 2.4 * 0.3,
  SLAB = 0.1;
/**
 * How wide a ring's line is in the drawing, in px at the scene's unit: 2, or less at a small unit, where three rings
 * a third of a swell apart (0.18 of a unit) would otherwise run together. It never takes more than half the room
 * between two rings, so the gap between them is at least as wide as the line.
 */
const ringLine = (unit: number) => +Math.min(2, unit * 0.09).toFixed(2);

/**
 * A failed dish sags: it tips 12° about its own centre, its face turning down. Its parts (the dish, the feed in
 * front of it) are drawn upright; this screen matrix maps the upright dish onto the tipped one. It is exact for the
 * dish and close for the feed, which stands off it.
 */
const SAG = {
  x: sagMatrix([ISO_COS, -ISO_SIN], [ISO_COS, ISO_SIN]),
  y: sagMatrix([ISO_COS, ISO_SIN], [-ISO_COS, ISO_SIN]),
};
/** `across`: the screen direction of the axis the dish tips about; `out`: of the way it faces. */
function sagMatrix(across: [number, number], out: [number, number]) {
  const a = (12 * Math.PI) / 180;
  // upright, the dish's up is +z, (0, -1) on screen; tipped, it leans out
  const up = [0, -1],
    tipped = [out[0] * Math.sin(a), -Math.cos(a) + out[1] * Math.sin(a)];
  const det = across[0] * up[1] - up[0] * across[1];
  // L = [across tipped] · [across up]⁻¹
  const inv = [up[1] / det, -across[1] / det, -up[0] / det, across[0] / det];
  const m = [
    across[0] * inv[0] + tipped[0] * inv[1],
    across[1] * inv[0] + tipped[1] * inv[1],
    across[0] * inv[2] + tipped[0] * inv[3],
    across[1] * inv[2] + tipped[1] * inv[3],
  ];
  return `matrix(${m.map((n) => +n.toFixed(4)).join(", ")}, 0, 0)`;
}

/**
 * A lattice mast with a dish: where shipped work serves the world (a deployed service, a model endpoint, a public
 * API). While it runs, rings run out from the dish, more of them the more traffic it serves; a failed mast's dish
 * sags. The lamp on top shows its status as every beacon does. The rings sort apart from the mast, in a slab just
 * in front of the dish (0.1 deep, 1.44 across and as tall, centred on the dish's axis): keep other tall parts out of
 * it, as out of a hall's chimney.
 */
export function isoMast({
  at = [0, 0, 0],
  height = 3,
  status: given,
  traffic,
  facing = "x",
  code,
  label,
  depth,
  key,
}: IsoMastProps = {}): IsoPart {
  const status = given ?? "idle";
  if (!(Number.isFinite(height) && height >= 1.5))
    throw new Error("isoMast: `height` must be a finite number of at least 1.5 world units");
  checkPoint("isoMast", "at", at);
  checkStatus("isoMast", "status", status);
  checkAxis("isoMast", "facing", facing);
  if (label) checkLabel("isoMast", label, "label.");
  const [x, y, z] = at;
  const alongX = facing !== "y";
  const meta = STATUS_META[status];
  const zc = z + height - DROP;
  // (out along the facing axis, across it, up) from the plinth's far corner → world
  const P = (o: number, c: number, u: number): Vec3 => (alongX ? [x + o, y + c, u] : [x + c, y + o, u]);
  const plane = alongX ? "right" : "left";
  // a point in the plane square to the facing axis at `o`, in that plane's flat pixel space
  const flat = (ctx: IsoCtx, o: number) => planeMatrix(plane, project(add(ctx.offset, P(o, BASE / 2, zc)), ctx.unit));

  const mast: IsoPart = {
    at,
    footprint: [BASE, BASE],
    // the lattice, and the lamp on its pole above it
    height: height + 0.6,
    layer: 0,
    depth,
    key,
    render: (ctx) => {
      const { unit } = ctx;
      const pt = (p: Vec3) =>
        project(add(ctx.offset, p), unit)
          .map((n) => n.toFixed(1))
          .join(" ");
      // the lattice: four legs tapering from the plinth to the tip, a girt and an X brace in every panel
      const b = z + PLINTH,
        t = z + height;
      const half = (u: number) => BASE / 2 - LEG + ((u - b) / (t - b)) * (TIP / 2 - (BASE / 2 - LEG));
      const corner = (sx: number, sy: number, u: number): Vec3 => [
        x + BASE / 2 + sx * half(u),
        y + BASE / 2 + sy * half(u),
        u,
      ];
      const n = Math.max(2, Math.round((t - b) / 0.6));
      const levels = Array.from({ length: n + 1 }, (_, k) => b + ((t - b) * k) / n);
      const seg = (p: Vec3, q: Vec3) => `M${pt(p)}L${pt(q)}`;
      // a face between two corners: its girts and braces
      const face = (a: [number, number], c: [number, number]) =>
        levels
          .slice(1)
          .map(
            (u, k) =>
              seg(corner(...a, u), corner(...c, u)) +
              seg(corner(...a, levels[k]), corner(...c, u)) +
              seg(corner(...c, levels[k]), corner(...a, u)),
          )
          .join("");
      const leg = (sx: number, sy: number) => seg(corner(sx, sy, b), corner(sx, sy, t));
      // the near faces (looking towards +x and +y) in ink, braced
      const near = face([1, -1], [1, 1]) + face([-1, 1], [1, 1]) + leg(1, -1) + leg(1, 1) + leg(-1, 1);
      // far faces: the leg and the girts only, so the braces seen through the lattice do not cross into a moiré
      const girts = (a: [number, number], c: [number, number]) =>
        levels
          .slice(1)
          .map((u) => seg(corner(...a, u), corner(...c, u)))
          .join("");
      const far = girts([-1, -1], [-1, 1]) + girts([-1, -1], [1, -1]) + leg(-1, -1);

      // the dish, in the plane square to the facing axis, with its feed on struts in front
      const r = DISH * unit;
      const dishAt = BASE - INSET;
      const tone = meta.tone;
      const fill =
        status === "running" ? "tint" : status === "blocked" ? "dots" : status === "failed" ? "cross" : "paper";
      const [fx, fy] = project(add(ctx.offset, P(dishAt + FEED, BASE / 2, zc)), unit);
      const rim = (c: number, u: number) => project(add(ctx.offset, P(dishAt, BASE / 2 + c, zc + u)), unit);
      const [mx, my] = project(add(ctx.offset, P(dishAt, BASE / 2, zc)), unit);
      const struts = [rim(0, DISH), rim(DISH * 0.87, -DISH * 0.5), rim(-DISH * 0.87, -DISH * 0.5)]
        .map(([sx, sy]) => `M${sx.toFixed(1)} ${sy.toFixed(1)}L${fx.toFixed(1)} ${fy.toFixed(1)}`)
        .join("");
      const painted =
        code && PLINTH * unit >= 12 && code.length * 6.7 + 8 <= BASE * unit
          ? h("text", { x: 5, y: Math.min(16, PLINTH * unit - 3), class: "num fill-ink text-[11px] font-medium" }, code)
          : null;
      return h(
        "g",
        null,
        drawBox(ctx, {
          at,
          size: [BASE, BASE, PLINTH],
          right: "hatch",
          decals: { left: painted },
        }),
        h("path", { key: "far", d: far, fill: "none", stroke: "var(--color-ink-3)", "stroke-width": 1 }),
        h("path", { key: "near", d: near, fill: "none", stroke: INK, "stroke-width": 1 }),
        h(
          "g",
          {
            key: "dish",
            style: {
              "transform-origin": `${mx.toFixed(1)}px ${my.toFixed(1)}px`,
              transform: status === "failed" ? SAG[alongX ? "x" : "y"] : "matrix(1, 0, 0, 1, 0, 0)",
              transition: "transform 450ms var(--ease-snap)",
            },
          },
          h(
            "g",
            { transform: flat(ctx, dishAt) },
            h("circle", { r, fill: "var(--color-surface)" }),
            fill === "tint" && h("circle", { key: "tint", r, fill: TONE_VAR[tone], opacity: 0.18 }),
            fill !== "paper" &&
              fill !== "tint" &&
              h("circle", { key: "tx", r, fill: `url(#${ctx.pid}-${fill}-${tone})` }),
            h("circle", { r: r * 0.55, fill: "none", stroke: "var(--color-ink-3)", "stroke-width": 1 }),
            h("circle", { r, fill: "none", stroke: INK, "stroke-width": 1.25 }),
          ),
          h("path", { d: struts, fill: "none", stroke: INK, "stroke-width": 1 }),
          h("circle", { cx: fx, cy: fy, r: 2.25, fill: INK }),
        ),
        drawBox(ctx, {
          at: [x + BASE / 2 - 0.13, y + BASE / 2 - 0.13, t],
          size: [0.26, 0.26, 0.06],
          right: "dense",
        }),
        drawBeacon(ctx, { at: [x + BASE / 2, y + BASE / 2, t + 0.06], status, height: 0.38 }),
      );
    },
  };
  // its label stands on the top of its lamp
  const top = P(BASE / 2, BASE / 2, z + height + 0.5);
  if (status !== "running") return withLabel(mast, label, top, status);

  // the rings, in a slab just in front of the dish: drawn after anything behind the mast's face, so a drone flying
  // past at the dish's height sorts against them, not against the slim mast
  const rings = mastRings(traffic);
  const slab: IsoPart = {
    at: P(BASE, BASE / 2 - REACH, zc - REACH),
    footprint: alongX ? [SLAB, 2 * REACH] : [2 * REACH, SLAB],
    height: 2 * REACH,
    layer: 0,
    depth,
    key: key && `${key}-rings`,
    render: (ctx): VNode => {
      const line = ringLine(ctx.unit);
      return h(
        "g",
        {
          transform: flat(ctx, BASE + SLAB / 2),
          fill: "none",
          stroke: TONE_VAR[meta.tone],
          "stroke-width": line,
          style: { "--iso-ring-w": `${line}px` },
        },
        RINGS.slice(0, rings).map((size, i) => {
          const rest = size / RINGS[0];
          return h("circle", {
            key: `ring${i}`,
            r: RINGS[0] * ctx.unit,
            class: "iso-ring",
            // all from one size, evenly spaced through the swell (the more traffic, the more often a ring goes out);
            // the keyframe's scale replaces the one at rest while it runs, and its stroke-width keeps the line
            // `line` wide in the drawing however far the ring swells. Drawn at its scale, not at a fixed size on
            // screen, so the rings stay apart when the scene is shown small
            style: {
              transform: `scale(${+rest.toFixed(3)})`,
              "stroke-width": `${+(line / rest).toFixed(3)}px`,
              animation: `iso-wave 1.8s linear ${(-i * 1.8) / rings}s infinite`,
            },
          });
        }),
      );
    },
  };
  return withLabel({ ...mast, apart: [slab] }, label, top, status);
}
