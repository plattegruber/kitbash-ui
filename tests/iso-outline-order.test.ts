// A chosen part's ink outline frames more than its body's box (a pad station to its machine's height, a tower round
// its cab), so it takes a place of its own in the draw order, by the outline's box: it is drawn over what stands wholly
// behind it and under what stands wholly in front of it, even where the body misses that neighbour on screen.
import { describe, expect, it } from "vitest";
import { isoShed, isoTank, isoTower } from "../src/core/iso/buildings";
import { isoCrane } from "../src/core/iso/crane";
import { factoryFloor } from "../src/core/iso/factory-floor";
import { isoBox, isoConveyor, isoFloor } from "../src/core/iso/parts";
import { isoRover } from "../src/core/iso/rover";
import type { VNode } from "../src/core/vnode";
import type { Vec3 } from "../src/core/iso/projection";
import { isoRack } from "../src/core/iso/rack";
import { drawOrder, isoGroup, relate, type IsoBox, type IsoChild, type IsoPart } from "../src/core/iso/scene";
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
const keys = (parts: IsoChild[]) => drawOrder(parts).map((p) => p.key);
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

// Round 7's outline is the weakest of orders: it changes no other order. Ordered among the rest by its grown box beside a
// belt (as its body against the belt, which its grown box reaches into; by that box against the belt's crates and what
// crosses over the belt behind it), it closed a loop that the sorter broke at the belt: crates were drawn under it.
describe("a chosen part's outline orders nothing else", () => {
  const label = (selected: boolean) => ({ title: "It", selected });
  /** The keys a scene draws in, but for the outlines. */
  const rest = (parts: IsoChild[]) => keys(parts).filter((k) => !k?.endsWith("-selected"));
  /** Each copy of `belt`'s crates comes after the belt. */
  const cratesAfter = (order: (string | undefined)[], belt: string, what = "") => {
    const crates = order.filter((k) => new RegExp(`^${belt}-crate\\d+(-\\d+)?$`).test(k ?? ""));
    expect(crates.length, order.join(" ")).toBeGreaterThan(0);
    for (const c of crates)
      expect(order.indexOf(c), `${what} ${c}: ${order.join(" ")}`).toBeGreaterThan(order.indexOf(belt));
  };
  /** Chosen or not, the scene draws everything else the same, in the same order. */
  const same = (make: (selected: boolean) => IsoChild[], what: string) => {
    const [on, off] = [rest(make(true)), rest(make(false))];
    expect(on, what).toEqual(off);
  };

  // an arm station beside the belt it picks from, under a gantry crane; a tower beside a default belt
  const sceneA = (selected: boolean) => [
    isoFloor({ size: [7, 7] }),
    isoConveyor({
      at: [2.4, 1.8, 0],
      axis: "y",
      length: 3.6,
      width: 1,
      items: 2,
      period: 4,
      status: "running",
      key: "b0",
    }),
    isoStation({
      at: [0.8, 3.9, 0],
      size: [1.6, 1.4, 1.2],
      variant: "arm",
      status: "running",
      label: { title: "Pick", selected },
      key: "ch",
    }),
    isoCrane({
      at: [0.3, 1.8, 0],
      span: 5.6,
      width: 2.6,
      height: 3,
      status: "running",
      carrying: "info",
      period: 6,
      key: "cr",
    }),
  ];
  const sceneB = (selected: boolean, big = false) => [
    isoFloor({ size: [6, 6] }),
    isoTower({
      at: [2, 2, 0],
      size: big ? [1.8, 1.6, 2.6] : [1.2, 1.2, 2.6],
      load: 0.5,
      status: "running",
      label: { title: "tw", selected },
      key: "b",
    }),
    big
      ? isoConveyor({ at: [0.8, 3.6, 0], axis: "x", length: 4.5, status: "running", items: 4, period: 4, key: "by" })
      : isoConveyor({ at: [1, 3.2, 0], axis: "x", length: 3.2, status: "running", items: 3, period: 4, key: "by" }),
  ];

  it("keeps a belt's crates over their belt beside a chosen arm station under a crane, and a chosen tower", () => {
    expect(keys(sceneA(true))).toContain("ch-selected");
    cratesAfter(keys(sceneA(true)), "b0");
    same(sceneA, "scene A");
    for (const big of [false, true]) {
      expect(keys(sceneB(true, big))).toContain("b-selected");
      cratesAfter(keys(sceneB(true, big)), "by");
      same((s) => sceneB(s, big), `scene B${big ? ", the larger tower" : ""}`);
    }
  });

  // every kind of chosen part, its near face (+x or +y) against a belt, with a crane's trolley or a slab crossing over the
  // belt behind it, or nothing
  const kinds: [string, (at: Vec3, selected: boolean) => IsoPart][] = [
    ...(["machine", "press", "scanner", "arm", "gate"] as const).map(
      (variant): [string, (at: Vec3, s: boolean) => IsoPart] => [
        variant,
        (at, s) => isoStation({ at, size: [1.6, 1.4, 1.2], variant, status: "running", label: label(s), key: "c" }),
      ],
    ),
    ["shed", (at, s) => isoShed({ at, size: [1.6, 1.4, 1], status: "running", label: label(s), key: "c" })],
    [
      "tank",
      (at, s) => isoTank({ at, radius: 0.7, height: 1.4, level: 0.5, status: "running", label: label(s), key: "c" }),
    ],
    [
      "tower",
      (at, s) => isoTower({ at, size: [1.2, 1.2, 2.6], load: 0.5, status: "running", label: label(s), key: "c" }),
    ],
    ["rack", (at, s) => isoRack({ at, count: 2, status: "running", label: label(s), key: "c" })],
  ];
  /** `[x, y, z]`, or with `flip` the same with x and y swapped: the scene along +y rather than +x. */
  const turn = ([x, y, z]: Vec3, flip: boolean): Vec3 => (flip ? [y, x, z] : [x, y, z]);
  const besideBelt =
    (kind: (at: Vec3, s: boolean) => IsoPart, flip: boolean, width: number, over: string) => (selected: boolean) => {
      const axis = flip ? "x" : "y";
      const size = kind([0, 0, 0], false).footprint;
      // its near face along the belt's far side, at 2.4
      const at = turn([2.4 - size[flip ? 1 : 0], 3.9, 0], flip);
      return [
        isoFloor({ size: [8, 8] }),
        isoConveyor({
          at: turn([2.4, 1.8, 0], flip),
          axis,
          length: 3.6 + size[flip ? 0 : 1],
          width,
          items: 3,
          period: 4,
          status: "running",
          key: "bl",
        }),
        kind(at, selected),
        over === "crane" &&
          isoCrane({
            at: turn([0.3, 1.8, 0], flip),
            axis: flip ? "y" : "x",
            span: 5.6,
            width: 2.6,
            height: 3,
            status: "running",
            carrying: "info",
            period: 6,
            key: "cr",
          }),
        over === "slab" && isoBox({ at: turn([0.2, 2.9, 1], flip), size: turn([5.5, 0.6, 0.2], flip), key: "slab" }),
      ];
    };

  it("keeps a belt's crates over their belt beside every kind of chosen part, and changes nothing else", () => {
    let checked = 0;
    const older: string[] = [];
    for (const [name, kind] of kinds)
      for (const flip of [false, true])
        for (const width of [0.5, 0.7, 1])
          for (const over of ["crane", "slab", "none"]) {
            const make = besideBelt(kind, flip, width, over);
            const what = `${name} along ${flip ? "+y" : "+x"}, width ${width}, ${over} over the belt`;
            const order = keys(make(true));
            expect(order, what).toContain("c-selected");
            try {
              cratesAfter(keys(make(false)), "bl", `${what}, not chosen`);
            } catch {
              older.push(what);
              continue;
            }
            cratesAfter(order, "bl", what);
            same(make, what);
            checked++;
          }
    // A part that stands taller than the slab and the trolley's load beside the belt (a press's head, a tower, a rack)
    // closes the same loop with its own body, chosen or not: three boxes each partly in front of the next, which have no
    // right order. There choosing it changes nothing either.
    expect(older.filter((w) => !/^(press|tower|rack) .* (crane|slab) over/.test(w))).toEqual([]);
    expect(checked + older.length).toBe(kinds.length * 2 * 3 * 3);
  });

  it("keeps a cart on a deck over the deck, pressed against a chosen machine", () => {
    for (const gap of [0, 0.05, 0.1]) {
      const make = (selected: boolean) => [
        isoStation({ at: [2, 2, 0], size: [1.8, 1.6, 1.2], status: "running", label: label(selected), key: "b" }),
        isoBox({ at: [-1, 3.6, 0], size: [6, 2, 0.4], key: "deck" }),
        isoRover({
          route: [
            [-0.8, 3.9 + gap, 0.4],
            [4.5, 3.9 + gap, 0.4],
          ],
          loop: "shuttle",
          period: 4,
          status: "running",
          key: "m",
        }),
      ];
      const order = keys(make(true));
      const carts = order.filter((k) => /^m(-\d+)?$/.test(k ?? ""));
      expect(carts.length).toBeGreaterThan(0);
      for (const c of carts)
        expect(order.indexOf(c), `gap ${gap}: ${order.join(" ")}`).toBeGreaterThan(order.indexOf("deck"));
      same(make, `deck, gap ${gap}`);
    }
  });

  it("lets something pass it only over what it cannot cover, swept round chosen stations and a tower", () => {
    // where a neighbour must be drawn under the outline and the pieces that stand up out of its frame over it, though
    // the neighbour comes after them, the neighbour moves before those pieces, which it never overlaps on screen: the
    // picture of everything but the outline is the same
    const chosen: [string, (s: boolean) => IsoPart][] = [
      ...(["arm", "scanner", "gate"] as const).map((variant): [string, (s: boolean) => IsoPart] => [
        variant,
        (s) =>
          isoStation({ at: [4, 4, 0], size: [1.8, 1.6, 1.2], variant, status: "running", label: label(s), key: "c" }),
      ]),
      [
        "tower",
        (s) =>
          isoTower({ at: [4, 4, 0], size: [1.2, 1.2, 2.6], load: 0.5, status: "running", label: label(s), key: "c" }),
      ],
    ];
    const neighbours: [string, (at: Vec3) => IsoPart][] = [
      ["tower", (at) => isoTower({ at, size: [1, 1, 2.4], status: "running", key: "n" })],
      ["rack", (at) => isoRack({ at, count: 2, status: "running", key: "n" })],
      ["shed", (at) => isoShed({ at, size: [1.6, 1.4, 1], status: "running", key: "n" })],
      ["box", (at) => isoBox({ at, size: [0.8, 0.8, 1.6], key: "n" })],
    ];
    const all = (ps: IsoPart[]): IsoPart[] => ps.flatMap((p) => [p, ...all(p.apart ?? [])]);
    // the box of a piece, or for a copy of one that travels, all the space it passes through
    const space = (parts: IsoPart[], key: string): IsoBox => {
      const p = all(parts).find((q) => q.key === key || q.key === key.replace(/-\d+$/, ""))!;
      if (!p.travel) return boxOf(p);
      const boxes = Array.from({ length: 101 }, (_, k) => p.travel!.pose(k / 100)).map(({ at, size }) => ({
        min: at,
        max: [at[0] + size[0], at[1] + size[1], at[2] + size[2]] as Vec3,
      }));
      return {
        min: [0, 1, 2].map((k) => Math.min(...boxes.map((b) => b.min[k]))) as Vec3,
        max: [0, 1, 2].map((k) => Math.max(...boxes.map((b) => b.max[k]))) as Vec3,
      };
    };
    let moved = 0;
    for (const [name, make] of chosen)
      for (const [kind, put] of neighbours)
        for (let gx = 0; gx <= 20; gx++)
          for (let gy = 0; gy <= 20; gy++) {
            const scene = (s: boolean) => [make(s), put([1.5 + gx * 0.25, 1.5 + gy * 0.25, 0])];
            const [on, off] = [rest(scene(true)), rest(scene(false))] as string[][];
            expect([...on].sort()).toEqual([...off].sort());
            if (on.join() === off.join()) continue;
            moved++;
            for (let a = 0; a < on.length; a++)
              for (let b = a + 1; b < on.length; b++) {
                if (off.indexOf(on[a]) < off.indexOf(on[b])) continue;
                const what = `${name}, ${kind} at ${scene(false)[1].at}: ${on[a]} and ${on[b]}, ${on} | ${off}`;
                expect(relate(space(scene(false), on[a]), space(scene(false), on[b])), what).toBe(0);
              }
          }
    // (a few: most neighbours keep their place)
    expect(moved).toBeLessThan(40);
  });

  // A belt that runs behind a chosen part and turns down its far side: every crate copy sweeps space both behind the
  // outline and, by its centre, round it, but stands wholly behind it at every moment. Weighed by the space each copy
  // sweeps, the outline went under them all (several places before its body), and each crate passing behind the part
  // covered its frame; weighed where each stands while it is shown, it is drawn over them, just after its body.
  it("is drawn over a belt that turns round behind the chosen part, and its crates", () => {
    for (const [name, kind] of kinds)
      for (const turn of ["x", "y"])
        for (const width of [0.7, 1])
          for (const items of [4, 8]) {
            const make = (selected: boolean) => [
              isoFloor({ size: [8, 6], at: [-0.5, -0.5, 0] }),
              isoConveyor({
                points:
                  turn === "x"
                    ? [
                        [1, 3.2, 0],
                        [1, 0.4, 0],
                        [5.7, 0.4, 0],
                      ]
                    : [
                        [5.7, 0.4, 0],
                        [1, 0.4, 0],
                        [1, 3.2, 0],
                      ],
                width,
                items,
                period: 4,
                status: "running",
                key: "bl",
              }),
              kind([1.75, 1.05, 0], selected),
            ];
            const what = `${name}, ${width} wide, ${items} crates, turning ${turn}`;
            const order = keys(make(true));
            const at = order.indexOf("c-selected");
            // the belt and every copy of its crates lie wholly behind the outline's box, whenever they are shown
            for (const k of order.filter((k) => /^bl(-|$)/.test(k ?? "")))
              expect(order.indexOf(k), `${what}: ${k} in ${order.join(" ")}`).toBeLessThan(at);
            expect(at, `${what}: ${order.join(" ")}`).toBeGreaterThan(order.indexOf("c"));
            same(make, what);
          }
  });

  it("changes nothing else on FactoryFloor, and in a group", () => {
    for (const variant of ["machine", "scanner", "arm", "gate", "dock"] as const)
      for (const at of ["a", "b"]) {
        const floor = (selected: boolean) =>
          factoryFloor({
            stations: [
              { id: "a", label: "A", status: "running", variant },
              { id: "b", label: "B", status: "running" },
              { id: "c", label: "C", status: "idle", variant: "dock" },
            ],
            items: [
              { id: "w1", at: "a", status: "running" },
              { id: "w2", at: "b", status: "queued" },
            ],
            selected: selected ? at : undefined,
          }).parts;
        same(floor, `FactoryFloor, ${variant}, ${at} chosen`);
      }
    for (const [name, kind] of kinds) {
      const make = (selected: boolean) => [
        isoFloor({ size: [9, 9] }),
        isoGroup({ at: [1, 1, 0], key: "g" }, besideBelt(kind, false, 0.7, "none")(selected).slice(1)),
        isoTower({ at: [6, 1, 0], size: [1, 1, 2.4], status: "running", key: "n" }),
        isoRover({
          route: [
            [0.5, 6.5, 0],
            [7, 6.5, 0],
          ],
          loop: "shuttle",
          period: 4,
          status: "running",
          key: "cart",
        }),
      ];
      same(make, `${name} in a group`);
      // inside the group too
      const inner = (selected: boolean) =>
        ((make(selected)[1] as IsoPart).render(ctx) as VNode)
          .children!.map((n) => (n as VNode).key)
          .filter((k) => !String(k).endsWith("-selected"));
      expect(inner(true), `${name}, inside the group`).toEqual(inner(false));
    }
  });
});
