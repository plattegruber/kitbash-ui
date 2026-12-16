import { STATUS_META, TONE_VAR, type Status, type Tone } from "../status";
import { selectArea, selectButton } from "../ui/selectable";
import { statusGlyph } from "../ui/status-lamp";
import { h, type VInput, type VNode } from "../vnode";
import { add, planeMatrix, project, type IsoPlaneName, type Vec3 } from "./projection";
import { routeMotion, type IsoRouteProps } from "./route";
import type { IsoCtx, IsoPart, IsoSpan } from "./scene";

const INK = "var(--color-ink)";
const part = (at: Vec3, footprint: [number, number], render: IsoPart["render"], extra?: Partial<IsoPart>): IsoPart => ({
  at,
  footprint,
  layer: 0,
  render,
  ...extra,
});

/* ── Box and plane ───────────────────────────────────────────────────────── */

/**
 * How a face is filled.
 * paper = blank · tint = light wash of the tone · solid = full tone ·
 * hatch / dense = shading or "in progress" · cross = scrap · dots = waiting.
 */
export type IsoFill = "paper" | "tint" | "solid" | "hatch" | "dense" | "cross" | "dots";

export interface IsoPlaneProps {
  plane: IsoPlaneName;
  /**
   * World position of the plane's local origin.
   * top: the far corner (min x, min y). left: the top-left corner of a face looking toward +y.
   * right: the top-near corner of a face looking toward +x.
   */
  at: Vec3;
  /** Size in world units: [along, across] for top, [along, down] for left/right. */
  size: [number, number];
  fill?: IsoFill;
  tone?: Tone;
  /** Draw the outline. Default true. */
  outline?: boolean;
  /** Drawn in the plane's flat pixel space: 0,0 is the origin, x runs along the face, y runs across/down. */
  decal?: VInput;
}

/** Draw a single flat face. Anything in `decal` lies on that face. (A drawing helper: returns a VNode, not a part.) */
export function drawPlane(
  ctx: IsoCtx,
  { plane, at, size, fill = "paper", tone = "neutral", outline = true, decal }: IsoPlaneProps,
): VNode {
  const w = size[0] * ctx.unit,
    hgt = size[1] * ctx.unit;
  const color = TONE_VAR[tone];
  const box = { width: w, height: hgt };
  return h(
    "g",
    { transform: planeMatrix(plane, project(add(ctx.offset, at), ctx.unit)) },
    h("rect", { ...box, fill: fill === "solid" ? color : "var(--color-surface)" }),
    fill === "tint" && h("rect", { key: "tint", ...box, fill: color, opacity: 0.18 }),
    fill !== "paper" &&
      fill !== "solid" &&
      fill !== "tint" &&
      h("rect", { key: "tx", ...box, fill: `url(#${ctx.pid}-${fill}-${tone})` }),
    decal ? h("g", { key: "decal" }, decal) : null,
    outline && h("rect", { key: "line", ...box, fill: "none", stroke: INK, "stroke-width": 1.25 }),
  );
}

export interface IsoPolygonProps {
  /** Corners in world space, in drawing order. Use it for faces a box cannot make: slopes, gables, wedges. */
  points: Vec3[];
  fill?: IsoFill;
  tone?: Tone;
}

/** Draw a flat polygon between any world points. Textures on it are not skewed to the face. (A drawing helper.) */
export function drawPolygon(ctx: IsoCtx, { points, fill = "paper", tone = "neutral" }: IsoPolygonProps): VNode {
  const pts = points
    .map((p) =>
      project(add(ctx.offset, p), ctx.unit)
        .map((n) => n.toFixed(1))
        .join(","),
    )
    .join(" ");
  const color = TONE_VAR[tone];
  return h(
    "g",
    null,
    h("polygon", { points: pts, fill: fill === "solid" ? color : "var(--color-surface)" }),
    fill === "tint" && h("polygon", { key: "tint", points: pts, fill: color, opacity: 0.18 }),
    fill !== "paper" &&
      fill !== "solid" &&
      fill !== "tint" &&
      h("polygon", { key: "tx", points: pts, fill: `url(#${ctx.pid}-${fill}-${tone})` }),
    h("polygon", { key: "line", points: pts, fill: "none", stroke: INK, "stroke-width": 1.25 }),
  );
}

