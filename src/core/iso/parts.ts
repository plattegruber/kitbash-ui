import { STATUS_META, TONE_VAR, type Status, type Tone } from "../status";
import { selectArea, selectButton } from "../ui/selectable";
import { statusGlyph } from "../ui/status-lamp";
import { h, type VInput, type VNode } from "../vnode";
import { add } from "./iso-math";
import { planeMatrix, project, type IsoPlaneName, type Vec3 } from "./projection";
import {
  BEACON_POLE,
  beaconRadius,
  checkAxis,
  checkFill,
  checkLabel,
  checkNumber,
  checkNumbers,
  checkPoint,
  checkStatus,
  checkText,
  checkTone,
  checkWord,
  groundAreas,
  groundRound,
  LABEL_STEP_UP,
  moverTarget,
  routeTrack,
} from "./iso-internal";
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
 * paper = blank · tint = light wash of the tone · solid = full tone (for neutral, a face in shade: dark in both themes) ·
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

/**
 * A solid face's colour: its tone's, or for `neutral` a face in shade, which is ink on paper and stays dark in the dark
 * theme (where ink is the lightest colour, and an idle face would outshine a running one).
 */
const solidFill = (tone: Tone) => (tone === "neutral" ? "var(--color-shade)" : TONE_VAR[tone]);

/**
 * Draw a single flat face. Anything in `decal` lies on that face. (A drawing helper: returns a VNode, not a part.)
 * Points are in the part's own space: it adds `ctx.offset`.
 */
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
    h("rect", { ...box, fill: fill === "solid" ? solidFill(tone) : "var(--color-surface)" }),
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

/**
 * Draw a flat polygon between any world points. Textures on it are not skewed to the face. (A drawing helper.)
 * Points are in the part's own space: it adds `ctx.offset`.
 */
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
    h("polygon", { points: pts, fill: fill === "solid" ? solidFill(tone) : "var(--color-surface)" }),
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
  /** Colour role for tinted, solid and textured faces: neutral, signal, info, ok, warn or fail. */
  tone?: Tone;
  /** Fill of the top face. Default paper. Light comes from the top-left, so by default only the right face is hatched. */
  top?: IsoFill;
  /** Fill of the face toward the lower left (the side along x). Default paper. */
  left?: IsoFill;
  /** Fill of the face toward the lower right (the side along y), in shade. Default hatch. */
  right?: IsoFill;
  /** Extra drawing on a face, in that face's flat pixel space (see IsoPlaneProps.decal). */
  decals?: { top?: VInput; left?: VInput; right?: VInput };
  /**
   * Fix the draw order by hand: a number compared with the middle (x + y + z) of every other object's box, higher
   * drawn in front. Leave it out and the scene sorts by boxes, which is right unless parts intersect.
   */
  depth?: number;
  key?: string;
}

/** Draw a box. (A drawing helper for building parts: returns a VNode.) `at` is in the part's own space: it adds `ctx.offset`. */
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

/** Throw unless a box's `at`, `tone` and faces can be drawn: isoBox's, and a floor's. */
function checkBox(name: string, { at, tone, top, left, right }: Omit<IsoBoxProps, "size">) {
  if (at !== undefined) checkPoint(name, "at", at);
  if (tone !== undefined) checkTone(name, "tone", tone);
  for (const [face, fill] of [
    ["top", top],
    ["left", left],
    ["right", right],
  ] as const)
    if (fill !== undefined) checkFill(name, face, fill);
}

/** The basic solid. Everything else in the kit is made of these. */
export function isoBox(props: IsoBoxProps): IsoPart {
  if (!(props.size?.length === 3 && Array.from(props.size).every((v) => v >= 0 && Number.isFinite(v))))
    throw new Error("isoBox: `size` must be three finite numbers, none less than 0");
  checkBox("isoBox", props);
  return part(props.at ?? [0, 0, 0], [props.size[0], props.size[1]], (ctx) => drawBox(ctx, props), {
    height: props.size[2],
    depth: props.depth,
    key: props.key,
  });
}

/* ── Floor ───────────────────────────────────────────────────────────────── */

/**
 * How wide the label type runs, in hundredths of an em with its 0.08em tracking, at most: IBM Plex Sans Condensed
 * 600, measured in a browser. A to Z one by one, then the rest by group (the first that holds a sign counts). A sign
 * beyond them may come from another font (a CJK sign runs to 1.08 em with the tracking, an emoji to 1.33), so it counts
 * 1.4 em; an accented Latin-1 capital (É, Ñ) runs as wide as its letter.
 */
