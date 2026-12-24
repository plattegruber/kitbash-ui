// What FactoryFloor keeps in sight under its labels, its piles' counts and its crews: the work resting at a station
// (and the pennant of the one followed), every station's code; and that the labels stand still as work moves and
// statuses change, and lay themselves out again at the unit of a scene the line's parts are put in.
import { describe, expect, it } from "vitest";
import { factoryFloor, type FactoryFloorProps, type FloorItem, type FloorStation } from "../src/core/iso/factory-floor";
import { COUNT_LAYER, pennantBox } from "../src/core/iso/iso-internal";
import { project, type Vec3 } from "../src/core/iso/projection";
import { isoAgent } from "../src/core/iso/parts";
import { isoScene, type IsoPart } from "../src/core/iso/scene";
import { toHtml, type VChild, type VNode } from "../src/core/vnode";
import { JOBS, STATIONS, toItems } from "../src/docs/guide/line";

type Box = [x0: number, y0: number, x1: number, y1: number];
type Pt = [number, number];
const meet = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const grow = ([x0, y0, x1, y1]: Box, by: number): Box => [x0 - by, y0 - by, x1 + by, y1 + by];
const kids = (n: VNode) => n.children.filter((c): c is VNode => typeof c === "object" && c !== null);
const CTX = (unit: number) => ({ unit, pid: "f", offset: [0, 0, 0] as Vec3 });
const boundsOf = (pts: Pt[]): Box => [
  Math.min(...pts.map((p) => p[0])),
  Math.min(...pts.map((p) => p[1])),
  Math.max(...pts.map((p) => p[0])),
  Math.max(...pts.map((p) => p[1])),
];

/** The outline round a set of points (Andrew's monotone chain). */
function hull(points: Pt[]): Pt[] {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Pt[]) => {
    const out: Pt[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(pts), ...half([...pts].reverse())];
}

/** Whether two convex outlines overlap, or come within `gap` px of each other: no edge of either separates them. */
function overlap(a: Pt[], b: Pt[], gap = 0): boolean {
  for (const poly of [a, b])
    for (let k = 0; k < poly.length; k++) {
      const [p, q] = [poly[k], poly[(k + 1) % poly.length]];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const n: Pt = [(q[1] - p[1]) / l, (p[0] - q[0]) / l];
      const span = (ps: Pt[]) => ps.map((v) => v[0] * n[0] + v[1] * n[1]);
      const [sa, sb] = [span(a), span(b)];
      if (Math.max(...sa) + gap <= Math.min(...sb) || Math.max(...sb) + gap <= Math.min(...sa)) return false;
    }
  return true;
}

