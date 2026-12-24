/**
 * Buildings: larger structures that give a floor landmarks to scan by. Each has its own silhouette and its own
 * way of showing state, so they are not interchangeable decoration:
 * shed = a hall where work happens (lit roof glazing, smoke while running) · tank = something that fills up ·
 * tower = something that oversees (floors light up with load).
 */
import { STATUS_META, TONE_VAR, type Status } from "../status";
import { h, type VNode } from "../vnode";
import { withLabel } from "./part-label";
import { drawBeacon, drawBox, drawPlane, drawPolygon, type IsoPartLabel } from "./parts";
import { checkLabel, checkPoint, checkStatus, checkWord } from "./iso-internal";
import { ISO_COS, add, ratio } from "./iso-math";
import { project, type Vec3 } from "./projection";
import type { IsoPart } from "./scene";

const INK = "var(--color-ink)";
/**
 * A code painted at the top left of a wall, as a station's is: left out where it does not fit, `room` pixels wide (to
 * the wall's edge, or to a door below it) on a wall `high` pixels tall.
 */
const codeText = (code: string | undefined, room: number, high: number) =>
  code && code.length * 6.7 + 8 <= room && high >= 20
    ? h("text", { x: 8, y: 16, class: "num fill-ink text-[11px] font-medium" }, code)
    : null;

export interface IsoShedProps {
  /** Far-bottom corner of the walls. */
  at?: Vec3;
  /**
   * [width, depth, wall height], at least [0.8, 0.8, 0.4]. Default [3, 2, 0.9]. A sawtooth roof adds 0.45 of a bay's width, at most 0.42 (the
   * default hall's roof tops out at 1.32); a flat one adds 0.26 with its fans. The chimney stands 0.75 over the roof.
   */
  size?: Vec3;
  /**
   * sawtooth = a production hall: its roof glazing lights in the status tone. flat = a plant room or a server
   * hall: fans on the roof spin while it runs. Default sawtooth.
   */
  roof?: "sawtooth" | "flat";
  /** Roof teeth (or roof fans) along x, at least 1. Default: one per world unit of width. */
  bays?: number;
  /** Default "idle". Its glazing and beacon take the status tone; it smokes (or its fans spin) only while running. */
  status?: Status;
  /** Short reference painted on the left wall. Left out where it does not fit, so keep it short. */
  code?: string;
  /** Draw the chimney. It smokes while running. Default true. */
  chimney?: boolean;
  /** A label standing on its top, its status this one's; with `select`, a click on it selects it too. */
  label?: IsoPartLabel;
  /**
   * Fix the draw order by hand: a number compared with the middle (x + y + z) of every other object's box, higher
   * drawn in front. Leave it out and the scene sorts by boxes, which is right unless parts intersect.
   */
  depth?: number;
  key?: string;
}

/**
 * A factory hall. A sawtooth roof's glazing lights up in the status tone; a flat roof's fans spin while it runs; the
 * chimney smokes while it runs. The chimney and the lamp sort apart from the hall, so a drone flies over the roof and
 * past the chimney.
 */
