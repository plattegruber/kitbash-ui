/**
 * The one status vocabulary shared by every Kitbash component (2D, chart and isometric).
 * Anything in a factory — a work order, a station, an agent, a run — is in one of these states.
 */
export const STATUSES = ["idle", "queued", "running", "blocked", "failed", "done"] as const;
export type Status = (typeof STATUSES)[number];

/** Colour roles. `neutral` is ink; the rest map 1:1 to a design token. */
export type Tone = "neutral" | "signal" | "info" | "ok" | "warn" | "fail";

export interface StatusMeta {
  label: string;
  tone: Tone;
  /** True when the thing is actively consuming compute. Only active states animate. */
  active: boolean;
}

export const STATUS_META: Record<Status, StatusMeta> = {
  idle: { label: "Idle", tone: "neutral", active: false },
  queued: { label: "Queued", tone: "info", active: false },
  running: { label: "Running", tone: "signal", active: true },
  blocked: { label: "Blocked", tone: "warn", active: false },
  failed: { label: "Failed", tone: "fail", active: false },
  done: { label: "Done", tone: "ok", active: false },
};

/** CSS colour for a tone, usable in `style`, SVG `fill` and `stroke`. */
export const TONE_VAR: Record<Tone, string> = {
  neutral: "var(--foreground)",
  signal: "var(--status-running)",
  info: "var(--status-queued)",
  ok: "var(--status-done)",
  warn: "var(--status-blocked)",
  fail: "var(--destructive)",
};

/** Tailwind text-colour class for a tone (sets `currentColor`, which textures inherit). */
export const TONE_TEXT: Record<Tone, string> = {
  neutral: "text-foreground",
  signal: "text-status-running",
  info: "text-status-queued",
  ok: "text-status-done",
  warn: "text-status-blocked",
  fail: "text-destructive",
};
