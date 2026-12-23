"use client";

import { type ComponentProps } from "react";
import { SWITCH } from "../core/ui/switch";

export interface SwitchProps extends Omit<ComponentProps<"input">, "type" | "onChange" | "checked"> {
  checked?: boolean;
  onChange?: (checked: boolean) => void;
}
export function Switch({ className, children, onChange, ...props }: SwitchProps) {
  return (
    <label className={SWITCH.root(className)}>
      <input
        {...props}
        type="checkbox"
        role="switch"
        className={SWITCH.input}
        onChange={(e) => onChange?.(e.target.checked)}
      />
      <span className={SWITCH.track}>
        <span className={SWITCH.handle} />
      </span>
      {children}
    </label>
  );
}
