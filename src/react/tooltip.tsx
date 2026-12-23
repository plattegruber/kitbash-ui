"use client";

import { type ReactElement, type ReactNode } from "react";
import { Focusable, Tooltip as AriaTooltip, TooltipTrigger } from "react-aria-components";
import { cn } from "../core/cn";
import { TOOLTIP_CLASS, tooltipDelayMs, type TooltipOptions } from "../core/ui/tooltip";
import { type ReactProps } from "./view";

export interface TooltipProps extends ReactProps<TooltipOptions<ReactNode>> {
  /** The trigger: a Kitbash `Button` or any DOM element. A tooltip needs one. */
  children: ReactElement;
}
export function Tooltip({ content, children, openDelay, className }: TooltipProps) {
  return (
    <TooltipTrigger delay={tooltipDelayMs(openDelay)} closeDelay={0}>
      <Focusable>{children as ReactElement<React.DOMAttributes<Element>, string>}</Focusable>
      <AriaTooltip offset={6} className={cn(TOOLTIP_CLASS, "data-entering:animate-enter", className)}>
        {content}
      </AriaTooltip>
    </TooltipTrigger>
  );
}
