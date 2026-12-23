"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { CHART_TIP_CLASS, type ChartFn, type ChartOptions } from "../core/charts/kit";
import { cn } from "../core/cn";
import { render, type ReactProps } from "./view";

export type WithClassName<P> = P & { className?: string };

export type ChartProps<P> = ReactProps<ChartOptions<P>>;
/**
 * Hosts any core chart function: measures the available width, tracks the pointer, and renders the drawing,
 * the hover readout and the screen-reader table the function returns. Use it for your own `ChartFn`s too.
 */
export function Chart<P>({ chart, props, className }: ChartProps<P>) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [width, setWidth] = useState(320);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setWidth(Math.max(1, Math.floor(el.clientWidth)));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { svg, tip, table } = chart(props, { width, pointer, id: `bl${id}` });
  return (
    <div
      ref={ref}
      className={cn("relative w-full", className)}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setPointer({ x: e.clientX - r.left, y: e.clientY - r.top });
      }}
      onPointerLeave={() => setPointer(null)}
    >
      {render(svg)}
      {tip && (
        <div
          aria-hidden
          className={cn(CHART_TIP_CLASS, tip.flip ? "-translate-x-[calc(100%+8px)]" : "translate-x-2")}
          style={{ left: tip.x, top: tip.y }}
        >
          {tip.title && <div className="opacity-70">{tip.title}</div>}
          {tip.rows.map((row, i) => (
            <div key={i} className="flex items-center gap-1.5">
              {row.color && <span className="inline-block h-0.5 w-2.5" style={{ background: row.color }} />}
              <span>{row.label}</span>
              {row.value !== undefined && <span className="ml-auto pl-3 font-semibold">{row.value}</span>}
            </div>
          ))}
        </div>
      )}
      {table && (
        <div className="sr-only">
          <table>
            <caption>{table.caption}</caption>
            {table.head && (
              <thead>
                <tr>
                  {table.head.map((c, i) => (
                    <th key={i}>{c}</th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {table.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j}>{c}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Make a component from a core chart function. */
export const chartComponent = <P,>(chart: ChartFn<P>) =>
  function KitbashChart({ className, ...props }: WithClassName<P>) {
    return <Chart chart={chart} props={props as P} className={className} />;
  };
