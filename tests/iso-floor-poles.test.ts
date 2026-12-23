// That FactoryFloor's labels keep clear of each other whole: no label's pole (its step included) or point comes within
// 2px of another label's point, pole or box, and no two boxes meet (iso-floor-clearance.test.ts: what lies under them).
import { describe, expect, it } from "vitest";
import { factoryFloor, type FactoryFloorProps, type FloorItem, type FloorStation } from "../src/core/iso/factory-floor";
import { LABEL_STEP_UP } from "../src/core/iso/iso-internal";
import type { IsoPart } from "../src/core/iso/scene";
import type { VNode } from "../src/core/vnode";

type Box = [x0: number, y0: number, x1: number, y1: number];
/** Whether two boxes come within `gap` px of each other. */
const near = (a: Box, b: Box, gap: number) =>
  a[0] < b[2] + gap && b[0] < a[2] + gap && a[1] < b[3] + gap && b[1] < a[3] + gap;
const kids = (n: VNode) => n.children.filter((c): c is VNode => typeof c === "object" && c !== null);
const CTX = (unit: number) => ({ unit, pid: "f", offset: [0, 0, 0] as [number, number, number] });

/** Each label as drawn: its pole (the leader, 1px wide), its point (2px round) and its box, its focus ring included. */
function drawn(props: FactoryFloorProps) {
  const unit = props.unit ?? 32;
  const parts = (factoryFloor(props).parts.flat(9) as (IsoPart | null | false)[]).filter((p): p is IsoPart => !!p);
  return parts
    .filter((p) => p.layer === 1)
    .map((p) => {
      // with tracked work, its pole and point stand apart from it, in a layer of their own
      const all = [p, ...(p.apart ?? [])].flatMap((q) => kids(q.render(CTX(unit)) as VNode));
      const by = (key: string) => all.find((c) => c.key === key);
      const [line, point, rect, step] = [by("leader")!, by("point")!, by("box")!, by("step")];
      const ring = all.some((c) => c.key === "press" || c.key === "shadow") ? 3 : 0;
      const [x, y, w, hgt] = ["x", "y", "width", "height"].map((k) => Number(rect.attrs[k]));
      const [px, py, top] = [line.attrs.x1, line.attrs.y1, line.attrs.y2].map(Number);
      const [cx, cy, r] = [point.attrs.cx, point.attrs.cy, point.attrs.r].map(Number);
      const pole: Box[] = [[px - 0.5, top, px + 0.5, py]];
      if (step) {
        // up from the point, across to the leader: M x y V y' H x'
        const [ax, ay, up, across] = String(step.attrs.d)
          .match(/-?[\d.]+(e-?\d+)?/g)!
          .map(Number);
        pole.push(
          [ax - 0.5, up, ax + 0.5, ay],
          [Math.min(ax, across) - 0.5, up - 0.5, Math.max(ax, across) + 0.5, up + 0.5],
        );
      }
      return {
        key: String(p.key).replace(/-label$/, ""),
        pole,
        point: [[cx - r, cy - r, cx + r, cy + r]] as Box[],
        box: [[x - ring, y - ring, x + w + ring, y + hgt + ring]] as Box[],
      };
    });
}

/** What of one label comes within `gap` px of what of another: every pole and point, and their boxes. */
function crossings(props: FactoryFloorProps, gap: number): string[] {
  const ls = drawn(props);
  const out: string[] = [];
  for (const a of ls)
    for (const b of ls) {
      if (a === b) continue;
      for (const what of ["pole", "point"] as const)
        for (const of of ["pole", "point", "box"] as const)
          if (a[what].some((p) => b[of].some((q) => near(p, q, gap))))
            out.push(`${a.key}'s ${what} on ${b.key}'s ${of}`);
      if (a.key < b.key && near(a.box[0], b.box[0], 0)) out.push(`${a.key}'s box on ${b.key}'s box`);
    }
  return out;
}

const NAMES = ["Intake", "Lint", "Build", "Test", "Review", "Release approval", "Canary", "Ship", "Docs", "Audit", "Pack", "Sign"]; // prettier-ignore
const CJK = ["受付", "検査", "ビルド", "テスト", "レビュー", "出荷"];
const WIDE = ["レビュー待ち中です", "검토 대기 중", "ＷＯ－１０９３", "✅⭐⏳ 3m", "🚀 ビルド 12/40", "QA レビュー 3m"];
const MIXED: FloorStation["variant"][] = ["dock", "press", "machine", "scanner", "gate", "arm", "dock", "machine", "press", "gate", "scanner", "dock"]; // prettier-ignore
const KINDS = ["machine", "press", "scanner", "arm", "dock", "gate"] as const;
/** Every variant alone, and mixes of them: the one the docs use, turned on by one to five places, and backwards. */
const MIXES: [name: string, of: (i: number) => FloorStation["variant"]][] = [
  ...KINDS.map((k): [string, (i: number) => FloorStation["variant"]] => [`${k}s`, () => k]),
  ...[0, 1, 2, 3, 4, 5].map((by): [string, (i: number) => FloorStation["variant"]] => [`mixed+${by}`, (i) => MIXED[(i + by) % 12]]), // prettier-ignore
  ["mixed backwards", (i) => MIXED[11 - i]],
];
const fill = (stations: FloorStation[]): FloorItem[] =>
  stations.flatMap((s) => Array.from({ length: 4 }, (_, k) => ({ id: `${s.id}-w${k}`, at: s.id })));

