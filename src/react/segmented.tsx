"use client";

import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import { onFormReset } from "../core/ui/fieldset";
import {
  SEGMENTED,
  SEGMENTED_MORE,
  segmentText,
  splitSegments,
  type SegmentedOption,
  type SegmentedOptions,
} from "../core/ui/segmented";
import { type ReactProps } from "./view";

export type SegmentedProps = ReactProps<SegmentedOptions> &
  Omit<ComponentProps<"fieldset">, "name" | "onChange" | "children"> & {
    /** Called with the value of the cell the reader chose. */
    onChange?: (value: string) => void;
  };

/** A cell's words: the label, and its count in tabular figures. */
function Words({ option }: { option: SegmentedOption }) {
  return (
    <>
      {option.label}
      {option.count !== undefined && option.count !== "" && (
        <span data-part="count" className={SEGMENTED.count}>
          {`· ${option.count}`}
        </span>
      )}
    </>
  );
}

/**
 * A segmented control: one choice from a few short options, as joined cells. Native radios underneath, so the arrow
 * keys and the form value are the browser's own. Pass `value` to control it. With `max`, the options past it go into
 * a last cell that is a native select ("More"); it is the next stop after the radios.
 */
export function Segmented({
  label,
  name,
  options,
  value,
  defaultValue,
  onChange,
  max,
  size,
  className,
  ref,
  ...props
}: SegmentedProps) {
  const { shown, more } = splitSegments(options, max);
  const overflow = more.length > 0;
  // With a "More" select the radios and the select are one choice, which the browser does not know: it is held here.
  const [own, setOwn] = useState(defaultValue);
  const current = value ?? own;
  const choose = (next: string) => {
    setOwn(next);
    onChange?.(next);
  };
  const root = useRef<HTMLFieldSetElement | null>(null);
  // a form reset puts the radios back natively; the value held here has to follow them
  const latest = useRef(defaultValue);
  latest.current = defaultValue;
  useEffect(() => (root.current ? onFormReset(root.current, () => setOwn(latest.current)) : undefined), []);
  const setRef = useCallback(
    (node: HTMLFieldSetElement | null) => {
      root.current = node;
      if (typeof ref === "function") return ref(node);
      if (ref) ref.current = node;
    },
    [ref],
  );
  const inMore = overflow && more.some((o) => o.value === current);
  const picked = inMore ? more.find((o) => o.value === current) : undefined;
  return (
    <fieldset {...props} ref={setRef} className={SEGMENTED.root(className)}>
      <legend className={SEGMENTED.legend}>{label}</legend>
      {shown.map((o) => (
        <label key={o.value} data-part="item" className={SEGMENTED.item(size)}>
          <input
            type="radio"
            name={name}
            value={o.value}
            disabled={o.disabled}
            {...(overflow || value !== undefined
              ? { checked: current === o.value }
              : { defaultChecked: defaultValue === o.value })}
            onChange={() => choose(o.value)}
            className={SEGMENTED.input}
          />
          <Words option={o} />
        </label>
      ))}
      {overflow && (
        // a label like the other cells, so it is the last of them: the hairlines and the rounded end follow
        <label data-part="more" data-checked={inMore || undefined} className={SEGMENTED.more(size, inMore)}>
          <select
            // only the chosen value is sent with the form: while a radio holds it, the select has no name
            name={inMore ? name : undefined}
            aria-label={SEGMENTED_MORE}
            value={inMore ? current : ""}
            onChange={(e) => choose(e.target.value)}
            className={SEGMENTED.select}
          >
            <option value="" disabled>
              {SEGMENTED_MORE}
            </option>
            {more.map((o) => (
              <option key={o.value} value={o.value} disabled={o.disabled}>
                {segmentText(o)}
              </option>
            ))}
          </select>
          <span aria-hidden="true" className={SEGMENTED.shown}>
            {picked ? <Words option={picked} /> : SEGMENTED_MORE}
          </span>
          <svg viewBox="0 0 12 12" aria-hidden="true" className={SEGMENTED.chevron}>
            <path d={SEGMENTED.chevronPath} fill="none" stroke="currentColor" strokeWidth={1.5} />
          </svg>
        </label>
      )}
    </fieldset>
  );
}
