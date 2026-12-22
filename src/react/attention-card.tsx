"use client";

import { type HTMLAttributes, type ReactNode } from "react";
import {
  ATTENTION,
  attentionLead,
  attentionTitle,
  type AttentionCardOptions,
  type AttentionLead,
} from "../core/ui/attention-card";
import { Collapsible } from "./collapsible";
import { render, type ReactProps } from "./view";

export type AttentionCardProps = ReactProps<AttentionCardOptions> &
  Omit<HTMLAttributes<HTMLElement>, "title"> & {
    /** Under the detail: model, branch, counts (`Badge`s). */
    badges?: ReactNode;
    /**
     * Beside the title, pressable while the body is closed. A function is given the variant of the leading action:
     * `"primary"` on the card that holds the view's one (`primary`), else `"secondary"`.
     */
    actions?: ReactNode | ((lead: AttentionLead) => ReactNode);
    /** Called with the state the reader asked for. When `open` is set, apply it there. */
    onOpenChange?: (open: boolean) => void;
    /** The body that opens and closes: the evidence, the diff, the plan. Left out, the card has no toggle. */
    children?: ReactNode;
  };
/**
 * Something that needs its owner: status lamp, title, detail, badges, actions, and a body that opens and closes. In
 * a queue, set `primary` on one card only (`attentionPrimary(items)` picks it) and give its leading action the
 * variant the `actions` function is given.
 */
export function AttentionCard({
  status,
  title,
  detail,
  primary,
  badges,
  actions,
  open,
  defaultOpen,
  onOpenChange,
  level,
  className,
  children,
  ...props
}: AttentionCardProps) {
  const lead = attentionLead(primary);
  return (
    <article {...props} data-status={status} className={ATTENTION.root(className)}>
      <span aria-hidden className={ATTENTION.edge(status)} />
      <Collapsible
        title={render(attentionTitle({ status, title }))}
        actions={typeof actions === "function" ? actions(lead) : actions}
        detail={
          (detail || badges) && (
            <>
              {detail && (
                <p data-part="text" className={ATTENTION.detail}>
                  {detail}
                </p>
              )}
              {badges && (
                <div data-part="badges" className={ATTENTION.badges}>
                  {badges}
                </div>
              )}
            </>
          )
        }
        open={open}
        defaultOpen={defaultOpen}
        onOpenChange={onOpenChange}
        level={level}
      >
        {children}
      </Collapsible>
    </article>
  );
}