export function isoShed({
  at = [0, 0, 0],
  size = [3, 2, 0.9],
  bays,
  status: given,
  code,
  chimney = true,
  roof: roofKind = "sawtooth",
  label,
  depth,
  key,
}: IsoShedProps = {}): IsoPart {
  const status = given ?? "idle";
  checkPoint("isoShed", "at", at);
  checkStatus("isoShed", "status", status);
  checkWord("isoShed", "roof", roofKind, ["sawtooth", "flat"]);
  if (label) checkLabel("isoShed", label, "label.");
  const [x, y, z] = at;
  const [w, d, hgt] = size ?? [];
  // room for a door, a roof tooth and the chimney's foot
  if (!(w >= 0.8 && d >= 0.8 && hgt >= 0.4 && [w, d, hgt].every(Number.isFinite)))
    throw new Error("isoShed: `size` must be finite and at least [0.8, 0.8, 0.4]");
  // a count that is not whole is rounded; one that is not a number is the default
  if (Number.isFinite(bays) && !(Math.round(bays!) >= 1)) throw new Error("isoShed: `bays` must be at least 1");
  const n = Math.max(1, Math.round(Number.isFinite(bays) ? bays! : w));
  const bw = w / n,
    flat = roofKind === "flat",
    rise = flat ? 0.1 : Math.min(0.42, bw * 0.45);
  const meta = STATUS_META[status];
  const top = z + hgt;
  // The chimney stands at the back, against the high edge of the first roof tooth (anywhere on a flat roof), and
  // sorts from the top of the hall up, so the hall is always drawn first. It is drawn from the roof down there,
  // which is all but at that top: nothing of the hall in front of it shows above it.
  const roofTop = top + rise + (flat ? 0.16 : 0);
  const cx = flat ? x + 0.2 : x + Math.max(0, bw - 0.32);
  const base = flat ? top + rise : top + rise * Math.min(1, (cx + 0.3 - x) / bw);
  const stackTop = top + rise + 0.75;
  const stack: IsoPart | null = chimney
    ? {
        at: [cx, y + 0.2, roofTop],
        footprint: [0.3, 0.3],
        // the stack and its smoke
        height: stackTop + 0.5 - roofTop,
        layer: 0,
        depth,
        key: key && `${key}-chimney`,
        render: (ctx) => {
          const [sx, sy] = project(add(ctx.offset, [cx + 0.15, y + 0.35, stackTop]), ctx.unit);
          return h(
            "g",
            null,
            drawBox(ctx, {
              key: "stack",
              at: [cx, y + 0.2, base],
              size: [0.3, 0.3, stackTop - base],
              right: "dense",
              top: "solid",
            }),
            meta.active &&
              h(
                "g",
                { key: "smoke", fill: "var(--color-surface)", stroke: INK, "stroke-width": 1 },
                [0, 1, 2].map((i) =>
                  h("circle", {
                    cx: sx + (i - 1) * 2,
                    cy: sy - 5,
                    r: 3.5,
                    style: {
                      "transform-box": "fill-box",
                      "transform-origin": "center",
                      animation: `iso-puff 2.4s ease-out ${-i * 0.8}s infinite`,
                    },
                  }),
                ),
              ),
          );
        },
      }
    : null;
  const lamp: IsoPart = {
    // sorted from above the roof fans, so it always draws over the roof it stands on
    at: [x + w - 0.27, y - 0.03, top + rise + (flat ? 0.16 : 0)],
    footprint: [0.3, 0.3],
    height: flat ? 0.44 : 0.6,
    layer: 0,
    depth,
    key: key && `${key}-lamp`,
    render: (ctx) => drawBeacon(ctx, { at: [x + w - 0.12, y + 0.12, top + rise], status }),
  };
  const hall: IsoPart = {
    at,
    footprint: [w, d],
    // the walls and the roof (with its fans); the chimney and the lamp are parts of their own
    height: hgt + rise + (flat ? 0.16 : 0),
    layer: 0,
    depth,
    key,
    render: (ctx) => {
      const { unit } = ctx;
      const lit = status !== "idle";
      const doorW = Math.min(w * 0.28, 0.9) * unit,
        doorH = hgt * 0.62 * unit,
        doorX = w * unit - doorW - 10;
      const roof: VNode[] = [];
      if (flat) {
        // a parapet round the roof, and a fan unit per bay
        roof.push(
          drawBox(ctx, {
            at: [x, y, top],
            size: [w, d, rise],
            top: lit ? "tint" : "paper",
            tone: meta.tone,
            right: "dense",
          }),
        );
        const fan = Math.min(0.62, bw * 0.62, d * 0.45);
        for (let i = 0; i < n; i++) {
          const fx = x + i * bw + (bw - fan) / 2,
            fy = y + (d - fan) / 2;
          // the chimney takes the first bay when its fan would stand round the stack
          if (stack && i === 0 && fx < cx + 0.3 && fy < y + 0.5) continue;
          const r = (fan * unit) / 2 - 3;
          roof.push(
            drawBox(ctx, {
              key: `fan${i}`,
              at: [fx, fy, top + rise],
              size: [fan, fan, 0.16],
              right: "dense",
              decals: {
                top: r >= 3 && [
                  h("circle", {
                    cx: (fan * unit) / 2,
                    cy: (fan * unit) / 2,
                    r,
                    fill: "none",
                    stroke: INK,
                    "stroke-width": 1,
                  }),
                  h(
                    "g",
                    {
                      key: "blades",
                      style: {
                        "transform-origin": `${((fan * unit) / 2).toFixed(1)}px ${((fan * unit) / 2).toFixed(1)}px`,
                        animation: meta.active ? `iso-spin ${(0.9 + i * 0.13).toFixed(2)}s linear infinite` : undefined,
                      },
                    },
                    [0, 120, 240].map((a) =>
                      h("path", {
                        d: `M${(fan * unit) / 2} ${(fan * unit) / 2}l${r - 1} -3v6Z`,
                        transform: `rotate(${a} ${((fan * unit) / 2).toFixed(1)} ${((fan * unit) / 2).toFixed(1)})`,
                        fill: lit ? TONE_VAR[meta.tone] : "var(--color-ink-2)",
                        stroke: INK,
                        "stroke-width": 0.75,
                      }),
                    ),
                  ),
                ],
              },
            }),
          );
        }
      }
      for (let i = 0; i < (flat ? 0 : n); i++) {
        const x0 = x + i * bw,
          x1 = x0 + bw;
        roof.push(
          drawPolygon(ctx, {
            points: [
              [x0, y, top],
              [x1, y, top + rise],
              [x1, y + d, top + rise],
              [x0, y + d, top],
            ],
          }),
          drawPlane(ctx, {
            plane: "right",
            at: [x1, y + d, top + rise],
            size: [d, rise],
            fill: lit ? "tint" : "dense",
            tone: meta.tone,
          }),
          drawPolygon(ctx, {
            points: [
              [x0, y + d, top],
              [x1, y + d, top + rise],
              [x1, y + d, top],
            ],
            fill: "dense",
          }),
        );
      }
      return h(
        "g",
        null,
        drawBox(ctx, {
          at,
          size: [w, d, hgt],
          tone: meta.tone,
          left: lit ? "tint" : "paper",
          right: "hatch",
          decals: {
            left: [
              // the door stands under the code once its top comes up to the code's line
              codeText(code, hgt * unit - doorH < 20 ? doorX - 4 : w * unit - 4, hgt * unit),
              h("rect", {
                x: doorX,
                y: hgt * unit - doorH,
                width: doorW,
                height: doorH,
                fill: "var(--color-surface)",
                stroke: INK,
                "stroke-width": 1.25,
              }),
              h(
                "g",
                { stroke: "var(--color-ink-3)", "stroke-width": 1 },
                [1, 2, 3, 4].map((i) =>
                  h("line", {
                    x1: doorX,
                    x2: doorX + doorW,
                    y1: hgt * unit - (doorH * i) / 5,
                    y2: hgt * unit - (doorH * i) / 5,
                  }),
                ),
              ),
            ],
          },
        }),
        roof,
      );
    },
  };
  // its label stands on the roof's far edge, in the middle of the room the chimney and the lamp leave
  const from = stack ? cx - x + 0.3 : 0,
    to = w - 0.27;
  const mid = to > from ? (from + to) / 2 : w / 2;
  const onRoof = flat ? top + rise : top + rise * ((mid % bw) / bw || 1);
  return withLabel({ ...hall, apart: stack ? [stack, lamp] : [lamp] }, label, [x + mid, y + 0.2, onRoof], status);
}

