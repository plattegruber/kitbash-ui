// FactoryFloor lays out its stations' labels: they never overlap each other, whatever the unit, the layout or the words.
import { describe, expect, it } from "vitest";
import { factoryFloor, type FloorStation } from "../src/core/iso/factory-floor";
import { isoLabel } from "../src/core/iso/parts";
import { isoTower } from "../src/core/iso/buildings";
import { isoMast } from "../src/core/iso/mast";
import { drawOrder, isoGroup, isoScene, type IsoPart } from "../src/core/iso/scene";
import { isoStation, type IsoStationProps } from "../src/core/iso/station";
import { ISO_COS, ISO_SIN } from "../src/core/iso/iso-math";
import { project } from "../src/core/iso/projection";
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

/** The middle and radius of each lamp `parts` draw at this unit (drawBeacon's balls). */
function lampsOf(parts: IsoPart[], unit: number): [cx: number, cy: number, r: number][] {
  const lamps: VNode[] = [];
  const walk = (n: VNode) => {
    if (n.tag === "circle" && n.key === "lamp") lamps.push(n);
    for (const c of n.children) if (typeof c === "object" && c) walk(c);
  };
  for (const p of parts) if (p.layer === 0) walk(p.render({ unit, pid: "f", offset: [0, 0, 0] }) as VNode);
  return lamps.map((l) => ["cx", "cy", "r"].map((k) => Number(l.attrs[k])) as [number, number, number]);
}

describe("isoLabel", () => {
  it("marks its title and its detail with `data-part`, the hook to restyle them by", () => {
    const html = toHtml(
      isoScene(
        { extent: [2, 2, 1], label: "t", parts: [isoLabel({ at: [1, 1, 0], title: "Cache", detail: "40%" })] },
        "s",
      ),
    );
    expect(html).toMatch(/<text data-part="title"[^>]*>Cache<\/text>/);
    expect(html).toMatch(/<text data-part="detail"[^>]*>40%<\/text>/);
  });
});

describe("labels you place yourself", () => {
  // two parts close enough that their labels overlap on screen (they are not kept apart, as FactoryFloor's are): the
  // chosen one is drawn over the other, so it is never covered, and the other's press area does not take its clicks
  const parts = (chosen?: "tower" | "mast") => [
    isoTower({
      at: [0, 0, 0],
      status: "running",
      key: "tower",
      label: { title: "Dispatch", detail: "60%", select: "tower", selected: chosen === "tower" || undefined },
    }),
    isoMast({
      at: [2.5, 0, 0],
      status: "running",
      key: "mast",
      label: { title: "Mast A", detail: "1,320 req/s", select: "mast", selected: chosen === "mast" || undefined },
    }),
  ];
  const labels = (list: IsoPart[]) => drawOrder(list).flatMap((p) => (p.layer === 1 ? [p.key] : []));

  it("draws the selected one over the others, whatever the order they are given in", () => {
    for (const chosen of ["tower", "mast"] as const) {
      expect(labels(parts(chosen)), chosen).toEqual([
        chosen === "tower" ? "mast-label" : "tower-label",
        `${chosen}-label`,
      ]);
      expect(labels(parts(chosen).reverse()), `${chosen}, reversed`).toEqual(labels(parts(chosen)));
    }
    // none selected: by depth, as before
    expect(labels(parts())).toEqual(["tower-label", "mast-label"]);
    // and in a group, too
    const grouped = drawOrder([isoGroup({ at: [1, 1, 0], key: "g" }, parts("tower"))]).filter((p) => p.layer === 1);
    expect(grouped.map((p) => p.key)).toEqual(["g/mast-label", "g/tower-label"]);
  });

  it("puts the selected one's button last among the labels in the markup", () => {
    const html = toHtml(isoScene({ extent: [5, 3, 3], unit: 32, label: "t", parts: parts("tower") }, "s"));
    const presses = [...html.matchAll(/data-select="(\w+)"[^>]*role="button"|role="button"[^>]*data-select="(\w+)"/g)];
    expect(presses.map((m) => m[1] ?? m[2])).toEqual(["mast", "tower"]);
  });
});

