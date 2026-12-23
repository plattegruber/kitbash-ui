"use client";

import { type ReactElement, type ReactNode } from "react";
import { Focusable, Tooltip as AriaTooltip, TooltipTrigger } from "react-aria-components";
import { cn } from "../core/cn";
import { TOOLTIP_CLASS } from "../core/ui/tooltip";

export interface TooltipProps {
  /** Tooltip text. */
  content: ReactNode;
  /** The trigger: a Kitbash `Button` or any DOM element. */
  children: ReactElement;
  delay?: number;
  className?: string;
}
export function Tooltip({ content, children, delay = 300, className }: TooltipProps) {
  return (
    <TooltipTrigger delay={delay} closeDelay={0}>
      <Focusable>{children as ReactElement<React.DOMAttributes<Element>, string>}</Focusable>
      <AriaTooltip offset={6} className={cn(TOOLTIP_CLASS, "data-entering:animate-enter", className)}>
        {content}
      </AriaTooltip>
    </TooltipTrigger>
  );
}
