"use client";

import { useId, type ComponentProps } from "react";
import { fieldIds, fieldNoteId, joinIds, requiredMark } from "../core/ui/field";
import { FIELDSET, type FieldsetOptions } from "../core/ui/fieldset";
import { render, type ReactProps } from "./view";

export type FieldsetProps = ReactProps<FieldsetOptions> & ComponentProps<"fieldset">;
/**
 * A labelled set of controls on a native `<fieldset>`: radios, checkboxes, option cards. The hint or error
 * describes the group; `disabled` disables everything inside. Native attributes pass through.
 */
export function Fieldset({ label, hint, error, required, orientation, className, children, ...props }: FieldsetProps) {
  const ids = fieldIds(useId());
  const note = fieldNoteId(ids, { hasHint: !!hint, hasError: !!error });
  return (
    <fieldset
      {...props}
      aria-describedby={joinIds(props["aria-describedby"], note)}
      className={FIELDSET.root(className)}
    >
      <legend data-part="label" className={FIELDSET.legend}>
        {label}
        {required && render(requiredMark())}
      </legend>
      <div data-part="body" className={FIELDSET.body(orientation)}>
        {children}
      </div>
      {error ? (
        <p id={ids.error} role="alert" data-part="error" className={FIELDSET.error}>
          {error}
        </p>
      ) : (
        hint && (
          <p id={ids.hint} data-part="hint" className={FIELDSET.hint}>
            {hint}
          </p>
        )
      )}
    </fieldset>
  );
}
