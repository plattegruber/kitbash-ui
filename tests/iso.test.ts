import { describe, expect, it } from "vitest";
import { h, toHtml, type VNode } from "../src/core/vnode";
import { factoryFloor, placeItems } from "../src/core/iso/factory-floor";
import { FLOOR_SLOTS, visibilityFrames } from "../src/core/iso/iso-internal";
import { isoBox, isoPipe } from "../src/core/iso/parts";
import { project } from "../src/core/iso/projection";
import { isoRover } from "../src/core/iso/rover";
import { drawOrder, isoScene, type IsoPart } from "../src/core/iso/scene";

const block = (
  key: string,
  at: [number, number, number],
  footprint: [number, number],
  extra: Partial<IsoPart> = {},
): IsoPart => ({ at, footprint, layer: 0, key, render: () => h("g"), ...extra });
const order = (parts: IsoPart[]) => drawOrder(parts).map((p) => p.key);
const before = (list: (string | undefined)[], a: string, b: string) => list.indexOf(a) < list.indexOf(b);

describe("projection", () => {
  it("+x runs down-right, +y down-left, +z up", () => {
    expect(project([1, 0, 0], 10)[0]).toBeGreaterThan(0);
    expect(project([1, 0, 0], 10)[1]).toBeGreaterThan(0);
    expect(project([0, 1, 0], 10)[0]).toBeLessThan(0);
    expect(project([0, 0, 1], 10)).toEqual([0, -10]);
  });
});

describe("draw order", () => {
  it("draws what is further back first, whatever the array order", () => {
    const far = block("far", [0, 0, 0], [1, 1]);
    const near = block("near", [2, 2, 0], [1, 1]);
    expect(order([near, far])).toEqual(["far", "near"]);
  });

  it("puts a long object behind a small one in front of its far end (centre points get this wrong)", () => {
    // A wall 10 long on x. A crate sits in front of the wall's far end: its centre is *further back* than the wall's.
    const wall = block("wall", [0, 0, 0], [10, 1]);
    const crate = block("crate", [0, 1.5, 0], [1, 1]);
    expect(before(order([crate, wall]), "wall", "crate")).toBe(true);
    expect(before(order([wall, crate]), "wall", "crate")).toBe(true);
  });

  it("orders a chain transitively", () => {
    const a = block("a", [0, 0, 0], [8, 1]);
    const b = block("b", [0, 1, 0], [1, 6]);
    const c = block("c", [1, 7, 0], [1, 1]);
    const out = order([c, b, a]);
    expect(before(out, "a", "b")).toBe(true);
    expect(before(out, "b", "c")).toBe(true);
  });

  it("keeps layers apart: floor, then objects, then labels", () => {
    const floor = block("floor", [0, 0, 0], [20, 20], { layer: -2 });
    const label = block("label", [0, 0, 0], [0, 0], { layer: 1 });
    const thing = block("thing", [5, 5, 0], [1, 1]);
    expect(order([label, thing, floor])).toEqual(["floor", "thing", "label"]);
  });

  it("honours an explicit depth, survives a cycle, skips falsy entries and flattens lists", () => {
    const back = block("back", [9, 9, 0], [1, 1], { depth: -100 });
    const front = block("front", [0, 0, 0], [1, 1]);
    expect(order([front, back])[0]).toBe("back");
    // three slabs each partly in front of the next
    const cyc = [block("p", [0, 0, 0], [3, 1]), block("q", [2, 0.5, 0], [1, 3]), block("r", [0.5, 2, 0], [3, 1])];
    expect(order(cyc).sort()).toEqual(["p", "q", "r"]);
    expect(drawOrder([null, false, [front, [back]], undefined]).length).toBe(2);
  });
});

