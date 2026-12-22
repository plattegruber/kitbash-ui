"use client";

import { useLayoutEffect, useRef } from "react";
import { taskGraph, type TaskGraphProps as CoreTaskGraphProps } from "../core/charts/task-graph";
import { attachSelect, type SelectHandlers } from "../core/ui/selectable";
import { Chart, type WithClassName } from "./chart";

export type TaskGraphProps = WithClassName<Omit<CoreTaskGraphProps, "selectable">> & SelectHandlers;
/** A dependency graph. With `onSelect`, every node is a button; a node with an `href` is a link. */
export function TaskGraph({ onSelect, className, ...props }: TaskGraphProps) {
  const ref = useRef<HTMLDivElement>(null);
  const handlers = useRef<SelectHandlers>({});
  handlers.current = { onSelect };
  // before the first paint, as in Svelte, so no frame shows a node that does not answer
  useLayoutEffect(() => attachSelect(ref.current!, { onSelect: (id) => handlers.current.onSelect?.(id) }), []);
  return (
    <div ref={ref} className="contents">
      <Chart chart={taskGraph} props={{ ...props, selectable: !!onSelect }} className={className} />
    </div>
  );
}
