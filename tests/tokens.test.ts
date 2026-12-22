import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Charts and scenes draw text over shapes, where a browser audit cannot judge contrast. This checks the tokens themselves.
const css = readFileSync(new URL("../src/styles/kitbash.css", import.meta.url), "utf8");
const block = (selector: string) => {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(start, css.indexOf("}", start));
  const raw = Object.fromEntries([...body.matchAll(/--bl-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  // a token may name another (`--bl-critter-line: var(--bl-ink)`), in its own block or the root's
  const root = selector === ":root" ? raw : block(":root");
  const get = (v: string): string => (v.startsWith("var(--bl-") ? get(raw[v.slice(9, -1)] ?? root[v.slice(9, -1)]) : v);
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, get(v)])) as Record<string, string>;
};
// how coloured a colour is: a tint must stay calmer than any status tone, in either theme
const chroma = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return Math.max(...c) - Math.min(...c);
};
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe.each([
  ["light", block(":root")],
  ["dark", block('[data-theme="dark"]')],
])("%s theme tokens", (_, t) => {
  const grounds = ["paper", "surface", "sunk"];
  it.each(["ink", "ink-2", "ink-3", "signal-ink", "info", "ok", "warn", "fail"])(
    "%s is readable as small text on every ground (4.5:1)",
    (token) => {
      for (const g of grounds) expect(contrast(t[token], t[g]), `${token} on ${g}`).toBeGreaterThanOrEqual(4.5);
    },
  );
  it.each(["signal", "series-1", "series-2", "series-3", "series-4"])(
    "%s is visible as a mark on panels (3:1)",
    (token) => {
      expect(contrast(t[token], t.surface), `${token} on surface`).toBeGreaterThanOrEqual(3);
    },
  );
  it.each(["critter-face", "critter-1", "critter-2", "critter-3", "critter-4", "critter-5", "critter-6"])(
    "%s carries a critter's line (4.5:1) and detail (3:1), and stays calmer than a status",
    (token) => {
      expect(contrast(t["critter-line"], t[token]), `line on ${token}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t["critter-detail"], t[token]), `detail on ${token}`).toBeGreaterThanOrEqual(3);
      // a tint is identity, not a signal: never as coloured as a status tone
      for (const tone of ["signal", "info", "ok", "warn", "fail"])
        expect(chroma(t[token]), `${token} vs ${tone}`).toBeLessThan(chroma(t[tone]));
    },
  );
  it("a drawn frame is visible on every ground (3:1), and never louder than the text it holds", () => {
    for (const g of grounds) expect(contrast(t.edge, t[g]), `edge on ${g}`).toBeGreaterThanOrEqual(3);
    expect(contrast(t.edge, t.surface)).toBeLessThanOrEqual(contrast(t.ink, t.surface));
  });
  it("a face in shade (an iso part's neutral solid face) is the darkest fill: ink on paper, darker than paper in the dark", () => {
    for (const g of grounds) expect(luminance(t.shade), `shade vs ${g}`).toBeLessThan(luminance(t[g]));
    expect(contrast(t.shade, t.surface)).toBeGreaterThan(1);
  });
  it("text on the signal fill and inverted text are readable", () => {
    expect(contrast(t["on-signal"], t.signal)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.paper, t.ink)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.surface, t.ok)).toBeGreaterThanOrEqual(4.5);
  });
});
