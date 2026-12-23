"use client";

import { type HTMLAttributes } from "react";
import { DIVIDER, dividerClass, type DividerOptions } from "../core/ui/divider";
import { type ReactProps } from "./view";

export type DividerProps = ReactProps<DividerOptions> &
  Omit<HTMLAttributes<HTMLElement>, "children"> & {
    /** A caption in the middle of the rule ("Today"). Without one it is a plain `<hr>`. */
    label?: string;
  };
export function Divider({ label, className, ...props }: DividerProps) {
  if (!label) return <hr {...props} className={dividerClass({ class: className })} />;
  return (
    <div role="separator" aria-label={label} {...props} className={DIVIDER.root(className)}>
      <span data-part="label" aria-hidden className={DIVIDER.label}>
        {label}
      </span>
    </div>
  );
}
