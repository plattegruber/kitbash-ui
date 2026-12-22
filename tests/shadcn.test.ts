import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error a plain script
import { asks, shake } from "../shadcn/shake.mjs";

const dir = "shadcn/r";
const items = readdirSync(dir)
  .filter((f) => f !== "registry.json")
  .map((f) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8")));

describe("the shadcn add-on", () => {
  it("is built from the current source", () => {
    execFileSync("node", ["shadcn/build.mjs", "--check"], { stdio: "pipe" });
  }, 30_000);

  it("ships one version of every file, whichever item brings it", () => {
    const seen = new Map<string, string>();
    for (const item of items)
      for (const file of item.files) {
        const at = file.target ?? file.path;
        expect(seen.get(at) ?? file.content, at).toBe(file.content);
        seen.set(at, file.content);
      }
  });

  it("names every Kitbash file an item imports, in it or in an item it needs", () => {
    const byName = new Map(items.map((i) => [i.name, i]));
    const paths = (item: (typeof items)[number]): string[] => [
      ...item.files.map((f: { path: string }) => f.path),
      ...(item.registryDependencies ?? []).flatMap((d: string) => {
        const ours = byName.get(/\/([a-z-]+)\.json$/.exec(d)?.[1] ?? "");
        return ours ? paths(ours) : [];
      }),
    ];
    for (const item of items) {
      const held = paths(item).join("\n");
      for (const file of item.files)
        for (const [, spec] of file.content.matchAll(/from "@\/lib\/kitbash\/([^"]+)"/g))
          expect(held, `${item.name} imports ${spec}`).toContain(`lib/kitbash/${spec}.ts`);
    }
  });
});

describe("shake", () => {
  const source = [
    'import { a, b } from "./x";',
    "const used = a;",
    "const unused = b;",
    "export const keep = (b: number) => used + b;",
    "export const drop = unused;",
  ].join("\n");

  it("keeps what a wanted name reaches and drops the rest, imports too", () => {
    const out = shake("f.ts", source, new Set(["keep"]));
    expect(out).toContain("const used = a");
    expect(out).not.toContain("unused");
    // the parameter `b` is not the import `b`
    expect([...asks("f.ts", out).get("./x")]).toEqual(["a"]);
  });
});
