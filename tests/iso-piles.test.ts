// What stands near a station's pile and over a turned pad's strip: a pile's count over every lane, near its pile and clear
// of every label, pole and pennant (labels making way only where it finds no such place), and labels raised clear of
// the work riding the strip.
import { describe, expect, it } from "vitest";
import { factoryFloor, type FactoryFloorProps, type FloorItem, type FloorStation } from "../src/core/iso/factory-floor";
import { COUNT_LAYER, isoLane, moreBox } from "../src/core/iso/lane";
import { project, type Vec3 } from "../src/core/iso/projection";
import { isoScene, type IsoPart } from "../src/core/iso/scene";
import type { VChild, VNode } from "../src/core/vnode";

type Box = [x0: number, y0: number, x1: number, y1: number];
const meet = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const kids = (n: VNode) => n.children.filter((c): c is VNode => typeof c === "object" && c !== null);
const CTX = (unit: number) => ({ unit, pid: "f", offset: [0, 0, 0] as Vec3 });

/** Every part of a floor, the ones that stand apart from their station's included. */
const allParts = (props: { parts: unknown[] }) =>
  (props.parts.flat(9) as (IsoPart | null | false)[])
    .filter((p): p is IsoPart => !!p)
    .flatMap((p) => [p, ...(p.apart ?? [])]);

/** A count's box on screen, its halo included, read back from its markup (9px figures, 5.4px each). */
function countBox(n: VNode): Box {
  const w = String(n.children[0]).length * 5.4;
  const x = Number(n.attrs.x),
    y = Number(n.attrs.y);
  const x0 = x - (n.attrs["text-anchor"] === "end" ? w : n.attrs["text-anchor"] === "middle" ? w / 2 : 0);
  return [x0 - 1.5, y - 7.8, x0 + w + 1.5, y + 1.5];
}

/** A lane's drawing: where each crate's `at` falls on screen, and the pennants. */
function readLane(node: VNode) {
  const crates = new Map<string, [number, number]>();
  const pennants = new Map<string, Box>();
  // a group's move: its transform, and its `translate` (the rest of a crate's x, where the line changes rows)
  const shift = (n: VNode) => {
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(String(n.style?.transform ?? ""));
    const t = /^([-\d.]+)px ([-\d.]+)px$/.exec(String(n.style?.translate ?? ""));
    return [0, 1].map((k) => (m ? Number(m[k + 1]) : 0) + (t ? Number(t[k + 1]) : 0));
  };
  const walk = (n: VChild, at: [number, number], id: string | undefined) => {
    if (typeof n === "string") return;
    const [dx, dy] = shift(n);
    const here: [number, number] = [at[0] + dx, at[1] + dy];
    // a crate's group is the first keyed one inside the lane's crates; its box is drawn where its moves add up to
    const own = id ?? (n.tag === "g" && typeof n.key === "string" && n.key !== "crates" ? n.key : undefined);
    if (n.key === "box" && own) crates.set(own, here);
    if (n.key === "pennant" && own) {
      const line = kids(n).find((c) => c.tag === "line")!;
      const [x, y] = [here[0] + Number(line.attrs.x1), here[1] + Number(line.attrs.y1)];
      pennants.set(own, [x - 0.6, y - 13.5, x + 8.5, y + 0.6]);
    }
    n.children.forEach((c) => walk(c, here, own));
  };
  walk(node, [0, 0], undefined);
  return { crates, pennants };
}

/** The counts drawn by the parts of their own the lanes put in their `apart`: each one's top crate, and its markup. */
const countsOf = (parts: IsoPart[], unit: number) =>
  parts
    .filter((p) => p.layer === COUNT_LAYER)
    .flatMap((p) =>
      kids(p.render(CTX(unit)) as VNode).map((node) => ({ id: String(node.key).slice(5), node, part: p })),
    );

/** Each label's box and pole, read back from its markup. */
function labels(parts: IsoPart[], unit: number) {
  return parts
    .filter((p) => p.layer === 1)
    .map((p) => {
      const node = p.render(CTX(unit)) as VNode;
      const rect = kids(node).find((c) => c.key === "box")!;
      const line = kids(node).find((c) => c.key === "leader")!;
      const [x, y, w, hgt] = ["x", "y", "width", "height"].map((k) => Number(rect.attrs[k]));
      const [x1, y1, y2] = ["x1", "y1", "y2"].map((k) => Number(line.attrs[k]));
      return { key: p.key ?? "", box: [x, y, x + w, y + hgt] as Box, pole: [x1 - 0.5, y2, x1 + 0.5, y1] as Box };
    });
}

