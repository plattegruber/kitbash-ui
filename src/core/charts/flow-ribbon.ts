import { formatNumber, formatPercent } from "../format";
import { h } from "../vnode";
import { finite, texturePattern, type ChartFn, emptyChart } from "./kit";

export interface FlowStage {
  id: string;
  label: string;
  /** Units of work that entered this stage. */
  count: number;
}

export interface FlowRibbonProps {
  /** In order. Each stage's count should be ≤ the previous one; the difference is drawn as scrap. */
  stages: FlowStage[];
  height?: number;
  /** Accessible summary. */
  label: string;
}

/**
 * Where work survives and where it falls out. A ribbon carries the surviving volume from stage to stage;
 * what is lost at each stage peels off downward as cross-hatched scrap, labelled with the count.
 */
export const flowRibbon: ChartFn<FlowRibbonProps> = ({ stages, height = 200, label }, { width, pointer, id }) => {
  if (!stages.length) return emptyChart({ width, height: height, label });
  const m = { t: 30, b: 34, l: 4, r: 4 };
  const colW = 10;
  const ih = height - m.t - m.b;
  const max = Math.max(...stages.map((s) => s.count).filter(finite), 1);
  const n = stages.length;
  const x = (i: number) => m.l + (n === 1 ? 0 : (i / (n - 1)) * (width - m.l - m.r - colW));
  const hOf = (c: number) => (c / max) * ih;
  let hover: number | null = null;
  if (pointer)
    stages.forEach((_, i) => {
      if (Math.abs(pointer.x - (x(i) + colW / 2)) < 30) hover = i;
    });

  return {
    svg: h(
      "svg",
      { width, height, role: "img", "aria-label": label, class: "block" },
      h(
        "defs",
        null,
        texturePattern(`${id}s`, "cross", "var(--color-fail)", 4),
        texturePattern(`${id}h`, "hatch", "var(--color-series-1)", 5),
      ),
      stages.map((s, i) => {
        const next = stages[i + 1];
        if (!next || !finite(s.count) || !finite(next.count)) return null;
        const x1 = x(i) + colW,
          x2 = x(i + 1);
        const mid = (x1 + x2) / 2;
        const hPass = hOf(Math.min(next.count, s.count));
        const hAll = hOf(s.count);
        const lost = Math.max(0, s.count - next.count);
        const dim = hover !== null && hover !== i && hover !== i + 1;
        // scrap peels off the bottom of the column and drops to the floor
        const sx = x1 + Math.min(46, (x2 - x1) * 0.45);
        const floor = m.t + ih + 4;
        const sl = Math.max(x1, sx - (hAll - hPass));
        return h(
          "g",
          { key: `r${s.id}`, opacity: dim ? 0.35 : 1, style: { transition: "opacity 150ms" } },
          h("path", {
            d: `M${x1} ${m.t}L${x2} ${m.t}L${x2} ${m.t + hPass}L${x1} ${m.t + hPass}Z`,
            fill: "var(--color-series-1)",
            opacity: 0.14,
          }),
          h("path", {
            d: `M${x1} ${m.t}L${x2} ${m.t}L${x2} ${m.t + hPass}L${x1} ${m.t + hPass}Z`,
            fill: `url(#${id}h)`,
            opacity: 0.5,
          }),
          lost > 0 &&
            h(
              "g",
              null,
              h("path", {
                d: `M${x1} ${m.t + hPass}C${sx} ${m.t + hPass} ${sx} ${m.t + hPass} ${sx} ${floor}L${sl} ${floor}C${sl} ${m.t + hAll} ${x1} ${m.t + hAll} ${x1} ${m.t + hAll}Z`,
                fill: `url(#${id}s)`,
                stroke: "var(--color-fail)",
                "stroke-width": 1,
              }),
              h("text", { x: sx + 5, y: floor - 2, class: "num fill-fail text-[10px]" }, `−${formatNumber(lost)}`),
            ),
          h(
            "text",
            { x: mid, y: m.t - 8, "text-anchor": "middle", class: "num fill-ink-2 text-[10px]" },
            formatPercent(s.count ? next.count / s.count : 0),
          ),
        );
      }),
      stages.map((s, i) => {
        const anchor = i === 0 ? "start" : i === n - 1 ? "end" : "middle";
        const tx = i === 0 ? x(i) : i === n - 1 ? x(i) + colW : x(i) + colW / 2;
        return h(
          "g",
          { key: `c${s.id}` },
          finite(s.count) &&
            h("rect", { x: x(i), y: m.t, width: colW, height: Math.max(2, hOf(s.count)), fill: "var(--color-ink)" }),
          h("text", { x: tx, y: height - 16, "text-anchor": anchor, class: "label fill-ink text-[10px]" }, s.label),
          h(
            "text",
            { x: tx, y: height - 3, "text-anchor": anchor, class: "num fill-ink-3 text-[10px]" },
            finite(s.count) ? formatNumber(s.count) : "–",
          ),
        );
      }),
    ),
    table: {
      caption: label,
      head: ["Stage", "Count"],
      rows: stages.map((s) => [s.label, finite(s.count) ? String(s.count) : "–"]),
    },
  };
};
