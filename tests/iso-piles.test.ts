// What stands near a station's pile and over a turned pad's strip: a pile's count, which never moves or raises a label
// (the labels stand where they would with no tracked work) but takes the first of a few places by its pile clear of
// every label's box, the pennant, the other counts and the stations' codes, and off the other stations, drawn over the
// labels' poles on a halo; and labels raised clear of the work riding the strip.
import { describe, expect, it } from "vitest";
import { factoryFloor, type FactoryFloorProps, type FloorItem, type FloorStation } from "../src/core/iso/factory-floor";
import { COUNT_LAYER, moreBox } from "../src/core/iso/iso-internal";
import { isoLane } from "../src/core/iso/lane";
import { project, type Vec3 } from "../src/core/iso/projection";
import { isoScene, type IsoPart } from "../src/core/iso/scene";
import type { VChild, VNode } from "../src/core/vnode";

type Box = [x0: number, y0: number, x1: number, y1: number];
const meet = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const grow = ([x0, y0, x1, y1]: Box, by: number): Box => [x0 - by, y0 - by, x1 + by, y1 + by];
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
    // a crate's group is the first keyed one inside the lane's crates (or its flags, where a pennant is drawn in a copy
    // of its crate's moves); its box is drawn where its moves add up to
    const own =
      id ?? (n.tag === "g" && typeof n.key === "string" && n.key !== "crates" && n.key !== "flags" ? n.key : undefined);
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

/**
 * Each label's box (its focus ring or shadow included when it is a button) and pole, read back from its markup. With
 * tracked items a label's pole and point are drawn by a part of its own (in its `apart`), under the counts.
 */
function labels(parts: IsoPart[], unit: number) {
  return parts
    .filter((p) => p.layer === 1)
    .map((p) => {
      const node = p.render(CTX(unit)) as VNode;
      const own = kids(node);
      const poles = (p.apart ?? []).flatMap((q) => kids(q.render(CTX(unit)) as VNode));
      const rect = own.find((c) => c.key === "box")!;
      const line = [...own, ...poles].find((c) => c.key === "leader")!;
      const ring = own.some((c) => c.key === "press" || c.key === "shadow") ? 3 : 0;
      const [x, y, w, hgt] = ["x", "y", "width", "height"].map((k) => Number(rect.attrs[k]));
      const [x1, y1, y2] = ["x1", "y1", "y2"].map((k) => Number(line.attrs[k]));
      return {
        key: p.key ?? "",
        part: p,
        at: p.at,
        rise: y1 - y2,
        box: grow([x, y, x + w, y + hgt], ring),
        pole: [x1 - 0.5, y2, x1 + 0.5, y1] as Box,
      };
    });
}