const LINES: string[][] = [
  ["machine", "press", "scanner", "machine", "arm", "machine", "machine", "dock"],
  ["dock", "gate", "scanner", "dock"],
  ["machine", "dock", "dock", "machine"],
  ["dock", "machine", "arm", "gate", "press", "scanner", "dock"],
  ["machine", "scanner", "gate", "machine", "dock", "machine"],
];
const STATUSES: FloorStation["status"][] = ["running", "queued", "blocked", "running", "done", "failed", "idle"];
const floorOf = (
  kinds: string[],
  per: number,
  layout: "u" | "line",
  unit: number,
  extra: Partial<FactoryFloorProps> = {},
) => {
  const stations = kinds.map((variant, i) => ({
    id: `s${i}`,
    label: `Stage ${i + 1}`,
    status: STATUSES[i % STATUSES.length],
    variant: variant as FloorStation["variant"],
  }));
  const items: FloorItem[] = stations.flatMap((s, i) =>
    Array.from({ length: per }, (_, k) => ({ id: `${s.id}-w${k}`, at: s.id, status: STATUSES[(i + k) % 7] })),
  );
  return factoryFloor({ stations, items, layout, unit, ...extra });
};
const UNITS = [14, 16, 18, 20, 22, 24, 28, 32, 40, 48, 64];
/** The tallest of a floor's poles. */
const tallest = (props: { parts: unknown[] }, unit: number) =>
  Math.max(...labels(allParts(props), unit).map(({ pole }) => pole[3] - pole[1]));
const grow = ([x0, y0, x1, y1]: Box, by: number): Box => [x0 - by, y0 - by, x1 + by, y1 + by];