export interface IsoBoxProps {
  /** World position of the far-bottom corner (min x, min y, min z). */
  at?: Vec3;
  /** [width along x, depth along y, height along z] in world units. */
  size: Vec3;
  /** Colour role for tinted, solid and textured faces. */
  tone?: Tone;
  /** Face fills. Defaults: light comes from the top-left, so the right face is hatched. */
  top?: IsoFill;
  left?: IsoFill;
  right?: IsoFill;
  /** Extra drawing on a face, in that face's flat pixel space (see IsoPlaneProps.decal). */
  decals?: { top?: VInput; left?: VInput; right?: VInput };
  depth?: number;
  key?: string;
}

/** Draw a box. (A drawing helper for building parts: returns a VNode.) */
export function drawBox(
  ctx: IsoCtx,
  { at = [0, 0, 0], size, tone = "neutral", top = "paper", left = "paper", right = "hatch", decals }: IsoBoxProps,
): VNode {
  const [x, y, z] = at;
  const [w, d, hgt] = size;
  return h(
    "g",
    null,
    hgt > 0 &&
      drawPlane(ctx, { plane: "left", at: [x, y + d, z + hgt], size: [w, hgt], fill: left, tone, decal: decals?.left }),
    hgt > 0 &&
      drawPlane(ctx, {
        plane: "right",
        at: [x + w, y + d, z + hgt],
        size: [d, hgt],
        fill: right,
        tone,
        decal: decals?.right,
      }),
    drawPlane(ctx, { plane: "top", at: [x, y, z + hgt], size: [w, d], fill: top, tone, decal: decals?.top }),
  );
}

/** The basic solid. Everything else in the kit is made of these. */
export function isoBox(props: IsoBoxProps): IsoPart {
  return part(props.at ?? [0, 0, 0], [props.size[0], props.size[1]], (ctx) => drawBox(ctx, props), {
    height: props.size[2],
    depth: props.depth,
    key: props.key,
  });
}

/* ── Floor ───────────────────────────────────────────────────────────────── */

export interface IsoFloorProps {
  at?: Vec3;
  /** [width along x, depth along y] in world units. */
  size: [number, number];
  /** Surface marking. `grid` = one line per world unit, `dots` = one dot per unit. */
  grid?: "grid" | "dots" | "none";
  /** Slab thickness in world units. */
  thickness?: number;
  /** Text painted along the near-left edge, e.g. a line or bay name. */
  title?: string;
}

/** The ground slab. Always drawn first. The grid is the same one you position parts on. */
export function isoFloor({ at = [0, 0, 0], size, grid = "grid", thickness = 0.18, title }: IsoFloorProps): IsoPart {
  const [w, d] = size;
  return part(
    at,
    size,
    (ctx) => {
      const u = ctx.unit;
      const marks: VNode[] = [];
      if (grid === "grid") {
        for (let i = 1; i < w; i++) marks.push(h("line", { x1: i * u, x2: i * u, y1: 0, y2: d * u }));
        for (let j = 1; j < d; j++) marks.push(h("line", { y1: j * u, y2: j * u, x1: 0, x2: w * u }));
      } else if (grid === "dots") {
        for (let i = 1; i < w; i++)
          for (let j = 1; j < d; j++)
            marks.push(h("circle", { cx: i * u, cy: j * u, r: 1, fill: "var(--color-ink-3)", stroke: "none" }));
      }
      return drawBox(ctx, {
        at: [at[0], at[1], at[2] - thickness],
        size: [w, d, thickness],
        left: "dense",
        right: "cross",
        decals: {
          top: h(
            "g",
            { stroke: "var(--color-line)", "stroke-width": 1 },
            marks,
            title && h("text", { x: 10, y: d * u - 10, stroke: "none", class: "label fill-ink-3 text-[11px]" }, title),
          ),
        },
      });
    },
    { layer: -2 },
  );
}