/** A station's box on screen. */
function outlineOf(p: IsoPart, unit: number): Box {
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(
    (c) =>
    project([p.at[0] + (c & 1) * p.footprint[0], p.at[1] + ((c >> 1) & 1) * p.footprint[1], p.at[2] + (c >> 2) * (p.height ?? 0)], unit), // prettier-ignore
  );
  const [xs, ys] = [corners.map((c) => c[0]), corners.map((c) => c[1])];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Each station's code as painted, on screen: its figures (6.7px each, 8px tall) through its face's matrix. */
function codesOf(parts: IsoPart[], unit: number): Box[] {
  const out: Box[] = [];
  const times = (m: number[], n: number[]) => [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
  for (const station of parts.filter((p) => /^s\d+$/.test(p.key ?? ""))) {
    const code = String(Number(station.key!.slice(1)) + 1).padStart(2, "0");
    const walk = (n: VChild, m: number[]) => {
      if (typeof n !== "object" || n === null) return;
      const t = /^(matrix|translate)\(([^)]*)\)$/.exec(String(n.attrs.transform ?? ""));
      const v = t?.[2].split(/[\s,]+/).map(Number);
      const here = v ? times(m, t![1] === "matrix" ? v : [1, 0, 0, 1, v[0], v[1] || 0]) : m;
      if (n.tag === "text" && n.children[0] === code) {
        const w = code.length * 6.7,
          x = Number(n.attrs.x),
          y = Number(n.attrs.y);
        const x0 = n.attrs["text-anchor"] === "end" ? x - w : x;
        const pts = [
          [x0, y - 8],
          [x0 + w, y - 8],
          [x0, y],
          [x0 + w, y],
        ].map(([a, b]) => [here[0] * a + here[2] * b + here[4], here[1] * a + here[3] * b + here[5]]);
        const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
        out.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
      }
      n.children.forEach((c) => walk(c, here));
    };
    walk(station.render(CTX(unit)), [1, 0, 0, 1, 0, 0]);
  }
  return out;
}

const LINES: string[][] = [
  ["machine", "press", "scanner", "machine", "arm", "machine", "machine", "dock"],
  ["dock", "gate", "scanner", "dock"],
  ["machine", "dock", "dock", "machine"],
  ["dock", "machine", "arm", "gate", "press", "scanner", "dock"],
  ["machine", "scanner", "gate", "machine", "dock", "machine"],
  // a U turning into a gate, then a scanner, before a dock in its front row: where round 12 stacked its labels
  ["machine", "machine", "gate", "dock"],
  ["machine", "machine", "scanner", "dock"],
];
const STATUSES: FloorStation["status"][] = ["running", "queued", "blocked", "running", "done", "failed", "idle"];
const stationsOf = (kinds: string[]): FloorStation[] =>
  kinds.map((variant, i) => ({
    id: `s${i}`,
    label: `Stage ${i + 1}`,
    status: STATUSES[i % STATUSES.length],
    variant: variant as FloorStation["variant"],
  }));
const itemsOf = (stations: FloorStation[], per: number): FloorItem[] =>
  stations.flatMap((s, i) =>
    Array.from({ length: per }, (_, k) => ({ id: `${s.id}-w${k}`, at: s.id, status: STATUSES[(i + k) % 7] })),
  );
const floorOf = (
  kinds: string[],
  per: number,
  layout: "u" | "line",
  unit: number,
  extra: Partial<FactoryFloorProps> = {},
) => {
  const stations = stationsOf(kinds);
  return factoryFloor({ stations, items: itemsOf(stations, per), layout, unit, ...extra });
};
const UNITS = [12, 14, 16, 18, 20, 22, 24, 28, 32, 40, 48, 64];
/** Two figures, three and five: "+2", "+11", "+117", "+1197". */
const PER = [6, 14, 120, 1200];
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

  it("is drawn after every crate and every label's pole, before the labels' boxes, on a halo, hidden from readers", () => {
    // A pile's top crate is drawn by every lane it overlaps: its count, by a part of its own, comes after all of them.
    // A pole that passes behind a count is broken by its halo, so it never reads as part of the figures ("+3|").
    const floors = [
      floorOf(["machine", "dock", "dock", "machine"], 7, "u", 48),
      floorOf(["machine", "dock", "dock", "machine"], 7, "u", 48, { selectable: true }),
      floorOf(["machine", "dock", "dock", "machine"], 7, "u", 48, {
        selectable: true,
        selected: "s1-w2",
        highlight: "s1-w1",
      }),
      floorOf(["machine", "machine", "gate", "dock"], 6, "u", 16, { selectable: true, selected: "s2-w0" }),
      floorOf(["machine", "machine", "scanner", "dock"], 6, "u", 16, { selectable: true, highlight: "s3-w1" }),
      floorOf(LINES[0], 120, "line", 24, { selectable: true }),
    ];
    for (const props of floors) {
      const svg = isoScene(props, "f");
      // every element, in the order it is drawn
      const order: VNode[] = [];
      const walk = (n: VChild) => {
        if (typeof n === "string") return;
        order.push(n);
        n.children.forEach(walk);
      };
      walk(svg);
      const at = (n: VNode) => order.indexOf(n);
      const counts = order.filter((n) => n.tag === "text" && String(n.key).startsWith("more-"));
      expect(counts.length).toBeGreaterThan(0);
      const crates = order.filter((n) => n.tag === "g" && /^s\d-w\d+$/.test(String(n.key)));
      const poles = order.filter((n) => n.key === "leader" || n.key === "point");
      const boxes = order.filter((n) => n.tag === "rect" && (n.key === "box" || n.key === "shadow"));
      expect(poles.length).toBe(boxes.filter((b) => b.key === "box").length * 2);
      for (const count of counts) {
        expect(at(count)).toBeGreaterThan(Math.max(...crates.map(at), ...poles.map(at)));
        expect(at(count)).toBeLessThan(Math.min(...boxes.map(at)));
        expect(count.attrs).toMatchObject({
          stroke: "var(--color-surface)",
          "paint-order": "stroke",
          "aria-hidden": "true",
        });
        expect(Number(count.attrs["stroke-width"])).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("is said in its crate's name instead", () => {
    const parts = allParts(floorOf(["machine", "machine", "gate", "dock"], 6, "u", 16, { selectable: true }));
    const lanes = parts.filter((p) => /-lane$/.test(p.key ?? "")).map((p) => JSON.stringify(p.render(CTX(16))));
    for (const { id, node } of countsOf(parts, 16)) {
      const more = String(node.children[0]).slice(1);
      expect(lanes.some((l) => l.includes(`"aria-label":"${id}, `) && l.includes(`, and ${more} more"`))).toBe(true);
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

  it("stands clear of every label's box, the pennant and the other counts, at any unit, in either layout", () => {
    // Clear places exist in every one of these floors: none falls back to covering the least.
    for (const per of PER)
      for (const kinds of LINES)
        for (const layout of ["u", "line"] as const)
          // (five figures at a few units: a floor of thousands of items takes a while to lay out)
          for (const unit of per > 1000 ? [12, 16, 24, 40, 64] : UNITS)
            for (const extra of [{ selectable: true }, { selectable: true, highlight: "s1-w1", selected: "s0-w2" }]) {
              const parts = allParts(floorOf(kinds, per, layout, unit, extra));
              // every lane draws every crate: the first draws the pennant too
              const lane = parts.find((p) => /-lane$/.test(p.key ?? ""))!;
              const pennants =
                "highlight" in extra ? [...readLane(lane.render(CTX(unit)) as VNode).pennants.values()] : [];
              if ("highlight" in extra) expect(pennants).toHaveLength(1);
              const boxes = labels(parts, unit).map((l) => [l.key, l.box] as const);
              const counts = countsOf(parts, unit).map(({ id, node }) => [id, countBox(node)] as const);
              expect(counts).toHaveLength(per > 4 ? kinds.length : 0);
              const name = `${kinds} ${layout} at ${unit}, ${per} a station, ${JSON.stringify(extra)}`;
              for (const [id, count] of counts) {
                for (const [key, box] of boxes) expect(meet(count, box), `${name}: ${key} over ${id}`).toBe(false);
                for (const p of pennants) expect(meet(count, p), `${name}: the pennant over ${id}`).toBe(false);
                for (const [other, box] of counts)
                  if (other !== id) expect(meet(count, box), `${name}: ${other} over ${id}`).toBe(false);
              }
            }
  }, 120_000);

  it("stands on its pile's open side unless a label's box, the pennant or another count is there", () => {
    for (const kinds of LINES)
      for (const layout of ["u", "line"] as const)
        for (const unit of UNITS) {
          const tops = countsOf(allParts(floorOf(kinds, 14, layout, unit)), unit).map((c) => c.id);
          for (const top of tops) {
            // the crate next to the pile: the last place in the row, followed (every lane draws every crate)
            const next = `${top.split("-w")[0]}-w${Number(top.split("-w")[1]) - 1}`;
            const parts = allParts(floorOf(kinds, 14, layout, unit, { highlight: next, selectable: true }));
            const read = parts
              .filter((p) => /-lane$/.test(p.key ?? ""))
              .map((p) => readLane(p.render(CTX(unit)) as VNode));
            const [pile, row] = [read[0].crates.get(top)!, read[0].crates.get(next)!];
            const pennant = read.find((r) => r.pennants.has(next))!.pennants.get(next)!;
            const counts = countsOf(parts, unit);
            const count = counts.find((c) => c.id === top)!;
            // its own place: on the open side, away from the crate next to it
            const open = pile[0] < row[0] ? "left" : "right";
            const own = moreBox(Number(String(count.node.children[0]).slice(1)), open, unit);
            const ownBox: Box = [own[0] + pile[0], own[1] + pile[1], own[2] + pile[0], own[3] + pile[1]];
            // (the crate's moves are each rounded to 0.1px)
            const drawn = countBox(count.node);
            if (drawn.every((v, k) => Math.abs(v - ownBox[k]) < 0.5)) continue;
            // moved: something stands in its own place, 1px clear
            const there =
              [
                ...labels(parts, unit).map((l) => l.box),
                pennant,
                ...counts.filter((c) => c !== count).map((c) => countBox(c.node)),
                ...codesOf(parts, unit),
              ].some((b) => meet(grow(b, 1.5), ownBox)) ||
              // or another station, where it would read as that one's count
              parts
                .filter((p) => /^s\d+$/.test(p.key ?? "") && p.key !== top.split("-w")[0])
                .some((p) => meet(outlineOf(p, unit), ownBox));
            expect(there, `${kinds} ${layout} at ${unit}: the count on the pile under ${top} moved for nothing`).toBe(
              true,
            );
          }
        }
  }, 60_000);

  it("stands clear of the labels even where every place by its pile is under one", () => {
    // a tall front-row label over a back-row pile: all seven places by the pile meet a label's box (round 13 left
    // "+246" with its foot under one)
    const cases: [string[], number[], number, Partial<FactoryFloorProps>][] = [
      [["arm", "arm", "scanner", "dock", "dock", "gate"], [250, 3, 7, 0, 5, 5], 16, {}],
      [["arm", "arm", "scanner", "dock", "dock", "gate"], [250, 3, 7, 0, 5, 5], 16, { selectable: true }],
    ];
    for (const [kinds, per, unit, extra] of cases) {
      const stations = stationsOf(kinds);
      const items = stations.flatMap((s, i) =>
        Array.from({ length: per[i] }, (_, k) => ({ id: `${s.id}-w${k}`, at: s.id, status: STATUSES[(i + k) % 7] })),
      );
      const parts = allParts(factoryFloor({ stations, items, layout: "u", unit, ...extra }));
      const boxes = labels(parts, unit).map((l) => [l.key, l.box] as const);
      const counts = countsOf(parts, unit);
      expect(counts.length).toBeGreaterThan(0);
      for (const { id, node } of counts)
        for (const [key, box] of boxes)
          expect(meet(countBox(node), box), `${kinds} at ${unit} ${JSON.stringify(extra)}: ${key} over ${id}`).toBe(
            false,
          );
    }
  });

  it("stays legible where a label's pole passes behind it", () => {
    // poles are drawn under every count (and every count under every label's box), so the count's halo breaks them
    let crossed = 0;
    for (const kinds of LINES)
      for (const layout of ["u", "line"] as const)
        for (const unit of UNITS) {
          const parts = allParts(floorOf(kinds, 14, layout, unit, { selectable: true }));
          const counts = countsOf(parts, unit);
          for (const label of labels(parts, unit)) {
            const pole = label.part.apart!.find((p) => p.key === `${label.key}-pole`)!;
            expect(pole.layer).toBeLessThan(COUNT_LAYER);
            for (const { part, node } of counts)
              if (meet(label.pole, countBox(node))) {
                crossed++;
                expect(part.layer).toBeGreaterThan(pole.layer);
                expect(part.layer).toBeLessThan(label.part.layer);
                expect(node.attrs.stroke).toBe("var(--color-surface)");
                expect(node.attrs["paint-order"]).toBe("stroke");
              }
          }
        }
    // poles do pass behind counts in these floors
    expect(crossed).toBeGreaterThan(0);
  });
});

describe("a label", () => {
  it("stands exactly where it does with items: [], however many items and piles there are", () => {
    // A count never moves or raises a label, and nor does where the work rests: with tracked items the labels keep
    // clear of every place work may rest (a dock's strip where the line turns into one too), whether any rests there or
    // not (round 1.0 raised the label over a turned dock while work rested on its strip, and lowered it again after).
    const place = (props: { parts: unknown[] }, unit: number) =>
      labels(allParts(props), unit).map(({ key, at, rise, box }) => ({ key, at, rise, box }));
    for (const kinds of LINES)
      for (const layout of ["u", "line"] as const)
        for (const unit of UNITS) {
          const without = place(floorOf(kinds, 0, layout, unit, { selectable: true }), unit);
          const one = place(floorOf(kinds, 1, layout, unit, { selectable: true }), unit);
          expect(one, `${kinds} ${layout} at ${unit}`).toEqual(without);
          for (const per of [2, ...PER])
            for (const extra of [{}, { highlight: "s1-w1", selected: "s2-w5" }]) {
              const piled = place(floorOf(kinds, per, layout, unit, { selectable: true, ...extra }), unit);
              expect(piled, `${kinds} ${layout} at ${unit}, ${per} a station`).toEqual(one);
            }
        }
  }, 120_000);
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

describe("a floor with piles", () => {
  it("is laid out in little more time than the same floor with items: []", () => {
    // Round 12 searched up to a thousand places for each count, laying out the labels again for each: 24 stations took
    // 20–28 ms, 5–30 times as long. Now each count tries a handful of places against labels already laid out, and what
    // is left is the work of tracking the items (here 1.2–1.6 times as long; the bound leaves room for a busy machine).
    const kinds = Array.from({ length: 24 }, (_, i) => ["machine", "press", "scanner", "arm", "gate", "dock"][i % 6]);
    const stations = stationsOf(kinds);
    const piled = itemsOf(stations, 6);
    // (what depends on the unit the scene draws at is laid out when a part is first drawn at it: the labels and the
    // counts are drawn here, which the crates the scene draws besides would swamp)
    const lay = (items: FloorItem[]) =>
      allParts(factoryFloor({ stations, items, unit: 16, selectable: true, highlight: "s1-w1" }))
        .filter((p) => p.layer === 1 || p.layer === COUNT_LAYER)
        .forEach((p) => p.render(CTX(16)));
    // warmed up, the best of many rounds, taken in turns
    for (let i = 0; i < 100; i++) [[], piled].forEach(lay);
    const best = [Infinity, Infinity];
    for (let round = 0; round < 40; round++)
      [[], piled].forEach((items, k) => {
        const start = performance.now();
        for (let i = 0; i < 10; i++) lay(items);
        best[k] = Math.min(best[k], (performance.now() - start) / 10);
      });
    expect(best[1] / best[0]).toBeLessThan(2);
    // (laying out the labels and counts, a thousand floors take 2–4 s: the default 5 s is too little on a busy machine)
  }, 30_000);
});
