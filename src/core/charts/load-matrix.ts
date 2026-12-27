import { formatPercent } from "../format";
import { h } from "../vnode";
import { clamp, emptyChart, finite, type ChartFn } from "./kit";

export interface LoadMatrixRow {
  id: string;
  label: string;
  /** 0–1 per column. */
  values: number[];
}

export interface LoadMatrixProps {
  rows: LoadMatrixRow[];
  /** One label per column; a few are printed, all show on hover. */
  columns: string[];
  /** Values at or above this are saturated and drawn in the signal colour. Default 0.9. */
  saturation?: number;
  /** What the rows are, for the table's first header cell. Default "Row". */
  rowHeading?: string;
  /** Accessible summary. */
  label: string;
}

/**
 * Utilisation as a punch card: each cell's ink area is its load, so the pattern reads without relying on colour.
 * Saturated cells switch to the signal colour: those are your bottlenecks.
 */
export const loadMatrix: ChartFn<LoadMatrixProps> = (
  { rows, columns, saturation = 0.9, rowHeading = "Row", label },
  { width, pointer },
) => {
  if (!rows.length || !columns.length) return emptyChart({ width, height: 60, label });
  const gap = 2;
  const labelW = Math.max(...rows.map((r) => r.label.length)) * 6.7 + 10;
  const cols = columns.length;
  const cw = Math.max(2, (width - labelW - gap * (cols - 1)) / cols);
  const ch = Math.min(cw, 20);
  const height = rows.length * (ch + gap) + 18;
  const cx = (c: number) => labelW + c * (cw + gap);
  const cyOf = (r: number) => r * (ch + gap);
  const every = Math.max(1, Math.ceil(cols / 6));
  let hover: { r: number; c: number } | null = null;
  if (pointer && pointer.x >= labelW) {
    const c = Math.floor((pointer.x - labelW) / (cw + gap)),
      r = Math.floor(pointer.y / (ch + gap));
    if (c >= 0 && c < cols && r >= 0 && r < rows.length) hover = { r, c };
  }
  const hv = hover as { r: number; c: number } | null;
  const load = (v: number) => (finite(v) ? formatPercent(v) : "–");

  return {
    svg: h(
      "svg",
      { width, height, role: "img", "aria-label": label, class: "block" },
      rows.map((row, ri) =>
        h(
          "g",
          { key: row.id },
          h(
            "text",
            {
              x: 0,
              y: cyOf(ri) + ch / 2 + 3.5,
              class: hv?.r === ri ? "num fill-ink text-[11px]" : "num fill-ink-3 text-[11px]",
            },
            row.label,
          ),
          row.values.map((v, ci) => {
            const t = finite(v) ? clamp(v, 0, 1) : 0;
            const s = Math.sqrt(t);
            return h(
              "g",
              null,
              h("rect", {
                x: cx(ci),
                y: cyOf(ri),
                width: cw,
                height: ch,
                fill: "var(--color-sunk)",
                stroke: hv?.r === ri && hv.c === ci ? "var(--color-ink)" : "none",
              }),
              t > 0.02 &&
                h("rect", {
                  x: cx(ci) + (cw * (1 - s)) / 2,
                  y: cyOf(ri) + (ch * (1 - s)) / 2,
                  width: cw * s,
                  height: ch * s,
                  fill: t >= saturation ? "var(--color-signal)" : "var(--color-ink)",
                }),
            );
          }),
        ),
      ),
      columns.map(
        (c, i) =>
          i % every === 0 &&
          h("text", { key: `c${i}`, x: cx(i), y: height - 4, class: "num fill-ink-3 text-[10px]" }, c),
      ),
    ),
    tip: hv
      ? {
          x: cx(hv.c) + cw / 2,
          y: cyOf(hv.r) - 24,
          flip: hv.c > cols * 0.6,
          rows: [{ label: `${rows[hv.r].label} · ${columns[hv.c]}`, value: load(rows[hv.r].values[hv.c]) }],
        }
      : undefined,
    table: {
      caption: label,
      head: [rowHeading, ...columns],
      rows: rows.map((r) => [r.label, ...r.values.map(load)]),
    },
  };
};
