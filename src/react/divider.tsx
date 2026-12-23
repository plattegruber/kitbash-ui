"use client";

import { type HTMLAttributes } from "react";
import { DIVIDER, type DividerOptions } from "../core/ui/divider";
import { type ReactProps } from "./view";

export type DividerProps = ReactProps<DividerOptions> & Omit<HTMLAttributes<HTMLElement>, "children">;
export function Divider({ label, className, ...props }: DividerProps) {
  if (!label) return <hr {...props} className={DIVIDER.rule(className)} />;
  return (
    <div role="separator" aria-label={label} {...props} className={DIVIDER.root(className)}>
      <span data-part="label" aria-hidden className={DIVIDER.label}>
        {label}
      </span>
    </div>
  );
}
