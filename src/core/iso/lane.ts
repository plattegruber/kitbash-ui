import { STATUS_META, TONE_VAR, type Status } from "../status";
import {
  SELECTABLE_RING_CLASS,
  hitBox,
  screenStroke,
  selectButton,
  selectHit,
  selectTarget,
  type HitBox,
} from "../ui/selectable";
import { statusGlyph } from "../ui/status-lamp";
import { h } from "../vnode";
import { drawBox, type IsoFill } from "./parts";
import { ISO_COS, add } from "./iso-math";
import { project, silhouette, type Vec3 } from "./projection";
import {
  COUNT_LAYER,
  LANE_CRATE,
  MORE_LIFT,
  PENNANT,
  checkNumber,
  checkNumbers,
  checkPoint,
  checkStatus,
  checkText,
  moreBox,
  morePlace,
} from "./iso-internal";
import type { IsoPart, ScreenBox } from "./scene";

const STEP = 230; // ms: the short first leg of a move; the main leg takes twice as long (690 ms in all)
/** ms: where a move changes rows (see `cross`), the first leg splits in two: along its row to the crossing, then across. */
const HALF = STEP / 2;
/**
 * ms: a quick lift off the floor or set-down onto it, at the start or the end of a glide that runs on along a row of
 * raised surfaces: done before the glide carries the crate 0.55 along the longest row, so it never lies below a pad.
 */
const LIFT = 30;

/**
 * What tells a crate's status apart besides its colour. The textures keep their meaning: hatch on work in progress,
 * dots on work waiting, cross on work rejected, on both sides. The rest carry their status glyph on the lid, the shape
 * the labels and lamps use, on a plain crate (blank while idle). The followed item is in signal: a solid lid, its sides
 * keeping their texture (solid where the status shows by a glyph).
 */
const CRATE_LOOK: Record<Status, { side: IsoFill; lid: IsoFill; glyph?: boolean }> = {
  running: { side: "hatch", lid: "tint" },
  queued: { side: "dots", lid: "tint" },
  failed: { side: "cross", lid: "tint" },
  blocked: { side: "tint", lid: "tint", glyph: true },
  done: { side: "tint", lid: "tint", glyph: true },
  idle: { side: "paper", lid: "paper", glyph: true },
};

export interface IsoLaneCrate {
  /** Identity. A crate with the same id glides to its new position when `at` changes. */
  id: string;
  /**
   * Where it rests: the far-bottom corner of the crate, in the same space as the lane's `at`. A crate that changes
   * height on the way rises off the floor as its move starts, or comes down onto it as its move ends.
   */
  at: Vec3;
  /**
   * Where it rests, named (a station and a place in its row): it glides only when this changes. When only `at` changes
   * (the drawing moved under it: another unit, a station added before it), it stands in its new place at once, as
   * `attachMotion` plays it. Default: it glides whenever `at` changes.
   */
  place?: string;
  /** The axis it travels last, i.e. the direction of the belt it arrives on. Default "x". */
  arrive?: "x" | "y";
  /**
   * Where its line changes rows, as in a U: the `x` (of its far corner) of the belt across, and whether it rests past
   * that belt along the line (`past`) or before it. A crate that comes to rest on the other side then rides along its
   * row to the belt, across on it and on along the other row (in the first leg along its row, the next across, the
   * last on), instead of straight across between rows. Pass the same `x` for every crate. Default: no crossing.
   * Its moves along x and y are then marked as legs (`data-leg`): `attachMotion` shares the move's time between them by
   * how far each goes, so a long leg along a row is no streak and a short one no crawl (without it, as written: 85 ms
   * along its row, 115 ms across, 460 ms along the other). Sent on while it moves, what is left of each leg is shared
   * again, so it never cuts a corner.
   */
  cross?: { x: number; past: boolean };
  /** Shown by texture (hatch running, dots queued, cross failed) or a glyph on the lid, as well as colour. */
  status?: Status;
  /**
   * Draw it in signal with a pennant: a solid lid, its sides keeping its status texture (solid when its status shows by
   * a glyph). Use for the one item the reader is following.
   */
  highlight?: boolean;
  /**
   * Draws "+N" above it: how many more crates are piled in the same spot, on a halo in the surface colour. The lane it
   * rests in draws the count in a part of its own (in its `apart`, at layer 0.5), over every object and under the
   * labels. In a `selectable` lane a click on the count selects this crate.
   */
  more?: number;
  /**
   * Which side of the crate its "+N" stands on: the open side of a pile, away from the crate next to it in its row,
   * whose pennant would fly over a count above the middle. Default: centred above it.
   */
  moreSide?: "left" | "right";
  /**
   * Moves its "+N" this many px from where `moreSide` puts it, [right, down]: to stand clear of something drawn near
   * the pile, such as a label.
   */
  moreShift?: [number, number];
  /**
   * Buried in a pile. It keeps its place, so it can glide out when its turn comes, and is drawn under the crate on top
   * until its glide there is done: each crate sent to a pile travels to it, then goes into it, however many are on
   * their way there at once. Buried, it draws its box by reference to one drawing of its look in the lane, so a pile
   * costs little more markup than its row.
   */
  hidden?: boolean;
  /** Framed in ink: the item the reader chose. */
  selected?: boolean;
  /** Its accessible name when the lane is `selectable`. Default: its id and status. */
  label?: string;
}

