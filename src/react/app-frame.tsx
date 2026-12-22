"use client";

import { type HTMLAttributes, type ReactNode } from "react";
import { FRAME, type FrameSide } from "../core/ui/frame";

export interface AppFrameProps extends HTMLAttributes<HTMLDivElement> {
  /** Top bar: the title, a status lamp, a menu. */
  bar?: ReactNode;
  /** Side column, shown from `md:` up (a session list). On a phone put the same content in a `Dialog` sheet. */
  aside?: ReactNode;
  /** Which edge the aside sits on. Default "left". */
  side?: FrameSide;
  /** Pinned under the content: a composer, a save bar. */
  dock?: ReactNode;
  /** The content region scrolls. Default true; false when the child brings its own scroller (a `ScrollFollow`) and should fill the region. */
  scroll?: boolean;
  /** Draw the bar, the aside and the main column as page landmarks. Default true; false for a frame shown inside another page. */
  landmarks?: boolean;
}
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
    <div {...props} className={FRAME.root(className)}>
      {bar && (
        <Bar data-part="bar" className={FRAME.bar}>
          {bar}
        </Bar>
      )}
      <div className={FRAME.body}>
        {aside && (
          <Aside data-part="aside" className={FRAME.aside(side)}>
            {aside}
          </Aside>
        )}
        <Main data-part="main" className={FRAME.main}>
          <div data-part="content" tabIndex={scroll ? 0 : undefined} className={scroll ? FRAME.scroll : FRAME.fill}>
            {children}
          </div>
          {dock && (
            <div data-part="dock" className={FRAME.dock}>
              {dock}
            </div>
          )}
        </Main>
      </div>
    </div>
  );
}
