import { describe, expect, it } from "vitest";
import { childKeys, h, reuse, toHtml } from "../src/core/vnode";

const tree = (n: number, extra = false) =>
  h(
    "svg",
    { viewBox: "0 0 10 10" },
    h("g", { key: "a" }, h("rect", { width: 1 })),
    h("g", { key: "b" }, h("text", null, `n ${n}`)),
    extra && h("circle", { r: 2 }),
    h("path", { d: "M0 0L1 1", style: { opacity: 0.5 } }),
  );

describe("reuse", () => {
  it("hands back the old tree when nothing changed", () => {
    const prev = tree(1);
    expect(reuse(prev, tree(1))).toBe(prev);
  });
  it("keeps every unchanged subtree and makes new objects only on the way to a change", () => {
    const prev = tree(1);
    const next = tree(2);
    const kept = reuse(prev, next);
    expect(toHtml(kept)).toBe(toHtml(next));
    expect(kept).not.toBe(prev);
    expect(kept.children[0]).toBe(prev.children[0]);
    expect(kept.children[1]).toBe(next.children[1]);
    expect(kept.children[2]).toBe(prev.children[2]);
  });
  it("matches children by key when they move, and by place otherwise", () => {
    const prev = h("g", null, h("rect", { key: "x", width: 1 }), h("rect", { key: "y", width: 2 }));
    const next = h("g", null, h("rect", { key: "y", width: 2 }), h("rect", { key: "x", width: 1 }));
    const kept = reuse(prev, next);
    expect(kept.children[0]).toBe(prev.children[1]);
    expect(kept.children[1]).toBe(prev.children[0]);
    expect(toHtml(kept)).toBe(toHtml(next));
  });
  it("sees a changed style, attribute, tag, key or number of children", () => {
    const base = () => h("g", { key: "k", class: "a", style: { opacity: 1 } }, h("rect"));
    for (const changed of [
      h("g", { key: "k", class: "b", style: { opacity: 1 } }, h("rect")),
      h("g", { key: "k", class: "a", style: { opacity: 0 } }, h("rect")),
      h("g", { key: "k", class: "a" }, h("rect")),
      h("g", { key: "j", class: "a", style: { opacity: 1 } }, h("rect")),
      h("svg", { key: "k", class: "a", style: { opacity: 1 } }, h("rect")),
      h("g", { key: "k", class: "a", style: { opacity: 1 } }, h("rect"), h("rect")),
    ])
      expect(toHtml(reuse(base(), changed))).toBe(toHtml(changed));
  });
  it("changes neither tree", () => {
    const prev = tree(1, true);
    const next = tree(2);
    const [a, b] = [JSON.stringify(prev), JSON.stringify(next)];
    reuse(prev, next);
    expect([JSON.stringify(prev), JSON.stringify(next)]).toEqual([a, b]);
  });
});

describe("childKeys", () => {
  it("keys text and unkeyed nodes by place, keyed nodes by key, each with its own prefix", () => {
    expect(childKeys(["a", h("b", null), h("i", { key: "1" })])).toEqual(["t:0", "i:1", "k:1"]);
  });
  it("makes a repeated key unique, in order, and leaves the first as it was", () => {
    const list = [h("g", { key: "A" }), h("g", { key: "B" }), h("g", { key: "A" }), h("g", { key: "A" })];
    expect(childKeys(list)).toEqual(["k:A", "k:B", "r1:A", "r2:A"]);
  });
  it("never gives two siblings one key, and keeps a unique key whatever repeats around it", () => {
    const keys = (list: string[]) => childKeys(list.map((key) => h("g", { key })));
    expect(new Set(keys(["A~1", "A", "A", "A~1", "A", "r1:A"])).size).toBe(6);
    // a key of its own that reads like a repeat is still its own, before the repeats or after them
    expect(keys(["A", "A", "A~1"])[2]).toBe("k:A~1");
    expect(keys(["A~1", "A", "A"])[0]).toBe("k:A~1");
  });
});

describe("reuse with a repeated key", () => {
  it("matches the n-th of a repeated key with the n-th before", () => {
    const list = (second: string) =>
      h("g", null, h("rect", { key: "A", width: 1 }), h("rect", { key: "A", width: second }));
    const prev = list("2");
    expect(reuse(prev, list("2"))).toBe(prev);
    const kept = reuse(prev, list("3"));
    expect(kept.children[0]).toBe(prev.children[0]);
    expect(kept.children[1]).not.toBe(prev.children[1]);
    expect(toHtml(kept)).toBe(toHtml(list("3")));
  });
});