export interface IsoLaneProps {
  /** Far corner of the surface the crates ride on (a belt top, a dock pad). */
  at: Vec3;
  /** Footprint [w, d] of that surface. */
  size: [number, number];
  /**
   * How far above the surface crates are visible. Default 1.3. Keep it to what the crates need (their height above the
   * surface, and a focus ring's 0.15 where they rest): anything above that also shows a crate passing just behind the
   * lane, over what stands in front of it. A pennant shows 15px higher, through a window of its own.
   */
  height?: number;
  /** Every tracked crate on the floor, not only the ones resting here. Pass the same list to each lane. */
  crates: IsoLaneCrate[];
  /**
   * Show only these crates (by id), for a lane through whose window a crate passing elsewhere would be drawn wrongly
   * (one in front of a part that crates pass behind on their way to it). A crate listed that comes here shows once it
   * turns onto the line that brings it: when the first leg of its move is done, or, where it changes rows (`cross`),
   * as it sets off across; one that leaves shows until the leg of its move that takes it out of the lane's footprint
   * ends. Default: all of them.
   */
  only?: string[];
  /**
   * Each crate selects its id when clicked (see `attachSelect`). The lane a crate rests in makes it a button; its
   * copies in the other lanes only answer the pointer, so the keyboard reaches each crate once.
   */
  selectable?: boolean;
  /**
   * Fix the draw order by hand: a number compared with the middle (x + y + z) of every other object's box, higher
   * drawn in front. Leave it out and the scene sorts by boxes, which is right unless parts intersect.
   */
  depth?: number;
  key?: string;
}

/**
 * A window onto tracked crates: it draws all of them, but only what is inside the volume above its surface
 * shows. Put one over each belt and pad and give them all the same list. A crate that moves between two lanes
 * is then visible on both and hidden in between, so it goes into a machine and comes out the other side.
 */
