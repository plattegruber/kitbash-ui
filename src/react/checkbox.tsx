"use client";

import { type ComponentProps } from "react";
import { CHECKBOX } from "../core/ui/field";

export interface CheckboxProps extends Omit<ComponentProps<"input">, "type" | "onChange" | "checked"> {
  checked?: boolean;
  onChange?: (checked: boolean) => void;
}
export function Checkbox({ className, children, onChange, ...props }: CheckboxProps) {
  return (
    <label className={CHECKBOX.root(className)}>
      <input {...props} type="checkbox" className={CHECKBOX.input} onChange={(e) => onChange?.(e.target.checked)} />
      <span className={CHECKBOX.box}>
        <svg viewBox="0 0 12 12" aria-hidden className="size-3">
          <path d={CHECKBOX.markPath} fill="none" stroke="currentColor" strokeWidth={2} />
        </svg>
      </span>
      {children}
    </label>
  );
}
