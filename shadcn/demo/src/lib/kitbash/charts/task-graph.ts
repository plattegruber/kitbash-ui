import { STATUS_META, TONE_VAR, type Status } from "../status";
import { SELECT_CLASS, selectArea, selectButton } from "../ui/selectable";
import { statusGlyph } from "../ui/status-lamp";
import { h } from "../vnode";
import { clamp, type ChartFn, emptyChart } from "./kit";

export interface TaskNode {
  id: string;
  label: string;
  status: Status;
  /** Second line in mono: an owner, a duration, a count. */
  detail?: string;
  /** Ids of tasks this one waits for. */
  after?: string[];
  /** Makes the node a link to this address (the app's own, used as given): the browser or the app's router follows it. */
  href?: string;
}

export interface TaskGraphProps {
  /** Tasks and their dependencies. Must be acyclic. */
  nodes: TaskNode[];
  /** Accessible summary. */
  label: string;
  /**
   * Id of the node to mark as chosen: raised on a hard shadow, with a heavier outline. Hovering it does not dim the
   * rest, as hovering any other node does.
   */
  selected?: string;
  /** Every node without an `href` is a button that reports `onSelect`. Set by the shell when `onSelect` is passed. */
  selectable?: boolean;
}

const MIN_NODE_W = 60,
  NODE_GAP = 10;

/** Split one layer into rows of as many nodes as fit across `width` at the minimum node width. */
export function wrapLayer<T>(layer: T[], width: number): T[][] {
  const perRow = Math.max(1, Math.floor((width + NODE_GAP) / (MIN_NODE_W + NODE_GAP)));
  const rows: T[][] = [];
  for (let i = 0; i < layer.length; i += perRow) rows.push(layer.slice(i, i + perRow));
  return rows;
}

/**
 * In the top-to-bottom layout, the path of an edge that skips rows: straight down the gaps between the nodes of
 * each row it passes, never behind a node. `rows` are the rows strictly between source and target; `gapY` is the
 * middle of the space below a row. Each row is `{ x0, count, y }`: where its first node starts and how many it has.
 */
export function routeAround(
  from: { x: number; y: number },
  to: { x: number; y: number },
  rows: { x0: number; count: number; y: number }[],
  nodeW: number,
  gapY: (rowY: number) => number,
  firstGapY: number,
): string {
  let x = from.x;
  let d = `M${x} ${from.y}V${firstGapY}`;
  for (const row of rows) {
    const lanes = Array.from({ length: row.count - 1 }, (_, i) => row.x0 + (i + 1) * (nodeW + NODE_GAP) - NODE_GAP / 2);
    // the open space either side of the row, when there is some
    if (row.x0 >= NODE_GAP) lanes.push(row.x0 - NODE_GAP / 2, row.x0 + row.count * (nodeW + NODE_GAP));
    const here = x;
    const lane = lanes.reduce((best, l) => (Math.abs(l - here) < Math.abs(best - here) ? l : best), lanes[0] ?? x);
    x = lane;
    d += `H${x}V${gapY(row.y)}`;
  }
  return `${d}H${to.x}V${to.y}`;
}

/**
 * A dependency graph, laid out by how deep each task sits in the chain: left to right, or top to bottom
 * when the container is narrow.
 * An edge into a running task flows; edges out of finished tasks are solid; edges not yet reached are dotted.
 */
