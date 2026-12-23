// @vitest-environment node
// Every file an app can install loads on a server: no `window`, `document` or `localStorage` touched while a module
// is imported. A Next or SvelteKit page imports these files to render before any browser exists, and a module that
// reaches for the page at import fails there however it is used. `npm run install:smoke` renders a set of them in
// real apps; this covers every file.
import { describe, expect, it } from "vitest";

const modules = import.meta.glob([
  "../src/core/**/*.ts",
  "../src/react/*.{ts,tsx}",
  "../src/svelte/*.{ts,svelte}",
  "!**/index.ts",
]);

describe("on a server", () => {
  it("has no page", () => {
    expect(typeof window).toBe("undefined");
    expect(typeof document).toBe("undefined");
  });
  it.each(Object.keys(modules))("%s loads", async (path) => {
    await expect(modules[path]()).resolves.toBeTypeOf("object");
  });
});
