/**
 * Framework-free sample data for the Forms, Content and Layout sections, shared by both docs pages.
 * Everything here is about one small story: work order WO-1099, "Retry webhooks with backoff", and its runs.
 */
import {
  CRITTER_KIT,
  CRITTER_POSES,
  STATUSES,
  STATUS_META,
  critter,
  critterPose,
  critterTraits,
  ICONS,
  type CalloutProps,
  type CritterKind,
  type CritterKit,
  type CritterPaint,
  type IconName,
  type KeyValueItem,
  type VNode,
  type MenuItem,
  type RadioOption,
  type SegmentedOption,
  type Status,
} from "@/core";
import { PARTY_KIT, TEAM_KIT } from "./critter-kits";

// ── Forms ────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface RunnerPool {
  value: string;
  label: string;
  /** A pool with no runner online cannot take the order: choosing it is the field's error. */
  online: boolean;
}
/** Options of the "Runner pool" select. The page starts on `RUNNER_POOL_DEFAULT`, which is offline. */
export const RUNNER_POOLS: RunnerPool[] = [
  { value: "linux-small", label: "linux-small · 8 runners", online: true },
  { value: "linux-large", label: "linux-large · 4 runners", online: true },
  { value: "gpu", label: "gpu · 0 runners", online: false },
  { value: "staging", label: "staging · 1 runner", online: true },
];
export const RUNNER_POOL_DEFAULT = "gpu";

/** Copy of the "Field wiring" panel: one entry per field, in page order. */
export const FIELD_TEXT = {
  branch: { label: "Branch", hint: "Created from main when the order starts.", value: "fix/webhook-backoff" },
  title: { label: "Order title", hint: "Shown on the board and in every run.", placeholder: "What should be built?" },
  pool: {
    label: "Runner pool",
    hint: "Where the order's runs execute.",
    error: "No runner in this pool is online. Pick another pool.",
  },
  brief: {
    label: "Brief",
    hint: "Grows with its text, from one line to about nine.",
    value: "Retry failed deliveries with a delay that doubles per attempt.\nCap the delay at 30 seconds.",
  },
  run: { label: "Last run", hint: "Read-only: you can select and copy it.", value: "R-2293" },
};

/** `RadioGroup` options; the second carries a detail line, the last is disabled. */
export const REVIEW_OPTIONS: RadioOption[] = [
  { value: "agent", label: "Agent review" },
  { value: "human", label: "Human approval", detail: "The order waits in Review until an approver signs off." },
  { value: "none", label: "No review", detail: "Not allowed on protected branches.", disabled: true },
];
export const REVIEW_DEFAULT = "agent";

/** Hand-placed `Radio`s in a horizontal `Fieldset`. */
export const MERGE_OPTIONS = [
  { value: "squash", label: "Squash" },
  { value: "rebase", label: "Rebase" },
  { value: "merge", label: "Merge commit" },
];
export const MERGE_DEFAULT = "squash";

/** Checkboxes inside a `Fieldset` with a legend and a hint. */
export const NOTIFY_OPTIONS = [
  { name: "notify-failed", label: "A run fails", checked: true },
  { name: "notify-review", label: "Review is requested", checked: true },
  { name: "notify-shipped", label: "The order ships", checked: false },
];

/** `Segmented`, default size. */
export const VIEW_OPTIONS: SegmentedOption[] = [
  { value: "board", label: "Board" },
  { value: "list", label: "List" },
  { value: "timeline", label: "Timeline" },
];
export const VIEW_DEFAULT = "board";

/** `Segmented`, `size="sm"`; one cell disabled. */
export const RANGE_OPTIONS: SegmentedOption[] = [
  { value: "1h", label: "1h" },
  { value: "24h", label: "24h" },
  { value: "7d", label: "7d" },
  { value: "30d", label: "30d", disabled: true },
];
export const RANGE_DEFAULT = "24h";

