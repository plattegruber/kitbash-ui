"use client"

import { ChartHost } from "@/lib/kitbash/chart-host"
import {
  cycleStrip,
  type CycleStripProps as CycleStripChartProps,
} from "@/lib/kitbash/charts/cycle-strip"

type CycleStripProps = CycleStripChartProps & { className?: string }

/** Every unit of work as a dot along time, with p50, p95 and an optional limit. */
function CycleStrip({ className, ...props }: CycleStripProps) {
  return (
    <ChartHost
      slot="cycle-strip"
      chart={cycleStrip}
      props={props}
      className={className}
    />
  )
}

export { CycleStrip, type CycleStripProps }
