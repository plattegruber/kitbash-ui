import { cn } from "../cn";
import { h, type VNode } from "../vnode";
import { CHECKBOX, SELECT } from "./field";

// prettier-ignore
export type IconName = "check" | "close" | "chevron-down" | "chevron-right" | "chevron-up" | "arrow-up" | "arrow-down" | "send" | "stop" | "plus" | "minus" | "copy" | "attach" | "search" | "more" | "external" | "warning" | "info" | "file" | "folder" | "terminal" | "edit" | "refresh" | "question" | "mic";

/**
 * Path data for every icon, custom-drawn for a 12×12 viewBox: one stroke of 1.5 in `currentColor`, square caps,
 * mitred joins, no fills. Draw one with `icon()`; add to the set by adding a name to `IconName` and a path here.
 */
export const ICONS: Record<IconName, string> = {
  check: CHECKBOX.markPath,
  close: "M2.5 2.5 9.5 9.5M9.5 2.5 2.5 9.5",
  "chevron-down": SELECT.chevronPath,
  "chevron-right": "M4.5 2.5 8 6 4.5 9.5",
  "chevron-up": "M2.5 7.5 6 4l3.5 3.5",
  "arrow-up": "M6 10.25V3.5M2.5 5.75 6 2.25l3.5 3.5",
  "arrow-down": "M6 1.75V8.5M2.5 6.25 6 9.75l3.5-3.5",
  send: "M2.25 2.5 9.75 6 2.25 9.5 3.5 6Z",
  stop: "M2.75 2.75h6.5v6.5h-6.5Z",
  plus: "M6 2v8M2 6h8",
  minus: "M2 6h8",
  copy: "M4.25 4.25h6v6h-6ZM7.75 1.75h-6v6",
  attach: "M9.25 4v3.25a3.25 3.25 0 0 1-6.5 0V3.5a2 2 0 0 1 4 0v4",
  search: "M8.25 5a3.25 3.25 0 1 1-6.5 0 3.25 3.25 0 0 1 6.5 0ZM7.5 7.5l3 3",
  more: "M1.75 6h.5M5.75 6h.5M9.75 6h.5",
  external: "M5 2.5H2.5v7h7V7M7 2h3v3M9.5 2.5l-4 4",
  warning: "M6 2 10.25 10h-8.5ZM6 6.25v1.5",
  info: "M10.5 6a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0ZM6 6v2.25M6 3.5v.01",
  file: "M7 1.5H2.5v9h7V4ZM7 1.5V4h1.75",
  folder: "M1.5 2.5H5L6.25 4h4.25v6h-9Z",
  terminal: "M2 2.75 5.5 6 2 9.25M6.75 9.25H10",
  edit: "M8 2 10 4 4 10H2V8Z",
  refresh: "M9.75 6.75A3.75 3.75 0 1 1 6 3h2M7 1.25 8.75 3 7 4.75",
  question: "M3.75 4.25A2.25 2.25 0 1 1 7.45 5.97C6.6 6.6 6 7 6 8M6 10.25v.01",
  mic: "M4.5 3a1.5 1.5 0 0 1 3 0v1.5a1.5 1.5 0 0 1-3 0ZM2.5 5a3.5 3.5 0 0 0 7 0M6 8.5v2M3.75 10.5h4.5",
};

export interface IconProps {
  name: IconName;
  /** Accessible name. Without one the icon is decoration and hidden from assistive technology. */
  label?: string;
  /** Side of the square in pixels. Default 12, the size the paths are drawn for. */
  size?: 12 | 14 | 16;
  class?: string;
}

const ICON_SIZE = { 12: "size-3", 14: "size-3.5", 16: "size-4" } as const;

/** One icon from `ICONS`, in the current text colour. Next to text it is decoration; alone it needs a `label`. */
export function icon({ name, label, size = 12, class: className }: IconProps): VNode {
  return h(
    "svg",
    {
      viewBox: "0 0 12 12",
      role: label ? "img" : undefined,
      "aria-label": label || undefined,
      "aria-hidden": label ? undefined : "true",
      class: cn("shrink-0", ICON_SIZE[size] ?? ICON_SIZE[12], className),
    },
    h("path", {
      d: ICONS[name],
      fill: "none",
      stroke: "currentColor",
      "stroke-width": 1.5,
      "stroke-linecap": "square",
      "stroke-linejoin": "miter",
    }),
  );
}
