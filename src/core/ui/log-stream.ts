import { cn } from "../cn";
import { TONE_TEXT, type Tone } from "../status";
import { h, type VNode } from "../vnode";
import { cursor } from "./cursor";

export interface LogLine {
  id: string | number;
  /** Preformatted timestamp, e.g. "14:02:11". */
  time?: string;
  /** What kind of line it is, in a log's own words (a `tool` call is not a severity): not a `Status`, and drawn in its tone. */
  level?: "info" | "ok" | "warn" | "fail" | "tool";
  /** Who emitted it: agent or station name. */
  source?: string;
  text: string;
}

export interface LogStreamProps {
  lines: LogLine[];
  /** Still receiving output: shows a cursor on the last line. */
  live?: boolean;
  /** Give it a height, e.g. "h-56". */
  class?: string;
}

const LOG_LEVEL: Record<NonNullable<LogLine["level"]>, { mark: string; tone: Tone }> = {
  info: { mark: "·", tone: "neutral" },
  ok: { mark: "✓", tone: "ok" },
  warn: { mark: "!", tone: "warn" },
  fail: { mark: "✕", tone: "fail" },
  tool: { mark: "›", tone: "info" },
};

/** Classes for the scrolling log container (`role="log"`, focusable). */
export const logStreamClass = (className?: string) =>
  cn(
    "relative num overflow-y-auto bg-sunk px-3 py-2 text-xs leading-5 text-ink-2 outline-none focus-visible:focus-ring",
    className,
  );

/** The rows of a tailing log. The shell owns the scroll container and follows new output while pinned to the bottom. */
export function logStreamLines({ lines, live }: LogStreamProps): VNode[] {
  return lines.map((line, i) => {
    const lv = LOG_LEVEL[line.level ?? "info"];
    return h(
      "div",
      { key: String(line.id), class: "flex animate-enter gap-2" },
      line.time && h("span", { class: "shrink-0 text-ink-3" }, line.time),
      h("span", { class: cn("w-2 shrink-0 text-center font-semibold", TONE_TEXT[lv.tone]) }, lv.mark),
      line.source && h("span", { class: "shrink-0 text-ink" }, line.source),
      h(
        "span",
        { class: cn("min-w-0 break-words", line.level === "fail" && "text-fail", line.level === "tool" && "text-ink") },
        line.text,
        live && i === lines.length - 1 && cursor({ class: "ml-1" }),
      ),
    );
  });
}

/** True when a scroll container is close enough to the bottom that it should keep following new lines. */
export function isPinnedToBottom(el: { scrollHeight: number; scrollTop: number; clientHeight: number }) {
  return el.scrollHeight - el.scrollTop - el.clientHeight < 24;
}