/** What of the labels crosses on every floor of 1 to 12 stations, of every mix, in a line and a U, at these units. */
function sweep(units: number[]): string[] {
  const out: string[] = [];
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    for (const unit of units)
      for (const [mix, variant] of MIXES)
        for (const layout of ["u", "line"] as const)
          for (const words of ["latin", "cjk"] as const) {
            const stations = NAMES.slice(0, n).map((label, i): FloorStation => ({
              id: `s${i}`,
              label: words === "cjk" ? CJK[i % CJK.length] : label,
              status: "running",
              variant: variant(i),
              detail: words === "cjk" ? WIDE[i % WIDE.length] : undefined,
            }));
            for (const items of [false, true]) {
              const name = `${n} ${mix} in a ${layout} at ${unit}, ${words}${items ? ", with items" : ""}`;
              for (const c of crossings(
                { stations, layout, unit, selectable: true, items: items ? fill(stations) : undefined },
                2,
              ))
                out.push(`${name}: ${c}`);
            }
          }
  return out;
}

describe("FactoryFloor's labels", () => {
  it("keep their poles and points clear of each other's points, poles and boxes: the case reported", () => {
    // a U of mixed variants: the front row's s4 ran its pole straight up through s2's point and pole, 0.3px apart
    for (const n of [7, 8])
      for (const unit of [16, 20, 24]) {
        const stations = NAMES.slice(0, n).map((label, i): FloorStation => ({ id: `s${i}`, label, status: "running", variant: MIXED[i] })); // prettier-ignore
        expect(crossings({ stations, layout: "u", unit, selectable: true }, 2), `${n} at ${unit}`).toEqual([]);
        const wide = stations.map((s, i) => ({ ...s, detail: WIDE[i % WIDE.length] }));
        expect(crossings({ stations: wide, layout: "u", unit, selectable: true }, 2), `${n} wide at ${unit}`).toEqual(
          [],
        );
      }
  });

  it("keep their poles and points clear of each other's points, poles and boxes: from unit 12 up, in a line or a U", () => {
    const out = sweep([12, 16, 20, 24, 32, 40, 48]);
    expect(out.length, out.slice(0, 30).join("\n")).toBe(0);
  }, 600_000);

  it("keep their poles and points clear of each other's points, poles and boxes: below unit 12, down to 4", () => {
    // where the labels stand far taller and wider than the stations under them, a pole hung first took the room
    // another needed to step round the point over it (62 of 1,500 random floors at units 4–10)
    const out = sweep([4, 4.5, 5, 5.64, 6, 7, 8, 9, 10, 11]);
    expect(out.length, out.slice(0, 30).join("\n")).toBe(0);
  }, 600_000);

  it("keep their poles and points clear of each other's points, poles and boxes below unit 12: the cases reported", () => {
    const line = (n: number, variant: (i: number) => FloorStation["variant"], extra: Partial<FloorStation> = {}) =>
      NAMES.slice(0, n).map((label, i): FloorStation => ({ id: `s${i}`, label, status: "running", variant: variant(i), ...extra })); // prettier-ignore
    // five scanners in a U at 7: the front row's s4 ran straight up through s0's point and pole, walled in by s3's
    // pole, which had stepped 30 px left round s1's point
    expect(crossings({ stations: line(5, () => "scanner"), layout: "u", unit: 7, selectable: true }, 2)).toEqual([]);
    // five of the docs' mix at 8: s0's pole through the plate of the gate in front of it
    expect(crossings({ stations: line(5, (i) => MIXED[i]), layout: "u", unit: 8, selectable: true }, 2)).toEqual([]);
    // five docks at 5, nine of the mix at 4
    expect(crossings({ stations: line(5, () => "dock"), layout: "u", unit: 5, selectable: true }, 2)).toEqual([]);
    expect(crossings({ stations: line(9, (i) => MIXED[i]), layout: "u", unit: 4, selectable: true }, 2)).toEqual([]);
    // the fuzzer's: seven docks with wide words and a queue, at 5.64
    const docks = line(7, () => "dock", { detail: "ＷＯ－１０９３" }).map((s, i) => ({ ...s, label: i < 2 ? "ビルド検査工程" : s.label, queue: i === 6 ? 3 : undefined })); // prettier-ignore
    expect(crossings({ stations: docks, layout: "u", unit: 5.64, selectable: true }, 2)).toEqual([]);
  });

  it("cannot all be kept clear below unit 4: two points stand within the first rise of a pole", () => {
    // where the line of a U turns, a gate's lamp stands right under a dock's point, 11.4 px under it at unit 4: room
    // for the pole's 6 px rise and its step under the point; at 3.7, none, however the labels hang
    const v = ["machine", "gate", "press", "machine", "arm", "gate", "dock", "arm", "gate", "press", "press", "machine", "press", "gate", "scanner"] as const; // prettier-ignore
    const stations = v.map((variant, i): FloorStation => ({ id: `s${i}`, label: NAMES[i % 12], status: "running", variant })); // prettier-ignore
    const centre = (b: Box) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
    const gap = (unit: number) => {
      const ls = drawn({ stations, layout: "u", unit, selectable: true });
      const [[dx, dock], [gx, gate]] = ["s6", "s8"].map((k) => centre(ls.find((l) => l.key === k)!.point[0]));
      expect(Math.abs(gx - dx)).toBeLessThan(0.5);
      return gate - dock;
    };
    // the pole's first rise, the half pixel of the step across it, the gap, and the radius of the point over it
    const room = LABEL_STEP_UP + 0.5 + 2 + 2;
    expect(gap(4)).toBeGreaterThan(room);
    expect(gap(3.7)).toBeLessThan(room);
    expect(crossings({ stations, layout: "u", unit: 4, selectable: true }, 2)).toEqual([]);
    expect(crossings({ stations, layout: "u", unit: 3.7, selectable: true }, 2)).not.toEqual([]);
  });
});
