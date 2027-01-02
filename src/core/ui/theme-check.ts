// The theme contract as code: the custom properties a theme defines, and the contrast each must reach.
// docs/theming.md explains each token; tests/tokens.test.ts runs this on the built-in light and dark themes.

const GROUNDS = ["paper", "surface", "sunk"] as const;
const TEXT = ["ink", "ink-2", "ink-3", "signal-ink", "info", "ok", "warn", "fail"] as const;
const MARKS = ["signal", "series-1", "series-2", "series-3", "series-4"] as const;
const TONES = ["signal", "info", "ok", "warn", "fail"] as const;
const TINTS = ["critter-1", "critter-2", "critter-3", "critter-4", "critter-5", "critter-6"] as const;

/** Every custom property a theme must define, in the order kitbash.css declares them. */
export const THEME_TOKENS = [
  ...["paper", "surface", "sunk", "ink", "ink-2", "ink-3", "line", "edge", "plate", "shade"],
  ...["signal", "signal-ink", "on-signal", "info", "ok", "warn", "fail"],
  ...["series-1", "series-2", "series-3", "series-4"],
  ...["critter-line", "critter-face", "critter-shade", "critter-detail", "critter-eye", ...TINTS],
].map((name) => `--bl-${name}`);

/** One pair of colours the contract asks to be told apart. */
export interface ThemeContrast {
  /** The token drawn on top, as a custom property name (`--bl-ink-3`). */
  fg: string;
  /** The token it stands on. */
  bg: string;
  /** The WCAG 2 contrast ratio, from 1 to 21. */
  ratio: number;
  /** The least the pair must reach: 4.5 for text and a critter's line, 3 for marks, frames and details. */
  min: number;
  /** The most it may reach, where a pair must stay quieter than another (a frame is never louder than the text). */
  max?: number;
  ok: boolean;
  /** What the pair is for, in a few words. */
  rule: string;
}

/** A critter tint, which is identity and must stay less coloured than every status tone. */
export interface ThemeTint {
  tint: string;
  /** How coloured the tint is: its largest RGB channel less its smallest, 0–255. */
  chroma: number;
  /** The least coloured status tone, which the tint must stay below. */
  tone: string;
  toneChroma: number;
  ok: boolean;
}

export interface ThemeCheck {
  /** True when nothing is missing or unreadable and every pair and tint passes. */
  ok: boolean;
  /** Tokens from `THEME_TOKENS` the theme does not define (or defines as an empty string). */
  missing: string[];
  /**
   * Tokens defined with a value this check cannot read as an opaque colour, or that name a property it was not
   * given. Write hex or `rgb`, without alpha.
   */
  unreadable: string[];
  /** Every pair whose two tokens could be read. */
  contrast: ThemeContrast[];
  tints: ThemeTint[];
}

type Rgb = [number, number, number];

/** A number, or a percentage of `whole`. */
const amount = (text: string, whole: number) =>
  text.endsWith("%") ? (Number(text.slice(0, -1)) / 100) * whole : Number(text);

/** An opaque sRGB colour from hex (3, 4, 6 or 8 digits) or `rgb`/`rgba` notation, comma or space separated. */
function parseColour(value: string): Rgb | undefined {
  const v = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(v);
  if (hex) {
    const digits = hex[1].length <= 4 ? [...hex[1]].map((d) => d + d) : hex[1].match(/../g)!;
    const [r, g, b, a = 255] = digits.map((d) => parseInt(d, 16));
    return a === 255 ? [r, g, b] : undefined;
  }
  const fn = /^rgba?\(\s*([^)]*)\)$/.exec(v);
  if (!fn) return undefined;
  const parts = fn[1].split(/\s*[,/]\s*|\s+/).filter(Boolean);
  if (parts.length !== 3 && parts.length !== 4) return undefined;
  const rgb = parts.slice(0, 3).map((p) => amount(p, 255));
  const alpha = parts[3] === undefined ? 1 : amount(parts[3], 1);
  if (![...rgb, alpha].every(Number.isFinite) || alpha < 1) return undefined;
  return rgb.map((c) => Math.min(255, Math.max(0, c))) as Rgb;
}

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratioOf = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const chromaOf = (rgb: Rgb) => Math.max(...rgb) - Math.min(...rgb);

/** The WCAG 2 contrast ratio of two colours in hex or `rgb` notation; undefined when either cannot be read. */
export function contrastRatio(a: string, b: string): number | undefined {
  const [x, y] = [parseColour(a), parseColour(b)];
  return x && y ? ratioOf(x, y) : undefined;
}

const tokenName = (name: string) => (name.startsWith("--") ? name : `--bl-${name}`);

