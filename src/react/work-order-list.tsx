"use client";

import {
  workOrderList,
  type WorkOrderListHandlers,
  type WorkOrderListProps as CoreWorkOrderListProps,
} from "../core/ui/work-order-list";
import { render, type ReactProps } from "./view";

export type WorkOrderListProps = ReactProps<Omit<CoreWorkOrderListProps, "selectable">> & WorkOrderListHandlers;
export function WorkOrderList({ onSelect, className, ...p }: WorkOrderListProps) {
  return (
    <div
      onClick={(e) => {
        const id = (e.target as HTMLElement).closest<HTMLElement>("[data-id]")?.dataset.id;
        if (id && onSelect) onSelect(id);
      }}
    >
      {render(workOrderList({ ...p, selectable: !!onSelect, class: className }))}
    </div>
  );
}
