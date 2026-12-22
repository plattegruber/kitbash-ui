"use client";

import { useEffect, useRef, useState, type ButtonHTMLAttributes } from "react";
import { buttonClass } from "../core/ui/button";
import {
  copyAnnouncement,
  copyButtonContent,
  copyWords,
  createCopy,
  type Copier,
  type CopyButtonOptions,
  type CopyState,
} from "../core/ui/copy-button";
import { render, type ReactProps } from "./view";

export type CopyButtonProps = ReactProps<CopyButtonOptions> & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children">;
/**
 * A button that copies `text` and then says so: "Copied" with the `done` glyph for about two seconds, or "Copy
 * failed" with the `failed` glyph until the next press. A polite live region announces either.
 */
export function CopyButton({ text, label, variant, size, className, onClick, ...props }: CopyButtonProps) {
  const [state, setState] = useState<CopyState>("idle");
  const copier = useRef<Copier>(null);
  useEffect(() => {
    const c = (copier.current = createCopy(setState));
    return c.dispose;
  }, []);
  const iconOnly = size === "icon" || size === "icon-sm";
  return (
    <>
      <button
        type="button"
        aria-label={iconOnly ? copyWords(state, label) : undefined}
        {...props}
        onClick={(e) => {
          onClick?.(e);
          if (!e.defaultPrevented) void copier.current?.copy(text);
        }}
        className={buttonClass({ variant, size, class: className })}
      >
        {render(copyButtonContent({ state, label, iconOnly }))}
      </button>
      <span aria-live="polite" className="sr-only">
        {copyAnnouncement(state)}
      </span>
    </>
  );
}