export interface ChoiceSample {
  value: string;
  title: string;
  description: string;
  /** Chosen when the page loads. */
  checked?: boolean;
  disabled?: boolean;
}
/** `Choice` as radio cards (one `name`). */
export const WORKSPACE_CHOICES: ChoiceSample[] = [
  {
    value: "worktree",
    title: "Git worktree",
    description: "A separate checkout per order. Starts in seconds and shares the object store.",
    checked: true,
  },
  {
    value: "container",
    title: "Container",
    description: "A clean image per run. Slower to start; nothing leaks from one run to the next.",
  },
  {
    value: "remote",
    title: "Remote runner",
    description: "Runs on the pool you pick. Needed for staging access.",
  },
];

/** `Choice` with `type="checkbox"`: any number of them. */
export const GATE_CHOICES: ChoiceSample[] = [
  {
    value: "tests",
    title: "Tests must pass",
    description: "A failing suite sends the order back to Build.",
    checked: true,
  },
  {
    value: "review",
    title: "Require review",
    description: "A reviewer agent reads the diff before it can merge.",
    checked: true,
  },
  {
    value: "budget",
    title: "Stop at budget",
    description: "The run is blocked when it reaches its token budget.",
  },
  {
    value: "deploy",
    title: "Deploy after merge",
    description: "Not available: this line has no deploy station.",
    disabled: true,
  },
];

/** Copy of the "Input group" panel. */
export const GROUP_TEXT = {
  search: { label: "Search runs", placeholder: "Run id, branch or agent", kbd: "/" },
  branch: { label: "Target branch", prefix: "origin/", value: "main" },
  filter: { label: "Filter by tag", value: "api", clear: "Clear filter" },
  budget: { label: "Token budget", value: "200,000", unit: "tokens" },
  composer: { label: "Message builder-07", placeholder: "Tell the agent what to change", send: "Send" },
};

// ── Content ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Every icon in the set, in the order the core declares them. */
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

/** Icon-only buttons: each needs an accessible name. */
export const ICON_BUTTONS: { icon: IconName; label: string }[] = [
  { icon: "refresh", label: "Retry run" },
  { icon: "copy", label: "Copy run id" },
  { icon: "external", label: "Open in repository" },
  { icon: "more", label: "More actions" },
];

/** `Disclosure` samples: closed, open, and an open one whose body holds a button. */
export const PLAN_STEPS = [
  "Read the failing test in tests/webhooks.test.ts",
  "Replace the fixed delay with one that doubles per attempt",
  "Cap the delay and cover the cap with a test",
  "Run the suite and open the order for review",
];
export const DISCLOSURE_TEXT = {
  plan: { summary: "Plan · 4 steps" },
  output: {
    summary: "Test output",
    body: "212 passed, 0 failed in 41 s. The two new cases cover the first delay and the cap.",
  },
  step: {
    summary: "Step 3 · Run tests",
    action: "Rerun",
    body: "What a step can do goes in its body, not in the row you press to open it.",
  },
};
export const DIVIDER_LABEL = "Earlier today";

/** One `Callout` per status that needs words: work under way, waiting on a person, broken, finished. */
export const CALLOUTS: Omit<CalloutProps, "class">[] = [
  { status: "running", title: "Building WO-1099", detail: "builder-07 is on step 2 of 4." },
  { status: "blocked", title: "Waiting for approval", detail: "human-ana has to sign off before this can merge." },
  { status: "failed", title: "Tests failed on R-2293", detail: "1 of 212 failed: backoff is capped at 30 s." },
  { status: "done", title: "Shipped in R-2291", detail: "Merged to main 9m 12s after the order was planned." },
];
/** A callout with an actions slot (two secondary buttons). */
export const CALLOUT_ACTION = {
  status: "blocked" as Status,
  title: "Budget reached",
  detail: "R-2294 stopped at 200,000 tokens with one step left.",
  actions: ["Raise budget", "Scrap run"],
};
/** A callout with no status: a notice. Not a failure, not a success, and no state of any work. */
export const CALLOUT_NOTICE = {
  title: "GitHub's hourly limit is used up",
  detail: "This is the last known state. It refreshes at 14:00.",
};
/** A title someone wrote in Markdown, drawn as one line (`inline`): its issue references are links. */
export const MARKDOWN_TITLE =
  "Retry webhooks with **backoff**, as [#88](https://example.com/tower/issues/88) asks: cap at `30 s`";