export const taskGraph: ChartFn<TaskGraphProps> = ({ nodes, label, selected, selectable }, { width, pointer }) => {
  if (!nodes.length) return emptyChart({ width, height: 120, label });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const depth = new Map<string, number>();
  const depthOf = (n: TaskNode, seen = new Set<string>()): number => {
    if (depth.has(n.id)) return depth.get(n.id)!;
    if (seen.has(n.id)) return 0; // cycle guard
    seen.add(n.id);
    const d = Math.max(-1, ...(n.after ?? []).map((a) => (byId.has(a) ? depthOf(byId.get(a)!, seen) : -1))) + 1;
    depth.set(n.id, d);
    return d;
  };
  nodes.forEach((n) => depthOf(n));
  const byDepth: TaskNode[][] = Array.from({ length: Math.max(0, ...depth.values()) + 1 }, () => []);
  nodes.forEach((n) => byDepth[depth.get(n.id)!].push(n));

  // Left to right when the layers fit; top to bottom when the chart is narrow.
  const nodeH = 38;
  const horizontal = byDepth.length * 92 + (byDepth.length - 1) * 18 <= width;
  // Top to bottom, a layer with more tasks than fit side by side wraps onto further rows instead of overflowing.
  const layers = horizontal ? byDepth : byDepth.flatMap((layer) => wrapLayer(layer, width));
  const layerCount = layers.length;
  const tallest = Math.max(1, ...layers.map((l) => l.length));
  const nodeW = horizontal
    ? clamp((width - (layerCount - 1) * 18) / layerCount, 92, 156)
    : clamp((width - (tallest - 1) * NODE_GAP) / tallest, MIN_NODE_W, 156);
  const crossSize = horizontal ? nodeH : nodeW;
  const crossGap = horizontal ? 14 : 10;
  const crossExtent = horizontal ? tallest * (nodeH + 14) - 14 + 8 : width;
  const height = horizontal ? crossExtent : layerCount * (nodeH + 24) - 24;
  const pos = new Map<string, { x: number; y: number }>();
  const rowOf = new Map<string, number>();
  const rowStart: number[] = [];
  const LAYER_GAP = 24;
  layers.forEach((layer, li) => {
    // keep children near their parents to reduce crossings
    if (li > 0) {
      const avg = (n: TaskNode) => {
        const cs = (n.after ?? [])
          .map((a) => pos.get(a))
          .filter((p) => p !== undefined)
          .map((p) => (horizontal ? p.y : p.x));
        return cs.length ? cs.reduce((t, c) => t + c, 0) / cs.length : 0;
      };
      layer.sort((a, b) => avg(a) - avg(b));
    }
    const main = horizontal
      ? layerCount === 1
        ? 0
        : (li * (width - nodeW)) / (layerCount - 1)
      : li * (nodeH + LAYER_GAP);
    const c0 = (crossExtent - (layer.length * (crossSize + crossGap) - crossGap)) / 2;
    rowStart[li] = c0;
    layer.forEach((n, i) => {
      rowOf.set(n.id, li);
      const cross = c0 + i * (crossSize + crossGap);
      pos.set(n.id, horizontal ? { x: main, y: cross } : { x: cross, y: main });
    });
  });

  const hovered = pointer
    ? nodes.find((n) => {
        const p = pos.get(n.id)!;
        return pointer.x >= p.x && pointer.x <= p.x + nodeW && pointer.y >= p.y && pointer.y <= p.y + nodeH;
      })
    : undefined;
  // hovering a node dims what it does not touch; not the selected node, which is still under the pointer after a
  // click and whose frame is what the reader should see
  const dimming = hovered && hovered.id !== selected ? hovered : undefined;
  const near = (n: TaskNode) =>
    !dimming || n.id === dimming.id || dimming.after?.includes(n.id) || n.after?.includes(dimming.id);
  // With a link or a button in it, the drawing is a group of nodes to reach in reading order, not one image.
  const interactive = !!selectable || nodes.some((n) => n.href !== undefined);
  const chars = Math.floor((nodeW - 30) / 6.2);
  const cut = (s: string) => (s.length <= chars ? s : `${s.slice(0, Math.max(1, chars - 1))}…`);

  return {
    svg: h(
      "svg",
      {
        width,
        height,
        role: interactive ? "group" : "img",
        "aria-label": label,
        // room for the shadow of the chosen node and the focus ring at the edges
        class: interactive || selected !== undefined ? "block overflow-visible" : "block",
      },
      nodes.flatMap((n) =>
        (n.after ?? [])
          .filter((a) => byId.has(a))
          .map((a) => {
            const src = byId.get(a)!,
              s = pos.get(a)!,
              t = pos.get(n.id)!;
            const x1 = horizontal ? s.x + nodeW : s.x + nodeW / 2,
              y1 = horizontal ? s.y + nodeH / 2 : s.y + nodeH;
            const x2 = horizontal ? t.x : t.x + nodeW / 2,
              y2 = horizontal ? t.y + nodeH / 2 : t.y;
            const mx = (x1 + x2) / 2,
              my = (y1 + y2) / 2;
            const flowing = STATUS_META[n.status].active;
            const reached = src.status === "done" && n.status !== "idle" && n.status !== "queued";
            const lit = hovered && (hovered.id === n.id || hovered.id === a);
            const [ra, rb] = [rowOf.get(a)!, rowOf.get(n.id)!];
            const between = layers.slice(ra + 1, rb).map((layer, k) => ({
              x0: rowStart[ra + 1 + k],
              count: layer.length,
              y: (ra + 1 + k) * (nodeH + LAYER_GAP),
            }));
            const below = (rowY: number) => rowY + nodeH + LAYER_GAP / 2;
            return h("path", {
              key: `${a}>${n.id}`,
              d: horizontal
                ? `M${x1} ${y1}C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`
                : between.length
                  ? routeAround({ x: x1, y: y1 }, { x: x2, y: y2 }, between, nodeW, below, below(s.y))
                  : `M${x1} ${y1}C${x1} ${my} ${x2} ${my} ${x2} ${y2}`,
              fill: "none",
              stroke: flowing ? "var(--status-running)" : reached || lit ? "var(--foreground)" : "var(--muted-foreground)",
              "stroke-width": flowing ? 2 : 1.25,
              "stroke-dasharray": flowing ? "5 3" : reached ? undefined : "1 3",
              opacity: dimming && !lit ? 0.25 : 1,
              style: flowing ? { animation: "iso-flow 0.8s linear infinite" } : undefined,
            });
          }),
      ),
      (interactive ? layers.flat() : nodes).map((n) => {
        const p = pos.get(n.id)!;
        const meta = STATUS_META[n.status];
        const color = TONE_VAR[meta.tone];
        const chosen = n.id === selected;
        const name = `${n.label}, ${meta.label.toLowerCase()}${n.detail ? `, ${n.detail}` : ""}`;
        // a node to press: the words it shows are part of its name, so they are not read twice
        const pressable = !!selectable || n.href !== undefined;
        const shown = pressable ? "true" : undefined;
        return h(
          "g",
          {
            key: n.id,
            // a node with nothing to press is still one named thing among the ones that have
            role: interactive && !pressable ? "img" : undefined,
            "aria-label": interactive && !pressable ? name : undefined,
            "aria-current": interactive && !pressable && chosen ? "true" : undefined,
            opacity: near(n) ? 1 : 0.35,
            style: { transition: "opacity 150ms" },
          },
          chosen &&
            h("rect", {
              key: "shadow",
              x: p.x + 2,
              y: p.y + 2,
              width: nodeW,
              height: nodeH,
              rx: 2,
              fill: "var(--foreground)",
            }),
          h("rect", {
            key: "box",
            x: p.x + 0.5,
            y: p.y + 0.5,
            width: nodeW - 1,
            height: nodeH - 1,
            rx: 2,
            fill: "var(--card)",
            stroke: chosen
              ? "var(--foreground)"
              : n.status === "idle"
                ? "var(--border)"
                : hovered?.id === n.id
                  ? "var(--foreground)"
                  : color,
            "stroke-width": chosen ? 2 : 1.25,
          }),
          n.status !== "idle" &&
            h("rect", { key: "bar", x: p.x + 0.5, y: p.y + 0.5, width: 3, height: nodeH - 1, fill: color }),
          h(
            "g",
            {
              key: "glyph",
              transform: `translate(${p.x + 10} ${p.y + (n.detail ? 8 : 13)})`,
              "aria-hidden": shown,
              style: { color },
            },
            statusGlyph(n.status),
          ),
          h(
            "text",
            {
              key: "label",
              x: p.x + 27,
              y: p.y + (n.detail ? 17 : 23),
              "aria-hidden": shown,
              class: n.status === "idle" ? "kb-label font-medium fill-muted-foreground text-[10px]" : "kb-label font-medium fill-foreground text-[10px]",
            },
            cut(n.label),
          ),
          n.detail &&
            h(
              "text",
              { key: "detail", x: p.x + 27, y: p.y + 30, "aria-hidden": shown, class: "kb-num tabular-nums fill-muted-foreground text-[10px]" },
              cut(n.detail),
            ),
          pressable &&
            h(
              n.href !== undefined ? "a" : "g",
              n.href !== undefined
                ? {
                    key: "press",
                    href: n.href,
                    "aria-label": name,
                    "aria-current": chosen ? "true" : undefined,
                    class: SELECT_CLASS,
                  }
                : { key: "press", ...selectButton(n.id, name, chosen) },
              selectArea(p.x, p.y, nodeW, nodeH),
            ),
        );
      }),
    ),
    tip: hovered
      ? {
          x: pos.get(hovered.id)!.x + nodeW / 2,
          y: pos.get(hovered.id)!.y < 34 ? pos.get(hovered.id)!.y + nodeH + 4 : pos.get(hovered.id)!.y - 34,
          flip: pos.get(hovered.id)!.x > width * 0.55,
          title: hovered.label,
          rows: [
            {
              label: STATUS_META[hovered.status].label,
              value: hovered.after?.length
                ? `waits for ${hovered.after.map((a) => byId.get(a)?.label ?? a).join(", ")}`
                : "no dependencies",
            },
          ],
        }
      : undefined,
    table: {
      caption: label,
      head: ["Task", "Status", "Waits for"],
      rows: nodes.map((n) => [
        n.label,
        STATUS_META[n.status].label,
        (n.after ?? []).map((a) => byId.get(a)?.label ?? a).join(", "),
      ]),
    },
  };
};
