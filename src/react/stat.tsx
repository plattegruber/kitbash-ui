"use client";

import { type ReactNode } from "react";
import { icon } from "../core/ui/icon";
import { STAT_HOW, statClass, statParts, type StatOptions } from "../core/ui/stat";
import { Tooltip } from "./tooltip";
import { render, type ReactProps } from "./view";

export type StatProps = ReactProps<StatOptions> & {
  /** Slot under the value, typically a <Sparkline />. */ children?: ReactNode;
};
export function Stat({ className, children, ...p }: StatProps) {
  const { label, figure, note } = statParts(p);
  return (
    <div className={statClass(className)}>
      {p.how ? (
        <div className={STAT_HOW.row}>
          {render(label)}
          <Tooltip content={p.how}>
            <button type="button" data-part="how" aria-label={STAT_HOW.name(p.label)} className={STAT_HOW.button}>
              {render(icon({ name: "info" }))}
            </button>
          </Tooltip>
        </div>
      ) : (
        render(label)
      )}
      {render(figure)}
      {note && render(note)}
      {children}
    </div>
  );
}
