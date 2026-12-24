// A mover whose status changes keeps its place: it stops where it is and sets off from there (setRouteStatus).
import { describe, expect, it } from "vitest";
import { isoAgent, isoBox, isoFloor, type IsoAgentProps } from "../src/core/iso/parts";
import { isoRover } from "../src/core/iso/rover";
import { isoScene, type IsoChild } from "../src/core/iso/scene";
import { toHtml } from "../src/core/vnode";
import { routeMotion, setRouteStatus, type IsoRouteProps } from "../src/core/iso/route";
import type { Status } from "../src/core/status";

const lane: IsoRouteProps["route"] = [
  [0, 0, 0],
  [8, 0, 0],
];
const square: IsoRouteProps["route"] = [
  [0, 0, 0],
  [4, 0, 0],
  [4, 4, 0],
  [0, 4, 0],
];
/** Where a mover stands at the page's time `t` (seconds): its cycle's moment, then its point. */
const at = (props: IsoRouteProps, t: number) => {
  const m = routeMotion(props, "test");
  const f = m.clock ? ((((t + m.clock.delay) / m.clock.seconds) % 1) + 1) % 1 : m.still;
  return m.point(f).p.map((v) => +v.toFixed(6));
};

describe("setRouteStatus", () => {
  it("stops a mover where it is, not at the start of its route", () => {
    const rover: IsoRouteProps = { route: square, period: 8, delay: 1.5, status: "running" };
    const t = 103.25;
    const stopped = setRouteStatus(rover, "idle", t);
    expect(stopped.status).toBe("idle");
    expect(at(stopped, t + 40)).toEqual(at(rover, t));
    // only the status changed: it would have stood at the start of its route
    expect(at({ ...rover, status: "idle" }, t)).toEqual([0, 0, 0]);
    expect(at(rover, t)).not.toEqual([0, 0, 0]);
  });

  it("sets it off from where it stands, keeping its pace from there", () => {
    const rover: IsoRouteProps = { route: square, period: 8, delay: 1.5, status: "running" };
    const stopped = setRouteStatus(rover, "blocked", 50.4);
    const going = setRouteStatus(stopped, "running", 77.9);
    expect(at(going, 77.9)).toEqual(at(stopped, 77.9));
    expect(at(going, 77.9 + 2)).toEqual(at(rover, 50.4 + 2));
    expect(going.delay).toBeGreaterThanOrEqual(0);
    expect(going.delay).toBeLessThan(8);
  });

  it("a shuttle stopped on its way back goes on back, and one stopped on its way out goes on out", () => {
    const shuttle: IsoRouteProps = { route: lane, loop: "shuttle", period: 4, status: "running" };
    // 0.7 of its 8 s cycle: on its way back, 0.6 along the route
    const back = setRouteStatus(shuttle, "idle", 5.6);
    expect(back.progress).toBeCloseTo(0.6);
    expect(at(back, 0)).toEqual([4.8, 0, 0]);
    const again = setRouteStatus(back, "running", 31);
    expect(at(again, 31)).toEqual([4.8, 0, 0]);
    expect(at(again, 32)[0]).toBeLessThan(4.8);
    // 0.2 of it: on its way out
    const out = setRouteStatus(setRouteStatus(shuttle, "idle", 1.6), "running", 31);
    expect(at(out, 31)).toEqual([3.2, 0, 0]);
    expect(at(out, 32)[0]).toBeGreaterThan(3.2);
  });

  it("sets off from `progress` a mover that has not moved yet", () => {
    const parked: IsoRouteProps = { route: square, period: 8, status: "idle", progress: 0.25 };
    expect(at(parked, 0)).toEqual([4, 0, 0]);
    const going = setRouteStatus(parked, "running", 12.5);
    expect(at(going, 12.5)).toEqual([4, 0, 0]);
  });

  it("with motion reduced, stops and sets off a mover where it stands, never from the clock", () => {
    // a running mover stands still where `progress` puts it when motion is reduced: neither change may move it
    const reduced = { reduced: true };
    const rover: IsoRouteProps = { route: square, period: 8, delay: 1.5, status: "running", progress: 0.25 };
    const still = (p: IsoRouteProps) => routeMotion(p, "test").point(routeMotion(p, "test").still).p;
    expect(still(rover)).toEqual([4, 0, 0]);
    const stopped = setRouteStatus(rover, "idle", 103.25, reduced);
    expect(stopped.progress).toBe(0.25);
    expect(still(stopped)).toEqual([4, 0, 0]);
    const going = setRouteStatus(stopped, "running", 140.1, reduced);
    expect(still(going)).toEqual([4, 0, 0]);
    // and it sets off from there once the reader lets things move
    expect(at(going, 140.1)).toEqual([4, 0, 0]);
    const again = setRouteStatus(going, "blocked", 171.7, reduced);
    expect(still(again)).toEqual([4, 0, 0]);
    // a shuttle, stopped anywhere on its cycle, stands where it stood; one that never moved stands at its start
    const shuttle: IsoRouteProps = { route: lane, loop: "shuttle", period: 4, status: "running", progress: 0.6 };
    expect(still(setRouteStatus(shuttle, "idle", 5.6, reduced))).toEqual(still(shuttle));
    const fresh: IsoRouteProps = { route: lane, period: 4, status: "running" };
    expect(still(setRouteStatus(fresh, "idle", 3.3, reduced))).toEqual([0, 0, 0]);
  });

  it("leaves the rest alone: a status of the same kind, a parked mover, one with no route", () => {
    const rover: IsoRouteProps = { route: square, period: 8, delay: 1.5, status: "running", progress: 0.1 };
    expect(setRouteStatus(rover, "running", 9)).toEqual(rover);
    const idle = { ...rover, status: "idle" as const };
    expect(setRouteStatus(idle, "failed", 9)).toEqual({ ...idle, status: "failed" });
    expect(setRouteStatus({ route: [[1, 1, 0]] as IsoRouteProps["route"] }, "idle", 9)).toEqual({
      route: [[1, 1, 0]],
      status: "idle",
    });
    const standing: IsoAgentProps = { at: [1, 1, 0] };
    expect(setRouteStatus(standing, "idle", 9)).toEqual({ at: [1, 1, 0], status: "idle" });
  });
});