/* ── Crate and stack ─────────────────────────────────────────────────────── */

const CRATE = 0.36;

export interface IsoCrateProps {
  at?: Vec3;
  /** Edge length in world units. Default 0.36. */
  size?: number;
  tone?: Tone;
  /** Fill of the lit faces. `tint` for normal work, `cross` for scrap, `hatch` for in-progress. */
  fill?: IsoFill;
  depth?: number;
  key?: string;
}

const drawCrate = (ctx: IsoCtx, { at = [0, 0, 0], size = CRATE, tone = "signal", fill = "tint" }: IsoCrateProps) =>
  drawBox(ctx, { at, size: [size, size, size], tone, top: fill, left: fill, right: "solid" });

/** One unit of work: a ticket, a PR, a build artifact. */
export function isoCrate(props: IsoCrateProps = {}): IsoPart {
  const s = props.size ?? CRATE;
  return part(props.at ?? [0, 0, 0], [s, s], (ctx) => drawCrate(ctx, props), {
    height: s,
    depth: props.depth,
    key: props.key,
  });
}

export interface IsoStackProps {
  at?: Vec3;
  /** How many crates are waiting. */
  count: number;
  /** Crates drawn before the top layer switches to a dense fill meaning "and more". Default 12. */
  max?: number;
  tone?: Tone;
  depth?: number;
  key?: string;
}

/** A pile of waiting work on a pallet: queue depth you can see from across the room. */
export function isoStack({ at = [0, 0, 0], count, max = 12, tone = "info", depth, key }: IsoStackProps): IsoPart {
  return part(
    at,
    [0.92, 0.92],
    (ctx) => {
      const [x, y, z] = at;
      const gap = 0.06;
      const shown = Math.min(count, max);
      const crates: VNode[] = [];
      for (let i = 0; i < shown; i++) {
        const layer = Math.floor(i / 4),
          slot = i % 4;
        const cx = slot % 2,
          cy = Math.floor(slot / 2);
        crates.push(
          drawCrate(ctx, {
            at: [x + 0.07 + cx * (CRATE + gap), y + 0.07 + cy * (CRATE + gap), z + 0.08 + layer * CRATE],
            tone,
            fill: count > max && i >= shown - 4 ? "dense" : "tint",
          }),
        );
      }
      return h(
        "g",
        null,
        drawBox(ctx, { at, size: [0.92, 0.92, 0.08], right: "solid", left: "dots", top: "dots" }),
        crates,
      );
    },
    { height: 0.08 + Math.ceil(Math.min(Math.max(0, count), max) / 4) * CRATE, depth, key },
  );
}

/* ── Conveyor ────────────────────────────────────────────────────────────── */

export interface IsoConveyorProps {
  /** World position of the belt's far-bottom corner. */
  at?: Vec3;
  /** Axis of travel. */
  axis?: "x" | "y";
  /** Belt length in world units. */
  length: number;
  width?: number;
  height?: number;
  /** Travel toward the origin instead of away from it (−x or −y). */
  reverse?: boolean;
  /** Is work moving? A stopped belt keeps its crates but freezes them. Default true. */
  running?: boolean;
  /** Crates on the belt (work in transit). Default 3. */
  items?: number;
  /** Seconds for a crate to travel the belt. Lower = higher throughput. Default 4. */
  period?: number;
  /** Crate colour role and fill. */
  tone?: Tone;
  crateFill?: IsoFill;
  depth?: number;
  key?: string;
}