/** `CodeBlock` with a header and a copy button; the last line is long, so it scrolls sideways. */
export const CODE_SAMPLE = {
  title: "src/webhooks/retry.ts",
  language: "ts",
  code: `const BASE_MS = 1_000;
const CAP_MS = 30_000;

/** The wait before delivery attempt \`attempt\` (1-based): it doubles each time, up to the cap. */
export function backoff(attempt: number): number {
  return Math.min(CAP_MS, BASE_MS * 2 ** (attempt - 1));
}

export const schedule = (attempts: number) => Array.from({ length: attempts }, (_, i) => backoff(i + 1)).join(" → ");`,
};
/** Command output with long lines, shown with `wrap` and with the copy button beside the code (no header). */
export const CODE_OUTPUT = `FAIL tests/webhooks.test.ts > backoff > is capped at 30 s
AssertionError: expected 32000 to be less than or equal to 30000 at tests/webhooks.test.ts:48:31
Test Files  1 failed | 37 passed (38)   Tests  1 failed | 211 passed (212)   Duration  41.2 s`;
/** A command for the inline-code sentence. */
export const CODE_INLINE = "npm run check";

/** A small change: one hunk at the top of the file, so no range row is drawn. */
export const DIFF_SMALL = {
  path: "src/webhooks/retry.ts",
  oldText: `const BASE_MS = 1_000;

export function backoff(attempt: number): number {
  return BASE_MS;
}
`,
  newText: `const BASE_MS = 1_000;
const CAP_MS = 30_000;

export function backoff(attempt: number): number {
  return Math.min(CAP_MS, BASE_MS * 2 ** (attempt - 1));
}
`,
};

const LINE_CONFIG = (runners: number, retries: number, method: string) => `# Line 1 — main
line: main
runners:
  pool: linux-small
  count: ${runners}
stations:
  - id: plan
    agent: planner
  - id: build
    agent: builder
    retries: ${retries}
  - id: test
    agent: tester
    timeout: 10m
  - id: review
    agent: reviewer
    approvers: [human-ana]
ship:
  method: ${method}
  branch: main
`;
/** A change in three places of one file: three hunks, each under its range row. */
export const DIFF_HUNKS = {
  path: ".factory/line.yml",
  oldText: LINE_CONFIG(4, 2, "squash"),
  newText: LINE_CONFIG(6, 3, "rebase"),
  /** Unchanged lines kept around each change: fewer than the default 3, so the hunks stay apart. */
  context: 1,
};
/** The same text on both sides: the diff says "No changes". */
export const DIFF_SAME = { path: "README.md", text: "# Webhooks\n\nDeliveries are retried with backoff.\n" };

/** `KeyValues`, default layout: one pair per row. */
export const RUN_FACTS: KeyValueItem[] = [
  { label: "Run", value: "R-2293", numeric: true },
  { label: "Order", value: "Retry webhooks with backoff" },
  { label: "Branch", value: "fix/webhook-backoff", numeric: true },
  { label: "Agent", value: "builder-07" },
  { label: "Duration", value: "5m 01s", numeric: true },
  { label: "Tokens", value: "96,400", numeric: true },
];
/** `KeyValues` with `layout="inline"`: pairs side by side. */
export const RUN_FACTS_INLINE: KeyValueItem[] = [
  { label: "Started", value: "14:02:11", numeric: true },
  { label: "Duration", value: "5m 01s", numeric: true },
  { label: "Tokens", value: "96,400", numeric: true },
  { label: "Exit", value: "1", numeric: true },
];

