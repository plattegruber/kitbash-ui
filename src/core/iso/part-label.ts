/**
 * The `label` of a building, a station, a rack or a mast, and where it stands: the iso kit's own, not part of the API.
 * This file is not in the barrel, and its helpers are exported by name at the end, so llms.txt does not offer them.
 */
import type { Status } from "../status";
import { screenStroke, selectTarget } from "../ui/selectable";
import { h, type VNode } from "../vnode";
import { beaconRadius, sortsAs } from "./iso-internal";
import { add } from "./iso-math";
import { isoLabel, type IsoPartLabel } from "./parts";
import { silhouette, type Vec3 } from "./projection";
import type { IsoCtx, IsoPart } from "./scene";

/**
 * The point of a part a label refers to: a point on something drawn, or `{ lamp }`, the top of the ball of a beacon
 * whose pole ends at `lamp` (drawBeacon's `at` raised by its `height`). A lamp's ball is a size in px, not in world
 * units, so where its top stands depends on the unit. `clear`: how far over the lamp's middle the part reaches on
 * screen beside it (a gate's boom raised), in px at a unit of 1, which the label's box stands clear of unless it sets
 * its own `rise`.
 */
type LabelPoint = Vec3 | { lamp: Vec3; clear?: number };

/** The world point `point` stands at, at this unit: a lamp's top is its radius (drawBeacon's) over its middle. */
function labelPointAt(point: LabelPoint, unit: number): Vec3 {
  if (Array.isArray(point)) return point;
  const [x, y, z] = point.lamp;
  return [x, y, z + beaconRadius(unit) / unit];
}

/**
 * The reader's choice, framed in ink on the thing itself: the silhouette of the box at `at` of `size` [w, d, h], grown
 * 0.12 round it and over it (not under the floor), 2 px on screen at any scale. A FactoryFloor station that is
 * `selected` and a part whose `label` is have the same.
 */
function chosenOutline(ctx: IsoCtx, at: Vec3, [w, d, hgt]: Vec3): VNode {
  return h("polygon", {
    key: "selected",
    points: silhouette(
      add(ctx.offset, [at[0] - 0.12, at[1] - 0.12, at[2]]),
      [w + 0.24, d + 0.24, hgt + 0.12],
      ctx.unit,
    ),
    fill: "none",
    stroke: "var(--color-ink)",
    ...screenStroke(2),
  });
}

/**
 * The outline of a chosen part framed by `frame`, [at, size], as a part of its own: its box is the outline's (the frame
 * grown as chosenOutline grows it), so it is drawn over what stands behind it and under what stands in front of it.
 * Against what shares its space (the pieces of `body`, the part it frames, and what touches it) it is ordered as `body`
 * is, so what stands up out of the frame (a lamp, a gate's boom raised, a chimney) is drawn over its far edges. The
 * weakest of orders: the scene is sorted as if it were not there, then it is put in (`sortsAs`). With `select`, a
 * target that selects that id. Its key is the body's with `-selected`.
 */
function chosenPart(frame: [Vec3, Vec3], id: string | undefined, body: IsoPart): IsoPart {
  const [[x, y, z], [w, d, hgt]] = frame;
  const at: Vec3 = [x - 0.12, y - 0.12, z];
  const [bx, by, bz] = body.at;
  const outline: IsoPart = {
    at,
    footprint: [w + 0.24, d + 0.24],
    height: hgt + 0.12,
    layer: 0,
    key: body.key && `${body.key}-selected`,
    render: (ctx) => h("g", id === undefined ? null : selectTarget(id), chosenOutline(ctx, ...frame)),
  };
  const min: Vec3 = [bx - at[0], by - at[1], bz - at[2]];
  const height = body.height ?? Infinity;
  return sortsAs.set(outline, { min, max: [min[0] + body.footprint[0], min[1] + body.footprint[1], min[2] + height] });
}

/**
 * `part` with its label at `point`, the point of the part the label refers to, and with `select`, its body (and what
 * stands apart from it, but for what travels) a target that selects the same id; with `selected`, its body outlined.
 * `status` is the part's own (its default where none was given), shown unless the label gives one; leave it out for a
 * part that shows no state. `frame`, [at, size]: the box the outline frames, where the body's own box is not what the
 * reader sees as the part (a station's pad under its machine, a tower's shaft under its cab, a rack with its beacon).
 */
function withLabel(
  part: IsoPart,
  label: IsoPartLabel | undefined,
  point: LabelPoint,
  status?: Status,
  frame: [Vec3, Vec3] = [part.at, [...part.footprint, part.height ?? 0]],
): IsoPart {
  if (!label) return part;
  const id = label.select;
  const target = (p: IsoPart): IsoPart =>
    id === undefined || p.travel ? p : { ...p, render: (ctx) => h("g", selectTarget(id), p.render(ctx)) };
  // the chosen part is outlined round its frame, its body's box unless it says otherwise (what stands apart from it is
  // not framed: a chimney, a mast's rings), by a part of its own placed by the outline's box, which reaches past the
  // body's: in the body's place, something beside it that the body misses would be drawn on the wrong side of the
  // outline. Choosing adds that part, last, and leaves the body as it was: a renderer keeps all the body had (its
  // loops, a glide under way), and the scene orders everything else as it would unchosen
  const body = target(part);
  const outline = label.selected ? [chosenPart(frame, id, part)] : [];
  const flag = (at: Vec3, rise = label.rise) =>
    isoLabel({ ...label, status: label.status ?? status, at, rise, key: part.key && `${part.key}-label` });
  // on a lamp, the label is placed again at the unit it is drawn at, its box 4 px over what reaches past the lamp (on
  // a pole no shorter than isoLabel's 26 px); it sorts as it stands at the lamp's middle
  const atUnit = (lamp: { lamp: Vec3; clear?: number }, unit: number) =>
    flag(
      labelPointAt(lamp, unit),
      label.rise ?? (lamp.clear ? Math.max(26, Math.ceil(lamp.clear * unit) + 4) : undefined),
    );
  const placed: IsoPart = Array.isArray(point)
    ? flag(point)
    : {
        ...flag(point.lamp),
        render: (ctx) => atUnit(point, ctx.unit).render(ctx),
        screen: (ctx) => atUnit(point, ctx.unit).screen!(ctx),
      };
  return { ...body, apart: [...(part.apart ?? []).map(target), placed, ...outline] };
}

export { chosenOutline, chosenPart, labelPointAt, withLabel, type LabelPoint };