export interface IsoTankProps {
  /** Far-bottom corner of the square it stands in, 2 × `radius` on a side. */
  at?: Vec3;
  /** More than 0. Default 0.8. */
  radius?: number;
  /** From its foot to the top of its lid, more than 0. Default 1.6. */
  height?: number;
  /** 0–1: how full the tank is, shown in the sight glass. Its fill, not a severity or a `Status`. Omit for a tank without one. */
  level?: number;
  /** Default "idle". Its wash and sight glass take the status tone; an idle tank is drawn plain. */
  status?: Status;
  /** A label standing on its top, its status this one's; with `select`, a click on it selects it too. */
  label?: IsoPartLabel;
  /**
   * Fix the draw order by hand: a number compared with the middle (x + y + z) of every other object's box, higher
   * drawn in front. Leave it out and the scene sorts by boxes, which is right unless parts intersect.
   */
  depth?: number;
  key?: string;
}

/** A storage tank: a cache, a queue, a database, a budget. The sight glass shows how full it is. */
export function isoTank({
  at = [0, 0, 0],
  radius = 0.8,
  height = 1.6,
  level,
  status: given,
  label,
  depth,
  key,
}: IsoTankProps = {}): IsoPart {
  if (!(radius > 0 && Number.isFinite(radius)))
    throw new Error("isoTank: `radius` must be a finite number more than 0");
  if (!(height > 0 && Number.isFinite(height)))
    throw new Error("isoTank: `height` must be a finite number more than 0");
  const status = given ?? "idle";
  checkPoint("isoTank", "at", at);
  checkStatus("isoTank", "status", status);
  if (label) checkLabel("isoTank", label, "label.");
  const tank: IsoPart = {
    at,
    footprint: [radius * 2, radius * 2],
    height,
    layer: 0,
    depth,
    key,
    render: (ctx) => {
      const { unit, offset, pid } = ctx;
      const meta = STATUS_META[status];
      const color = TONE_VAR[meta.tone];
      const centre: Vec3 = [at[0] + radius, at[1] + radius, at[2]];
      const [cx, by] = project(add(offset, centre), unit);
      const ty = by - height * unit;
      // a circle on the floor projects to an axis-aligned ellipse
      const rx = radius * Math.SQRT2 * ISO_COS * unit,
        ry = radius * Math.SQRT1_2 * unit;
      const edge = (f: number) => ry * Math.sqrt(1 - f * f);
      const body = `M${cx - rx} ${ty}V${by}A${rx} ${ry} 0 0 0 ${cx + rx} ${by}V${ty}Z`;
      const f = 0.25;
      const shade = `M${cx + rx * f} ${ty + edge(f)}V${by + edge(f)}A${rx} ${ry} 0 0 0 ${cx + rx} ${by}V${ty}A${rx} ${ry} 0 0 1 ${cx + rx * f} ${ty + edge(f)}Z`;
      const hoop = (t: number) =>
        h("path", {
          d: `M${cx - rx} ${ty + (by - ty) * t}A${rx} ${ry} 0 0 0 ${cx + rx} ${ty + (by - ty) * t}`,
          fill: "none",
          stroke: INK,
          "stroke-width": 1,
        });
      const v = ratio(level);
      const gx = cx - rx * 0.5,
        g0 = ty + edge(0.5) + Math.min(8, (by - ty) * 0.2),
        g1 = by + edge(0.5) - Math.min(6, (by - ty) * 0.15);
      return h(
        "g",
        null,
        h("path", { d: body, fill: "var(--color-surface)" }),
        status !== "idle" && h("path", { key: "wash", d: body, fill: color, opacity: 0.18 }),
        h("path", { d: shade, fill: `url(#${pid}-hatch-neutral)` }),
        h("path", { d: body, fill: "none", stroke: INK, "stroke-width": 1.25 }),
        hoop(0.33),
        hoop(0.66),
        h("ellipse", { cx, cy: ty, rx, ry, fill: "var(--color-surface)", stroke: INK, "stroke-width": 1.25 }),
        h("ellipse", {
          cx,
          cy: ty,
          rx: rx * 0.3,
          ry: ry * 0.3,
          fill: status === "idle" ? "none" : color,
          stroke: INK,
          "stroke-width": 1,
        }),
        level !== undefined &&
          g1 - g0 >= 4 &&
          h(
            "g",
            { key: "glass" },
            h("rect", {
              x: gx - 3,
              y: g0,
              width: 6,
              height: g1 - g0,
              fill: "var(--color-surface)",
              stroke: INK,
              "stroke-width": 1,
            }),
            h("rect", {
              x: gx - 3,
              y: g1 - (g1 - g0) * v,
              width: 6,
              height: (g1 - g0) * v,
              fill: v >= 0.9 ? "var(--color-signal)" : status === "idle" ? INK : color,
              stroke: INK,
              "stroke-width": 1,
              style: { transition: "y 500ms var(--ease-snap), height 500ms var(--ease-snap)" },
            }),
          ),
      );
    },
  };
  // its label stands in the middle of its lid
  return withLabel(tank, label, [at[0] + radius, at[1] + radius, at[2] + height], status);
}

