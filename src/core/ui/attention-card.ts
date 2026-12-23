import { cn } from "../cn";
import { STATUS_META, TONE_TEXT, type Status } from "../status";
import { h, type VNode } from "../vnode";
import { type CollapsibleOptions } from "./collapsible";
import { showMarks } from "./marks";
import { statusLamp } from "./status-lamp";

/**
 * An AttentionCard's props. `Content` is what a slot that takes markup accepts; each shell narrows it (React
 * `ReactNode`, Svelte `string | Snippet`). `Lead` is what `actions` accepts: `Content`, or one given the variant of the
 * leading action (React a function, `(lead) => ReactNode`; Svelte a snippet that takes it, `Snippet<[AttentionLead]>`).
 */
export interface AttentionCardOptions<
  Content = unknown,
  Lead = Content | ((lead: AttentionLead) => Content),
> extends Omit<CollapsibleOptions<Content>, "title" | "detail" | "actions"> {
  /** Where the thing stands, drawn as a lamp (shape and colour) before the title and read with it. */
  status: Status;
  /** What needs the owner, in a line. It may be someone else's words: marks that reorder letters are written out. */
  title: string;
  /** A line or two of context under the title, as text. */
  detail?: string;
  /**
   * This card holds the view's one primary action: its actions are told `"primary"`, every other card's
   * `"secondary"`. Set it on one card at most (`attentionPrimary` picks it), and none while a composer's Send or
   * another question already holds it.
   */
  primary?: boolean;
  /** Under the detail, shown closed or open: model, branch, counts (`Badge`s). */
  badges?: Content;
  /**
   * Beside the title, pressable while the body is closed. Given the variant of the leading action: `"primary"` on the
   * card that holds the view's one (`primary`), else `"secondary"`.
   */
  actions?: Lead;
}

/** The variant a card's leading action takes: `primary` on the card that holds the view's one, else `secondary`. */
export type AttentionLead = "primary" | "secondary";

/**
 * Classes for a card that needs its owner: an approval, a blocked run, a question. The header holds the status lamp,
 * the title and the actions; under it the detail and the badges; then, when there is one, a body that opens and
 * closes (a `Collapsible`). In a queue of many, exactly one card holds the primary action, as the oldest open
 * question does in a chat: give the cards `primary={i === attentionPrimary(items)}`. A composer in the same view
 * gives way the same way: pass `questions: 1` to `composerState` (or give Send `variant="secondary"`) while a card
 * holds it.
 */
export const ATTENTION_CARD = {
  root: (className?: string) =>
    cn("relative min-w-0 rounded-sm border border-line bg-surface py-2.5 pr-3 pl-3.5", className),
  /** A hairline-wide stripe on the leading edge in the status colour, so a queue can be scanned. Never the only signal: the lamp has the shape. */
  edge: (status: Status) =>
    cn("pointer-events-none absolute inset-y-0 -left-px w-0.5 bg-current", TONE_TEXT[STATUS_META[status].tone]),
  /** The detail line. */
  detail: "text-sm leading-5 text-ink-2 wrap-anywhere",
  /** The row of badges. */
  badges: "flex flex-wrap items-center gap-1.5",
};

/** What a card's title reads: the status lamp (its name said to screen readers), then the title. */
export function attentionTitle({ status, title }: Pick<AttentionCardOptions, "status" | "title">): VNode {
  return h(
    "span",
    { class: "flex min-w-0 items-start gap-2" },
    statusLamp({ status, hideLabel: true, size: "sm", class: "mt-[5px] shrink-0" }),
    h("span", { class: "min-w-0" }, showMarks(title)),
  );
}

/** The variant for the leading action of a card. */
export const attentionLead = (primary?: boolean): AttentionLead => (primary === true ? "primary" : "secondary");

/**
 * Pure helper: the index of the card that holds the view's primary action, the first that waits on its owner
 * (`blocked`, or what `waits` says), or -1 when none does: then no card has a primary and the view's own (a
 * composer's Send) keeps it.
 */
export function attentionPrimary(
  items: readonly { status: Status }[],
  waits: (status: Status) => boolean = (status) => status === "blocked",
): number {
  return items.findIndex((item) => waits(item.status));
}
