"use client";

import { type ComponentProps } from "react";
import { CHOICE, type ChoiceOptions } from "../core/ui/choice";
import { CHECKBOX } from "../core/ui/field";
import { RADIO } from "../core/ui/radio";
import { type ReactProps } from "./view";

export type ChoiceProps = ReactProps<ChoiceOptions> & Omit<ComponentProps<"input">, "type" | "title" | "children">;
/**
 * An option card: a title and a line of description on a row you can press anywhere. It is a native radio
 * (cards sharing a `name` are one choice) or, with `type="checkbox"`, a native checkbox; every input attribute
 * passes through. Put a set of them in a `Fieldset`.
 */
export function Choice({ type = "radio", title, description, className, ...props }: ChoiceProps) {
  return (
    <label className={CHOICE.root(className)}>
      <input {...props} type={type} className={CHOICE.input} />
      <span className={CHOICE.mark(type)}>
        {type === "radio" ? (
          <span className={RADIO.dot} />
        ) : (
          <svg viewBox="0 0 12 12" aria-hidden className="size-3">
            <path d={CHECKBOX.markPath} fill="none" stroke="currentColor" strokeWidth={2} />
          </svg>
        )}
      </span>
      <span className={CHOICE.body}>
        <span data-part="title" className={CHOICE.title}>
          {title}
        </span>
        {description && (
          <span data-part="description" className={CHOICE.description}>
            {description}
          </span>
        )}
      </span>
    </label>
  );
}
