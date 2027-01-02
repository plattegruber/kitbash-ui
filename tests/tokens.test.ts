import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { THEME_TOKENS, checkTheme, contrastRatio, themeFromCss } from "../src/core/ui/theme-check";

// Charts and scenes draw text over shapes, where a browser audit cannot judge contrast. This checks the tokens
// themselves, with the same checkTheme() an app runs on its own theme (docs/theming.md).
const css = readFileSync(new URL("../src/styles/kitbash.css", import.meta.url), "utf8");

describe.each([
  ["light", themeFromCss(css)],
  ["dark", themeFromCss(css, '[data-theme="dark"]')],
])("%s theme tokens", (_, tokens) => {
  const result = checkTheme(tokens);
  it("defines every token in a colour the check reads", () => {
    expect(result.missing).toEqual([]);
    expect(result.unreadable).toEqual([]);
  });
  it("a face in shade (an iso part's neutral solid face) is the darkest fill: ink on paper, darker than paper in the dark", () => {
    const value = (name: string): string => {
      const v = tokens[name];
      return v.startsWith("var(") ? value(v.slice(4, -1)) : v;
    };
    // darker is nearer black
    for (const g of ["--bl-paper", "--bl-surface", "--bl-sunk"])
      expect(contrastRatio("#000000", value("--bl-shade"))!, `shade vs ${g}`).toBeLessThan(
        contrastRatio("#000000", value(g))!,
      );
  });
  it("checks every pair the contract names", () => {
    // 8 text tokens x 3 grounds, 5 marks, 3 frames, 3 fills and inversions, 2 critter roles x 7 bodies
    expect(result.contrast).toHaveLength(24 + 5 + 3 + 3 + 14);
    expect(result.tints).toHaveLength(6);
  });
  it.each(result.contrast.map((c) => [`${c.fg} on ${c.bg}`, c] as const))("%s", (_, c) => {
    expect(c.ratio, c.rule).toBeGreaterThanOrEqual(c.min);
    if (c.max !== undefined) expect(c.ratio, c.rule).toBeLessThanOrEqual(c.max);
  });
  it.each(result.tints.map((t) => [t.tint, t] as const))("%s stays calmer than every status tone", (_, t) => {
    expect(t.chroma, `${t.tint} vs ${t.tone}`).toBeLessThan(t.toneChroma);
  });
  it("passes as a whole", () => expect(result.ok).toBe(true));
});

