"use client";

import {
  dataTable,
  tableIntent,
  type DataTableHandlers,
  type DataTableProps as CoreDataTableProps,
} from "../core/ui/data-table";
import { render, type ReactProps } from "./view";

export type DataTableProps = ReactProps<Omit<CoreDataTableProps, "selectable">> & DataTableHandlers;
export function DataTable({ onSort, onSelect, className, ...p }: DataTableProps) {
  return (
    <div
      onClick={(e) => {
        const intent = tableIntent(e.target);
        if (intent && "sort" in intent) onSort?.(intent.sort);
        else if (intent) onSelect?.(intent.select);
      }}
    >
      {render(dataTable({ ...p, selectable: !!onSelect, class: className }))}
    </div>
  );
}
