"use client";

import { type HTMLAttributes } from "react";
import { badgeClass, badgeTextClass, type BadgeOptions } from "../core/ui/badge";
import { type ReactProps } from "./view";

export type BadgeProps = ReactProps<BadgeOptions> & HTMLAttributes<HTMLSpanElement>;
export function Badge({ tone, variant, className, children, ...props }: BadgeProps) {
  return (
    <span {...props} className={badgeClass({ tone, variant, class: className })}>
      <span className={badgeTextClass(variant)}>{children}</span>
    </span>
  );
}
