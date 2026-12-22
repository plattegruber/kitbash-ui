"use client"

import { ChartHost } from "@/lib/kitbash/chart-host"
import {
  runTape,
  type RunTapeProps as RunTapeChartProps,
  type Run,
} from "@/lib/kitbash/charts/run-tape"

type RunTapeProps = RunTapeChartProps & { className?: string }

/** Recent runs, one bar each: height is duration, texture and colour are the outcome. */
function RunTape({ className, ...props }: RunTapeProps) {
  return (
    <ChartHost
      slot="run-tape"
      chart={runTape}
      props={props}
      className={className}
    />
  )
}

export { RunTape, type RunTapeProps, type Run }
