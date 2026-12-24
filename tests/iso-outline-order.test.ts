// A chosen part's ink outline frames more than its body's box (a pad station to its machine's height, a tower round
// its cab), so it takes a place of its own in the draw order, by the outline's box: it is drawn over what stands wholly
// behind it and under what stands wholly in front of it, even where the body misses that neighbour on screen.
import { describe, expect, it } from "vitest";
import { isoShed, isoTower } from "../src/core/iso/buildings";
import { factoryFloor } from "../src/core/iso/factory-floor";
import { isoBox, isoFloor } from "../src/core/iso/parts";
import type { VNode } from "../src/core/vnode";
import type { Vec3 } from "../src/core/iso/projection";
import { isoRack } from "../src/core/iso/rack";
import { drawOrder, isoGroup, relate, type IsoBox, type IsoPart } from "../src/core/iso/scene";
import { isoStation } from "../src/core/iso/station";

const boxOf = (p: IsoPart): IsoBox => ({
  min: p.at,
  max: [p.at[0] + p.footprint[0], p.at[1] + p.footprint[1], p.at[2] + (p.height ?? Infinity)],
});
/** The outline's box: the frame grown 0.12 round it and over it, as chosenOutline draws it. */
const grown = ([x, y, z]: Vec3, [w, d, hgt]: Vec3): IsoBox => ({
  min: [x - 0.12, y - 0.12, z],
  max: [x + w + 0.12, y + d + 0.12, z + hgt + 0.12],
});
const keys = (parts: IsoPart[]) => drawOrder(parts).map((p) => p.key);
const ctx = { unit: 32, pid: "t", offset: [0, 0, 0] as Vec3 };