export function isoLane({ at, size, height = 1.3, crates, only, selectable, depth, key }: IsoLaneProps): IsoPart {
  checkPoint("isoLane", "at", at);
  checkNumbers("isoLane", "size", size, 2, { min: 0, above: true, names: "[w, d]" });
  checkNumber("isoLane", "height", height, 0);
  if (!Array.isArray(crates)) throw new Error("isoLane: `crates` must be a list (every tracked crate on the floor)");
  // every lane of a floor is given the same list: a quick look at each crate, and the prop named only for one that fails
  for (let i = 0; i < crates.length; i++) {
    const crate = crates[i];
    if (typeof crate !== "object" || crate === null)
      throw new Error(`isoLane: \`crates[${i}]\` must be a crate ({ id, at }) (got ${String(crate)})`);
    const { at: p, status, more, moreShift, cross, place } = crate;
    if (!(p?.length === 3 && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isFinite(p[2])))
      checkPoint("isoLane", `crates[${i}].at`, p);
    if (status !== undefined && !Object.hasOwn(CRATE_LOOK, status))
      checkStatus("isoLane", `crates[${i}].status`, status);
    if (more !== undefined && !(more >= 0 && more < Infinity)) checkNumber("isoLane", `crates[${i}].more`, more, 0);
    if (moreShift !== undefined) checkNumbers("isoLane", `crates[${i}].moreShift`, moreShift, 2);
    if (cross != null && !Number.isFinite(cross.x)) checkNumber("isoLane", `crates[${i}].cross.x`, cross.x);
    // a name, compared as written: an object would name every place alike ("[object Object]"), so none would glide
    if (place != null) checkText("isoLane", `crates[${i}].place`, place);
  }
  // A pile's count stands over everything but the labels, in a part of its own drawn by the lane the pile rests in: no
  // lane drawing the pile's crates over again, and nothing in front of the pile, ever covers it. It stands past the edge
  // of the lane's volume if need be (on the open side of a pile at the end of a belt or a pad there is little of it),
  // and stands still, as piles do: a crate that comes to the top of a pile in another lane finds its count waiting for
  // it. Its button's name says it already.
  const piles: IsoLaneCrate[] = [];
  for (const c of crates)
    if (
      c.more &&
      !c.hidden &&
      c.at[0] + LANE_CRATE / 2 >= at[0] &&
      c.at[0] + LANE_CRATE / 2 < at[0] + size[0] &&
      c.at[1] + LANE_CRATE / 2 >= at[1] &&
      c.at[1] + LANE_CRATE / 2 < at[1] + size[1]
    )
      piles.push(c);
  const counts: IsoPart | false = piles.length > 0 && {
    at,
    footprint: size,
    height: Math.min(height, LANE_CRATE),
    layer: COUNT_LAYER,
    key: key && `${key}-counts`,
    screen: ({ unit, offset }) => {
      const boxes = piles.map((c) => {
        const [px, py] = project(add(offset, c.at), unit);
        const [x0, y0, x1, y1] = moreBox(c.more!, c.moreSide, unit, c.moreShift);
        return [px + x0, py + y0, px + x1, py + y1];
      });
      return [0, 1, 2, 3].map((k) => (k < 2 ? Math.min : Math.max)(...boxes.map((b) => b[k]))) as ScreenBox;
    },
    render: ({ unit, offset }) => {
      const [tx, ty] = project([LANE_CRATE / 2, LANE_CRATE / 2, LANE_CRATE], unit);
      return h(
        "g",
        null,
        piles.map((c) => {
          const [px, py] = project(add(offset, c.at), unit);
          const more = morePlace(c.moreSide);
          const [dx, dy] = c.moreShift ?? [0, 0];
          return h(
            "text",
            {
              key: `more-${c.id}`,
              x: +(px + tx + dx + more.x).toFixed(1),
              y: +(py + ty + dy - MORE_LIFT).toFixed(1),
              "text-anchor": more.anchor,
              stroke: "var(--color-surface)",
              "stroke-width": 3,
              "paint-order": "stroke",
              // a click on the count selects the crate it counts on, whose name says it
              ...(selectable
                ? selectTarget(c.id, "num fill-ink text-[9px] font-medium")
                : { "aria-hidden": "true", class: "num fill-ink text-[9px] font-medium" }),
            },
            `+${c.more}`,
          );
        }),
      );
    },
  };
  return {
    at,
    footprint: size,
    // what is really there is a row of crates; the taller volume only clips them
    height: Math.min(height, 0.36),
    layer: 0,
    depth,
    key,
    apart: counts ? [counts] : undefined,
    render: (ctx) => {
      const { unit, offset } = ctx;
      const [x, y, z] = add(offset, at);
      const [w, d] = size;
      // silhouette of the box above the surface
      const outline = silhouette([x, y, z], [w, d, height], unit);
      const clip = `${ctx.pid}-lane-${[x, y, z]
        .map((n) => n.toFixed(2))
        .join("_")
        .replace(/[.-]/g, "p")}`;
      const local = { ...ctx, offset: [0, 0, 0] as Vec3 };
      const [tx, ty] = project([LANE_CRATE / 2, LANE_CRATE / 2, LANE_CRATE], unit);
      // the status glyph (drawn on 12px) at about two thirds of the lid's height: 8px at the default unit, never
      // under 6px or over the 12px it has in a label
      const glyph = Math.min(1, Math.max(0.5, (LANE_CRATE * unit * 0.7) / 12));
      const move = (delay: number, ms: number, prop = "transform") =>
        `${prop} ${ms}ms cubic-bezier(0.45, 0, 0.55, 1) ${delay}ms`;
      // A crate changes height where it stands clear of what it rides on: one that comes to rest raised rises off the
      // floor at the start of its move, over the first leg when that leg takes it across (it arrives along x, and
      // changes no rows), and in `LIFT` when it may set off along x, the way a row of pads runs; one that comes to rest
      // on the floor lands in the last `LIFT` of its move, past the pads it rode over.
      const lift = (cz: number, acrossFirst: boolean) =>
        cz > 0 ? move(0, acrossFirst ? STEP : LIFT) : move(STEP * 3 - LIFT, LIFT);
      const shift = ([sx, sy]: number[]) => `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
      // a crate belongs to the lane its middle rests over: there it is a button, elsewhere only drawing
      const home = ([cx, cy]: Vec3) =>
        cx + LANE_CRATE / 2 >= x &&
        cx + LANE_CRATE / 2 < x + w &&
        cy + LANE_CRATE / 2 >= y &&
        cy + LANE_CRATE / 2 < y + d;
      // A mark round a crate (chosen, focused): the crate's outline, a regular hexagon about its middle, where it is
      // drawn round, grown by a pixel of the drawing (for the crate's own lines, which grow as it is enlarged) and by
      // `gap` pixels on screen however far a PanZoom enlarges it; but never by more than `most` of a unit, so that far
      // out it shrinks with the crate and stays inside the lane's window, which clips it
      const crateOutline = silhouette([0, 0, 0], [LANE_CRATE, LANE_CRATE, LANE_CRATE], unit);
      const inner = +(LANE_CRATE * ISO_COS * unit).toFixed(2);
      const around = (gap: number, most: number, line: number) => {
        const stroke = screenStroke(line);
        const reach = `min(1 + ${gap} / var(--pan-zoom-scale, 1), ${+(most * unit).toFixed(2)})`;
        return {
          points: crateOutline,
          ...stroke,
          style: { ...stroke.style, transform: `scale(calc(1 + ${reach} / ${inner}))` },
        };
      };
      // in one spot, those buried first: one that comes to be buried there goes in under the crate on top
      const sorted = [...crates].sort(
        (a, b) => a.at[0] + a.at[1] + a.at[2] - (b.at[0] + b.at[1] + b.at[2]) || +!!b.hidden - +!!a.hidden,
      );
      /** A crate's box, and the glyph on its lid, as it looks: drawn round its far bottom corner. */
      const lookOf = (c: IsoLaneCrate) => {
        const status = c.status ?? "queued";
        const look = CRATE_LOOK[status];
        // both sides: in a row along x the next crate hides the right one, along y the left one
        const side: IsoFill = c.highlight && look.glyph ? "solid" : look.side;
        return { status, look, side, name: `${status}${c.highlight ? "-signal" : ""}` };
      };
      const drawLook = (c: IsoLaneCrate) => {
        const { status, look, side } = lookOf(c);
        const tone = STATUS_META[status].tone;
        return [
          {
            ...drawBox(local, {
              size: [LANE_CRATE, LANE_CRATE, LANE_CRATE],
              tone: c.highlight ? "signal" : tone,
              top: c.highlight ? "solid" : look.lid,
              left: side,
              right: side,
            }),
            key: "box",
          },
          // the glyph lies flat on the lid, facing the reader: in ink on the followed item's solid lid
          look.glyph &&
            h(
              "g",
              {
                key: "glyph",
                transform: `translate(${(tx - 6 * glyph).toFixed(1)} ${(ty - 6 * glyph).toFixed(1)}) scale(${glyph.toFixed(2)})`,
                style: { color: c.highlight ? "var(--color-ink)" : TONE_VAR[tone] },
              },
              statusGlyph(status),
            ),
        ];
      };
      // Every crate buried in a pile is drawn until its glide there is done, and fades out as it lands: any of them may
      // have been sent there just now, one after another or several at once. Each draws its look by reference to one
      // drawing of it, so a pile costs little more than its row.
      const buried = new Map<string, IsoLaneCrate>();
      for (const c of sorted) if (c.hidden && !buried.has(lookOf(c).name)) buried.set(lookOf(c).name, c);
      const lookId = (c: IsoLaneCrate) => `${clip}-${lookOf(c).name}`;
      // The pennant on a followed crate stands higher than the window its crate shows through, which is no taller than
      // a crate needs (something passing behind the lane would show through any more). Inside that window it is drawn
      // with its crate, so a crate nearer the reader covers it; above it, in a copy of its crate's moves of its own
      // drawn over the lane's crates, through a window that reaches as high as the pennant does but leaves out the
      // crates' own, where no crate of the lane is drawn to cover.
      const flagged = sorted.filter((c) => c.highlight);
      // A crate's box on screen about where it rests, and where its button takes the pointer: that box grown to
      // `HIT_MIN` where the crates drawn before it (further back) leave room, so a small crate is easier to press and
      // each keeps the clicks on what is seen of it. Inside the lane's window, which it does not widen.
      const [hx, hy] = [LANE_CRATE * ISO_COS * unit, LANE_CRATE * unit];
      const hit = (i: number): HitBox => {
        const [px, py] = project(sorted[i].at, unit);
        const under = sorted.slice(0, i).flatMap((o): HitBox[] => {
          if (o.hidden) return [];
          const [ox, oy] = project(o.at, unit);
          return [[ox - px - hx, oy - py - hy, ox - px + hx, oy - py + hy]];
        });
        return hitBox([-hx, -hy, hx, hy], under).map((n) => +n.toFixed(1)) as HitBox;
      };
      const flagClip = `${clip}-flag`;
      /** A crate's three nested moves, holding its box and marks, or (`flag`) only its pennant. */
      const crate = (c: IsoLaneCrate, flag: boolean, i = 0) => {
        const [cx, cy, cz] = add(offset, c.at);
        const alongX = (c.arrive ?? "x") === "x";
        // Its x in two parts where its line changes rows: up to the belt across (`xa`), and on past it (`xb`), so
        // that a move to the other row runs along its own to the belt, across, and along the other. In the row
        // before the belt, xa is the whole of it; past the belt, xa stands at the belt. The part that changes
        // only when it changes rows moves first, then it goes across, then along the row it comes to rest in.
        const via = c.cross ? c.cross.x + offset[0] : undefined;
        const [xa, xb] = via !== undefined && c.cross!.past ? [via, cx - via] : [cx, 0];
        const lead = !!c.cross && alongX;
        const status = c.status ?? "queued";
        const meta = STATUS_META[status];
        const button = !flag && selectable && !c.hidden && home([cx, cy, cz]);
        const name = c.label ?? `${c.id}, ${meta.label.toLowerCase()}${c.more ? `, and ${c.more} more` : ""}`;
        // shown here or not (see `only`): it turns visible after the first leg of a move, and hidden at the end of
        // the leg that takes it out of the lane. The first leg runs along the other axis to the one it arrives by,
        // to where it comes to rest on that axis: if the lane's footprint does not reach there, the crate has left
        // it by then; otherwise it leaves on the last leg.
        const shown = !only || only.includes(c.id);
        const [a, lo, span] = alongX ? [cy, y, d] : [cx, x, w];
        const hide = a + LANE_CRATE <= lo || a >= lo + span ? STEP : STEP * 3;
        // along x last, it goes across first (after a leg along the other row to the belt across, where it
        // changes rows, once it has risen off the floor); along y last, along x first
        const [slideA, slideB] = !alongX
          ? [move(0, STEP), move(0, STEP, "translate")]
          : !lead
            ? [move(STEP, STEP * 2), move(STEP, STEP * 2, "translate")]
            : c.cross!.past
              ? [move(LIFT, HALF - LIFT), move(STEP, STEP * 2, "translate")]
              : [move(STEP, STEP * 2), move(LIFT, HALF - LIFT, "translate")];
        const slideY = !alongX ? move(STEP, STEP * 2) : lead ? move(HALF, HALF) : move(0, STEP);
        const show = lead ? HALF : STEP;
        // Three nested moves, one per world axis (and where its line changes rows, a second move along x, in the
        // middle one's `translate`), so a crate turns corners instead of cutting across.
        return h(
          "g",
          {
            key: c.id,
            ...(!flag && selectable && !c.hidden
              ? button
                ? selectButton(c.id, name, c.selected)
                : selectTarget(c.id)
              : {}),
            // where its line changes rows, its moves along x and y are legs run one after another (see `attachMotion`),
            // which share the move's time by how far each goes
            "data-leg": via !== undefined || undefined,
            "data-place": c.place,
            style: {
              transform: shift(project([xa, 0, 0], unit)),
              transition: only ? `${slideA}, visibility 1ms linear ${shown ? show : hide}ms` : slideA,
              visibility: only && (shown ? "visible" : "hidden"),
            },
          },
          h(
            "g",
            {
              "data-leg": via !== undefined || undefined,
              // past the belt across, where its line changes rows, the rest of its x: a move of its own
              style:
                via === undefined
                  ? { transform: shift(project([0, cy, 0], unit)), transition: slideY }
                  : {
                      transform: shift(project([0, cy, 0], unit)),
                      translate: project([xb, 0, 0], unit)
                        .map((v) => `${v.toFixed(1)}px`)
                        .join(" "),
                      transition: `${slideY}, ${slideB}`,
                    },
            },
            h(
              "g",
              {
                // a crate buried fades out at the end of its move (`attachMotion` keeps that moment in step with its
                // legs); every crate on show names the fade, so that one which comes to be buried has it to change, and
                // those buried before stand faded
                style: {
                  transform: shift(project([0, 0, cz], unit)),
                  transition: `${lift(cz, alongX && !lead)}, opacity 1ms${c.hidden ? ` linear ${STEP * 3}ms` : ""}`,
                  opacity: c.hidden ? 0 : 1,
                },
              },
              button && selectHit(hit(i)),
              // buried, its look by reference (see `buried`)
              !flag && (c.hidden ? h("use", { key: "box", href: `#${lookId(c)}` }) : drawLook(c)),
              (flag || (c.highlight && !c.hidden)) &&
                h(
                  "g",
                  { key: "pennant" },
                  h("line", {
                    x1: tx,
                    y1: ty,
                    x2: tx,
                    y2: ty - 13,
                    stroke: "var(--color-ink)",
                    "stroke-width": 1.25,
                  }),
                  h("path", {
                    d: `M${tx} ${ty - 13}l8 3.5-8 3.5Z`,
                    fill: "var(--color-signal)",
                    stroke: "var(--color-ink)",
                    "stroke-width": 1,
                  }),
                ),
              !flag &&
                !c.hidden &&
                c.selected &&
                h("polygon", { key: "selected", fill: "none", stroke: "var(--color-ink)", ...around(1.5, 0.12, 1.5) }),
              button &&
                h("polygon", {
                  key: "ring",
                  fill: "none",
                  stroke: "var(--color-info)",
                  ...around(5, 0.26, 2),
                  class: SELECTABLE_RING_CLASS,
                }),
            ),
          ),
        );
      };
      return h(
        "g",
        null,
        h("clipPath", { id: clip }, h("polygon", { points: outline })),
        buried.size > 0 &&
          h(
            "defs",
            { key: "looks" },
            [...buried.values()].map((c) => h("g", { key: lookOf(c).name, id: lookId(c) }, drawLook(c))),
          ),
        flagged.length > 0 &&
          h(
            "clipPath",
            { key: "flag-clip", id: flagClip },
            h("path", {
              d: `M${silhouette([x, y, z], [w, d, height + PENNANT / unit], unit)}Z M${outline}Z`,
              "clip-rule": "evenodd",
            }),
          ),
        // nearest last, so a crate further back in a queue never covers the one in front of it. In a flowing line the
        // order hardly changes (the front crate of one queue becomes the back crate of the next), which keeps the
        // elements in place, and so their glides.
        h(
          "g",
          { key: "crates", "clip-path": `url(#${clip})` },
          sorted.map((c, i) => crate(c, false, i)),
        ),
        flagged.length > 0 &&
          h(
            "g",
            { key: "flags", "clip-path": `url(#${flagClip})` },
            flagged.map((c) => crate(c, true)),
          ),
      );
    },
  };
}
