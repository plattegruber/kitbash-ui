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

/**
 * What each status is called (`label`), the tone it is drawn in and whether it animates (`active`). Read it instead
 * of branching on a status: only `running` is active.
 */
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
  neutral: "var(--color-ink)",
  signal: "var(--color-signal)",
  info: "var(--color-info)",
  ok: "var(--color-ok)",
  warn: "var(--color-warn)",
  fail: "var(--color-fail)",
};

/** Tailwind text-colour class for a tone (sets `currentColor`, which textures inherit). */
export const TONE_TEXT: Record<Tone, string> = {
  neutral: "text-ink",
  signal: "text-signal",
  info: "text-info",
  ok: "text-ok",
  warn: "text-warn",
  fail: "text-fail",
};
