"use client";

import { useId, type ComponentProps } from "react";
import {
  inputClass,
  suggestionList,
  suggestionsId,
  type InputOptions,
  type InputSuggestOptions,
} from "../core/ui/field";
import { render, type ReactProps } from "./view";

export type InputProps = ReactProps<InputOptions> &
  InputSuggestOptions &
  Omit<ComponentProps<"input">, "size" | "width">;
export function Input({ invalid, size, width, suggestions, className, ...props }: InputProps) {
  const list = suggestionsId(useId());
  const suggest = suggestions !== undefined && suggestions.length > 0;
  return (
    <>
      <input
        {...props}
        list={suggest ? list : props.list}
        aria-invalid={invalid ? true : props["aria-invalid"]}
        className={inputClass({ invalid, size, width, class: className })}
      />
      {suggest && render(suggestionList(list, suggestions))}
    </>
  );
}

export { Textarea, type TextareaProps } from "./textarea";