describe("a pile's count", () => {
  const lane = (moreSide?: "left" | "right", moreShift?: [number, number]) =>
    isoLane({
      at: [0, 0, 0],
      size: [3, 0.7],
      key: "belt",
      crates: [
        { id: "row", at: [1.45, 0.17, 0] },
        { id: "top", at: [1, 0.17, 0], more: 12, moreSide, moreShift },
        { id: "under", at: [1, 0.17, 0], hidden: true },
      ],
    });

  it("stands on the side it is given (or centred), moved by its shift, and its box is the one moreBox gives", () => {
    for (const side of [undefined, "left", "right"] as const)
      for (const shift of [undefined, [3, -2] as [number, number]]) {
        const part = lane(side, shift);
        const counts = countsOf(allParts({ parts: [part] }), 32);
        expect(counts.map((c) => c.id)).toEqual(["top"]);
        const node = counts[0].node;
        expect(node.attrs["text-anchor"]).toBe(side === "left" ? "end" : side === "right" ? "start" : "middle");
        expect(node.children).toEqual(["+12"]);
        // as drawn, against where the crate's corner projects
        const [px, py] = project([1, 0.17, 0], 32);
        const box = moreBox(12, side, 32, shift);
        const drawn = countBox(node);
        for (let k = 0; k < 4; k++) expect(drawn[k]).toBeCloseTo(box[k] + (k % 2 ? py : px), 0);
        // the lane draws the crates, and none of the count
        expect(readLane(part.render(CTX(32)) as VNode).crates.has("top")).toBe(true);
        expect(JSON.stringify(part.render(CTX(32)))).not.toContain("+12");
      }
  });

  it("is drawn by a part of its own over every object, under the labels: no lane drawing its pile again covers it", () => {
    // A pile's top crate is drawn by every lane it overlaps, and a lane later in the order drew it over the count its
    // own lane drew: here the count on the pile at the second station, whose top crate the next lane draws again.
    for (const extra of [{}, { selectable: true }, { selectable: true, selected: "s1-w2", highlight: "s1-w1" }]) {
      const props = floorOf(["machine", "dock", "dock", "machine"], 7, "u", 48, extra);
      const svg = isoScene(props, "f");
      // every element, in the order it is drawn
      const order: VNode[] = [];
      const walk = (n: VChild) => {
        if (typeof n === "string") return;
        order.push(n);
        n.children.forEach(walk);
      };
      walk(svg);
      const counts = order.filter((n) => n.tag === "text" && String(n.key).startsWith("more-"));
      expect(counts.map((n) => n.children[0])).toEqual(["+3", "+3", "+3", "+4"]);
      const crates = order.filter((n) => n.tag === "g" && /^s\d-w\d+$/.test(String(n.key)));
      const firstLabel = order.findIndex((n) => n.tag === "g" && kids(n).some((c) => c.key === "leader"));
      for (const count of counts) {
        expect(order.indexOf(count)).toBeGreaterThan(Math.max(...crates.map((c) => order.indexOf(c))));
        expect(order.indexOf(count)).toBeLessThan(firstLabel);
      }
    }
  });

  it("is drawn once, by the lane its pile rests in, at any unit, in either layout", () => {
    for (const kinds of LINES)
      for (const layout of ["u", "line"] as const)
        for (const unit of UNITS) {
          const parts = allParts(floorOf(kinds, 14, layout, unit));
          const counts = countsOf(parts, unit);
          kinds.forEach((_, i) => {
            const here = counts.filter((c) => c.id.startsWith(`s${i}-`));
            expect(here, `${kinds} ${layout} ${unit}: s${i}`).toHaveLength(1);
            const home = parts.find((p) => p.apart?.includes(here[0].part))!;
            expect(home.key).toMatch(/-lane$/);
          });
        }
  });

  it("stands clear of the pennant, and on its pile's open side unless a label, a pole or the pennant is there", () => {
    for (const kinds of LINES)
      for (const layout of ["u", "line"] as const)
        for (const unit of UNITS) {
          const tops = countsOf(allParts(floorOf(kinds, 14, layout, unit)), unit).map((c) => c.id);
          for (const top of tops) {
            // the crate next to the pile: the last place in the row, followed (every lane draws every crate)
            const next = `${top.split("-w")[0]}-w${Number(top.split("-w")[1]) - 1}`;
            const parts = allParts(floorOf(kinds, 14, layout, unit, { highlight: next }));
            const read = parts
              .filter((p) => /-lane$/.test(p.key ?? ""))
              .map((p) => readLane(p.render(CTX(unit)) as VNode));
            const [pile, row] = [read[0].crates.get(top)!, read[0].crates.get(next)!];
            const pennant = read.find((r) => r.pennants.has(next))!.pennants.get(next)!;
            const count = countsOf(parts, unit).find((c) => c.id === top)!;
            const name = `${kinds} ${layout} at ${unit}: the pile under ${top}`;
            expect(meet(countBox(count.node), pennant), `${name} under the pennant`).toBe(false);
            // its own place: on the open side, away from the crate next to it
            const open = pile[0] < row[0] ? "left" : "right";
            const own = moreBox(Number(String(count.node.children[0]).slice(1)), open, unit);
            const ownBox: Box = [own[0] + pile[0], own[1] + pile[1], own[2] + pile[0], own[3] + pile[1]];
            // (the crate's moves are each rounded to 0.1px)
            if (count.node.attrs["text-anchor"] === (open === "left" ? "end" : "start")) {
              const drawn = countBox(count.node);
              if (drawn.every((v, k) => Math.abs(v - ownBox[k]) < 0.5)) continue;
            }
            // moved: something stands in its own place (a label's box with its focus ring, a pole or its point, the
            // pennant), 2px clear
            const there = labels(parts, unit).some(
              ({ box, pole }) =>
                meet(grow(box, 5), ownBox) ||
                meet(grow(pole, 2), ownBox) ||
                meet(grow([pole[0], pole[3], pole[2], pole[3]], 4.5), ownBox),
            );
            expect(there || meet(grow(pennant, 2), ownBox), `${name} moved for nothing`).toBe(true);
          }
        }
  }, 60_000);

  it("is never crossed by a label's pole, from unit 16, in either layout, with two figures or three", () => {
    // At 14 a crowded U stacks its labels on poles that reach across the floor, and the edge a pole may move along is
    // too short to take it past every count those poles pass: there a pole may still cross a count.
    for (const per of [14, 120])
      for (const kinds of LINES)
        for (const layout of ["u", "line"] as const)
          for (const unit of UNITS.filter((u) => u >= 16)) {
            const parts = allParts(floorOf(kinds, per, layout, unit));
            const counts = countsOf(parts, unit);
            expect(counts.length).toBeGreaterThan(0);
            for (const { key, pole } of labels(parts, unit))
              for (const { id, node } of counts)
                expect(meet(pole, countBox(node)), `${kinds} ${layout} at ${unit}: ${key} through ${id}`).toBe(false);
          }
  });
});

