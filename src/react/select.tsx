"use client";

import { type ComponentProps } from "react";
import { SELECT, type InputOptions } from "../core/ui/field";
import { type ReactProps } from "./view";

export type SelectProps = ReactProps<InputOptions> & Omit<ComponentProps<"select">, "size">;
/** A native `<select>` with Kitbash's border and chevron. Pass `<option>` elements as children. */
export function Select({ invalid, size, width, className, children, ...props }: SelectProps) {
  return (
    <span className={SELECT.root(className, width)}>
      <select
        {...props}
        aria-invalid={invalid ? true : props["aria-invalid"]}
        className={SELECT.select({ invalid, size })}
      >
        {children}
      </select>
      <svg viewBox="0 0 12 12" aria-hidden className={SELECT.chevron}>
        <path d={SELECT.chevronPath} fill="none" stroke="currentColor" strokeWidth={1.5} />
      </svg>
    </span>
  );
}
