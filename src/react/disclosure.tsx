"use client";

import { useRef, type ComponentProps, type ReactNode } from "react";
import { DISCLOSURE, isSummaryPress, type DisclosureOptions } from "../core/ui/disclosure";
import { icon } from "../core/ui/icon";
import { render, type ReactProps } from "./view";

export type DisclosureProps = ReactProps<DisclosureOptions<ReactNode>> &
  Omit<ComponentProps<"details">, "open" | "onToggle" | "className">;
/**
 * A section that opens and closes, on native `<details>`. Native attributes pass through: give several the same
 * `name` and the browser keeps only one of them open.
 */
export function Disclosure({
  summary,
  open,
  defaultOpen,
  onOpenChange,
  className,
  children,
  ...props
}: DisclosureProps) {
  // what the element was last known to be, so only a change the reader (or the browser) made is reported
  const known = useRef(open ?? defaultOpen ?? false);
  return (
    <details
      {...props}
      open={open ?? defaultOpen}
      className={DISCLOSURE.root(className)}
      onToggle={(e) => {
        // the browser also toggles by itself (find-in-page, a `name` group); a change the prop asked for is not news
        const now = e.currentTarget.open;
        if (now === (open ?? known.current)) return;
        known.current = now;
        onOpenChange?.(now);
      }}
    >
      <summary
        className={DISCLOSURE.summary}
        onClick={(e) => {
          // a link or a button inside the summary keeps its own press, as it does when the browser decides
          if (open === undefined || !isSummaryPress(e)) return;
          // controlled: the press is a request, the app decides
          e.preventDefault();
          onOpenChange?.(!open);
        }}
      >
        {render(icon({ name: "chevron-right", class: DISCLOSURE.chevron }))}
        <span data-part="summary" className={DISCLOSURE.label}>
          {summary}
        </span>
      </summary>
      <div data-part="body" className={DISCLOSURE.body}>
        {children}
      </div>
    </details>
  );
}