/** The area of a box that a convex outline covers: the outline clipped to each of the box's sides in turn. */
function clippedArea([x0, y0, x1, y1]: Box, outline: Pt[]): number {
  let poly = outline;
  for (const [axis, edge, keep] of [
    [0, x0, 1],
    [0, x1, -1],
    [1, y0, 1],
    [1, y1, -1],
  ] as const) {
    const inside = (p: Pt) => (p[axis] - edge) * keep >= 0;
    const out: Pt[] = [];
    poly.forEach((p, k) => {
      const q = poly[(k + 1) % poly.length];
      if (inside(p)) out.push(p);
      if (inside(p) !== inside(q)) {
        const t = (edge - p[axis]) / (q[axis] - p[axis]);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    });
    poly = out;
  }
  let sum = 0;
  poly.forEach((p, k) => (sum += p[0] * poly[(k + 1) % poly.length][1] - poly[(k + 1) % poly.length][0] * p[1]));
  return Math.abs(sum) / 2;
}

/** Every part of a floor, the ones that stand apart from their station's included. */
const allParts = (props: { parts: unknown[] }) =>
  (props.parts.flat(9) as (IsoPart | null | false)[])
    .filter((p): p is IsoPart => !!p)
    .flatMap((p) => [p, ...(p.apart ?? [])]);

/** Each label's box as drawn, its focus ring included when it is a button, and its pole. */
function labels(parts: IsoPart[], unit: number) {
  return parts
    .filter((p) => p.layer === 1)
    .map((p) => {
      const own = kids(p.render(CTX(unit)) as VNode);
      const line = [...own, ...(p.apart ?? []).flatMap((q) => kids(q.render(CTX(unit)) as VNode))].find(
        (c) => c.key === "leader",
      )!;
      const rect = own.find((c) => c.key === "box")!;
      const ring = own.some((c) => c.key === "press" || c.key === "shadow") ? 3 : 0;
      const [x, y, w, hgt] = ["x", "y", "width", "height"].map((k) => Number(rect.attrs[k]));
      return {
        key: p.key ?? "",
        box: grow([x, y, x + w, y + hgt], ring),
        rise: Number(line.attrs.y1) - Number(line.attrs.y2),
      };
    });
}

/** Where each crate a lane draws stands on screen (its `at`, projected, plus its moves), read back from its markup. */
function crates(parts: IsoPart[], unit: number): Map<string, Pt> {
  const out = new Map<string, Pt>();
  const shift = (n: VNode) => {
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(String(n.style?.transform ?? ""));
    const t = /^([-\d.]+)px ([-\d.]+)px$/.exec(String(n.style?.translate ?? ""));
    return [0, 1].map((k) => (m ? Number(m[k + 1]) : 0) + (t ? Number(t[k + 1]) : 0));
  };
  const walk = (n: VChild, at: Pt, id: string | undefined) => {
    // (not the drawings of the looks that buried crates draw by reference)
    if (typeof n !== "object" || n === null || n.tag === "defs") return;
    const [dx, dy] = shift(n);
    const here: Pt = [at[0] + dx, at[1] + dy];
    const own =
      id ?? (n.tag === "g" && typeof n.key === "string" && n.key !== "crates" && n.key !== "flags" ? n.key : undefined);
    if (n.key === "box" && own && !out.has(own)) {
      // the crate's box, drawn from its far bottom corner: that corner is where its `at` projects
      out.set(own, here);
    }
    n.children.forEach((c) => walk(c, here, own));
  };
  const lane = parts.find((p) => /-lane$/.test(p.key ?? ""));
  if (lane) walk(lane.render(CTX(unit)), [0, 0], undefined);
  return out;
}

/** The box on screen of a crate (0.36 a side) whose far bottom corner projects to `at`, and of the pennant it may fly. */
function crateAndPennant([px, py]: Pt, unit: number): Box[] {
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((c) =>
    project([c & 1 ? 0.36 : 0, c & 2 ? 0.36 : 0, c & 4 ? 0.36 : 0], unit),
  );
  const [x0, y0, x1, y1] = boundsOf(corners);
  const [f0, g0, f1, g1] = pennantBox(unit);
  return [
    [px + x0, py + y0, px + x1, py + y1],
    [px + f0, py + g0, px + f1, py + g1],
  ];
}

/** Each station's code as painted: the box its figures take on screen (6.7px each, 8px tall), through its face's matrix. */
function codes(parts: IsoPart[], stations: FloorStation[], unit: number): { id: string; box: Box; corners: Pt[] }[] {
  const out: { id: string; box: Box; corners: Pt[] }[] = [];
  stations.forEach((s, i) => {
    const code = String(i + 1).padStart(2, "0");
    const times = (m: number[], n: number[]) => [
      m[0] * n[0] + m[2] * n[1],
      m[1] * n[0] + m[3] * n[1],
      m[0] * n[2] + m[2] * n[3],
      m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4],
      m[1] * n[4] + m[3] * n[5] + m[5],
    ];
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
          [x0 + w, y],
          [x0, y],
        ].map(([a, b]): Pt => [here[0] * a + here[2] * b + here[4], here[1] * a + here[3] * b + here[5]]);
        out.push({ id: s.id, box: boundsOf(pts), corners: pts });
      }
      n.children.forEach((c) => walk(c, here));
    };
    walk(parts.find((p) => p.key === s.id)!.render(CTX(unit)), [1, 0, 0, 1, 0, 0]);
  });
  return out;
}

/** A pile's count's box on screen, its halo included, read back from its markup (9px figures, 5.4px each). */
const counts = (parts: IsoPart[], unit: number) =>
  parts
    .filter((p) => p.layer === COUNT_LAYER)
    .flatMap((p) => kids(p.render(CTX(unit)) as VNode))
    .map((n) => {
      const w = String(n.children[0]).length * 5.4;
      const x = Number(n.attrs.x),
        y = Number(n.attrs.y);
      const x0 = x - (n.attrs["text-anchor"] === "end" ? w : n.attrs["text-anchor"] === "middle" ? w / 2 : 0);
      return { id: String(n.key).slice(5), box: [x0 - 1.5, y - 7.8, x0 + w + 1.5, y + 1.5] as Box };
    });

const NAMES = ["Intake", "Lint", "Build", "Test", "Review", "Release approval", "Canary", "Ship", "Docs", "Audit", "Pack", "Sign"]; // prettier-ignore
const MIXED: FloorStation["variant"][] = ["dock", "press", "machine", "scanner", "gate", "arm", "dock", "machine", "press", "gate", "scanner", "dock"]; // prettier-ignore
const lineOf = (n: number, variants: FloorStation["variant"][] | "machine", extra: Partial<FloorStation> = {}) =>
  NAMES.slice(0, n).map((label, i): FloorStation => ({
    id: `s${i}`,
    label,
    status: "running",
    variant: variants === "machine" ? "machine" : variants[i],
    ...extra,
  }));
/** Every place at every station filled: four a station (a pile where the line turns, which has room for three). */
const fill = (stations: FloorStation[], per = 4): FloorItem[] =>
  stations.flatMap((s) => Array.from({ length: per }, (_, k) => ({ id: `${s.id}-w${k}`, at: s.id })));

/** That no label covers a crate of the floor, nor the pennant it would fly. */
function expectClear(props: FactoryFloorProps, name: string) {
  const unit = props.unit ?? 32;
  const parts = allParts(factoryFloor(props));
  const resting = crates(parts, unit);
  expect(resting.size, name).toBeGreaterThan(0);
  const boxes = [...resting].flatMap(([id, at]) => crateAndPennant(at, unit).map((b) => [id, b] as const));
  for (const { key, box } of labels(parts, unit))
    for (const [id, b] of boxes) expect(meet(box, b), `${name}: ${key} over ${id}`).toBe(false);
}

