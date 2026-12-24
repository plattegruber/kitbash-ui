// Every exported iso part, given edge values it must draw and values it cannot draw, for tests/iso-inputs.test.ts.
// The test bundles this file and runs it in a worker it can stop: a part that loops for ever on an input (an Infinity
// size once did) fails the test instead of hanging it.
import { isoArm } from "../../src/core/iso/arm";
import { isoShed, isoTank, isoTower } from "../../src/core/iso/buildings";
import { isoCrane } from "../../src/core/iso/crane";
import { isoCritter } from "../../src/core/iso/iso-critter";
import {
  arrivalOrder,
  factoryFloor,
  placeItems,
  type FactoryFloorProps,
  type FloorStation,
} from "../../src/core/iso/factory-floor";
import { isoLane, type IsoLaneProps } from "../../src/core/iso/lane";
import { isoMast } from "../../src/core/iso/mast";
import {
  drawBeacon,
  drawBox,
  drawPlane,
  drawPolygon,
  isoAgent,
  isoBeacon,
  isoBox,
  isoConveyor,
  isoCrate,
  isoFloor,
  isoLabel,
  isoPipe,
  isoStack,
  isoZone,
  labelWidth,
} from "../../src/core/iso/parts";
import { project, type Vec3 } from "../../src/core/iso/projection";
import { isoRack } from "../../src/core/iso/rack";
import { routeMotion, setRouteStatus } from "../../src/core/iso/route";
import { isoRover } from "../../src/core/iso/rover";
import {
  drawOrder,
  isoGroup,
  isoScene,
  relate,
  type IsoChild,
  type IsoPart,
  type IsoSceneProps,
} from "../../src/core/iso/scene";
import { isoStation, type IsoStationProps } from "../../src/core/iso/station";
import { toHtml } from "../../src/core/vnode";

/** What a case makes: parts for a scene of its own, or a whole scene's props (factoryFloor, isoScene). */
type Made = IsoChild | { scene: IsoSceneProps };

export interface InputCase {
  /** The exported function the case calls, as its errors name it. */
  part: string;
  /** What is given: the prop and the value. */
  name: string;
  make: () => Made;
  /** For a value the part cannot draw: the prop its error must name (in backticks, after the part's name). */
  prop?: string;
}

export interface InputResult {
  part: string;
  name: string;
  prop?: string;
  /** The error thrown, if any. */
  error?: string;
  /** For a drawing: a stretch of its markup holding NaN or Infinity, if any. */
  bad?: string;
  /** For a drawing: a box of a part that lies outside the viewBox, if any. */
  outside?: string;
  /** How long it took, in ms. */
  ms: number;
}

const N = NaN,
  I = Infinity;
// `as never` gives a part what its types forbid: what a JavaScript caller, or server data cast past the type, gives it
const any = <T>(v: unknown) => v as T;

const cases: InputCase[] = [];
/** A value the part must draw. */
const ok = (part: string, name: string, make: () => Made) => cases.push({ part, name, make });
/** A value the part cannot draw: it must throw an error naming `part` and `prop`. */
const no = (part: string, prop: string, name: string, make: () => Made) => cases.push({ part, name, make, prop });
/** Points a part fills in itself where null, as where not given (an arm's `pick`). */
const OPTIONAL_POINTS = ["pick", "place"];
/**
 * Points it cannot stand at: not a number, past the edge of the world, too short, none (null), a number missing (a hole,
 * which `every` would skip).
 */
const BAD_POINTS: unknown[] = [[N, 0, 0], [0, I, 0], [0, 0, -I], [1, 2], "0,0,0", null, [, 1, 0]];
const badPoint = (part: string, make: (at: never) => Made, prop = "at") =>
  BAD_POINTS.filter((v) => v !== null || !OPTIONAL_POINTS.includes(prop)).forEach((v) =>
    no(part, prop, `${prop} ${JSON.stringify(v) ?? v}`, () => make(v as never)),
  );
/** Numbers it cannot draw with: not a number, infinite, and (with `negative`) less than 0. */
const badNumber = (part: string, prop: string, make: (v: never) => Made, more: number[] = []) =>
  [N, I, -I, ...more].forEach((v) => no(part, prop, `${prop} ${v}`, () => make(v as never)));
const words = ["ok", "success", "error", "", "Running"];

/* ── isoBox, isoFloor, isoZone, isoCrate, isoStack ─────────────────────────── */

ok("isoBox", "size 0", () => isoBox({ size: [0, 0, 0] }));
ok("isoBox", "far away and large", () => isoBox({ at: [40, -12, 3], size: [20, 1, 6] }));
badPoint("isoBox", (at) => isoBox({ at, size: [1, 1, 1] }));
for (const v of [N, I, -1]) no("isoBox", "size", `size ${v}`, () => isoBox({ size: [1, v, 1] }));
no("isoBox", "size", "size missing", () => isoBox(any({})));
no("isoBox", "size", "size with a hole", () => isoBox({ size: any([1, , 1]) }));
no("isoBox", "tone", "tone blue", () => isoBox({ size: [1, 1, 1], tone: any("blue") }));
no("isoBox", "right", "right grid", () => isoBox({ size: [1, 1, 1], right: any("grid") }));

