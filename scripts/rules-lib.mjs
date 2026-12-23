// The rules in AGENTS.md that a machine can check, as pure functions so they can be tested. The CLI is check-rules.mjs.

const PALETTE =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const UTIL = "bg|text|border|ring|fill|stroke|from|via|to|outline|decoration|divide|shadow|accent|caret";

/** `#rgb`, `#rgba`, `#rrggbb` and `#rrggbbaa`; any other length is not a colour. */
const HEX = /#([0-9a-fA-F]{3,8})\b(?![\w-])/g;
const HEX_LENGTHS = new Set([3, 4, 6, 8]);
/**
 * What comes just before a value that is surely a colour: an arbitrary class (`bg-[`), a custom property, or a
 * property or attribute that takes one (`fill="`, `color: "`, `"stroke":`).
 */
const COLOUR_PLACE =
  /(?:\[|--[\w-]+\s*:\s*|(?:colou?r|fill|stroke|background|bg|border|shadow|outline|accent|caret|decoration|stop-color|flood-color|lighting-color)[\w-]*["'`]?\s*[:=]\s*["'`]?)$/i;

/**
 * Raw colours on a line: functional notation anywhere, a hex value with a letter in it anywhere, and a hex value
 * of digits only where it is plainly a colour. `"#431"` in sample data is an issue number, not a colour.
 */
function rawColours(line) {
  const found = [...line.matchAll(/\b(?:rgb|hsl|oklch|oklab)a?\(/g)].map((m) => m[0]);
  for (const m of line.matchAll(HEX)) {
    if (!HEX_LENGTHS.has(m[1].length)) continue;
    if (/[a-fA-F]/.test(m[1]) || COLOUR_PLACE.test(line.slice(0, m.index))) found.push(m[0]);
  }
  return found;
}

const SCROLLER = /\boverflow-(?:x-|y-)?(?:auto|scroll)\b/;
const POSITIONED = /(?:^|[\s"'`])(?:relative|absolute|fixed|sticky)(?=$|[\s"'`])/;
/** A class string that makes a scroller and does not position it, as written in one string on the line. */
function unanchoredScrollers(line) {
  return [...line.matchAll(/"[^"]*"|'[^']*'|`[^`]*`/g)]
    .map((m) => m[0])
    .filter((text) => SCROLLER.test(text) && !POSITIONED.test(text))
    .map((text) => text.match(SCROLLER)[0]);
}

/**
 * Whether the example app is held to stock components (AGENTS.md, `src/example/`): no restyling of a component from
 * outside, no arbitrary type sizes or colours. `node scripts/check-rules.mjs --example-stock` checks it regardless.
 */
export const EXAMPLE_STOCK = false; // turned on when the example adopts stock components
const inExample = (f, { exampleStock = EXAMPLE_STOCK } = {}) => exampleStock && f.startsWith("src/example/");
/** A class that reaches into a component by its parts: `[&_[data-part=value]]:text-2xl`, `*:data-[part=label]:…`. */
const PART_RESTYLE = /[^\s"'`]*(?:\[&[^\s"'`]*\[data-part=|data-\[part=)[^\s"'`]*/g;
/**
 * An arbitrary type size, colour, shadow or radius: `text-[11px]`, `bg-[var(--x)]`, `shadow-[inset_…]`,
 * `border-(--x)`, `rounded-[3px]`, or the same as an arbitrary property: `[font-size:11px]`, `[color:var(--x)]`.
 */
const ARBITRARY_LOOK =
  /(?<![\w-])(?:[^\s"'`]*:)?(?:(?:text|bg|shadow|border(?:-[trblxyse])?|fill|stroke|ring|outline|leading|tracking|font|rounded(?:-[trblse]{1,2})?)-(?:\[[^\]\s]+\]|\([^)\s]+\))|\[(?:color|background(?:-color|-image)?|font-(?:size|weight|family)|line-height|letter-spacing|box-shadow|border(?:-[a-z]+)*-(?:color|radius)|border-radius|fill|stroke|outline-color):[^\]\s]+\])/g;

/** [name, which files (path, options), pattern or a function from a line to what it found, why] */
export const RULES = [
  ["raw-colour", (f) => !f.endsWith("kitbash.css"), rawColours, "Rule 1: colours live in kitbash.css; use a token"],
  [
    "animation-longhand",
    (f) => /^src\/core\/.*\.ts$/.test(f),
    /["'](?:animation|transition)-(?:delay|play-state|duration|timing-function|name|iteration-count)["']\s*:/g,
    "Put it in the `animation` or `transition` shorthand: a renderer that updates the shorthand alone resets the longhand",
  ],
  [
    "palette-class",
    () => true,
    new RegExp(`\\b(?:${UTIL})-(?:${PALETTE})-\\d{2,3}\\b|\\b(?:${UTIL})-(?:white|black)\\b`, "g"),
    "Rule 1: use the semantic utilities, not the Tailwind palette",
  ],
  [
    "built-class",
    (f) => !f.endsWith(".css"),
    new RegExp(`\\b(?:${UTIL})-\\$\\{`, "g"),
    "Rule 9: class names are literal; use the lookup tables in status.ts",
  ],
  [
    "soft-shadow",
    () => true,
    /\bshadow-(?:sm|md|lg|xl|2xl)\b|\bblur-(?:sm|md|lg|xl)\b|\bbackdrop-blur|\bbg-gradient-|\bbg-linear-|\brounded-full\b/g,
    "Rule 7: drawn, not floated",
  ],
  [
    "font-family",
    (f) => !f.endsWith(".css"),
    /\bfont-(?:sans|mono|serif|label)\b|font-family/g,
    "Rule 8: use the `label` and `num` roles",
  ],
  [
    "status-flag",
    (f) => f.includes("/core/") || f.includes("/react/") || f.includes("/svelte/"),
    /\bis(?:Failed|Running|Blocked|Done|Queued|Success|Error|Pending)\b|\bstatus\w*\s*(?:[=!]==?|:)\s*["'](?:success|error|pending)["']/g,
    "Rule 2: one status vocabulary",
  ],
  [
    "core-framework",
    (f) => f.includes("/core/"),
    /from\s+["'](?:react|react-dom|svelte|react-aria-components)(?:\/[^"']*)?["']/g,
    "The core never imports a framework",
  ],
  [
    "alias-import",
    (f) => /\/(core|react|svelte)\//.test(f),
    /from\s+["']@\//g,
    "Library files import by relative path to a specific file",
  ],
  [
    "barrel-import",
    (f) => /\/(core|react|svelte)\//.test(f) && !/index\.ts$/.test(f),
    /from\s+["']\.{1,2}(?:\/core)?(?:\/index)?["']/g,
    "Library files import a specific file, never a barrel",
  ],
  [
    "scroll-anchor",
    (f) => /\/(core|react|svelte|docs|docs-svelte|demo)\//.test(f),
    unanchoredScrollers,
    "A scroller is positioned (`relative`), or the visually hidden text inside it is placed outside it and the page scrolls",
  ],
  [
    "example-restyle",
    inExample,
    PART_RESTYLE,
    "The example uses components as they ship: no restyling them by `data-part`. If it needs a look the kit lacks, add it to the kit",
  ],
  [
    "example-arbitrary",
    inExample,
    ARBITRARY_LOOK,
    "The example uses the kit's type and colour: no arbitrary type sizes, colours, shadows or radii. Layout values (grid-cols-[…], max-h-[…]) are fine",
  ],
  [
    "shell-geometry",
    (f) => /\/(react|svelte)\//.test(f),
    /\bMath\.(?:sin|cos|atan2|hypot)\b/g,
    "Shells never contain drawing or geometry",
  ],
];

/** Rule 5: nothing that moves once (a transition, a one-shot animation) may take longer than this. */
export const MAX_MOTION_MS = 700;
const DURATION = /\bduration-(\d+)\b|(?<![\w.-])(\d*\.?\d+)(ms|s)\b/g;
const TIMED = /transition|animation|--animate-|\bduration-|\bms\b/;

/**
 * Durations on a line that break rule 5. Continuous work indicators (`infinite`: a belt, a lamp) are a different
 * thing from "how long does a change take" and are not limited here. Delays are not durations, but a line is
 * too little context to tell them apart, so keep them under the limit too or mark the line `rules-ignore`.
 */
export function slowMotion(line) {
  if (!TIMED.test(line) || /\binfinite\b/.test(line)) return [];
  const found = [];
  for (const m of line.matchAll(DURATION)) {
    const ms = m[1] !== undefined ? Number(m[1]) : Number(m[2]) * (m[3] === "s" ? 1000 : 1);
    if (ms > MAX_MOTION_MS) found.push(m[0]);
  }
  return found;
}

/**
 * Every violation on one line of one file. `rel` is the path from the repo root, with forward slashes.
 * `options.exampleStock` overrides `EXAMPLE_STOCK`.
 */
export function checkLine(rel, line, options = {}) {
  if (line.includes("rules-ignore") || /^\s*(?:\*|\/\/|\/\*)/.test(line)) return []; // comments are prose
  const out = [];
  for (const [name, applies, pattern, why] of RULES) {
    if (!applies(rel, options)) continue;
    const found = typeof pattern === "function" ? pattern(line) : [...line.matchAll(pattern)].map((m) => m[0]);
    for (const match of found) out.push({ name, match, why });
  }
  if (/^src\/(core|react|svelte|styles)\//.test(rel))
    for (const match of slowMotion(line))
      out.push({ name: "slow-motion", match, why: `Rule 5: a change takes at most ${MAX_MOTION_MS} ms` });
  return out;
}