describe("rover", () => {
  it("is drawn once per stretch of its route, behind what it passes behind", () => {
    const machine = isoBox({ at: [2, 0, 0], size: [1, 1, 1], key: "machine" });
    // drives along x in front of the machine, then loops behind it
    const rover = isoRover({
      route: [
        [0, 2, 0],
        [5, 2, 0],
        [5, -1, 0],
        [0, -1, 0],
      ],
      key: "rv",
    });
    const parts = drawOrder([machine, rover]);
    const keys = parts.map((p) => p.key ?? "");
    expect(keys.filter((k) => k.startsWith("rv")).length).toBeGreaterThanOrEqual(2);
    const m = keys.indexOf("machine");
    expect(keys.slice(0, m).some((k) => k.startsWith("rv"))).toBe(true);
    expect(keys.slice(m + 1).some((k) => k.startsWith("rv"))).toBe(true);
  });
  it("stays a single drawing when nothing is in its way", () => {
    expect(
      drawOrder([
        isoRover({
          route: [
            [0, 0, 0],
            [3, 0, 0],
          ],
          loop: "shuttle",
          key: "rv",
        }),
      ]).length,
    ).toBe(1);
  });
});

describe("rover and pipe input", () => {
  const scene = (parts: IsoPart[]) => toHtml(isoScene({ extent: [6, 6, 2], label: "x", parts }, "s"));
  it("a rover with one waypoint is parked there", () => {
    for (const loop of ["circuit", "shuttle"] as const) {
      expect(scene([isoRover({ route: [[1, 1, 0]], loop })])).not.toMatch(/NaN/);
      expect(
        drawOrder([isoBox({ at: [2, 0, 0], size: [1, 1, 1] }), isoRover({ route: [[1, 1, 0]], loop })]).length,
      ).toBe(2);
    }
  });
  it("repeated waypoints do not divide by zero", () => {
    expect(
      scene([
        isoRover({
          route: [
            [1, 1, 0],
            [1, 1, 0],
          ],
        }),
      ]),
    ).not.toMatch(/NaN/);
  });
  it("an impossible route fails where it is made, with the part's name, not later inside the sorter", () => {
    expect(() => isoRover({ route: [] as never })).toThrow(/isoRover.*waypoint/);
    expect(() => isoPipe({ points: [[0, 0, 0]] as never })).toThrow(/isoPipe.*two points/);
  });
  it("two unkeyed rovers crossing the same machine get different keys, stable across renders", () => {
    const parts = () => {
      const route: [number, number, number][] = [
        [0, 2, 0],
        [5, 2, 0],
        [5, -1, 0],
        [0, -1, 0],
      ];
      return [
        isoBox({ at: [2, 0, 0], size: [1, 1, 1] }),
        isoRover({ route: route as never }),
        isoRover({ route: route as never, delay: 3 }),
      ];
    };
    // the scene's children are its <defs>, then one node per drawn part
    const keys = (svg: VNode) => svg.children.slice(1).map((n) => (n as VNode).key);
    const first = keys(isoScene({ extent: [6, 6, 2], label: "x", parts: parts() }, "s"));
    expect(first.length).toBeGreaterThan(3);
    expect(new Set(first).size).toBe(first.length);
    expect(keys(isoScene({ extent: [6, 6, 2], label: "x", parts: parts() }, "s"))).toEqual(first);
  });
  it("a part's own key cannot collide with a generated one", () => {
    const svg = isoScene(
      {
        extent: [4, 4, 2],
        label: "x",
        parts: [block("p:1", [0, 0, 0], [1, 1]), isoBox({ at: [2, 2, 0], size: [1, 1, 1] })],
      },
      "s",
    );
    // the unkeyed box is drawn second, so its generated key is "p:1": the same text as the first part's own key
    const keys = svg.children.slice(1).map((n) => (n as VNode).key);
    expect(keys).toEqual(["k:p:1", "p:1"]);
  });
});