describe("FactoryFloor's labels", () => {
  it("never cover the work resting at a station, nor its pennant, nor take its clicks: in a U at any unit an app uses", () => {
    // round 1.0 kept only a turned pad's strip clear: in a U a front-row label hung over the queue at the back-row
    // station behind it (six stations at 16: REVIEW over every crate waiting at Lint)
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
      for (const unit of [16, 20, 24, 32, 48])
        for (const variants of ["machine", MIXED] as const)
          for (const layout of ["u", "line"] as const) {
            const stations = lineOf(n, variants);
            expectClear(
              { stations, items: fill(stations), layout, unit, selectable: true },
              `${n} ${variants === "machine" ? "machines" : "mixed"} in a ${layout} at ${unit}`,
            );
          }
  }, 60_000);

  it("leave the queue into the back row of a U in sight: the cases reported", () => {
    const six = ["Intake", "Lint", "Build", "Test", "Review", "Ship"].map((label, i): FloorStation => ({
      id: `s${i}`,
      label,
      status: "running",
    }));
    for (const at of ["s1", "s2"])
      expectClear(
        { stations: six, items: [1, 2, 3].map((k) => ({ id: `W${k}`, at })), unit: 16 },
        `six machines at 16, three at ${at}`,
      );
    const review: FloorStation[] = [
      { id: "intake", label: "Intake", status: "done", variant: "dock" },
      { id: "build", label: "Build", status: "running", variant: "press" },
      { id: "test", label: "Test", status: "failed", variant: "machine" },
      { id: "review", label: "Review", status: "blocked", variant: "arm" },
      { id: "deploy", label: "Deploy", status: "idle", variant: "machine" },
      { id: "ship", label: "Ship", status: "idle", variant: "dock" },
    ];
    for (const unit of [16, 20, 24, 32])
      expectClear(
        {
          stations: review,
          items: [1, 2, 3].map((k) => ({ id: `PR-${k}`, at: "test", status: "failed" })),
          highlight: "PR-1",
          selectable: true,
          unit,
        },
        `REVIEW, an arm, over the failed work at Test, at ${unit}`,
      );
    // the guide's line at the default unit, four jobs queued at the scanner
    expectClear(
      {
        stations: STATIONS,
        items: ["PR-410", "PR-411", "PR-412", "PR-413"].map((id) => ({ id, at: "test" })),
        selectable: true,
      },
      "the guide's line, four queued at Test",
    );
    // a front-row dock's own label, over the work on it (CHANGELOG 1.0.0: "a front-row dock's pile clears its label")
    for (const unit of [24, 32, 48])
      for (const k of [1, 2, 3, 4, 6])
        expectClear(
          {
            layout: "u",
            unit,
            stations: ["Build", "Test", "Stage", "Ship"].map((label, i) => ({
              id: `s${i}`,
              label,
              status: "running",
              variant: i === 3 ? "dock" : "machine",
            })),
            items: Array.from({ length: k }, (_, j) => ({ id: `D${j}`, at: "s3", status: "done" })),
          },
          `SHIP over ${k} on its dock at ${unit}`,
        );
  });

  it("never cover a station's code", () => {
    // six gates at 32: SHIP's plate over the 0 of Intake's 01, STAGE's over Build's 02
    for (const n of [3, 5, 6, 8, 10])
      for (const unit of [16, 24, 32, 40, 48])
        for (const variant of ["machine", "press", "scanner", "gate", "arm", "dock"] as const)
          for (const items of [false, true]) {
            const stations = lineOf(n, "machine", { variant });
            const parts = allParts(factoryFloor({ stations, unit, items: items ? fill(stations, 2) : undefined }));
            const painted = codes(parts, stations, unit);
            for (const { key, box } of labels(parts, unit))
              for (const { id, box: code } of painted)
                expect(meet(box, code), `${n} ${variant}s at ${unit}${items ? " with items" : ""}: ${key} over ${id}'s code`).toBe(false); // prettier-ignore
          }
  });

  it("stand where they did as work moves, statuses change and the load ticks", () => {
    const place = (props: FactoryFloorProps) =>
      // where each stands: its pole and its top (its width follows its words, and its pole stays where it is)
      labels(allParts(factoryFloor(props)), props.unit ?? 32).map(({ key, box, rise }) => ({ key, top: box[1], rise }));
    for (const unit of [16, 20, 24, 32])
      for (const n of [3, 4, 5, 6, 7, 8]) {
        // work landing on a dock where the line turns (it raised the dock's label by 3–21 px)
        const turn = Math.ceil(n / 2);
        const stations = NAMES.slice(0, n).map((label, i): FloorStation => ({
          id: `s${i}`,
          label,
          status: "running",
          variant: i === turn && n > 4 ? "dock" : "machine",
        }));
        const none = place({ stations, unit, items: [] });
        for (const at of stations.map((s) => s.id))
          expect(place({ stations, unit, items: [{ id: "x", at }] }), `${n} at ${unit}, the item at ${at}`).toEqual(
            none,
          );
        // a station going idle or done: its shorter second line narrowed its label (QA and CI dropped 6px at 16)
        const short = ["QA", "CI", "PR", "Ops", "Doc", "Rel", "Fix", "Tag"].slice(0, n);
        const of = (status: FloorStation["status"], load?: number) =>
          place({
            unit,
            stations: short.map((label, i) => ({ id: `s${i}`, label, status: i === 1 ? status : "running", load: i === 2 ? load : undefined })), // prettier-ignore
          });
        const running = of("running");
        for (const status of ["idle", "queued", "blocked", "failed", "done"] as const)
          expect(of(status), `${n} at ${unit}, s1 ${status}`).toEqual(running);
        const loaded = of("running", 0);
        for (const load of [0.05, 0.5, 1]) expect(of("running", load), `${n} at ${unit}, load ${load}`).toEqual(loaded);
      }
  });

  it("keep the scene's frame where it was as statuses change, the load ticks and work moves", () => {
    // the frame round the drawing and, with `fit`, its scale
    const frame = (props: FactoryFloorProps) => {
      const svg = isoScene(factoryFloor(props), "f");
      return `${svg.attrs.viewBox} ${svg.attrs.width}`;
    };
    // the case reported: Intake, a gate at the right end, going from blocked to running at 20 narrowed its plate from
    // "Needs you" to "Running" and the frame with it, by 12px: the drawing grew and the page under it moved by 16px
    const reported = (status: FloorStation["status"]): FactoryFloorProps => ({
      fit: true,
      unit: 20,
      stations: [
        { id: "a", label: "Lint", status: "done" },
        { id: "b", label: "Build", status: "queued", variant: "arm", load: 0.5 },
        { id: "c", label: "Unit tests", status: "failed", load: 0.5 },
        { id: "d", label: "Intake", status, variant: "gate" },
      ],
      items: [{ id: "W1", at: "b" }],
    });
    for (const status of ["running", "idle", "queued", "failed", "done"] as const)
      expect(frame(reported(status)), status).toBe(frame(reported("blocked")));
    // every station's status, its load and the work, on floors whose labels at either end set the frame (a label hung
    // left of its pole at the left end, too)
    const STATUSES = ["idle", "queued", "running", "blocked", "failed", "done"] as const;
    for (const unit of [12, 16, 20, 24, 32, 48])
      for (const n of [1, 2, 4, 5, 8, 12])
        for (const variants of ["machine", MIXED] as const)
          for (const layout of ["u", "line"] as const) {
            const stations = lineOf(n, variants).map((s, i) => ({
              ...s,
              label: i === n - 1 ? "Notify" : s.label,
              status: STATUSES[i % 6],
              load: i % 3 === 2 ? 0.25 : undefined,
            }));
            const items = fill(stations, 2);
            const name = `${n} ${variants === "machine" ? "machines" : "mixed"} in a ${layout} at ${unit}`;
            const base = frame({ stations, items, layout, unit, fit: true });
            const changed = (to: (s: FloorStation, i: number) => Partial<FloorStation>) =>
              frame({ stations: stations.map((s, i) => ({ ...s, ...to(s, i) })), items, layout, unit, fit: true });
            for (const status of STATUSES)
              expect(
                changed(() => ({ status })),
                `${name}, all ${status}`,
              ).toBe(base);
            for (const load of [0, 0.05, 1])
              expect(changed((s) => ({ load: s.load === undefined ? undefined : load })), `${name}, load ${load}`).toBe(base); // prettier-ignore
            const moved = items.map((it, k) => ({ ...it, at: stations[(k * 7) % n].id }));
            expect(frame({ stations, items: moved, layout, unit, fit: true }), `${name}, work moved`).toBe(base);
          }
  }, 120_000);

  it("keep the scene's frame where it was as the reader's choice changes, on a floor they cannot select from too", () => {
    const frame = (props: FactoryFloorProps) => {
      const svg = isoScene(factoryFloor(props), "f");
      return `${svg.attrs.viewBox} ${svg.attrs.width}`;
    };
    const STATUSES = ["idle", "queued", "running", "blocked", "failed", "done"] as const;
    // the case reported: the five-station U at 4, a status at each station, not selectable; `selected: "s0"` raised
    // the frame's top by the 3px of the chosen label's ring and shadow (and at 12 and 20)
    for (const unit of [4, 12, 20])
      for (const n of [1, 5, 8])
        for (const layout of ["u", "line"] as const)
          for (const withItems of [false, true]) {
            const stations = lineOf(n, "machine").map((s, i) => ({ ...s, status: STATUSES[i % 6] }));
            const items = withItems ? fill(stations, 2) : undefined;
            for (const selectable of [false, true]) {
              const at = (selected?: string) => frame({ stations, items, layout, unit, selectable, selected });
              const base = at();
              for (const id of [...stations.map((s) => s.id), ...(items ?? []).slice(0, 1).map((it) => it.id)])
                expect(at(id), `${n} in a ${layout} at ${unit}${withItems ? ", items" : ""}${selectable ? ", selectable" : ""}: ${id} chosen`).toBe(base); // prettier-ignore
            }
          }
  }, 60_000);
});

