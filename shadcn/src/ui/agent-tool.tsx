"use client"

import * as React from "react"
import {
  BrainIcon,
  ChevronRightIcon,
  FileTextIcon,
  FolderIcon,
  GlobeIcon,
  PencilIcon,
  SearchIcon,
  TerminalIcon,
  Trash2Icon,
  WrenchIcon,
} from "lucide-react"

import { cn } from "@/lib/utils"
import type { ChatTool } from "@/lib/kitbash/chat/chat-model"
import { diffLines, diffStat } from "@/lib/kitbash/ui/diff"
import { showMarks } from "@/lib/kitbash/ui/marks"
import { AgentMarkdown } from "@/components/ui/agent-markdown"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { STATUS_META, StatusIcon } from "@/components/ui/status-icon"

const TOOL_ICON: Record<string, React.ComponentType> = {
  read: FileTextIcon,
  edit: PencilIcon,
  delete: Trash2Icon,
  move: FolderIcon,
  search: SearchIcon,
  execute: TerminalIcon,
  think: BrainIcon,
  fetch: GlobeIcon,
}

/** A file change, line by line. `oldText` is null for a new file. */
function AgentDiff({
  path,
  oldText,
  newText,
  className,
  ...props
}: Omit<React.ComponentProps<"div">, "children"> & {
  path: string
  oldText: string | null
  newText: string
}) {
  const hunks = React.useMemo(
    () => diffLines(oldText, newText),
    [oldText, newText]
  )
  const { added, removed } = diffStat(hunks)

  return (
    <div
      data-slot="agent-diff"
      className={cn("overflow-hidden rounded-md border text-xs", className)}
      {...props}
    >
      <div className="flex items-center gap-2 border-b bg-muted/50 px-3 py-2">
        <span className="min-w-0 truncate font-mono" title={showMarks(path)}>
          {showMarks(path)}
        </span>
        <span className="ml-auto shrink-0 tabular-nums">
          <span className="text-status-done">+{added}</span>{" "}
          <span className="text-destructive">−{removed}</span>
        </span>
      </div>
      <div
        tabIndex={0}
        role="group"
        aria-label={`Changes to ${showMarks(path)}`}
        className="max-h-72 overflow-auto py-1 font-mono leading-relaxed outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
      >
        <div className="w-max min-w-full">
          {hunks.map((hunk, i) => (
            <div
              key={i}
              className="not-first:mt-1 not-first:border-t not-first:pt-1"
            >
              {hunk.lines.map((line, j) => (
                <div
                  key={j}
                  data-kind={line.kind}
                  className="flex data-[kind=add]:bg-status-done/10 data-[kind=remove]:bg-destructive/10"
                >
                  <span className="w-9 shrink-0 pr-2 text-right text-muted-foreground tabular-nums select-none">
                    {line.newNo ?? line.oldNo}
                  </span>
                  <span className="w-4 shrink-0 text-muted-foreground select-none">
                    {line.kind === "add"
                      ? "+"
                      : line.kind === "remove"
                        ? "−"
                        : ""}
                  </span>
                  <span className="pr-3 whitespace-pre">
                    {showMarks(line.text)}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/**
 * One tool call: a row that opens to the evidence. It opens by itself when the
 * tool failed or is waiting on the reader, until the reader decides otherwise.
 */
function AgentTool({
  tool,
  attention = tool.status === "failed" || tool.status === "blocked",
  children,
  className,
  ...props
}: Omit<React.ComponentProps<"div">, "children"> & {
  tool: ChatTool
  /** Something in here needs the reader: open unless they closed it. */
  attention?: boolean
  /** What ran inside this tool (a subagent's own calls). */
  children?: React.ReactNode
}) {
  const [chosen, setChosen] = React.useState<boolean | null>(null)
  const Icon = TOOL_ICON[tool.toolKind] ?? WrenchIcon
  const parts = tool.content.filter(
    (part) => part.type === "diff" || part.parts.some((p) => p.type === "text")
  )
  const hasBody = parts.length > 0 || !!children
  const title = showMarks(tool.title)
  const status = tool.note ?? STATUS_META[tool.status].label

  const row = (
    <>
      <span className="shrink-0 text-muted-foreground [&_svg]:size-4">
        <Icon />
      </span>
      <span
        className={cn(
          "min-w-0 truncate",
          tool.toolKind === "execute" ? "font-mono text-xs" : "font-medium"
        )}
      >
        {title}
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
        <StatusIcon status={tool.status} label="" />
        {status}
      </span>
    </>
  )
  const rowClass = "flex w-full min-w-0 items-center gap-2 px-3 py-2 text-left"

  return (
    <div
      data-slot="agent-tool"
      data-status={tool.status}
      className={cn(
        "w-full min-w-0 rounded-lg border bg-card text-sm text-card-foreground data-[dropped]:opacity-60",
        className
      )}
      data-dropped={tool.dropped || undefined}
      {...props}
    >
      {hasBody ? (
        <Collapsible open={chosen ?? attention} onOpenChange={setChosen}>
          <CollapsibleTrigger
            className={cn(
              rowClass,
              "group/agent-tool cursor-pointer rounded-lg transition-colors outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50"
            )}
          >
            {row}
            <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-aria-expanded/agent-tool:rotate-90" />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="grid min-w-0 gap-3 border-t p-3">
              {parts.map((part, i) =>
                part.type === "diff" ? (
                  <AgentDiff
                    key={i}
                    path={part.path}
                    oldText={part.oldText}
                    newText={part.newText}
                  />
                ) : (
                  part.parts.map(
                    (p, j) =>
                      p.type === "text" && (
                        <AgentMarkdown
                          key={`${i}-${j}`}
                          text={p.text}
                          className="min-w-0"
                        />
                      )
                  )
                )
              )}
              {children}
            </div>
          </CollapsibleContent>
        </Collapsible>
      ) : (
        <div className={rowClass}>{row}</div>
      )}
    </div>
  )
}

export { AgentTool, AgentDiff }
