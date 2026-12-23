"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { buttonClass } from "../core/ui/button";
import { DIALOG, isBackdropClick, type DialogOptions } from "../core/ui/dialog";
import { type ReactProps } from "./view";

export type DialogProps = ReactProps<DialogOptions<ReactNode>> & { children?: ReactNode };
/** A modal on the native `<dialog>`: the browser provides the focus trap, Escape and the inert page behind. */
export function Dialog({ open, onClose, title, footer, side, className, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const el = ref.current!;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      className={DIALOG.root({ side, class: className })}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => isBackdropClick(e) && onClose()}
    >
      <header data-part="header" className={DIALOG.header}>
        <h2 id={id} data-part="title" className={DIALOG.title}>
          {title}
        </h2>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className={buttonClass({ variant: "ghost", size: "sm", class: DIALOG.close })}
        >
          <svg viewBox="0 0 12 12" aria-hidden className="size-2.5">
            <path d="M2 2 10 10M10 2 2 10" fill="none" stroke="currentColor" strokeWidth={1.5} />
          </svg>
        </button>
      </header>
      <div data-part="body" className={DIALOG.body}>
        {children}
      </div>
      {footer && (
        <footer data-part="footer" className={DIALOG.footer}>
          {footer}
        </footer>
      )}
    </dialog>
  );
}
