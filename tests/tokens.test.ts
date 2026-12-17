import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Charts and scenes draw text over shapes, where a browser audit cannot judge contrast. This checks the tokens themselves.
const css = readFileSync(new URL("../src/styles/kitbash.css", import.meta.url), "utf8");
const block = (selector: string) => {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/--bl-([\w-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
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
  it.each(["critter-1", "critter-2", "critter-3", "critter-4", "critter-5", "critter-6"])(
    "%s carries a critter's ink line (4.5:1) and detail (3:1), and stays soft beside a status",
    (token) => {
      expect(contrast(t.ink, t[token]), `ink on ${token}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t["ink-3"], t[token]), `ink-3 on ${token}`).toBeGreaterThanOrEqual(3);
      // a tint is identity, not a signal: never as loud against the surface as a status tone
      for (const tone of ["signal", "info", "ok", "warn", "fail"])
        expect(contrast(t[token], t.surface), `${token} vs ${tone}`).toBeLessThan(contrast(t[tone], t.surface));
    },
  );
  it("text on the signal fill and inverted text are readable", () => {
    expect(contrast(t["on-signal"], t.signal)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.paper, t.ink)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.surface, t.ok)).toBeGreaterThanOrEqual(4.5);
  });
});
