// What stands near a station's pile and over a turned pad's strip: a pile's count on its open side, clear of the pennant
// on the crate next to it and of every label's pole, and labels raised clear of the work riding the strip.
import { describe, expect, it } from "vitest";
import { factoryFloor, type FactoryFloorProps, type FloorItem, type FloorStation } from "../src/core/iso/factory-floor";
import { isoLane, moreBox } from "../src/core/iso/lane";
import { project, type Vec3 } from "../src/core/iso/projection";
import type { IsoPart } from "../src/core/iso/scene";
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

/** A lane's drawing: each crate's place on screen (its lid's middle, offset), the counts, and the pennants. */
function readLane(node: VNode) {
  const crates = new Map<string, [number, number]>();
  const pennants = new Map<string, Box>();
  const counts: { id: string; node: VNode; clipped: boolean }[] = [];
  const shift = (n: VNode) => {
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(String(n.style?.transform ?? ""));
    return m ? [Number(m[1]), Number(m[2])] : [0, 0];
  };
  const walk = (n: VChild, at: [number, number], id: string | undefined, clipped: boolean) => {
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
    if (n.tag === "text" && typeof n.key === "string" && n.key.startsWith("more-"))
      counts.push({ id: n.key.slice(5), node: n, clipped });
    n.children.forEach((c) => walk(c, here, own, clipped || !!n.attrs["clip-path"]));
  };
  walk(node, [0, 0], undefined, false);
  return { crates, pennants, counts };
}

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
  extra: Partial<FactoryFloorProps>,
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

describe("a pile's count", () => {
  const crate = (moreSide?: "left" | "right") => {
    const lane = isoLane({
      at: [0, 0, 0],
      size: [3, 0.7],
      crates: [
        { id: "row", at: [1.45, 0.17, 0] },
        { id: "top", at: [1, 0.17, 0], more: 12, moreSide },
        { id: "under", at: [1, 0.17, 0], hidden: true },
      ],
    });
    return readLane(lane.render(CTX(32)) as VNode);
  };

  it("stands on the side it is given, or centred, and its box is the one moreBox gives", () => {
    for (const side of [undefined, "left", "right"] as const) {
      const { counts, crates } = crate(side);
      expect(counts.map((c) => c.id)).toEqual(["top"]);
      const node = counts[0].node;
      expect(node.attrs["text-anchor"]).toBe(side === "left" ? "end" : side === "right" ? "start" : "middle");
      expect(node.children).toEqual(["+12"]);
      // as drawn, against where the crate's corner projects
      const [px, py] = project([1, 0.17, 0], 32);
      const box = moreBox(12, side, 32);
      const drawn = countBox(node);
      for (let k = 0; k < 4; k++) expect(drawn[k]).toBeCloseTo(box[k] + (k % 2 ? py : px), 0);
      expect(crates.has("top")).toBe(true);
    }
  });

  it("is drawn outside the lane's clip, so the open side of a pile at a lane's end shows it whole", () => {
    expect(crate("left").counts[0].clipped).toBe(false);
  });

  it("stands on the pile's open side, clear of the pennant on the crate next to it, at any unit, in either layout", () => {
    const lanesOf = (props: { parts: unknown[] }) => allParts(props).filter((p) => /-lane$/.test(p.key ?? ""));
    for (const kinds of LINES)
      for (const layout of ["u", "line"] as const)
        for (const unit of UNITS) {
          const read = lanesOf(floorOf(kinds, 14, layout, unit, {})).map((p) => ({
            key: p.key,
            ...readLane(p.render(CTX(unit)) as VNode),
          }));
          kinds.forEach((_, i) => {
            // drawn once, by the lane the pile rests in
            const home = read.filter((r) => r.counts.some((c) => c.id.startsWith(`s${i}-`)));
            expect(home, `${kinds} ${layout} ${unit}: s${i}`).toHaveLength(1);
            const top = home[0].counts.find((c) => c.id.startsWith(`s${i}-`))!.id;
            // the crate next to the pile: the last place in the row, followed (every lane draws every crate)
            const next = `s${i}-w${Number(top.split("-w")[1]) - 1}`;
            const lane = lanesOf(floorOf(kinds, 14, layout, unit, { highlight: next })).find(
              (p) => p.key === home[0].key,
            )!;
            const again = readLane(lane.render(CTX(unit)) as VNode);
            const count = again.counts.find((c) => c.id === top)!;
            const [pile, row] = [again.crates.get(top)!, again.crates.get(next)!];
            const name = `${kinds} ${layout} at ${unit}: the pile at s${i}`;
            // away from the crate next to it
            expect(count.node.attrs["text-anchor"], name).toBe(pile[0] < row[0] ? "end" : "start");
            expect(meet(countBox(count.node), again.pennants.get(next)!), `${name} under the pennant`).toBe(false);
          });
        }
  }, 30_000);

  it("is never crossed by a label's pole, from unit 16, in either layout", () => {
    // At 14 a crowded U stacks its labels on poles that reach across the floor, and the edge a pole may move along is
    // too short to take it past every count those poles pass: there a pole may still cross a count.
    for (const kinds of LINES)
      for (const layout of ["u", "line"] as const)
        for (const unit of UNITS.filter((u) => u >= 16)) {
          // two figures: what a label leaves room for
          const props = floorOf(kinds, 14, layout, unit, {});
          const parts = allParts(props);
          const counts = parts
            .filter((p) => /-lane$/.test(p.key ?? ""))
            .flatMap((p) => readLane(p.render(CTX(unit)) as VNode).counts);
          for (const { key, pole } of labels(parts, unit))
            for (const { id, node } of counts)
              expect(meet(pole, countBox(node)), `${kinds} ${layout} at ${unit}: ${key} through ${id}`).toBe(false);
        }
  });
});

