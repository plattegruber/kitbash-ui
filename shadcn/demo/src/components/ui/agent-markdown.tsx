import * as React from "react"

import { cn } from "@/lib/utils"
import {
  parseMarkdown,
  type MdBlock,
  type MdInline,
} from "@/lib/kitbash/ui/markdown"

function Inline({ nodes }: { nodes: MdInline[] }): React.ReactNode {
  return nodes.map((node, i) => {
    switch (node.kind) {
      case "text":
        return node.text
      case "code":
        return (
          <code
            key={i}
            className="rounded bg-muted px-[0.3rem] py-[0.15rem] font-mono text-[0.9em]"
          >
            {node.text}
          </code>
        )
      case "em":
        return (
          <em key={i}>
            <Inline nodes={node.children} />
          </em>
        )
      case "strong":
        return (
          <strong key={i} className="font-semibold">
            <Inline nodes={node.children} />
          </strong>
        )
      case "del":
        return (
          <del key={i}>
            <Inline nodes={node.children} />
          </del>
        )
      case "link":
        return (
          <a
            key={i}
            href={node.href}
            title={node.title}
            target="_blank"
            rel="noreferrer noopener"
            className="font-medium underline underline-offset-4"
          >
            <Inline nodes={node.children} />
          </a>
        )
      case "image":
        return (
          <img
            key={i}
            src={node.src}
            alt={node.alt}
            title={node.title}
            className="max-w-full rounded-md border"
          />
        )
      case "break":
        return <br key={i} />
    }
  })
}

function Blocks({
  blocks,
  tight,
}: {
  blocks: MdBlock[]
  tight?: boolean
}): React.ReactNode {
  return blocks.map((block, i) => {
    switch (block.kind) {
      case "paragraph":
        return tight ? (
          <Inline key={i} nodes={block.children} />
        ) : (
          <p key={i}>
            <Inline nodes={block.children} />
          </p>
        )
      case "heading":
        return (
          <p
            key={i}
            role="heading"
            aria-level={Math.min(6, block.depth + 2)}
            className="font-semibold tracking-tight"
          >
            <Inline nodes={block.children} />
          </p>
        )
      case "code":
        return <AgentOutput key={i}>{block.code}</AgentOutput>
      case "quote":
        return (
          <blockquote
            key={i}
            className="grid gap-3 border-l-2 pl-4 text-muted-foreground"
          >
            <Blocks blocks={block.children} />
          </blockquote>
        )
      case "list": {
        const List = block.ordered ? "ol" : "ul"
        return (
          <List
            key={i}
            start={block.start}
            className={cn(
              "ml-5 grid gap-1.5",
              block.ordered ? "list-decimal" : "list-disc"
            )}
          >
            {block.items.map((item, j) => (
              <li key={j}>
                {item.checked !== undefined && (
                  <input
                    type="checkbox"
                    checked={item.checked}
                    readOnly
                    disabled
                    className="mr-2 align-middle"
                  />
                )}
                <Blocks blocks={item.children} tight={block.tight} />
              </li>
            ))}
          </List>
        )
      }
      case "rule":
        return <hr key={i} />
      case "table":
        return (
          <div key={i} className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  {block.head.map((cell, j) => (
                    <th
                      key={j}
                      className="p-2 font-medium"
                      style={{ textAlign: block.align[j] ?? "left" }}
                    >
                      <Inline nodes={cell} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, j) => (
                  <tr key={j} className="border-b last:border-0">
                    {row.map((cell, k) => (
                      <td
                        key={k}
                        className="p-2"
                        style={{ textAlign: block.align[k] ?? "left" }}
                      >
                        <Inline nodes={cell} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
    }
  })
}

/**
 * Markdown an agent wrote, safe while it is still arriving: raw HTML stays
 * text, and only http, https and mailto links become links.
 */
function AgentMarkdown({
  text,
  className,
  ...props
}: Omit<React.ComponentProps<"div">, "children"> & { text: string }) {
  const blocks = React.useMemo(() => parseMarkdown(text), [text])
  return (
    <div
      data-slot="agent-markdown"
      className={cn("grid gap-3 text-sm leading-relaxed", className)}
      {...props}
    >
      <Blocks blocks={blocks} />
    </div>
  )
}

/** Code, command output or a log, scrolled inside its own box. */
function AgentOutput({ className, ...props }: React.ComponentProps<"pre">) {
  return (
    <pre
      data-slot="agent-output"
      tabIndex={0}
      className={cn(
        "max-h-72 overflow-auto rounded-md border bg-muted/50 p-3 font-mono text-xs leading-relaxed outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        className
      )}
      {...props}
    />
  )
}

export { AgentMarkdown, AgentOutput }
