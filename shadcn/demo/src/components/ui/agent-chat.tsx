"use client"

import * as React from "react"
import { ArrowUpIcon, SquareIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { chatFrames } from "@/lib/kitbash/chat/chat"
import { chatActivity } from "@/lib/kitbash/chat/chat-activity"
import {
  childrenOf,
  type ChatAnswer,
  type ChatItem,
  type ChatPart,
  type ChatState,
} from "@/lib/kitbash/chat/chat-model"
import { toolNeedsAttention } from "@/lib/kitbash/chat/chat-tool"
import { showMarks } from "@/lib/kitbash/ui/marks"
import { AgentMarkdown } from "@/components/ui/agent-markdown"
import { AgentPlan } from "@/components/ui/agent-plan"
import { AgentQuestion } from "@/components/ui/agent-question"
import { AgentTool } from "@/components/ui/agent-tool"
import { Bubble, BubbleContent } from "@/components/ui/bubble"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Critter } from "@/components/ui/critter"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { Message, MessageAvatar, MessageContent } from "@/components/ui/message"
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller"
import { StatusIcon } from "@/components/ui/status-icon"

/** A chat store's state, rendered at most once per frame however fast text arrives. */
function useAgentChat(store: {
  get: () => ChatState
  subscribe: (listener: (state: ChatState) => void) => () => void
}): ChatState {
  const frames = React.useMemo(() => chatFrames(store), [store])
  return React.useSyncExternalStore(frames.subscribe, frames.get, frames.get)
}

function Part({ part }: { part: ChatPart }) {
  switch (part.type) {
    case "text":
      return <AgentMarkdown text={part.text} />
    case "image":
      return (
        <img
          src={part.src}
          alt={part.alt ?? ""}
          className="max-h-72 rounded-md border"
        />
      )
    case "link":
      return (
        <a
          href={part.href}
          target="_blank"
          rel="noreferrer noopener"
          className="font-medium underline underline-offset-4"
        >
          {showMarks(part.label)}
        </a>
      )
    case "file":
      return <span className="font-mono text-xs">{showMarks(part.name)}</span>
    case "other":
      return <span className="text-muted-foreground">{part.label}</span>
  }
}

function Item({
  item,
  items,
  onAnswer,
}: {
  item: ChatItem
  items: ChatItem[]
  onAnswer?: (questionId: string, answer: ChatAnswer) => void
}) {
  switch (item.kind) {
    case "message":
      return (
        <Bubble variant="ghost">
          <BubbleContent className="grid gap-3">
            {item.parts.map((part, i) => (
              <Part key={i} part={part} />
            ))}
          </BubbleContent>
        </Bubble>
      )
    case "thought":
      return (
        <Collapsible className="text-sm text-muted-foreground">
          <CollapsibleTrigger className="cursor-pointer rounded-sm transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">
            {item.live ? "Thinking…" : "Thought about it"}
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-2 border-l-2 pl-3 whitespace-pre-wrap">
            {item.text}
          </CollapsibleContent>
        </Collapsible>
      )
    case "tool": {
      const inside = childrenOf(items, item.id)
      const questions = items.filter(
        (other) => other.kind === "question" && other.toolId === item.id
      )
      return (
        <>
          <AgentTool
            tool={item}
            attention={
              toolNeedsAttention(item, items) && item.status !== "done"
            }
          >
            {inside.length > 0 &&
              inside.map((child) => (
                <Item
                  key={child.id}
                  item={child}
                  items={items}
                  onAnswer={onAnswer}
                />
              ))}
          </AgentTool>
          {questions.map((question) => (
            <Item
              key={question.id}
              item={question}
              items={items}
              onAnswer={onAnswer}
            />
          ))}
        </>
      )
    }
    case "question":
      return <AgentQuestion question={item} onAnswer={onAnswer} />
    case "notice":
      return (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <StatusIcon status={item.status} label="" />
          {showMarks(item.title)}
        </p>
      )
  }
}

/** What belongs together on screen: one message from the reader, or one stretch of the agent's work. */
function groupItems(items: ChatItem[]) {
  const tools = new Set(
    items.flatMap((item) => (item.kind === "tool" ? [item.id] : []))
  )
  const groups: { id: string; from: "user" | "agent"; items: ChatItem[] }[] = []
  for (const item of items) {
    // drawn with the tool it is about
    if (item.kind === "question" && item.toolId && tools.has(item.toolId))
      continue
    if ("parentId" in item && item.parentId && tools.has(item.parentId))
      continue
    const from =
      item.kind === "message" && item.from === "user" ? "user" : "agent"
    const last = groups.at(-1)
    if (last && last.from === from && from === "agent") last.items.push(item)
    else groups.push({ id: item.id, from, items: [item] })
  }
  return groups
}

