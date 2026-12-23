/**
 * Framework-free sample data for the parts an app had to build itself (panes, attention cards, collapsibles, the
 * workspace card, the stat row, the searchable model list), shared by both docs pages. The same story as the rest of
 * the page: work order WO-1099, "Retry webhooks with backoff".
 */
import type { Status } from "@/core";

// ── Panes ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** `columns` for the three panes: a chat, a canvas that takes what is left, a queue. */
export const PANES_COLUMNS = "minmax(14rem,18rem) minmax(0,1fr) minmax(14rem,18rem)";

export const PANES_CHAT = [
  { who: "you", text: "Retry the webhook deliveries that failed overnight, with backoff." },
  { who: "planner-01", text: "Three steps: find the failed deliveries, add a retry with jitter, replay them." },
  { who: "you", text: "Cap it at five attempts." },
  { who: "planner-01", text: "Capped at five. The plan is on the canvas; two approvals wait in the queue." },
  { who: "builder-02", text: "Branch fix/webhook-backoff is up. 4 files changed." },
  { who: "tester-03", text: "Unit tests pass. The replay test needs the staging key." },
  { who: "you", text: "Use the read-only key." },
  { who: "tester-03", text: "Switched. Replaying 1,284 deliveries against staging." },
  { who: "tester-03", text: "1,279 delivered, 5 still failing: all to one endpoint that answers 410." },
  { who: "planner-01", text: "A 410 means gone: those five should be dropped, not retried. Waiting for your call." },
];

export const PANES_PLAN = [
  { title: "Find failed deliveries", status: "done" as Status, note: "1,284 since 02:00, from the delivery log." },
  { title: "Retry with backoff", status: "done" as Status, note: "Exponential, jitter ±20%, at most five attempts." },
  { title: "Replay against staging", status: "running" as Status, note: "1,279 of 1,284 delivered." },
  { title: "Drop deliveries to gone endpoints", status: "blocked" as Status, note: "Needs approval: five deliveries." },
  { title: "Replay in production", status: "queued" as Status, note: "After review." },
];

export const PANES_QUEUE = [
  { id: "WO-1099", title: "Drop five deliveries to a gone endpoint", status: "blocked" as Status },
  { id: "WO-1100", title: "Rate-limit the search endpoint", status: "blocked" as Status },
  { id: "WO-1101", title: "Paginate the audit log export", status: "failed" as Status },
  { id: "WO-1102", title: "Dark-mode tokens for invoices", status: "queued" as Status },
  { id: "WO-1103", title: "Sign webhook payloads", status: "queued" as Status },
  { id: "WO-1104", title: "Archive runs older than 90 days", status: "queued" as Status },
  { id: "WO-1105", title: "Show cost per order on the board", status: "queued" as Status },
  { id: "WO-1106", title: "Retry flaky browser tests once", status: "idle" as Status },
];

export const PANES_TEXT = {
  chat: "Chat",
  canvas: "Canvas",
  queue: "Queue",
  title: "WO-1099 · Retry webhooks with backoff",
  note: "Three panes in an AppFrame whose content does not scroll (scroll={false}): each pane scrolls on its own. In a box narrower than 48rem they stack and the set scrolls as one. AppFrame keeps one aside, the navigation that leaves a phone: everything else side by side is Panes.",
};

// ── Attention cards ──────────────────────────────────────────────────────────────────────────────────────────────

export interface AttentionSample {
  id: string;
  status: Status;
  title: string;
  detail: string;
  badges: string[];
  /** The leading action: the primary one on the first card that waits. */
  action: string;
  /** The second action, always secondary. */
  other: string;
  href: string;
  /** Lines of the body that opens and closes; none, and the card has no toggle. */
  body?: string[];
}

