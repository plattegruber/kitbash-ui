"use client";

import { type HTMLAttributes } from "react";
import { STAT_ROW, type StatRowOptions } from "../core/ui/stat-row";
import { type ReactProps } from "./view";

export type StatRowProps = ReactProps<StatRowOptions> & HTMLAttributes<HTMLDivElement>;
/** A row of `Stat`s with hairlines between them at every width: two across when narrow, `columns` across when wide. */
export function StatRow({ columns, className, children, ...props }: StatRowProps) {
  return (
    <div {...props} className={STAT_ROW.root(className)}>
      <div data-part="grid" className={STAT_ROW.grid({ columns })}>
        {children}
      </div>
    </div>
  );
}