/** A belt between two stations. Motion means flow: crates and rollers move only while `running`, at a speed set by `period`. */
export function isoConveyor({
  at = [0, 0, 0],
  axis = "x",
  length,
  width = 0.7,
  height = 0.4,
  reverse,
  running = true,
  items = 3,
  period = 4,
  tone = "signal",
  crateFill = "tint",
  depth,
  key,
}: IsoConveyorProps): IsoPart {
  const alongX = axis === "x";
  const size: Vec3 = alongX ? [length, width, height] : [width, length, height];
  return part(
    at,
    [size[0], size[1]],
    (ctx) => {
      const { unit, offset } = ctx;
      const [x, y, z] = at;
      const travel = length - CRATE - 0.1;
      const step = unit * 0.3;
      const W = size[0] * unit,
        D = size[1] * unit;
      const start: Vec3 = alongX
        ? [x + 0.05, y + (width - CRATE) / 2, z + height]
        : [x + (width - CRATE) / 2, y + 0.05, z + height];
      const end: Vec3 = alongX ? [start[0] + travel, start[1], start[2]] : [start[0], start[1] + travel, start[2]];
      const from = reverse ? end : start;
      const a = project(add(offset, from), unit);
      const b = project(add(offset, reverse ? start : end), unit);
      const dir = reverse ? -1 : 1;
      const play = running ? "running" : "paused";
      const clip = `${ctx.pid}-belt-${add(offset, at).join("_")}-${axis}`.replace(/\./g, "p");

      const rollers: VNode[] = [];
      for (let p = -step; p < length * unit + step; p += step) {
        rollers.push(
          alongX ? h("line", { x1: p, x2: p, y1: 3, y2: D - 3 }) : h("line", { y1: p, y2: p, x1: 3, x2: W - 3 }),
        );
      }
      return h(
        "g",
        null,
        drawBox(ctx, {
          at,
          size,
          left: alongX ? "dots" : "paper",
          right: alongX ? "hatch" : "dots",
          decals: {
            top: [
              h("clipPath", { id: clip }, h("rect", { width: W, height: D })),
              h(
                "g",
                { "clip-path": `url(#${clip})`, stroke: "var(--color-ink-3)", "stroke-width": 1 },
                h(
                  "g",
                  {
                    style: {
                      "--iso-dx": alongX ? `${step * dir}px` : "0px",
                      "--iso-dy": alongX ? "0px" : `${step * dir}px`,
                      animation: `iso-travel ${((period * step) / (travel * unit)).toFixed(3)}s linear infinite`,
                      "animation-play-state": play,
                    },
                  },
                  rollers,
                ),
              ),
            ],
          },
        }),
        Array.from({ length: items }, (_, i) =>
          h(
            "g",
            {
              key: `crate${i}`,
              style: {
                "--iso-dx": `${(b[0] - a[0]).toFixed(1)}px`,
                "--iso-dy": `${(b[1] - a[1]).toFixed(1)}px`,
                animation: `iso-travel ${period}s linear infinite`,
                "animation-delay": `${((-(i + 0.5) / items) * period).toFixed(3)}s`,
                "animation-play-state": play,
              },
            },
            drawCrate(ctx, { at: from, tone, fill: crateFill }),
          ),
        ),
      );
    },
    { height: height + (items > 0 ? CRATE : 0), depth, key },
  );
}

/* ── Beacon, label, pipe ─────────────────────────────────────────────────── */

export interface IsoBeaconProps {
  /** World position of the base of the pole. */
  at: Vec3;
  status: Status;
  /** Pole height in world units. */
  height?: number;
  depth?: number;
  key?: string;
}

/** Draw a signal lamp on a pole. (A drawing helper for building parts: returns a VNode.) */
export function drawBeacon(ctx: IsoCtx, { at, status, height = 0.45 }: IsoBeaconProps): VNode {
  const meta = STATUS_META[status];
  const [bx, by] = project(add(ctx.offset, at), ctx.unit);
  const ty = by - height * ctx.unit;
  const color = TONE_VAR[meta.tone];
  return h(
    "g",
    null,
    h("line", { x1: bx, y1: by, x2: bx, y2: ty, stroke: INK, "stroke-width": 1.25 }),
    meta.active &&
      h("circle", {
        key: "ring",
        cx: bx,
        cy: ty,
        r: 4.5,
        fill: "none",
        stroke: color,
        "stroke-width": 1.5,
        class: "iso-ring",
      }),
    h("circle", {
      key: "lamp",
      cx: bx,
      cy: ty,
      r: 4.5,
      fill: status === "idle" ? "var(--color-surface)" : color,
      stroke: INK,
      "stroke-width": 1.25,
      class: status === "failed" ? "animate-blink" : undefined,
    }),
  );
}