describe("track", () => {
  const html = (parts: IsoChild[]) => toHtml(isoScene({ extent: [6, 6, 3], label: "Yard", parts }, "t"));
  const dashed = (s: string) => [...s.matchAll(/<path d="([^"]+)"[^>]*stroke-dasharray="6 5"/g)].map((m) => m[1]);

  it("paints a mover's route on the floor, dashed, closed for a circuit, and still", () => {
    const route = square;
    const out = html([isoRover({ route, track: true }), isoAgent({ route: lane, loop: "shuttle", track: true })]);
    const [a, b] = dashed(out);
    expect(a).toMatch(/Z$/);
    expect(b).not.toMatch(/Z$/);
    expect(b.match(/L/g)).toHaveLength(1);
    expect(html([isoRover({ route })])).not.toContain('stroke-dasharray="6 5"');
  });

  it("is drawn under every object, and under a drone on the floor beneath its path", () => {
    const flying = isoRover({
      variant: "drone",
      route: [
        [0, 0, 2],
        [4, 0, 2],
      ],
      loop: "shuttle",
      track: true,
    });
    const low = isoRover({
      route: [
        [0, 0, 0],
        [4, 0, 0],
      ],
      loop: "shuttle",
      track: true,
    });
    const [high, ground] = dashed(html([flying, low]));
    expect(high).toBe(ground);
    const out = html([
      isoFloor({ size: [6, 6] }),
      isoBox({ at: [5, 5, 0], size: [0.5, 0.5, 0.5], tone: "fail" }),
      flying,
    ]);
    const track = out.indexOf('stroke-dasharray="6 5"');
    expect(track).toBeGreaterThan(out.indexOf("var(--color-line)"));
    expect(track).toBeLessThan(out.indexOf("url(#t-hatch-fail)"));
    expect(track).toBeLessThan(out.lastIndexOf("offset-path"));
  });
});

