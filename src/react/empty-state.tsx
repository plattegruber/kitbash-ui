"use client";

import { type ComponentProps } from "react";
import { EMPTY_STATE, emptyStateHead, type EmptyStateProps as CoreEmptyStateProps } from "../core/ui/empty-state";
import { render, type ReactProps } from "./view";

/** `children` is the actions slot under the text: the button that fills the region. */
export type EmptyStateProps = ReactProps<CoreEmptyStateProps> & Omit<ComponentProps<"div">, "title">;
export function EmptyState({ title, detail, className, children, ...props }: EmptyStateProps) {
  return (
    <div {...props} className={EMPTY_STATE.root(className)}>
      {render(emptyStateHead({ title, detail }))}
      {children && (
        <div data-part="actions" className={EMPTY_STATE.actions}>
          {children}
        </div>
      )}
    </div>
  );
}
