"use client";

import { type ButtonHTMLAttributes } from "react";
import {
  BUTTON_CONTENT_CLASS,
  BUTTON_PENDING_CLASS,
  blockWhilePending,
  buttonClass,
  type ButtonOptions,
} from "../core/ui/button";
import { type ReactProps } from "./view";

export type ButtonProps = ReactProps<ButtonOptions> & ButtonHTMLAttributes<HTMLButtonElement>;
export function Button({ variant, size, pending, className, children, onClick, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      aria-busy={pending || undefined}
      aria-disabled={pending || props["aria-disabled"]}
      onClick={(e) => blockWhilePending(pending, e) || onClick?.(e)}
      className={buttonClass({ variant, size, pending, class: className })}
    >
      {pending && <span aria-hidden className={BUTTON_PENDING_CLASS} />}
      <span className={BUTTON_CONTENT_CLASS}>{children}</span>
    </button>
  );
}