describe("with motion reduced, movers spread with `delay`", () => {
  const loop4: IsoRouteProps["route"] = [
    [1, 1, 0],
    [7, 1, 0],
    [7, 5, 0],
    [1, 5, 0],
  ];
  const still = (p: IsoRouteProps) => routeMotion(p, "test").still;

  it("stand where their `delay` puts them, unless `progress` says where", () => {
    expect(still({ route: loop4, period: 12 })).toBe(0);
    expect(still({ route: loop4, period: 12, delay: 6 })).toBeCloseTo(0.5);
    expect(still({ route: loop4, period: 12, delay: 15 })).toBeCloseTo(0.25);
    expect(still({ route: loop4, period: 12, delay: -3 })).toBeCloseTo(0.75);
    // a shuttle's trip is one way: 8 s into an 8 s trip is the far end, 4 s halfway out
    expect(still({ route: lane, loop: "shuttle", period: 8, delay: 8 })).toBeCloseTo(0.5);
    expect(routeMotion({ route: lane, loop: "shuttle", period: 8, delay: 8 }, "t").point(0.5).p).toEqual([8, 0, 0]);
    expect(still({ route: lane, loop: "shuttle", period: 8, delay: 4 })).toBeCloseTo(0.25);
    // a `progress` given still places it, as it places a stopped mover; null is as not given
    expect(still({ route: loop4, period: 12, delay: 6, progress: 0.25 })).toBe(0.25);
    expect(still({ route: loop4, period: 12, delay: 6, progress: null as unknown as number })).toBeCloseTo(0.5);
    // a stopped one stands where `progress` puts it (its start without one)
    expect(still({ route: loop4, period: 12, delay: 6, status: "idle" })).toBe(0);
    // a held one, before it has run, where it would stand running: where its `delay` puts it without a `progress`,
    // on its paused clock too, so that with motion reduced it does not move as it stops
    const held = routeMotion({ route: loop4, period: 12, delay: 6 }, "t", { held: loop4 });
    expect(held.still).toBeCloseTo(0.5);
    expect(held.clock!.delay).toBeCloseTo(6);
    expect(routeMotion({ route: loop4, period: 12, delay: 6, progress: 0.25 }, "t", { held: loop4 }).still).toBe(0.25);
  });

  it("are drawn apart, each copy on show where its own `delay` puts it", () => {
    const html = toHtml(
      isoScene(
        {
          extent: [8, 6, 2],
          label: "Yard",
          parts: [
            isoRover({ route: loop4, loop: "circuit", period: 12, key: "c1" }),
            isoRover({ route: loop4, loop: "circuit", period: 12, delay: 6, key: "c2" }),
          ],
        },
        "t",
      ),
    );
    // the copies on show while every animation stands (motion reduced): their still styles
    const shown = [...html.matchAll(/<g[^>]*style="([^"]*offset-path[^"]*)"/g)]
      .map((m) => m[1])
      .filter((s) => /visibility:\s*visible/.test(s) && /iso-route 12s/.test(s))
      .map((s) => /offset-distance:\s*([\d.]+)%/.exec(s)![1]);
    expect(shown.map(Number).sort((a, b) => a - b)).toEqual([0, 50]);
  });

  it("stand where they stood running as they stop, held (a convoy)", () => {
    const LINE = {};
    const copies = (status: Status) =>
      [
        ...toHtml(
          isoScene(
            {
              extent: [8, 6, 2],
              label: "Yard",
              parts: [0, 6].map((delay, k) =>
                isoRover({ route: loop4, period: 12, delay, status, key: `c${k}` }, { held: LINE }),
              ),
            },
            "t",
          ),
        ).matchAll(/<g[^>]*style="([^"]*offset-path[^"]*)"/g),
      ]
        .map((m) => m[1])
        .filter((s) => /visibility:\s*visible/.test(s) && /iso-route 12s/.test(s))
        .map((s) => Number(/offset-distance:\s*([\d.]+)%/.exec(s)![1]))
        .sort((a, b) => a - b);
    expect(copies("running")).toEqual([0, 50]);
    expect(copies("idle")).toEqual([0, 50]);
  });

  it("are stopped and set off again under reduced motion where they stand", () => {
    const reduced = { reduced: true };
    const point = (p: IsoRouteProps) =>
      routeMotion(p, "t")
        .point(routeMotion(p, "t").still)
        .p.map((v) => +v.toFixed(6));
    const rover: IsoRouteProps = { route: loop4, period: 12, delay: 6, status: "running" };
    expect(point(rover)).toEqual([7, 5, 0]);
    const stopped = setRouteStatus(rover, "idle", 31.7, reduced);
    expect(point(stopped)).toEqual([7, 5, 0]);
    const going = setRouteStatus(stopped, "running", 48.2, reduced);
    expect(point(going)).toEqual([7, 5, 0]);
    // and once the reader lets things move, it sets off from there
    expect(at(going, 48.2)).toEqual([7, 5, 0]);
    // a shuttle stopped where its delay has it, on its way back, goes on back
    const shuttle: IsoRouteProps = { route: lane, loop: "shuttle", period: 4, delay: 5.6, status: "running" };
    expect(point(shuttle)).toEqual([4.8, 0, 0]);
    const back = setRouteStatus(shuttle, "idle", 2, reduced);
    expect(point(back)).toEqual([4.8, 0, 0]);
    const again = setRouteStatus(back, "running", 9, reduced);
    expect(at(again, 9)).toEqual([4.8, 0, 0]);
    expect(at(again, 10)[0]).toBeLessThan(4.8);
    // a mover stopped without a `progress`, set off under reduced motion, stands where it stood (its start)
    const parked: IsoRouteProps = { route: loop4, period: 12, status: "idle" };
    expect(point(setRouteStatus(parked, "running", 17.3, reduced))).toEqual([1, 1, 0]);
  });
});