describe("a chosen part's outline in the draw order", () => {
  for (const variant of ["arm", "scanner", "gate"] as const)
    for (const towerAt of [
      [2.5, 5.5, 0],
      [5.5, 2.5, 0],
    ] as Vec3[])
      it(`is drawn over a tower wholly behind it, at a chosen ${variant} station (tower at ${towerAt})`, () => {
        const st = isoStation({
          at: [4, 4, 0],
          size: [1.8, 1.6, 1.2],
          variant,
          status: "running",
          label: { title: "S", selected: true },
          key: "st",
        });
        const tw = isoTower({ at: towerAt, size: [1.2, 1.2, 2.6], load: 0.5, status: "running", key: "tw" });
        // framed to the machine's height (an arm's, 1.3), the outline's box is wholly in front of the tower
        const frame = grown([4, 4, 0], [1.8, 1.6, variant === "arm" ? 1.3 : 1.2]);
        expect(relate(frame, boxOf(tw))).toBe(1);
        const order = keys([isoFloor({ size: [8, 8] }), st, tw]);
        expect(order.indexOf("tw"), order.join(" ")).toBeLessThan(order.indexOf("st-selected"));
      });

  it("is drawn under a shed wholly in front of it, round a chosen tower", () => {
    const tw = isoTower({
      at: [4, 4, 0],
      size: [1.2, 1.2, 2.6],
      load: 0.5,
      status: "running",
      label: { title: "T", selected: true },
      key: "tw",
    });
    const sh = isoShed({ at: [2, 5.5, 0], size: [2, 1.8, 1], status: "running", key: "sh" });
    expect(relate(grown([3.88, 3.88, 0], [1.44, 1.44, 2.6]), boxOf(sh))).toBe(-1);
    const order = keys([isoFloor({ size: [8, 8] }), tw, sh]);
    expect(order).toContain("tw-selected");
    for (const piece of ["sh", "sh-chimney", "sh-lamp"])
      expect(order.indexOf(piece), order.join(" ")).toBeGreaterThan(order.indexOf("tw-selected"));
  });

  it("comes just after its body, before what stands up out of its frame (a lamp, a boom raised, a chimney)", () => {
    // as it was drawn in its body's place: over the body, under the pieces drawn apart from it
    const label = { title: "It", select: "it", selected: true };
    const chosen: IsoPart[] = [
      isoTower({ at: [1, 1, 0], status: "running", label, key: "p" }),
      isoShed({ at: [1, 1, 0], status: "running", label, key: "p" }),
      isoRack({ at: [1, 1, 0], count: 2, status: "running", stacker: true, label, key: "p" }),
      ...(["machine", "press", "scanner", "arm", "dock", "gate"] as const).flatMap((variant) =>
        (["running", "idle"] as const).map((status) => isoStation({ at: [1, 1, 0], variant, status, label, key: "p" })),
      ),
    ];
    for (const part of chosen) {
      const order = keys([isoFloor({ size: [6, 6] }), part]);
      expect(order.indexOf("p-selected"), order.join(" ")).toBe(order.indexOf("p") + 1);
    }
  });

  it("comes just after its body wherever the part stands, and in a group", () => {
    // its box is worked out again from its own place, which put its centre a rounding error before its body's at some
    // places (a station at x 0, or at 0, 0 in a group): it was drawn first, under the pad
    const label = { title: "It", select: "it", selected: true };
    for (const variant of ["machine", "press", "scanner", "arm", "dock", "gate"] as const) {
      for (let x = 0; x <= 3; x += 0.25)
        for (let y = 0; y <= 3; y += 0.25) {
          const order = keys([isoStation({ at: [x, y, 0], variant, status: "running", label, key: "p" })]);
          expect(order.indexOf("p-selected"), `${variant} at ${x}, ${y}: ${order}`).toBe(order.indexOf("p") + 1);
        }
      const station = isoStation({ variant, size: [1.8, 1.6, 1.2], status: "running", label, key: "p" });
      const drawn = (isoGroup({ at: [4, 4, 0], key: "g" }, [station]).render(ctx) as VNode).children as VNode[];
      const inGroup = drawn.map((n) => n.key);
      expect(inGroup.indexOf("k:p-selected"), `${variant} in a group: ${inGroup}`).toBe(inGroup.indexOf("k:p") + 1);
    }
  });

  it("keeps to the side of each neighbour that its box puts it on, swept round chosen stations and a tower", () => {
    const label = { title: "C", selected: true };
    const chosen: [string, IsoPart, IsoBox][] = [
      ...(["arm", "scanner", "gate"] as const).map((variant): [string, IsoPart, IsoBox] => [
        variant,
        isoStation({ at: [4, 4, 0], size: [1.8, 1.6, 1.2], variant, status: "running", label, key: "c" }),
        grown([4, 4, 0], [1.8, 1.6, variant === "arm" ? 1.3 : 1.2]),
      ]),
      [
        "tower",
        isoTower({ at: [4, 4, 0], size: [1.2, 1.2, 2.6], load: 0.5, status: "running", label, key: "c" }),
        grown([3.88, 3.88, 0], [1.44, 1.44, 2.6]),
      ],
    ];
    const neighbours: [string, (at: Vec3) => IsoPart][] = [
      ["tower", (at) => isoTower({ at, size: [1, 1, 2.4], status: "running", key: "n" })],
      ["rack", (at) => isoRack({ at, count: 2, status: "running", key: "n" })],
      ["machine", (at) => isoStation({ at, size: [1.2, 1.2, 1.3], status: "running", key: "n" })],
      ["shed", (at) => isoShed({ at, size: [1.6, 1.4, 1], status: "running", key: "n" })],
      ["box", (at) => isoBox({ at, size: [0.8, 0.8, 1.6], key: "n" })],
    ];
    const pieces = (p: IsoPart) => [p, ...(p.apart ?? [])].filter((q) => q.layer === 0 && !q.travel);
    let checked = 0;
    for (const [name, part, outline] of chosen) {
      const own = pieces(part).map(boxOf);
      for (const [kind, make] of neighbours)
        for (let gx = 0; gx <= 20; gx++)
          for (let gy = 0; gy <= 20; gy++) {
            const n = make([1.5 + gx * 0.25, 1.5 + gy * 0.25, 0]);
            const theirs = pieces(n);
            // only where the two stand apart: nothing of the neighbour in the space the chosen part's pieces take up,
            // nor in its outline's
            if (theirs.some((q) => [outline, ...own].some((b) => relate(b, boxOf(q)) === null))) continue;
            const facing = theirs.filter((q) => relate(outline, boxOf(q)));
            if (!facing.length) continue;
            const order = keys([part, n]);
            const at = order.indexOf("c-selected");
            for (const q of facing) {
              const side = relate(outline, boxOf(q));
              const where = order.indexOf(q.key);
              expect(side === -1 ? where > at : where < at, `${name}, ${kind} ${q.key} at ${n.at}: ${order}`).toBe(
                true,
              );
              checked++;
            }
          }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it("is a part of its own on FactoryFloor too, that selects its station", () => {
    for (const variant of ["machine", "scanner", "arm", "gate", "dock"] as const) {
      const { parts } = factoryFloor({
        stations: [
          { id: "a", label: "A", status: "running", variant },
          { id: "b", label: "B", status: "idle" },
        ],
        selected: "a",
        selectable: true,
      });
      const station = parts.find((p): p is IsoPart => !!p && !Array.isArray(p) && p.key === "a")!;
      const outline = station.apart!.find((p) => p.key === "a-selected")!;
      expect(outline, variant).toBeDefined();
      expect(outline.render({ unit: 32, pid: "f", offset: [0, 0, 0] }).attrs["data-select"]).toBe("a");
      const order = drawOrder(parts).map((p) => p.key);
      expect(order.indexOf("a-selected"), variant).toBe(order.indexOf("a") + 1);
    }
  });
});