describe("FactoryFloor's piles' counts", () => {
  it("never stand on a station's code", () => {
    // "+6" over the 03 on the turn station's face; with presses, "+2" in place of the 03
    const cases: [FloorStation["variant"], number, number][] = [
      ["machine", 5, 32],
      ["machine", 6, 32],
      ["machine", 9, 32],
      ["machine", 9, 48],
      ["press", 5, 32],
      ["press", 5, 48],
      ["press", 9, 24],
    ];
    for (const [variant, k, unit] of cases) {
      const stations = lineOf(6, "machine", { variant });
      const parts = allParts(
        factoryFloor({ stations, unit, items: Array.from({ length: k }, (_, j) => ({ id: `W${j}`, at: "s3" })) }),
      );
      const painted = codes(parts, stations, unit);
      // all six, or none where the faces are too small for them
      expect([0, 6], `${variant}s at ${unit}`).toContain(painted.length);
      if (unit >= 32) expect(painted, `${variant}s at ${unit}`).toHaveLength(6);
      const drawn = counts(parts, unit);
      expect(drawn).toHaveLength(1);
      for (const { id, box } of drawn)
        for (const code of painted)
          expect(meet(box, code.box), `${k} ${variant}s at ${unit}: ${id}'s count on ${code.id}'s code`).toBe(false);
    }
    for (const variants of ["machine", MIXED] as const)
      for (const unit of [16, 24, 32, 48]) {
        const stations = lineOf(8, variants);
        const parts = allParts(factoryFloor({ stations, unit, items: fill(stations, 7) }));
        const painted = codes(parts, stations, unit);
        for (const { id, box } of counts(parts, unit))
          for (const code of painted)
            expect(meet(box, code.box), `${variants} at ${unit}: ${id}'s count on ${code.id}'s code`).toBe(false);
      }
  });

  it("stand off the station before their pile, where they would read as its count", () => {
    // at 16 the "+2" of Lint's pile, at the far end of its row, stood on Intake's face beside its lamp
    for (const unit of [16, 20]) {
      const stations = ["Intake", "Lint", "Build", "Test"].map((label, i): FloorStation => ({
        id: `s${i}`,
        label,
        status: "running",
      }));
      const ff = factoryFloor({ stations, unit, title: "Line A", items: fill(stations, 6) });
      const parts = allParts(ff);
      const drawn = counts(parts, unit);
      expect(drawn).toHaveLength(4);
      for (const { id, box } of drawn) {
        const i = Number(id.slice(1, id.indexOf("-")));
        if (i === 0) continue;
        // the machine before it, as drawn: its box's outline on screen (its body; its lamp stands on its far corner)
        const before = parts.find((p) => p.key === `s${i - 1}`)!;
        const [x, y] = before.at;
        const corners = [
          [x, y + 2, 1.3],
          [x, y, 1.3],
          [x + 2, y, 1.3],
          [x + 2, y, 0],
          [x + 2, y + 2, 0],
          [x, y + 2, 0],
        ].map((c) => project(c as Vec3, unit));
        // no more than a sliver of the count (its halo's edge, a stroke of its plus) over that outline
        const share = clippedArea(box, corners) / ((box[2] - box[0]) * (box[3] - box[1]));
        expect(share, `at ${unit}: the count of ${id}'s pile on s${i - 1}`).toBeLessThan(0.1);
      }
    }
  });
});

