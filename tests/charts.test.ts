import { describe, expect, it } from "vitest";
import { cycleStrip, cycleStripLabels } from "../src/core/charts/cycle-strip";
import { flowRibbon } from "../src/core/charts/flow-ribbon";
import { quantile, type ChartModel } from "../src/core/charts/kit";
import { loadMatrix } from "../src/core/charts/load-matrix";
import { runTape } from "../src/core/charts/run-tape";
import { sparkline } from "../src/core/charts/sparkline";
import { taskGraph } from "../src/core/charts/task-graph";
import { timeline, type TimelineRow } from "../src/core/charts/timeline";
import { trendChart } from "../src/core/charts/trend-chart";
import { yieldGauge } from "../src/core/charts/yield-gauge";
import { toHtml, type VNode } from "../src/core/vnode";

const envs = [
  { width: 400, pointer: null, id: "c" },
  { width: 400, pointer: { x: 120, y: 20 }, id: "c" },
  { width: 0, pointer: null, id: "c" },
];
type Env = (typeof envs)[number];
/** A formatter that throws on anything but a real number, as `v => v.toFixed(1)` would. */
const strict = (v: number) => {
  if (!Number.isFinite(v)) throw new Error(`formatter got ${v}`);
  return v.toFixed(1);
};
const text = (m: ChartModel) => toHtml(m.svg) + JSON.stringify(m.table ?? "") + JSON.stringify(m.tip ?? "");

// Loading, filtered-to-nothing and one-point states are ordinary. None may throw or draw NaN.
const cases: [string, (e: Env) => ChartModel][] = [
  ["sparkline, no points", (e) => sparkline({ data: [], label: "x", format: strict }, e)],
  ["sparkline, one point", (e) => sparkline({ data: [1], label: "x", format: strict }, e)],
  ["sparkline, a NaN among numbers", (e) => sparkline({ data: [1, NaN, 3], label: "x", format: strict }, e)],
  ["trend, no series", (e) => trendChart({ series: [], xLabels: [], label: "x" }, e)],
  [
    "trend, missing observations and target",
    (e) =>
      trendChart(
        {
          series: [{ id: "a", label: "A", data: [1, NaN, 3, Infinity] }],
          xLabels: ["a", "b", "c", "d"],
          label: "x",
          format: strict,
          target: { value: NaN, label: "goal" },
        },
        e,
      ),
  ],
  [
    "trend, an empty series",
    (e) => trendChart({ series: [{ id: "a", label: "A", data: [] }], xLabels: [], label: "x", format: strict }, e),
  ],
  [
    "trend, empty and populated series",
    (e) =>
      trendChart(
        {
          series: [
            { id: "a", label: "A", data: [] },
            { id: "b", label: "B", data: [1, 2] },
          ],
          xLabels: ["a", "b"],
          label: "x",
          format: strict,
        },
        e,
      ),
  ],
  [
    "trend, one point",
    (e) => trendChart({ series: [{ id: "a", label: "A", data: [3] }], xLabels: ["a"], label: "x", format: strict }, e),
  ],
  [
    "trend, all zeros",
    (e) => trendChart({ series: [{ id: "a", label: "A", data: [0, 0] }], xLabels: ["a", "b"], label: "x" }, e),
  ],
  ["matrix, no rows", (e) => loadMatrix({ rows: [], columns: ["a", "b"], label: "x" }, e)],
  [
    "matrix, missing loads",
    (e) =>
      loadMatrix(
        { rows: [{ id: "r", label: "R", values: [NaN, 1, Infinity] }], columns: ["a", "b", "c"], label: "x" },
        e,
      ),
  ],
  [
    "matrix, no columns",
    (e) => loadMatrix({ rows: [{ id: "r", label: "R", values: [] }], columns: [], label: "x" }, e),
  ],
  ["cycle strip, no values", (e) => cycleStrip({ values: [], label: "x", format: strict }, e)],
  [
    "cycle strip, missing values",
    (e) => cycleStrip({ values: [1, NaN, 3, Infinity], limit: Infinity, label: "x", format: strict }, e),
  ],
  ["cycle strip, one value", (e) => cycleStrip({ values: [5], label: "x", format: strict }, e)],
  ["cycle strip, all zeros", (e) => cycleStrip({ values: [0, 0], label: "x" }, e)],
  ["flow, no stages", (e) => flowRibbon({ stages: [], label: "x" }, e)],
  [
    "flow, missing counts",
    (e) =>
      flowRibbon(
        {
          stages: [
            { id: "a", label: "A", count: 2 },
            { id: "b", label: "B", count: NaN },
            { id: "c", label: "C", count: Infinity },
          ],
          label: "x",
        },
        e,
      ),
  ],
  ["flow, one empty stage", (e) => flowRibbon({ stages: [{ id: "a", label: "A", count: 0 }], label: "x" }, e)],
  [
    "flow, all zeros",
    (e) =>
      flowRibbon(
        {
          stages: [
            { id: "a", label: "A", count: 0 },
            { id: "b", label: "B", count: 0 },
          ],
          label: "x",
        },
        e,
      ),
  ],
  ["run tape, no runs", (e) => runTape({ runs: [], label: "x" }, e)],
  [
    "run tape, missing durations",
    (e) =>
      runTape(
        {
          runs: [
            { id: "1", status: "done", duration: 3 },
            { id: "2", status: "failed", duration: NaN },
            { id: "3", status: "running", duration: Infinity },
          ],
          label: "x",
        },
        e,
      ),
  ],
  ["run tape, zero duration", (e) => runTape({ runs: [{ id: "1", status: "done", duration: 0 }], label: "x" }, e)],
  ["task graph, no nodes", (e) => taskGraph({ nodes: [], label: "x" }, e)],
  [
    "task graph, unknown dependency",
    (e) => taskGraph({ nodes: [{ id: "a", label: "A", status: "done", after: ["zz"] }], label: "x" }, e),
  ],
  [
    "task graph, a cycle",
    (e) =>
      taskGraph(
        {
          nodes: [
            { id: "a", label: "A", status: "done", after: ["b"] },
            { id: "b", label: "B", status: "done", after: ["a"] },
          ],
          label: "x",
        },
        e,
      ),
  ],
  ["timeline, no rows", (e) => timeline({ rows: [], start: 0, end: 10, ticks: [], label: "x" }, e)],
  [
    "timeline, zero-length window",
    (e) =>
      timeline(
        { rows: [{ id: "a", label: "A", start: 1, end: 2, status: "done" }], start: 5, end: 5, ticks: [], label: "x" },
        e,
      ),
  ],
  ["gauge, NaN (0 of 0)", (e) => yieldGauge({ value: NaN, label: "x" }, e)],
  ["gauge, out of range", (e) => yieldGauge({ value: 2, target: -1, label: "x" }, e)],
];

