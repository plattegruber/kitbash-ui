"use client";

import { useEffect, useRef } from "react";
import {
  attachWorkOrderList,
  workOrderList,
  type WorkOrderListHandlers,
  type WorkOrderListProps as CoreWorkOrderListProps,
} from "../core/ui/work-order-list";
import { render, type ReactProps } from "./view";

export type WorkOrderListProps = ReactProps<Omit<CoreWorkOrderListProps, "selectable">> & WorkOrderListHandlers;
export function WorkOrderList({ onSelect, className, ...p }: WorkOrderListProps) {
  const ref = useRef<HTMLDivElement>(null);
  const handlers = useRef<WorkOrderListHandlers>({});
  handlers.current = { onSelect };
  useEffect(() => attachWorkOrderList(ref.current!, { onSelect: (id) => handlers.current.onSelect?.(id) }), []);
  return <div ref={ref}>{render(workOrderList({ ...p, selectable: !!onSelect, class: className }))}</div>;
}
