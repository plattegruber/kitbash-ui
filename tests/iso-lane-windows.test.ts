// What a lane's windows let show of its crates' marks. A tracked item's focus ring, where it rests on a FactoryFloor:
// the lane it rests in draws it, through a window no taller than its crates need, whose sides may cut a ring that
// reaches past the lane (a neighbouring part covers that), but whose top never should. And the pennant on the followed
// item, which stands higher than that window: never painted over a crate of its lane nearer the reader.
import { describe, expect, it } from "vitest";
import { factoryFloor, type FloorStation } from "../src/core/iso/factory-floor";
import { FLOOR_SLOTS } from "../src/core/iso/iso-internal";
import { isoLane, type IsoLaneCrate } from "../src/core/iso/lane";
import type { IsoPart } from "../src/core/iso/scene";
import { project, silhouette, type Vec3 } from "../src/core/iso/projection";
import type { VNode } from "../src/core/vnode";

type Variant = NonNullable<FloorStation["variant"]>;
const KINDS: (Variant | undefined)[] = ["machine", "press", "scanner", "gate", "dock", "arm", undefined];

const flat = (parts: unknown[]) =>
  (parts.flat(9) as (IsoPart | false | null)[]).flatMap((p) => (p ? [p, ...(p.apart ?? [])] : []));
const kids = (n: VNode) => n.children.filter((c): c is VNode => !!c && typeof c !== "string");
const points = (s: string) => s.split(" ").map((p) => p.split(",").map(Number) as [number, number]);
const px = (v: unknown) => (String(v ?? "").match(/-?[\d.]+/g) ?? []).map(Number);
/** Whether a point is inside (or on) a convex polygon. */
const inside = (poly: [number, number][], [x, y]: [number, number]) => {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const [p, q] = [poly[i], poly[(i + 1) % poly.length]];
    const c = Math.sign((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]));
    if (!c) continue;
    if (!sign) sign = c;
    else if (c !== sign) return false;
  }
  return true;
};
/** How much of a closed outline, in px along it, lies outside a convex window. */
const cut = (outline: [number, number][], window: [number, number][]) => {
  let out = 0;
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(length * 4));
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n;
      if (!inside(window, [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u])) out += length / n;
    }
  });
  return out;
};

/**
 * Every focus ring on a floor with a crate in each place by each station, as its lane draws it: how much of it the
 * lane's window cuts, and how much a window over the same footprint but as tall as need be would.
 */
function rings(kinds: (Variant | undefined)[], layout: "line" | "u", unit: number) {
  const stations: FloorStation[] = kinds.map((variant, i) => ({
    id: `s${i}`,
    label: `S${i}`,
    status: "running",
    variant,
  }));
  const items = stations.flatMap((s) =>
    Array.from({ length: FLOOR_SLOTS }, (_, k) => ({ id: `${s.id}-${k}`, at: s.id })),
  );
  const floor = factoryFloor({ stations, layout, unit, items, selectable: true });
  return flat(floor.parts)
    .filter((p) => /-lane$/.test(p.key ?? ""))
    .flatMap((lane) => {
      const root = lane.render({ unit, pid: "s", offset: [0, 0, 0] as Vec3 });
      const window = points(kids(kids(root)[0])[0].attrs.points as string);
      const tall = points(silhouette(lane.at, [...lane.footprint, 50] as Vec3, unit));
      return kids(kids(root).find((c) => c.key === "crates")!).flatMap((g) => {
        // the crate's nested moves, down to the group that holds its box and ring
        const moves = [g, kids(g)[0], kids(kids(g)[0])[0]];
        const ring = kids(moves[2]).find((c) => c.key === "ring");
        if (!ring) return [];
        const [dx, dy] = moves
          .flatMap((m) => [px(m.style!.transform), px(m.style!.translate)])
          .reduce(([x, y], [a = 0, b = 0]) => [x + a, y + b], [0, 0]);
        const outline = points(ring.attrs.points as string).map(([x, y]) => [x + dx, y + dy] as [number, number]);
        return [{ what: `${lane.key} ${g.key}`, cut: cut(outline, window), sides: cut(outline, tall) }];
      });
    });
}

describe("FactoryFloor's focus rings on tracked items", () => {
  it("are never cut at the top by the window of the lane they rest in, on any floor", () => {
    // every pair of kinds in a U of four, with an end station of each kind, and a seeded spread of longer lines
    let seed = 7;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const floors: [(Variant | undefined)[], "line" | "u", number][] = [];
    for (const a of KINDS)
      for (const b of KINDS) for (const unit of [32, 64]) floors.push([[a, b, a, undefined], "u", unit]);
    for (let k = 0; k < 200; k++) {
      const kinds = Array.from({ length: 3 + Math.floor(next() * 5) }, () => KINDS[Math.floor(next() * KINDS.length)]);
      floors.push([kinds, next() < 0.7 ? "u" : "line", [16, 32, 64][Math.floor(next() * 3)]]);
    }
    const failures: string[] = [];
    let count = 0;
    for (const [kinds, layout, unit] of floors)
      for (const { what, cut, sides } of rings(kinds, layout, unit)) {
        count++;
        if (cut > sides + 0.5)
          failures.push(
            `${layout} ${unit} [${kinds.map((k) => k ?? "-")}] ${what}: ${cut.toFixed(1)}px vs ${sides.toFixed(1)}px`,
          );
      }
    expect(count).toBeGreaterThan(3000);
    expect(failures.slice(0, 20)).toEqual([]);
  });
});