ok("isoFloor", "size 1", () => isoFloor({ size: [1, 1] }));
ok("isoFloor", "dots, no slab", () => isoFloor({ size: [3, 2], grid: "dots", thickness: 0 }));
ok("isoFloor", "long, titled", () => isoFloor({ size: [40, 2], grid: "none", title: "A very long floor title" }));
badPoint("isoFloor", (at) => isoFloor({ at, size: [4, 4] }));
for (const v of [N, I, -I, -4]) no("isoFloor", "size", `size ${v}`, () => isoFloor({ size: [v, 4] }));
no("isoFloor", "size", "size missing", () => isoFloor(any({})));
badNumber("isoFloor", "thickness", (thickness) => isoFloor({ size: [4, 4], thickness }), [-0.1]);
no("isoFloor", "grid", "grid lines", () => isoFloor({ size: [4, 4], grid: any("lines") }));
no("isoFloor", "title", "title a number", () => isoFloor({ size: [4, 4], title: any(3) }));

ok("isoZone", "small, every fill", () =>
  (["dots", "hatch", "cross"] as const).map((fill, i) => isoZone({ at: [i, 0, 0], size: [0.05, 0.05], fill })),
);
badPoint("isoZone", (at) => isoZone({ at, size: [2, 2] }));
for (const v of [N, I, 0, -1]) no("isoZone", "size", `size ${v}`, () => isoZone({ size: [2, v] }));
no("isoZone", "fill", "fill grid", () => isoZone({ size: [2, 2], fill: any("grid") }));
no("isoZone", "tone", "tone blue", () => isoZone({ size: [2, 2], tone: any("blue") }));
no("isoZone", "title", "title a number", () => isoZone({ size: [2, 2], title: any(3) }));

ok("isoCrate", "tiny, every tone", () =>
  (["neutral", "signal", "info", "ok", "warn", "fail"] as const).map((tone, i) =>
    isoCrate({ at: [i, 0, 0], size: 0.01, tone }),
  ),
);
badPoint("isoCrate", (at) => isoCrate({ at }));
for (const v of [N, I, 0, -1]) no("isoCrate", "size", `size ${v}`, () => isoCrate({ size: v }));
no("isoCrate", "tone", "tone blue", () => isoCrate({ tone: any("blue") }));
no("isoCrate", "fill", "fill grid", () => isoCrate({ fill: any("grid") }));

for (const count of [0, -3, 1, 13, 500]) ok("isoStack", `count ${count}`, () => isoStack({ count }));
ok("isoStack", "max 0", () => isoStack({ count: 6, max: 0 }));
ok("isoStack", "max Infinity", () => isoStack({ count: 9, max: I }));
// a count it was always safe with: one that is not a number draws none, an Infinity draws `max` and says there is more
for (const count of [N, I, -I]) ok("isoStack", `count ${count}`, () => isoStack({ count }));
ok("isoStack", "count missing", () => isoStack(any({})));
for (const v of [N, -1]) ok("isoStack", `max ${v}`, () => isoStack({ count: 3, max: v }));
badPoint("isoStack", (at) => isoStack({ at, count: 3 }));
no("isoStack", "count", "count and max Infinity", () => isoStack({ count: I, max: I }));
no("isoStack", "tone", "tone blue", () => isoStack({ count: 3, tone: any("blue") }));

/* ── isoConveyor ───────────────────────────────────────────────────────────── */

ok("isoConveyor", "short, empty", () => isoConveyor({ length: 0.01, items: 0 }));
ok("isoConveyor", "more items than fit", () => isoConveyor({ length: 3, items: 100, period: 0.01 }));
ok("isoConveyor", "flat, along y, reversed, stopped", () =>
  isoConveyor({ length: 3, axis: "y", reverse: true, height: 0, status: "blocked" }),
);
ok("isoConveyor", "lifted", () => isoConveyor({ at: [0, 0, 1.2], length: 5 }));
ok("isoConveyor", "a path", () =>
  isoConveyor({
    points: [
      [0, 0.5, 0],
      [3, 0.5, 0],
      [3, 3, 0],
    ],
  }),
);
badPoint("isoConveyor", (at) => isoConveyor({ at, length: 3 }));
badNumber("isoConveyor", "length", (length) => isoConveyor({ length }), [0, -1]);
no("isoConveyor", "length", "length missing", () => isoConveyor(any({})));
badNumber("isoConveyor", "width", (width) => isoConveyor({ length: 3, width }), [0, -0.6]);
badNumber("isoConveyor", "height", (height) => isoConveyor({ length: 3, height }), [-0.4]);
badNumber("isoConveyor", "period", (period) => isoConveyor({ length: 3, period }), [0]);
// a count of crates that is not a number carries none, as one under 1 does
ok("isoConveyor", "items NaN", () => isoConveyor({ length: 3, items: N }));
no("isoConveyor", "status", "status moving", () => isoConveyor({ length: 3, status: any("moving") }));
no("isoConveyor", "axis", "axis z", () => isoConveyor({ length: 3, axis: any<"x">("z") }));
no("isoConveyor", "tone", "tone blue", () => isoConveyor({ length: 3, tone: any("blue") }));
no("isoConveyor", "crateFill", "crateFill grid", () => isoConveyor({ length: 3, crateFill: any("grid") }));
no("isoConveyor", "points[1]", "points NaN", () =>
  isoConveyor({
    points: [
      [0, 0, 0],
      [N, 0, 0],
    ],
  }),
);
no("isoConveyor", "width", "path width NaN", () =>
  isoConveyor({
    points: [
      [0, 0, 0],
      [3, 0, 0],
    ],
    width: N,
  }),
);

/* ── isoBeacon, isoLabel, isoPipe, isoAgent ────────────────────────────────── */

ok("isoBeacon", "no pole, every status", () =>
  (["idle", "queued", "running", "blocked", "failed", "done"] as const).map((status, i) =>
    isoBeacon({ at: [i, 0, 0], status, height: 0 }),
  ),
);
badPoint("isoBeacon", (at) => isoBeacon({ at, status: "running" }));
badNumber("isoBeacon", "height", (height) => isoBeacon({ at: [0, 0, 0], status: "running", height }), [-1]);
for (const w of words) no("isoBeacon", "status", `status ${w}`, () => isoBeacon({ at: [0, 0, 0], status: any(w) }));