export const EMPTY_TEXT = {
  action: { title: "No runs yet", detail: "Start the order and its runs are listed here.", button: "Start order" },
  plain: { title: "Nothing to review", detail: "Orders that need a person show up here." },
};

/** Workers for the `IdentityPlate` samples; `active` is the one working right now. */
export const PLATE_AGENTS: { name: string; role: string; active?: boolean }[] = [
  { name: "planner-01", role: "Planner" },
  { name: "builder-07", role: "Builder", active: true },
  { name: "tester-03", role: "Tester" },
  { name: "reviewer-02", role: "Reviewer" },
];

/** A whole agent reply: headings, a list, a task list, a table, a code fence, inline code, a link and a quote. */
export const MARKDOWN_REPLY = `## Retry webhooks with backoff

The failing test was right: \`deliver()\` retried at once, so a receiver that was down for a second got five requests in a row. The delay now doubles per attempt; the public API is unchanged.

### What changed

- \`src/webhooks/retry.ts\`: the delay doubles and is capped at **30 s**
- \`tests/webhooks.test.ts\`: two new cases, one of them for the cap
- Nothing in the queue schema

### Checks

- [x] Unit tests, 212 passed
- [x] Type check
- [ ] Load test against staging

| Attempt | Delay | Waited so far |
| :------ | ----: | ------------: |
| 1       |   1 s |           1 s |
| 2       |   2 s |           3 s |
| 3       |   4 s |           7 s |
| 4       |   8 s |          15 s |

\`\`\`ts
export function backoff(attempt: number): number {
  return Math.min(CAP_MS, BASE_MS * 2 ** (attempt - 1));
}
\`\`\`

> The load test needs the staging runner, which R-2294 holds until its review is done.

The schedule follows the [delivery guide](https://example.com/docs/webhooks#retries). Say \`run load test\` when staging is free.
`;

/** A reply that is still arriving: the text stops in the middle of a sentence, inside a list item. */
export const MARKDOWN_STREAM = `Looking at the failure in **R-2293**.

1. \`deliver()\` is called with \`attempt = 6\`
2. the delay comes back as \`32000\`, which is over the`;

// ── Critters ─────────────────────────────────────────────────────────────────────────────────────────────────────

export interface CrewMember {
  name: string;
  role: string;
  kind?: CritterKind;
  status: Status;
  /** A pose word; none lets the status pick. */
  pose?: string;
}
/** The crew of the docs: each worker beside its name and lamp, in its own pose. */
export const CRITTER_CREW: CrewMember[] = [
  { name: "planner-01", role: "Planner", status: "running", pose: "think" },
  { name: "builder-07", role: "Builder", status: "running", pose: "build" },
  { name: "tester-03", role: "Tester", status: "queued", pose: "test" },
  { name: "reviewer-02", role: "Reviewer", status: "blocked", pose: "review" },
  { name: "scribe", role: "Writer", status: "idle" },
  { name: "human-ana", role: "Approver", kind: "human", status: "blocked", pose: "ask" },
  { name: "cart-12", role: "Runner", kind: "runner", status: "done" },
];

/** Names for the contact sheet: whatever a factory calls its workers, seeded into 48 critters. */
export const CRITTER_NAMES: string[] = [
  "planner-01",
  "planner-02",
  "builder-07",
  "builder-12",
  "tester-03",
  "reviewer-02",
  "scribe",
  "triage-bot",
  "deployer",
  "linter",
  "fuzzer-9",
  "doc-writer",
  "migrator",
  "indexer",
  "watchdog",
  "release-captain",
  "gpt-runner-4",
  "claude-impl",
  "sonnet-review",
  "haiku-scout",
  "bisect",
  "flaky-hunter",
  "perf-probe",
  "sec-audit",
  "a11y-check",
  "i18n",
  "cache-warmer",
  "queue-0",
  "queue-1",
  "shard-17",
  "nightly",
  "hotfix",
  "canary",
  "rollback",
  "schema-diff",
  "api-mock",
  "ui-snap",
  "bench",
  "crawler-3",
  "pager",
  "scheduler",
  "merger",
  "dep-bot",
  "orbit",
  "pickle",
  "nyx",
  "otto",
  "bramble",
];

