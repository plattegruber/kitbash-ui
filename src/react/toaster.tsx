"use client";

import { useSyncExternalStore } from "react";
import { toastList, type Toaster as ToasterStore } from "../core/ui/toast";
import { render } from "./view";

export interface ToasterProps {
  /** The store from the core's `createToaster()`. */
  toaster: ToasterStore;
  className?: string;
}
/** Renders a toaster's notifications in the corner. Mount it once, near the root. */
export function Toaster({ toaster, className }: ToasterProps) {
  const toasts = useSyncExternalStore(toaster.subscribe, toaster.get, toaster.get);
  return (
    <div
      onClick={(e) => {
        const id = (e.target as HTMLElement).closest<HTMLElement>("[data-dismiss]")?.dataset.dismiss;
        if (id) toaster.dismiss(id);
      }}
    >
      {render(toastList({ toasts, class: className }))}
    </div>
  );
}
