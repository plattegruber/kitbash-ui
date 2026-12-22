"use client"

import * as React from "react"
import { ChevronRightIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import type { ChatPlanEntry } from "@/lib/kitbash/chat/chat-model"
import { planProgress } from "@/lib/kitbash/chat/chat-plan"
import { showMarks } from "@/lib/kitbash/ui/marks"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { StatusIcon } from "@/components/ui/status-icon"

/** What the agent means to do: one row with the current step, open for the rest. */
function AgentPlan({
  entries,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Collapsible>, "children"> & {
  entries: ChatPlanEntry[]
}) {
  const { done, total, current } = planProgress(entries)
  if (!total) return null

  return (
    <Collapsible
      data-slot="agent-plan"
      className={cn("rounded-lg border bg-card text-sm", className)}
      {...props}
    >
      <CollapsibleTrigger className="group/agent-plan flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <StatusIcon status={current?.status ?? "done"} label="" />
        <span className="min-w-0 truncate">
          {current ? showMarks(current.title) : "Plan finished"}
        </span>
        <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">
          {done} of {total}
        </span>
        <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-aria-expanded/agent-plan:rotate-90" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ol className="grid gap-2 border-t p-3">
          {entries.map((entry, i) => (
            <li
              key={i}
              aria-current={entry.status === "running" ? "step" : undefined}
              data-status={entry.status}
              className="flex items-start gap-2 data-[status=done]:text-muted-foreground"
            >
              <StatusIcon status={entry.status} className="mt-1" />
              <span className="min-w-0">{showMarks(entry.title)}</span>
            </li>
          ))}
        </ol>
      </CollapsibleContent>
    </Collapsible>
  )
}

export { AgentPlan }
