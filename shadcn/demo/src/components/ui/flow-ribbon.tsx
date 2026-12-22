"use client"

import { ChartHost } from "@/lib/kitbash/chart-host"
import {
  flowRibbon,
  type FlowRibbonProps as FlowRibbonChartProps,
  type FlowStage,
} from "@/lib/kitbash/charts/flow-ribbon"

type FlowRibbonProps = FlowRibbonChartProps & { className?: string }

/** Where work survives from stage to stage, and where it falls out. */
function FlowRibbon({ className, ...props }: FlowRibbonProps) {
  return (
    <ChartHost
      slot="flow-ribbon"
      chart={flowRibbon}
      props={props}
      className={className}
    />
  )
}

export { FlowRibbon, type FlowRibbonProps, type FlowStage }