const LABEL_CAPS = [
  70, 69, 67, 71, 63, 61, 73, 74, 47, 58, 70, 56, 82, 74, 73, 67, 73, 69, 63, 62, 71, 67, 95, 68, 65, 63,
];
const LABEL_REST: [RegExp, number][] = [
  [/ /, 30],
  [/[!'(),.:;[\]{}|·]/, 43],
  [/[%@]/, 95],
  [/—/, 79],
  [/[#&]/, 73],
  [/[!-~–]/, 63],
];

/** How wide `text` set in the label type at `px` runs, at most. It is set in capitals, as the type shows it. */
export function labelWidth(text: string, px: number): number {
  let em = 0;
  for (const c of text.toUpperCase()) {
    const l = c <= "\u00ff" ? c.normalize("NFD")[0] : c;
    const cap = l.charCodeAt(0) - 65;
    em += cap >= 0 && cap < 26 ? LABEL_CAPS[cap] : (LABEL_REST.find(([re]) => re.test(l))?.[1] ?? 140);
  }
  return (em / 100) * px;
}

/**
 * How wide the detail's mono type runs, in hundredths of an em with its tracking, at most, measured in Chromium,
 * Firefox and WebKit. Plex Mono, and the monospace face that stands in for its Latin-only files (Greek, Cyrillic), run
 * 0.59; Hebrew and Arabic come from another font and run to 0.7; a CJK, Hangul or full-width sign to 1.02; a circled
 * one (①) to 1.38; an emoji to 1.24, and a flag's two signs as one. A sign of any other script may come from any
 * font (Malayalam runs to 1.09), so it counts 1.1 em. Each range is [first, last, width]; the first that holds a
 * sign counts.
 */
const MONO_RANGES: [number, number, number][] = [
  [0x0000, 0x058f, 61],
  [0x0590, 0x08ff, 75],
  [0x1100, 0x115f, 105],
  [0x1e00, 0x1fff, 61],
  [0x2460, 0x24ff, 140],
  [0x2000, 0x2bff, 61],
  [0x2e80, 0xa4cf, 105],
  [0xa960, 0xa97f, 105],
  [0xac00, 0xd7a3, 105],
  [0xf900, 0xfaff, 105],
  [0xfe30, 0xfe4f, 105],
  [0xff00, 0xff60, 105],
  [0xffe0, 0xffe6, 105],
  [0x20000, 0x3fffd, 105],
];
/** A sign that draws on the one before it (a mark, a variation selector, a skin tone) or not at all. */
const MONO_ZERO = /[\p{Mn}\p{Me}\p{Cf}\u{1f3fb}-\u{1f3ff}]/u;
const EMOJI = /\p{Emoji_Presentation}/u;

/** How wide `detail` set in the label's mono detail type at `px` runs, at most, sign by sign as `labelWidth` counts. */
function detailWidth(detail: string, px: number): number {
  const signs = [...detail];
  let em = 0;
  for (let i = 0; i < signs.length; i++) {
    const c = signs[i];
    // what a zero-width joiner joins draws as one sign with what comes before it
    if (c === "\u200d") i++;
    else if (MONO_ZERO.test(c)) continue;
    else {
      const n = c.codePointAt(0)!;
      // a flag is two regional signs; a sign that asks for its emoji face (U+FE0F after it) is one, as a keycap is
      if (n >= 0x1f1e6 && n <= 0x1f1ff) em += 65;
      else if (EMOJI.test(c) || signs[i + 1] === "\ufe0f") em += 130;
      else em += MONO_RANGES.find(([a, b]) => n >= a && n <= b)?.[2] ?? 110;
    }
  }
  return (em / 100) * px;
}

/**
 * Whether a title in `px` label type painted along a near-left edge `edge` px long, `inset` px in from its start and
 * its side, fits. A title that does not fit is left out, as a station's code is.
 */
function fitsEdge(title: string | undefined, px: number, inset: number, edge: number, side: number): boolean {
  return !!title && inset + labelWidth(title, px) <= edge - 4 && side >= inset + 10;
}

export interface IsoFloorProps {
  at?: Vec3;
  /** [width along x, depth along y] in world units. */
  size: [number, number];
  /** Surface marking. `grid` = one line per world unit, `dots` = one dot per unit. */
  grid?: "grid" | "dots" | "none";
  /** Slab thickness in world units. */
  thickness?: number;
  /** Text painted along the near-left edge, e.g. a line or bay name. Left out where it does not fit along it. */
  title?: string;
}

/** The ground slab. Always drawn first. The grid is the same one you position parts on. */
export function isoFloor({ at = [0, 0, 0], size, grid = "grid", thickness = 0.18, title }: IsoFloorProps): IsoPart {
  checkPoint("isoFloor", "at", at);
  // a finite size: one grid line per unit of an infinite one would never end
  checkNumbers("isoFloor", "size", size, 2, { min: 0, names: "[w, d]" });
  checkNumber("isoFloor", "thickness", thickness, 0);
  checkWord("isoFloor", "grid", grid, ["grid", "dots", "none"]);
  if (title !== undefined) checkText("isoFloor", "title", title);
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
            fitsEdge(title, 11, 10, w * u, d * u) &&
              h("text", { x: 10, y: d * u - 10, stroke: "none", class: "label fill-ink-3 text-[11px]" }, title),
          ),
        },
      });
    },
    {
      layer: -2,
      // the slab hangs below the ground the scene frames: tell it how far, so its near edge is not cut off
      screen: (ctx) => {
        const o = add(ctx.offset, at);
        const corners = [0, w].flatMap((dx) =>
          [0, d].map((dy) => project([o[0] + dx, o[1] + dy, o[2] - thickness], ctx.unit)),
        );
        const xs = corners.map((c) => c[0]),
          ys = corners.map((c) => c[1]);
        return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      },
    },
  );
}

/* ── Zone ────────────────────────────────────────────────────────────────── */

export interface IsoZoneProps {
  /** Far corner, on the floor. */
  at?: Vec3;
  /** [width along x, depth along y]. */
  size: [number, number];
  /**
   * What the area is for, by its texture. dots = a place where work waits (staging, a buffer). hatch = work in
   * progress, provisional (a trial line). cross = scrap, quarantine, keep out. Default dots.
   */
  fill?: "dots" | "hatch" | "cross";
  tone?: Tone;
  /**
   * Painted along its near-left edge, like a floor stencil, and left out where it does not fit along it. Decoration:
   * say anything essential in a label.
   */
  title?: string;
  key?: string;
}

/** A painted area of floor: a dashed border and a texture that says what the area is for. Drawn under everything but the floor. */
export function isoZone({ at = [0, 0, 0], size, fill = "dots", tone = "neutral", title, key }: IsoZoneProps): IsoPart {
  const [w, d] = size ?? [];
  if (!(w > 0 && d > 0 && Number.isFinite(w) && Number.isFinite(d)))
    throw new Error("isoZone: `size` must be two finite numbers more than 0 [w, d]");
  checkPoint("isoZone", "at", at);
  checkWord("isoZone", "fill", fill, ["dots", "hatch", "cross"]);
  checkTone("isoZone", "tone", tone);
  if (title !== undefined) checkText("isoZone", "title", title);
  return part(
    at,
    size,
    (ctx) => {
      const u = ctx.unit;
      const color = TONE_VAR[tone];
      return drawPlane(ctx, {
        plane: "top",
        at,
        size,
        outline: false,
        fill: "paper",
        decal: [
          h("rect", { key: "wash", width: w * u, height: d * u, fill: color, opacity: tone === "neutral" ? 0 : 0.08 }),
          h("rect", { key: "tx", width: w * u, height: d * u, fill: `url(#${ctx.pid}-${fill}-${tone})`, opacity: 0.8 }),
          h("rect", {
            key: "edge",
            x: 1,
            y: 1,
            width: w * u - 2,
            height: d * u - 2,
            fill: "none",
            stroke: color,
            "stroke-width": 2,
            "stroke-dasharray": "6 4",
          }),
          fitsEdge(title, 10, 8, w * u, d * u) &&
            h(
              "text",
              {
                key: "title",
                x: 8,
                y: d * u - 8,
                stroke: "var(--color-surface)",
                "stroke-width": 3,
                "paint-order": "stroke",
                class: "label fill-ink-2 text-[10px]",
              },
              title,
            ),
        ],
      });
    },
    { layer: -1.5, key },
  );
}

