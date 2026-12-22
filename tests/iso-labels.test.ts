// FactoryFloor lays out its stations' labels: they never overlap each other, whatever the unit, the layout or the words.
import { describe, expect, it } from "vitest";
import { factoryFloor, type FloorStation } from "../src/core/iso/factory-floor";
import { isoGroup, isoScene, type IsoPart } from "../src/core/iso/scene";
import { ISO_COS, ISO_SIN, project } from "../src/core/iso/projection";
import { toHtml, type VNode } from "../src/core/vnode";

type Box = [x0: number, y0: number, x1: number, y1: number];
interface Drawn {
  key: string;
  box: Box;
  /** The pole, down to its point. */
  pole: Box;
}

const SHORT = ["Intake", "Lint", "Build", "Test", "Review", "Release approval", "Canary", "Ship", "Docs", "Audit"];
const LONG = [
  "Intake from the tracker",
  "Lint and format check",
  "Build every package",
  "Integration test suite",
  "Security review board",
  "Release approval gate",
  "Canary in one region",
  "Ship to every region",
  "Publish documentation",
  "Audit and archive logs",
];
const VARIANTS: FloorStation["variant"][] = [
  "dock",
  "scanner",
  "press",
  "arm",
  "gate",
  "machine",
  "gate",
  "dock",
  "press",
  "scanner",
];
const STATUSES: FloorStation["status"][] = [
  "done",
  "running",
  "running",
  "blocked",
  "blocked",
  "failed",
  "queued",
  "idle",
  "running",
  "queued",
];
const floor = (n: number, long: boolean, detail: boolean): FloorStation[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `s${i}`,
    label: (long ? LONG : SHORT)[i],
    status: STATUSES[i],
    variant: VARIANTS[i],
    load: (i * 0.37) % 1,
    detail: detail ? undefined : "",
  }));

/** Each label's box and pole as drawn, read back from its markup. */
function labels(parts: IsoPart[], unit: number): Drawn[] {
  return parts.map((p) => {
    const node = p.render({ unit, pid: "f", offset: [0, 0, 0] }) as VNode;
    const kids = node.children.filter((c): c is VNode => typeof c === "object" && c !== null);
    const rect = kids.find((c) => c.key === "box")!;
    const line = kids.find((c) => c.key === "leader")!;
    const [x, y, w, hgt] = ["x", "y", "width", "height"].map((k) => Number(rect.attrs[k]));
    const [x1, y1, y2] = ["x1", "y1", "y2"].map((k) => Number(line.attrs[k]));
    return { key: p.key ?? "", box: [x, y, x + w, y + hgt], pole: [x1 - 2, y2, x1 + 2, y1 + 2] };
  });
}

/** Whether two boxes share any area, each grown by `pad`. */
const meet = (a: Box, b: Box, pad = 0) =>
  a[0] - pad < b[2] + pad && b[0] - pad < a[2] + pad && a[1] - pad < b[3] + pad && b[1] - pad < a[3] + pad;

