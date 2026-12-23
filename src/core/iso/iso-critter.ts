/**
 * A critter standing in a scene: the worker `critter()` draws from a name, on the floor beside the machine it works
 * at. In a file of its own, so a scene without critters does not install the critter kit.
 */
import { critter, type CritterProps } from "../critter/critter";
import { CRITTER_PX, type CritterSize } from "../critter/critter-kit";
import type { Status } from "../status";
import { hitBox, selectHit, selectTarget, type HitBox } from "../ui/selectable";
import { h } from "../vnode";
import { checkNumber, checkPoint, checkStatus, checkText } from "./iso-internal";
import { add } from "./iso-math";
import { project, type Vec3 } from "./projection";
import type { IsoPart } from "./scene";

export interface IsoCritterProps extends Pick<
  CritterProps,
  "name" | "seed" | "pose" | "kind" | "traits" | "kit" | "paint" | "still"
> {
  /** Far-bottom corner of the square it stands in, a third of `size` on a side: its feet are on the middle of it. */
  at?: Vec3;
  /** Default "idle". Owns its chest lamp and whether anything moves, as on any critter: only `running` loops. */
  status?: Status;
  /**
   * The side of the square it is drawn in, in world units, more than 0: it stands a little under that tall. Default
   * 1.5, the 48 px critter line for line at the scene's default `unit` of 32. It scales with the scene's `unit`, and
   * is drawn in the detail of the critter size nearest to what that comes to.
   */
  size?: number;
  /**
   * A press on it selects this id (`onSelect`), as a press on a labelled part's body does. It is not a stop for the
   * keyboard: give the same id a button too (an `isoLabel` with `select`, or a list beside the scene).
   */
  select?: string;
  /**
   * Fix the draw order by hand: a number compared with the middle (x + y + z) of every other object's box, higher
   * drawn in front. Leave it out and the scene sorts by boxes, which is right unless parts intersect.
   */
  depth?: number;
  key?: string;
}

/** The critter's own drawing is 48 × 48, its feet on a ground line 44 down the middle. */
const VIEW = 48;
const FEET: [number, number] = [24, 44];
/** The share of the drawing's width its body takes, about the middle: what a press must land on. */
const BODY = 0.6;
/** The critter size whose own pixels are nearest to `px`, so a line stays about 1 px wide at any `unit`. */
const sizeFor = (px: number): CritterSize => (px < 28 ? "sm" : px < 40 ? "md" : px < 72 ? "lg" : "xl");

/**
 * A critter standing on the floor: the worker beside its station, in the pose of what it is doing. The same name
 * draws the same critter as `critter()` does anywhere else on the page, whole (`crop: "full"`) and at the scene's
 * scale. Decoration, as beside a visible name: say who it is in a label or a list.
 */
export function isoCritter({
  at = [0, 0, 0],
  name,
  status: given,
  size = 1.5,
  select,
  depth,
  key,
  ...look
}: IsoCritterProps): IsoPart {
  const status = given ?? "idle";
  checkPoint("isoCritter", "at", at);
  checkText("isoCritter", "name", name);
  checkStatus("isoCritter", "status", status);
  checkNumber("isoCritter", "size", size, 0, true);
  if (select !== undefined) checkText("isoCritter", "select", select);
  const foot = size / 3;
  /** Where its drawing's square stands on screen, and how many pixels one of the drawing's 48 units takes. */
  const place = (unit: number, offset: Vec3) => {
    const [x, y] = project(add(offset, [at[0] + foot / 2, at[1] + foot / 2, at[2]]), unit);
    const u = (size * unit) / VIEW;
    return { left: x - FEET[0] * u, top: y - FEET[1] * u, u };
  };
  return {
    at,
    footprint: [foot, foot],
    height: size,
    layer: 0,
    depth,
    key,
    // the square it is drawn in is wider than the square it stands in: the scene frames the drawing
    screen: ({ unit, offset }) => {
      const { left, top, u } = place(unit, offset);
      return [left, top, left + VIEW * u, top + VIEW * u];
    },
    render: ({ unit, offset }) => {
      const { left, top, u } = place(unit, offset);
      const drawn = sizeFor(size * unit);
      const figure = critter({ ...look, name, status, size: drawn, crop: "full" });
      // its size comes from the transform, not from the `size-*` class a critter on the page carries (in rem)
      const { class: _sized, ...attrs } = figure.attrs;
      const scale = (VIEW * u) / CRITTER_PX[drawn];
      const body: HitBox = [
        left + ((1 - BODY) / 2) * VIEW * u,
        top + 0.1 * VIEW * u,
        left + ((1 + BODY) / 2) * VIEW * u,
        top + FEET[1] * u,
      ];
      return h(
        "g",
        select === undefined ? null : selectTarget(select),
        select !== undefined && selectHit(hitBox(body).map(Math.round) as HitBox),
        h(
          "g",
          { transform: `translate(${left.toFixed(1)} ${top.toFixed(1)}) scale(${+scale.toFixed(4)})` },
          { ...figure, attrs },
        ),
      );
    },
  };
}
