"use client";

import { useId, useState, type HTMLAttributes, type ReactNode } from "react";
import { COLLAPSIBLE, collapsibleIds, type CollapsibleOptions } from "../core/ui/collapsible";
import { icon } from "../core/ui/icon";
import { render, type ReactProps } from "./view";

export type CollapsibleProps = ReactProps<CollapsibleOptions> &
  Omit<HTMLAttributes<HTMLDivElement>, "title"> & {
    /** The heading: what the toggle says. */
    title: ReactNode;
    /** Beside the title, outside the toggle: they stay visible and pressable while the body is closed. */
    actions?: ReactNode;
    /** Under the header, shown closed or open: a line of context, badges. */
    detail?: ReactNode;
    /** Called with the state the reader asked for. When `open` is set, apply it there: the component follows the prop. */
    onOpenChange?: (open: boolean) => void;
  };
/**
 * A section that opens and closes, whose header row also holds actions that stay pressable while it is closed. The
 * toggle is a native `<button>` inside the heading; the body is `hidden` while closed. With no children, the title
 * is shown without a toggle. For a plain section with nothing beside its title, use `Disclosure` (native `<details>`).
 */
export function Collapsible({
  title,
  actions,
  detail,
  open,
  defaultOpen,
  onOpenChange,
  level = 3,
  className,
  children,
  ...props
}: CollapsibleProps) {
  const ids = collapsibleIds(useId());
  const [own, setOwn] = useState(defaultOpen ?? false);
  const shown = open ?? own;
  const Heading = `h${level}` as const;
  const body = children !== undefined && children !== null && children !== false;
  return (
    <div {...props} className={COLLAPSIBLE.root(className)}>
      <div data-part="header" className={COLLAPSIBLE.header}>
        <Heading id={ids.title} className={COLLAPSIBLE.heading}>
          {body ? (
            <button
              type="button"
              aria-expanded={shown}
              aria-controls={ids.body}
              className={COLLAPSIBLE.toggle}
              onClick={() => {
                const next = !shown;
                if (open === undefined) setOwn(next);
                onOpenChange?.(next);
              }}
            >
              {render(icon({ name: "chevron-right", class: COLLAPSIBLE.chevron }))}
              <span data-part="title" className={COLLAPSIBLE.title}>
                {title}
              </span>
            </button>
          ) : (
            <span className={COLLAPSIBLE.still}>
              <span aria-hidden className={COLLAPSIBLE.gap} />
              <span data-part="title" className={COLLAPSIBLE.title}>
                {title}
              </span>
            </span>
          )}
        </Heading>
        {actions && (
          <div data-part="actions" className={COLLAPSIBLE.actions}>
            {actions}
          </div>
        )}
      </div>
      {detail && (
        <div data-part="detail" className={COLLAPSIBLE.detail}>
          {detail}
        </div>
      )}
      {body && (
        <div id={ids.body} data-part="body" hidden={!shown} className={COLLAPSIBLE.body}>
          {children}
        </div>
      )}
    </div>
  );
}
