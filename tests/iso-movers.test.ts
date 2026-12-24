// Movers against movers, in time: a cart and a cart, a carried crate and a belt's crates. Each copy the scene draws
// is shown only in its stretches of its own cycle (read here from the keyframes it renders, as a browser would);
// at every moment, two copies on screen whose boxes say which is in front must be drawn in that order.
import { describe, expect, it } from "vitest";
import {
  factoryFloor,
  isoAgent,
  isoArm,
  isoBox,
  isoCrane,
  isoFloor,
  isoGroup,
  isoMast,
  isoShed,
  isoZone,
  isoStation,
  isoTower,
  isoConveyor,
  isoRover,
  isoScene,
  drawOrder,
  h,
  selectTarget,
  relate,
  toHtml,
  type IsoBox,
  type IsoChild,
  type IsoPart,
  type IsoSpan,
  type Status,
  type Vec3,
} from "../src/core";
import { docsFloor } from "./fixtures/docs-floor";
import { worksScene } from "../src/docs/works";
import { yardScene } from "../src/docs/yard";

const CTX = { unit: 32, pid: "t", offset: [0, 0, 0] as [number, number, number] };

/** When a copy is shown: its cycle, its lag and its spans (null: always). */
function timing(part: IsoPart): { seconds: number; delay: number; show: IsoSpan[] | null } | null {
  const html = toHtml(part.render(CTX));
  const anim = /(iso-vis-[\w]+) ([\d.]+)s step-end (-?[\d.]+)s/.exec(html);
  if (!anim) return /visibility: ?hidden/.test(html.slice(0, 400)) ? { seconds: 1, delay: 0, show: [] } : null;
  const body = new RegExp(`@keyframes ${anim[1]}\\{(.*?)\\}\\}`).exec(html)![1] + "}";
  const marks = [...body.matchAll(/([\d.]+)%(?:,100%)?\{visibility:(\w+)\}/g)].map((m) => ({
    f: Number(m[1]) / 100,
    on: m[2] === "visible",
  }));
  const spans: IsoSpan[] = [];
  let open: number | null = null;
  for (const { f, on } of marks.sort((a, b) => a.f - b.f)) {
    if (on && open === null) open = f;
    if (!on && open !== null) {
      spans.push([open, f]);
      open = null;
    }
  }
  if (open !== null) spans.push([open, 1]);
  return { seconds: Number(anim[2]), delay: -Number(anim[3]), show: spans };
}

const boxOf = (p: IsoPart): IsoBox => ({
  min: p.at,
  max: [p.at[0] + p.footprint[0], p.at[1] + p.footprint[1], p.height === undefined ? Infinity : p.at[2] + p.height],
});

const boxAt = (p: IsoPart, f: number): IsoBox => {
  const { at, size } = p.travel!.pose(f);
  return { min: at, max: [at[0] + size[0], at[1] + size[1], at[2] + size[2]] };
};

/**
 * Which of two boxes is drawn first, as `relate` says, but only where they stand clear of each other: two that touch
 * (closer than 0.01 along every axis that parts them) are colliding, as an arm's crate set down on a belt crate that
 * keeps its own time, and no order is right for them. Two whose outlines on screen overlap by less than 0.01 (a
 * tenth of a pixel at a unit of 40, as a crate grazes another's corner for a few milliseconds) show no order either.
 */
function clearOrder(a: IsoBox, b: IsoBox): -1 | 0 | 1 | null {
  const r = relate(a, b);
  if (!r) return r;
  const gap = Math.max(...[0, 1, 2].map((k) => Math.max(a.min[k] - b.max[k], b.min[k] - a.max[k])));
  // how far the outlines overlap along each of the three directions a box's outline is bounded in on screen
  const span = (p: IsoBox, i: number, j: number) => [p.min[i] - p.max[j], p.max[i] - p.min[j]];
  const overlap = Math.min(
    ...[
      [0, 1],
      [2, 1],
      [2, 0],
    ].map(([i, j]) => {
      const [lo1, hi1] = span(a, i, j),
        [lo2, hi2] = span(b, i, j);
      return Math.min(hi1, hi2) - Math.max(lo1, lo2);
    }),
  );
  return gap < 0.01 || overlap < 0.01 ? 0 : r;
}

/** Moments at which two movers' copies on screen are drawn in the wrong order. */
function wrongOrders(input: IsoChild[], seconds = 40, step = 0.05): string[] {
  // name every mover, so its copies can be traced back to it
  let n = 0;
  const name = (p: IsoChild): IsoChild =>
    Array.isArray(p) ? p.map(name) : p && (p.travel && p.key === undefined ? { ...p, key: `m${n++}` } : p);
  const parts = (input.map(name) as IsoChild[]).flat(4) as IsoPart[];
  const movers = parts.filter((p) => p && p.travel && p.depth === undefined);
  const order = drawOrder(parts);
  const copies = order
    .map((p, index) => {
      const mover = movers.find((m) => p.key === m.key || new RegExp(`^${m.key}-\\d+$`).test(p.key ?? ""));
      return mover && { mover, index, key: p.key!, time: timing(p) };
    })
    .filter((c) => !!c);
  const wrong = new Set<string>();
  // where a copy is at time t, and whether it is shown: one copy alone moves by its part's clock
  // (its show spans may run over several laps of its own: a mover followed over a longer cycle it shares with another)
  const shown = (c: (typeof copies)[number], t: number) => {
    // as drawn: the copy's own delay (rounded as the page has it), on its mover's cycle
    const clock = c.mover.travel!.clock;
    const own = clock && c.time ? { seconds: clock.seconds, delay: c.time.delay } : (clock ?? c.time);
    if (!own) return { on: true, box: boxOf(c.mover) };
    const frac = (clock: { seconds: number; delay: number }) => ((((t + clock.delay) / clock.seconds) % 1) + 1) % 1;
    const f = frac(own);
    const show = c.time?.show ?? null;
    const g = c.time ? frac(c.time) : f;
    const on = !show || show.some(([a, b]) => g >= a && g < b);
    // the keyframes round a cut to 0.001%: a moment that close to one is not judged (a crate jumping back to its
    // belt's start mid-way through a cycle it shares with another mover)
    if (show && show.some(([a, b]) => Math.abs(g - a) < 3e-5 || Math.abs(g - b) < 3e-5))
      return { on: false, box: boxAt(c.mover, f) };
    // a mover not there at that moment (an arm's crate before it is picked up) has no copy shown
    if (on && c.mover.travel!.pose(f).hidden) wrong.add(`${c.key} shown while hidden`);
    return { on: on && !c.mover.travel!.pose(f).hidden, box: boxAt(c.mover, f) };
  };
  // and the still objects, against which each copy must stand right too
  const still = order
    .map((p, index) => ({ p, index }))
    .filter(({ p }) => p.layer === 0 && !copies.some((c) => c.index === order.indexOf(p)));
  for (let t = 0; t < seconds; t += step) {
    const on = copies.map((c) => ({ c, ...shown(c, t) })).filter((s) => s.on);
    for (let i = 0; i < on.length; i++) {
      const A = on[i];
      for (let j = i + 1; j < on.length; j++) {
        const B = on[j];
        if (A.c.mover === B.c.mover) continue;
        const r = clearOrder(A.box, B.box);
        if ((r === -1 && A.c.index > B.c.index) || (r === 1 && A.c.index < B.c.index))
          wrong.add(`${A.c.key} / ${B.c.key}`);
      }
      for (const s of still) {
        if (s.p.depth !== undefined) continue;
        const r = relate(A.box, boxOf(s.p));
        if ((r === -1 && A.c.index > s.index) || (r === 1 && A.c.index < s.index))
          wrong.add(`${A.c.key} / still ${s.p.key ?? s.index}`);
      }
    }
  }
  return [...wrong];
}

