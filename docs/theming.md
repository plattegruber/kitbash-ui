[← README](../README.md)

# Theming: the token contract

A Kitbash theme is a set of CSS custom properties named `--bl-*`, all colours, set on the page's root element.
Components never read a colour from anywhere else. This page lists every token a theme must define, what each is
for, the contrast each must reach, and how to check your own theme with the same function Kitbash's tests run on the
built-in light and dark themes.

## How a theme is wired

`src/styles/kitbash.css` holds two layers:

1. **Raw values, per theme.** `:root` (and `[data-theme="light"]`) is the light theme and `[data-theme="dark"]` the
   dark one. These blocks are the only place a colour value is written, and they are what a theme replaces.
2. **Semantic names.** `@theme inline` maps each raw value to a Tailwind colour (`--color-ink: var(--bl-ink)`), which
   gives the utilities (`text-ink`, `bg-surface`, `border-edge`) and the `var(--color-*)` that charts, scenes and
   critters use in SVG. Do not redefine `--color-*`; define the `--bl-*` value behind it.

To restyle, override the raw values after the import, in the same two selectors:

```css
@import "./kitbash/styles/fonts.css";
@import "./kitbash/styles/kitbash.css";

:root {
  --bl-signal: #f25a1f;
  --bl-signal-ink: #a8320a;
}
[data-theme="dark"] {
  --bl-signal: #ff6a33;
  --bl-signal-ink: #ff6a33;
}
```

Or edit `kitbash.css` itself: you own the copy. Four things to keep:

- **Set a token in both blocks, or in neither.** `:root` and `[data-theme="dark"]` weigh the same, so the later rule
  wins: a token you set in `:root` after the import replaces the dark value too. Setting only `--bl-paper: #fff` in
  `:root` gives the dark theme a white page.
- **A theme on an inner element themes all of it.** `createTheme()` puts `data-theme` on `<html>`; given a `root`, or
  with the attribute set by hand, it themes that element instead: a dark panel in a light page, a light one in a dark
  page, charts and scenes included. Give that element its ground (`bg-paper` or `bg-surface`); its text and native
  controls take its theme's ink, as the page's do. Tailwind declares the `--color-*` names on `:root`, and a custom
  property that names another is worked out where it is declared, so `kitbash.css` declares them again on every element
  below the root that carries `data-theme`. Two things follow. To restyle the light theme of such an element, set your
  values on `:root, [data-theme="light"]`, not on `:root` alone. And the `dark:` variant and the grain key on any dark
  ancestor: inside a light element in a dark page they still take their dark form. A `--bl-*` value set on an element
  without `data-theme` is not a theme: a `--bl-ink` set there recolours `text-ink` but not the SVG that reads
  `var(--color-ink)`.
- **A dark theme is `data-theme="dark"`.** The `dark:` variant and the paper grain (`tx-grain`) key on that value. A
  third name works for colours (set the attribute yourself; `createTheme()` knows `light` and `dark`), but it gets the
  light variant and grain, so make a third theme a light one.
- **Set `color-scheme`** beside the values (`light` or `dark`), so native controls and scrollbars match.

## The tokens

Every token below is required, in both themes. `THEME_TOKENS` lists them in code.

### Grounds and ink

| Token          | What it is for                                                                                    |
| :------------- | :------------------------------------------------------------------------------------------------ |
| `--bl-paper`   | The page.                                                                                         |
| `--bl-surface` | Panels, cards and menus: the ground most text stands on. Also text on an ink or tone fill.        |
| `--bl-sunk`    | Wells and tracks, and a hovered row.                                                              |
| `--bl-ink`     | Text and line work. The loudest neutral: focus, checked and selected borders (`border-ink`).      |
| `--bl-ink-2`   | Secondary text.                                                                                   |
| `--bl-ink-3`   | Muted text, axes, captions. Still small text: it must pass on every ground.                       |
| `--bl-line`    | Hairlines: dividers, grid lines, table rules. Decoration-level, so no contrast floor.             |
| `--bl-edge`    | A drawn frame: panels, menus, buttons, tracks. Equal to the ink in light; softer than it in dark. |
| `--bl-plate`   | The hard offset shadow under a plate (`shadow-plate`).                                            |
| `--bl-shade`   | A face in shade on an isometric part: the darkest fill, darker than every ground.                 |