ok("isoLabel", "no pole, every status, left", () =>
  (["idle", "queued", "running", "blocked", "failed", "done"] as const).map((status, i) =>
    isoLabel({ at: [i * 2, 0, 0], title: "Stage", detail: "4m 12s", status, rise: 0, side: "left" }),
  ),
);
ok("isoLabel", "empty title, long detail, selected", () =>
  isoLabel({ at: [1, 1, 0], title: "", detail: "a long detail line, on and on", select: "a", selected: true }),
);
ok("isoLabel", "empty title, not to press, or named by its status", () => [
  isoLabel({ at: [1, 1, 0], title: "" }),
  isoLabel({ at: [3, 1, 0], title: "", status: "running", select: "b" }),
]);
// a label to press is a button: with no words at all, it would have no name
for (const [name, title, detail] of [
  ["title empty, to press", "", undefined],
  ["title blank, detail blank, to press", "  ", " "],
] as const)
  no("isoLabel", "title", name, () => isoLabel({ at: [1, 1, 0], title, detail, select: "a" }));
badPoint("isoLabel", (at) => isoLabel({ at, title: "x" }));
no("isoLabel", "at", "at missing", () => isoLabel(any({ title: "x" })));
no("isoLabel", "title", "title missing", () => isoLabel(any({ at: [0, 0, 0] })));
badNumber("isoLabel", "rise", (rise) => isoLabel({ at: [0, 0, 0], title: "x", rise }));
ok("isoLabel", "stepped either way, on a pole shorter than the step", () => [
  isoLabel({ at: [0, 0, 0], title: "x", step: -6 }),
  isoLabel({ at: [2, 0, 0], title: "x", step: 30, side: "left", rise: 3, select: "b" }),
]);
badNumber("isoLabel", "step", (step) => isoLabel({ at: [0, 0, 0], title: "x", step }));
no("isoLabel", "status", "status ok (a tone)", () => isoLabel({ at: [1, 1, 0], title: "x", status: any("ok") }));
no("isoLabel", "side", "side up", () => isoLabel({ at: [1, 1, 0], title: "x", side: any("up") }));
ok("isoLabel", "details: room kept for words it does not show, none of them", () => [
  isoLabel({ at: [0, 0, 0], title: "x", detail: "4%", details: ["100%", "", "全角の詳細"] }),
  isoLabel({ at: [2, 0, 0], title: "x", details: [] }),
]);
no("isoLabel", "details", "details a string", () => isoLabel({ at: [0, 0, 0], title: "x", details: any("100%") }));
no("isoLabel", "details[1]", "details with a number", () =>
  isoLabel({ at: [0, 0, 0], title: "x", details: any(["4%", 100]) }),
);
no("isoLabel", "details[0]", "details with a hole", () =>
  isoLabel({ at: [0, 0, 0], title: "x", details: any([, "4%"]) }),
);
no("isoTank", "label.details[0]", "label.details with null", () =>
  isoTank({ label: { title: "x", details: any([null]) } }),
);
no("isoLabel", "detail", "detail a number", () => isoLabel({ at: [1, 1, 0], title: "x", detail: any(3) }));

ok("isoPipe", "two points, and overhead", () => [
  isoPipe({
    points: [
      [0, 0, 0],
      [3, 0, 0],
    ],
  }),
  isoPipe({
    points: [
      [0, 2, 1],
      [4, 2, 1],
      [4, 5, 1],
    ],
    flow: true,
  }),
]);
no("isoPipe", "points", "points NaN", () =>
  isoPipe({
    points: [
      [0, 0, 0],
      [N, 0, 0],
    ],
  }),
);
no("isoPipe", "points", "a point null", () => isoPipe({ points: any([[0, 0, 0], null]) }));
no("isoPipe", "points", "a point a hole", () => isoPipe({ points: any([, [1, 0, 0], [2, 0, 0]]) }));
no("isoConveyor", "points[1]", "a point null", () => isoConveyor({ points: any([[0, 0, 0], null]) }));
no("isoPipe", "tone", "tone blue", () =>
  isoPipe({
    points: [
      [0, 0, 0],
      [1, 0, 0],
    ],
    tone: any("blue"),
  }),
);

ok("isoAgent", "standing, every status", () =>
  (["idle", "queued", "running", "blocked", "failed", "done"] as const).map((status, i) =>
    isoAgent({ at: [i, 0, 0], status }),
  ),
);
ok("isoAgent", "a route of one waypoint", () => isoAgent({ route: [[1, 1, 0]] }));
badPoint("isoAgent", (at) => isoAgent({ at }));
no("isoAgent", "status", "status walking", () => isoAgent({ status: any("walking") }));
no("isoAgent", "status", "status walking, on a route", () =>
  isoAgent({
    status: any("walking"),
    route: [
      [0, 0, 0],
      [2, 0, 0],
    ],
  }),
);
no("isoAgent", "route", "route NaN", () => isoAgent({ route: [[0, N, 0]] }));
no("isoAgent", "route", "route with a null waypoint", () => isoAgent({ route: any([[0, 0, 0], null]) }));
no("isoAgent", "route", "route a string", () => isoAgent({ route: any("a") }));

/* ── isoCritter ────────────────────────────────────────────────────────────── */