/** A box's eight corners on screen. */
const cornersOf = (at: Vec3, [w, d, hgt]: number[], unit: number): Pt[] =>
  [0, 1, 2, 3, 4, 5, 6, 7].map((c) =>
    project([at[0] + (c & 1 ? w : 0), at[1] + (c & 2 ? d : 0), at[2] + (c & 4 ? hgt : 0)], unit),
  );

describe("FactoryFloor's crews", () => {
  it("never stand on a station's code, nor on the queue's pile, where the line turns into a scanner, a gate or an arm too", () => {
    // the second of a crew of two stood on the 04 of the first front-row scanner, gate or arm (in its near right corner)
    const agentOutline = (p: IsoPart, unit: number, dx: number): Pt[] => {
      // its body as drawn: a box 0.38 a side, lifted 0.2 while at work, and its antenna 7px over its top
      const [x, y] = p.at;
      const s = 0.38,
        lift = 0.2;
      const pts = [
        [x + dx, y + s, lift + s],
        [x + dx, y, lift + s],
        [x + dx + s, y, lift + s],
        [x + dx + s, y, lift],
        [x + dx + s, y + s, lift],
        [x + dx, y + s, lift],
      ].map((c) => project(c as Vec3, unit));
      const [tx, ty] = project([x + dx + s / 2, y + s / 2, lift + s], unit);
      return [...pts, [tx, ty - 9]];
    };
    // (a dock's crew, at its far left at 20, brushes its code with an antenna: not what was reported, left as it was)
    for (const variant of ["machine", "press", "scanner", "gate", "arm"] as const)
      for (const unit of [20, 24, 32, 48, 64])
        for (const n of [5, 6, 8])
          for (const queue of [0, 3, 12])
            for (const items of [false, true]) {
              const stations = lineOf(n, "machine", { variant, agents: 3, queue });
              const parts = allParts(factoryFloor({ stations, unit, items: items ? [] : undefined }));
              const painted = codes(parts, stations, unit);
              // and the queue's pile, which they would hide (a first fix stood the crew in front of it)
              const piles = parts
                .filter((p) => /-queue$/.test(p.key ?? ""))
                .map((p) => ({ key: p.key, outline: hull(cornersOf(p.at, [...p.footprint, p.height ?? 0], unit)) }));
              for (const agent of parts.filter((p) => /-agent\d$/.test(p.key ?? "")))
                for (const dx of [0, 0.2]) {
                  const outline = hull(agentOutline(agent, unit, dx));
                  for (const code of painted)
                    expect(overlap(outline, hull(code.corners)), `${n} ${variant}s at ${unit}, queue ${queue}${items ? ", items" : ""}: ${agent.key} on ${code.id}'s code`).toBe(false); // prettier-ignore
                  for (const pile of piles)
                    expect(overlap(outline, pile.outline), `${n} ${variant}s at ${unit}, queue ${queue}: ${agent.key} on ${pile.key}`).toBe(false); // prettier-ignore
                }
            }
  });

  it("stand clear on screen of the piles at every unit from 4 up, the queue's and the tracked work's, antennas and bobbing included", () => {
    // what a part draws on screen, read from its markup: its faces through their matrices, its antenna's line and ball;
    // what bobs (iso-hover) drawn at the top of its bob too, by its `--iso-bob` (else the 3px of the keyframes). Faint
    // shapes (a shadow on the floor, a face's tint) are left out. Clear means half a pixel apart.
    const drawn = (root: VChild): Pt[] => {
      const out: Pt[] = [];
      const times = (m: number[], n: number[]) => [
        m[0] * n[0] + m[2] * n[1],
        m[1] * n[0] + m[3] * n[1],
        m[0] * n[2] + m[2] * n[3],
        m[1] * n[2] + m[3] * n[3],
        m[0] * n[4] + m[2] * n[5] + m[4],
        m[1] * n[4] + m[3] * n[5] + m[5],
      ];
      const walk = (n: VChild, m: number[], bob: number) => {
        if (typeof n !== "object" || n === null || n.attrs.opacity !== undefined) return;
        const t = /^(matrix|translate)\(([^)]*)\)$/.exec(String(n.attrs.transform ?? ""));
        const v = t?.[2].split(/[\s,]+/).map(Number);
        const here = v ? times(m, t![1] === "matrix" ? v : [1, 0, 0, 1, v[0], v[1] || 0]) : m;
        const hover = /iso-hover/.test(String(n.style?.animation ?? ""));
        const up = hover ? bob + parseFloat(String(n.style?.["--iso-bob"] ?? "3px")) : bob;
        const a = (k: string) => Number(n.attrs[k] ?? 0);
        // a face's outline as its geometry (its ink stroke, 1.25px at any unit, is wider than an agent at 4); the
        // antenna's line and ball with their strokes, which are what reaches past the agent's box
        const half = n.attrs.stroke && n.tag !== "rect" ? a("stroke-width") / 2 : 0;
        const box: [number, number, number, number] | null =
          n.tag === "rect"
            ? [a("x") - half, a("y") - half, a("x") + a("width") + half, a("y") + a("height") + half]
            : n.tag === "line"
              ? [Math.min(a("x1"), a("x2")) - half, Math.min(a("y1"), a("y2")) - half, Math.max(a("x1"), a("x2")) + half, Math.max(a("y1"), a("y2")) + half] // prettier-ignore
              : n.tag === "circle"
                ? [a("cx") - a("r") - half, a("cy") - a("r") - half, a("cx") + a("r") + half, a("cy") + a("r") + half] // prettier-ignore
                : null;
        if (box)
          for (const [x, y] of [
            [box[0], box[1]],
            [box[2], box[1]],
            [box[0], box[3]],
            [box[2], box[3]],
          ])
            for (const lift of up ? [0, up] : [0])
              out.push([here[0] * x + here[2] * y + here[4], here[1] * x + here[3] * y + here[5] - lift]);
        n.children.forEach((c) => walk(c, here, up));
      };
      walk(root, [1, 0, 0, 1, 0, 0], 0);
      return out;
    };
    // the case reported: five scanners in a U at 12, the turn station's crew on its pile, its antenna's ball on it
    const VARIANTS = ["machine", "press", "scanner", "arm", "dock", "gate"] as const;
    for (const unit of [4, 5, 6, 8, 12, 16, 24, 32])
      for (const n of [3, 5, 6])
        for (const layout of ["line", "u"] as const)
          for (const variants of [
            ...VARIANTS.map((v) => [v]),
            VARIANTS,
            [...VARIANTS.slice(3), ...VARIANTS.slice(0, 3)],
          ])
            for (const status of ["running", "idle"] as const)
              for (const tracked of [false, true]) {
                const stations = lineOf(n, "machine").map((s, i) => ({
                  ...s,
                  status,
                  variant: variants[i % variants.length],
                  agents: 3,
                  queue: tracked ? undefined : 12,
                }));
                // with `items`, a pile is the last place in a station's row: where its last item (always buried) stands
                const parts = allParts(factoryFloor({ stations, unit, layout, items: tracked ? fill(stations, 7) : undefined })); // prettier-ignore
                const piles = tracked
                  ? [...crates(parts, unit)]
                    .filter(([id]) => id.endsWith("-w6"))
                    .map(([key, [px, py]]) => ({ key, outline: hull([0, 1, 2, 3, 4, 5, 6, 7].map((c): Pt => { const [x, y] = project([c & 1 ? 0.36 : 0, c & 2 ? 0.36 : 0, c & 4 ? 0.36 : 0], unit); return [px + x, py + y]; })) })) // prettier-ignore
                  : parts
                      .filter((p) => /-queue$/.test(p.key ?? ""))
                      .map((p) => ({ key: p.key, outline: hull(drawn(p.render(CTX(unit)))) }));
                expect(piles.length, `${n} ${variants.join("/")} in a ${layout} at ${unit}, ${status}${tracked ? ", items" : ""}`).toBe(n); // prettier-ignore
                for (const agent of parts.filter((p) => /-agent\d$/.test(p.key ?? ""))) {
                  // a crew member at work as drawn wherever its walk takes it, one waiting where it waits
                  const at = agent.travel ? [0, 0.25, 0.5, 0.75].map((f) => agent.travel!.pose(f).at) : [agent.at];
                  const outline = hull(
                    at.flatMap((p) =>
                      drawn(isoAgent({ at: p, status: agent.travel ? "running" : "idle" }).render(CTX(unit))),
                    ),
                  );
                  for (const pile of piles)
                  expect(overlap(outline, pile.outline, 0.5), `${n} ${variants.join("/")} in a ${layout} at ${unit}, ${status}: ${agent.key} on ${pile.key}`).toBe(false); // prettier-ignore
                }
              }
  }, 240_000);

  it("are never covered by a label, and the labels stand still as the crews start and stop work: in a line or a U", () => {
    // a crew member as drawn wherever its work takes it: its body along its stretch (0.2), lifted 0.2 and bobbing 3px
    // up as it works, and its antenna 9px over its top's middle (9.3 with its ball's stroke)
    const crewOutline = (p: IsoPart, unit: number): Pt[] => {
      const [x, y] = p.at;
      const s = 0.38;
      const body = cornersOf([x, y, 0], [s + 0.2, s, 0.2 + s], unit);
      const tips = [0, 0.2].map((dx): Pt => {
        const [tx, ty] = project([x + dx + s / 2, y + s / 2, 0.2 + s], unit);
        return [tx, ty - 9.3];
      });
      return hull(
        [...body, ...tips].flatMap(([px, py]): Pt[] => [
          [px, py],
          [px, py - 3],
        ]),
      );
    };
    const corners = ([x0, y0, x1, y1]: Box): Pt[] => [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ];
    const check = (props: FactoryFloorProps, name: string) => {
      const unit = props.unit ?? 32;
      const parts = allParts(factoryFloor(props));
      const crew = parts.filter((p) => /-agent\d$/.test(p.key ?? ""));
      expect(crew.length, name).toBeGreaterThan(0);
      const drawn = labels(parts, unit);
      for (const agent of crew) {
        const outline = crewOutline(agent, unit);
        for (const { key, box } of drawn)
          expect(overlap(outline, corners(box)), `${name}: ${key} over ${agent.key}`).toBe(false);
      }
      // where each stands: its pole and its top (its width follows its words)
      return drawn.map(({ key, box, rise }) => ({ key, top: box[1], rise }));
    };
    // the case reported: in a U at 32, the plate of 05 (ビルド検査工程) over all three of 01's crew but one head
    const reported: FloorStation[] = (
      [
        ["scanner", "Canary", "idle"],
        ["gate", "Security review", "running"],
        ["dock", "Security review", "queued"],
        ["press", "Intake", "done"],
        ["machine", "ビルド検査工程", "queued"],
        ["arm", "Unit tests", "running"],
      ] as const
    ).map(([variant, label, status], i) => ({ id: `s${i}`, label, status, variant, agents: 3 }));
    check({ stations: reported, layout: "u", unit: 32, items: [] }, "the case reported");
    // a U's front-row labels hung over the back row's crews, which stand between the rows, most often at 16 to 32
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
      for (const unit of [12, 16, 20, 24, 32, 40, 48])
        for (const variants of ["machine", MIXED] as const)
          for (const layout of ["u", "line"] as const)
            for (const items of [false, true]) {
              const name = `${n} ${variants === "machine" ? "machines" : "mixed"} in a ${layout} at ${unit}${items ? ", items" : ""}`; // prettier-ignore
              // crews of three, and of one to three (and none) at the stations in turn
              const crews = [() => 3, (i: number) => i % 4];
              for (const agents of crews) {
                const stations = lineOf(n, variants).map((s, i) => ({ ...s, agents: agents(i) }));
                if (!stations.some((s) => s.agents)) continue;
                const props = {
                  stations,
                  layout,
                  unit,
                  items: items ? fill(stations, 2) : undefined,
                  selectable: true,
                };
                const working = check(props, name);
                // stopped, the crews wait at the start of their walk, sat down: the labels stand where they did
                const stopped = stations.map((s) => ({ ...s, status: "blocked" as const }));
                expect(check({ ...props, stations: stopped }, `${name}, stopped`), `${name}, stopped`).toEqual(working);
              }
            }
  }, 120_000);
});