/** A signal lamp on a pole. Pulses while running, blinks when failed, otherwise sits still. */
export function isoBeacon(props: IsoBeaconProps): IsoPart {
  return part(props.at, [0, 0], (ctx) => drawBeacon(ctx, props), {
    height: (props.height ?? 0.45) + 0.15,
    depth: props.depth,
    key: props.key,
  });
}

export interface IsoLabelProps {
  /** World point the label refers to. */
  at: Vec3;
  title: string;
  /** Second line in mono: a count, a rate, a duration. */
  detail?: string;
  /** Adds the status glyph and colour. */
  status?: Status;
  /** Leader line length in px. */
  rise?: number;
  /** Which side of the leader the flag sits on. */
  side?: "left" | "right";
  /** Id this label selects: it becomes the button for it, named with its title, status and detail (see `attachSelect`). */
  select?: string;
  /** Raised on a hard shadow, with a heavier border: the chosen one. */
  selected?: boolean;
  key?: string;
}

/** A callout. Labels are drawn flat, facing the reader, above everything else: the drawing is isometric, the words never are. */
export function isoLabel({
  at,
  title,
  detail,
  status,
  rise = 26,
  side = "right",
  select,
  selected,
  key,
}: IsoLabelProps): IsoPart {
  const glyph = status ? 14 : 0;
  const w = Math.max(title.length * 6.9, (detail?.length ?? 0) * 6.1) + 14 + glyph;
  const hgt = detail ? 31 : 19;
  const said = status && STATUS_META[status].label.toLowerCase();
  const name = [title, said, detail && detail.toLowerCase() !== said ? detail : undefined].filter(Boolean).join(", ");
  // the focus ring and the shadow reach this far past the box
  const reach = select !== undefined || selected ? 3 : 0;
  /** Where the label's point and box are on screen: a fixed size in pixels, whatever the unit. */
  const place = (ctx: IsoCtx) => {
    const [ax, ay] = project(add(ctx.offset, at), ctx.unit);
    return { ax, ay, bx: side === "right" ? ax : ax - w, by: ay - rise - hgt };
  };
  return part(
    at,
    [0, 0],
    (ctx) => {
      const { ax, ay, bx, by } = place(ctx);
      const tone: Tone = status ? STATUS_META[status].tone : "neutral";
      // a label to press: its words are part of the button's name, so they are not read twice
      const shown = select !== undefined ? "true" : undefined;
      return h(
        "g",
        null,
        h("line", { key: "leader", x1: ax, y1: ay, x2: ax, y2: ay - rise, stroke: INK, "stroke-width": 1 }),
        h("circle", { key: "point", cx: ax, cy: ay, r: 2, fill: INK }),
        selected && h("rect", { key: "shadow", x: bx + 2, y: by + 2, width: w, height: hgt, fill: INK }),
        h("rect", {
          key: "box",
          x: bx,
          y: by,
          width: w,
          height: hgt,
          fill: "var(--color-surface)",
          stroke: INK,
          "stroke-width": selected ? 2 : 1,
        }),
        h("rect", {
          key: "bar",
          x: side === "right" ? bx : bx + w - 3,
          y: by,
          width: 3,
          height: hgt,
          fill: TONE_VAR[tone],
        }),
        status &&
          h(
            "g",
            {
              key: "glyph",
              transform: `translate(${bx + 9} ${by + 4.5}) scale(0.85)`,
              "aria-hidden": shown,
              style: { color: TONE_VAR[tone] },
            },
            statusGlyph(status),
          ),
        h(
          "text",
          { key: "title", x: bx + 9 + glyph, y: by + 13, "aria-hidden": shown, class: "label fill-ink text-[11px]" },
          title,
        ),
        detail &&
          h(
            "text",
            { key: "detail", x: bx + 9 + glyph, y: by + 25, "aria-hidden": shown, class: "num fill-ink-2 text-[10px]" },
            detail,
          ),
        select !== undefined &&
          h("g", { key: "press", ...selectButton(select, name, selected) }, selectArea(bx, by, w, hgt)),
      );
    },
    {
      layer: 1,
      key,
      screen: (ctx) => {
        const { ay, bx, by } = place(ctx);
        return [bx - reach, by - reach, bx + w + reach, ay + 2];
      },
    },
  );
}

