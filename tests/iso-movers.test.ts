// Movers against movers, in time: a cart and a cart, a carried crate and a belt's crates. Each copy the scene draws
// is shown only in its stretches of its own cycle (read here from the keyframes it renders, as a browser would);
// at every moment, two copies on screen whose boxes say which is in front must be drawn in that order.
import { describe, expect, it } from "vitest";
import {
  factoryFloor,
  isoArm,
  isoConveyor,
  isoRover,
  drawOrder,
  relate,
  toHtml,
  type IsoBox,
  type IsoChild,
  type IsoPart,
  type IsoSpan,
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

const boxAt = (p: IsoPart, f: number): IsoBox => {
  const { at, size } = p.travel!.pose(f);
  return { min: at, max: [at[0] + size[0], at[1] + size[1], at[2] + size[2]] };
};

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
  const shown = (c: (typeof copies)[number], t: number) => {
    if (!c.time) return { on: true, f: 0 };
    const f = ((((t + c.time.delay) / c.time.seconds) % 1) + 1) % 1;
    return { on: !c.time.show || c.time.show.some(([a, b]) => f >= a && f < b), f };
  };
  const wrong = new Set<string>();
  for (let t = 0; t < seconds; t += step) {
    const on = copies.map((c) => ({ c, ...shown(c, t) })).filter((s) => s.on);
    for (let i = 0; i < on.length; i++)
      for (let j = i + 1; j < on.length; j++) {
        const A = on[i],
          B = on[j];
        if (A.c.mover === B.c.mover) continue;
        const r = relate(boxAt(A.c.mover, A.f), boxAt(B.c.mover, B.f));
        if ((r === -1 && A.c.index > B.c.index) || (r === 1 && A.c.index < B.c.index))
          wrong.add(`${A.c.key} / ${B.c.key}`);
      }
  }
  return [...wrong];
}

describe("movers against movers", () => {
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

  it("an arm's crate swings over a running belt's crates, drawn after them", () => {
    const parts = [
      isoConveyor({
        points: [
          [0.5, 2.5, 0],
          [6, 2.5, 0],
        ],
        running: true,
      }),
      isoArm({ at: [2, 0.9, 0], pick: [1.6, 2.5, 0.4], place: [3.3, 1.2, 0], carrying: "info" }),
    ];
    expect(wrongOrders(parts)).toEqual([]);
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

  it("the docs' scenes never draw two movers out of order", () => {
    expect(wrongOrders(docsFloor())).toEqual([]);
    expect(wrongOrders(worksScene({ run: "running", failing: true, stored: 5 }).parts)).toEqual([]);
    for (const blocked of [false, true])
      expect(wrongOrders(yardScene({ run: "running", blocked, load: 0.6, queue: 3 }).parts)).toEqual([]);
  });
});
