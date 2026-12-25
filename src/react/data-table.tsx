"use client";

import { useEffect, useRef } from "react";
import {
  attachDataTable,
  dataTable,
  type DataTableHandlers,
  type DataTableProps as CoreDataTableProps,
} from "../core/ui/data-table";
import { render, type ReactProps } from "./view";

export type DataTableProps = ReactProps<Omit<CoreDataTableProps, "selectable">> & DataTableHandlers;
export function DataTable({ onSort, onSelect, className, ...p }: DataTableProps) {
  const ref = useRef<HTMLDivElement>(null);
  const handlers = useRef<DataTableHandlers>({});
  handlers.current = { onSort, onSelect };
  useEffect(
    () =>
      attachDataTable(ref.current!, {
        onSort: (column) => handlers.current.onSort?.(column),
        onSelect: (id) => handlers.current.onSelect?.(id),
      }),
    [],
  );
  return <div ref={ref}>{render(dataTable({ ...p, selectable: !!onSelect, class: className }))}</div>;
}