/** The critter's own words: shared by the crew panel in both docs pages. */
export const CRITTER_TEXT = {
  crew: "Seeded from the name: the same name always draws the same critter. Status sets its lamp and whether it moves; pose is any word for what it is doing.",
  kit: "Your own kit: a hat, a ticket, a mark and two poses, then a generator that dresses each team alike. Check it with lintCritterKit in a test.",
  note: "Turn on reduced motion: every pose still reads.",
  colour:
    "Each name is dealt one of the theme's six critter tints (--color-critter-1…6), soft enough never to read as a status. Pin one with traits, or repaint any role with paint: tokens only, and the lamp stays the status's.",
};

/** CN-09's colour strip: every tint of the default kit on one name, then paint written over it. */
export const CRITTER_TINT_NAME = "builder-07";
export const CRITTER_PAINTED: { caption: string; name: string; paint?: Partial<CritterPaint>; inText?: boolean }[] = [
  { caption: "face series-1", name: "planner-01", paint: { face: "var(--color-series-1)" } },
  { caption: "face series-3", name: "planner-01", paint: { face: "var(--color-series-3)" } },
  { caption: "shade series-4", name: "reviewer-02", paint: { shade: "var(--color-series-4)" } },
  { caption: "line info", name: "tester-03", paint: { line: "var(--color-info)" } },
  { caption: "face currentColor", name: "scribe", paint: { face: "currentColor" }, inText: true },
];

/** The critters that show the two custom kits: names, and the pose each takes. */
export const CRITTER_PARTY: { name: string; pose?: string; status: Status }[] = [
  { name: "party-01", status: "idle" },
  { name: "party-02", status: "running", pose: "triage" },
  { name: "party-03", status: "queued", pose: "on-call" },
  { name: "party-04", status: "done", pose: "cheer" },
];
/** Two teams, an ops shift and a person: TEAM_KIT dresses each team alike. */
export const CRITTER_TEAM: string[] = [
  "tester-01",
  "tester-02",
  "tester-03",
  "builder-01",
  "builder-02",
  "builder-03",
  "ops-01",
  "ops-02",
  "human-kai",
];
export { PARTY_KIT, TEAM_KIT };

/** Agent cards drawn with a critter for a `figure` (C-06 in React, C-04 in Svelte): a sim worker each, and its pose. */
export const CRITTER_CARDS: { name: string; pose?: string; kind?: CritterKind }[] = [
  { name: "planner-01", pose: "think" },
  { name: "tester-03", pose: "test" },
  { name: "human-ana", kind: "human" },
];
/** The figure one of those cards draws in place of its identity plate. */
export const critterCardFigure = (card: (typeof CRITTER_CARDS)[number], status: Status): VNode =>
  critter({ name: card.name, status, frame: "plate", pose: card.pose, kind: card.kind });

/* The pose workbench (CN-10). */

/** Where the workbench starts. */
export const CRITTER_BENCH = { name: "planner-01", status: "running" as Status, pose: "think", kit: "built-in" };
/** The name after this one on the contact sheet: the workbench's "another name" button. */
export const nextCritterName = (name: string): string =>
  CRITTER_NAMES[(CRITTER_NAMES.indexOf(name) + 1) % CRITTER_NAMES.length];