ok("isoCritter", "every status, every kind", () =>
  (["idle", "queued", "running", "blocked", "failed", "done"] as const).map((status, i) =>
    isoCritter({ at: [i, 0, 0], name: `worker-${i}`, status, kind: (["agent", "human", "runner"] as const)[i % 3] }),
  ),
);
ok("isoCritter", "tiny and huge", () => [
  isoCritter({ name: "a", size: 0.01 }),
  isoCritter({ at: [2, 0, 0], name: "b", size: 40 }),
]);
ok("isoCritter", "no name to seed it, a pose the kit does not know, pressable", () =>
  isoCritter({ name: "", pose: "juggling", select: "worker", still: true }),
);
badPoint("isoCritter", (at) => isoCritter({ at, name: "a" }));
badNumber("isoCritter", "size", (size) => isoCritter({ name: "a", size }), [0, -1]);
no("isoCritter", "name", "name missing", () => isoCritter(any({})));
no("isoCritter", "name", "name a number", () => isoCritter({ name: any(7) }));
no("isoCritter", "status", "status working", () => isoCritter({ name: "a", status: any("working") }));
no("isoCritter", "select", "select a number", () => isoCritter({ name: "a", select: any(3) }));

/* ── isoStation ────────────────────────────────────────────────────────────── */

const MIN: Record<NonNullable<IsoStationProps["variant"]>, Vec3> = {
  machine: [0.6, 0.6, 0.1],
  press: [0.8, 0.7, 0.1],
  scanner: [0.6, 0.75, 0.9],
  arm: [0.8, 0.8, 0.1],
  dock: [0.4, 0.4, 0.1],
  gate: [0.8, 1.3, 0.9],
};
for (const variant of Object.keys(MIN) as (keyof typeof MIN)[]) {
  ok("isoStation", `${variant} at its smallest, running`, () =>
    isoStation({ variant, size: MIN[variant], status: "running", code: "A-01", load: 0.5 }),
  );
  ok("isoStation", `${variant} large, idle, labelled`, () =>
    isoStation({ variant, size: [6, 4, 2], label: { title: "Stage", select: "s" } }),
  );
  badPoint("isoStation", (at) => isoStation({ variant, at }));
  for (const v of [N, I, -I, 0.05])
    no("isoStation", "size", `${variant} size ${v}`, () => isoStation({ variant, size: [2, 2, v] }));
  no("isoStation", "size", `${variant} size [Infinity, 2, 1.3]`, () => isoStation({ variant, size: [I, 2, 1.3] }));
  no("isoStation", "size", `${variant} size with a hole`, () => isoStation({ variant, size: any([2, , 1.3]) }));
  no("isoStation", "status", `${variant} status success`, () => isoStation({ variant, status: any("success") }));
}
for (const load of [N, -1, 2]) ok("isoStation", `load ${load}`, () => isoStation({ load, status: "running" }));
no("isoStation", "variant", "variant robot", () => isoStation({ variant: any("robot") }));
no("isoStation", "label.status", "label status ok", () => isoStation({ label: { title: "x", status: any("ok") } }));

/* ── isoLane ───────────────────────────────────────────────────────────────── */

const lane = (props: Partial<IsoLaneProps> = {}) =>
  isoLane({ at: [0, 0, 0], size: [2, 1], crates: [{ id: "a", at: [0.4, 0.3, 0] }], ...props });
ok("isoLane", "no crates", () => lane({ crates: [] }));
ok("isoLane", "a pile, a hidden crate, every status", () =>
  lane({
    selectable: true,
    crates: [
      { id: "a", at: [0.1, 0.3, 0], more: 4, moreSide: "left", status: "running", selected: true },
      { id: "b", at: [0.1, 0.3, 0], hidden: true },
      ...(["idle", "queued", "blocked", "failed", "done"] as const).map((status, i) => ({
        id: status,
        at: [0.5 + i * 0.3, 0.3, 0] as Vec3,
        status,
        highlight: i === 0,
      })),
    ],
  }),
);
badPoint("isoLane", (at) => lane({ at }));
for (const v of [N, I, -2, 0]) no("isoLane", "size", `size ${v}`, () => lane({ size: [v, 1] }));
badNumber("isoLane", "height", (height) => lane({ height }), [-1]);
no("isoLane", "crates", "crates missing", () => isoLane(any({ at: [0, 0, 0], size: [1, 1] })));
badPoint("isoLane", (at) => lane({ crates: [{ id: "a", at }] }), "crates[0].at");
no("isoLane", "crates[0].status", "crate status error", () =>
  lane({ crates: [{ id: "a", at: [0, 0, 0], status: any("error") }] }),
);
no("isoLane", "crates[0].more", "crate more Infinity", () => lane({ crates: [{ id: "a", at: [0, 0, 0], more: I }] }));
no("isoLane", "crates[1]", "a crate null", () => lane({ crates: any([{ id: "a", at: [0, 0, 0] }, null]) }));
ok("isoLane", "a crate's place, and its place null, as if not given", () =>
  lane({
    crates: [
      { id: "a", at: [0.4, 0.3, 0], place: "build 0" },
      { id: "b", at: [0.8, 0.3, 0], place: any(null) },
    ],
  }),
);
for (const place of [{}, N, 3])
  no("isoLane", "crates[0].place", `crate place ${String(place)}`, () =>
    lane({ crates: [{ id: "a", at: [0.4, 0.3, 0], place: any(place) }] }),
  );
ok("isoLane", "a crate's cross null, as if not given", () =>
  lane({ crates: [{ id: "a", at: [0.4, 0.3, 0], cross: any(null) }] }),
);
for (const x of [N, I])
  no("isoLane", "crates[0].cross.x", `crate cross.x ${x}`, () =>
    lane({ crates: [{ id: "a", at: [0.4, 0.3, 0], cross: { x, past: true } }] }),
  );

