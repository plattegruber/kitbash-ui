"use client";

import { type ComponentProps } from "react";
import { CALLOUT, calloutHead, calloutRole, type CalloutProps as CoreCalloutProps } from "../core/ui/callout";
import { render, type ReactProps } from "./view";

/** `children` is the actions slot after the text: a retry button, a link. */
export type CalloutProps = ReactProps<CoreCalloutProps> & Omit<ComponentProps<"div">, "title">;
export function Callout({ status, title, detail, live = true, className, children, ...props }: CalloutProps) {
  return (
    <div role={live ? calloutRole(status) : undefined} {...props} className={CALLOUT.root(status, className)}>
      {render(calloutHead({ status, title, detail }))}
      {children && (
        <div data-part="actions" className={CALLOUT.actions}>
          {children}
        </div>
      )}
    </div>
  );
}