describe("isoStation's own label", () => {
  const VARIANTS = ["machine", "press", "arm", "scanner", "gate", "dock"] as const;
  const STATUSES = ["running", "blocked", "idle", "queued", "running", "done"] as const;
  const flat = (p: IsoPart): IsoPart[] => [p, ...(p.apart ?? []).flatMap(flat)];

  it("stands on something drawn, for every variant: on its lamp, its crossbar, or at its far corner", () => {
    VARIANTS.forEach((variant, i) => {
      for (const at of [
        [0, 0, 0],
        [2.5, 1, 0.4],
      ] as IsoStationProps["at"][])
        for (const size of [undefined, [2.4, 1.6, 1.1]] as IsoStationProps["size"][])
          for (const keyed of [false, true])
            for (const unit of [16, 24, 44, 64]) {
              const props: IsoStationProps = {
                variant,
                at,
                size,
                status: STATUSES[i],
                key: keyed ? "st" : undefined,
                label: { title: variant },
              };
              const station = isoStation(props);
              const parts = flat(station);
              const label = parts.find((p) => p.layer === 1)!;
              const name = `${variant} at ${at} size ${size} ${keyed ? "keyed" : "unkeyed"} ${unit}`;
              expect(label, name).toBeDefined();
              // the label's point as drawn at this unit
              const point = (label.render({ unit, pid: "f", offset: [0, 0, 0] }) as VNode).children.find(
                (c): c is VNode => typeof c === "object" && !!c && c.key === "point",
              )!;
              const [px, py] = [Number(point.attrs.cx), Number(point.attrs.cy)];
              const [x, y, z] = at!;
              const [, d, hgt] = size ?? [2, 2, 1.3];
              if (variant === "arm" || variant === "gate" || variant === "scanner") {
                // on the top of one of its lamps
                const on = lampsOf(
                  parts.filter((p) => p !== label),
                  unit,
                ).some(([cx, cy, r]) => Math.abs(cx - px) < 0.1 && Math.abs(cy - r - py) < 0.1);
                expect(on, name).toBe(true);
                // over a gate, its box clears the boom raised, whatever the status, so it stays put as the boom swings
                if (variant === "gate" && keyed) {
                  const raised = flat(isoStation({ ...props, status: "running" })).find((p) => p.key === "st-boom")!;
                  const [bx, by, bz] = raised.at;
                  const [fw, fd] = raised.footprint;
                  const top = Math.min(
                    ...[
                      [bx, by],
                      [bx + fw, by],
                      [bx, by + fd],
                      [bx + fw, by + fd],
                    ].map(([cx, cy]) => project([cx, cy, bz + raised.height!], unit)[1]),
                  );
                  const box = (label.render({ unit, pid: "f", offset: [0, 0, 0] }) as VNode).children.find(
                    (c): c is VNode => typeof c === "object" && !!c && c.key === "box",
                  )!;
                  expect(Number(box.attrs.y) + Number(box.attrs.height), name).toBeLessThan(top);
                }
              } else {
                // on the top of the left end of a press's crossbar (the station's width, 0.36 deep across its middle,
                // 0.16 over its height), or at the far corner of a machine's top or a dock's pad
                const want = (
                  variant === "press"
                    ? [x + 0.2, y + d / 2, z + hgt + 0.16]
                    : [x + 0.2, y + 0.2, z + (variant === "dock" ? 0.22 : hgt)]
                ) as [number, number, number];
                const [wx, wy] = project(want, unit);
                expect(Math.hypot(wx - px, wy - py), name).toBeLessThan(0.1);
                expect(label.at, name).toEqual(want);
              }
            }
    });
  });

  it("stands where FactoryFloor's label for the same station does", () => {
    const stations: FloorStation[] = VARIANTS.map((variant, i) => ({
      id: `s${i}`,
      label: variant,
      status: STATUSES[i],
      variant,
    }));
    for (const unit of [16, 40]) {
      const floor = (factoryFloor({ stations, layout: "line", unit }).parts.flat(9) as (IsoPart | null)[])
        .filter((p): p is IsoPart => !!p)
        .flatMap(flat);
      for (const s of stations.filter((s) => ["arm", "scanner", "gate", "press"].includes(s.variant!))) {
        const body = floor.find((p) => p.key === s.id)!;
        const floorLabel = floor.find((p) => p.key === `${s.id}-label`)!;
        // the station as the floor builds it, given a label of its own: its point is the floor's label's
        const own = flat(
          isoStation({
            variant: s.variant,
            status: s.status,
            at: body.at,
            size: [body.footprint[0], body.footprint[1], 1.3],
            reverse: false,
            label: { title: s.label },
          }),
        ).find((p) => p.layer === 1)!;
        const point = (own.render({ unit, pid: "f", offset: [0, 0, 0] }) as VNode).children.find(
          (c): c is VNode => typeof c === "object" && !!c && c.key === "point",
        )!;
        const [fx, fy] = project(floorLabel.at, unit);
        if (s.variant === "arm") continue; // an arm on the floor stands where its belts meet it, not in the middle
        expect(
          Math.hypot(Number(point.attrs.cx) - fx, Number(point.attrs.cy) - fy),
          `${s.variant} ${unit}`,
        ).toBeLessThan(0.1);
      }
    }
  });
});