/* ── Crate and stack ─────────────────────────────────────────────────────── */

const CRATE = 0.36;
/** How far inside each end of a belt its crates' middles stop and start: a crate stands just on it. */
const END = CRATE / 2 + 0.02;

export interface IsoCrateProps {
  at?: Vec3;
  /** Edge length in world units, more than 0. Default 0.36. */
  size?: number;
  tone?: Tone;
  /** Fill of the lit faces. `tint` for normal work, `cross` for scrap, `hatch` for in-progress. */
  fill?: IsoFill;
  /**
   * Fix the draw order by hand: a number compared with the middle (x + y + z) of every other object's box, higher
   * drawn in front. Leave it out and the scene sorts by boxes, which is right unless parts intersect.
   */
  depth?: number;
  key?: string;
}

const drawCrate = (ctx: IsoCtx, { at = [0, 0, 0], size = CRATE, tone = "signal", fill = "tint" }: IsoCrateProps) =>
  drawBox(ctx, { at, size: [size, size, size], tone, top: fill, left: fill, right: "solid" });

/** One unit of work: a ticket, a PR, a build artifact. */
export function isoCrate(props: IsoCrateProps = {}): IsoPart {
  const s = props.size ?? CRATE;
  if (!(s > 0 && Number.isFinite(s))) throw new Error("isoCrate: `size` must be a finite number more than 0");
  if (props.at !== undefined) checkPoint("isoCrate", "at", props.at);
  if (props.tone !== undefined) checkTone("isoCrate", "tone", props.tone);
  if (props.fill !== undefined) checkFill("isoCrate", "fill", props.fill);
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
  /**
   * Fix the draw order by hand: a number compared with the middle (x + y + z) of every other object's box, higher
   * drawn in front. Leave it out and the scene sorts by boxes, which is right unless parts intersect.
   */
  depth?: number;
  key?: string;
}

/** A pile of waiting work on a pallet: queue depth you can see from across the room. */
export function isoStack({ at = [0, 0, 0], count, max = 12, tone = "info", depth, key }: IsoStackProps): IsoPart {
  checkPoint("isoStack", "at", at);
  // a count draws that many crates, up to `max`, as it always has: one that is not a number draws none (as a rack's
  // does), an Infinity draws `max` (and says there is more). Only both infinite cannot be drawn: one crate after another
  if (count === Infinity && max === Infinity)
    throw new Error("isoStack: `count` must be finite where `max` is Infinity (got Infinity)");
  checkTone("isoStack", "tone", tone);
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
  /** World position of the belt's far-bottom corner. Its z lifts the belt off the floor, for one others pass under. */
  at?: Vec3;
  /** The line the belt runs along, as a crane's or a rack's `axis` (a mast's `facing` is where its dish points). Default "x". */
  axis?: "x" | "y";
  /** Belt length in world units. */
  length: number;
  /** Across the belt. Default 0.7. */
  width?: number;
  /**
   * The belt's thickness: its top, where crates ride, is this far over `at`'s z (put an arm's `pick` or a lane's `at`
   * there). It is solid down to that z, so raise a belt with `at`'s z (or the z of `points`), not with this. Default 0.4.
   */
  height?: number;
  /** Travel toward the origin instead of away from it (−x or −y). */
  reverse?: boolean;
  /**
   * Default "running". Its crates and rollers move only while the status is active (running); any other status stops
   * the belt, which keeps its crates where they are.
   */
  status?: Status;
  /**
   * Crates on the belt (work in transit). Default 3. A belt carries at most as many as fit about two crate lengths
   * apart, so they never overlap.
   */
  items?: number;
  /** Seconds for a crate to travel the belt. Lower = higher throughput. Default 4. */
  period?: number;
  /** Colour role of its crates. Default signal. */
  tone?: Tone;
  /** Fill of its crates' lit faces (see `IsoCrateProps.fill`). Default tint. */
  crateFill?: IsoFill;
  /**
   * Fix the draw order by hand: a number compared with the middle (x + y + z) of every other object's box, higher
   * drawn in front. Leave it out and the scene sorts by boxes, which is right unless parts intersect.
   */
  depth?: number;
  key?: string;
}

export interface IsoConveyorPathProps extends Omit<
  IsoConveyorProps,
  "at" | "axis" | "length" | "reverse" | "depth" | "items" | "period"
> {
  /**
   * Crates riding the path, from just inside its start to just inside its end, at least 0.75 apart so they never
   * cover each other: more than fit are left out. Default: one per 1.3 world units of it.
   */
  items?: number;
  /** Seconds for a crate to ride the whole path. Default 1.1 per world unit of it, at least 2. */
  period?: number;
  /**
   * The belt's centre line, in order of travel: each leg runs along x or along y, and the belt turns on a turntable at
   * each corner. Crates ride the whole path and go round the corners. All on one level: their z is the belt's
   * underside, 0 on the floor, higher for a belt others pass under.
   */
  points: [Vec3, Vec3, ...Vec3[]];
}

/**
 * A belt between two stations. Motion means flow: crates and rollers move only while its `status` is running, at a
 * speed set by `period`. Give `points` instead of `at`, `axis` and `length` for a belt that turns corners: you get its
 * legs, its turntables and its crates as separate parts, so whatever stands in the bend sorts correctly. Lifted off
 * the floor (`at` or `points` above z 0), it stands on a pair of stilts under each end and evenly between, no more
 * than 2 apart, each sorted on its own: route a cart under it between them.
 */
export function isoConveyor(props: IsoConveyorPathProps): IsoPart[];
export function isoConveyor(props: IsoConveyorProps): IsoPart;
export function isoConveyor(props: IsoConveyorProps | IsoConveyorPathProps): IsoPart | IsoPart[] {
  return "points" in props ? conveyorPath(props) : straightConveyor(props);
}