describe("FactoryFloor's crews coming and going", () => {
  // where each label stands (its box, its pole) and the frame round the drawing
  const layoutOf = (props: FactoryFloorProps) => {
    const unit = props.unit ?? 32;
    const svg = isoScene(factoryFloor(props), "f");
    const placed = labels(allParts(factoryFloor(props)), unit).map(({ key, box, rise }) => ({ key, box, rise }));
    return { frame: `${svg.attrs.viewBox} ${svg.attrs.width}`, placed };
  };
  it("with items, the labels and the frame stand still as a station's crew goes between none and three", () => {
    // the case reported: in a U at 20, Ack's crew of two going to none moved four labels 40–94px and shrank the
    // frame by 40px; at 24 Route's label dropped 124px
    const row = [
      ["page", "dock", "queued", 1, 3, 0.44],
      ["ack", "gate", "queued", 2, 1, 0.27],
      ["dedupe", "scanner", "failed", 1, 1, 0.93],
      ["route", "arm", "failed", 1, 0, 0.03],
      ["sev", "press", "failed", 0, 1, 0.01],
      ["handoff", "dock", "running", 2, 2, 0.69],
    ] as const;
    const stations: FloorStation[] = row.map(([id, variant, status, agents, queue, load]) => ({
      id,
      label: id[0].toUpperCase() + id.slice(1),
      variant,
      status,
      agents,
      queue,
      load,
    }));
    const items: FloorItem[] = [
      { id: "INC-1", at: "ack", status: "queued" },
      { id: "INC-2", at: "route", status: "running" },
    ];
    for (const unit of [16, 20, 24, 32]) {
      const base = layoutOf({ stations, items, layout: "u", unit });
      for (const [i, s] of stations.entries())
        for (const agents of [0, 1, 2, 3]) {
          const changed = stations.map((t, j) => (j === i ? { ...t, agents } : t));
          expect(layoutOf({ stations: changed, items, layout: "u", unit }), `at ${unit}, ${s.id} with ${agents}`).toEqual(base); // prettier-ignore
        }
    }
  });
  it("a crew count that is not a number puts nobody at the station, with items as without", () => {
    // with items the places of all three are kept clear, and a NaN count drew all three workers there
    const drawn = (agents: number, items?: FloorItem[]) => {
      const props: FactoryFloorProps = {
        stations: [
          { id: "a", label: "A", status: "running" },
          { id: "b", label: "B", status: "running", agents },
        ],
        items,
      };
      return toHtml(isoScene(factoryFloor(props), "f")).match(/b-agent\d/g)?.length ?? 0;
    };
    for (const items of [undefined, [{ id: "w", at: "b" }]]) {
      expect(drawn(NaN, items)).toBe(0);
      expect(drawn(-1, items)).toBe(0);
      expect(drawn(2, items)).toBe(2);
      expect(drawn(7, items)).toBe(3);
    }
  });
  it("with items, the labels and the frame stand still as crews come and go: random floors", () => {
    // a small fixed-seed walk over floors an app draws
    let seed = 7;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    const pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)];
    const STATUSES = ["idle", "queued", "running", "blocked", "failed", "done"] as const;
    for (let trial = 0; trial < 40; trial++) {
      const n = 1 + Math.floor(rand() * 10);
      const unit = pick([16, 20, 24, 32, 48]);
      const layout = pick(["u", "line"] as const);
      const stations = lineOf(n, MIXED).map((s) => ({
        ...s,
        variant: pick(MIXED),
        status: pick(STATUSES),
        queue: Math.floor(rand() * 3),
      }));
      const items = stations.flatMap((s, i) => (rand() < 0.4 ? [{ id: `w${i}`, at: s.id }] : []));
      const crews = (k: number) => stations.map((s, i) => ({ ...s, agents: (i * 7 + k * 3 + trial) % 4 }));
      const name = `${n} in a ${layout} at ${unit}, trial ${trial}`;
      const base = layoutOf({ stations: stations.map((s) => ({ ...s, agents: 0 })), items, layout, unit });
      for (const k of [0, 1, 2])
        expect(layoutOf({ stations: crews(k), items, layout, unit }), `${name}, crews ${k}`).toEqual(base);
    }
  }, 120_000);
});