describe("checkTheme on an app's theme", () => {
  // A sample high-contrast theme, as an app would write it: black on white, saturated tones, pale critter tints.
  const highContrast: Record<string, string> = {
    paper: "#ffffff",
    surface: "#ffffff",
    sunk: "#f0f0f0",
    ink: "#000000",
    "ink-2": "#1a1a1a",
    "ink-3": "#333333",
    line: "#000000",
    edge: "var(--bl-ink-3)",
    plate: "var(--bl-ink)",
    shade: "var(--bl-ink)",
    signal: "#d63c00",
    "signal-ink": "#a82e00",
    "on-signal": "#000000",
    info: "#0033cc",
    ok: "#00602e",
    warn: "#6b4700",
    fail: "#b00000",
    "series-1": "#0033cc",
    "series-2": "#d63c00",
    "series-3": "#00766c",
    "series-4": "#6a2fb8",
    "critter-line": "var(--bl-ink)",
    "critter-face": "var(--bl-surface)",
    "critter-shade": "var(--bl-sunk)",
    "critter-detail": "var(--bl-ink-3)",
    "critter-eye": "var(--bl-surface)",
    "critter-1": "rgb(225 232 250)",
    "critter-2": "rgb(250, 228, 214)",
    "critter-3": "rgb(214 240 234)",
    "critter-4": "rgb(236 228 250)",
    "critter-5": "rgba(247, 238, 205, 1)",
    "critter-6": "rgb(100% 89% 92%)",
  };

  it("passes a sample high-contrast theme, written with short names, hex, rgb and var()", () => {
    const result = checkTheme(highContrast);
    expect(result.contrast.filter((c) => !c.ok)).toEqual([]);
    expect(result).toMatchObject({ ok: true, missing: [], unreadable: [] });
  });

  it("names what is missing, what it cannot read, and what fails", () => {
    const { paper: _, ...rest } = highContrast;
    const result = checkTheme({
      ...rest,
      "ink-3": "#bbbbbb",
      info: "oklch(0.5 0.2 260)",
      edge: "var(--brand-frame)",
      "series-1": "#0033cc80",
    });
    expect(result.ok).toBe(false);
    expect(result.missing).toEqual(["--bl-paper"]);
    expect(result.unreadable).toEqual(["--bl-edge", "--bl-info", "--bl-series-1"]);
    const failing = result.contrast.filter((c) => !c.ok).map((c) => `${c.fg} on ${c.bg}`);
    expect(failing).toContain("--bl-ink-3 on --bl-surface");
    // a pair with a token that cannot be read is left out, never reported as NaN
    expect(result.contrast.some((c) => c.fg === "--bl-paper" || c.bg === "--bl-paper")).toBe(false);
    expect(result.contrast.every((c) => Number.isFinite(c.ratio))).toBe(true);
  });

  it("holds a frame to the text it frames, and a tint below every tone", () => {
    const loud = checkTheme({ ...highContrast, edge: "#000000", "ink-3": "#333333", ink: "#222222" });
    const frame = loud.contrast.find((c) => c.fg === "--bl-edge" && c.bg === "--bl-surface")!;
    expect(frame).toMatchObject({ ok: false, max: contrastRatio("#222222", "#ffffff") });
    const garish = checkTheme({ ...highContrast, "critter-2": "#ffd000" });
    expect(garish.tints.find((t) => t.tint === "--bl-critter-2")).toMatchObject({ ok: false });
    expect(garish.ok).toBe(false);
  });

  it("follows var() with fallbacks and stops at a loop", () => {
    const result = checkTheme({
      ...highContrast,
      edge: "var(--bl-nope, #333333)",
      "critter-line": "var(--bl-critter-shade)",
      "critter-shade": "var(--bl-critter-line)",
    });
    expect(result.unreadable).toEqual(["--bl-critter-line", "--bl-critter-shade"]);
    expect(result.contrast.find((c) => c.fg === "--bl-edge" && c.bg === "--bl-paper")?.ok).toBe(true);
    // a fallback may itself name a token and span several lines
    const nested = checkTheme({ ...highContrast, edge: "var(--bl-nope, var(\n  --bl-ink-3\n))" });
    expect(nested.unreadable).toEqual([]);
    expect(nested.contrast.find((c) => c.fg === "--bl-edge" && c.bg === "--bl-surface")?.ratio).toBeCloseTo(
      contrastRatio("#333333", "#ffffff")!,
    );
  });

  it("reads a stylesheet's own custom properties, so a token may name a brand colour", () => {
    const sheet = `/* brand */ :root { --brand-ink: #101010; }
      .ocean { --bl-ink: var(--brand-ink); --bl-paper: #fff; /* a note; with --bl-fake: #f00 */ }`;
    const tokens = { ...themeFromCss(sheet), ...themeFromCss(sheet, ".ocean") };
    expect(tokens).toEqual({ "--brand-ink": "#101010", "--bl-ink": "var(--brand-ink)", "--bl-paper": "#fff" });
    expect(checkTheme(tokens).contrast.find((c) => c.fg === "--bl-ink" && c.bg === "--bl-paper")?.ok).toBe(true);
    expect(themeFromCss(sheet, ".missing")).toEqual({});
    expect(themeFromCss(":root{--bl-ink:#000 !important;--bl-paper:#fff}")).toEqual({
      "--bl-ink": "#000",
      "--bl-paper": "#fff",
    });
  });

  it("checks the documented light override with :root anywhere in the selector list", () => {
    for (const selectors of [':root, [data-theme="light"]', ".app, :root, .panel", '[data-theme="light"], :root']) {
      const app = themeFromCss(`${selectors} { --bl-ink: var(--bl-paper); } :root { --bl-ink: var(--bl-edge); }`);
      expect(app).toEqual({ "--bl-ink": "var(--bl-paper)" });
      const result = checkTheme({ ...themeFromCss(css), ...app });
      expect(result.ok).toBe(false);
      expect(result.contrast).toContainEqual(expect.objectContaining({ fg: "--bl-ink", bg: "--bl-paper", ratio: 1 }));
    }
    expect(themeFromCss(css, '[data-theme="light"]')).toEqual(themeFromCss(css));
    expect(themeFromCss(".outer .panel, .other { --a: 1 } .panel { --a: 2 }", ".panel")).toEqual({ "--a": "2" });
  });

  it("lists every token kitbash.css declares, and nothing it does not", () => {
    expect(THEME_TOKENS).toEqual(Object.keys(themeFromCss(css)));
    expect(new Set(THEME_TOKENS)).toEqual(new Set(Object.keys(themeFromCss(css, '[data-theme="dark"]'))));
  });

  it("themes an element that carries data-theme, not only the page: its SVG colours too (createTheme({ root }))", () => {
    // A dark element in a light page drew its scene's faces and outlines (var(--color-*), worked out on :root) in the
    // light theme under dark text, and a light element in a dark page took nothing of the light theme. The light values
    // hold on [data-theme="light"] as on :root, and every element with a theme declares the --color-* names again, so
    // they are worked out from its own values: the same names as the @theme block's colours, each naming the same value.
    const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(text).toMatch(/(^|[};])\s*\[data-theme="light"\],\s*:root\s*\{/);
    const theme = text.slice(text.indexOf("@theme inline {"));
    const colours = Object.fromEntries(
      [...theme.slice(0, theme.indexOf("--font-sans")).matchAll(/(--color-[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [
        m[1],
        m[2],
      ]),
    );
    // every theme token but the plate's (a shadow, which the utilities read as --bl-plate) is a colour by that name
    expect(Object.keys(colours)).toEqual(
      THEME_TOKENS.filter((t) => t !== "--bl-plate").map((t) => t.replace("--bl-", "--color-")),
    );
    expect(themeFromCss(css, "[data-theme]:not(:root)")).toEqual(colours);
  });

  it("reads hex and rgb, and nothing translucent", () => {
    expect(contrastRatio("#000", "#ffffff")).toBeCloseTo(21);
    expect(contrastRatio("rgb(0,0,0)", "rgb(255 255 255 / 100%)")).toBeCloseTo(21);
    expect(contrastRatio("#000f", "#fff")).toBeCloseTo(21);
    expect(contrastRatio("#0008", "#fff")).toBeUndefined();
    expect(contrastRatio("rgb(0 0 0 / 0.5)", "#fff")).toBeUndefined();
    expect(contrastRatio("black", "#fff")).toBeUndefined();
  });
});