/* ── isoCrane, isoArm, isoRover ────────────────────────────────────────────── */

ok("isoCrane", "smallest, loaded, every progress", () =>
  [-1, 0, 0.5, 1, 2, N].map((progress, i) =>
    isoCrane({ at: [0, i * 2, 0], span: 1.06, width: 0.5, height: 1.55, progress, carrying: "info" }),
  ),
);
ok("isoCrane", "along y, running", () => isoCrane({ span: 4, axis: "y", status: "running" }));
badPoint("isoCrane", (at) => isoCrane({ at, span: 3 }));
badNumber("isoCrane", "span", (span) => isoCrane({ span }), [1]);
badNumber("isoCrane", "width", (width) => isoCrane({ span: 3, width }), [0, -1]);
no("isoCrane", "status", "status moving", () => isoCrane({ span: 3, status: any("moving") }));
no("isoCrane", "carrying", "carrying blue", () => isoCrane({ span: 3, carrying: any("blue") }));
no("isoCrane", "axis", "axis z", () => isoCrane({ span: 3, axis: any("z") }));

ok("isoArm", "every status, far pick and place", () =>
  (["idle", "queued", "running", "blocked", "failed", "done"] as const).map((status, i) =>
    isoArm({ at: [i * 3, 0, 0], status, pick: [i * 3 - 4, 0, 0], place: [i * 3 + 4, 0.3, 0.4], delay: -5 }),
  ),
);
badPoint("isoArm", (at) => isoArm({ at }));
badPoint("isoArm", (pick) => isoArm({ pick }), "pick");
ok("isoArm", "pick and place null, as if not given", () => isoArm({ pick: any(null), place: any(null) }));
no("isoArm", "status", "status moving", () => isoArm({ status: any("moving") }));
no("isoArm", "carrying", "carrying blue", () => isoArm({ carrying: any("blue") }));

const route: [Vec3, Vec3] = [
  [0, 0, 0],
  [3, 0, 0],
];
ok("isoRover", "parked, a cart and a drone, every tone", () =>
  (["neutral", "signal", "info", "ok", "warn", "fail"] as const).map((carrying, i) =>
    isoRover({ route: [[i, 0, 0]], variant: i % 2 ? "drone" : "cart", carrying, delay: I, progress: N }),
  ),
);
ok("isoRover", "every loop, stopped and running", () =>
  (["circuit", "shuttle", "once"] as const).flatMap((loop, i) =>
    (["running", "idle"] as const).map((status, j) =>
      isoRover({
        route: [
          [0, i * 2 + j, 0],
          [3, i * 2 + j, 0],
        ],
        loop,
        status,
      }),
    ),
  ),
);
no("isoRover", "status", "status moving", () => isoRover({ route, status: any("moving") }));
no("isoRover", "variant", "variant truck", () => isoRover({ route, variant: any("truck") }));
no("isoRover", "carrying", "carrying blue", () => isoRover({ route, carrying: any("blue") }));
no("isoRover", "loop", "loop pingpong", () => isoRover({ route, loop: any("pingpong") }));
no("isoRover", "route", "route NaN", () => isoRover({ route: [[0, N, 0]] }));
no("isoRover", "route", "route with a null waypoint", () => isoRover({ route: any([[0, 0, 0], null]) }));
no("isoRover", "period", "period Infinity", () => isoRover({ route, period: I }));
// held: an object, compared by identity; null as not given
ok("isoRover", "held by an object, stopped and running; held null, as if not given", () =>
  (["idle", "running"] as const).flatMap((status) => [
    isoRover({ route, status }, { held: route }),
    isoRover({ route, status }, { held: any(null) }),
  ]),
);
for (const held of [N, 0, "line", true])
  no("isoRover", "held", `held ${String(held)}`, () => isoRover({ route, status: "idle" }, { held: any(held) }));
// a status from another vocabulary is named where the rover is held too (it was looked up first: a TypeError)
no("isoRover", "status", "status moving, held", () => isoRover({ route, status: any("moving") }, { held: {} }));
no("myPart", "held", "routeMotion held NaN", () => (routeMotion({ route }, "myPart", { held: any(N) }), []));

/* ── isoRack, isoShed, isoTank, isoTower, isoMast ──────────────────────────── */

for (const count of [0, 1, 100, N, I]) ok("isoRack", `count ${count}`, () => isoRack({ count, status: "running" }));
ok("isoRack", "one bay, one level, along y, a stacker", () =>
  isoRack({ count: 1, bays: 1, levels: 1, axis: "y", stacker: true, status: "running", label: { title: "Store" } }),
);
ok("isoRack", "bays and levels not a number", () => isoRack({ count: 2, bays: N, levels: I }));
badPoint("isoRack", (at) => isoRack({ at, count: 2 }));
no("isoRack", "bays", "bays 0", () => isoRack({ count: 2, bays: 0 }));
no("isoRack", "tone", "tone blue", () => isoRack({ count: 2, tone: any("blue") }));
no("isoRack", "status", "status full", () => isoRack({ count: 2, status: any("full") }));
no("isoRack", "axis", "axis z", () => isoRack({ count: 2, axis: any("z") }));

ok("isoShed", "smallest, flat roof, running", () =>
  isoShed({ size: [0.8, 0.8, 0.4], roof: "flat", status: "running", code: "H-1" }),
);
ok("isoShed", "bays not a number", () => isoShed({ bays: N }));
badPoint("isoShed", (at) => isoShed({ at }));
no("isoShed", "size", "size Infinity", () => isoShed({ size: [I, 2, 1] }));
no("isoShed", "size", "size null", () => isoShed({ size: any(null) }));
no("isoShed", "status", "status busy", () => isoShed({ status: any("busy") }));
no("isoShed", "roof", "roof dome", () => isoShed({ roof: any("dome") }));