describe("FactoryFloor's labels", () => {
  it("never overlap each other or another label's pole, from unit 14 to 64, in either layout, with any words", () => {
    // light and dark draw the same shapes: the theme changes only colours
    for (const layout of ["line", "u"] as const)
      for (let n = 3; n <= 10; n++)
        for (const long of [false, true])
          for (const detail of [true, false])
            for (const selectable of [false, true])
              for (let unit = 14; unit <= 64; unit += 2) {
                const name = `${layout}, ${n} stations, ${long ? "long" : "short"} titles${detail ? "" : " alone"} at ${unit}${selectable ? ", selectable" : ""}`;
                const props = factoryFloor({ stations: floor(n, long, detail), layout, unit, selectable });
                const drawn = labels(
                  (props.parts.flat(9) as (IsoPart | null)[]).filter((p): p is IsoPart => !!p && p.layer === 1),
                  unit,
                );
                expect(drawn, name).toHaveLength(n);
                // a button's focus ring reaches 3px past its box: two rings never touch either
                const pad = selectable ? 3 : 0;
                for (const a of drawn)
                  for (const b of drawn) {
                    if (a === b) continue;
                    expect(meet(a.box, b.box, pad), `${name}: ${a.key} on ${b.key}`).toBe(false);
                    expect(meet(a.box, b.pole), `${name}: ${a.key} over the pole of ${b.key}`).toBe(false);
                  }
              }
  }, 30_000); // a sweep of 400 floors: slow on a busy machine

  it("stand inside the scene's frame", () => {
    for (const layout of ["line", "u"] as const)
      for (const n of [3, 6, 10])
        for (const unit of [14, 16, 20, 24, 32, 48, 64]) {
          const svg = isoScene(factoryFloor({ stations: floor(n, true, true), layout, unit }), "f");
          const [minX, minY, width, height] = String(svg.attrs.viewBox).split(" ").map(Number);
          const boxes: Box[] = [];
          const visit = (v: VNode) => {
            const kids = v.children.filter((c): c is VNode => typeof c === "object" && c !== null);
            const rect = kids.find((c) => c.key === "box" && c.tag === "rect");
            if (rect && kids.some((c) => c.key === "title")) {
              const [x, y, w, hgt] = ["x", "y", "width", "height"].map((k) => Number(rect.attrs[k]));
              boxes.push([x, y, x + w, y + hgt]);
            }
            kids.forEach(visit);
          };
          visit(svg);
          expect(boxes, `${layout}, ${n} at ${unit}`).toHaveLength(n);
          for (const [x0, y0, x1, y1] of boxes) {
            expect(x0).toBeGreaterThanOrEqual(minX);
            expect(y0).toBeGreaterThanOrEqual(minY);
            expect(x1).toBeLessThanOrEqual(minX + width);
            expect(y1).toBeLessThanOrEqual(minY + height);
          }
        }
  });

  it("stand where they did when they do not meet: a wide floor's labels keep their poles", () => {
    const props = factoryFloor({ stations: floor(4, false, true), layout: "line", unit: 48 });
    const parts = (props.parts.flat(9) as (IsoPart | null)[]).filter((p): p is IsoPart => !!p && p.layer === 1);
    const rises = labels(parts, 48).map(({ box, pole }) => pole[3] - 2 - box[3]);
    expect(rises).toEqual([42, 30, 30, 30]);
  });

  it("move with a group they are put in, one pole each, when the floor carries work", () => {
    // items give each label a pole of its own, drawn under the crates: in a group it moves with the label
    const ff = factoryFloor({ stations: floor(3, false, true), items: [{ id: "x", at: "s1" }] });
    const points = (parts: IsoPart[]) =>
      [...toHtml(isoScene({ ...ff, parts }, "f")).matchAll(/<circle cx="([-\d.e]+)" cy="([-\d.e]+)" r="2"/g)].map(
        (m) => [Number(m[1]), Number(m[2])],
      );
    const flat = points(ff.parts as IsoPart[]);
    const grouped = points([isoGroup({ at: [0, 4, 0], key: "line" }, ff.parts)]);
    expect(flat).toHaveLength(3);
    expect(grouped).toHaveLength(3);
    // each 4 along y: down and to the left on screen
    const [dx, dy] = [-4 * ISO_COS * 32, 4 * ISO_SIN * 32];
    for (const [x, y] of grouped)
      expect(flat.some(([fx, fy]) => Math.hypot(fx + dx - x, fy + dy - y) < 1e-6)).toBe(true);
  });

  it("stand on something drawn: an arm's, a gate's and a scanner's on the top of its lamp, a press's on its crossbar", () => {
    const stations: FloorStation[] = (["machine", "press", "arm", "scanner", "gate", "dock"] as const).map(
      (variant, i) => ({
        id: `s${i}`,
        label: variant,
        status: (["running", "blocked", "idle", "queued", "running", "done"] as const)[i],
        variant,
      }),
    );
    for (const layout of ["line", "u"] as const)
      for (const unit of [16, 24, 40]) {
        const flat = (p: IsoPart): IsoPart[] => [p, ...(p.apart ?? []).flatMap(flat)];
        const parts = (factoryFloor({ stations, layout, unit }).parts.flat(9) as (IsoPart | null)[])
          .filter((p): p is IsoPart => !!p)
          .flatMap(flat);
        // a press's on the top of its crossbar (isoStation's: the station's width, 0.36 deep across its middle, its
        // top 0.6 under the top of the press's box, which its lamp reaches)
        for (const s of stations.filter((s) => s.variant === "press")) {
          const { at } = parts.find((p) => p.key === `${s.id}-label`)!;
          const press = parts.find((p) => p.key === s.id)!;
          const [x, y, z] = press.at;
          const [w, d] = press.footprint;
          const onBar =
            at[0] >= x && at[0] <= x + w && Math.abs(at[1] - (y + d / 2)) <= 0.18 && at[2] === z + press.height! - 0.6;
          expect(onBar, `press ${layout} ${unit}`).toBe(true);
        }
        for (const s of stations.filter((s) => ["arm", "scanner", "gate"].includes(s.variant!))) {
          const label = parts.find((p) => p.key === `${s.id}-label`)!;
          const [px, py] = project(label.at, unit);
          // the station's lamps as drawn: the point stands on the top of one of them
          const lamps: VNode[] = [];
          const walk = (n: VNode) => {
            if (n.tag === "circle" && n.key === "lamp") lamps.push(n);
            for (const c of n.children) if (typeof c === "object" && c) walk(c);
          };
          for (const p of parts.filter((p) => p.key === s.id || p.key?.startsWith(`${s.id}-`)))
            if (p.layer === 0) walk(p.render({ unit, pid: "f", offset: [0, 0, 0] }) as VNode);
          const on = lamps.some((l) => {
            const [cx, cy, r] = ["cx", "cy", "r"].map((k) => Number(l.attrs[k]));
            return Math.abs(cx - px) < 0.1 && Math.abs(cy - r - py) < 0.1;
          });
          expect(on, `${s.variant} ${layout} ${unit}`).toBe(true);
        }
      }
  });
});
