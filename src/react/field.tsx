"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { FIELD, fieldIds, requiredMark, wireField, type FieldOptions } from "../core/ui/field";
import { render, type ReactProps } from "./view";

export type FieldProps = ReactProps<FieldOptions> & {
  /** One control. It is found and wired to the label and the message for you, so it needs no `id`. */
  children: ReactNode;
};
/**
 * A labelled form row: label, one control, then a hint or an error. The message describes the control, it is not
 * part of its name. A single Checkbox or Switch has its own label and does not need a Field; put a set of them,
 * or of radios, in a `Fieldset`.
 */
export function Field({ label, hint, error, required, className, children }: FieldProps) {
  const root = useRef<HTMLDivElement>(null);
  const base = useId();
  const ids = fieldIds(base);
  const hasHint = !!hint;
  const hasError = !!error;
  useEffect(() => wireField(root.current!, fieldIds(base), { hasHint, hasError }), [base, hasHint, hasError]);
  return (
    <div ref={root} className={FIELD.root(className)}>
      <label htmlFor={ids.control} data-part="label" className={FIELD.label}>
        {label}
        {required && render(requiredMark())}
      </label>
      {children}
      {error ? (
        <p id={ids.error} role="alert" data-part="error" className={FIELD.error}>
          {error}
        </p>
      ) : (
        hint && (
          <p id={ids.hint} data-part="hint" className={FIELD.hint}>
            {hint}
          </p>
        )
      )}
    </div>
  );
}