describe("movers against movers", () => {
  it("a cart circling a part is drawn in order beside it while a mover on another clock passes nearby", () => {
    const g = () => isoBox({ key: "g", at: [2, 2, 0], size: [1.2, 1.6, 1.65] });
    const c = () =>
      isoRover({
        key: "c",
        route: [
          [4, 3.9, 0],
          [0.5, 3.9, 0],
          [0.5, 1.4, 0],
          [4, 1.4, 0],
        ],
        period: 4,
      });
    expect(
      wrongOrders(
        [
          g(),
          c(),
          isoRover({
            key: "a",
            route: [
              [-0.4, 5, 0],
              [1.4, 5, 0],
            ],
            loop: "shuttle",
            period: 3,
          }),
        ],
        30,
        0.02,
      ),
    ).toEqual([]);
    expect(
      wrongOrders(
        [
          g(),
          c(),
          isoAgent({
            key: "a",
            route: [
              [-0.4, 5.1, 0],
              [1.4, 5.1, 0],
              [1.4, 4.7, 0],
              [-0.4, 4.7, 0],
            ],
          }),
        ],
        30,
        0.02,
      ),
    ).toEqual([]);
    expect(
      wrongOrders(
        [
          isoStation({ key: "g", at: [2, 2, 0], size: [1.2, 1.6, 1.3], variant: "gate", status: "blocked" }),
          c(),
          isoRover({
            key: "a",
            route: [
              [-0.4, 5, 0],
              [1.4, 5, 0],
            ],
            loop: "shuttle",
            period: 3,
          }),
        ],
        30,
        0.02,
      ),
    ).toEqual([]);
  });
  it("carts on cycles of different lengths are drawn in order where their routes cross", () => {
    const parts = [
      isoRover({
        route: [
          [0.5, 2, 0],
          [6, 2, 0],
        ],
        loop: "shuttle",
        period: 2,
        carrying: "info",
      }),
      isoRover({
        route: [
          [3, 0.2, 0],
          [3, 4.5, 0],
        ],
        loop: "shuttle",
        period: 3,
        delay: 0.7,
      }),
      isoRover({
        variant: "drone",
        route: [
          [1, 0.5, 0.3],
          [5, 4, 0.3],
        ],
        loop: "shuttle",
        period: 1.5,
        delay: 0.3,
      }),
    ];
    expect(wrongOrders(parts, 24, 0.02)).toEqual([]);
  });

  it("rovers in lanes of their own are drawn in order as they pass", () => {
    const rover = (y: number, period: number) =>
      isoRover({
        route: [
          [0.5, y, 0],
          [7, y, 0],
        ],
        loop: "shuttle",
        period,
        carrying: "info",
      });
    expect(wrongOrders([rover(1, 7), rover(1.7, 9), rover(2.4, 11)])).toEqual([]);
  });

  it("a convoy on one circuit (one period, spread delays) is drawn in order at every moment", () => {
    // a long, narrow loop: going out on one leg and back on the other, a cart width apart, they pass each other
    const route: [Vec3, ...Vec3[]] = [
      [1, 1, 0],
      [8, 1, 0],
      [8, 1.6, 0],
      [1, 1.6, 0],
    ];
    const convoy = [0, 3, 6].map((delay) => isoRover({ route, period: 9, delay, carrying: "info" }));
    expect(wrongOrders(convoy)).toEqual([]);
  });

  it("an arm picking from the end of one belt and placing on the start of the next is drawn in order", () => {
    // every period left at its default: off the belts' beat, the arm keeps its own time
    const parts = [
      isoConveyor({
        points: [
          [0.5, 2.5, 0],
          [3, 2.5, 0],
        ],
        status: "running",
        items: 3,
      }),
      isoArm({ at: [3, 1.6, 0], pick: [2.85, 2.5, 0.4], place: [4.4, 2.5, 0.4], carrying: "info" }),
      isoConveyor({
        points: [
          [4.25, 2.5, 0],
          [7.5, 2.5, 0],
        ],
        status: "running",
        items: 3,
      }),
    ];
    expect(wrongOrders(parts, 120, 0.01)).toEqual([]);
  });

  it("an arm on its belts' beat between two belts is drawn in order at every moment", () => {
    // one crate every 3.6 s on each belt, as on the arm: it takes the crate that reaches the end of the one and puts
    // it down as the next starts on the other
    for (const items of [1, 2]) {
      const parts = [
        isoConveyor({ at: [0.5, 2, 0], axis: "x", length: 2, items, period: 3.6 * items }),
        // 0.2 in from the end of the one and the start of the other, where their crates stop and start
        isoArm({ at: [2.75, 1.55, 0], pick: [2.3, 2.35, 0.4], place: [3.9, 2.35, 0.4], carrying: "info", period: 3.6 }),
        isoConveyor({
          points: [
            [3.7, 2.35, 0],
            [6.2, 2.35, 0],
          ],
          items,
          period: 3.6 * items,
        }),
      ];
      expect(wrongOrders(parts, 7.2 * items, 0.01)).toEqual([]);
    }
  });

  it("a drone that takes off and lands is drawn over a cart crossing under its flight, on another clock", () => {
    const parts = [
      isoRover({
        variant: "drone",
        route: [
          [1, 1, 0.3],
          [1, 1, 1.5],
          [6, 1, 1.5],
          [6, 1, 0.3],
        ],
        loop: "shuttle",
        period: 6,
        carrying: "signal",
      }),
      isoRover({
        route: [
          [3.5, 0.3, 0],
          [3.5, 4, 0],
        ],
        loop: "shuttle",
        period: 4,
        carrying: "info",
      }),
    ];
    expect(wrongOrders(parts, 60)).toEqual([]);
  });

  it("a circuit round a shuttle, on another clock, is drawn in front on its near leg and behind on its far one", () => {
    const parts = [
      isoFloor({ size: [8, 6] }),
      isoRover({
        route: [
          [2, 2.2, 0],
          [6, 2.2, 0],
          [6, 3.8, 0],
          [2, 3.8, 0],
        ],
        period: 9,
      }),
      isoRover({
        route: [
          [3, 3, 0],
          [5, 3, 0],
        ],
        loop: "shuttle",
        period: 4,
      }),
    ];
    expect(wrongOrders(parts, 60)).toEqual([]);
  });

  it("a stopped cart is a box where it stands: a cart passing behind it is drawn behind it", () => {
    for (const route of [
      [
        [3.5, 6, 0],
        [3.5, 0.5, 0],
      ],
      [
        [3.5, 0.5, 0],
        [3.5, 6, 0],
      ],
    ] as [Vec3, Vec3][]) {
      const parked = isoRover({ route, loop: "shuttle", status: "blocked", progress: 0.5, carrying: "fail" });
      expect(parked.travel).toBeUndefined();
      const passing = isoRover({
        route: [
          [0.5, 2.2, 0],
          [7, 2.2, 0],
        ],
        loop: "shuttle",
        period: 5,
        carrying: "info",
      });
      expect(wrongOrders([parked, passing], 30)).toEqual([]);
    }
  });

  it("crossing routes on cycles equally long are drawn in order, a worker's and a cart's alike", () => {
    const across = isoRover({
      route: [
        [0.5, 3.2, 0],
        [6, 3.2, 0],
      ],
      loop: "shuttle",
      period: 5,
    });
    const agent = isoAgent({
      route: [
        [3, 0.5, 0],
        [3, 5, 0],
      ],
      loop: "shuttle",
      period: 5,
      delay: 1.3,
    });
    const cart = isoRover({
      route: [
        [3.5, 0.5, 0],
        [3.5, 6, 0],
      ],
      loop: "shuttle",
      period: 5,
      delay: 2.6,
    });
    expect(wrongOrders([across, agent, cart, isoBox({ at: [1, 1, 0], size: [1, 1, 0.6] })], 30)).toEqual([]);
  });

  it("a convoy round a closed loop is drawn in order, though each is in front of the next at some moment", () => {
    const carts = [0, 1, 2, 3, 4].map((i) =>
      isoRover({
        route: [
          [1, 1, 0],
          [6, 1, 0],
          [6, 4, 0],
        ],
        period: 6,
        delay: i * 1.2,
        carrying: "info",
      }),
    );
    expect(wrongOrders(carts, 12, 0.02)).toEqual([]);
    const crew = [0, 2, 4, 6].map((delay) =>
      isoAgent({
        route: [
          [5.75, 4, 0],
          [5.25, 4, 0],
          [5.25, 2.75, 0],
          [5.75, 2.75, 0],
        ],
        period: 8,
        delay,
      }),
    );
    expect(wrongOrders(crew, 16, 0.02)).toEqual([]);
  });

  it("five carts one after another on a one-way route are drawn in order", () => {
    const carts = [0, 1.6, 3.2, 4.8, 6.4].map((delay) =>
      isoRover({
        route: [
          [0.5, 2, 0],
          [5, 2, 0],
        ],
        loop: "once",
        period: 8,
        delay,
      }),
    );
    expect(wrongOrders(carts, 16, 0.01)).toEqual([]);
  });

  it("a convoy stays a few copies a cart, however long", () => {
    const route: [Vec3, ...Vec3[]] = [
      [1, 1, 0],
      [8, 1, 0],
      [8, 1.6, 0],
      [1, 1.6, 0],
    ];
    const convoy = (n: number) =>
      Array.from({ length: n }, (_, i) => isoRover({ route, period: 12, delay: (i * 12) / n, carrying: "info" }));
    // each cart passes the others on the far leg: a copy for each stretch between, not one per pair and moment
    const copies = drawOrder(convoy(10)).length;
    expect(copies).toBeLessThan(10 * 15);
    expect(wrongOrders(convoy(10), 24)).toEqual([]);
  });

  it("a belt's crates, which never meet, stay one copy each: their jumps back to the start cut nothing", () => {
    const belt = isoConveyor({
      points: [
        [0.5, 1, 0],
        [8.5, 1, 0],
      ],
      items: 8,
      period: 12,
    });
    expect(drawOrder(belt)).toHaveLength(belt.length);
    expect(toHtml(isoScene({ extent: [9, 2, 1], label: "Belt", parts: belt }, "t"))).not.toContain(
      "@keyframes iso-vis",
    );
  });

  it("a belt packed with crates draws about two copies a crate, not one per crate for each, and in order", () => {
    // Crates close enough to meet (or nearly) are a line, whose order turns over where one jumps back to the start:
    // each was cut at every other's jump, items² copies (2,116 for 46 crates). Now each is cut at one crate's.
    // (a straight belt's crates are parts it draws apart: given here as parts of their own, to follow each)
    const straight = (belt: IsoPart): IsoPart[] => [{ ...belt, apart: undefined }, ...belt.apart!];
    // [name, parts, seconds to follow, copies a crate at most]
    const belts: [string, IsoPart[], number, number][] = [
      ["long", straight(isoConveyor({ key: "b", at: [0, 1, 0], length: 60, items: 46 })), 4, 2],
      ["packed", straight(isoConveyor({ key: "b", at: [0, 1, 0], length: 25, items: 25 })), 4, 2],
      // stopped: its crates stand wherever they were, all at one moment of their clock
      [
        "packed, stopped",
        straight(isoConveyor({ key: "b", at: [0, 1, 0], length: 25, items: 25, status: "idle" })),
        4,
        2,
      ],
      // 0.7 apart: neighbours overlap on screen, and must be drawn in order
      ["touching", straight(isoConveyor({ key: "b", at: [0, 1, 0], length: 6, items: 8 })), 4, 2],
      [
        "along y, reversed",
        straight(isoConveyor({ key: "b", at: [1, 0, 0], axis: "y", length: 8, items: 10, reverse: true })),
        4,
        2,
      ],
      [
        "U path",
        isoConveyor({
          key: "b",
          points: [
            [0, 1, 0],
            [20, 1, 0],
            [20, 4, 0],
            [3, 4, 0],
          ],
        }),
        8,
        2,
      ],
      [
        "U path, the other way",
        isoConveyor({
          key: "b",
          points: [
            [3, 4, 0],
            [20, 4, 0],
            [20, 1, 0],
            [0, 1, 0],
          ],
          items: 40,
        }),
        8,
        2,
      ],
      [
        "closed square",
        isoConveyor({
          key: "b",
          points: [
            [0, 0, 0],
            [6, 0, 0],
            [6, 6, 0],
            [0, 6, 0],
            [0, 0.5, 0],
          ],
          items: 30,
        }),
        6,
        // each crate is behind the next at the first turn and in front of it at the last: its order changes between
        4,
      ],
    ];
    for (const [name, belt, period, most] of belts) {
      const crates = belt.filter((p) => p.travel).length;
      const copies = drawOrder(belt).length - (belt.length - crates);
      expect(crates, name).toBeGreaterThan(7);
      expect(copies, `${name}: ${crates} crates`).toBeLessThanOrEqual(most * crates);
      // their cycles run `period`ish seconds: two of them, finely enough to see each crate pass the corners
      const seconds = belt.find((p) => p.travel)!.travel!.clock!.seconds;
      expect(wrongOrders(belt, Math.max(seconds, period) * 2, seconds / 300), name).toEqual([]);
    }
  }, 30_000);

  it("a packed belt of any length, and packed belts that meet, draw about two copies a crate, in order", () => {
    // Two copies of crates on one belt, cut at one moment worked out on each one's clock, were taken to be shown together
    // when the two cuts lay a hair apart, and a crate's moments beside the next, widened by a sample, ran into that
    // one's next copy: orders that close a loop, so a belt 14 long with 19 crates was cut at every crate's jump again
    // (361 copies). And a belt that crosses another was cut at every jump of the other's crates (1,250 copies for two of
    // 25 crates).
    const straight = (belt: IsoPart): IsoPart[] => [{ ...belt, apart: undefined }, ...belt.apart!];
    const run = (parts: IsoPart[]) => drawOrder(parts).filter((p) => /crate/.test(p.key ?? "")).length;
    // every length a packed straight belt can have, within a few
    for (let length = 4; length <= 30; length += 1.37)
      for (const spacing of [0.7, 0.74]) {
        const items = Math.floor(length / spacing);
        const copies = run(straight(isoConveyor({ key: "b", at: [0, 1, 0], length, items })));
        expect(copies, `${length.toFixed(2)} long, ${items} crates`).toBeLessThanOrEqual(2 * items);
      }
    const belts: [string, IsoPart[]][] = [
      ["14 long", straight(isoConveyor({ key: "b", at: [0, 1, 0], length: 14, items: 19 }))],
      ["14 long, stopped", straight(isoConveyor({ key: "b", at: [0, 1, 0], length: 14, items: 19, status: "idle" }))],
      [
        "along y, reversed, slower",
        straight(isoConveyor({ key: "b", at: [1, 0, 0], axis: "y", length: 9.6, items: 13, period: 6, reverse: true })),
      ],
      [
        "crossing over another",
        [
          ...straight(isoConveyor({ key: "a", at: [0, 6.5, 0], length: 14, items: 15 })),
          ...straight(isoConveyor({ key: "b", at: [6, 0, 1.2], axis: "y", length: 14, items: 15 })),
        ],
      ],
      [
        "side by side, the other way",
        [
          ...straight(isoConveyor({ key: "a", at: [0, 1, 0], length: 8, items: 10 })),
          ...straight(isoConveyor({ key: "b", at: [0, 1.75, 0], length: 8, items: 10, reverse: true })),
        ],
      ],
    ];
    for (const [name, parts] of belts) {
      const crates = parts.filter((p) => p.travel).length;
      expect(run(parts), `${name}: ${crates} crates`).toBeLessThanOrEqual(2 * crates);
      const seconds = parts.find((p) => p.travel)!.travel!.clock!.seconds;
      expect(wrongOrders(parts, seconds * 2, seconds / 300), name).toEqual([]);
    }
  }, 30_000);

  it("carts whose periods are equal but for rounding are a convoy all the same", () => {
    const carts = [0, 1, 2, 3, 4].map((i) =>
      isoRover({
        route: [
          [1, 1, 0],
          [6, 1, 0],
          [6, 4, 0],
        ],
        period: i ? 6.6 / 1.1 : 6,
        delay: i * 1.2,
        carrying: "info",
      }),
    );
    expect(6.6 / 1.1).not.toBe(6);
    expect(wrongOrders(carts, 12, 0.02)).toEqual([]);
  });

  it("a stopped bent belt's crates, paused wherever they stood, stay in order with a drone on the same period", () => {
    const belt = isoConveyor({
      key: "line",
      points: [
        [1, 4.2, 0],
        [5.4, 4.2, 0],
        [5.4, 7.6, 0],
        [10.6, 7.6, 0],
      ],
      items: 6,
      period: 10,
      status: "idle",
    });
    const drone = isoRover({
      key: "drone",
      variant: "drone",
      route: [
        [8.73, 6.38, 0.9],
        [8.73, 9, 0.9],
      ],
      loop: "shuttle",
      period: 5,
      carrying: "info",
    });
    const order = drawOrder([belt, drone]);
    const copies = order.flatMap((p, index) => {
      // (the drone's mark on the floor is a ground marking, drawn under every object, not a copy of the drone)
      const of =
        p.layer === 0 ? [...belt.slice(1), drone].find((m) => p.key === m.key || p.key?.startsWith(`${m.key}-`)) : null;
      return of?.travel ? [{ of, index, time: timing(p) }] : [];
    });
    const clockOf = (c: (typeof copies)[number]) => c.time ?? c.of.travel!.clock!;
    const shownAt = (c: (typeof copies)[number], t: number) => {
      const { seconds, delay } = clockOf(c);
      const f = ((((t + delay) / seconds) % 1) + 1) % 1;
      return { on: !c.time?.show || c.time.show.some(([a, b]) => f >= a && f < b), box: boxAt(c.of, f) };
    };
    const wrong = new Set<string>();
    // the belt stopped at some moment `held`, unknown to the scene; the drone flies on
    for (let held = 0; held < 10; held += 0.25)
      for (let t = 0; t < 10; t += 0.05)
        for (const a of copies.filter((c) => c.of !== drone)) {
          const A = shownAt(a, held);
          if (!A.on) continue;
          for (const b of copies.filter((c) => c.of === drone)) {
            const B = shownAt(b, t);
            if (!B.on) continue;
            const r = clearOrder(A.box, B.box);
            if ((r === -1 && a.index > b.index) || (r === 1 && a.index < b.index))
              wrong.add(`${a.of.key} / ${b.of.key}`);
          }
        }
    expect([...wrong]).toEqual([]);
  });

  it("an arm's crate stays under its links when a tall part stands just outside its reach", () => {
    const cell = (tall: IsoChild) => [
      isoFloor({ size: [10, 9] }),
      tall,
      isoConveyor({
        points: [
          [8, 1.75, 0],
          [8, 3.5, 0],
        ],
        status: "running",
        items: 3,
        period: 4,
      }),
      isoArm({
        at: [7.1, 3.5, 0],
        pick: [8, 3.35, 0.4],
        place: [8, 4.9, 0.4],
        carrying: "info",
        period: 3.6,
        delay: 2.5,
      }),
      isoConveyor({
        points: [
          [8, 4.75, 0],
          [8, 7.25, 0],
        ],
        status: "running",
        items: 1,
        period: 3,
      }),
    ];
    expect(wrongOrders(cell(isoBox({ at: [6.25, 5.25, 0], size: [1.25, 1.5, 1.75] })), 36, 0.01)).toEqual([]);
    expect(wrongOrders(cell(null), 36, 0.01)).toEqual([]);
  });

  it("an arm setting its crate down on a bent belt's start, on the belt's period, is drawn over the belt's crates", () => {
    const parts = [
      isoConveyor({ at: [1.25, 5.65, 0], axis: "x", length: 2.25, items: 2 }),
      isoArm({
        at: [3.5, 5.1, 0],
        pick: [3.35, 6, 0.4],
        place: [4.9, 6, 0.4],
        carrying: "info",
        period: 6,
        delay: 11.5,
      }),
      isoConveyor({
        points: [
          [4.75, 6, 0],
          [6.75, 6, 0],
        ],
        items: 2,
        period: 6,
      }),
    ];
    expect(wrongOrders(parts, 12, 0.01)).toEqual([]);
  });

  it("a belt's crates pass under a crane's load, drawn under it", () => {
    const parts = [
      isoCrane({ at: [0.5, 1.3, 0], span: 5, status: "running", carrying: "warn", period: 4 }),
      isoConveyor({
        points: [
          [3, 0.2, 0],
          [3, 3.8, 0],
        ],
        status: "running",
        items: 4,
        period: 3,
      }),
    ];
    expect(wrongOrders(parts, 30)).toEqual([]);
  });

  it("a belt laid along a crane's span, between its legs, is drawn in front of the far legs and behind the near", () => {
    // each end frame was one part from leg to leg, whose box such a belt shared: sorted by centres, the far frame's
    // near leg went behind the belt and the near frame's far leg over its rollers
    for (const axis of ["x", "y"] as const) {
      const along = (a: number, c: number): Vec3 => (axis === "x" ? [a, c, 0] : [c, a, 0]);
      const belt = isoConveyor({ at: along(0.5, 1.15), axis, length: 8, status: "running", items: 4, key: "belt" });
      const crane = isoCrane({ at: along(2.5, 0.8), span: 4, axis, status: "running", carrying: "info", key: "c" });
      // nothing of the crane shares space with the belt, so nothing falls back to centres
      for (const piece of crane) expect(relate(boxOf(belt), boxOf(piece)), `${axis} ${piece.key}`).not.toBeNull();
      const order = drawOrder([isoFloor({ size: [12, 12] }), belt, ...crane]).map((p) => p.key);
      for (const end of ["far", "near"]) {
        expect(order.indexOf(`c-${end}-a`), `${axis}: ${order}`).toBeLessThan(order.indexOf("belt"));
        expect(order.indexOf(`c-${end}-b`), `${axis}: ${order}`).toBeGreaterThan(order.indexOf("belt"));
        expect(order.indexOf(`c-${end}-bar`), `${axis}: ${order}`).toBeGreaterThan(order.indexOf(`c-${end}-b`));
      }
      // and its crates, under the load and between the legs, at every moment
      expect(wrongOrders([belt, crane], 12, 0.02), axis).toEqual([]);
    }
  });

  it("a worker and a cart walk under a crane's moving load, drawn under it, their boxes clear of it", () => {
    const crane = isoCrane({
      key: "cr",
      at: [1, 1.5, 0],
      span: 4,
      width: 1.6,
      status: "running",
      carrying: "info",
      period: 5,
    });
    const trolley = crane.find((p) => p.key === "cr-trolley")!;
    const movers = [
      isoAgent({
        key: "w",
        route: [
          [3, 0.3, 0],
          [3, 4.5, 0],
        ],
        loop: "shuttle",
        period: 5,
      }),
      isoRover({
        key: "c",
        route: [
          [2.4, 0.3, 0],
          [2.4, 4.5, 0],
        ],
        loop: "shuttle",
        period: 5,
      }),
    ];
    // a box that shares space with the load's leaves the scene no order to keep: the mover must stay wholly below it
    for (const m of movers)
      for (let f = 0; f < 1; f += 0.005) expect(boxAt(m, f).max[2]).toBeLessThan(boxOf(trolley).min[2]);
    expect(wrongOrders([crane, ...movers], 10, 0.02)).toEqual([]);
  });

  it("a bent belt keeps its crates on it, far enough apart, and in order however many are asked for", () => {
    const straight = isoConveyor({
      points: [
        [0.5, 1, 0],
        [3.5, 1, 0],
      ],
      items: 6,
      period: 3,
    });
    // 2.6 of travel holds three crates 0.75 apart
    expect(straight.length - 1).toBe(3);
    for (let f = 0; f <= 1; f += 0.01) {
      const { at, size } = straight[1].travel!.pose(f);
      expect(at[0]).toBeGreaterThanOrEqual(0.5);
      expect(at[0] + size[0]).toBeLessThanOrEqual(3.5);
    }
    expect(wrongOrders([straight], 3, 0.005)).toEqual([]);
    const bent = isoConveyor({
      points: [
        [3, 4, 0],
        [3, 1.5, 0],
        [0.5, 1.5, 0],
      ],
      items: 8,
    });
    expect(wrongOrders([bent], 6, 0.005)).toEqual([]);
  });

  it("a crate at a belt's start is not drawn under the belt beside a machine that stands at its end", () => {
    const parts = [
      isoStation({ at: [2, 6.5, 0], size: [1.75, 2, 1.25], variant: "press" }),
      isoConveyor({
        points: [
          [3.75, 6.25, 0],
          [7.5, 6.25, 0],
          [7.5, 8.25, 0],
        ],
      }),
    ];
    expect(wrongOrders(parts, 12)).toEqual([]);
  });

  it("an arm between two belts stays in order whatever else moves in the scene", () => {
    const parts = [
      isoRover({
        variant: "drone",
        route: [
          [6.25, 1.75, 0.3],
          [6.25, 1.75, 3.5],
          [1.75, 4.75, 3.5],
          [1.75, 4.75, 0.3],
        ],
        loop: "shuttle",
        period: 8,
        delay: 4.5,
      }),
      // on the belts' beat, as an arm between belts is meant to run (off it, it sets crates down on the belt's own)
      isoConveyor({
        points: [
          [1.5, 5.75, 0],
          [3.5, 5.75, 0],
        ],
        items: 2,
        period: 7.2,
      }),
      isoArm({ at: [3.6, 4.75, 0], pick: [3.3, 5.75, 0.4], place: [4.7, 5.75, 0.4], carrying: "info", period: 3.6 }),
      isoConveyor({
        points: [
          [4.5, 5.75, 0],
          [6.5, 5.75, 0],
        ],
        items: 2,
        period: 7.2,
      }),
    ];
    expect(wrongOrders(parts, 40, 0.02)).toEqual([]);
  });

  it("FactoryFloor's rovers and crews never draw out of order", () => {
    for (const n of [1, 2, 3, 6])
      for (const rovers of [1, 2, 3]) {
        const stations = Array.from({ length: n }, (_, i) => ({
          id: `s${i}`,
          label: `S${i}`,
          status: "running" as const,
          agents: 2,
          queue: 2,
        }));
        expect(wrongOrders(factoryFloor({ stations, rovers }).parts, 60)).toEqual([]);
      }
  });

  it("FactoryFloor's carts each keep their route and clock as carts come and go", () => {
    // the case reported: from two carts to three, cart 1's delay went from half its trip to a third, and where it parks
    // from 0.75 to 0.5; on a line with a title, every cart's start moved along the aisle with the count
    const cart = (props: Parameters<typeof factoryFloor>[0], r: number) => {
      const part = factoryFloor(props).parts.find((p): p is IsoPart => !!p && (p as IsoPart).key === `rover${r}`);
      return part && toHtml(part.render(CTX));
    };
    const stations = ["Intake", "Build", "Test", "Ship", "Notify"].map((label, i) => ({ id: `s${i}`, label }));
    for (const layout of ["line", "u"] as const)
      for (const title of [undefined, "Line 2", "A long line name, painted on the floor"])
        for (const status of ["running", "idle", "blocked"] as const)
          for (const unit of [16, 32])
            for (let r = 0; r < 3; r++) {
              const props = (rovers: number) => ({
                stations: stations.map((s) => ({ ...s, status })),
                layout,
                title,
                unit,
                rovers,
              });
              const one = cart(props(r + 1), r);
              expect(one, `cart ${r}`).toBeDefined();
              for (let rovers = r + 2; rovers <= 3; rovers++)
                expect(cart(props(rovers), r), `${layout}${title ? ` "${title}"` : ""}, ${status} at ${unit}: cart ${r} of ${r + 1} and of ${rovers}`).toBe(one); // prettier-ignore
            }
  });

  it("FactoryFloor's arm stations and the crates on their belts never draw out of order", () => {
    // all running; and with stations stopped after arms (whose crates then land on the belt out and stay), with an arm
    // first and last in the line (lifting off a crate standing on its pad, and setting down on one)
    const lines: [number, (i: number) => boolean, (i: number) => Status][] = [
      [3, (i) => i % 2 === 1, () => "running"],
      [6, (i) => i % 2 === 1 || i === 4, () => "running"],
      [3, () => true, (i) => (i === 2 ? "blocked" : "running")],
      [6, (i) => i !== 2, (i) => (i === 2 || i === 4 ? "failed" : "running")],
    ];
    for (const [n, arm, status] of lines) {
      const stations = Array.from({ length: n }, (_, i) => ({
        id: `s${i}`,
        label: `S${i}`,
        status: status(i),
        variant: arm(i) ? ("arm" as const) : undefined,
      }));
      // a belt's crates and an arm's crate stand apart from the belt and the pad: follow them as parts of their own
      const parts = (factoryFloor({ stations }).parts.flat(4) as (IsoPart | false)[]).flatMap((p) =>
        p ? [{ ...p, apart: undefined }, ...(p.apart ?? [])] : [],
      );
      expect(
        wrongOrders(parts, 12.8, 0.02),
        stations.map((s) => `${s.variant ?? "machine"} ${s.status}`).join(", "),
      ).toEqual([]);
    }
  });

  it("FactoryFloor's scanners, gates and docks and the crates riding across them never draw out of order", () => {
    // crates ride under the arch, past the posts and the raised boom, round the turn of a U on a pad, split off the
    // crate standing at the start of the line and land on the one at its end or before a station that stands still
    const lines: ["line" | "u", ("scanner" | "gate" | "dock" | "arm" | undefined)[], (i: number) => Status][] = [
      ["line", ["dock", "scanner", "gate", undefined, "dock"], () => "running"],
      ["u", ["dock", "scanner", "gate", "dock", "scanner", "gate"], () => "running"],
      ["u", ["scanner", "gate", "scanner", "arm", "gate", "dock"], (i) => (i === 3 ? "blocked" : "running")],
      ["u", [undefined, "arm", "gate", "scanner", "dock", "dock"], (i) => (i === 4 ? "done" : "running")],
      ["line", ["gate", "arm", "scanner", "dock"], (i) => (i === 0 ? "running" : i === 2 ? "failed" : "running")],
    ];
    for (const [layout, variants, status] of lines) {
      const stations = variants.map((variant, i) => ({ id: `s${i}`, label: `S${i}`, status: status(i), variant }));
      const parts = (factoryFloor({ stations, layout }).parts.flat(4) as (IsoPart | false)[]).flatMap((p) =>
        p ? [{ ...p, apart: undefined }, ...(p.apart ?? [])] : [],
      );
      expect(
        wrongOrders(parts, 12.8, 0.02),
        stations.map((s) => `${s.variant ?? "machine"} ${s.status}`).join(", "),
      ).toEqual([]);
    }
  });

  it("two carts on different clocks keep their order when a drone and an arm elsewhere bring clocks of their own", () => {
    // a 16 s cart rounds a 6 s one. Only movers that come into the space each other's route takes up share a clock:
    // the drone, which flies over both and never into their space, and an arm far off took the carts' slots in the
    // shared cycle, and the two were ordered by the space each sweeps over the whole of it (24 moments wrong in 48 s)
    const parts = (arm: boolean) => [
      isoFloor({ size: [18, 16] }),
      isoRover({
        key: "a",
        route: [
          [5.6, 10.8, 0],
          [16, 10.8, 0],
          [16, 0.4, 0],
          [5.6, 0.4, 0],
        ],
        period: 16,
        delay: 5.8,
      }),
      isoRover({
        key: "b",
        route: [
          [11.4, 6.2, 0],
          [16.6, 6.2, 0],
          [16.6, 1, 0],
          [11.4, 1, 0],
        ],
        period: 6,
        delay: 3.7,
      }),
      isoRover({
        key: "drone",
        variant: "drone",
        route: [
          [1.6, 1.6, 0.3],
          [1.6, 1.6, 4.2],
          [6.8, 12, 4.2],
          [6.8, 12, 0.3],
        ],
        loop: "shuttle",
        period: 4,
        delay: 0.7,
      }),
      arm &&
        isoArm({
          key: "arm",
          at: [13.95, 13.15, 0],
          pick: [13.7, 14.25, 0.4],
          place: [14.9, 14.25, 0.4],
          carrying: "signal",
          period: 4,
        }),
    ];
    for (const arm of [false, true]) expect(wrongOrders(parts(arm), 48, 0.02)).toEqual([]);
  });

  it("the docs' scenes never draw two movers out of order", () => {
    expect(wrongOrders(docsFloor())).toEqual([]);
    expect(wrongOrders(worksScene({ run: "running", failing: true, stored: 5 }).parts)).toEqual([]);
    for (const blocked of [false, true])
      expect(wrongOrders(yardScene({ run: "running", blocked, load: 0.6, queue: 3 }).parts)).toEqual([]);
  });
});