export const ATTENTION_QUEUE: AttentionSample[] = [
  {
    id: "WO-1099",
    status: "blocked",
    title: "Drop five deliveries to a gone endpoint",
    detail: "hooks.example.com/v1 answers 410 Gone. Retrying cannot deliver them.",
    badges: ["fix/webhook-backoff", "tester-03"],
    action: "Approve",
    other: "Keep retrying",
    href: "https://example.com/runs/R-2292",
    body: [
      "evt_8812 · invoice.paid · 5 attempts",
      "evt_8817 · invoice.paid · 5 attempts",
      "evt_8823 · customer.updated · 5 attempts",
      "evt_8830 · invoice.voided · 5 attempts",
      "evt_8841 · invoice.paid · 5 attempts",
    ],
  },
  {
    id: "WO-1100",
    status: "blocked",
    title: "Allow 60 requests a minute on search",
    detail: "The plan raises the limit from 30. Two clients hit it at peak.",
    badges: ["feat/search-limit", "planner-01"],
    action: "Approve",
    other: "Edit plan",
    href: "https://example.com/runs/R-2294",
    body: ["limits.search: 30 → 60 per minute", "burst: 10 → 20", "applies to: api, web"],
  },
  {
    id: "WO-1101",
    status: "failed",
    title: "Audit log export timed out",
    detail: "Page 412 of the export took longer than 30 s.",
    badges: ["fix/audit-paging", "3 failing"],
    action: "Retry",
    other: "Open logs",
    href: "https://example.com/runs/R-2293",
  },
  {
    id: "WO-1102",
    status: "running",
    title: "Dark-mode tokens for invoices",
    detail: "Reviewing the contrast of 14 tokens.",
    badges: ["feat/invoice-dark"],
    action: "Review",
    other: "Pause",
    href: "https://example.com/runs/R-2291",
  },
];

export const ATTENTION_TEXT = {
  note: "Only the first card that waits holds the primary action (attentionPrimary); every other card's leading action is secondary. A composer in the same view gives way too: composerState({ questions: 1 }) makes its Send secondary.",
  open: "Open run",
};

// ── Collapsible ──────────────────────────────────────────────────────────────────────────────────────────────────

export const TODO_ITEMS = [
  {
    id: "todo-1",
    title: "Split the dispatcher into intake and routing",
    steps: ["Move parsing into intake.ts", "Keep routing pure: no I/O", "One test per route"],
  },
  {
    id: "todo-2",
    title: "Document the retry policy for webhook consumers",
    steps: ["Five attempts, exponential, jitter ±20%", "410 Gone stops retrying", "Link it from the API reference"],
  },
];

export const TODO_TEXT = {
  chat: "Chat about this",
  done: "Done",
  note: "The actions stay in the header row, pressable while the body is closed: a summary of a native <details> cannot hold a button of its own, which is why this is not a Disclosure.",
};

// ── Workspace card ───────────────────────────────────────────────────────────────────────────────────────────────

export const WORKSPACE = {
  name: "webhook-backoff",
  status: "running" as Status,
  badges: ["fix/webhook-backoff", "sonnet-5-5", "3 tabs"],
  tabs: [
    { title: "Chat with planner-01", status: "blocked" as Status, href: "https://example.com/ws/1/chat" },
    { title: "Pull request #431", status: "running" as Status, href: "https://example.com/pulls/431" },
    { title: "Staging replay", status: "done" as Status, href: "https://example.com/ws/1/replay" },
  ],
  note: "No new component: a Panel with a status lamp in its header, badges, and rows that link out with ExternalLink.",
};

// ── Stat row ─────────────────────────────────────────────────────────────────────────────────────────────────────

