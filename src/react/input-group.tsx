"use client";

import { type ComponentProps, type ReactNode } from "react";
import { INPUT_GROUP, pressInputGroup, type InputGroupOptions } from "../core/ui/input-group";
import { type ReactProps } from "./view";

export type InputGroupProps = ReactProps<InputGroupOptions> &
  ComponentProps<"div"> & {
    /** Shown before the control: an icon, a prefix. */
    start?: ReactNode;
    /** Shown after the control: a unit, a `Kbd`, a button. */
    end?: ReactNode;
  };
// `end={busy && <Spinner />}` hands over `false`: that is no addon, not an empty one taking up its padding.
const shown = (node: ReactNode) => node != null && typeof node !== "boolean" && node !== "";

/**
 * One frame around a bare control and what is attached to it. The child is your own `<input>` or `<textarea>`
 * carrying `inputGroupControlClass()` from the core, so every native attribute and the `ref` stay yours:
 *
 *     <InputGroup start={<Icon name="search" />} end={<Kbd>/</Kbd>}>
 *       <input className={inputGroupControlClass()} type="search" aria-label="Search runs" />
 *     </InputGroup>
 *
 * For a composer pass `inputGroupControlClass({ multiline: true })` to a `<textarea rows={1}>` and add
 * `className="items-end"` so the button stays on the last line. A press on the frame or on a plain addon puts
 * the caret in the control.
 */
export function InputGroup({
  start,
  end,
  invalid,
  size,
  width,
  className,
  children,
  onMouseDown,
  ...props
}: InputGroupProps) {
  return (
    <div
      {...props}
      // a press on the frame or a plain addon goes to the control; your own handler runs first and can cancel it
      onMouseDown={(e) => {
        onMouseDown?.(e);
        pressInputGroup(e);
      }}
      className={INPUT_GROUP.root({ invalid, size, width, class: className })}
    >
      {shown(start) && (
        <span data-part="addon" className={INPUT_GROUP.addon}>
          {start}
        </span>
      )}
      {children}
      {shown(end) && (
        <span data-part="addon" className={INPUT_GROUP.addon}>
          {end}
        </span>
      )}
    </div>
  );
}
