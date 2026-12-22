"use client";

import { type ComponentProps } from "react";
import { RADIO, type RadioGroupOptions } from "../core/ui/radio";
import { Fieldset } from "./fieldset";
import { type ReactProps } from "./view";

export type RadioProps = Omit<ComponentProps<"input">, "type">;
/**
 * One native radio with a drawn mark. Everything a radio takes (`name`, `value`, `checked`, `defaultChecked`,
 * `onChange`, `required` …) goes to the input; radios sharing a `name` are one group. For a labelled set built
 * from data use `RadioGroup`.
 */
export function Radio({ className, children, ...props }: RadioProps) {
  return (
    <label className={RADIO.root(className)}>
      <input {...props} type="radio" className={RADIO.input} />
      <span className={RADIO.box}>
        <span className={RADIO.dot} />
      </span>
      {children}
    </label>
  );
}

export type RadioGroupProps = ReactProps<RadioGroupOptions> &
  Omit<ComponentProps<"fieldset">, "name" | "onChange" | "children"> & {
    /** Called with the value of the radio the reader chose. */
    onChange?: (value: string) => void;
  };
/**
 * One choice from a short list: a `Fieldset` of radios. The arrow keys and the form value are the browser's own.
 * Pass `value` to control it, or leave it out and read the form.
 */
export function RadioGroup({ name, options, value, defaultValue, onChange, required, ...props }: RadioGroupProps) {
  return (
    <Fieldset {...props} required={required}>
      {options.map((o) => (
        <Radio
          key={o.value}
          name={name}
          value={o.value}
          required={required}
          disabled={o.disabled}
          {...(value !== undefined ? { checked: value === o.value } : { defaultChecked: defaultValue === o.value })}
          onChange={() => onChange?.(o.value)}
        >
          <span className={RADIO.text}>
            <span data-part="label">{o.label}</span>
            {o.detail && (
              <span data-part="detail" className={RADIO.detail}>
                {o.detail}
              </span>
            )}
          </span>
        </Radio>
      ))}
    </Fieldset>
  );
}