### Signal and status tones

| Token             | What it is for                                                                                    |
| :---------------- | :------------------------------------------------------------------------------------------------ |
| `--bl-signal`     | The one loud colour: what is moving now, and the single primary action. A fill, never small text. |
| `--bl-signal-ink` | Signal for small text (`text-signal-ink`).                                                        |
| `--bl-on-signal`  | Text on a signal fill (the primary button's label).                                               |
| `--bl-info`       | The `queued` tone.                                                                                |
| `--bl-ok`         | The `done` tone.                                                                                  |
| `--bl-warn`       | The `blocked` tone.                                                                               |
| `--bl-fail`       | The `failed` tone.                                                                                |

`running` uses `--bl-signal`; `idle` uses the ink. The status vocabulary and its tones are in `src/core/status.ts`.
`info`, `ok`, `warn` and `fail` are also fills under `--bl-surface` text (a solid `Badge`); a contrast ratio is the
same either way round, so the tone's own pass on `--bl-surface` covers it.

### Series

`--bl-series-1` … `--bl-series-4`: categorical colours for charts, always in this order. The built-in sets were
chosen to stay apart under the common colour-vision deficiencies on `--bl-surface`; a replacement set should be
checked the same way (the contract below checks only that each shows on a panel).

### Critters

| Token                               | What it is for                                                                                    |
| :---------------------------------- | :------------------------------------------------------------------------------------------------ |
| `--bl-critter-line`                 | Outlines, features, pupils. Light: the ink. Dark: the hairline colour, a dark line on a lit body. |
| `--bl-critter-face`                 | Bodies and heads: the fill a tint replaces.                                                       |
| `--bl-critter-shade`                | Screens, visors, undersides, hair.                                                                |
| `--bl-critter-detail`               | Seams, rivets, livery, the ground under a critter.                                                |
| `--bl-critter-eye`                  | Eye sockets, glints, the inside of a mouth. Never tinted.                                         |
| `--bl-critter-1` … `--bl-critter-6` | Identity tints, dealt to critters by name. Never a state: calmer than every status tone.          |

### Not theme tokens

These live in `@theme inline` and are the same in every theme. Tailwind writes them into the utilities at build time,
so change them by redeclaring them in your own `@theme inline { … }` after the import, not per theme:

- **Fonts:** `--font-sans` (prose), `--font-label` (the `label` role, condensed), `--font-mono` (the `num` role,
  tabular figures). `fonts.css` loads IBM Plex in the weights the components use: sans 400, 500, 600; condensed 600,
  700; mono 400, 500. A replacement needs the same weights, and mono needs tabular figures.
- **Easing:** `--ease-snap` (feedback: a press, a chevron, a tab) and `--ease-settle` (a value landing: a stamp, a
  bar). Keep durations as the motion rule says (100–200 ms feedback, up to 700 ms data).
- **Shape:** `--radius-xs|sm|md` and `--shadow-plate|plate-lg`. Changing them changes the look the design rules
  describe (2 px radius, hard offsets, no blur), so do it knowingly.

`--bl-stamp-tilt`, `--bl-draw-len` and `--bl-belt-shift` are per-element knobs the components set, not theme tokens.

## The contrast rules

Ratios are WCAG 2 contrast ratios. Every pair must pass in every theme.

| What                                 | Pairs                                                                                                 | At least |
| :----------------------------------- | :---------------------------------------------------------------------------------------------------- | :------- |
| Small text on a ground               | `ink`, `ink-2`, `ink-3`, `signal-ink`, `info`, `ok`, `warn`, `fail` on `paper`, `surface` and `sunk`  | 4.5:1    |
| A mark on a panel                    | `signal`, `series-1` … `series-4` on `surface`                                                        | 3:1      |
| A drawn frame                        | `edge` on `paper`, `surface` and `sunk`                                                               | 3:1      |
| … never louder than the ink it holds | `edge` on `surface` at most `ink` on `surface`                                                        | (max)    |
| Text on fills, inverted text         | `on-signal` on `signal`; `paper` on `ink`; `surface` on `ok`                                          | 4.5:1    |
| A critter's line                     | `critter-line` on `critter-face` and each of `critter-1` … `critter-6`                                | 4.5:1    |
| A critter's detail                   | `critter-detail` on the same seven bodies                                                             | 3:1      |
| A tint is identity, not a signal     | each `critter-1` … `critter-6` less coloured than every one of `signal`, `info`, `ok`, `warn`, `fail` | (chroma) |

"Less coloured" is measured as the largest RGB channel less the smallest (0–255). Charts and scenes draw text over
shapes, where a browser audit such as axe cannot judge contrast, which is why the tokens themselves are checked.

## Checking your theme

`checkTheme(tokens)` (in `kitbash/core/ui/theme-check.ts`, registry item `core-theme-check`) takes the tokens as a
map from name to value and returns what is missing, what it could not read, and every pair above with its ratio:

```ts
type ThemeCheck = {
  ok: boolean; // nothing missing or unreadable, every pair and tint passes
  missing: string[]; // e.g. ["--bl-edge"]
  unreadable: string[]; // defined, but not a colour it reads
  contrast: { fg: string; bg: string; ratio: number; min: number; max?: number; ok: boolean; rule: string }[];
  tints: { tint: string; chroma: number; tone: string; toneChroma: number; ok: boolean }[];
};
```

**On a page**, read the computed values (after your stylesheet has loaded), once per theme:

```ts
import { THEME_TOKENS, checkTheme } from "@/kitbash/core";

const root = document.documentElement;
const before = root.dataset.theme;
for (const name of ["light", "dark"]) {
  root.dataset.theme = name;
  const style = getComputedStyle(root);
  const result = checkTheme(Object.fromEntries(THEME_TOKENS.map((t) => [t, style.getPropertyValue(t)])));
  for (const c of result.contrast.filter((c) => !c.ok))
    console.warn(`${name}: ${c.fg} on ${c.bg} is ${c.ratio.toFixed(2)}:1, needs ${c.min}:1 (${c.rule})`);
  if (result.missing.length || result.unreadable.length) console.warn(name, result.missing, result.unreadable);
}
if (before === undefined) delete root.dataset.theme;
else root.dataset.theme = before;
```

**In a test**, parse your stylesheet with `themeFromCss(css, selector)`. It reads the custom properties of the first
rule for that selector, follows `var(--bl-…)` and your own `var(--brand-…)` between them, and ignores comments.
Spread the blocks in the order the cascade applies them, Kitbash's under yours, so a theme that overrides a few
tokens is checked with the rest it inherits:

```ts
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { checkTheme, themeFromCss } from "../src/kitbash/core/ui/theme-check";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const [kit, app] = [read("../src/kitbash/styles/kitbash.css"), read("../src/theme.css")];
const dark = '[data-theme="dark"]';
const light = { ...themeFromCss(kit), ...themeFromCss(app) };
const darkTheme = { ...light, ...themeFromCss(kit, dark), ...themeFromCss(app), ...themeFromCss(app, dark) };
it.each([
  ["light", light],
  ["dark", darkTheme],
])("%s meets the Kitbash contract", (_, tokens) => {
  const result = checkTheme(tokens);
  expect(result.contrast.filter((c) => !c.ok)).toEqual([]);
  expect(result).toMatchObject({ ok: true, missing: [], unreadable: [] });
});
```

This order assumes your stylesheet comes after the import; with your own blocks only (no `kit`), it requires your
theme to define every token. Keys may be written short (`paper` for `--bl-paper`), and `contrastRatio(a, b)` gives
the ratio of any two colours. `tests/tokens.test.ts` runs `checkTheme` on Kitbash's own themes and on a sample
high-contrast theme.

## Limits

- **Colour formats:** hex (`#rgb`, `#rrggbb`, and the alpha forms when fully opaque) and `rgb()` / `rgba()` (commas or
  spaces, numbers or percentages). A value in `oklch()`, `hsl()`, a named colour or with transparency is reported in
  `unreadable`; convert it to hex to check it. In a browser, `getPropertyValue` returns a custom property as written
  (with any `var()` worked out), not converted to `rgb()`, so this holds there too.
- **WCAG 2 ratios only.** The check does not use APCA, and does not judge the series for colour-vision separation.
- **Hairlines, plate, shade and eye** have no contrast floor. They are checked only for being defined and readable.
- **It checks tokens, not pages.** Run `npm run a11y` (axe in a real browser) on the pages that use your theme as
  well; it sees what components draw, where this sees what they draw with.
