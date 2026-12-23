/** Classes for the tooltip bubble: ink-on-paper inverted so it reads as an annotation. */
export const TOOLTIP_CLASS = "max-w-64 rounded-xs bg-ink px-2 py-1 text-xs text-paper";

/**
 * A Tooltip's props. `Content` is what it says; each shell narrows it (React `ReactNode`, Svelte `string | Snippet`).
 * The trigger is the child: a Kitbash `Button` or any focusable element.
 */
export interface TooltipOptions<Content = unknown> {
  /** What the tooltip says. */
  content: Content;
  /** Seconds the pointer rests on the trigger before the tooltip opens; keyboard focus opens it at once. Default 0.3. */
  openDelay?: number;
  class?: string;
}

/** `openDelay` (seconds) as the milliseconds a timer takes: 0.3 s when left out, and never negative. */
export function tooltipDelayMs(openDelay = 0.3): number {
  return Number.isFinite(openDelay) ? Math.max(0, Math.round(openDelay * 1000)) : 300;
}

/**
 * Add `id` to an element's `aria-describedby` without disturbing what is already there (a field's hint or error).
 * Returns a cleanup that takes out only that id.
 */
export function describeWith(el: Element, id: string): () => void {
  const read = () => (el.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
  if (!read().includes(id)) el.setAttribute("aria-describedby", [...read(), id].join(" "));
  return () => {
    const rest = read().filter((x) => x !== id);
    if (rest.length) el.setAttribute("aria-describedby", rest.join(" "));
    else el.removeAttribute("aria-describedby");
  };
}