/** A clip's shapes as polygons, and whether they combine even-odd (a window with a hole in it). */
type Clip = { shapes: [number, number][][]; evenodd: boolean };
const within = (clip: Clip, p: [number, number]) =>
  clip.evenodd ? clip.shapes.filter((s) => inside(s, p)).length % 2 === 1 : clip.shapes.some((s) => inside(s, p));

/**
 * What a lane paints, in order: each crate's box (as the silhouette of its cube) and each pennant (as points along its
 * pole and over its flag), in screen space, with the windows each is drawn through.
 */
function paints(lane: IsoPart, unit: number) {
  const root = lane.render({ unit, pid: "p", offset: [0, 0, 0] as Vec3 });
  const clips = new Map<string, Clip>();
  const out: { crate: string; what: "box" | "pennant"; at: [number, number][]; clips: Clip[] }[] = [];
  const walk = (n: VNode, [ox, oy]: [number, number], through: Clip[], crate: string) => {
    if (n.tag === "clipPath") {
      const shape = kids(n)[0];
      const shapes =
        shape.tag === "polygon"
          ? [points(shape.attrs.points as string)]
          : String(shape.attrs.d)
              .split("M")
              .filter((s) => s.trim())
              .map((s) => points(s.replace("Z", "").trim()));
      clips.set(String(n.attrs.id), { shapes, evenodd: shape.attrs["clip-rule"] === "evenodd" });
      return;
    }
    const id = /^url\(#(.+)\)$/.exec(String(n.attrs["clip-path"] ?? ""))?.[1];
    const mine = id ? [...through, clips.get(id)!] : through;
    const [dx, dy] = [px(n.style?.transform), px(n.style?.translate)].reduce(
      ([x, y], [a = 0, b = 0]) => [x + a, y + b],
      [0, 0],
    );
    const here: [number, number] = [ox + dx, oy + dy];
    const who =
      n.key && n.attrs["data-select"] === undefined && /^[a-z]\d*$/.test(String(n.key)) ? String(n.key) : crate;
    if (n.key === "box") {
      const box = points(silhouette([0, 0, 0], [0.36, 0.36, 0.36], unit)).map(
        ([x, y]) => [x + here[0], y + here[1]] as [number, number],
      );
      out.push({ crate: who, what: "box", at: box, clips: mine });
      return;
    }
    if (n.key === "pennant") {
      const [tx, ty] = project([0.18, 0.18, 0.36], unit);
      const at: [number, number][] = [];
      for (let k = 0; k <= 26; k++) at.push([tx + here[0], ty - k / 2 + here[1]]);
      for (let i = 1; i < 8; i++)
        for (let j = 1; j < 7; j++)
          if (j / 7 > i / 16 && j / 7 < 1 - i / 16) at.push([tx + i + here[0], ty - 13 + j + here[1]]);
      out.push({ crate: who, what: "pennant", at, clips: mine });
      return;
    }
    for (const c of kids(n)) walk(c, here, mine, who);
  };
  walk(root, [0, 0], [], "");
  return out;
}

describe("The followed item's pennant", () => {
  it("is never painted over a crate of its lane nearer the reader, and still shows above the lane's window", () => {
    const failures: string[] = [];
    const unit = 32;
    // the followed crate, and crates nearer the reader standing over the foot of its pole, in front of it in its row,
    // and over its flag
    for (const near of [
      [0.12, 0.12, 0],
      [0.25, 0, 0],
      [0, 0.25, 0],
      [0.3, 0.1, 0],
      [0.2, 0.2, 0],
    ] as Vec3[]) {
      const crates: IsoLaneCrate[] = [
        { id: "f", at: [0.2, 0.2, 0], highlight: true },
        { id: "n", at: [0.2 + near[0], 0.2 + near[1], near[2]] },
      ];
      const lane = isoLane({ at: [0, 0, 0], size: [1.2, 1.2], height: 0.45, crates, key: "l" });
      const drawn = paints(lane, unit);
      const shown = (p: [number, number], clips: Clip[]) => clips.every((c) => within(c, p));
      drawn.forEach((flag, k) => {
        if (flag.what !== "pennant") return;
        for (const box of drawn.slice(0, k).filter((d) => d.what === "box" && d.crate === "n"))
          if (flag.at.some((p) => shown(p, flag.clips) && inside(box.at, p) && shown(p, box.clips)))
            failures.push(`${near}: the pennant paints over the nearer crate`);
      });
      // all of it shows, through one window or the other, that the nearer crate does not cover
      const pennants = drawn.filter((d) => d.what === "pennant");
      const nearer = drawn.find((d) => d.what === "box" && d.crate === "n")!;
      const missing = pennants[0].at.filter(
        (p) => !pennants.some((f) => shown(p, f.clips)) && !(inside(nearer.at, p) && shown(p, nearer.clips)),
      );
      if (missing.length) failures.push(`${near}: ${missing.length} points of the pennant missing`);
    }
    expect(failures).toEqual([]);
  });
});