describe("charts with empty and degenerate input", () => {
  for (const [name, draw] of cases)
    it.each(envs)(`${name} (width $width, pointer $pointer)`, (env) => {
      expect(text(draw(env))).not.toMatch(/NaN|undefined|Infinity/);
    });

  it("keeps the time slots and breaks both the line and area at a missing observation", () => {
    const m = trendChart(
      {
        series: [{ id: "a", label: "A", data: [1, 2, NaN, 3, 4] }],
        xLabels: ["a", "b", "c", "d", "e"],
        label: "x",
        format: strict,
      },
      { ...envs[0], pointer: { x: 180, y: 20 } },
    );
    expect(m.table?.rows).toEqual([
      ["a", "1"],
      ["b", "2"],
      ["c", ""],
      ["d", "3"],
      ["e", "4"],
    ]);
    expect(m.tip?.title).toBe("c");
    expect(m.tip?.rows[0].value).toBe("–");
    const paths = m.svg.children.filter((c): c is VNode => typeof c !== "string" && c.tag === "path");
    expect(paths).toHaveLength(2);
    for (const path of paths) expect(String(path.attrs.d).match(/M/g)).toHaveLength(2);
  });
  it("distinguishes missing loads from zero without moving a later cell", () => {
    const m = loadMatrix(
      { rows: [{ id: "r", label: "R", values: [0, NaN, 1] }], columns: ["a", "b", "c"], label: "x" },
      { ...envs[0], pointer: { x: 200, y: 10 } },
    );
    expect(m.table?.rows[0]).toEqual(["R", "0%", "–", "100%"]);
    expect(m.tip?.rows[0].value).toBe("–");
  });
  it("counts only measured cycle times", () => {
    const m = cycleStrip({ values: [1, NaN, 3, Infinity], label: "x", format: strict }, envs[0]);
    expect(m.table?.rows[0]).toEqual(["Count", "2"]);
    expect(m.table?.rows[1]).toEqual(["Median", "2.0"]);
  });
  it("an empty chart says so, to sighted readers and in its accessible name", () => {
    const m = trendChart({ series: [], xLabels: [], label: "Shipped per hour" }, envs[0]);
    expect(m.svg.attrs["aria-label"]).toBe("Shipped per hour: no data yet");
    expect(toHtml(m.svg)).toContain("No data yet");
    expect(m.table).toEqual({ caption: "Shipped per hour", rows: [] });
  });
  it("a series with no points keeps its column in the table but draws no line", () => {
    const m = trendChart(
      {
        series: [
          { id: "a", label: "A", data: [] },
          { id: "b", label: "B", data: [1, 2] },
        ],
        xLabels: ["x", "y"],
        label: "t",
      },
      envs[0],
    );
    expect(m.table?.head).toEqual(["Time", "A", "B"]);
    expect(m.table?.rows[0]).toEqual(["x", "", "1"]);
    const lines = (toHtml(m.svg).match(/stroke-linecap="round"/g) ?? []).length;
    expect(lines).toBe(1);
  });
  it("a gauge with no measurement shows a dash, not a percentage", () => {
    const m = yieldGauge({ value: NaN, label: "First pass" }, envs[0]);
    expect(m.svg.attrs["aria-label"]).toBe("First pass: no data yet");
    expect(toHtml(m.svg)).toContain("–");
  });
});