for (const level of [-1, 0, 1, 2, N]) ok("isoTank", `level ${level}`, () => isoTank({ level, status: "running" }));
ok("isoTank", "tiny", () => isoTank({ radius: 0.01, height: 0.01 }));
badPoint("isoTank", (at) => isoTank({ at }));
no("isoTank", "radius", "radius Infinity", () => isoTank({ radius: I }));
no("isoTank", "status", "status empty", () => isoTank({ status: any("empty") }));

for (const floors of [0, 1, 40, N])
  ok("isoTower", `floors ${floors}`, () => isoTower({ floors, load: 1, status: "running" }));
badPoint("isoTower", (at) => isoTower({ at }));
no("isoTower", "size", "size NaN", () => isoTower({ size: [1, 1, N] }));
no("isoTower", "size", "size null", () => isoTower({ size: any(null) }));
no("isoTower", "status", "status lit", () => isoTower({ status: any("lit") }));

ok("isoMast", "lowest, facing y, every traffic", () =>
  [-1, 0, 0.5, 1, N].map((traffic, i) =>
    isoMast({ at: [i * 2, 0, 0], height: 1.5, facing: "y", traffic, status: "running" }),
  ),
);
badPoint("isoMast", (at) => isoMast({ at }));
no("isoMast", "height", "height Infinity", () => isoMast({ height: I }));
no("isoMast", "status", "status live", () => isoMast({ status: any("live") }));
no("isoMast", "facing", "facing z", () => isoMast({ facing: any("z") }));

/* ── isoGroup, isoScene ────────────────────────────────────────────────────── */

ok("isoGroup", "empty", () => isoGroup({}, []));
ok("isoGroup", "nested, sized", () =>
  isoGroup({ at: [2, 2, 0], size: [2, 2], height: 1 }, [isoGroup({ at: [1, 0, 0] }, [isoBox({ size: [1, 1, 1] })])]),
);
badPoint("isoGroup", (at) => isoGroup({ at }, [isoBox({ size: [1, 1, 1] })]));
no("isoGroup", "size", "size NaN", () => isoGroup({ size: [N, 1] }, [isoBox({ size: [1, 1, 1] })]));
no("isoGroup", "height", "height Infinity", () => isoGroup({ height: I }, [isoBox({ size: [1, 1, 1] })]));
// one part given where a list goes, or none: `parts` is a list (a bare TypeError, once)
no("isoGroup", "parts", "parts one part", () => isoGroup({}, any(isoBox({ size: [1, 1, 1] }))));
no("isoGroup", "parts", "parts missing", () => isoGroup({}, any(undefined)));

const box = () => [isoBox({ size: [1, 1, 1] })];
ok("isoScene", "extent 0, no parts", () => ({ scene: { extent: [0, 0, 0], label: "t", parts: [] } }));
for (const unit of [1, 200])
  ok("isoScene", `unit ${unit}`, () => ({ scene: { extent: [2, 2, 1], unit, label: "t", parts: box() } }));
ok("isoScene", "padding 0", () => ({ scene: { extent: [2, 2, 1], padding: 0, label: "t", parts: box() } }));
for (const v of [N, I, -1])
  no("isoScene", "extent", `extent ${v}`, () => ({ scene: { extent: [v, 2, 2], label: "t", parts: box() } }));
no("isoScene", "extent", "extent missing", () => ({ scene: any({ label: "t", parts: box() }) }));
badNumber("isoScene", "unit", (unit) => ({ scene: { extent: [2, 2, 1], unit, label: "t", parts: box() } }), [0, -24]);
badNumber("isoScene", "padding", (padding) => ({ scene: { extent: [2, 2, 1], padding, label: "t", parts: box() } }));
// the scene's accessible name: an empty one, or none, would leave the drawing a nameless image
for (const [name, label] of [
  ["label empty", ""],
  ["label blank", "  "],
  ["label missing", undefined],
  ["label a number", 5],
] as const)
  no("isoScene", "label", name, () => ({ scene: { extent: [2, 2, 1], label: any(label), parts: box() } }));

/* ── factoryFloor ──────────────────────────────────────────────────────────── */

const STAGES: FloorStation[] = [
  { id: "in", label: "Intake", status: "done", variant: "dock" },
  { id: "build", label: "Build", status: "running", variant: "press", load: 0.7, agents: 2 },
  { id: "test", label: "Test", status: "queued", variant: "scanner", queue: 3 },
  { id: "arm", label: "Fix", status: "running", variant: "arm" },
  { id: "review", label: "Review", status: "blocked", variant: "gate" },
  { id: "ship", label: "Ship", status: "idle", variant: "machine" },
];
const floor = (props: Partial<FactoryFloorProps> = {}) => ({
  scene: factoryFloor({ stations: STAGES.slice(0, 3), ...props }),
});
ok("factoryFloor", "no stations", () => floor({ stations: [] }));
ok("factoryFloor", "one station, an item at an unknown one", () =>
  floor({ stations: STAGES.slice(0, 1), items: [{ id: "a", at: "nowhere" }] }),
);
ok("factoryFloor", "a U of every variant, items, rework, rovers, small unit", () =>
  floor({
    stations: STAGES,
    items: STAGES.map((s, i) => ({ id: `job-${i}`, at: s.id, status: "running" })),
    rework: { from: "review", to: "build", active: true },
    rovers: 3,
    unit: 8,
    selectable: true,
    selected: "build",
    title: "Line",
  }),
);
ok("factoryFloor", "queue 0, rovers NaN, agents NaN", () =>
  floor({ stations: [{ ...STAGES[1], queue: 0, agents: N }], rovers: N }),
);
no("factoryFloor", "stations", "stations missing", () => ({ scene: factoryFloor(any({})) }));
for (const unit of [0, -32, N, I]) no("factoryFloor", "unit", `unit ${unit}`, () => floor({ unit }));
no("factoryFloor", "layout", "layout ring", () => floor({ layout: any("ring") }));
no("factoryFloor", "stations[1].status", "station status success", () =>
  floor({ stations: [STAGES[0], { ...STAGES[1], status: any("success") }] }),
);
no("factoryFloor", "stations[0].variant", "station variant robot", () =>
  floor({ stations: [{ ...STAGES[0], variant: any("robot") }] }),
);
for (const queue of [N, I, -1])
  no("factoryFloor", "stations[0].queue", `station queue ${queue}`, () =>
    floor({ stations: [{ ...STAGES[1], queue }] }),
  );