describe("loops in the order, and moments between samples", () => {
  it("a loop in the order is broken inside itself: a cart far from a gate's pieces keeps its order with a worker", () => {
    // a gate (the loop's own pieces at this depth, before 1.0.1) and two movers on other clocks; the loop breaker took
    // the furthest of all that was left, the cart in front, and drew it before the worker behind it (t 8.68–10.05)
    const parts = [
      isoStation({ at: [0.6, 3.3, 0], size: [1.5, 1.4, 1.1], variant: "gate", status: "running", key: "gate" }),
      isoAgent({
        route: [
          [2.4, 3.2, 0],
          [5.9, 3.2, 0],
          [5.9, 4.7, 0],
          [2.4, 4.7, 0],
        ],
        loop: "circuit",
        period: 12,
        delay: 11.25,
        key: "agent",
      }),
      isoRover({
        route: [
          [3.85, 5.2, 0],
          [5.5, 5.2, 0],
        ],
        loop: "shuttle",
        period: 8,
        delay: 7.5,
        key: "cart",
        carrying: "info",
      }),
    ];
    expect(wrongOrders(parts, 48, 0.05)).toEqual([]);
  });

  it("a loop a drone closes with a mast's rings is broken there: two carts far below keep their order", () => {
    // the drone flies just over the rings' slab, behind the mast: mast before rings, rings before drone, drone before
    // mast, a loop no order draws right. The loop breaker took the furthest of all that was left, wherever it stood,
    // and drew one cart before the other, which stands behind it (with an arm by, whose links' orders give way first)
    const parts = [
      isoArm({ at: [1.6, 3.1, 0], status: "running", carrying: "info", period: 4, key: "arm" }),
      isoMast({ at: [0.6, 0.7, 0], height: 2.8, facing: "x", status: "running", traffic: 0.7, key: "mast" }),
      isoRover({
        route: [
          [5.9, 5.4, 0],
          [1.05, 5.4, 0],
        ],
        loop: "shuttle",
        period: 12,
        delay: 6.75,
        key: "cart0",
      }),
      isoRover({
        variant: "drone",
        route: [
          [0.65, 2.8, 3.1],
          [5.5, 2.8, 3.1],
          [5.5, 0.25, 3.1],
          [0.05, 0.25, 3.1],
          [0.05, 2.35, 3.1],
        ],
        period: 6,
        delay: 1.75,
        key: "drone",
      }),
      isoRover({
        route: [
          [3.6, 6, 0],
          [2.75, 6, 0],
          [2.75, 4.1, 0],
        ],
        period: 12,
        delay: 7.75,
        key: "cart4",
        carrying: "info",
      }),
    ];
    expect(wrongOrders(parts, 48, 0.01).filter((w) => /^cart\S* \/ cart/.test(w))).toEqual([]);
  });

  it("a worker walking in front of a shallow gate is drawn over every piece of it", () => {
    // depth 1.3–1.55: the post stood in front of the strip's back on screen and closed a loop with it and the boom
    // (tests/iso-piece-loops.test.ts), which the loop breaker broke by drawing the worker before the rest and the boom
    for (const depth of [1.3, 1.4, 1.55])
      for (const status of ["blocked", "running"] as const) {
        const gate = isoStation({ at: [2, 1, 0], size: [2, depth, 1.3], variant: "gate", status, key: "g" });
        const walk = (y: number) =>
          isoAgent({
            route: [
              [0, y, 0],
              [6, y, 0],
            ],
            loop: "shuttle",
            period: 4,
            key: "a",
          });
        expect(wrongOrders([gate, walk(2.7)], 8, 0.05), `${depth} ${status}`).toEqual([]);
        expect(wrongOrders([gate, walk(1 + depth + 0.3)], 8, 0.05), `${depth} ${status}`).toEqual([]);
      }
  });

  it("two workers on one clock keep their order when movers on other clocks pass elsewhere", () => {
    // with both drones the copies the workers were cut into closed a loop with the belt's crates (each order holding at
    // some moment), and it was broken at the workers' own order, exact at a moment, rather than at a crate's against a
    // worker, read from the space each sweeps (t 0.67–0.77 of every 6 s)
    const parts = [
      isoAgent({
        route: [
          [3.7, 0.4, 0],
          [8.85, 0.4, 0],
          [8.85, 5.55, 0],
          [3.7, 5.55, 0],
        ],
        loop: "circuit",
        period: 3,
        delay: 2.75,
        key: "agent0",
      }),
      isoAgent({
        route: [
          [2.35, 0.9, 0],
          [7.75, 0.9, 0],
          [7.75, 0.7, 0],
        ],
        loop: "shuttle",
        period: 3,
        delay: 1.75,
        key: "agent3",
      }),
      isoConveyor({
        points: [
          [4.5, 1.55, 0],
          [7.7, 1.55, 0],
          [7.7, 4.75, 0],
        ],
        period: 5,
        items: 3,
        key: "belt",
      }),
      isoRover({
        variant: "drone",
        route: [
          [1.65, 8.2, 3.3],
          [8.3, 8.2, 3.3],
          [8.3, 3.2, 3.3],
        ],
        loop: "shuttle",
        period: 4,
        delay: 3.25,
        carrying: "info",
        key: "drone5",
      }),
      isoRover({
        variant: "drone",
        route: [
          [4.6, -0.3, 1.4],
          [5.95, 6.25, 1.4],
        ],
        loop: "shuttle",
        period: 5,
        delay: 5,
        carrying: "info",
        key: "drone6",
      }),
    ];
    expect(wrongOrders(parts, 12, 0.02).filter((w) => /^agent\S* \/ agent/.test(w))).toEqual([]);
  });

  it("a shuttle on a cycle four times a circuit's sees the circuit pass by between its own samples", () => {
    // the circuit (4 s, followed over the shuttle's 16 s) turns a corner behind the shuttle for 15 ms; the shuttle's
    // walk, a sample every 44 ms, missed it, and the two copies then on show were in no order (t 10.562–10.573)
    const parts = [
      isoRover({
        route: [
          [5.5, 0.4, 0],
          [9.5, 0.4, 0],
          [9.5, 2.5, 0],
          [5.5, 2.5, 0],
        ],
        loop: "circuit",
        period: 4,
        delay: 0.75,
        key: "cart0",
        carrying: "info",
      }),
      isoRover({
        route: [
          [5.47, 2.55, 0],
          [5.47, 8.33, 0],
        ],
        loop: "shuttle",
        period: 8,
        delay: 6.75,
        key: "cart2",
        carrying: "info",
      }),
    ];
    expect(wrongOrders(parts, 16, 0.002)).toEqual([]);
  });

  it("with motion reduced, a mover followed over a longer cycle shows the copy for where it stands", () => {
    // every animation ends at once: what shows is each copy's inline style. The copy shown was the one for `progress`
    // laps cycles in (a cart parked behind a shed was drawn over its roof)
    const visible = (p: IsoPart) => {
      const style = /^<g[^>]*?style="([^"]*)"/.exec(toHtml(p.render(CTX)))?.[1] ?? "";
      return !/visibility: ?hidden/.test(style);
    };
    for (let progress = 0; progress < 1; progress += 0.05) {
      const shed = isoShed({ at: [6.5, 0.7, 0], size: [1.9, 1.7, 1], roof: "sawtooth", status: "idle", key: "shed" });
      const cart = isoRover({
        route: [
          [6.15, 0.32, 0],
          [8.78, 0.32, 0],
          [8.78, 2.75, 0],
          [6.15, 2.75, 0],
        ],
        period: 4,
        delay: 3.75,
        progress,
        key: "cart",
        carrying: "info",
      });
      // on a clock twice as long, crossing the cart's route: the cart is followed over two laps of its own
      const partner = isoRover({
        route: [
          [4.5, 2.9, 0],
          [7.75, 2.9, 0],
          [7.75, 6.85, 0],
          [4.5, 6.85, 0],
        ],
        period: 8,
        delay: 3.75,
        progress: 0.9,
        key: "other",
        carrying: "info",
      });
      const order = drawOrder([shed, cart, partner]);
      const on = order.flatMap((p, k) => (/^cart(-\d+)?$/.test(p.key ?? "") && visible(p) ? [k] : []));
      expect(on, `progress ${progress.toFixed(2)}`).toHaveLength(1);
      const box = boxAt(cart, Math.min(1, progress + 1e-6));
      const truth = clearOrder(box, boxOf(shed));
      const drawn = on[0] < order.findIndex((p) => p.key === "shed") ? -1 : 1;
      if (truth) expect(drawn, `progress ${progress.toFixed(2)}`).toBe(truth);
    }
  });
});