/** The six statuses as cells. */
export const CRITTER_STATUS_OPTIONS: SegmentedOption[] = STATUSES.map((s) => ({
  value: s,
  label: STATUS_META[s].label,
}));
export const CRITTER_KIND_OPTIONS: SegmentedOption[] = [
  { value: "agent", label: "Agent" },
  { value: "human", label: "Human" },
  { value: "runner", label: "Runner" },
];
export const CRITTER_KIT_OPTIONS: SegmentedOption[] = [
  { value: "built-in", label: "Built-in" },
  { value: "yours", label: "Your kit" },
];
export const critterBenchKit = (value: string): CritterKit => (value === "yours" ? TEAM_KIT : CRITTER_KIT);

const CHAT_TOOL_KINDS = [
  "read",
  "edit",
  "delete",
  "move",
  "search",
  "execute",
  "fetch",
  "agent",
  "switch_mode",
  "other",
];

/**
 * The pose words the workbench offers, grouped: a kit's poses, the chat's tool kinds, and other words (with
 * `current`). Each word is listed once (a tool kind that is a pose too, under the tool kinds), because a select
 * shows the first option with the value it holds.
 */
export function critterPoseGroups(kit: CritterKit, current = ""): { label: string; words: string[] }[] {
  const groups = [
    { label: "Poses", words: Object.keys(kit.poses).filter((w) => !CHAT_TOOL_KINDS.includes(w)) },
    { label: "Chat tool kinds", words: [...CHAT_TOOL_KINDS] },
    {
      label: "Other words",
      words: ["Thinking", "deploy", "waiting", "celebrating", "label_issue", "triage", "standup"].filter(
        (w) => !Object.hasOwn(kit.poses, w) && !CHAT_TOOL_KINDS.includes(w),
      ),
    },
  ];
  // a word picked under another kit stays in the list, so the select shows what is drawn
  if (current && !groups.some((g) => g.words.includes(current))) groups[2].words.push(current);
  return groups;
}

/** A pose's name for a caption: its label, else the word. */
export const critterPoseLabel = (kit: CritterKit, word: string): string =>
  critterPose(word, "running", { kit }).label || word;

/** The built-in poses, for the strip under the workbench, plus a kit's own. */
export const critterStrip = (kit: CritterKit): string[] => [
  ...Object.keys(CRITTER_POSES),
  ...Object.keys(kit.poses).filter((w) => !(w in CRITTER_POSES)),
];

export interface CritterBenchState {
  name: string;
  kind: CritterKind;
  status: Status;
  pose: string;
  kit: string;
  still: boolean;
}

/** What the workbench critter is: the facts of its pose and the traits its name draws, for KeyValues. */
export function critterReadout(b: CritterBenchState): {
  label: string;
  known: boolean;
  pose: KeyValueItem[];
  traits: KeyValueItem[];
  code: string;
} {
  const kit = critterBenchKit(b.kit);
  const p = critterPose(b.pose, b.status, { kit, kind: b.kind, still: b.still });
  const t = critterTraits(b.name, { kind: b.kind, kit });
  const held = (id?: string) => (id === "tool" ? `tool (${t.tool})` : (id ?? ""));
  const hands = [held(p.hold.L), held(p.hold.R)].filter(Boolean).join(" · ");
  const moves = p.active
    ? p.loops.map((l) => `${l.part} ${l.motion}`).join(" · ") || "Nothing loops in this pose"
    : b.still
      ? "Nothing: still"
      : "Nothing: only running moves";
  const props = [
    `name="${b.name}"`,
    b.kind !== "agent" && `kind="${b.kind}"`,
    `status="${b.status}"`,
    `pose="${b.pose}"`,
    b.still && "still",
    b.kit === "yours" && "kit={TEAM_KIT}",
  ].filter(Boolean);
  return {
    label: `${b.name}, ${STATUS_META[b.status].label}, ${b.pose}`,
    known: p.known,
    pose: [
      { label: "Drawn as", value: p.known ? p.name : `${p.name} (unknown word: the status picks)`, numeric: true },
      { label: "Label", value: p.label },
      { label: "Mark", value: p.mark ?? "none", numeric: true },
      { label: "Face", value: `${p.eyes} eyes · ${p.mouth} mouth`, numeric: true },
      { label: "Holds", value: hands || "nothing", numeric: true },
      { label: "Moves", value: moves, numeric: true },
    ],
    traits: [
      { label: "plan", value: t.plan },
      { label: "body", value: t.body },
      { label: "head", value: t.head },
      { label: "eyes", value: t.eyes },
      { label: "mouth", value: t.mouth },
      { label: "topper", value: t.topper },
      { label: "arms", value: t.arms },
      { label: "legs", value: t.legs },
      { label: "gear", value: t.gear },
      { label: "livery", value: t.livery },
      { label: "quirk", value: t.quirk },
      { label: "tool", value: t.tool },
    ].map((i) => ({ ...i, numeric: true })),
    code: `<Critter ${props.join(" ")} />`,
  };
}

