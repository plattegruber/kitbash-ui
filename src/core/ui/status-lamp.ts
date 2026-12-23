import { cn } from "../cn";
import { STATUS_META, TONE_TEXT, type Status } from "../status";
import { h, type VNode } from "../vnode";

/** The bare glyph for a status, drawn for a 12×12 viewBox in `currentColor`. Each state has its own shape. */
export function statusGlyph(status: Status): VNode[] {
  const s = { fill: "none", stroke: "currentColor", "stroke-width": 1.5 };
  switch (status) {
    case "idle":
      return [h("circle", { cx: 6, cy: 6, r: 4.25, ...s })];
    case "queued":
      return [h("circle", { cx: 6, cy: 6, r: 4.25, ...s, "stroke-dasharray": "2 2.45" })];
    case "running":
      return [h("circle", { cx: 6, cy: 6, r: 5, fill: "currentColor" })];
    case "blocked":
      return [h("path", { d: "M6 0.8 11.2 6 6 11.2 0.8 6Z", fill: "currentColor" })];
    case "failed":
      return [h("path", { d: "M2 2 10 10M10 2 2 10", ...s, "stroke-width": 2 })];
    case "done":
      return [
        h("rect", { x: 0.75, y: 0.75, width: 10.5, height: 10.5, rx: 1, fill: "currentColor" }),
        h("path", { d: "M3.2 6.2 5.2 8.2 8.9 4", fill: "none", stroke: "var(--color-surface)", "stroke-width": 1.6 }),
      ];
  }
}

export interface StatusLampProps {
  status: Status;
  /** The words go to screen readers only: just the lamp is drawn. Default false, the words stand next to it. */
  hideLabel?: boolean;
  /**
   * The words for the status, in place of its name: "Running · 3m", or your own state ("Needs you"). Shown, or read
   * by screen readers only with `hideLabel`: the same words either way.
   */
  label?: string;
  /** `md` (default) draws a 12px lamp; `sm` a 10px one, for a dense row or a tab. */
  size?: "sm" | "md";
  class?: string;
}

/** The status indicator. Shape and colour both encode the state, and only `running` moves. */
export function statusLamp({ status, hideLabel, label, size = "md", class: className }: StatusLampProps): VNode {
  const meta = STATUS_META[status];
  const px = size === "sm" ? 10 : 12;
  return h(
    "span",
    { class: cn("inline-flex items-center gap-1.5", TONE_TEXT[meta.tone], className) },
    h(
      "span",
      { class: "relative inline-flex shrink-0", style: { width: `${px}px`, height: `${px}px` } },
      meta.active &&
        h("span", { "aria-hidden": "true", class: "absolute inset-0 animate-lamp rounded-full bg-current" }), // rules-ignore: a round lamp halo, not a pill
      h(
        "svg",
        { viewBox: "0 0 12 12", width: px, height: px, "aria-hidden": "true", class: "relative" },
        statusGlyph(status),
      ),
    ),
    hideLabel
      ? h("span", { class: "sr-only" }, label ?? meta.label)
      : h("span", { class: "label text-ink" }, label ?? meta.label),
  );
}