no("factoryFloor", "items[0].status", "item status error", () =>
  floor({ items: [{ id: "a", at: "build", status: any("error") }] }),
);
no("factoryFloor", "items", "items not a list", () => floor({ items: any("a") }));
no("factoryFloor", "items[0]", "an item null", () => floor({ items: any([null]) }));
no("factoryFloor", "items[0].id", "an item without an id", () => floor({ items: any([{ at: "in" }]) }));
no("factoryFloor", "stations[1]", "a station null", () => floor({ stations: any([STAGES[0], null]) }));
no("factoryFloor", "stations[0].detail", "a station detail a number", () =>
  floor({ stations: [{ ...STAGES[0], detail: any(3) }] }),
);
no("factoryFloor", "title", "title a number", () => floor({ title: any(3) }));
no("factoryFloor", "label", "label a number", () => floor({ label: any(5) }));
ok("factoryFloor", "label blank: the floor names itself", () => floor({ label: "  " }));
no("factoryFloor", "stations[2].id", "two stations with one id", () =>
  floor({ stations: [STAGES[0], STAGES[1], { ...STAGES[2], id: "build" }] }),
);

/* ── The drawing helpers, in a part of one's own; a route, followed ───────────────────────────────────────────── */

// drawBox, drawPlane, drawPolygon and drawBeacon draw inside a part's `render`, from values the part has checked (the
// built-in parts call them thousands of times a scene): they are given only edge values here.
const own = (render: IsoPart["render"]): IsoPart => ({ at: [0, 0, 0], footprint: [2, 2], height: 1, layer: 0, render });
ok("drawBox", "a box of no height, every face", () =>
  own((ctx) => drawBox(ctx, { size: [2, 2, 0], top: "dots", left: "cross", right: "solid", tone: "warn" })),
);
ok("drawPlane", "every plane, no outline", () =>
  (["top", "left", "right"] as const).map((plane) =>
    own((ctx) => drawPlane(ctx, { plane, at: [0, 2, 1], size: [2, 1], fill: "tint", tone: "ok", outline: false })),
  ),
);
ok("drawPolygon", "a slope", () =>
  own((ctx) =>
    drawPolygon(ctx, {
      points: [
        [0, 0, 0],
        [2, 0, 1],
        [2, 2, 1],
      ],
      fill: "hatch",
      tone: "signal",
    }),
  ),
);
ok("drawBeacon", "every status", () =>
  (["idle", "queued", "running", "blocked", "failed", "done"] as const).map((status, i) =>
    own((ctx) => drawBeacon({ ...ctx, offset: [i, 0, 0] }, { at: [0, 0, 0], status, height: 0 })),
  ),
);

ok("routeMotion", "a route of one waypoint, and a shuttle", () => {
  routeMotion({ route: [[1, 1, 0]] }, "myPart");
  routeMotion({ route, loop: "shuttle", status: "idle", delay: N, progress: I }, "myPart");
  return [];
});
// it names the part that asked, as isoRover and isoAgent do
no("myPart", "route", "routeMotion route NaN", () => (routeMotion({ route: [[N, 0, 0]] }, "myPart"), []));
no(
  "myPart",
  "status",
  "routeMotion status moving",
  () => (routeMotion({ route, status: any("moving") }, "myPart"), []),
);
no("myPart", "loop", "routeMotion loop bounce", () => (routeMotion({ route, loop: any("bounce") }, "myPart"), []));
ok("setRouteStatus", "stopped and started, with no route", () => {
  setRouteStatus({ route, status: "running" }, "idle", 12);
  setRouteStatus({}, "running", N);
  return [];
});
no("setRouteStatus", "status", "status moving", () => (setRouteStatus({ route }, any("moving"), 3), []));
no(
  "setRouteStatus",
  "props.status",
  "props status moving",
  () => (setRouteStatus({ route, status: any("moving") }, "idle", 3), []),
);