describe("placeItems", () => {
  const stations = ["plan", "build"];
  const at = (n: number, station = "plan") => Array.from({ length: n }, (_, i) => ({ id: `W${i + 1}`, at: station }));
  const view = (items: ReturnType<typeof at>, highlight?: string) =>
    placeItems(items, stations, highlight).map(
      (p) => `${p.item.id}@${p.slot}${p.hidden ? " hidden" : ""}${p.more ? ` +${p.more}` : ""}`,
    );

  it("up to four stand in a row, in arrival order", () => {
    expect(view(at(FLOOR_SLOTS))).toEqual(["W1@0", "W2@1", "W3@2", "W4@3"]);
  });
  it("a fifth turns the last place into a pile whose top crate carries the count", () => {
    expect(view(at(5))).toEqual(["W1@0", "W2@1", "W3@2", "W4@3 +1", "W5@3 hidden"]);
    expect(view(at(7))[3]).toBe("W4@3 +3");
  });
  it("no two visible crates share a place", () => {
    const visible = placeItems(at(9), stations).filter((p) => !p.hidden);
    expect(new Set(visible.map((p) => p.slot)).size).toBe(visible.length);
  });
  it("the followed item always has a place in the row, even if it arrived last", () => {
    const placed = view(at(6), "W6");
    expect(placed).toContain("W6@2");
    expect(placed.find((p) => p.startsWith("W6"))).not.toMatch(/hidden/);
    expect(placed).toContain("W3@3 +2");
  });
  it("counts each station separately and drops items at an unknown station", () => {
    const items = [...at(2), ...at(1, "build"), { id: "lost", at: "nowhere" }];
    expect(placeItems(items, stations).map((p) => `${p.item.id}:${p.station}:${p.slot}`)).toEqual([
      "W1:0:0",
      "W2:0:1",
      "W1:1:0",
    ]);
  });
});

describe("factoryFloor", () => {
  const stations = ["Intake", "Plan", "Build", "Test", "Review", "Ship"].map((label, i) => ({
    id: label.toLowerCase(),
    label,
    status: i === 2 ? ("running" as const) : ("idle" as const),
  }));
  const html = (items: { id: string; at: string }[]) =>
    toHtml(isoScene(factoryFloor({ stations, items, title: "Line", rovers: 1 }), "t"));
  it("renders a labelled scene with every station name", () => {
    const out = html([]);
    expect(out).toContain('role="img"');
    for (const s of stations) expect(out).toContain(s.label);
  });
  it("draws an item where it is: adding one, or moving it, changes the drawing", () => {
    const none = html([]);
    const a = html([{ id: "WO-1", at: "plan" }]);
    const b = html([{ id: "WO-1", at: "build" }]);
    expect(a).not.toBe(none);
    expect(a).not.toBe(b);
  });
  it("draws the pile's count, and a buried crate costs far less markup than a visible one", () => {
    // (a buried crate draws its box by reference to one drawing of its look in each lane: under half of what one on
    // show costs, its moves the most of it)
    const items = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `WO-${i}`, at: "plan" }));
    const four = html(items(4)).length;
    const five = html(items(5));
    const six = html(items(6));
    expect(five).toContain(">+1<");
    expect(six).toContain(">+2<");
    const visibleCost = (four - html(items(3)).length) / 1;
    const buriedCost = six.length - five.length;
    expect(buriedCost).toBeLessThan(visibleCost / 2);
  });
  it("is deterministic: same data, same markup", () => {
    expect(html([{ id: "WO-1", at: "plan" }])).toBe(html([{ id: "WO-1", at: "plan" }]));
  });
  it("holds every label inside its frame at any size: labels are drawn at a fixed size, the floor is not", () => {
    /** Each label's box as drawn: the first rect of a group that holds a title. */
    const labelBoxes = (node: VNode): [number, number, number, number][] => {
      const out: [number, number, number, number][] = [];
      const visit = (n: VNode) => {
        const kids = n.children.filter((c): c is VNode => typeof c !== "string");
        const rect = kids.find((c) => c.tag === "rect" && c.attrs.width !== undefined);
        if (kids.some((c) => c.tag === "text" && c.key === "title") && rect) {
          const [x, y, w, hgt] = ["x", "y", "width", "height"].map((k) => Number(rect.attrs[k]));
          out.push([x, y, x + w, y + hgt]);
        }
        kids.forEach(visit);
      };
      visit(node);
      return out;
    };
    for (const layout of ["line", "u"] as const)
      for (const unit of [8, 13, 20, 32, 48]) {
        const svg = isoScene(factoryFloor({ stations: stations.slice(0, 4), layout, unit }), "t");
        const [minX, minY, width, height] = String(svg.attrs.viewBox).split(" ").map(Number);
        const boxes = labelBoxes(svg);
        expect(boxes, `${layout} at ${unit}`).toHaveLength(4);
        for (const [x0, y0, x1, y1] of boxes) {
          expect(x0, `${layout} at ${unit}: left`).toBeGreaterThanOrEqual(minX);
          expect(y0, `${layout} at ${unit}: top`).toBeGreaterThanOrEqual(minY);
          expect(x1, `${layout} at ${unit}: right`).toBeLessThanOrEqual(minX + width);
          expect(y1, `${layout} at ${unit}: bottom`).toBeLessThanOrEqual(minY + height);
        }
      }
  });
  it("leaves the frame of a scene without labels as it was", () => {
    const svg = isoScene({ extent: [4, 3, 2], label: "Box", parts: [isoBox({ at: [0, 0, 0], size: [1, 1, 1] })] }, "t");
    expect(svg.attrs.viewBox).toBe("-99.1 -80.0 226.0 208.0");
  });
});