describe("factoryFloor's parts in a scene at another unit", () => {
  it("draw as factoryFloor does at that unit: codes on every station or none, labels and counts laid out for it", () => {
    // the guide's yard: factoryFloor at its default unit (32) in an IsoScene at 22 painted 01, 03, 04 and 05 but no 02,
    // and hung REVIEW where it stands at 32, over the scanner's crate
    const props: FactoryFloorProps = { stations: STATIONS, items: toItems(JOBS), selectable: true };
    for (const unit of [16, 22, 24, 40, 64]) {
      const theirs = toHtml(isoScene({ ...factoryFloor(props), unit }, "f"));
      const own = toHtml(isoScene(factoryFloor({ ...props, unit }), "f"));
      expect(theirs, `at ${unit}`).toBe(own);
      const painted = codes(allParts(factoryFloor(props)), STATIONS, unit);
      expect([0, STATIONS.length], `at ${unit}`).toContain(painted.length);
    }
    // piles too
    const piled: FactoryFloorProps = { ...props, items: fill(STATIONS, 9), highlight: "test-w2" };
    for (const unit of [18, 22, 48])
      expect(toHtml(isoScene({ ...factoryFloor(piled), unit }, "f"))).toBe(
        toHtml(isoScene(factoryFloor({ ...piled, unit }), "f")),
      );
  });
});