describe("quantile", () => {
  it("interpolates between the two middle values of an even-sized sample", () => {
    expect(quantile([4, 1, 3, 2], 0.5)).toBe(2.5);
    expect(quantile([3, 1, 2], 0.5)).toBe(2);
  });
  it("does not reorder its input, and is 0 for no values", () => {
    const values = [3, 1, 2];
    quantile(values, 0.95);
    expect(values).toEqual([3, 1, 2]);
    expect(quantile([], 0.5)).toBe(0);
  });
  it("is the number the cycle strip reports", () => {
    const values = [420, 434, 400, 427, 900, 380];
    const m = cycleStrip({ values, label: "Cycle", format: String }, envs[0]);
    expect(m.table?.rows).toContainEqual(["Median", String(quantile(values, 0.5))]);
  });
});

describe("timeline window", () => {
  const find = (node: VNode, test: (n: VNode) => boolean): VNode[] => [
    ...(test(node) ? [node] : []),
    ...node.children.flatMap((c) => (typeof c === "string" ? [] : find(c, test))),
  ];
  const draw = (rows: TimelineRow[]) =>
    timeline({ rows, start: 10, end: 20, ticks: [], label: "t" }, { width: 500, pointer: null, id: "t" }).svg;
  const bars = (svg: VNode, id: string) => find(find(svg, (n) => n.key === `b${id}`)[0], (n) => n.tag === "rect");
  const row = (over: Partial<TimelineRow>): TimelineRow => ({
    id: "a",
    label: "A",
    start: 12,
    end: 16,
    status: "done",
    ...over,
  });

  it("a task wholly before the window is an arrow at the left edge, not a bar at the window's start", () => {
    const svg = draw([row({ start: 1, end: 2 })]);
    expect(bars(svg, "a")).toEqual([]);
    expect(find(svg, (n) => n.attrs["data-part"] === "earlier").length).toBe(1);
  });
  it("a task wholly after the window points right", () => {
    expect(find(draw([row({ start: 30, end: 40 })]), (n) => n.attrs["data-part"] === "later").length).toBe(1);
  });
  it("a task that overlaps the window is clipped to it", () => {
    const [bar] = bars(draw([row({ start: 5, end: 15 })]), "a");
    const full = bars(draw([row({ start: 10, end: 20 })]), "a")[0];
    expect(Number(bar.attrs.x)).toBe(Number(full.attrs.x));
    expect(Number(bar.attrs.width)).toBeCloseTo(Number(full.attrs.width) / 2);
  });
  it("progress is a share of the whole task: work done before the window does not show as done inside it", () => {
    // 0–20 at 50% is done up to t=10, which is exactly where the window starts
    const before = bars(draw([row({ start: 0, end: 20, status: "running", progress: 0.5 })]), "a");
    expect(before.some((r) => r.key === "done")).toBe(false);
    // at 75% it is done up to t=15: half of the visible bar
    const part = bars(draw([row({ start: 0, end: 20, status: "running", progress: 0.75 })]), "a");
    const done = part.find((r) => r.key === "done")!;
    expect(Number(done.attrs.width)).toBeCloseTo(Number(part[0].attrs.width) / 2);
  });
  it("draws no dependency link to a task outside the window", () => {
    const linked = (rows: TimelineRow[]) => find(draw(rows), (n) => n.key === "links")[0].children.length;
    expect(linked([row({}), row({ id: "b", start: 16, end: 18, after: ["a"] })])).toBe(1);
    expect(linked([row({ start: 1, end: 2 }), row({ id: "b", start: 16, end: 18, after: ["a"] })])).toBe(0);
  });
});