export interface IsoPipeProps {
  /** World points the line passes through, in order of flow. At least two. */
  points: [Vec3, Vec3, ...Vec3[]];
  tone?: Tone;
  /** Animate dashes along the line in the direction of flow. */
  flow?: boolean;
  /** Dashed even when not flowing (a planned or inactive route). */
  dashed?: boolean;
  key?: string;
}

/** A line on the ground between things: a rework loop, a data feed, a dependency. Ends in an arrowhead. */
export function isoPipe({ points, tone = "neutral", flow, dashed, key }: IsoPipeProps): IsoPart {
  if (points.length < 2) throw new Error("isoPipe: `points` needs at least two points");
  return part(
    points[0],
    [0, 0],
    (ctx) => {
      const pts = points.map((p) => project(add(ctx.offset, p), ctx.unit));
      const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
      const [ex, ey] = pts[pts.length - 1];
      const [px, py] = pts[pts.length - 2] ?? pts[0];
      const color = TONE_VAR[tone];
      return h(
        "g",
        null,
        h("path", {
          d,
          fill: "none",
          stroke: color,
          "stroke-width": 1.5,
          "stroke-dasharray": flow || dashed ? "5 3" : undefined,
          style: flow ? { animation: "iso-flow 0.8s linear infinite" } : undefined,
        }),
        h("path", {
          d: "M0 0-7-3.5V3.5Z",
          fill: color,
          transform: `translate(${ex.toFixed(1)} ${ey.toFixed(1)}) rotate(${((Math.atan2(ey - py, ex - px) * 180) / Math.PI).toFixed(1)})`,
        }),
      );
    },
    { layer: -1, key },
  );
}

/* ── Agent ───────────────────────────────────────────────────────────────── */

export interface IsoAgentProps extends Partial<Omit<IsoRouteProps, "status">> {
  /** Far corner of where it stands. With a `route`, it walks that instead and `at` is not used. */
  at?: Vec3;
  status?: Status;
  depth?: number;
  key?: string;
}

const AGENT = 0.38;

/** One drawing of an agent with its far corner at `at`. */
function drawAgent(ctx: IsoCtx, at: Vec3, status: Status): VNode {
  const { unit, offset } = ctx;
  const s = AGENT;
  const meta = STATUS_META[status];
  const [x, y, z] = at;
  const lift = meta.active ? 0.2 : 0;
  const [gx, gy] = project(add(offset, [x + s / 2, y + s / 2, z]), unit);
  const [tx, ty] = project(add(offset, [x + s / 2, y + s / 2, z + lift + s]), unit);
  const eye = unit * s;
  return h(
    "g",
    null,
    h("ellipse", { cx: gx, cy: gy, rx: unit * 0.26, ry: unit * 0.13, fill: INK, opacity: 0.16 }),
    h(
      "g",
      { style: meta.active ? { animation: "iso-hover 1.6s ease-in-out infinite" } : undefined },
      drawBox(ctx, {
        at: [x, y, z + lift],
        size: [s, s, s],
        tone: meta.tone,
        top: status === "idle" ? "paper" : "solid",
        right: "dense",
        decals: {
          left: [
            h("rect", { x: eye * 0.2, y: eye * 0.3, width: eye * 0.18, height: eye * 0.22, fill: INK }),
            h("rect", { x: eye * 0.6, y: eye * 0.3, width: eye * 0.18, height: eye * 0.22, fill: INK }),
          ],
        },
      }),
      h("line", { x1: tx, y1: ty, x2: tx, y2: ty - 6, stroke: INK, "stroke-width": 1.25 }),
      h("circle", { cx: tx, cy: ty - 7, r: 1.8, fill: TONE_VAR[meta.tone], stroke: INK, "stroke-width": 1 }),
    ),
  );
}

