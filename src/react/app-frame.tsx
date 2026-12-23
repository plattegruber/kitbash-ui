"use client";

import { type HTMLAttributes, type ReactNode } from "react";
import { APP_FRAME, type AppFrameOptions } from "../core/ui/frame";
import { type ReactProps } from "./view";

export interface AppFrameProps
  extends ReactProps<AppFrameOptions<ReactNode>>, Omit<HTMLAttributes<HTMLDivElement>, "className"> {}
/** A full-height app layout in which one region scrolls: bar on top, optional aside, content above a pinned dock. */
export function AppFrame({
  bar,
  aside,
  side,
  dock,
  scroll = true,
  landmarks = true,
  className,
  children,
  ...props
}: AppFrameProps) {
  const Bar = landmarks ? "header" : "div";
  const Aside = landmarks ? "aside" : "div";
  const Main = landmarks ? "main" : "div";
  return (
    <div {...props} className={APP_FRAME.root(className)}>
      {bar && (
        <Bar data-part="bar" className={APP_FRAME.bar}>
          {bar}
        </Bar>
      )}
      <div className={APP_FRAME.body}>
        {aside && (
          <Aside data-part="aside" className={APP_FRAME.aside(side)}>
            {aside}
          </Aside>
        )}
        <Main data-part="main" className={APP_FRAME.main}>
          <div
            data-part="content"
            tabIndex={scroll ? 0 : undefined}
            className={scroll ? APP_FRAME.scroll : APP_FRAME.fill}
          >
            {children}
          </div>
          {dock && (
            <div data-part="dock" className={APP_FRAME.dock}>
              {dock}
            </div>
          )}
        </Main>
      </div>
    </div>
  );
}