describe("a label", () => {
  it("never covers a pile's count, at any unit, in either layout, with two figures or three", () => {
    for (const per of [14, 120])
      for (const kinds of LINES)
        for (const layout of ["u", "line"] as const)
          for (const unit of UNITS) {
            const parts = allParts(floorOf(kinds, per, layout, unit, { selectable: true }));
            // a button's focus ring reaches 3px past its box
            for (const { key, box } of labels(parts, unit))
              for (const { id, node } of countsOf(parts, unit))
                expect(meet(grow(box, 3), countBox(node)), `${kinds} ${layout} at ${unit}: ${key} over ${id}`).toBe(
                  false,
                );
          }
  });

  it("stands where it does without tracked items while no pile stands near it", () => {
    // idle, nothing rides a strip; with `items: []` there is no pile either, and nothing for a label to make way for
    for (const kinds of LINES)
      for (const layout of ["u", "line"] as const)
        for (const unit of UNITS) {
          const stations = kinds.map((variant, i) => ({
            id: `s${i}`,
            label: `Stage ${i + 1}`,
            status: "idle" as const,
            variant: variant as FloorStation["variant"],
          }));
          // where each label stands on its station, and how high
          const at = (items?: FloorItem[]) => {
            const parts = allParts(factoryFloor({ stations, layout, unit, items }));
            const rises = labels(parts, unit).map(({ pole }) => pole[3] - pole[1]);
            return parts
              .filter((p) => p.layer === 1)
              .map((p, i) => {
                const station = parts.find((q) => q.key === `s${i}`)!;
                return [...p.at.map((n, k) => +(n - station.at[k]).toFixed(6)), rises[i]];
              });
          };
          expect(at([]), `${kinds} ${layout} at ${unit}`).toEqual(at());
        }
  });

  it("with piles, keeps to its station's edge and rises little more than it does without them", () => {
    // Most counts find a place of their own near their pile; where none is clear, the labels over it rise to clear it.
    for (const kinds of LINES)
      for (const layout of ["u", "line"] as const)
        for (const unit of UNITS)
          for (const per of [14, 120]) {
            const name = `${kinds} ${layout} at ${unit}, ${per} a station`;
            // the same floor without tracked items; where a U turns into a dock, with two a station (no pile anywhere),
            // whose labels rise clear of the work resting on the dock's strip
            const turnsOnDock = layout === "u" && kinds[Math.ceil(kinds.length / 2)] === "dock";
            const without = turnsOnDock
              ? floorOf(kinds, 2, layout, unit)
              : floorOf(kinds, 0, layout, unit, { items: undefined });
            const piled = floorOf(kinds, per, layout, unit);
            expect(tallest(piled, unit), name).toBeLessThanOrEqual(tallest(without, unit) + 24);
            const parts = allParts(piled);
            const before = allParts(without).filter((p) => p.layer === 1);
            parts
              .filter((p) => p.layer === 1)
              .forEach((p, i) => {
                const station = parts.find((q) => q.key === `s${i}`)!;
                const x = p.at[0] - station.at[0];
                expect(x, name).toBeGreaterThanOrEqual(before[i].at[0] - station.at[0] - 1e-6);
                expect(x, name).toBeLessThanOrEqual(1.8);
                expect(p.at.slice(1), name).toEqual(before[i].at.slice(1));
              });
          }
  });
});

describe("a label near a pad the line turns into", () => {
  it("never covers the work riding the pad's strip, at any unit", () => {
    for (const kinds of LINES)
      for (const unit of UNITS) {
        const stations: FloorStation[] = kinds.map((variant, i) => ({
          id: `s${i}`,
          label: i % 2 ? `Stage ${i + 1} with a longer name` : `Stage ${i + 1}`,
          status: "running",
          variant: variant as FloorStation["variant"],
        }));
        const props = factoryFloor({ stations, layout: "u", unit });
        const parts = allParts(props);
        const cols = Math.ceil(kinds.length / 2);
        // the station the line turns into, and its pad's footprint
        const turned = parts.find((p) => p.key === `s${cols}`)!;
        if (!["scanner", "gate", "dock"].includes(kinds[cols])) continue;
        const riders = parts.filter((p) => p.travel && /-belt-crate\d+$/.test(p.key ?? ""));
        const boxes: Box[] = [];
        for (const r of riders)
          for (let f = 0; f < 1; f += 0.01) {
            const { at, size, hidden } = r.travel!.pose(f);
            const [mx, my] = [at[0] + size[0] / 2, at[1] + size[1] / 2];
            if (hidden) continue;
            if (mx < turned.at[0] || mx > turned.at[0] + turned.footprint[0]) continue;
            if (my < turned.at[1] || my > turned.at[1] + turned.footprint[1]) continue;
            const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((c) =>
              project([at[0] + (c & 1) * size[0], at[1] + ((c >> 1) & 1) * size[1], at[2] + (c >> 2) * size[2]], unit),
            );
            const xs = corners.map((c) => c[0]),
              ys = corners.map((c) => c[1]);
            boxes.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
          }
        expect(boxes.length, `${kinds} at ${unit}: work rides the strip`).toBeGreaterThan(0);
        for (const { key, box } of labels(parts, unit))
          for (const b of boxes) expect(meet(box, b), `${kinds} at ${unit}: ${key} over the strip`).toBe(false);
      }
  });
});