/** A path with `d` cut off each end, along its legs; null when it is not longer than 2 × `d`. */
function trimEnds(points: Vec3[], d: number): [Vec3, ...Vec3[]] | null {
  const cut = (pts: Vec3[]): Vec3[] | null => {
    let left = d;
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      if (len > left + 1e-9) {
        const t = left / len;
        return [[a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], ...pts.slice(i + 1)];
      }
      left -= len;
    }
    return null;
  };
  const total = points
    .slice(1)
    .reduce((s, b, i) => s + Math.hypot(...([0, 1, 2].map((k) => b[k] - points[i][k]) as Vec3)), 0);
  if (total <= 2 * d + 1e-9) return null;
  const front = cut(points);
  const both = front && cut([...front].reverse());
  return both ? ([...both].reverse() as [Vec3, ...Vec3[]]) : null;
}

function conveyorPath({
  points,
  width = 0.7,
  height = 0.4,
  status = "running",
  items,
  period,
  tone = "signal",
  crateFill = "tint",
  key,
}: IsoConveyorPathProps): IsoPart[] {
  if (!Array.isArray(points) || points.length < 2) throw new Error("isoConveyor: `points` needs at least two points");
  // by index: a hole in the list is a point missing
  for (let i = 0; i < points.length; i++) checkPoint("isoConveyor", `points[${i}]`, points[i]);
  checkBelt({ width, height, status, tone, crateFill });
  if (period !== undefined) checkNumber("isoConveyor", "period", period, 0, true, " of seconds");
  const running = STATUS_META[status].active;
  const legs = points.slice(1).map((b, i) => {
    const a = points[i];
    const dx = b[0] - a[0],
      dy = b[1] - a[1];
    if (Math.abs(dx) > 1e-9 === Math.abs(dy) > 1e-9 || Math.abs(b[2] - a[2]) > 1e-9)
      throw new Error(
        `isoConveyor: each leg of \`points\` must run along x or along y on one level (leg ${i + 1} does not)`,
      );
    return { a, b, axis: Math.abs(dx) > 1e-9 ? ("x" as const) : ("y" as const), reverse: dx + dy < 0 };
  });
  const half = width / 2;
  const total = legs.reduce((sum, l) => sum + Math.abs(l.b[0] - l.a[0]) + Math.abs(l.b[1] - l.a[1]), 0);
  const seconds = period ?? Math.max(2, total * 1.1);
  if (!(seconds > 0)) throw new Error("isoConveyor: `period` must be more than 0");
  // the crates, each riding the centre line round the corners, from just inside the belt's start to just inside its
  // end: on the belt all the way, as on a straight one
  const centre = points.map((p): Vec3 => [p[0], p[1], p[2] + height]);
  const route = trimEnds(centre, END);
  const travel = route ? total - 2 * END : 0;
  const n = route
    ? Math.max(
        0,
        Math.min(Math.round(items ?? Math.max(1, Math.round(total / 1.3))), Math.max(1, Math.floor(travel / 0.75))),
      )
    : 0;
  const parts: IsoPart[] = [];
  legs.forEach(({ a, b, axis, reverse }, i) => {
    const k = axis === "x" ? 0 : 1;
    // trim each end that is a corner by half the belt: the turntable fills it
    const lo = Math.min(a[k], b[k]) + ((reverse ? i < legs.length - 1 : i > 0) ? half : 0);
    const hi = Math.max(a[k], b[k]) - ((reverse ? i > 0 : i < legs.length - 1) ? half : 0);
    if (hi - lo < 0.05) return;
    const at: Vec3 = axis === "x" ? [lo, a[1] - half, a[2]] : [a[0] - half, lo, a[2]];
    const leg = Math.abs(hi - lo);
    parts.push(
      straightConveyor(
        { at, axis, length: leg, width, height, reverse, status, items: 0, key: key && `${key}-leg${i}` },
        // the rollers turn at the speed the crates travel
        Math.max(travel, 0.01) / seconds,
      ),
    );
  });
  // a turntable at each corner
  points.slice(1, -1).forEach((p, i) => {
    const at: Vec3 = [p[0] - half, p[1] - half, p[2]];
    parts.push(
      part(
        at,
        [width, width],
        (ctx) =>
          drawBox(ctx, {
            at,
            size: [width, width, height],
            left: "dots",
            right: "hatch",
            decals: {
              top: h("circle", {
                cx: half * ctx.unit,
                cy: half * ctx.unit,
                // none where the turn is too small on screen for a ring inside it, rather than a negative radius
                r: Math.max(0, half * ctx.unit - 4),
                fill: "none",
                stroke: "var(--color-ink-3)",
                "stroke-width": 1,
              }),
            },
          }),
        { height, key: key && `${key}-turn${i}` },
      ),
    );
  });
  parts.push(...beltCrates({ route: route!, n, seconds, running, tone, crateFill, key }));
  return parts;
}

/**
 * A belt's crates, each a part that travels its route once a cycle and starts again: crate c of n has ridden
 * (c + 0.5) / n of it at the page's time 0, so on every belt a crate reaches the end, and the next starts, half a
 * beat (`seconds` ÷ n) after it. A stopped belt holds its crates where they are.
 */
function beltCrates({
  route,
  n,
  seconds,
  running,
  tone,
  crateFill,
  key,
}: {
  route: [Vec3, ...Vec3[]];
  n: number;
  seconds: number;
  running: boolean;
  tone: Tone;
  crateFill: IsoFill;
  key?: string;
}): IsoPart[] {
  const parts: IsoPart[] = [];
  for (let c = 0; c < n; c++) {
    const motion = routeMotion(
      {
        route,
        loop: "once",
        status: "running",
        period: seconds,
        delay: ((c + 0.5) / n) * seconds,
        progress: (c + 0.5) / n,
      },
      "isoConveyor",
      // the crates of one belt stop together, at a moment the scene cannot know: they keep time with each other alone
      { held: running ? undefined : route },
    );
    const crate = (show: IsoSpan[] | null, copyKey: string | undefined, laps = 1): IsoPart => {
      const p = motion.point(motion.still).p;
      return part(
        [p[0] - CRATE / 2, p[1] - CRATE / 2, p[2]],
        [CRATE, CRATE],
        (ctx) =>
          motion.carrier(
            ctx,
            show,
            [drawCrate({ ...ctx, offset: [0, 0, 0] }, { at: [-CRATE / 2, -CRATE / 2, 0], tone, fill: crateFill })],
            undefined,
            laps,
          ),
        { height: CRATE, key: copyKey },
      );
    };
    const still = crate(null, key && `${key}-crate${c}`);
    if (!motion.active) {
      parts.push(still);
      continue;
    }
    parts.push({
      ...still,
      travel: {
        pose: (f) => {
          const p = motion.point(f).p;
          return { at: [p[0] - CRATE / 2, p[1] - CRATE / 2, p[2]], size: [CRATE, CRATE, CRATE] };
        },
        copy: (show, _look, copyKey, laps) => crate(show, copyKey, laps),
        clock: motion.clock,
        still: motion.still,
        lapped: true,
      },
    });
  }
  return parts;
}