// ── Layout ───────────────────────────────────────────────────────────────────────────────────────────────────────

export interface SessionSample {
  id: string;
  title: string;
  status: Status;
  age: string;
}
/** The aside of the `AppFrame` demo: a session list. `FRAME_SESSION` is the one that is open. */
export const FRAME_SESSIONS: SessionSample[] = [
  { id: "R-2292", title: "Retry webhooks with backoff", status: "running", age: "1m 08s" },
  { id: "R-2294", title: "Rate-limit the search endpoint", status: "blocked", age: "21m" },
  { id: "R-2293", title: "Paginate the audit log export", status: "failed", age: "34m" },
  { id: "R-2291", title: "Dark-mode tokens for invoices", status: "done", age: "2h" },
];
export const FRAME_SESSION = "R-2292";

export const FRAME_TEXT = {
  title: "tester-03",
  stream: "Stream",
  latest: "Latest",
  transcript: "Transcript of R-2292",
  composer: "Message tester-03",
  placeholder: "Add a note to the transcript",
  send: "Send",
};

/** What the transcript holds before anything streams. */
export const TRANSCRIPT_START = [
  "Checked out fix/webhook-backoff at 4f2c91a.",
  "Installing dependencies: 412 packages, 0 changed.",
  "Type check passed.",
  "Running tests/webhooks.test.ts.",
  "backoff > doubles per attempt: passed.",
  "backoff > is capped at 30 s: passed.",
  "deliver > gives up after 5 attempts: passed.",
  "Running tests/queue.test.ts.",
  "queue > delivers in order: passed.",
  "queue > holds a delivery while its receiver is paused: passed.",
  "queue > resumes after a restart: passed.",
  "Running tests/retry.test.ts.",
];
/** Lines appended one per tick while "Stream" is on; both pages cycle through them (`TRANSCRIPT_MORE[n % length]`). */
export const TRANSCRIPT_MORE = [
  "queue > keeps order under retry: passed.",
  "queue > drops a delivery after the last attempt: passed.",
  "Running tests/signing.test.ts.",
  "signing > rejects a stale timestamp: passed.",
  "signing > accepts a rotated secret: passed.",
  "Running tests/api.test.ts.",
  "api > POST /webhooks returns 202: passed.",
  "api > lists deliveries newest first: passed.",
];
/** Milliseconds between streamed lines. */
export const TRANSCRIPT_TICK_MS = 900;
/** The transcript keeps this many lines; older ones are dropped. */
export const TRANSCRIPT_LIMIT = 120;

/** `Panel` with a `footer`: a cost sheet whose total sits on the bottom edge. */
export const COST_ITEMS: KeyValueItem[] = [
  { label: "Plan", value: "12,900", numeric: true },
  { label: "Build", value: "96,400", numeric: true },
  { label: "Test", value: "41,800", numeric: true },
  { label: "Review", value: "33,100", numeric: true },
];
export const COST_TOTAL = { label: "Total tokens", value: "184,200", action: "Export" };

