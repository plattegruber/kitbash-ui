import { cn } from "../cn";
import { TONE_TEXT, type Tone } from "../status";
import { h, type VNode } from "../vnode";

export type Verdict = "pass" | "fail" | "rework" | "hold";

const VERDICT: Record<Verdict, { text: string; tone: Tone; tilt: string }> = {
  pass: { text: "Passed", tone: "ok", tilt: "-6deg" },
  fail: { text: "Rejected", tone: "fail", tilt: "5deg" },
  rework: { text: "Rework", tone: "warn", tilt: "-3deg" },
  hold: { text: "On hold", tone: "info", tilt: "4deg" },
};

export interface StampProps {
  /** The call an inspection made, in the stamp's own words (`pass`, `fail`, `rework`, `hold`): not a `Status`. */
  verdict: Verdict;
  /** Small line under the verdict: who/what made the call, e.g. "QA-2 · 14:02". */
  by?: string;
  /** Skip the landing animation (for stamps that were already there when the view opened). */
  settled?: boolean;
  class?: string;
}

/**
 * The result of a quality gate, inked onto the work. It lands once, with weight, when it mounts —
 * remount it (a new `key`) when a new decision is made.
 */
export function stamp({ verdict, by, settled, class: className }: StampProps): VNode {
  const v = VERDICT[verdict];
  return h(
    "span",
    {
      class: cn(
        "inline-flex flex-col items-center rounded-sm border-2 border-current px-2.5 py-1 outline-1 outline-offset-2 outline-current",
        "stamp-ink",
        settled ? "" : "animate-stamp",
        TONE_TEXT[v.tone],
        className,
      ),
      style: settled ? { rotate: v.tilt } : { "--bl-stamp-tilt": v.tilt },
    },
    h("span", { class: "label text-base leading-5 font-bold tracking-[0.14em]" }, v.text),
    by && h("span", { class: "num text-[10px] leading-3" }, by),
  );
}
