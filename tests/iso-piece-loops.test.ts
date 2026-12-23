// No built-in part closes a loop in the order among its own pieces. A part drawn as several pieces sorted apart (a
// station's strip, boom and post; a crane's frames and beam) relies on the scene to put each piece in its place; three
// pieces each partly in front of the next have no right order, and the scene has to draw one of them wrongly (a gate
// of depth 1.3 to 1.55 did: post before strip, strip before boom, boom before post). Swept over every built-in part,
// its variants and statuses, and a range of sizes: the pieces that stand still, as the scene orders them (by their
// boxes, else by their centres; loose pieces, whose orders give way first, aside), and each moving piece where it
// stands at moments of its cycle.
import { describe, expect, it } from "vitest";
import {
  factoryFloor,
  isoAgent,
  isoArm,
  isoBox,
  isoConveyor,
  isoCrane,
  isoGroup,
  isoMast,
  isoRack,
  isoRover,
  isoShed,
  isoStack,
  isoStation,
  isoTank,
  isoTower,
  relate,
  type FloorStation,
  type IsoBox,
  type IsoChild,
  type IsoPart,
  type Status,
  type Vec3,
} from "../src/core";

const STATUSES: Status[] = ["idle", "queued", "running", "blocked", "failed", "done"];
const VARIANTS = ["machine", "press", "scanner", "arm", "dock", "gate"] as const;
/** From `from` to `to` in `step`s, written to two places. */
const range = (from: number, to: number, step: number) =>
  Array.from({ length: Math.floor((to - from) / step + 1e-9) + 1 }, (_, k) => +(from + k * step).toFixed(2));

const flat = (parts: IsoChild[]): IsoPart[] =>
  parts.flatMap((p) => (Array.isArray(p) ? flat(p) : p ? [p, ...(p.apart ? flat(p.apart) : [])] : []));

const boxOf = (at: Vec3, [w, d]: [number, number], h: number | undefined): IsoBox => ({
  min: at,
  max: [at[0] + w, at[1] + d, h === undefined ? Infinity : at[2] + h],
});
const centre = (b: IsoBox) =>
  (b.min[0] + b.max[0]) / 2 +
  (b.min[1] + b.max[1]) / 2 +
  (Number.isFinite(b.max[2]) ? (b.min[2] + b.max[2]) / 2 : b.min[2] * 0.01);

interface Piece {
  name: string;
  box: IsoBox;
  depth?: number;
}

/** A loop in the order among these pieces, as the scene reads it (the names along it), or null. */
function loopOf(pieces: Piece[]): string | null {
  const n = pieces.length;
  const next: number[][] = pieces.map(() => []);
  const depth = (p: Piece) => p.depth ?? centre(p.box);
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++) {
      const [A, B] = [pieces[a], pieces[b]];
      let r: -1 | 0 | 1 | null =
        A.depth !== undefined || B.depth !== undefined ? (depth(A) <= depth(B) ? -1 : 1) : relate(A.box, B.box);
      if (r === null) r = depth(A) <= depth(B) ? -1 : 1;
      if (r === -1) next[a].push(b);
      else if (r === 1) next[b].push(a);
    }
  const state = new Uint8Array(n),
    path: number[] = [];
  let found: string | null = null;
  const visit = (k: number): boolean => {
    if (state[k] === 1) {
      found = [...path.slice(path.indexOf(k)), k].map((i) => pieces[i].name).join(" < ");
      return true;
    }
    if (state[k] === 2) return false;
    state[k] = 1;
    path.push(k);
    for (const m of next[k]) if (visit(m)) return true;
    path.pop();
    state[k] = 2;
    return false;
  };
  for (let k = 0; k < n; k++) if (visit(k)) return found;
  return null;
}

/** The loops among a part's pieces: the still ones, with each moving piece at moments of its cycle. */
function loopsIn(part: IsoChild): string | null {
  const objects = flat([part]).filter((p) => p.layer === 0 && !p.loose);
  const name = (p: IsoPart, k: number) => p.key ?? `#${k}`;
  const still: Piece[] = objects.flatMap((p, k) =>
    p.travel && p.depth === undefined
      ? []
      : [{ name: name(p, k), box: boxOf(p.at, p.footprint, p.height), depth: p.depth }],
  );
  const movers = objects.flatMap((p, k) => (p.travel && p.depth === undefined ? [{ p, k }] : []));
  if (!movers.length) return loopOf(still);
  for (let s = 0; s < 24; s++) {
    const at = movers.flatMap(({ p, k }) => {
      const pose = p.travel!.pose(s / 24);
      return pose.hidden
        ? []
        : [{ name: `${name(p, k)}@${s}`, box: boxOf(pose.at, [pose.size[0], pose.size[1]], pose.size[2]) }];
    });
    const loop = loopOf([...still, ...at]);
    if (loop) return loop;
  }
  return null;
}

