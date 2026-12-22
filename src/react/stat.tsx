"use client";

import { type ReactNode } from "react";
import { statClass, statHead, type StatOptions } from "../core/ui/stat";
import { render, type ReactProps } from "./view";

export type StatProps = ReactProps<StatOptions> & {
  /** Slot under the value, typically a <Sparkline />. */ children?: ReactNode;
};
export function Stat({ className, children, ...p }: StatProps) {
  return (
    <div className={statClass(className)}>
      {render(statHead(p))}
      {children}
    </div>
  );
}
