import * as React from "react"

import type { ChartFn } from "./charts/kit"
import { render } from "./render"
import { cn } from "@/lib/utils"

/**
 * Hosts a chart function: measures the width, tracks the pointer, and renders
 * the drawing, its tooltip and a table for screen readers.
 */
export function ChartHost<P>({
  chart,
  props,
  className,
  slot,
}: {
  chart: ChartFn<P>
  props: P
  className?: string
  slot: string
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  const id = React.useId().replace(/[^a-zA-Z0-9]/g, "")
  const [width, setWidth] = React.useState(320)
  const [pointer, setPointer] = React.useState<{
    x: number
    y: number
  } | null>(null)

  React.useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setWidth(Math.max(1, Math.floor(el.clientWidth)))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const { svg, tip, table } = chart(props, { width, pointer, id: `kb${id}` })

  return (
    <div
      ref={ref}
      data-slot={slot}
      className={cn("relative w-full", className)}
      onPointerMove={(e) => {
        const box = e.currentTarget.getBoundingClientRect()
        setPointer({ x: e.clientX - box.left, y: e.clientY - box.top })
      }}
      onPointerLeave={() => setPointer(null)}
    >
      {render(svg)}
      {tip && (
        <div
          aria-hidden
          data-slot="chart-tooltip"
          className={cn(
            "pointer-events-none absolute z-10 grid gap-1 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs whitespace-nowrap shadow-xl",
            tip.flip ? "-translate-x-[calc(100%+8px)]" : "translate-x-2"
          )}
          style={{ left: tip.x, top: tip.y }}
        >
          {tip.title && <div className="font-medium">{tip.title}</div>}
          {tip.rows.map((row, i) => (
            <div key={i} className="flex items-center gap-2">
              {row.color && (
                <span
                  className="size-2.5 shrink-0 rounded-[2px]"
                  style={{ background: row.color }}
                />
              )}
              <span className="text-muted-foreground">{row.label}</span>
              {row.value !== undefined && (
                <span className="ml-auto font-medium tabular-nums">
                  {row.value}
                </span>
              )}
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
                  {table.head.map((cell, i) => (
                    <th key={i}>{cell}</th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {table.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td key={j}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