/**
 * Check a theme against the contract. `tokens` maps custom property names (`--bl-paper`, or `paper` for short) to
 * values, as `themeFromCss` or `getComputedStyle(el).getPropertyValue` gives them. A value may name another token
 * (`var(--bl-ink)`); it is followed within `tokens`.
 */
export function checkTheme(tokens: Record<string, string>): ThemeCheck {
  const raw = new Map(Object.entries(tokens).map(([k, v]) => [tokenName(k), String(v ?? "").trim()]));
  // a value that names another token is followed, and so is its fallback; a loop resolves to nothing
  const resolve = (value: string, seen: ReadonlySet<string>): string => {
    const ref = /^var\(\s*(--[\w-]+)\s*(?:,\s*([\s\S]*))?\)$/.exec(value);
    if (!ref) return value;
    const [, name, fallback = ""] = ref;
    const found = seen.has(name) ? "" : resolve(raw.get(name) ?? "", new Set([...seen, name]));
    return found || resolve(fallback.trim(), seen);
  };
  const missing: string[] = [];
  const unreadable: string[] = [];
  const colours = new Map<string, Rgb>();
  for (const name of THEME_TOKENS) {
    const rgb = parseColour(resolve(raw.get(name) ?? "", new Set([name])));
    if (!raw.get(name)) missing.push(name);
    else if (!rgb) unreadable.push(name);
    else colours.set(name, rgb);
  }

  const contrast: ThemeContrast[] = [];
  const pair = (fg: string, bg: string, min: number, rule: string, max?: number) => {
    const [a, b] = [colours.get(`--bl-${fg}`), colours.get(`--bl-${bg}`)];
    if (!a || !b) return;
    const ratio = ratioOf(a, b);
    const ok = ratio >= min && (max === undefined || ratio <= max);
    contrast.push({ fg: `--bl-${fg}`, bg: `--bl-${bg}`, ratio, min, ...(max === undefined ? {} : { max }), ok, rule });
  };
  for (const fg of TEXT) for (const bg of GROUNDS) pair(fg, bg, 4.5, "small text on a ground");
  for (const fg of MARKS) pair(fg, "surface", 3, "a mark on a panel");
  const inkOnSurface = contrast.find((c) => c.fg === "--bl-ink" && c.bg === "--bl-surface")?.ratio;
  pair("edge", "paper", 3, "a drawn frame on the page");
  pair("edge", "surface", 3, "a drawn frame, never louder than the ink it holds", inkOnSurface);
  pair("edge", "sunk", 3, "a drawn frame round a well");
  pair("on-signal", "signal", 4.5, "text on the signal fill");
  pair("paper", "ink", 4.5, "inverted text");
  pair("surface", "ok", 4.5, "text on an ok fill");
  for (const bg of ["critter-face", ...TINTS]) {
    pair("critter-line", bg, 4.5, "a critter's line on its body");
    pair("critter-detail", bg, 3, "a critter's detail on its body");
  }

  const tones = TONES.flatMap((t) => {
    const rgb = colours.get(`--bl-${t}`);
    return rgb ? [{ tone: `--bl-${t}`, chroma: chromaOf(rgb) }] : [];
  }).sort((a, b) => a.chroma - b.chroma);
  const tints: ThemeTint[] = [];
  for (const t of TINTS) {
    const rgb = colours.get(`--bl-${t}`);
    if (!rgb || tones.length === 0) continue;
    const chroma = chromaOf(rgb);
    tints.push({
      tint: `--bl-${t}`,
      chroma,
      tone: tones[0].tone,
      toneChroma: tones[0].chroma,
      ok: chroma < tones[0].chroma,
    });
  }

  return {
    ok: missing.length === 0 && unreadable.length === 0 && contrast.every((c) => c.ok) && tints.every((t) => t.ok),
    missing,
    unreadable,
    contrast,
    tints,
  };
}

/**
 * The custom properties declared in the first rule for `selector` in a stylesheet's text, values as written (your
 * own `--brand-*` too, so a token that names one can be followed). Comments and `!important` are ignored; nested
 * rules are not read.
 * For a theme that overrides only some tokens of another, spread both:
 * `{ ...themeFromCss(css), ...themeFromCss(css, '[data-theme="dark"]') }`.
 */
export function themeFromCss(css: string, selector = ":root"): Record<string, string> {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  // Match a whole member of a flat selector list, wherever it appears in the list.
  let from = 0;
  for (const rule of text.matchAll(/(?:^|[};])([^{};]+)\{/g)) {
    const list = rule[1].trim();
    if (list === selector || list.split(",").some((part) => part.trim() === selector)) {
      from = rule.index + rule[0].length;
      break;
    }
  }
  if (!from) return {};
  const end = text.indexOf("}", from);
  const body = text.slice(from, end === -1 ? undefined : end);
  const value = (text: string) => text.trim().replace(/\s*!important$/i, "");
  return Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)].map((m) => [m[1], value(m[2])]));
}
