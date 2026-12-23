"use client";

import { type HTMLAttributes, type ReactNode } from "react";
import { PANEL, type PanelOptions } from "../core/ui/panel";
import { type ReactProps } from "./view";

export interface PanelProps
  extends ReactProps<PanelOptions<ReactNode>>, Omit<HTMLAttributes<HTMLElement>, "title" | "className"> {}
export function Panel({
  title,
  code,
  actions,
  footer,
  flush,
  grain,
  fill,
  scroll,
  level = 3,
  className,
  children,
  ...props
}: PanelProps) {
  const Heading = `h${level}` as const;
  return (
    <section {...props} className={PANEL.root({ grain, fill, scroll, footer: !!footer, class: className })}>
      {PANEL.ticks.map((c) => (
        <span key={c} aria-hidden className={c} />
      ))}
      {(title || code || actions) && (
        <header data-part="header" className={PANEL.header}>
          {code && (
            <span data-part="code" className={PANEL.code}>
              {code}
            </span>
          )}
          {title && (
            <Heading data-part="title" className={PANEL.title}>
              {title}
            </Heading>
          )}
          {actions && (
            <div data-part="actions" className={PANEL.actions}>
              {actions}
            </div>
          )}
        </header>
      )}
      <div
        data-part="body"
        tabIndex={scroll ? 0 : undefined}
        className={PANEL.body({ flush, fill, scroll, footer: !!footer })}
      >
        {children}
      </div>
      {footer && (
        <footer data-part="footer" className={PANEL.footer}>
          {footer}
        </footer>
      )}
    </section>
  );
}