describe("task graph on a narrow screen", () => {
  const rects = (svg: VNode): VNode[] =>
    svg.children.flatMap((c) => (typeof c === "string" ? [] : [...(c.tag === "rect" ? [c] : []), ...rects(c)]));
  const paths = (svg: VNode): VNode[] =>
    svg.children.flatMap((c) => (typeof c === "string" ? [] : [...(c.tag === "path" ? [c] : []), ...paths(c)]));
  it("keeps every node inside the chart when one layer has more tasks than fit side by side", () => {
    // five layers do not fit side by side at 320, so the graph runs top to bottom there, with six tasks in one layer
    const nodes = [
      { id: "root", label: "Root", status: "done" as const },
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `n${i}`,
        label: `Task ${i}`,
        status: "queued" as const,
        after: ["root"],
      })),
      { id: "join", label: "Join", status: "idle" as const, after: ["n0", "n5"] },
      { id: "check", label: "Check", status: "idle" as const, after: ["join"] },
      { id: "ship", label: "Ship", status: "idle" as const, after: ["check"] },
    ];
    for (const width of [320, 200, 90]) {
      const { svg } = taskGraph({ nodes, label: "g" }, { width, pointer: null, id: "g" });
      const boxes = rects(svg).filter((r) => Number(r.attrs.width) >= 40);
      expect(boxes.length).toBeGreaterThanOrEqual(nodes.length);
      for (const r of boxes) {
        expect(Number(r.attrs.x)).toBeGreaterThanOrEqual(-0.5);
        expect(Number(r.attrs.x) + Number(r.attrs.width)).toBeLessThanOrEqual(Math.max(width, 60) + 0.5);
      }
      // an edge that skips a row goes through the gaps of that row, never behind one of its nodes
      const segments = paths(svg)
        .map((p) => String(p.attrs.d))
        .filter((d) => /^M[\d. -]+V/.test(d))
        .flatMap((d) => {
          const out: [number, number, number, number][] = [];
          let [x, y] = d.slice(1, d.indexOf("V")).split(" ").map(Number);
          for (const [, cmd, value] of d.matchAll(/([HV])(-?[\d.]+)/g)) {
            const [nx, ny] = cmd === "H" ? [Number(value), y] : [x, Number(value)];
            out.push([Math.min(x, nx), Math.min(y, ny), Math.max(x, nx), Math.max(y, ny)]);
            [x, y] = [nx, ny];
          }
          return out;
        });
      if (width === 320) expect(segments.length).toBeGreaterThan(0);
      // (one node per row, as wide as the chart, leaves no gap to use: there the edge has to pass behind)
      for (const [x0, y0, x1, y1] of width < 200 ? [] : segments)
        for (const r of boxes) {
          const [bx, by, bw, bh] = ["x", "y", "width", "height"].map((k) => Number(r.attrs[k]));
          const inside = x1 > bx + 1 && x0 < bx + bw - 1 && y1 > by + 1 && y0 < by + bh - 1;
          expect(inside, `edge segment ${[x0, y0, x1, y1]} crosses node at ${[bx, by]}`).toBe(false);
        }
    }
  });
});

describe("cycle strip marker labels", () => {
  const inside = (labels: readonly { text: string; x: number }[], width: number) =>
    labels.every((l) => l.x >= 2 && l.x + l.text.length * 7 <= width - 2);
  const apart = ([a, b]: readonly { text: string; x: number }[]) => a!.x + a!.text.length * 7 < b!.x;

  it("centres both labels over their lines when there is room", () => {
    const [a, b] = cycleStripLabels(
      [
        { text: "p50 4m", at: 100 },
        { text: "p95 9m", at: 300 },
      ],
      400,
    );
    expect(a.x + 21).toBeCloseTo(100);
    expect(b.x + 21).toBeCloseTo(300);
  });

  it("keeps p50 inside the chart when it sits near the left edge, close to p95", () => {
    const labels = cycleStripLabels(
      [
        { text: "p50 1h 17m", at: 52 },
        { text: "p95 3h 59m", at: 156 },
      ],
      262,
    );
    expect(inside(labels, 262)).toBe(true);
    expect(apart(labels)).toBe(true);
  });

  it("keeps p95 inside the chart when both sit near the right edge", () => {
    const labels = cycleStripLabels(
      [
        { text: "p50 9m", at: 370 },
        { text: "p95 10m", at: 395 },
      ],
      400,
    );
    expect(inside(labels, 400)).toBe(true);
    expect(apart(labels)).toBe(true);
  });
});