describe("rover visibility", () => {
  it("writes keyframes that show a copy only during its stretches", () => {
    expect(visibilityFrames([[0, 0.25]])).toBe("0%,100%{visibility:visible}25.000%{visibility:hidden}");
    expect(visibilityFrames([[0.5, 1]])).toBe("0%,100%{visibility:hidden}50.000%{visibility:visible}");
    expect(
      visibilityFrames([
        [0.1, 0.2],
        [0.6, 0.7],
      ]),
    ).toBe(
      "0%,100%{visibility:hidden}10.000%{visibility:visible}20.000%{visibility:hidden}60.000%{visibility:visible}70.000%{visibility:hidden}",
    );
  });
});

describe("placeItems and factoryFloor: the reader's choice is never buried", () => {
  const stations = ["plan", "build"];
  const at = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `W${i + 1}`, at: "plan" }));
  const view = (highlight?: string, selected?: string, n = 7) =>
    placeItems(at(n), stations, highlight, selected).map(
      (p) => `${p.item.id}@${p.slot}${p.hidden ? " hidden" : ""}${p.more ? ` +${p.more}` : ""}`,
    );

  it("a selected item deep in a queue gets a place in the row, as a highlighted one does", () => {
    expect(view(undefined, "W7")).toEqual([
      "W1@0",
      "W2@1",
      "W7@2",
      "W3@3 +3",
      "W4@3 hidden",
      "W5@3 hidden",
      "W6@3 hidden",
    ]);
    expect(view(undefined, "W7")).toEqual(view("W7"));
  });
  it("both kept, in arrival order, when the followed item and the chosen one differ", () => {
    expect(view("W7", "W5").slice(0, 3)).toEqual(["W1@0", "W5@1", "W7@2"]);
    expect(view("W5", "W7").slice(0, 3)).toEqual(["W1@0", "W5@1", "W7@2"]);
    // the same id passed to both is one item
    expect(view("W6", "W6")).toEqual(view("W6"));
  });
  it("an item already in the row stays where it is", () => {
    expect(view(undefined, "W2")).toEqual(view());
  });
  it("factoryFloor shows the selected item, framed, without highlight", () => {
    const floorStations = [
      { id: "plan", label: "Plan", status: "running" as const },
      { id: "build", label: "Build", status: "idle" as const },
    ];
    const items = at(7);
    const html = (selected?: string) =>
      toHtml(isoScene(factoryFloor({ stations: floorStations, items, selected, selectable: true }), "t"));
    const shown = (out: string, id: string) => out.includes(`data-select="${id}" role="button"`);
    expect(shown(html(), "W7")).toBe(false);
    const chosen = html("W7");
    expect(shown(chosen, "W7")).toBe(true);
    expect(chosen).toMatch(/data-select="W7" role="button" tabindex="0" aria-label="[^"]*" aria-current="true"/);
  });
});