describe("a label", () => {
  it("never covers a pile's count, at any unit, in either layout", () => {
    for (const kinds of LINES)
      for (const layout of ["u", "line"] as const)
        for (const unit of UNITS) {
          const parts = allParts(floorOf(kinds, 14, layout, unit, { selectable: true }));
          const counts = parts
            .filter((p) => /-lane$/.test(p.key ?? ""))
            .flatMap((p) => readLane(p.render(CTX(unit)) as VNode).counts);
          // a button's focus ring reaches 3px past its box
          for (const { key, box } of labels(parts, unit))
            for (const { id, node } of counts) {
              const ring: Box = [box[0] - 3, box[1] - 3, box[2] + 3, box[3] + 3];
              expect(meet(ring, countBox(node)), `${kinds} ${layout} at ${unit}: ${key} over ${id}`).toBe(false);
            }
        }
  });

  it("with tracked items, keeps to its station's edge, moving along x only to stand clear of a count", () => {
    for (const kinds of LINES) {
      const stations = kinds.map((variant, i) => ({
        id: `s${i}`,
        label: `Stage ${i + 1}`,
        status: "running" as const,
        variant: variant as FloorStation["variant"],
      }));
      // where each label stands on its station: with items, a first station that is not a dock moves, to make room
      const at = (items?: FloorItem[]) => {
        const parts = allParts(factoryFloor({ stations, layout: "u", unit: 24, items }));
        return parts
          .filter((p) => p.layer === 1)
          .map((p, i) => {
            const station = parts.find((q) => q.key === `s${i}`)!;
            return p.at.map((n, k) => +(n - station.at[k]).toFixed(6));
          });
      };
      const before = at();
      const after = at([]);
      const cols = Math.ceil(kinds.length / 2);
      after.forEach(([x, y, z], i) => {
        // a front-row dock whose work stands in a row across it keeps its label at its far corner, as in the back row
        if (i > cols && kinds[i] === "dock") return expect([x, y]).toEqual([0.2, 0.2]);
        // at this unit the front row's poles move right, past the count on the pile of the station after each, and
        // the back row's pass no count
        expect(x).toBeGreaterThanOrEqual(before[i][0]);
        expect(x).toBeLessThanOrEqual(1.8);
        if (i < cols) expect(x).toBe(before[i][0]);
        expect([y, z]).toEqual(before[i].slice(1));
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