export const STAT_ROW_SAMPLES = [
  { label: "Waiting on you", value: "2", unit: "cards" },
  { label: "Running", value: "3", unit: "agents" },
  { label: "Spent today", value: "$41.20", delta: 0.18, lowerIsBetter: true },
  { label: "Merged", value: "12", unit: "PRs", delta: 0.09 },
  { label: "Cycle p50", value: "38m", delta: -0.06, lowerIsBetter: true },
];
export const STAT_ROW_TEXT = {
  note: "Five stats in rows of three: the rules go between cells and the short last row stays open. Narrower than 42rem, two across.",
  six: "Six across from 64rem, three from 42rem, two below. Six across, the row tightens its cells and figures. A note under a figure says what it covers; the info button says how it is counted.",
};
/** Six figures for a six-across row: each says how it is counted, most carry a note, and four keep a slot. */
export const STAT_SIX_SAMPLES: {
  label: string;
  value: string;
  unit?: string;
  delta?: number;
  lowerIsBetter?: boolean;
  note?: string;
  how: string;
  spark?: { data: number[]; label: string; tone?: "info" };
  meter?: { value: number; label: string; valueLabel: string; tone: "ok" | "warn" | "info" };
}[] = [
  {
    label: "Shipped today",
    value: "14",
    unit: "PRs",
    note: "8.4/day, 29d",
    how: "Pull requests merged today so far, beside the daily mean of the 29 days before.",
    spark: { data: [6, 9, 8, 11, 7, 10, 12, 9, 8, 13, 11, 14], label: "Pull requests shipped per day, last 12 days" },
  },
  {
    label: "Idea → merged",
    value: "3h 12m",
    unit: "p50",
    delta: -0.08,
    lowerIsBetter: true,
    note: "last 30 · p95 4h 04m",
    how: "From filed to merged: the median of the last 30 shipped orders, against the median of the 30 before.",
    spark: {
      data: [240, 210, 230, 190, 205, 180, 200, 195, 185, 192],
      label: "Hours from idea to merged, last 10",
      tone: "info",
    },
  },
  {
    label: "First pass",
    value: "91%",
    unit: "of 60 runs",
    how: "Test runs that passed on the first try, of the last 60 runs.",
    meter: { value: 0.91, label: "First-pass yield", valueLabel: "target 90%", tone: "ok" },
  },
  {
    label: "Waiting on you",
    value: "3",
    unit: "of 5",
    note: "oldest 22m",
    how: "Pull requests at your gate. At 5 the line holds until you review one.",
    meter: { value: 0.6, label: "Review queue", valueLabel: "3 / 5", tone: "info" },
  },
  {
    label: "Spent today",
    value: "$41.20",
    unit: "of $60",
    note: "cap at 17:40",
    how: "Today's spend on every agent. At the last hour's burn the daily cap is reached at 17:40.",
  },
  {
    label: "All-in per PR",
    value: "$2.94",
    delta: 0.04,
    lowerIsBetter: true,
    note: "29d mean $2.83",
    how: "Everything the fleet spent today ÷ pull requests shipped today, against the mean of the 29 days before.",
  },
];

// ── Searchable choice ────────────────────────────────────────────────────────────────────────────────────────────

const MODEL_FAMILIES: [string, string[]][] = [
  ["anthropic", ["opus-5-5", "opus-5", "sonnet-5-5", "sonnet-5", "sonnet-4-6", "haiku-5", "haiku-4-5"]],
  ["openai", ["gpt-6", "gpt-6-mini", "gpt-5-5", "gpt-5-5-mini", "o7", "o7-mini", "o6-pro"]],
  ["google", ["gemini-4-pro", "gemini-4-flash", "gemini-3-5-pro", "gemini-3-5-flash", "gemma-5-27b"]],
  ["mistral", ["large-4", "medium-4", "small-4", "codestral-3", "devstral-2"]],
  ["meta", ["llama-5-405b", "llama-5-70b", "llama-5-8b"]],
  ["deepseek", ["v5", "r3", "coder-v4"]],
  ["qwen", ["qwen4-max", "qwen4-coder", "qwen4-32b"]],
  ["xai", ["grok-5", "grok-5-mini"]],
];
/** Seventy model ids, as a harness lists them: each of 35 models, and its long-context variant. */
export const MODEL_IDS: string[] = MODEL_FAMILIES.flatMap(([provider, models]) =>
  models.flatMap((m) => [`${provider}/${m}`, `${provider}/${m}:1m`]),
);

export const SUGGEST_TEXT = {
  label: "Model",
  placeholder: "Type to search 70 models",
  hint: "A native list: type to filter, arrows to pick. It suggests and does not restrict.",
  error: "Not a model this harness offers.",
  value: "anthropic/sonnet-5-5",
};
