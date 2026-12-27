import { formatDuration } from "../format";
import { STATUS_META, TONE_VAR, type Status } from "../status";
import { h } from "../vnode";
import { finite, texturePattern, type ChartFn, emptyChart } from "./kit";

export interface Run {
  id: string;
  status: Extract<Status, "done" | "failed" | "blocked" | "running">;
  /** Seconds. */
  duration: number;
  /** Shown in the tooltip, e.g. a branch or work-order id. */
  label?: string;
}

export interface RunTapeProps {
  /** Oldest first. The tape shows as many of the most recent runs as fit. */
  runs: Run[];
  height?: number;
  /** Accessible summary. */
  label: string;
}

/**
 * Recent runs as a punched tape: one bar per run, height = duration.
 * Passing runs are quiet ink so that failures (cross-hatched) and rework (hatched) are what you see.
 */
export const runTape: ChartFn<RunTapeProps> = ({ runs, height = 72, label }, { width, pointer, id }) => {
  if (!runs.length) return emptyChart({ width, height: height, label });
  const bw = 7,
    gap = 2,
    holes = 10;
  const fit = Math.max(1, Math.floor((width + gap) / (bw + gap)));
  const shown = runs.slice(-fit);
  const max = Math.max(...shown.map((r) => r.duration).filter(finite), 1);
  const duration = (r: Run) => (finite(r.duration) ? formatDuration(r.duration) : "–");
  const ih = height - holes;
  const x0 = width - shown.length * (bw + gap) + gap;
  const failed = shown.filter((r) => r.status === "failed").length;
  const hi = pointer ? Math.floor((pointer.x - x0 + gap / 2) / (bw + gap)) : -1;
  const hover = hi >= 0 && hi < shown.length ? hi : null;
  const hr = hover !== null ? shown[hover] : null;

  return {
    svg: h(
      "svg",
      { width, height, role: "img", "aria-label": `${label}: ${shown.length} runs, ${failed} failed`, class: "block" },
      h(
        "defs",
        null,
        texturePattern(`${id}f`, "cross", "var(--color-fail)", 3.5),
        texturePattern(`${id}b`, "hatch", "var(--color-warn)", 3.5),
      ),
      h("line", { x1: 0, x2: width, y1: height - 0.5, y2: height - 0.5, stroke: "var(--color-ink)" }),
      shown.map((run, i) => {
        const bh = finite(run.duration) ? Math.max(3, (run.duration / max) * (ih - 4)) : 0;
        const x = x0 + i * (bw + gap),
          y = height - bh;
        const color = TONE_VAR[STATUS_META[run.status].tone];
        const box = { x: x + 0.5, y: y + 0.5, width: bw - 1, height: bh - 0.5, stroke: color };
        return h(
          "g",
          { key: run.id },
          // sprocket hole: filled when the run passed
          h("circle", {
            cx: x + bw / 2,
            cy: 4,
            r: 2,
            fill: run.status === "done" ? "var(--color-ink-3)" : "none",
            stroke: "var(--color-ink-3)",
            "stroke-width": 1,
          }),
          bh > 0 &&
            h(
              "g",
              { class: "animate-grow", style: { "transform-box": "fill-box", "transform-origin": "bottom" } },
              run.status === "done" &&
                h("rect", {
                  x,
                  y,
                  width: bw,
                  height: bh,
                  fill: "var(--color-ink)",
                  opacity: hover === null || hover === i ? 0.82 : 0.4,
                }),
              run.status === "failed" && h("rect", { ...box, fill: `url(#${id}f)` }),
              run.status === "blocked" && h("rect", { ...box, fill: `url(#${id}b)` }),
              run.status === "running" &&
                h("rect", { x, y, width: bw, height: bh, fill: color, class: "animate-blink" }),
            ),
        );
      }),
    ),
    tip:
      hr && hover !== null
        ? {
            x: x0 + hover * (bw + gap) + bw / 2,
            y: -4,
            flip: hover > shown.length / 2,
            rows: [{ label: `${hr.label ?? hr.id} · ${STATUS_META[hr.status].label} · ${duration(hr)}` }],
          }
        : undefined,
    table: {
      caption: label,
      head: ["Run", "Status", "Duration"],
      rows: shown.map((r) => [r.label ?? r.id, STATUS_META[r.status].label, duration(r)]),
    },
  };
};