/** Throw unless what a belt is given, straight or along `points`, can be drawn. */
function checkBelt({
  width,
  height,
  status,
  tone,
  crateFill,
}: Required<Pick<IsoConveyorProps, "width" | "height" | "status" | "tone" | "crateFill">>) {
  checkNumber("isoConveyor", "width", width, 0, true);
  checkNumber("isoConveyor", "height", height, 0);
  checkStatus("isoConveyor", "status", status);
  checkTone("isoConveyor", "tone", tone);
  checkFill("isoConveyor", "crateFill", crateFill);
}

/** `pace`: how fast the rollers' surface moves, in world units a second; by default that of the crates. */
function straightConveyor(
  {
    at = [0, 0, 0],
    axis = "x",
    length,
    width = 0.7,
    height = 0.4,
    reverse,
    status = "running",
    items = 3,
    period = 4,
    tone = "signal",
    crateFill = "tint",
    depth,
    key,
  }: IsoConveyorProps,
  pace?: number,
): IsoPart {
  checkPoint("isoConveyor", "at", at);
  checkAxis("isoConveyor", "axis", axis);
  // a finite length: its rollers are drawn one by one
  checkNumber("isoConveyor", "length", length, 0, true);
  checkNumber("isoConveyor", "period", period, 0, true, " of seconds");
  checkBelt({ width, height, status, tone, crateFill });
  const running = STATUS_META[status].active;
  const alongX = axis === "x";
  // the run a crate rides, from 0.2 inside its start to 0.2 inside its end, as on a belt given by `points` (where an
  // arm picks and places); a belt too short to carry one carries none. Crates ride far enough apart never to overlap
  // on screen, so the order they are drawn in cannot matter, whichever way the belt runs.
  const travel = Math.max(0, length - 2 * END);
  const crates =
    pace === undefined && travel > 0
      ? Math.max(0, Math.min(Math.round(items), Math.max(1, Math.floor(travel / 0.7)))) || 0
      : 0;
  const speed = pace ?? (travel || length) / period;
  const size: Vec3 = alongX ? [length, width, height] : [width, length, height];
  // the line its crates' middles ride along, from just inside its start to just inside its end
  const [x0, y0, z0] = at;
  const first: Vec3 = alongX ? [x0 + END, y0 + width / 2, z0 + height] : [x0 + width / 2, y0 + END, z0 + height];
  const last: Vec3 = alongX ? [first[0] + travel, first[1], first[2]] : [first[0], first[1] + travel, first[2]];
  // its crates sort as parts of their own, as on a belt that turns corners: whatever stands on the belt (an arm's
  // crate set down on its start) is drawn over it, and over the crates that have ridden past
  const riding = crates
    ? beltCrates({
        route: reverse ? [last, first] : [first, last],
        n: crates,
        seconds: period,
        running,
        tone,
        crateFill,
        key,
      })
    : [];
  const belt = part(
    at,
    [size[0], size[1]],
    (ctx) => {
      const { unit, offset } = ctx;
      const step = unit * 0.3;
      const W = size[0] * unit,
        D = size[1] * unit;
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
                      animation: `iso-travel ${(0.3 / speed).toFixed(3)}s linear infinite ${play}`,
                    },
                  },
                  rollers,
                ),
              ),
            ],
          },
        }),
      );
    },
    { height, depth, key },
  );
  const apart = [...riding, ...(at[2] > 0 ? beltStilts(at, size, alongX, key) : [])];
  return apart.length ? { ...belt, apart } : belt;
}

/** A stilt's side, and the most a lifted belt (or an overhead pipe) spans between two of its supports. */
const STILT = 0.1,
  LEG_SPAN = 2;

/**
 * The stilts of a belt lifted off the floor: a pair across it under each end and evenly between, no more than
 * `LEG_SPAN` apart, each its own part so that a cart drives under the belt between them.
 */
function beltStilts(at: Vec3, size: Vec3, alongX: boolean, key: string | undefined): IsoPart[] {
  const [x, y, z] = at;
  const [length, width] = alongX ? [size[0], size[1]] : [size[1], size[0]];
  const lo = 0.12,
    hi = length - 0.12 - STILT;
  const gaps = Math.ceil((hi - lo) / LEG_SPAN);
  const along =
    hi > lo ? Array.from({ length: gaps + 1 }, (_, k) => lo + ((hi - lo) * k) / gaps) : [(length - STILT) / 2];
  const across = [0.08, width - 0.08 - STILT];
  return along.flatMap((a, i) =>
    across.map((c, j): IsoPart => {
      const foot: Vec3 = alongX ? [x + a, y + c, 0] : [x + c, y + a, 0];
      return part(foot, [STILT, STILT], (ctx) => drawBox(ctx, { at: foot, size: [STILT, STILT, z], right: "dense" }), {
        height: z,
        key: key && `${key}-stilt${i}${"ab"[j]}`,
      });
    }),
  );
}

/* ── Beacon, label, pipe ─────────────────────────────────────────────────── */

export interface IsoBeaconProps {
  /** World position of the base of the pole. */
  at: Vec3;
  status: Status;
  /** Pole height in world units. */
  height?: number;
  /**
   * Fix the draw order by hand: a number compared with the middle (x + y + z) of every other object's box, higher
   * drawn in front. Leave it out and the scene sorts by boxes, which is right unless parts intersect.
   */
  depth?: number;
  key?: string;
}

/**
 * Draw a signal lamp on a pole. (A drawing helper for building parts: returns a VNode.) It adds `ctx.offset` to `at`.
 * The lamp is 4.5 px across its radius from a unit of 32 up, and smaller in a compact scene, down to 2.5.
 */
