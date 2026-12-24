import {
  Critter,
  CycleStrip,
  FactoryFloor,
  FlowRibbon,
  IsoScene,
  LoadMatrix,
  RunTape,
  Sparkline,
  TaskGraph,
  Timeline,
  TrendChart,
  YieldGauge,
} from "@/react";
import type { ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import type { ChartName, Item, Shot } from "./catalogue";
import { PAGE_STYLE, SHOT_CLASS, SHOT_STYLE } from "./frame";

const CHARTS: Record<ChartName, ComponentType<never>> = {
  trend: TrendChart,
  sparkline: Sparkline,
  matrix: LoadMatrix,
  cycle: CycleStrip,
  flow: FlowRibbon,
  gauge: YieldGauge,
  tape: RunTape,
  timeline: Timeline,
  graph: TaskGraph,
};

const css = (style: string) =>
  Object.fromEntries(
    style
      .split(";")
      .map((d) => d.split(":") as [string, string])
      .map(([k, v]) => [k.replace(/-(\w)/g, (_, c: string) => c.toUpperCase()), v]),
  );

function ItemView({ item }: { item: Item }) {
  if (item.kind === "scene")
    return item.width ? (
      <div style={{ width: item.width }}>
        <IsoScene {...item.scene} />
      </div>
    ) : (
      <IsoScene {...item.scene} />
    );
  if (item.kind === "floor") return <FactoryFloor {...item.floor} />;
  if (item.kind === "critter") return <Critter {...item.critter} />;
  const Chart = CHARTS[item.chart] as ComponentType<typeof item.props>;
  return (
    <div style={{ width: item.width }}>
      <Chart {...item.props} />
    </div>
  );
}

/** Draws the shots into `root` before it returns. */
export function draw(root: HTMLElement, shots: Shot[]) {
  flushSync(() =>
    createRoot(root).render(
      <main style={css(PAGE_STYLE)}>
        {shots.map((shot) => (
          <section
            key={shot.name}
            data-shot={shot.name}
            data-once={shot.once || undefined}
            className={SHOT_CLASS}
            style={css(SHOT_STYLE)}
          >
            {shot.items.map((item, i) => (
              <ItemView key={i} item={item} />
            ))}
          </section>
        ))}
      </main>,
    ),
  );
}
