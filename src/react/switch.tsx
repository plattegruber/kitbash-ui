"use client";

import { type ComponentProps } from "react";
import { SWITCH, type SwitchOptions } from "../core/ui/switch";

export type SwitchProps = Omit<ComponentProps<"input">, "type" | "onChange" | "checked"> & Omit<SwitchOptions, "class">;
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
