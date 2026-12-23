import { h, type VNode } from "../vnode";

/** What a shell hands a chart function on every render. */
export interface ChartEnv {
  /** Available width in px (the shell measures its host element). */
  width: number;
  /** Pointer position relative to the chart's top-left, or null when not hovering. */
  pointer: { x: number; y: number } | null;
  /** A document-unique id prefix for patterns and clip paths. */
  id: string;
}

export interface ChartTip {
  x: number;
  y: number;
  /** Put the bubble to the left of the anchor (near the right edge). */
  flip?: boolean;
  title?: string;
  rows: { color?: string; label: string; value?: string }[];
}

export interface ChartTable {
  caption: string;
  head?: string[];
  rows: string[][];
}

/** What a chart function returns: the drawing, plus the hover readout and screen-reader table for the shell to render. */
export interface ChartModel {
  svg: VNode;
  tip?: ChartTip;
  table?: ChartTable;
}

/** Every chart is a pure function of its props and the environment. */
export type ChartFn<P> = (props: P, env: ChartEnv) => ChartModel;

/** The `Chart` host's props: it measures the width, tracks the pointer and renders what `chart` returns. */
export interface ChartOptions<P> {
  /** The chart function to host: one of the kit's (`trendChart`, `sparkline` …) or a `ChartFn` of your own. */
  chart: ChartFn<P>;
  /** What `chart` is called with, besides the environment the host measures. */
  props: P;
  class?: string;
}

/** Classes for the hover readout bubble shared by all charts. */
export const CHART_TIP_CLASS =
  "num pointer-events-none absolute z-10 rounded-xs bg-ink px-1.5 py-1 text-[11px] leading-4 whitespace-nowrap text-paper";

/** An SVG texture fill. Put it in <defs>; reference with fill="url(#id)". */
export function texturePattern(id: string, kind: "hatch" | "cross" | "dots", color: string, gap = 5): VNode {
  if (kind === "dots") {
    return h(
      "pattern",
      { id, width: gap, height: gap, patternUnits: "userSpaceOnUse" },
      h("circle", { cx: gap / 2, cy: gap / 2, r: 0.8, fill: color }),
    );
  }
  return h(
    "pattern",
    { id, width: gap, height: gap, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" },
    h("line", { x1: 0, y1: 0, x2: 0, y2: gap, stroke: color, "stroke-width": 1.2 }),
    kind === "cross" && h("line", { x1: 0, y1: 0, x2: gap, y2: 0, stroke: color, "stroke-width": 1.2 }),
  );
}

/**
 * What every chart returns when it has nothing to draw (still loading, or filtered down to nothing):
 * a dotted baseline, which is the "waiting" texture, and a caption. Never NaN coordinates, never a thrown formatter.
 */
export function emptyChart({
  width,
  height,
  label,
  message = "No data yet",
}: {
  width: number;
  height: number;
  label: string;
  message?: string;
}): ChartModel {
  const y = Math.round(height / 2) + 0.5;
  return {
    svg: h(
      "svg",
      { width, height, role: "img", "aria-label": `${label}: ${message.toLowerCase()}`, class: "block" },
      h("line", { x1: 0, x2: width, y1: y, y2: y, stroke: "var(--color-ink-3)", "stroke-dasharray": "1 4" }),
      height >= 48 &&
        h("text", { x: width / 2, y: y - 8, "text-anchor": "middle", class: "label fill-ink-3 text-[10px]" }, message),
    ),
    table: { caption: label, rows: [] },
  };
}

/** True for a real, drawable number (not NaN, not ±Infinity). */
export const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Round a max value up to a clean axis bound: 87 → 100, 412 → 500, 0.34 → 0.4. */
export function niceMax(max: number) {
  if (max <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(max));
  const n = max / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 4 ? 4 : n <= 5 ? 5 : 10) * pow;
}

/** Evenly spaced, round tick values from 0 to a `niceMax` bound. */
export function niceTicks(top: number) {
  const n = top / 10 ** Math.floor(Math.log10(top));
  const steps = Math.abs(n - 2) < 1e-9 || Math.abs(n - 4) < 1e-9 ? 4 : 5;
  return Array.from({ length: steps + 1 }, (_, i) => +((top * i) / steps).toPrecision(6));
}

/** SVG path data for a line through screen points, in order: `M` to the first, `L` to each after it, to 0.1 px. */
export const linePath = (pts: [number, number][]) =>
  pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
/** `v` held between `lo` and `hi`. */
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * The value below which a share `q` (0–1) of `values` fall, interpolating between neighbours: `quantile(v, 0.5)`
 * is the median, `quantile(v, 0.95)` the p95. Use this one function for a headline and for the chart beside it,
 * so they cannot disagree. Returns 0 for no values.
 */
export function quantile(values: number[], q: number) {
  const sorted = values.filter(finite).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * clamp(q, 0, 1);
  const lo = Math.floor(pos),
    hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
