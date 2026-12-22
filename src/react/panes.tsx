"use client";

import { useLayoutEffect, useRef, type CSSProperties, type HTMLAttributes } from "react";
import { attachPanes, PANES, type PaneOptions, type PanesOptions } from "../core/ui/panes";
import { type ReactProps } from "./view";

export type PanesProps = ReactProps<PanesOptions> & HTMLAttributes<HTMLDivElement>;
/**
 * Regions side by side that each scroll on their own, in a parent that gives them a height (an `AppFrame` with
 * `scroll={false}`, a `Panel` with `fill`). Put `Pane`s in it. In a box narrower than 48rem they stack and scroll as one.
 */
export function Panes({ columns, className, style, children, ...props }: PanesProps) {
  const grid = useRef<HTMLDivElement>(null);
  // a collapsed pane's track leaves the grid
  useLayoutEffect(() => attachPanes(grid.current!, columns), [columns]);
  return (
    <div {...props} style={{ ...(PANES.style(columns) as CSSProperties), ...style }} className={PANES.root(className)}>
      <div ref={grid} data-part="grid" className={PANES.grid(columns)}>
        {children}
      </div>
    </div>
  );
}

export type PaneProps = ReactProps<PaneOptions> &
  HTMLAttributes<HTMLElement> & {
    /** Names the pane: it becomes a region landmark. */
    label?: string;
  };
/** One region of `Panes`. It scrolls on its own and the keyboard can scroll it (`scroll`, default true). */
export function Pane({ label, scroll = true, collapsed, className, children, ...props }: PaneProps) {
  const Tag = label ? "section" : "div";
  return (
    <Tag
      aria-label={label}
      tabIndex={scroll ? 0 : undefined}
      {...props}
      hidden={collapsed || props.hidden}
      className={PANES.pane({ scroll, class: className })}
    >
      {children}
    </Tag>
  );
}