// what the sort, a label's width and a floor's places are worked out from: edge values
ok("drawOrder", "no parts, and parts that touch", () => {
  drawOrder([]);
  return drawOrder([isoBox({ size: [1, 1, 1] }), isoBox({ at: [1, 0, 0], size: [1, 1, 0] }), false, [null]]);
});
ok("relate", "boxes of no size", () => {
  relate({ min: [0, 0, 0], max: [0, 0, 0] }, { min: [0, 0, 0], max: [0, 0, 0] });
  return [];
});
ok("labelWidth", "nothing, and signs from another font", () => {
  labelWidth("", 11);
  labelWidth("ビルド待ち 🚀", 0);
  return [];
});
ok("arrivalOrder", "no earlier render, no items, new and gone items, shared ids, entries that are not items", () => {
  arrivalOrder([], [{ id: "a", at: "x" }]);
  arrivalOrder([{ id: "a", at: "x" }]);
  arrivalOrder(
    [
      { id: "a", at: "y" },
      { id: "b", at: "x" },
    ],
    [
      { id: "b", at: "x" },
      { id: "c", at: "x" },
    ],
  );
  arrivalOrder(
    [
      { id: "a", at: "x" },
      { id: "a", at: "y" },
    ],
    [{ id: "a", at: "x" }],
  );
  arrivalOrder([any(null), { id: "a", at: "x" }], [{ id: "a", at: "x" }, any(null)]);
  return [];
});
// an entry that is not an item reaches factoryFloor, which names it, however the rows were ordered
no("factoryFloor", "items[0]", "items with a null, after an earlier render", () => ({
  scene: factoryFloor({
    stations: [{ id: "x", label: "X", status: "running" }],
    items: arrivalOrder([any(null)], [{ id: "a", at: "x" }]),
  }),
}));
ok("placeItems", "no stations, and more items than places", () => {
  placeItems([{ id: "a", at: "x" }], []);
  placeItems(
    Array.from({ length: 9 }, (_, i) => ({ id: `${i}`, at: "s" })),
    ["s"],
    "8",
    "7",
    [0],
  );
  return [];
});

/* ── Numbers that are not a size or a place: a share, a delay, a count of whole things ─────────────────────────── */

// A share (0–1) is clamped, and one that is not a number counts as 0; a delay that is not a number is none; a count
// of crates, bays, floors or rings that is not a number draws the default, or none. None of them reaches the markup.
for (const v of [N, I, -I]) {
  ok("isoArm", `delay ${v}`, () => isoArm({ status: "running", delay: v, carrying: "signal" }));
  ok("isoRover", `delay ${v}`, () => isoRover({ route, status: "running", delay: v, progress: v }));
  ok("isoAgent", `delay ${v} on a route`, () => isoAgent({ route, delay: v, progress: v }));
  ok("isoConveyor", `items ${v}`, () => isoConveyor({ length: 3, items: v }));
  ok("isoStation", `load ${v}`, () => isoStation({ load: v, status: "running" }));
  ok("isoTank", `level ${v}`, () => isoTank({ level: v, status: "running" }));
  ok("isoTower", `floors ${v}, load ${v}`, () => isoTower({ floors: v, load: v, status: "running" }));
  ok("isoShed", `bays ${v}`, () => isoShed({ bays: v, status: "running" }));
  ok("isoMast", `traffic ${v}`, () => isoMast({ traffic: v, status: "running" }));
  ok("isoCrane", `progress ${v}`, () => isoCrane({ span: 3, progress: v }));
  ok("factoryFloor", `rovers ${v}, load ${v}, agents ${v}`, () =>
    floor({ stations: [{ ...STAGES[1], load: v, agents: v }], rovers: v }),
  );
}

export { cases };

/* ── Running a case ────────────────────────────────────────────────────────── */

const flat = (parts: IsoChild[]): IsoPart[] =>
  parts.flatMap((p) => (Array.isArray(p) ? flat(p) : p ? [p, ...flat(p.apart ?? [])] : []));

/**
 * Whether the viewBox holds every part: each one's box on screen (its own `screen`, or the corners of its box in the
 * world, a mover's where it stands) inside it, to the 0.1 px the viewBox is written to. Returns the first that is not.
 */
function outside(props: IsoSceneProps, viewBox: string): string | undefined {
  const [x, y, w, h] = viewBox.split(" ").map(Number);
  const unit = props.unit ?? 32;
  const ctx = { unit, pid: "t", offset: [0, 0, 0] as Vec3 };
  for (const p of flat(props.parts)) {
    let box: number[];
    if (p.screen) box = p.screen(ctx);
    else {
      const top = p.height === undefined || !Number.isFinite(p.height) ? 0 : p.height;
      const corners = [0, 1].flatMap((i) =>
        [0, 1].flatMap((j) =>
          [0, 1].map((k) =>
            project([p.at[0] + i * p.footprint[0], p.at[1] + j * p.footprint[1], p.at[2] + k * top], unit),
          ),
        ),
      );
      box = [0, 1, 0, 1].map((c, n) => (n < 2 ? Math.min : Math.max)(...corners.map((q) => q[c])));
    }
    // a group with nothing in it is a box of no size, nowhere
    if (!box.every(Number.isFinite)) continue;
    if (box[0] < x - 0.1 || box[1] < y - 0.1 || box[2] > x + w + 0.1 || box[3] > y + h + 0.1)
      return `${p.key ?? "a part"} at [${p.at.join(", ")}]: [${box.map((n) => n.toFixed(1)).join(", ")}] outside ${viewBox}`;
  }
  return undefined;
}

export function run({ part, name, prop, make }: InputCase): InputResult {
  const result: InputResult = { part, name, prop, ms: 0 };
  const start = performance.now();
  try {
    const made = make();
    const props: IsoSceneProps =
      made && typeof made === "object" && "scene" in made
        ? made.scene
        : { extent: [1, 1, 1], label: "t", parts: [made] };
    const svg = isoScene(props, "s");
    const html = toHtml(svg);
    result.bad = html.match(/.{0,40}(NaN|Infinity).{0,20}/)?.[0];
    result.outside = outside(props, String(svg.attrs.viewBox));
  } catch (e) {
    result.error = e instanceof Error ? `${e.constructor.name}: ${e.message}` : String(e);
  }
  result.ms = performance.now() - start;
  return result;
}