export interface QueueSample {
  id: string;
  title: string;
  status: Status;
  age: string;
}
/** `Panel` with `fill` + `scroll`: more rows than the panel is tall. */
export const QUEUE_ROWS: QueueSample[] = [
  { id: "WO-1099", title: "Retry webhooks with backoff", status: "running", age: "1m" },
  { id: "WO-1100", title: "Rate-limit the search endpoint", status: "blocked", age: "21m" },
  { id: "WO-1101", title: "Paginate the audit log export", status: "failed", age: "34m" },
  { id: "WO-1102", title: "Dark-mode tokens for invoices", status: "queued", age: "41m" },
  { id: "WO-1103", title: "Sign webhook payloads", status: "queued", age: "52m" },
  { id: "WO-1104", title: "Archive runs older than 90 days", status: "queued", age: "1h" },
  { id: "WO-1105", title: "Show cost per order on the board", status: "queued", age: "1h" },
  { id: "WO-1106", title: "Retry flaky browser tests once", status: "queued", age: "2h" },
  { id: "WO-1107", title: "Export the plan as Markdown", status: "idle", age: "3h" },
  { id: "WO-1108", title: "Rotate the staging deploy key", status: "idle", age: "5h" },
  { id: "WO-1109", title: "Group notifications by order", status: "idle", age: "1d" },
  { id: "WO-1110", title: "Search runs by branch name", status: "idle", age: "2d" },
];
export const QUEUE_FOOTER = "12 orders · 1 running";

/** Copy and facts of the two sheet dialogs. The buttons that open them must not be named "Open dialog". */
export const SHEET_TEXT = {
  right: {
    open: "Open side sheet",
    title: "Run R-2293",
    body: "A sheet on the right edge keeps the page in view beside it. On a phone it takes the full width.",
    close: "Close",
  },
  bottom: {
    open: "Open bottom sheet",
    title: "Approve merge",
    body: "fix/webhook-backoff merges into main as one squashed commit. 212 tests passed; the load test has not run.",
    cancel: "Not yet",
    confirm: "Approve",
  },
};

/** Ids of the modes in the `side="top"` menu. */
export const MODE_DEFAULT = "ask";
const MODES = [
  { id: "ask", label: "Ask before edits" },
  { id: "auto", label: "Edit automatically" },
  { id: "plan", label: "Plan only" },
];
/** Items of the mode menu: the current mode is ticked, and a rule separates the two actions from the choices. */
export function modeItems(current: string): MenuItem[] {
  return [
    ...MODES.map((m) => ({ ...m, checked: m.id === current })),
    { id: "compact", label: "Compact transcript", kbd: "⌘K", separator: true },
    { id: "end", label: "End session", danger: true },
  ];
}
/** The label of a mode id, for the menu's trigger; `undefined` for the two actions. */
export const modeLabel = (id: string) => MODES.find((m) => m.id === id)?.label;

export interface TabSample {
  id: string;
  label: string;
  body: string;
  disabled?: boolean;
}
/** More tabs than fit in half a page: the list scrolls sideways. One is disabled. */
export const RUN_TABS: TabSample[] = [
  { id: "summary", label: "Summary", body: "WO-1099 is in Test: 2 of 4 stations done, no rework so far." },
  { id: "plan", label: "Plan", body: "Four steps, written by planner-01 and approved without changes." },
  { id: "changes", label: "Changes", body: "2 files changed: 14 lines added, 3 removed." },
  { id: "tests", label: "Tests", body: "212 passed in 41 s. Two cases are new in this order." },
  { id: "review", label: "Review", body: "reviewer-02 is next. A human approval is required after it." },
  { id: "logs", label: "Logs", body: "1,840 lines across three runs." },
  { id: "artifacts", label: "Artifacts", body: "Nothing was uploaded.", disabled: true },
  { id: "timeline", label: "Timeline", body: "Planned 14:01, building 14:02, testing 14:07." },
  { id: "cost", label: "Cost", body: "184,200 tokens so far, 92% of the order's budget." },
  { id: "settings", label: "Settings", body: "Squash merge into main, human approval required." },
];
