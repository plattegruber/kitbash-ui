// That FactoryFloor's labels keep clear of each other whole: no label's pole (its step included) or point comes within
// 2px of another label's point, pole or box, and no two boxes meet (iso-floor-clearance.test.ts: what lies under them).
import { describe, expect, it } from "vitest";
import { factoryFloor, type FactoryFloorProps, type FloorItem, type FloorStation } from "../src/core/iso/factory-floor";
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

  it("keep their poles and points clear of each other's points, poles and boxes: at any unit, in a line or a U", () => {
    const out: string[] = [];
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
      for (const unit of [12, 16, 20, 24, 32, 40, 48])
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
                  // prettier-ignore
                  out.push(`${name}: ${c}`);
              }
            }
    expect(out.length, out.slice(0, 30).join("\n")).toBe(0);
  }, 600_000);
});