describe("movers in a group", () => {
  const route: Vec3[] = [
    [1.8, 1.8, 0],
    [4, 1.8, 0],
    [4, 4, 0],
    [1.8, 4, 0],
  ];
  const cart = ([dx, dy]: Vec3) =>
    isoRover({
      key: "c",
      route: route.map(([x, y, z]): Vec3 => [x + dx, y + dy, z]) as [Vec3, ...Vec3[]],
      period: 8,
      carrying: "signal",
    });
  const scene = (parts: IsoChild[]) => toHtml(isoScene({ extent: [7, 7, 3], label: "t", parts }, "s"));

  it("a cart doing its rounds about a building in a group is drawn in front of it and behind it as outside one", () => {
    const at: Vec3 = [1, 0.5, 0];
    const tower = () => isoTower({ key: "t", at: [3.5, 3, 0] });
    const grouped = [isoFloor({ size: [7, 7] }), tower(), isoGroup({ key: "g", at }, [cart([0, 0, 0])])];
    const flat = [isoFloor({ size: [7, 7] }), tower(), cart(at)];
    // the same drawing, but for the group's own (empty) element, and the name its copies give their mover (the group's)
    expect(scene(grouped).replace("<g></g>", "").replaceAll('data-mover="k:g/c"', 'data-mover="k:c"')).toBe(
      scene(flat),
    );
    // its copies go behind the tower on the far legs and in front of it on the near ones, named for the group
    const keys = drawOrder(grouped).map((p) => p.key);
    const t = keys.indexOf("t");
    expect(keys.some((k, n) => n < t && k?.startsWith("g/c-"))).toBe(true);
    expect(keys.some((k, n) => n > t && k?.startsWith("g/c-"))).toBe(true);
  });

  it("a cart beside a dock in a group whose box another member's route has grown is drawn as outside one", () => {
    // The worker's aisle grows the group's box over the cart's lane, which comes near no part of the group: sorted with
    // the whole group by centres, the cart was drawn behind it, under the dock's pad (with motion, as it set off; with
    // motion reduced, always). It is ordered by what the group draws there: in front of the dock.
    const dock = isoStation({ at: [7.1, 0.3, 0], size: [1.8, 1.6, 0.25], variant: "dock", status: "running" });
    const cart = isoRover({
      route: [
        [9.25, 0.2, 0],
        [9.25, 9.4, 0],
      ],
      loop: "shuttle",
      period: 4,
      delay: 0.06,
      key: "cart",
    });
    const parts = [
      dock,
      isoBox({ at: [0.3, 7.7, 0], size: [1.5, 1.5, 1.5] }),
      isoAgent({
        route: [
          [0.2, 2.45, 0],
          [9.4, 2.45, 0],
        ],
        loop: "shuttle",
        period: 6,
        delay: 1,
        key: "walker",
      }),
      cart,
    ];
    const drawn = toHtml(dock.render({ ...CTX, pid: "s" }));
    // a group given a size is sorted by it: a cart that comes into it is ordered by the dock too
    const sized = isoGroup({ key: "g", size: [9.6, 9.6] }, [dock, cart]);
    for (const [name, inner] of [
      ["loose", parts],
      ["grouped", isoGroup({ key: "g" }, parts)],
      ["sized", sized],
    ] as const) {
      const html = toHtml(
        isoScene({ extent: [10, 10, 2], label: "Yard", parts: [isoFloor({ size: [10, 10] }), inner] }, "s"),
      );
      // the cart's copy on show with motion reduced, and at the page's time 0, comes after the dock
      const shown = /<g data-mover="k:(g\/)?cart"[^>]*visibility:visible/.exec(html);
      expect(html.indexOf(drawn), name).toBeGreaterThan(-1);
      expect(shown!.index, name).toBeGreaterThan(html.indexOf(drawn));
    }
  });

  it("a cart of a group that crosses a worker's aisle is drawn in front of a shed beside its road", () => {
    // The cart never enters the machine, so it is sorted with the scene's parts, as a mover; the worker's aisle grows
    // the group's box over the cart's road, but not over the whole road. Drawn inside the group, the cart would be
    // sorted with the shed as the group is: by centres, behind the shed it passes in front of.
    const shed = isoShed({ at: [3.2, 6, 0], size: [2, 2, 1], status: "running", key: "shed" });
    const drawn = toHtml(shed.render({ ...CTX, pid: "s" }));
    for (const delay of [5.2, 5.6, 6, 6.4, 6.8]) {
      const group = isoGroup({ key: "g" }, [
        isoStation({ at: [0.3, 0.3, 0], size: [1.8, 1.6, 1.2], variant: "machine", status: "running" }),
        isoAgent({
          route: [
            [0.6, 1.7, 0],
            [7, 1.7, 0],
          ],
          loop: "shuttle",
          period: 6,
          delay: 1,
          key: "w",
        }),
        isoRover({
          route: [
            [5.5, 0.2, 0],
            [5.5, 9.6, 0],
          ],
          loop: "shuttle",
          period: 8,
          delay,
          key: "cart",
        }),
      ]);
      const html = toHtml(
        isoScene({ extent: [10, 10, 2], label: "Yard", parts: [isoFloor({ size: [10, 10] }), group, shed] }, "s"),
      );
      const shown = /<g data-mover="k:(g\/)?cart"[^>]*visibility:visible/.exec(html);
      expect(html.indexOf(drawn), `delay ${delay}`).toBeGreaterThan(-1);
      expect(shown!.index, `delay ${delay}`).toBeGreaterThan(html.indexOf(drawn));
    }
  });

  it("a mover that enters its group's parts stays in the group, which grows to hold its route", () => {
    // a belt's crates ride on the belt: they are drawn with it, the group is sorted by the box round both
    const belt = isoConveyor({ at: [0, 0, 0], axis: "x", length: 3, items: 2, period: 4 });
    const group = isoGroup({ key: "g", at: [1, 1, 0] }, [belt]);
    expect(group.apart).toBeUndefined();
    expect(group.height).toBeGreaterThan(belt.height!);
  });

  // The copy of a mover on show at time t (by the keyframes it renders), as a browser would show it.
  const shownAt = (order: IsoPart[], key: string, t: number) =>
    order.findIndex((p) => {
      if (!p.key || !(p.key === key || new RegExp(`^${key}-\\d+$`).test(p.key))) return false;
      const time = timing(p);
      if (!time || !time.show) return true;
      const f = ((((t + time.delay) / time.seconds) % 1) + 1) % 1;
      return time.show.some(([a, b]) => f >= a && f < b);
    });
  // and the copy on show with motion reduced, by its still style
  const stillShown = (order: IsoPart[], key: string) =>
    order.findIndex(
      (p) =>
        !!p.key &&
        (p.key === key || new RegExp(`^${key}-\\d+$`).test(p.key)) &&
        /^<g[^>]*visibility: ?visible/.test(toHtml(p.render(CTX))),
    );

  it("a drone in a group does not put a cart passing in front of another member behind the group", () => {
    // The drone flies over the cart's road, so its whole route said the cart was behind the group while the shed said
    // in front: the order fell back to centres, and the cart was drawn under the shed at each turn of its road, at
    // moments the drone was far off. A member that moves votes where it is, not by everywhere it goes.
    const shed = isoShed({ at: [0.3, 0.3, 0], size: [2, 1.8, 1], status: "running" });
    const tower = isoTower({ at: [4.3, 0.3, 0], size: [1.2, 1.2, 2.6], load: 0.5, status: "running" });
    const drone = isoRover({
      variant: "drone",
      route: [
        [2.45, 0.2, 1.4],
        [2.45, 9.4, 1.4],
      ],
      loop: "shuttle",
      period: 6,
      delay: 3,
      key: "d",
      status: "running",
    });
    const cart = (progress?: number) =>
      isoRover({
        route: [
          [0.2, 2.45, 0],
          [9.4, 2.45, 0],
        ],
        loop: "shuttle",
        period: 4,
        key: "c",
        status: "running",
        progress,
      });
    for (const inside of [true, false]) {
      const parts = (c: IsoPart) =>
        inside
          ? [isoFloor({ size: [10, 10] }), isoGroup({ key: "g" }, [shed, tower, drone]), c]
          : [isoFloor({ size: [10, 10] }), isoGroup({ key: "g" }, [shed, tower]), drone, c];
      const order = drawOrder(parts(cart()));
      const g = order.findIndex((p) => p.key === "g");
      for (const t of [0.05, 0.3, 0.4, 0.5, 7.5, 7.6, 8.1, 15.9])
        expect(shownAt(order, "c", t), `inside ${inside}, t ${t}`).toBeGreaterThan(g);
      for (const progress of [0.02, 0.04, 0.05]) {
        const still = drawOrder(parts(cart(progress)));
        expect(stillShown(still, "c"), `inside ${inside}, progress ${progress}`).toBeGreaterThan(
          still.findIndex((p) => p.key === "g"),
        );
      }
    }
  });

  it("a cart passing a group with a member that moves is drawn as what it overlaps says, at every moment", () => {
    // The member flies over the cart's road, or drives across it, on the cart's clock (8 s) or on its own (12 s):
    // wherever the cart overlaps on screen only parts that agree on its side of them, it is drawn on that side of the
    // group. On its own clock the member votes by where it is; on another, by its route, where nothing else does.
    const shed = isoShed({ at: [0.3, 0.3, 0], size: [2, 1.8, 1], status: "running" });
    const tower = isoTower({ at: [4.3, 0.3, 0], size: [1.2, 1.2, 2.6], load: 0.5, status: "running" });
    const cart = isoRover({
      route: [
        [0.2, 2.45, 0],
        [9.4, 2.45, 0],
      ],
      loop: "shuttle",
      period: 4,
      key: "c",
      status: "running",
    });
    const at = (p: IsoPart, t: number) => {
      const c = p.travel!.clock!;
      return boxAt(p, ((((t + c.delay) / c.seconds) % 1) + 1) % 1);
    };
    for (const z of [1.4, 0])
      for (const period of [4, 6])
        for (const delay of [0, 1]) {
          const member = isoRover({
            variant: z ? "drone" : "cart",
            route: [
              [2.45, 0.2, z],
              [2.45, 9.4, z],
            ],
            loop: "shuttle",
            period,
            delay,
            key: "m",
            status: "running",
          });
          const order = drawOrder([isoFloor({ size: [10, 10] }), isoGroup({ key: "g" }, [shed, tower, member]), cart]);
          const g = order.findIndex((p) => p.key === "g");
          const wrong: number[] = [];
          for (let t = 0; t < 24; t += 0.05) {
            const box = at(cart, t);
            const votes = [relate(box, boxOf(shed)), relate(box, boxOf(tower)), relate(box, at(member, t))];
            if (votes.includes(null)) continue;
            const said = votes.filter((v) => v);
            if (!said.length || said.some((v) => v !== said[0])) continue;
            if ((said[0] === 1) !== shownAt(order, "c", t) > g) wrong.push(Math.round(t * 100) / 100);
          }
          expect(wrong, `z ${z}, period ${period}, delay ${delay}`).toEqual([]);
        }
  });

  it("a cart followed over several laps keeps time with a group's member whose cycle fits them", () => {
    // The cart (8 s) crosses the road of a drone on 12 s outside the group, so the scene follows it over 24 s. A member
    // of the group on 12 s then keeps time with it too: it votes where it is at each moment of the 24 s, by the
    // member's clock, not by everywhere it goes.
    const shed = isoShed({ at: [0.8, 0.9, 0], size: [2, 1.8, 1], status: "running" });
    const tower = isoTower({ at: [4.5, 0.6, 0], size: [1.2, 1.2, 2.6], load: 0.5, status: "running" });
    const cart = isoRover({
      route: [
        [0.2, 3.1, 0],
        [9.4, 3.1, 0],
      ],
      loop: "shuttle",
      period: 4,
      delay: 1.3,
      key: "c",
      status: "running",
    });
    const crossing = isoRover({
      variant: "drone",
      route: [
        [8.6, 0.2, 0.3],
        [8.6, 9.4, 0.3],
      ],
      loop: "shuttle",
      period: 6,
      delay: 0.7,
      key: "x",
      status: "running",
    });
    const at = (p: IsoPart, t: number) => {
      const c = p.travel!.clock!;
      return boxAt(p, ((((t + c.delay) / c.seconds) % 1) + 1) % 1);
    };
    for (const [x, z, delay] of [
      [3.6, 0, 1.7],
      [1.8, 1.1, 4.1],
    ]) {
      const member = isoRover({
        variant: z ? "drone" : "cart",
        route: [
          [x, 0.2, z],
          [x, 9, z],
        ],
        loop: "shuttle",
        period: 6,
        delay,
        key: "m",
        status: "running",
      });
      const parts = [isoFloor({ size: [10, 10] }), isoGroup({ key: "g" }, [shed, tower, member]), cart, crossing];
      const order = drawOrder(parts);
      const g = order.findIndex((p) => p.key === "g");
      const wrong: number[] = [];
      for (let t = 0; t < 48; t += 0.05) {
        const box = at(cart, t);
        const votes = [relate(box, boxOf(shed)), relate(box, boxOf(tower)), relate(box, at(member, t))];
        if (votes.includes(null)) continue;
        const said = votes.filter((v) => v);
        if (!said.length || said.some((v) => v !== said[0])) continue;
        if ((said[0] === 1) !== shownAt(order, "c", t) > g) wrong.push(Math.round(t * 100) / 100);
      }
      expect(wrong, `member at x ${x}, z ${z}`).toEqual([]);
    }
  });

  it("a drone in front of one member of a group and behind another is drawn on the side it covers more of", () => {
    // The drone is in front of the box and behind the tower's cab, in one group: drawn as one, the group cannot be on
    // both sides of it. It is drawn in front, over the box it covers much of, and so over a corner of the cab. By the
    // centres of the group, which a far box draws out, it was drawn behind, under the box.
    const outer = isoGroup({ key: "outer" }, [
      isoBox({ at: [0.3, 0.3, 0], size: [1.5, 1.5, 1.5] }),
      isoBox({ at: [7.1, 7.1, 0], size: [1.5, 1.5, 1.5] }),
      isoGroup({ at: [3.7, 3.7, 0], key: "in" }, [
        isoTower({ at: [0, 0, 0], size: [1.2, 1.2, 2.6], load: 0.5, status: "running", label: { title: "Tower" } }),
      ]),
    ]);
    const drone = isoRover({
      variant: "drone",
      route: [
        [2.45, 2.45, 2],
        [5.85, 2.45, 2],
        [5.85, 5.85, 2],
        [2.45, 5.85, 2],
      ],
      period: 4,
      delay: 0.19,
      key: "d",
      status: "running",
      carrying: "info",
    });
    const order = drawOrder([isoFloor({ size: [10, 10] }), outer, drone]);
    expect(stillShown(order, "d")).toBeGreaterThan(order.findIndex((p) => p.key === "outer"));
  });

  it("a nested group with a label or a zone is ordered by what it draws, as one without", () => {
    // An inner group with something drawn apart (a label, a zone) was copied without it into the outer group, and the
    // copy lost the boxes of what it draws: the outer group fell back to the inner one's whole box, and a cart passing
    // in front of the shed was drawn under it.
    const cart = (progress?: number) =>
      isoRover({
        route: [
          [3.3, 0.3, 0],
          [3.3, 8, 0],
        ],
        loop: "shuttle",
        period: 6,
        key: "c",
        status: "running",
        progress,
      });
    for (const kind of ["label", "zone", "plain"] as const) {
      const shed = isoShed({
        at: [0, 0, 0],
        size: [2, 2, 1.5],
        status: "running",
        label: kind === "label" ? { title: "Build" } : undefined,
      });
      const extra = kind === "zone" ? [isoZone({ at: [3, 3, 0], size: [1, 1], fill: "dots" })] : [];
      const cell = isoGroup({ at: [1, 1, 0], size: [6, 6], height: 2, key: "I" }, [shed, ...extra]);
      for (const nested of [true, false]) {
        const parts = (c: IsoPart) => [isoFloor({ size: [9, 9] }), nested ? isoGroup({ key: "G" }, [cell]) : cell, c];
        const order = drawOrder(parts(cart()));
        const g = order.findIndex((p) => p.key === (nested ? "G" : "I"));
        for (const t of [0.9, 1.2])
          expect(shownAt(order, "c", t), `${kind}, nested ${nested}, t ${t}`).toBeGreaterThan(g);
        const still = drawOrder(parts(cart(0.12)));
        expect(stillShown(still, "c"), `${kind}, nested ${nested}, still`).toBeGreaterThan(
          still.findIndex((p) => p.key === (nested ? "G" : "I")),
        );
      }
    }
  });

  it("a group made selectable as the docs say ({ ...group, render }) is still ordered by what it draws", () => {
    // The boxes of what a group draws lived beside the part it returned, so the copy the docs' recipe makes lost them:
    // the group fell back to its whole box, and a cart passing in front of the shed was drawn under it.
    const cart = isoRover({
      route: [
        [3.3, 0.3, 0],
        [3.3, 8, 0],
      ],
      loop: "shuttle",
      period: 6,
      key: "c",
      status: "running",
    });
    const shed = isoShed({ at: [0, 0, 0], size: [2, 2, 1.5], status: "running" });
    const group = isoGroup({ at: [1, 1, 0], size: [6, 6], height: 2, key: "I" }, [shed]);
    const chosen: IsoPart = { ...group, render: (ctx) => h("g", selectTarget("cell"), group.render(ctx)) };
    for (const nested of [false, true]) {
      const order = drawOrder([isoFloor({ size: [9, 9] }), nested ? isoGroup({ key: "G" }, [chosen]) : chosen, cart]);
      const g = order.findIndex((p) => p.key === (nested ? "G" : "I"));
      for (const t of [0.9, 1.2]) expect(shownAt(order, "c", t), `nested ${nested}, t ${t}`).toBeGreaterThan(g);
    }
  });
});
