"use client";

import { dataTable, tableIntent, type DataTableProps as CoreDataTableProps } from "../core/ui/data-table";
import { render, type ReactProps } from "./view";

export type DataTableProps = ReactProps<Omit<CoreDataTableProps, "selectable">> & {
  /** A sortable header was pressed. Apply it with the core's `nextSort` and `sortRows`. */
  onSort?: (column: string) => void;
  /** Makes rows pressable. */
  onSelect?: (id: string) => void;
};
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
