"use client";

import { useEffect, useId, useRef, useState, type ComponentProps } from "react";
import { suggestionList, suggestionsId, type InputSuggestOptions } from "../core/ui/field";
import { pressInputGroup } from "../core/ui/input-group";
import { attachTagInput, TAG_INPUT, tagChips, type TagInputHandlers, type TagInputOptions } from "../core/ui/tag-input";
import { render, type ReactProps } from "./view";

export type TagInputProps = ReactProps<TagInputOptions> &
  InputSuggestOptions &
  Omit<ComponentProps<"input">, "size" | "width" | "type" | "value" | "defaultValue" | "onChange" | "children"> & {
    /** The list. Pass it with `onChange` to control it; leave it out and the field keeps its own, from `defaultValue`. */
    value?: readonly string[];
    defaultValue?: readonly string[];
    /** Called with the whole list whenever a value joins or leaves it. */
    onChange?: (values: string[]) => void;
  };
/**
 * A field for a short list of values: repositories, channels, model names. Enter, a comma, a pasted list or leaving the
 * field adds what is typed; a value that `check` refuses stays in the box with the reason under it. With a `name` the
 * form submits one entry per value. Other native attributes go to the `<input>`.
 */
export function TagInput({
  value,
  defaultValue,
  onChange,
  check,
  suggestions,
  invalid,
  size,
  width,
  name,
  required,
  className,
  ...props
}: TagInputProps) {
  const base = useId();
  const root = useRef<HTMLDivElement>(null);
  const [own, setOwn] = useState<readonly string[]>(defaultValue ?? []);
  const [problem, setProblem] = useState<string | null>(null);
  const values = value ?? own;
  const locked = !!(props.disabled || props.readOnly);
  // the controller reads these when something happens, so it is attached once
  const on = useRef<TagInputHandlers>({ values, onChange: () => {} }).current;
  Object.assign(on, {
    values,
    check,
    locked,
    onProblem: setProblem,
    onChange: (next: string[]) => {
      if (value === undefined) setOwn(next);
      onChange?.(next);
    },
  } satisfies TagInputHandlers);
  useEffect(() => attachTagInput(root.current!, on), [on]);
  const suggest = suggestions !== undefined && suggestions.length > 0;
  const chips = tagChips(values, { size, locked });
  return (
    <div ref={root} className={TAG_INPUT.root({ width, class: className })}>
      <div className={TAG_INPUT.frame({ invalid: invalid || !!problem, size })} onMouseDown={pressInputGroup}>
        {chips && render(chips)}
        <input
          autoComplete="off"
          {...props}
          type="text"
          data-tag-draft=""
          list={suggest ? suggestionsId(base) : props.list}
          required={required && values.length === 0}
          aria-invalid={invalid || problem ? true : props["aria-invalid"]}
          aria-errormessage={problem ? `${base}-problem` : props["aria-errormessage"]}
          className={TAG_INPUT.draft(size)}
        />
      </div>
      {problem && (
        <p id={`${base}-problem`} role="alert" data-part="problem" className={TAG_INPUT.problem}>
          {problem}
        </p>
      )}
      <span role="status" data-tag-status="" className={TAG_INPUT.status} />
      {suggest && render(suggestionList(suggestionsId(base), suggestions))}
      {name && values.map((v, i) => <input key={i} type="hidden" name={name} value={v} disabled={props.disabled} />)}
    </div>
  );
}
