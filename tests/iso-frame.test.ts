// The frame of a scene: `extent` is what it frames at least, and it grows to hold every part, so nothing is cut off.
import { describe, expect, it } from "vitest";
import { isoMast } from "../src/core/iso/mast";
import { isoShed, isoTank, isoTower } from "../src/core/iso/buildings";
import { factoryFloor } from "../src/core/iso/factory-floor";
import { isoBox, isoFloor, isoLabel, isoPipe } from "../src/core/iso/parts";
import { project, type Vec3 } from "../src/core/iso/projection";
import { isoRover } from "../src/core/iso/rover";
import { isoGroup, isoScene, type IsoChild, type IsoPart, type IsoSceneProps } from "../src/core/iso/scene";
import { toHtml } from "../src/core/vnode";
import { yardScene as exampleYard } from "../src/example/yard";
import { liftedBeltScene } from "../src/docs/lifted";
import { worksScene } from "../src/docs/works";
import { yardScene as docsYard } from "../src/docs/yard";
import { docsFloor } from "./fixtures/docs-floor";
import { PIN_FLOORS } from "./fixtures/pinned-drawings";

const viewBox = (props: IsoSceneProps) => String(isoScene(props, "f").attrs.viewBox);
const frame = (props: IsoSceneProps) => {
  const [x, y, w, hgt] = viewBox(props).split(" ").map(Number);
  return { x0: x, y0: y, x1: x + w, y1: y + hgt };
};
const flat = (parts: IsoChild[]): IsoPart[] =>
  parts.flatMap((p) => (Array.isArray(p) ? flat(p) : p ? [p, ...flat(p.apart ?? [])] : []));
/** The frame the scene had before it framed every part: the extent, the floor's slab and the labels. */
const oldFrame = (props: IsoSceneProps) =>
  viewBox({ ...props, parts: flat(props.parts).filter((p) => p.layer === -2 || p.layer === 1) });
/** Whether a world point, `unit` px per unit, lies inside the frame (to the 0.1 px the viewBox is written to). */
const holds = (f: ReturnType<typeof frame>, at: Vec3, unit: number) => {
  const [x, y] = project(at, unit);
  return x >= f.x0 - 0.1 && x <= f.x1 + 0.1 && y >= f.y0 - 0.1 && y <= f.y1 + 0.1;
};