/**
 * A whole session with a coding agent, drawn from its state: streamed text,
 * tool calls with their diffs, the plan, and questions answered in place. Feed
 * it a store (`createChat()`, or `createAcpChat()` for the Agent Client
 * Protocol) through `useAgentChat`.
 */
function AgentChat({
  state,
  name,
  onSend,
  onStop,
  onAnswer,
  placeholder = "Ask for something…",
  className,
  ...props
}: Omit<React.ComponentProps<"div">, "children"> & {
  state: ChatState
  /** The agent's name. Its critter is drawn from it. */
  name: string
  onSend?: (text: string) => void
  onStop?: () => void
  onAnswer?: (questionId: string, answer: ChatAnswer) => void
  placeholder?: string
}) {
  const [draft, setDraft] = React.useState("")
  const groups = React.useMemo(() => groupItems(state.items), [state.items])
  const activity = chatActivity(state)
  const working = state.turn === "running"
  const lastAgent = groups.findLast((group) => group.from === "agent")

  const send = () => {
    const text = draft.trim()
    if (!text || working) return
    onSend?.(text)
    setDraft("")
  }

  return (
    <div
      data-slot="agent-chat"
      className={cn("flex min-h-0 min-w-0 flex-col gap-3", className)}
      {...props}
    >
      <MessageScrollerProvider autoScroll>
        <MessageScroller className="min-h-0 flex-1">
          <MessageScrollerViewport>
            <MessageScrollerContent className="gap-6 py-2 pr-2">
              {groups.map((group) => (
                <MessageScrollerItem
                  key={group.id}
                  messageId={group.id}
                  scrollAnchor={group.from === "user"}
                >
                  {group.from === "user" ? (
                    <Message align="end">
                      <MessageContent>
                        {group.items.map((item) =>
                          item.kind === "message" ? (
                            <Bubble key={item.id} align="end">
                              <BubbleContent>
                                {item.parts.map((part, i) =>
                                  part.type === "text" ? (
                                    <p key={i} className="whitespace-pre-wrap">
                                      {part.text}
                                    </p>
                                  ) : (
                                    <Part key={i} part={part} />
                                  )
                                )}
                              </BubbleContent>
                            </Bubble>
                          ) : null
                        )}
                      </MessageContent>
                    </Message>
                  ) : (
                    <Message>
                      <MessageAvatar className="size-9">
                        <Critter
                          name={name}
                          {...(group === lastAgent
                            ? { status: activity.status, pose: activity.pose }
                            : {})}
                        />
                      </MessageAvatar>
                      <MessageContent>
                        {group.items.map((item) => (
                          <Item
                            key={item.id}
                            item={item}
                            items={state.items}
                            onAnswer={onAnswer}
                          />
                        ))}
                      </MessageContent>
                    </Message>
                  )}
                </MessageScrollerItem>
              ))}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton />
        </MessageScroller>
      </MessageScrollerProvider>

      {state.plan && <AgentPlan entries={state.plan} />}

      <form
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <InputGroup>
          <InputGroupTextarea
            aria-label={`Message ${name}`}
            placeholder={placeholder}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault()
                send()
              }
            }}
            className="max-h-40 min-h-12"
          />
          <InputGroupAddon align="block-end">
            <span className="flex min-w-0 items-center gap-2 text-xs font-normal">
              <StatusIcon status={activity.status} label="" />
              <span className="truncate" role="status">
                {activity.status === "blocked"
                  ? "Needs you"
                  : working
                    ? (activity.detail ?? "Working")
                    : "Ready"}
              </span>
            </span>
            {working ? (
              <InputGroupButton
                size="icon-sm"
                variant="secondary"
                aria-label="Stop"
                className="ml-auto"
                onClick={onStop}
              >
                <SquareIcon />
              </InputGroupButton>
            ) : (
              <InputGroupButton
                type="submit"
                size="icon-sm"
                variant="default"
                aria-label="Send"
                // not `disabled`: some shadcn styles fade the whole group for that
                aria-disabled={!draft.trim()}
                className="ml-auto aria-disabled:opacity-50"
              >
                <ArrowUpIcon />
              </InputGroupButton>
            )}
          </InputGroupAddon>
        </InputGroup>
      </form>
    </div>
  )
}

export { AgentChat, useAgentChat }