/** Every case that closes a loop, by name. */
function sweep(cases: Iterable<[string, () => IsoChild]>): { tried: number; loops: string[] } {
  let tried = 0;
  const loops: string[] = [];
  for (const [label, make] of cases) {
    tried++;
    const loop = loopsIn(make());
    if (loop) loops.push(`${label}: ${loop}`);
  }
  return { tried, loops };
}

// a few seconds each on a busy machine
const SLOW = { timeout: 60_000 };

describe("no built-in part closes a loop among its own pieces", () => {
  it("isoStation: every variant, status and way round, depths from its least to 3", SLOW, () => {
    function* cases(): Generator<[string, () => IsoChild]> {
      for (const variant of VARIANTS)
        for (const status of STATUSES)
          for (const reverse of [false, true])
            for (const w of range(1, 3, 0.4))
              for (const d of range(0.8, 3, 0.05))
                for (const h of [0.22, 0.9, 1.1, 1.3, 1.6, 2]) {
                  const size: Vec3 = [w, d, h];
                  let ok = true;
                  try {
                    isoStation({ size, variant });
                  } catch {
                    ok = false;
                  }
                  if (ok)
                    yield [
                      `isoStation ${variant} ${status} ${reverse ? "reversed " : ""}[${size}]`,
                      () => isoStation({ at: [1, 2, 0], size, variant, status, reverse, key: "s" }),
                    ];
                }
    }
    const { tried, loops } = sweep(cases());
    expect(tried).toBeGreaterThan(5000);
    expect(loops.slice(0, 5)).toEqual([]);
  });

  it("the gate at the depths that closed one: 1.3 to 1.55, open and closed", () => {
    for (const d of range(1.3, 1.6, 0.01))
      for (const status of STATUSES)
        expect(
          loopsIn(isoStation({ at: [2, 1, 0], size: [2, d, 1.3], variant: "gate", status, key: "g" })),
          `${d} ${status}`,
        ).toBe(null);
  });

  it(
    "FactoryFloor's stations, in a line and round a U, every variant (where the line turns on a pad too)",
    SLOW,
    () => {
      function* cases(): Generator<[string, () => IsoChild]> {
        for (const layout of ["line", "u"] as const)
          for (const variant of VARIANTS)
            for (const status of STATUSES)
              for (const count of [3, 6]) {
                const stations: FloorStation[] = Array.from({ length: count }, (_, k) => ({
                  id: `s${k}`,
                  label: `S${k}`,
                  variant,
                  status,
                }));
                yield [
                  `factoryFloor ${layout} ${variant} ${status} ×${count}`,
                  () => factoryFloor({ stations, layout }).parts,
                ];
              }
      }
      const loops: string[] = [];
      let tried = 0;
      for (const [label, make] of cases()) {
        // each station (and each belt, lane and building) on its own: the parts the floor lists
        for (const part of make() as IsoChild[]) {
          tried++;
          const loop = loopsIn(part);
          if (loop) loops.push(`${label}: ${loop}`);
        }
      }
      expect(tried).toBeGreaterThan(100);
      expect(loops.slice(0, 5)).toEqual([]);
    },
  );

  it("the buildings: isoShed, isoTank, isoTower, isoRack, isoMast", SLOW, () => {
    function* cases(): Generator<[string, () => IsoChild]> {
      for (const status of STATUSES) {
        for (const roof of ["sawtooth", "flat"] as const)
          for (const w of range(0.8, 4, 0.4))
            for (const d of range(0.8, 3, 0.4))
              for (const h of [0.4, 0.6, 0.9, 1.2])
                yield [
                  `isoShed ${roof} ${status} [${w},${d},${h}]`,
                  () => isoShed({ size: [w, d, h], roof, status, key: "s" }),
                ];
        for (const r of [0.3, 0.6, 1])
          for (const h of [0.5, 1.2, 2.5])
            yield [
              `isoTank ${status} ${r} ${h}`,
              () => isoTank({ radius: r, height: h, level: 0.5, status, key: "s" }),
            ];
        for (const w of range(0.4, 2, 0.4))
          for (const h of [0.8, 1.5, 2.6, 4])
            yield [`isoTower ${status} [${w},${h}]`, () => isoTower({ size: [w, w, h], status, load: 0.5, key: "s" })];
        for (const axis of ["x", "y"] as const)
          for (const bays of [1, 2, 4, 8])
            for (const levels of [1, 3, 5])
              for (const stacker of [false, true])
                yield [
                  `isoRack ${axis} ${status} ${bays}×${levels}${stacker ? " stacker" : ""}`,
                  () => isoRack({ axis, bays, levels, count: 3, status, stacker, key: "s" }),
                ];
        for (const facing of ["x", "y"] as const)
          for (const height of range(1.5, 5, 0.5))
            for (const traffic of [0, 0.5, 1])
              yield [
                `isoMast ${facing} ${status} ${height} ${traffic}`,
                () => isoMast({ facing, status, height, traffic, key: "s" }),
              ];
      }
    }
    const { tried, loops } = sweep(cases());
    expect(tried).toBeGreaterThan(1000);
    expect(loops.slice(0, 5)).toEqual([]);
  });

  it(
    "the machines and movers: isoCrane, isoConveyor, isoArm, isoStack, isoBox, isoRover, isoAgent, isoGroup",
    SLOW,
    () => {
      function* cases(): Generator<[string, () => IsoChild]> {
        for (const status of STATUSES) {
          for (const axis of ["x", "y"] as const)
            for (const span of range(1.1, 6, 0.7))
              for (const width of range(0.8, 3, 0.55))
                for (const height of [1.55, 2.1, 3])
                  yield [
                    `isoCrane ${axis} ${status} ${span} ${width} ${height}`,
                    () => isoCrane({ axis, status, span, width, height, carrying: "info", key: "s" }),
                  ];
          for (const carrying of [undefined, "info"] as const)
            yield [`isoArm ${status} ${carrying ?? ""}`, () => isoArm({ status, carrying, key: "s" })];
          yield [
            `isoRover ${status}`,
            () =>
              isoRover({
                route: [
                  [0, 0, 0],
                  [3, 0, 0],
                  [3, 2, 0],
                ],
                status,
                carrying: "info",
                key: "r",
              }),
          ];
          yield [
            `isoRover drone ${status}`,
            () =>
              isoRover({
                variant: "drone",
                route: [
                  [0, 0, 1],
                  [3, 0, 1],
                ],
                status,
                key: "r",
              }),
          ];
          yield [
            `isoAgent ${status}`,
            () =>
              isoAgent({
                route: [
                  [0, 0, 0],
                  [3, 0, 0],
                ],
                status,
                key: "a",
              }),
          ];
        }
        for (const z of [0, 0.6, 1, 1.6]) {
          for (const a of range(0.6, 4, 0.4))
            for (const b of range(0.6, 4, 0.4))
              for (const turn of [1, -1])
                for (const status of ["idle", "running"] as const)
                  yield [
                    `isoConveyor points z=${z} ${a} ${b} ${turn} ${status}`,
                    () =>
                      isoConveyor({
                        points: [
                          [0, 0, z],
                          [a, 0, z],
                          [a, turn * b, z],
                          [a + 1.5, turn * b, z],
                        ],
                        status,
                        key: "s",
                      }),
                  ];
          for (const axis of ["x", "y"] as const)
            for (const length of range(0.5, 6, 0.5))
              yield [
                `isoConveyor ${axis} z=${z} ${length}`,
                () => isoConveyor({ at: [0, 0, z], axis, length, status: "running", key: "s" }),
              ];
        }
        for (const count of range(1, 12, 1)) yield [`isoStack ${count}`, () => isoStack({ count, key: "s" })];
        yield ["isoBox", () => isoBox({ size: [1, 1, 1], key: "s" })];
        yield [
          "isoGroup",
          () =>
            isoGroup({ at: [1, 1, 0], key: "g" }, [
              isoBox({ size: [1.6, 1.2, 0.3] }),
              isoBox({ at: [0.2, 0.2, 0.3], size: [0.8, 0.6, 0.9], tone: "info" }),
              isoTank({ at: [1.05, 0.1, 0.3], radius: 0.25, height: 0.8 }),
            ]),
        ];
      }
      const { tried, loops } = sweep(cases());
      expect(tried).toBeGreaterThan(1000);
      expect(loops.slice(0, 5)).toEqual([]);
    },
  );
});