export function drawBeacon(ctx: IsoCtx, { at, status, height = BEACON_POLE }: IsoBeaconProps): VNode {
  const meta = STATUS_META[status];
  const [bx, by] = project(add(ctx.offset, at), ctx.unit);
  const ty = by - height * ctx.unit;
  const color = TONE_VAR[meta.tone];
  const r = beaconRadius(ctx.unit);
  return h(
    "g",
    null,
    h("line", { x1: bx, y1: by, x2: bx, y2: ty, stroke: INK, "stroke-width": 1.25 }),
    meta.active &&
      h("circle", {
        key: "ring",
        cx: bx,
        cy: ty,
        r,
        fill: "none",
        stroke: color,
        "stroke-width": 1.5,
        class: "iso-ring",
      }),
    h("circle", {
      key: "lamp",
      cx: bx,
      cy: ty,
      r,
      fill: status === "idle" ? "var(--color-surface)" : color,
      stroke: INK,
      "stroke-width": 1.25,
      class: status === "failed" ? "animate-blink" : undefined,
    }),
  );
}

/** A signal lamp on a pole. Pulses while running, blinks when failed, otherwise sits still. */
export function isoBeacon(props: IsoBeaconProps): IsoPart {
  checkPoint("isoBeacon", "at", props.at);
  checkStatus("isoBeacon", "status", props.status);
  if (props.height !== undefined) checkNumber("isoBeacon", "height", props.height, 0);
  return part(props.at, [0, 0], (ctx) => drawBeacon(ctx, props), {
    height: (props.height ?? BEACON_POLE) + 0.15,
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
  /**
   * Other words the second line may show (`["100%"]`, the longest a ticking count reaches): the label keeps room for
   * the widest on screen, so the scene's frame stands still as `detail` changes. The plate is drawn for `detail`.
   */
  details?: string[];
  /** Adds the status glyph and colour. */
  status?: Status;
  /** Leader line length in px. */
  rise?: number;
  /** Which side of the leader the flag sits on. */
  side?: "left" | "right";
  /**
   * Px the leader steps across, right (or left, negative), 6 px over the point, before it rises on to the flag: for a
   * leader that would otherwise run up through something in its way, another label's point say. Default 0, straight.
   */
  step?: number;
  /** Id this label selects: it becomes the button for it, named with its title, status and detail (see `attachSelect`). */
  select?: string;
  /**
   * Raised on a hard shadow, with a heavier border, and drawn over every other label: the chosen one. On a part's
   * `label`, the part is outlined in ink as well.
   */
  selected?: boolean;
  key?: string;
}

/** A callout. Labels are drawn flat, facing the reader, above everything else: the drawing is isometric, the words never are. */
export function isoLabel({
  at,
  title,
  detail,
  details,
  status,
  rise = 26,
  side = "right",
  step = 0,
  select,
  selected,
  key,
}: IsoLabelProps): IsoPart {
  checkLabel("isoLabel", { title, detail, details, status, rise, side, step });
  checkPoint("isoLabel", "at", at);
  const glyph = status ? 14 : 0;
  // the plate grows for a title's wide letters (MW…) and signs from another font, as floor and zone titles are
  // measured, and for a detail's signs that run wider than the mono type's own (CJK, Hangul, full-width, emoji)
  const widthFor = (line?: string) =>
    Math.max(title.length * 6.9, labelWidth(title, 11), line ? detailWidth(line, 10) : 0) + 14 + glyph;
  const w = widthFor(detail);
  const hgt = detail ? 31 : 19;
  // the room it keeps on screen: the plate for the widest (and, with a second line, the tallest) of its words
  const room = Math.max(w, ...(details ?? []).map(widthFor));
  const roomHgt = detail || details?.some(Boolean) ? 31 : 19;
  const said = status && STATUS_META[status].label.toLowerCase();
  const name = [title, said, detail && detail.toLowerCase() !== said ? detail : undefined].filter(Boolean).join(", ");
  // a label to press is a button, and its words are its name: with none, it would be a button no one can name
  if (select !== undefined && ![title, said, detail].some((words) => words?.trim()))
    throw new Error(
      `isoLabel: \`title\` must have words in it on a label to press (\`select\`), unless a \`status\` or a \`detail\` names it (got ${JSON.stringify(title)})`,
    );
  // the focus ring and the shadow reach this far past the box
  const reach = select !== undefined || selected ? 3 : 0;
  /** Where the label's point, its pole (stepped across or not) and its box are on screen: px, whatever the unit. */
  const place = (ctx: IsoCtx, width = w, height = hgt) => {
    const [ax, ay] = project(add(ctx.offset, at), ctx.unit);
    const px = ax + step;
    return { ax, ay, px, bx: side === "right" ? px : px - width, by: ay - rise - height };
  };
  // where a stepped leader steps across: 6 px over the point, or at the box on a shorter pole
  const up = step ? Math.min(LABEL_STEP_UP, rise) : 0;
  return part(
    at,
    [0, 0],
    (ctx) => {
      const { ax, ay, px, bx, by } = place(ctx);
      const tone: Tone = status ? STATUS_META[status].tone : "neutral";
      // a label to press: its words are part of the button's name, so they are not read twice
      const shown = select !== undefined ? "true" : undefined;
      return h(
        "g",
        null,
        step !== 0 &&
          h("path", {
            key: "step",
            d: `M${ax} ${ay}V${ay - up}H${px}`,
            fill: "none",
            stroke: INK,
            "stroke-width": 1,
          }),
        h("line", { key: "leader", x1: px, y1: ay - up, x2: px, y2: ay - rise, stroke: INK, "stroke-width": 1 }),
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
          {
            key: "title",
            "data-part": "title",
            x: bx + 9 + glyph,
            y: by + 13,
            "aria-hidden": shown,
            class: "label fill-ink text-[11px]",
          },
          title,
        ),
        detail &&
          h(
            "text",
            {
              key: "detail",
              "data-part": "detail",
              x: bx + 9 + glyph,
              y: by + 25,
              "aria-hidden": shown,
              class: "num fill-ink-2 text-[10px]",
            },
            detail,
          ),
        select !== undefined &&
          h("g", { key: "press", ...selectButton(select, name, selected) }, selectArea(bx, by, w, hgt)),
      );
    },
    {
      layer: 1,
      // the chosen one is drawn over every other label, so a label beside it never covers it or takes its clicks
      // (labels you place yourself are not kept apart; FactoryFloor's, which are, give their own depth)
      depth: selected ? Infinity : undefined,
      key,
      screen: (ctx) => {
        const { ax, ay, bx, by } = place(ctx, room, roomHgt);
        return [Math.min(bx - reach, ax - 2), by - reach, Math.max(bx + room + reach, ax + 2), ay + 2];
      },
    },
  );
}

/**
 * The `label` of a building, a station, a rack or a mast: an `isoLabel` the part stands at its own top. Its status is
 * the part's unless you give one; with `select`, a click on the part selects it too.
 */
export type IsoPartLabel = Omit<IsoLabelProps, "at" | "key">;

export interface IsoPipeProps {
  /** World points the line passes through, in order of flow. At least two. */
  points: [Vec3, Vec3, ...Vec3[]];
  tone?: Tone;
  /**
   * Animate dashes along the line in the direction of flow. A flag, not a `status`: it says something moves along the
   * line (a feed, work sent back), which is the pipe's dashes, not the work of a station at either end.
   */
  flow?: boolean;
  /** Dashed even when not flowing (a planned or inactive route). */
  dashed?: boolean;
  key?: string;
}

/**
 * A line on the ground between things: a rework loop, a data feed, a dependency. Ends in an arrowhead. Give points
 * above the floor (z > 0) for a pipe overhead between buildings: a tube at that height, on legs down to the floor
 * where it runs more than 2 units or turns in the air, sorted among the machines so a cart drives under it. Start and
 * end it at a building's face, not inside it.
 */
export function isoPipe(props: IsoPipeProps): IsoPart {
  const { points, tone = "neutral", flow, dashed, key } = props;
  if (!Array.isArray(points) || points.length < 2) throw new Error("isoPipe: `points` needs at least two points");
  // by index, so that a point that is not a list (null, a hole) is named too, not a TypeError
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!(Array.isArray(p) && p.length === 3 && [0, 1, 2].every((k) => Number.isFinite(p[k]))))
      throw new Error("isoPipe: every point in `points` must be three finite numbers [x, y, z]");
  }
  checkTone("isoPipe", "tone", tone);
  if (points.some((p) => p[2] > 0)) return overheadPipe(props);
  // the line through the points on screen, and its arrowhead at the end: a fixed size whatever the unit
  const line = (ctx: IsoCtx) => {
    const pts = points.map((p) => project(add(ctx.offset, p), ctx.unit));
    const [ex, ey] = pts[pts.length - 1];
    const [px, py] = pts[pts.length - 2];
    return { pts, ex, ey, turn: Math.atan2(ey - py, ex - px) };
  };
  const pipe = part(
    points[0],
    [0, 0],
    (ctx) => {
      const { pts, ex, ey, turn } = line(ctx);
      const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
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
          transform: `translate(${ex.toFixed(1)} ${ey.toFixed(1)}) rotate(${((turn * 180) / Math.PI).toFixed(1)})`,
        }),
      );
    },
    {
      layer: -1,
      key,
      // the whole line, not the point it starts at: every point (the scene's padding holds the stroke and the
      // arrowhead's wings, so a pipe inside the extent leaves the frame as it was)
      screen: (ctx) => {
        const { pts } = line(ctx);
        const xs = pts.map(([x]) => x),
          ys = pts.map(([, y]) => y);
        return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      },
    },
  );
  // the floor its line covers, for a group standing on something that draws it on its top
  groundAreas.set(pipe, groundRound(points));
  return pipe;
}

