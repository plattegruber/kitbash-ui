import { formatDuration } from "../format";
import { h } from "../vnode";
import { finite, niceMax, type ChartFn, emptyChart, quantile } from "./kit";

export interface CycleStripProps {
  /** One value per completed unit of work (seconds by default). */
  values: number[];
  /** Service limit. Points beyond it are drawn hollow in the fail tone. */
  limit?: number;
  height?: number;
  format?: (value: number) => string;
  /** Accessible summary. */
  label: string;
}

/**
 * Every unit of work as a dot along a time axis, stacked where they pile up.
 * You see the whole distribution: the typical case (p50), the tail (p95) and each straggler by itself.
 */
export const cycleStrip: ChartFn<CycleStripProps> = (
  { values: samples, limit, height = 120, format = formatDuration, label },
  { width, pointer },
) => {
  const values = samples.filter(finite);
  if (!values.length) return emptyChart({ width, height: height, label });
  if (!finite(limit)) limit = undefined;
  const m = { t: 18, b: 22, l: 6, r: 6 };
  const r = 3,
    pitch = r * 2 + 1;
  const iw = Math.max(10, width - m.l - m.r);
  const cy = m.t + (height - m.t - m.b) / 2;
  const sorted = values.sort((a, b) => a - b);
  const peak = Math.max(sorted[sorted.length - 1] ?? 1, limit ?? 0);
  // Durations get a clock-friendly axis (multiples of 20 minutes → 5-minute ticks).
  const top = format === formatDuration && peak > 240 ? Math.ceil(peak / 1200) * 1200 : niceMax(peak);
  const x = (v: number) => m.l + (v / top) * iw;
  const bins = new Map<number, number>();
  const dots = sorted.map((v) => {
    const bin = Math.round(((v / top) * iw) / pitch);
    const k = bins.get(bin) ?? 0;
    bins.set(bin, k + 1);
    // stack outward from the centre line: 0, -1, +1, -2, +2 …
    return { v, x: m.l + bin * pitch, y: cy + Math.ceil(k / 2) * (k % 2 ? -1 : 1) * pitch };
  });
  const p50 = quantile(values, 0.5),
    p95 = quantile(values, 0.95);
  const marks = cycleStripLabels(
    [
      { text: `p50 ${format(p50)}`, at: x(p50) },
      { text: `p95 ${format(p95)}`, at: x(p95) },
    ],
    width,
  );

  let hover: number | null = null;
  if (pointer) {
    let best = 81;
    dots.forEach((d, i) => {
      const dist = (d.x - pointer.x) ** 2 + (d.y - pointer.y) ** 2;
      if (dist < best) {
        best = dist;
        hover = i;
      }
    });
  }
  const hd = hover !== null ? dots[hover] : null;

  return {
    svg: h(
      "svg",
      {
        width,
        height,
        role: "img",
        "aria-label": `${label}: ${values.length} items, median ${format(p50)}, 95th percentile ${format(p95)}`,
        class: "block",
      },
      h("line", { x1: m.l, x2: m.l + iw, y1: height - m.b, y2: height - m.b, stroke: "var(--color-ink)" }),
      [0, 0.25, 0.5, 0.75, 1].map((t) =>
        h(
          "g",
          { key: `t${t}` },
          h("line", {
            x1: x(t * top),
            x2: x(t * top),
            y1: height - m.b,
            y2: height - m.b + 4,
            stroke: "var(--color-ink)",
          }),
          h(
            "text",
            {
              x: x(t * top),
              y: height - 5,
              "text-anchor": t === 0 ? "start" : t === 1 ? "end" : "middle",
              class: "num fill-ink-3 text-[10px]",
            },
            format(t * top),
          ),
        ),
      ),
      limit !== undefined &&
        h(
          "g",
          { key: "limit" },
          h("rect", {
            x: x(limit),
            y: m.t,
            width: Math.max(0, m.l + iw - x(limit)),
            height: height - m.t - m.b,
            fill: "var(--color-fail)",
            opacity: 0.07,
          }),
          h("line", {
            x1: x(limit),
            x2: x(limit),
            y1: m.t - 4,
            y2: height - m.b,
            stroke: "var(--color-fail)",
            "stroke-width": 1.5,
          }),
          h(
            "text",
            { x: x(limit) + 5, y: height - m.b - 6, class: "label fill-fail text-[10px]" },
            `Limit ${format(limit)}`,
          ),
        ),
      (
        [
          ["p50", p50, undefined, marks[0]],
          ["p95", p95, "3 2", marks[1]],
        ] as const
      ).map(([name, v, dash, mark]) =>
        h(
          "g",
          { key: name },
          h("line", {
            x1: x(v),
            x2: x(v),
            y1: m.t,
            y2: height - m.b,
            stroke: "var(--color-ink)",
            "stroke-width": 1,
            "stroke-dasharray": dash,
          }),
          h("text", { x: mark.x, y: m.t - 5, class: "label fill-ink text-[10px]" }, mark.text),
        ),
      ),
      h(
        "g",
        { key: "dots" },
        dots.map((d, i) => {
          const over = limit !== undefined && d.v > limit;
          return h("circle", {
            cx: d.x,
            cy: d.y,
            r: hover === i ? r + 1.5 : r,
            fill: over ? "var(--color-surface)" : "var(--color-series-1)",
            stroke: over ? "var(--color-fail)" : "var(--color-surface)",
            "stroke-width": over ? 1.5 : 1,
          });
        }),
      ),
    ),
    tip: hd ? { x: hd.x, y: hd.y - 26, flip: hd.x > width * 0.6, rows: [{ label: format(hd.v) }] } : undefined,
    table: {
      caption: label,
      head: ["Measure", "Value"],
      rows: [
        ["Count", String(values.length)],
        ["Median", format(p50)],
        ["95th percentile", format(p95)],
        ["Maximum", format(sorted[sorted.length - 1] ?? 0)],
      ],
    },
  };
};

/** Roughly how wide a 10px `label` string is drawn (uppercase, tracked), in px. */
const labelWidth = (text: string) => text.length * 7;

/**
 * Where the p50 and p95 labels start (both drawn from their left edge): centred over their line when there is room,
 * otherwise p50 to the left of its line and p95 to the right; then kept inside the chart and apart from each other.
 */
export function cycleStripLabels(labels: [{ text: string; at: number }, { text: string; at: number }], width: number) {
  const [a, b] = labels;
  const wa = labelWidth(a.text),
    wb = labelWidth(b.text);
  const gap = 8;
  const apart = b.at - a.at >= (wa + wb) / 2 + gap;
  let xa = apart ? a.at - wa / 2 : a.at - wa - 4;
  let xb = apart ? b.at - wb / 2 : b.at + 4;
  const clamp = (v: number, w: number) => Math.max(2, Math.min(width - w - 2, v));
  xa = clamp(xa, wa);
  xb = clamp(Math.max(xb, xa + wa + gap), wb);
  xa = clamp(Math.min(xa, xb - wa - gap), wa);
  return [
    { text: a.text, x: xa },
    { text: b.text, x: xb },
  ] as const;
}
