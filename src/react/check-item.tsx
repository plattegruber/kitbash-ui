"use client";

import { useId, type ComponentProps, type ReactNode } from "react";
import { CHECK_ITEM, checkItemHref, checkItemIds, type CheckItemOptions } from "../core/ui/check-item";
import { isPlainClick } from "../core/ui/external-link";
import { CHECKBOX, joinIds } from "../core/ui/field";
import { type ReactProps } from "./view";

export type CheckItemProps = ReactProps<CheckItemOptions> &
  Omit<ComponentProps<"input">, "type" | "onChange" | "checked" | "title" | "value" | "children"> & {
    checked?: boolean;
    onChange?: (checked: boolean) => void;
    /** Opens the title's link in the app's own way (a router): called with the target on an ordinary click. */
    onOpen?: (href: string) => void;
    /** The row's one action, at its end: a `Button` with `size="sm"`, a `Menu`. */
    children?: ReactNode;
  };
/**
 * One row of a checklist: a checkbox, a title that may be a link, a detail line, a figure and one action. What a native
 * checkbox takes (`name`, `disabled`, `defaultChecked`) goes to the checkbox.
 */
export function CheckItem({
  title,
  href,
  schemes,
  detail,
  value,
  onChange,
  onOpen,
  className,
  children,
  ...props
}: CheckItemProps) {
  const ids = checkItemIds(useId());
  const target = checkItemHref({ href, schemes });
  const control = props.id ?? ids.control;
  return (
    <div className={CHECK_ITEM.root(className)}>
      <span className={CHECK_ITEM.check}>
        <input
          aria-labelledby={ids.title}
          {...props}
          id={control}
          type="checkbox"
          data-part="check"
          aria-describedby={joinIds(props["aria-describedby"], detail && ids.detail)}
          className={CHECKBOX.input}
          onChange={(e) => onChange?.(e.target.checked)}
        />
        <span className={CHECKBOX.box}>
          <svg viewBox="0 0 12 12" aria-hidden className="size-3">
            <path d={CHECKBOX.markPath} fill="none" stroke="currentColor" strokeWidth={2} />
          </svg>
        </span>
      </span>
      <div className={CHECK_ITEM.body}>
        {target === null ? (
          <label id={ids.title} htmlFor={control} data-part="title" className={CHECK_ITEM.title(false)}>
            {title}
          </label>
        ) : (
          <a
            id={ids.title}
            href={target}
            data-part="title"
            className={CHECK_ITEM.title(true)}
            onClick={(e) => {
              if (!onOpen || !isPlainClick(e.nativeEvent)) return;
              e.preventDefault();
              onOpen(target);
            }}
          >
            {title}
          </a>
        )}
        {detail && (
          <span id={ids.detail} data-part="detail" className={CHECK_ITEM.detail}>
            {detail}
          </span>
        )}
      </div>
      {value && (
        <span data-part="value" className={CHECK_ITEM.value}>
          {value}
        </span>
      )}
      {children && (
        <div data-part="action" className={CHECK_ITEM.action}>
          {children}
        </div>
      )}
    </div>
  );
}