/** An overhead pipe: half its thickness, in world units, and the side of a leg under it. */
const PIPE = 0.07,
  PIPE_LEG = 0.06;

/**
 * A pipe in the air: each straight run its own part (so a cart passes under one and a hall stands in front of
 * another), and legs down to the floor.
 */
function overheadPipe({ points, tone = "neutral", flow, dashed, key }: IsoPipeProps): IsoPart {
  const color = TONE_VAR[tone];
  const runs = points.slice(1).flatMap((b, i): { a: Vec3; b: Vec3; i: number }[] => {
    const a = points[i];
    return a.some((v, k) => Math.abs(v - b[k]) > 1e-9) ? [{ a, b, i }] : [];
  });
  if (!runs.length) throw new Error("isoPipe: `points` must not all be the same point");
  const last = runs[runs.length - 1];
  const pipes = runs.map(({ a, b, i }): IsoPart => {
    // its box: along the run end to end (so it meets a building's face, not enters it), and the tube's thickness across
    const lo = [0, 1, 2].map((k) => Math.min(a[k], b[k]) - (Math.abs(a[k] - b[k]) > 1e-9 ? 0 : PIPE));
    const hi = [0, 1, 2].map((k) => Math.max(a[k], b[k]) + (Math.abs(a[k] - b[k]) > 1e-9 ? 0 : PIPE));
    lo[2] = Math.max(0, lo[2]);
    return part(
      lo as Vec3,
      [hi[0] - lo[0], hi[1] - lo[1]],
      (ctx) => {
        const [ax, ay] = project(add(ctx.offset, a), ctx.unit);
        const [bx, by] = project(add(ctx.offset, b), ctx.unit);
        const d = `M${ax.toFixed(1)} ${ay.toFixed(1)}L${bx.toFixed(1)} ${by.toFixed(1)}`;
        const tube = Math.max(3, 2 * PIPE * ctx.unit);
        return h(
          "g",
          { fill: "none" },
          h("path", { d, stroke: INK, "stroke-width": +(tube + 2.5).toFixed(1) }),
          h("path", { d, stroke: "var(--color-surface)", "stroke-width": +tube.toFixed(1) }),
          h("path", {
            d,
            stroke: color,
            "stroke-width": 1.5,
            "stroke-dasharray": flow || dashed ? "5 3" : undefined,
            style: flow ? { animation: "iso-flow 0.8s linear infinite" } : undefined,
          }),
          i === last.i &&
            h("path", {
              key: "head",
              d: "M0 0-7-3.5V3.5Z",
              fill: color,
              transform: `translate(${bx.toFixed(1)} ${by.toFixed(1)}) rotate(${((Math.atan2(by - ay, bx - ax) * 180) / Math.PI).toFixed(1)})`,
            }),
        );
      },
      { height: hi[2] - lo[2], key: key && (i === runs[0].i ? key : `${key}-${i}`) },
    );
  });
  // legs: under a level run in the air, evenly no more than 2 apart (none for a short hop between two buildings,
  // which hold it), and under each turn it makes in the air, unless it goes straight down from there
  const down = (p: Vec3, q: Vec3) => Math.abs(p[0] - q[0]) < 1e-9 && Math.abs(p[1] - q[1]) < 1e-9 && q[2] < p[2];
  const feet: Vec3[] = [];
  runs.forEach(({ a, b }, n) => {
    if (a[2] === b[2] && a[2] > PIPE) {
      const m = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / LEG_SPAN - 1e-9);
      for (let k = 1; k < m; k++) feet.push([a[0] + ((b[0] - a[0]) * k) / m, a[1] + ((b[1] - a[1]) * k) / m, a[2]]);
    }
    const next = runs[n + 1];
    if (next && b[2] > PIPE && !down(b, a) && !down(b, next.b)) feet.push(b);
  });
  const legs = feet.map((f, n): IsoPart => {
    const at: Vec3 = [f[0] - PIPE_LEG / 2, f[1] - PIPE_LEG / 2, 0];
    return part(at, [PIPE_LEG, PIPE_LEG], (ctx) => drawBox(ctx, { at, size: [PIPE_LEG, PIPE_LEG, f[2] - PIPE] }), {
      height: f[2] - PIPE,
      key: key && `${key}-leg${n}`,
    });
  });
  return { ...pipes[0], apart: [...pipes.slice(1), ...legs] };
}