describe("a scene's frame", () => {
  it("is the extent's when every part lies inside it: the docs' and the example's scenes keep their frames", () => {
    const scenes: [string, IsoSceneProps][] = [];
    for (const run of ["idle", "running", "blocked"] as const) {
      scenes.push([`docs yard ${run}`, docsYard({ run, blocked: run === "blocked", load: 0.7, queue: 3 })]);
      for (const stored of [0, 9])
        scenes.push([`works ${run} ${stored}`, worksScene({ run, failing: run === "blocked", stored })]);
      scenes.push([
        `example yard ${run}`,
        exampleYard({
          hall: run,
          hallDetail: "next 02:00",
          run,
          load: 0.67,
          busy: "4/6",
          budgetLeft: 0.68,
          moneyLeft: "$14",
          stored: 7,
          lastStored: "#417",
          moving: run,
          prod: run,
          traffic: 0.5,
          lastHour: 2,
          selected: "budget",
        }),
      ]);
    }
    for (const live of [true, false]) scenes.push([`lifted belt ${live}`, liftedBeltScene({ live })]);
    PIN_FLOORS.forEach((props, i) => scenes.push([`factory floor ${i}`, factoryFloor(props)]));
    scenes.push(["docs floor", { extent: [10, 11.5, 4], label: "The yard", parts: docsFloor() }]);
    for (const [name, props] of scenes) expect(viewBox(props), name).toBe(oldFrame(props));
  });

  it("grows to hold parts that reach past the extent, upward as well: a tall tower, a mast, a drone over them", () => {
    const tower = isoTower({ at: [0, 0, 0], status: "running", load: 0.5 });
    const mast = isoMast({ at: [3, 0, 0], status: "running", traffic: 1, height: 3.5 });
    const shed = isoShed({ at: [0, 3, 0], status: "running" });
    const route: [Vec3, Vec3] = [
      [0, 0, 5],
      [5, 5, 5],
    ];
    const drone = isoRover({ variant: "drone", route, loop: "shuttle", status: "running" });
    for (const floor of [true, false]) {
      const parts = [floor && isoFloor({ size: [6, 6] }), tower, mast, shed, drone];
      const f = frame({ extent: [2, 2, 1], label: "t", unit: 32, parts });
      // every corner of every still part's box, and the drone at both ends of its route
      for (const p of flat(parts).filter((p) => p.layer === 0 && !p.travel)) {
        const [x, y, z] = p.at,
          [w, d] = p.footprint;
        for (const c of [
          [x, y, z + p.height!],
          [x + w, y + d, z],
          [x + w, y, z + p.height!],
          [x, y + d, z + p.height!],
        ] as Vec3[])
          expect(holds(f, c, 32), `${floor ? "with" : "without"} a floor: ${c}`).toBe(true);
      }
      for (const at of route) expect(holds(f, at, 32), `the drone at ${at}`).toBe(true);
    }
  });

  it("holds a part placed by a group where the group puts it", () => {
    const box = isoBox({ at: [0, 0, 0], size: [1, 1, 3] });
    const f = frame({ extent: [1, 1, 1], label: "t", parts: [isoGroup({ at: [4, 0, 0] }, [box])] });
    expect(holds(f, [5, 1, 0], 32)).toBe(true);
    expect(holds(f, [4, 0, 3], 32)).toBe(true);
    expect(holds(f, [5, 0, 3], 32)).toBe(true);
  });

  it("holds the whole of a pipe on the floor, its arrowhead too, and leaves the extent as it is for one inside it", () => {
    for (const points of [
      [
        [0, 0, 0],
        [8, 0, 0],
      ],
      [
        [0, 0, 0],
        [0, -3, 0],
        [-4, -3, 0],
      ],
    ] as [Vec3, Vec3][]) {
      const pipe = isoPipe({ points });
      const f = frame({ extent: [2, 2, 1], label: "t", padding: 0, parts: [pipe] });
      for (const at of points) expect(holds(f, at, 32), `${at}`).toBe(true);
      // the arrowhead, 7 px back from the end and 3.5 px either side of the line, inside the frame with its padding
      const node = isoScene({ extent: [2, 2, 1], label: "t", padding: 0, parts: [pipe] }, "f");
      const g = frame({ extent: [2, 2, 1], label: "t", parts: [pipe] });
      const head = JSON.stringify(node).match(/translate\((-?[\d.]+) (-?[\d.]+)\) rotate\((-?[\d.]+)\)/)!;
      const [ex, ey, deg] = head.slice(1).map(Number);
      const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
      for (const n of [-3.5, 3.5]) {
        const [x, y] = [ex - 7 * c - n * s, ey - 7 * s + n * c];
        expect(x >= g.x0 && x <= g.x1 && y >= g.y0 && y <= g.y1, `head corner ${x} ${y}`).toBe(true);
      }
    }
    const inside = isoPipe({
      points: [
        [0.5, 0.5, 0],
        [3, 0.5, 0],
        [3, 2.5, 0],
      ],
    });
    expect(viewBox({ extent: [4, 3, 2], label: "t", parts: [inside] })).toBe(
      viewBox({ extent: [4, 3, 2], label: "t", parts: [] }),
    );
    // along the extent's edges and into its corners: the frame does not grow by the stroke
    for (const points of [
      [
        [0, 0, 0],
        [4, 0, 0],
      ],
      [
        [0, 3, 0],
        [0, 0, 0],
      ],
      [
        [4, 0, 0],
        [4, 3, 0],
      ],
    ] as [Vec3, Vec3][])
      expect(viewBox({ extent: [4, 3, 1], label: "t", parts: [isoPipe({ points })] })).toBe(
        viewBox({ extent: [4, 3, 1], label: "t", parts: [] }),
      );
  });

  it("stands still as a label's second line changes, when the label keeps room for its widest (`details`)", () => {
    // a label that reaches past the extent grows the frame: one whose detail ticks would move the whole drawing
    // (in PanZoom, rescale it with `fit`) each time its words changed width
    const scenes = [
      (detail: string, details?: string[]) =>
        isoScene(
          {
            extent: [6, 4, 2],
            label: "Cache",
            parts: [
              isoFloor({ size: [6, 4] }),
              isoTank({ at: [4, 0.5, 0], level: 0.4, label: { title: "Cache", detail, details } }),
            ],
          },
          "f",
        ),
      (detail: string, details?: string[]) =>
        isoScene(
          {
            extent: [6, 4, 2],
            label: "Hall",
            parts: [isoFloor({ size: [6, 4] }), isoShed({ at: [4, 2, 0], label: { title: "Hall", detail, details } })],
          },
          "f",
        ),
      // a hand-placed one, hanging to the left past the extent's edge, with a second line only some of the time
      (detail: string, details?: string[]) =>
        isoScene(
          {
            extent: [3, 3, 1],
            label: "Gate",
            parts: [isoLabel({ at: [0, 3, 0], title: "Gate", side: "left", detail: detail || undefined, details })],
          },
          "f",
        ),
    ];
    const words = ["40%", "1,204 hits/s", "1,248 cores busy", ""];
    for (const scene of scenes) {
      const frames = words.map((detail) => scene(detail, ["40%", "1,204 hits/s", "1,248 cores busy"]).attrs);
      for (const f of frames) {
        expect(f.viewBox).toBe(frames[0].viewBox);
        expect(f.width).toBe(frames[0].width);
      }
      // without it, the label takes the room its words take now, as before
      expect(scene("40%").attrs.viewBox).not.toBe(scene("1,248 cores busy").attrs.viewBox);
      // and the plate itself is drawn for the words it shows
      const plate = (detail: string, details?: string[]) =>
        toHtml(scene(detail, details)).match(/<rect[^>]*fill="var\(--color-surface\)"[^>]*>/g);
      expect(plate("40%", ["1,248 cores busy"])).toEqual(plate("40%"));
    }
  });

  it("leaves the extent as it is for parts inside it, and frames a part without a height by its footprint", () => {
    const inside = viewBox({ extent: [4, 3, 2], label: "t", parts: [isoBox({ at: [1, 1, 0], size: [1, 1, 1] })] });
    expect(inside).toBe(viewBox({ extent: [4, 3, 2], label: "t", parts: [] }));
    const flatPart: IsoPart = { at: [6, 0, 0], footprint: [1, 1], layer: 0, render: () => ({}) as never };
    expect(holds(frame({ extent: [1, 1, 1], label: "t", parts: [flatPart] }), [7, 1, 0], 32)).toBe(true);
  });
});
