import { cn } from "../cn";
import type { Status } from "../status";
import { h, type VNode } from "../vnode";
import { calloutHead } from "./callout";

export interface Toast {
  id: string;
  title: string;
  detail?: string;
  /** Sets the glyph and edge colour. Default `done`. */
  status?: Status;
}

export interface ToastInput extends Omit<Toast, "id"> {
  /** Seconds before it leaves on its own. 0 (or `Infinity`) keeps it until dismissed. Default 5; failures default to 0. */
  duration?: number;
}

/** A store of notifications, from `createToaster()`. The shells' `Toaster` component renders one. */
export interface ToasterStore {
  /** The toasts currently showing, oldest first. A new array whenever it changes. */
  get: () => Toast[];
  push: (toast: ToastInput) => string;
  dismiss: (id: string) => void;
  /** Call `listener` whenever the list changes. Returns an unsubscribe function. */
  subscribe: (listener: () => void) => () => void;
}

// The longest delay `setTimeout` takes (2^31 − 1 ms, about 24.8 days); past it the timer fires at once.
const MAX_DELAY = 2_147_483_647;

/**
 * A framework-free store for notifications. Create one per app, call `push` from anywhere, render it with the
 * shell's `Toaster`. `max` (at least 1, default 4) is how many show at once; the oldest makes way.
 */
export function createToaster({ max = 4 }: { max?: number } = {}): ToasterStore {
  const limit = Math.max(1, Math.floor(max) || 1);
  let toasts: Toast[] = [];
  let n = 0;
  const listeners = new Set<() => void>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const set = (next: Toast[]) => {
    // whatever left the list, however it left, no longer needs its timer
    for (const [id, timer] of timers) {
      if (next.some((t) => t.id === id)) continue;
      clearTimeout(timer);
      timers.delete(id);
    }
    toasts = next;
    listeners.forEach((l) => l());
  };
  const dismiss = (id: string) => {
    if (toasts.some((t) => t.id === id)) set(toasts.filter((t) => t.id !== id));
  };
  return {
    get: () => toasts,
    dismiss,
    push: ({ duration, ...toast }) => {
      const id = `t${++n}`;
      const ms = (duration ?? (toast.status === "failed" ? 0 : 5)) * 1000;
      // a delay longer than a timer can hold (Infinity) would fire at once: it keeps the toast, as 0 does
      if (ms > 0 && ms <= MAX_DELAY)
        timers.set(
          id,
          setTimeout(() => dismiss(id), ms),
        );
      set([...toasts, { ...toast, id }].slice(-limit));
      return id;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** What the shells' `Toaster` component takes. */
export interface ToasterOptions {
  /** The store to render, from `createToaster()`. */
  toaster: ToasterStore;
  class?: string;
}

export interface ToastListProps {
  toasts: Toast[];
  class?: string;
}

/**
 * The stack of toasts: callouts that float and leave. Each has a dismiss button carrying `data-dismiss`; the shell
 * wires the click.
 */
export function toastList({ toasts, class: className }: ToastListProps): VNode {
  return h(
    "div",
    {
      role: "status",
      "aria-live": "polite",
      class: cn(
        "pointer-events-none fixed right-3 bottom-3 z-50 flex w-[min(22rem,calc(100vw-1.5rem))] flex-col gap-2",
        className,
      ),
    },
    toasts.map((t) =>
      h(
        "div",
        {
          key: t.id,
          class:
            "pointer-events-auto relative flex animate-enter items-start gap-2.5 rounded-sm border border-edge bg-surface py-2.5 pr-2 pl-3.5 shadow-plate",
        },
        calloutHead({ status: t.status ?? "done", title: t.title, detail: t.detail }),
        h(
          "button",
          {
            type: "button",
            "data-dismiss": t.id,
            "aria-label": `Dismiss: ${t.title}`,
            class:
              "flex size-6 shrink-0 items-center justify-center rounded-xs text-ink-3 outline-none hover:bg-sunk hover:text-ink focus-visible:focus-ring",
          },
          h(
            "svg",
            { viewBox: "0 0 12 12", "aria-hidden": "true", class: "size-2.5" },
            h("path", { d: "M2 2 10 10M10 2 2 10", fill: "none", stroke: "currentColor", "stroke-width": 1.5 }),
          ),
        ),
      ),
    ),
  );
}