/* ── Agent ───────────────────────────────────────────────────────────────── */

export interface IsoAgentProps extends Partial<Omit<IsoRouteProps, "status">> {
  /** Far corner of where it stands. With a `route`, it walks that instead and `at` is not used. */
  at?: Vec3;
  /** Default "running". With a `route`, it walks only while running; otherwise it stands where `progress` puts it. */
  status?: Status;
  /**
   * A press on it selects this id (`onSelect`), standing or walking its route: a `PanZoom` given the same id as its
   * `spotlight` follows it. It is not a stop for the keyboard (a moving thing is hard to press, and focus would chase
   * it): give the same id a button too (an `isoLabel` with `select`, or a list beside the scene).
   */
  select?: string;
  /**
   * Fix the draw order by hand: a number compared with the middle (x + y + z) of every other object's box, higher
   * drawn in front. A mover given one is drawn once, in that place in the order, instead of following its route
   * through it. Leave it out and the scene works the order out as it moves.
   */
  depth?: number;
  key?: string;
}

const AGENT = 0.38;
/**
 * The unit at and above which an agent's antenna (9.3px over its top, its ball's stroke included) and its 3px bob are
 * drawn at full size: the antenna then fits the 0.3 its box keeps over its top. Below it both shrink with the unit, as
 * the rest of the agent does, so that at a small unit they reach no further, against what stands beside it, than at
 * this one: a fixed 9px antenna over an agent 1.5px wide (at 4) reached over a whole station.
 */
const AGENT_FULL = 32;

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
  // the antenna and the bob, which are sized in px, shrink with a unit under AGENT_FULL
  const k = Math.min(1, unit / AGENT_FULL);
  return h(
    "g",
    null,
    h("ellipse", { cx: gx, cy: gy, rx: unit * 0.26, ry: unit * 0.13, fill: INK, opacity: 0.16 }),
    h(
      "g",
      {
        style: meta.active
          ? {
              animation: "iso-hover 1.6s ease-in-out infinite",
              ...(k < 1 && { "--iso-bob": `${+(3 * k).toFixed(2)}px` }),
            }
          : undefined,
      },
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
      h("line", { x1: tx, y1: ty, x2: tx, y2: ty - 6 * k, stroke: INK, "stroke-width": 1.25 * k }),
      h("circle", {
        cx: tx,
        cy: ty - 7 * k,
        r: 1.8 * k,
        fill: TONE_VAR[meta.tone],
        stroke: INK,
        "stroke-width": k,
      }),
    ),
  );
}

/**
 * A worker on the floor: a small hovering unit. It bobs while it is working and sits down when it is not. Give it a
 * `route` and it walks between places (from station to station, to a rack and back) while it is running; it passes
 * behind and in front of things as a rover does. Movers that share an aisle drive lanes of their own: offset their
 * routes across it by at least a mover's width and a margin (an agent is 0.38 wide, a cart 0.46). Its antenna and its
 * bob keep their size from unit 32 up, and shrink with a smaller unit.
 */
export function isoAgent({
  at = [0, 0, 0],
  status = "running",
  select,
  depth,
  key,
  ...walk
}: IsoAgentProps = {}): IsoPart {
  checkPoint("isoAgent", "at", at);
  checkStatus("isoAgent", "status", status);
  if (select !== undefined) checkText("isoAgent", "select", select);
  const s = AGENT;
  const height = s + 0.2 + 0.3; // hovering, with its antenna
  /** One drawing with its far corner at `from`: with `select`, over what a press takes. */
  const drawn = (ctx: IsoCtx, from: Vec3) =>
    moverTarget(select, { at: from, size: [s, s, height] }, ctx, [drawAgent(ctx, from, status)]);
  if (!walk.route) return part(at, [s, s], (ctx) => drawn(ctx, at)[0], { height, depth, key });
  // walking: drawn around its centre, which the route moves
  const motion = routeMotion({ ...walk, route: walk.route, status }, "isoAgent");
  const centred: Vec3 = [-s / 2, -s / 2, 0];
  const here = motion.point(motion.still).p;
  const copy = (show: IsoSpan[] | null, copyKey: string | undefined, laps = 1): IsoPart =>
    part(
      [here[0] - s / 2, here[1] - s / 2, here[2]],
      [s, s],
      (ctx) => motion.carrier(ctx, show, drawn({ ...ctx, offset: [0, 0, 0] }, centred), undefined, laps),
      { height, depth, key: copyKey },
    );
  const track = routeTrack({ ...walk, route: walk.route }, key && `${key}-track`);
  const whole: IsoPart = { ...copy(null, key), apart: track ? [track] : undefined };
  if (depth !== undefined || !motion.active) return whole;
  return {
    ...whole,
    travel: {
      pose: (f) => {
        const p = motion.point(f).p;
        return { at: [p[0] - s / 2, p[1] - s / 2, p[2]], size: [s, s, height] };
      },
      copy: (show, _look, copyKey, laps) => copy(show, copyKey, laps),
      clock: motion.clock,
      still: motion.still,
      lapped: true,
    },
  };
}