export interface IsoTowerProps {
  /** Far-bottom corner of the shaft. */
  at?: Vec3;
  /**
   * [width, depth, height to the cab's roof], at least [0.4, 0.4, 0.8]. Default [1.1, 1.1, 2.6]. The cab overhangs the shaft by 0.12 all round;
   * the mast and its lamp stand 0.55 over the roof.
   */
  size?: Vec3;
  /** Rows of windows. Default 4. */
  floors?: number;
  /** Default "idle". Its windows and beacon take the status tone; an idle tower lights no floors. */
  status?: Status;
  /** 0–1. The share of floors that are lit, from the bottom up. */
  load?: number;
  /** Short reference painted on the left wall. Left out where it does not fit, so keep it short. */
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

/** A control tower: the scheduler, the orchestrator, whatever oversees the line. Floors light up with load. */
export function isoTower({
  at = [0, 0, 0],
  size = [1.1, 1.1, 2.6],
  floors = 4,
  status: given,
  load,
  code,
  label,
  depth,
  key,
}: IsoTowerProps = {}): IsoPart {
  const status = given ?? "idle";
  checkPoint("isoTower", "at", at);
  checkStatus("isoTower", "status", status);
  if (label) checkLabel("isoTower", label, "label.");
  const [x, y, z] = at;
  const [w, d, hgt] = size ?? [];
  // room for a shaft under its cab
  if (!(w >= 0.4 && d >= 0.4 && hgt >= 0.8 && [w, d, hgt].every(Number.isFinite)))
    throw new Error("isoTower: `size` must be finite and at least [0.4, 0.4, 0.8]");
  const meta = STATUS_META[status];
  const cab = 0.42,
    shaft = hgt - cab;
  // the cab overhangs the shaft by 0.12 all round: it sorts apart, in its own box, with the mast and lamp on top, so
  // the shaft's box stays the shaft and something passing close by it at the foot is not taken to be under the cab
  const cabPart: IsoPart = {
    at: [x - 0.12, y - 0.12, z + shaft],
    footprint: [w + 0.24, d + 0.24],
    height: cab + 0.7,
    layer: 0,
    depth,
    key: key && `${key}-cab`,
    render: (ctx) => {
      const { unit } = ctx;
      const [ax, ay] = project(add(ctx.offset, [x + w / 2, y + d / 2, z + hgt]), unit);
      return h(
        "g",
        null,
        drawBox(ctx, {
          at: [x - 0.12, y - 0.12, z + shaft],
          size: [w + 0.24, d + 0.24, cab],
          tone: meta.tone,
          top: "paper",
          left: status === "idle" ? "dots" : "tint",
          right: "dense",
        }),
        h("line", { x1: ax, y1: ay, x2: ax, y2: ay - unit * 0.55, stroke: INK, "stroke-width": 1.25 }),
        h("line", {
          x1: ax - 4,
          y1: ay - unit * 0.38,
          x2: ax + 4,
          y2: ay - unit * 0.38,
          stroke: INK,
          "stroke-width": 1.25,
        }),
        drawBeacon(ctx, { at: [x + w / 2, y + d / 2, z + hgt + 0.55], status, height: 0 }),
      );
    },
  };
  const tower: IsoPart = {
    at,
    footprint: [w, d],
    height: shaft,
    layer: 0,
    depth,
    key,
    apart: [cabPart],
    render: (ctx) => {
      const { unit } = ctx;
      const color = TONE_VAR[meta.tone];
      // a short or small tower shows fewer floors, never windows too small to read
      // the first floor starts under the code, when there is one
      const painted = codeText(code, w * unit - 4, shaft * unit);
      const top = Math.max(painted ? 20 : 0, Math.min(24, shaft * unit * 0.25)),
        rows = Math.max(0, Math.min(Math.round(floors), Math.floor((shaft * unit - top - 6) / 6))),
        rowH = rows ? (shaft * unit - top - 6) / rows : 0;
      const litFloors = status === "idle" ? 0 : Math.round(Math.min(1, Math.max(0, load ?? 1)) * rows);
      const windows = (faceW: number) => {
        const cols = Math.max(1, Math.min(Math.max(2, Math.round(faceW / 0.36)), Math.floor((faceW * unit - 12) / 5)));
        const cw = (faceW * unit - 12) / cols;
        const out: VNode[] = [];
        if (cw < 5) return out;
        for (let r = 0; r < rows; r++)
          for (let c = 0; c < cols; c++) {
            const on = rows - 1 - r < litFloors;
            out.push(
              h("rect", {
                x: 6 + c * cw + 1.5,
                y: top + r * rowH,
                width: cw - 3,
                height: rowH * 0.55,
                fill: on ? color : "var(--color-surface)",
                stroke: INK,
                "stroke-width": 1,
              }),
            );
          }
        return out;
      };
      return h(
        "g",
        null,
        drawBox(ctx, {
          at,
          size: [w, d, shaft],
          tone: meta.tone,
          right: "hatch",
          decals: { left: [painted, windows(w)], right: windows(d) },
        }),
      );
    },
  };
  // its label stands on the cab's roof at its right corner, clear of the mast in the middle; chosen, the whole tower
  // is framed, round the cab's overhang, so the cab (drawn after the shaft) covers none of the outline
  return withLabel(tower, label, [x + w - 0.1, y + 0.1, z + hgt], status, [
    [x - 0.12, y - 0.12, z],
    [w + 0.24, d + 0.24, hgt],
  ]);
}
