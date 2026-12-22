"use client"

import * as React from "react"

import { ChartHost } from "@/lib/kitbash/chart-host"
import {
  taskGraph,
  type TaskGraphProps as TaskGraphChartProps,
  type TaskNode,
} from "@/lib/kitbash/charts/task-graph"
import { attachSelect } from "@/lib/kitbash/ui/selectable"

type TaskGraphProps = Omit<TaskGraphChartProps, "selectable"> & {
  className?: string
  /** With this, every node is a button that reports its id. */
  onSelect?: (id: string) => void
}

/** Tasks and what they wait for. Stacks top to bottom when it is narrow. */
function TaskGraph({ className, onSelect, ...props }: TaskGraphProps) {
  const ref = React.useRef<HTMLDivElement>(null)
  const select = React.useRef(onSelect)
  React.useLayoutEffect(() => {
    select.current = onSelect
  })
  React.useLayoutEffect(
    () =>
      attachSelect(ref.current!, { onSelect: (id) => select.current?.(id) }),
    []
  )

  return (
    <div ref={ref} className="contents">
      <ChartHost
        slot="task-graph"
        chart={taskGraph}
        props={{ ...props, selectable: !!onSelect }}
        className={className}
      />
    </div>
  )
}

export { TaskGraph, type TaskGraphProps, type TaskNode }
