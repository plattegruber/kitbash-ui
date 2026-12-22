// @vitest-environment node
// Every React shell file is a client module. In a React Server Components app (Next's app router) a page is a server
// component: it may render <FactoryFloor stations={…} /> straight away only if the file says "use client", and since
// every shell renders through view.tsx's hooks, each needs it. `npm run install:smoke` builds such a page.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const dir = join(import.meta.dirname, "../src/react");
// the barrel only re-exports: a server component importing from it gets the client references it names
const files = readdirSync(dir).filter((f) => /\.tsx?$/.test(f) && f !== "index.ts");

describe("React shells in a server components app", () => {
  it.each(files)("%s starts with the use client directive", (file) => {
    expect(readFileSync(join(dir, file), "utf8").split("\n")[0]).toBe('"use client";');
  });
});
