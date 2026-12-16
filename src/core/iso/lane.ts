import { STATUS_META, type Status } from "../status";
import { SELECT_RING_CLASS, selectButton, selectTarget } from "../ui/selectable";
import { h } from "../vnode";
import { drawBox } from "./parts";
import { add, project, silhouette, type Vec3 } from "./projection";
import type { IsoPart } from "./scene";

const SIZE = 0.36;
const STEP = 230; // ms: the short first leg of a move; the main leg takes twice as long (690 ms in all)

export interface IsoLaneCrate {
  /** Identity. A crate with the same id glides to its new position when `at` changes. */
  id: string;
  /** Where it rests: the far-bottom corner of the crate, in the same space as the lane's `at`. */
  at: Vec3;
  /** The axis it travels last, i.e. the direction of the belt it arrives on. Default "x". */
  arrive?: "x" | "y";
  status?: Status;
  /** Draw it solid, with a pennant. Use for the one item the reader is following. */
  highlight?: boolean;
  /** Draws "+N" above it: how many more crates are piled in the same spot. */
  more?: number;
  /** Buried in a pile. It keeps its place, so it can glide out when its turn comes, but draws nothing. */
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
  /** How far above the surface crates are visible. Default 1.3. */
  height?: number;
  /** Every tracked crate on the floor, not only the ones resting here. Pass the same list to each lane. */
  crates: IsoLaneCrate[];
  /**
   * Each crate selects its id when clicked (see `attachSelect`). The lane a crate rests in makes it a button; its
   * copies in the other lanes only answer the pointer, so the keyboard reaches each crate once.
   */
  selectable?: boolean;
  depth?: number;
  key?: string;
}

/**
 * A window onto tracked crates: it draws all of them, but only what is inside the volume above its surface
 * shows. Put one over each belt and pad and give them all the same list. A crate that moves between two lanes
 * is then visible on both and hidden in between, so it goes into a machine and comes out the other side.
 */
export function isoLane({ at, size, height = 1.3, crates, selectable, depth, key }: IsoLaneProps): IsoPart {
  return {
    at,
    footprint: size,
    // what is really there is a row of crates; the taller volume only clips them
    height: Math.min(height, 0.36),
    layer: 0,
    depth,
    key,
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
      const [tx, ty] = project([SIZE / 2, SIZE / 2, SIZE], unit);
      const move = (delay: number, ms: number) => `transform ${ms}ms cubic-bezier(0.45, 0, 0.55, 1) ${delay}ms`;
      const shift = ([sx, sy]: number[]) => `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
      // a crate belongs to the lane its middle rests over: there it is a button, elsewhere only drawing
      const home = ([cx, cy]: Vec3) =>
        cx + SIZE / 2 >= x && cx + SIZE / 2 < x + w && cy + SIZE / 2 >= y && cy + SIZE / 2 < y + d;
      const frame = (grow: number) =>
        silhouette([-grow, -grow, 0], [SIZE + grow * 2, SIZE + grow * 2, SIZE + grow], unit);
      return h(
        "g",
        { "clip-path": `url(#${clip})` },
        h("clipPath", { id: clip }, h("polygon", { points: outline })),
        // nearest last, so a crate further back in a queue never covers the one in front of it. In a flowing line
        // the order hardly changes (the front crate of one queue becomes the back crate of the next), which keeps
        // the elements in place, and so their glides.
        [...crates]
          .sort((a, b) => a.at[0] + a.at[1] + a.at[2] - (b.at[0] + b.at[1] + b.at[2]))
          .map((c) => {
            const [cx, cy, cz] = add(offset, c.at);
            const alongX = (c.arrive ?? "x") === "x";
            const meta = STATUS_META[c.status ?? "queued"];
            const tone = meta.tone;
            const button = selectable && !c.hidden && home([cx, cy, cz]);
            const name = c.label ?? `${c.id}, ${meta.label.toLowerCase()}${c.more ? `, and ${c.more} more` : ""}`;
            // Three nested moves, one per world axis, so a crate turns corners instead of cutting across.
            return h(
              "g",
              {
                key: c.id,
                ...(selectable && !c.hidden
                  ? button
                    ? selectButton(c.id, name, c.selected)
                    : selectTarget(c.id)
                  : {}),
                style: {
                  transform: shift(project([cx, 0, 0], unit)),
                  transition: alongX ? move(STEP, STEP * 2) : move(0, STEP),
                },
              },
              h(
                "g",
                {
                  style: {
                    transform: shift(project([0, cy, 0], unit)),
                    transition: alongX ? move(0, STEP) : move(STEP, STEP * 2),
                  },
                },
                h(
                  "g",
                  { style: { transform: shift(project([0, 0, cz], unit)), transition: move(STEP, STEP * 2) } },
                  !c.hidden && {
                    ...drawBox(local, {
                      size: [SIZE, SIZE, SIZE],
                      tone: c.highlight ? "signal" : tone,
                      top: c.highlight ? "solid" : "tint",
                      left: c.highlight ? "solid" : "tint",
                      right: "hatch",
                    }),
                    key: "box",
                  },
                  !c.hidden &&
                    !!c.more &&
                    h(
                      "text",
                      {
                        key: "more",
                        x: tx,
                        y: ty - 5,
                        "text-anchor": "middle",
                        stroke: "var(--color-surface)",
                        "stroke-width": 3,
                        "paint-order": "stroke",
                        class: "num fill-ink text-[9px] font-medium",
                      },
                      `+${c.more}`,
                    ),
                  c.highlight &&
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
                  !c.hidden &&
                    c.selected &&
                    h("polygon", {
                      key: "selected",
                      points: frame(0.07),
                      fill: "none",
                      stroke: "var(--color-ink)",
                      "stroke-width": 1.5,
                    }),
                  button &&
                    h("polygon", {
                      key: "ring",
                      points: frame(0.15),
                      fill: "none",
                      stroke: "var(--color-info)",
                      "stroke-width": 2,
                      class: SELECT_RING_CLASS,
                    }),
                ),
              ),
            );
          }),
      );
    },
  };
}
