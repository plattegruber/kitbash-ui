import { cn } from "@/lib/utils"
import { render } from "@/lib/kitbash/render"
import { STATUS_META, type Status } from "@/lib/kitbash/status"
import { statusGlyph } from "@/lib/kitbash/ui/status-lamp"

const STATUS_COLOR: Record<Status, string> = {
  idle: "text-muted-foreground",
  queued: "text-status-queued",
  running: "text-status-running",
  blocked: "text-status-blocked",
  failed: "text-destructive",
  done: "text-status-done",
}

/** A status as a shape and a colour, so it reads without either one. */
function StatusIcon({
  status,
  label = STATUS_META[status].label,
  className,
  ...props
}: Omit<React.ComponentProps<"svg">, "children"> & {
  status: Status
  /** Read by screen readers. Pass "" beside visible words that say it. */
  label?: string
}) {
  return (
    <svg
      data-slot="status-icon"
      data-status={status}
      viewBox="0 0 12 12"
      role={label ? "img" : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      className={cn(
        "size-3 shrink-0",
        STATUS_COLOR[status],
        STATUS_META[status].active &&
          "animate-pulse motion-reduce:animate-none",
        className
      )}
      {...props}
    >
      {render(statusGlyph(status))}
    </svg>
  )
}

export { StatusIcon, STATUS_META, type Status }