/**
 * A worker on the floor: a small hovering unit. It bobs while it is working and sits down when it is not. Give it a
 * `route` and it walks between places (from station to station, to a rack and back) while it is running; it passes
 * behind and in front of things as a rover does.
 */
export function isoAgent({ at = [0, 0, 0], status = "running", depth, key, ...walk }: IsoAgentProps = {}): IsoPart {
  const s = AGENT;
  const height = s + 0.2 + 0.3; // hovering, with its antenna
  if (!walk.route) return part(at, [s, s], (ctx) => drawAgent(ctx, at, status), { height, depth, key });
  // walking: drawn around its centre, which the route moves
  const motion = routeMotion({ ...walk, route: walk.route, status }, "isoAgent");
  const centred: Vec3 = [-s / 2, -s / 2, 0];
  const here = motion.point(motion.still).p;
  const copy = (show: IsoSpan[] | null, copyKey: string | undefined): IsoPart =>
    part(
      [here[0] - s / 2, here[1] - s / 2, here[2]],
      [s, s],
      (ctx) => motion.carrier(ctx, show, [drawAgent({ ...ctx, offset: [0, 0, 0] }, centred, status)]),
      { height, depth, key: copyKey },
    );
  if (depth !== undefined) return copy(null, key);
  return {
    ...copy(null, key),
    travel: {
      pose: (f) => {
        const p = motion.point(f).p;
        return { at: [p[0] - s / 2, p[1] - s / 2, p[2]], size: [s, s, height] };
      },
      copy: (show, _look, copyKey) => copy(show, copyKey),
    },
  };
}

/* ── Station ─────────────────────────────────────────────────────────────── */

export interface IsoStationProps {
  at?: Vec3;
  /** [width, depth, height]. Default [2, 2, 1.3]. */
  size?: Vec3;
  /**
   * machine = general processing (build, test, review).
   * press = a forming step with a moving head (compile, package, deploy).
   * dock = a low pad where work enters or leaves (intake, release).
   */
  variant?: "machine" | "press" | "dock";
  status?: Status;
  /** 0–1 utilisation, drawn as a gauge on the right face (machine only). */
  load?: number;
  /** Short reference painted on the left face, e.g. "B-02". */
  code?: string;
  depth?: number;
  key?: string;
}

/**
 * A place where work is done. State is encoded three ways at once (colour wash, beacon and motion),
 * and only a running station moves.
 */
