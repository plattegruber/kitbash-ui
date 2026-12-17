import { cn } from "../cn";
import { STATUS_META, type Status } from "../status";
import { cursor } from "./cursor";
import { identityPlate } from "./identity-plate";
import { meter } from "./meter";
import { statusLamp } from "./status-lamp";
import { h, type VNode } from "../vnode";

export interface AgentCardProps {
  /** Unique name; also seeds the identity plate. */
  name: string;
  /** What this worker does: "Implementer", "Reviewer", a model id. */
  role?: string;
  status: Status;
  /** What it is doing right now, in one line. */
  task?: string;
  /** 0–1 progress on the current task. Omit when unknown. */
  progress?: number;
  /** Up to ~3 small facts for the footer: tokens, cost, elapsed. */
  meta?: { label: string; value: string }[];
  /** Drawn in place of the identity plate, in its 32 px box: `critter({ name, status, frame: "plate" })` shows the worker as its critter. */
  figure?: VNode;
  class?: string;
}

/** One worker (an agent, a runner, a human) and what it is doing. */
export function agentCard({
  name,
  role,
  status,
  task,
  progress,
  meta,
  figure,
  class: className,
}: AgentCardProps): VNode {
  const s = STATUS_META[status];
  return h(
    "article",
    {
      class: cn(
        "group relative flex flex-col gap-3 rounded-sm border bg-surface p-3 transition-[border-color,box-shadow,transform] duration-150 ease-snap",
        "hover:-translate-x-px hover:-translate-y-px hover:border-ink hover:shadow-plate",
        status === "failed" ? "border-fail" : status === "blocked" ? "border-warn" : "border-line",
        className,
      ),
    },
    h(
      "header",
      { class: "flex items-center gap-2.5" },
      figure ?? identityPlate({ name, active: s.active }),
      h(
        "div",
        { class: "min-w-0 flex-1" },
        h("div", { "data-part": "name", class: "num truncate text-sm leading-5 font-medium text-ink" }, name),
        role && h("div", { "data-part": "role", class: "label truncate text-ink-3" }, role),
      ),
      statusLamp({ status }),
    ),
    h(
      "p",
      { class: cn("num line-clamp-2 min-h-8 text-xs leading-4", task ? "text-ink-2" : "text-ink-3") },
      task ?? "No task assigned",
      s.active && cursor(),
    ),
    progress !== undefined &&
      meter({
        size: "sm",
        value: progress,
        tone: s.tone === "neutral" ? "info" : s.tone,
        active: s.active,
        label: `${name} progress`,
        hideLabel: true,
      }),
    meta &&
      meta.length > 0 &&
      h(
        "dl",
        { class: "flex gap-4 border-t border-line pt-2" },
        meta.map((m) =>
          h(
            "div",
            { key: m.label, class: "min-w-0" },
            h("dt", { class: "label text-ink-3" }, m.label),
            h("dd", { class: "num truncate text-xs text-ink" }, m.value),
          ),
        ),
      ),
  );
}
