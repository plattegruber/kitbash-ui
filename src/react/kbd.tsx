"use client";

import { type HTMLAttributes } from "react";
import { cn } from "../core/cn";
import { KBD_CLASS } from "../core/ui/kbd";

export function Kbd({ className, ...props }: HTMLAttributes<HTMLElement>) {
  return <kbd {...props} className={cn(KBD_CLASS, className)} />;
}