export function isoStation({
  at = [0, 0, 0],
  size = [2, 2, 1.3],
  variant = "machine",
  status = "idle",
  load,
  code,
  depth,
  key,
}: IsoStationProps = {}): IsoPart {
  return part(
    at,
    [size[0], size[1]],
    (ctx) => {
      const { unit } = ctx;
      const [x, y, z] = at;
      const [w, d, hgt] = size;
      const meta = STATUS_META[status];
      const tone = meta.tone;
      const wash = status === "idle" ? "paper" : "tint";
      const color = TONE_VAR[tone];
      const codeDecal = code ? h("text", { x: 8, y: 16, class: "num fill-ink text-[11px] font-medium" }, code) : null;

      if (variant === "dock") {
        const cx = (w * unit) / 2,
          cy = (d * unit) / 2;
        return h(
          "g",
          null,
          drawBox(ctx, {
            at,
            size: [w, d, 0.22],
            tone,
            top: status === "idle" ? "dots" : "tint",
            right: "solid",
            left: "hatch",
            decals: {
              top: h(
                "g",
                { fill: "none", stroke: status === "idle" ? "var(--color-ink-3)" : color, "stroke-width": 2 },
                [-10, 0, 10].map((o) => h("path", { d: `M${cx + o - 5} ${cy - 9}l8 9-8 9` })),
              ),
            },
          }),
          drawBeacon(ctx, { at: [x + w - 0.15, y + 0.15, z + 0.22], status }),
        );
      }

      if (variant === "press") {
        const baseH = hgt * 0.3,
          headH = hgt * 0.26;
        const post = (px: number) =>
          drawBox(ctx, { at: [px, y + d / 2 - 0.1, z + baseH], size: [0.2, 0.2, hgt - baseH], right: "dense" });
        return h(
          "g",
          null,
          drawBox(ctx, {
            at,
            size: [w, d, baseH],
            tone,
            left: wash,
            right: "hatch",
            top: "dots",
            decals: { left: codeDecal },
          }),
          post(x + 0.1),
          h(
            "g",
            {
              style: meta.active
                ? {
                    animation: "iso-press 1.4s cubic-bezier(.7,0,.3,1) infinite",
                    "--iso-stroke": `${(hgt * 0.3 * unit).toFixed(1)}px`,
                  }
                : undefined,
            },
            drawBox(ctx, {
              at: [x + 0.4, y + 0.35, z + hgt - headH - 0.1],
              size: [w - 0.8, d - 0.7, headH],
              tone,
              top: status === "idle" ? "paper" : "solid",
              left: wash,
              right: "dense",
            }),
          ),
          post(x + w - 0.3),
          drawBox(ctx, { at: [x, y + d / 2 - 0.18, z + hgt], size: [w, 0.36, 0.16], right: "solid" }),
          drawBeacon(ctx, { at: [x + w - 0.2, y + d / 2, z + hgt + 0.16], status }),
        );
      }

      const baseH = hgt * 0.62,
        capH = hgt - baseH,
        inset = 0.3;
      const faceD = d * unit;
      const v = Math.min(1, Math.max(0, load ?? 0));
      return h(
        "g",
        null,
        drawBox(ctx, {
          at,
          size: [w, d, baseH],
          tone,
          left: wash,
          right: "hatch",
          decals: {
            left: [
              codeDecal,
              h(
                "g",
                { stroke: INK, "stroke-width": 1.25 },
                [0, 1, 2].map((i) =>
                  h("line", {
                    x1: w * unit - 26,
                    x2: w * unit - 8,
                    y1: baseH * unit - 8 - i * 5,
                    y2: baseH * unit - 8 - i * 5,
                  }),
                ),
              ),
            ],
            right:
              load !== undefined &&
              h(
                "g",
                null,
                h("rect", {
                  x: 7,
                  y: 7,
                  width: faceD - 14,
                  height: 7,
                  fill: "var(--color-surface)",
                  stroke: INK,
                  "stroke-width": 1,
                }),
                h("rect", {
                  x: 7,
                  y: 7,
                  width: (faceD - 14) * v,
                  height: 7,
                  fill: v >= 0.9 ? "var(--color-signal)" : INK,
                  style: { transition: "width 500ms var(--ease-snap)" },
                }),
              ),
          },
        }),
        drawBox(ctx, {
          at: [x + inset, y + inset, z + baseH],
          size: [w - inset * 2, d - inset * 2, capH],
          tone,
          top: status === "running" ? "hatch" : status === "failed" ? "cross" : status === "idle" ? "paper" : "tint",
          left: "paper",
          right: "dense",
        }),
        drawBeacon(ctx, { at: [x + w - 0.15, y + 0.15, z + baseH], status }),
      );
    },
    {
      // with the beacon on top
      height:
        variant === "dock"
          ? 0.22 + 0.6
          : variant === "press"
            ? size[2] + 0.16 + 0.6
            : Math.max(size[2], size[2] * 0.62 + 0.6),
      depth,
      key,
    },
  );
}
