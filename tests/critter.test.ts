// Critters: a worker drawn from its name. Determinism, degenerate input, tokens, lines, motion, poses, level of
// detail, accessibility and kits.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs modules without types
import { checkLine } from "../scripts/rules-lib.mjs";
import { STATUSES, type Status } from "../src/core/status";
import { h, toHtml, type VNode } from "../src/core/vnode";
import { critter, type CritterProps } from "../src/core/critter/critter";
import { CRITTER_KIT, CRITTER_TINTS } from "../src/core/critter/critter-default";
import { critterTraits, defaultCritterGenome, pickStable } from "../src/core/critter/critter-genome";
import {
  CRITTER_MOTION,
  CRITTER_PAINT,
  CRITTER_PX,
  CRITTER_SLOTS,
  critterFix,
  critterHash,
  critterRng,
  extendCritterKit,
  type CritterGenome,
  type CritterKind,
  type CritterPart,
  type CritterPose,
  type CritterSize,
  type CritterTraits,
} from "../src/core/critter/critter-kit";
import { lintCritterKit } from "../src/core/critter/critter-lint";
import {
  CRITTER_POSE_ALIASES,
  CRITTER_POSES,
  critterPose,
  critterStatusFace,
  STATUS_POSE,
} from "../src/core/critter/critter-poses";

const SIZES: CritterSize[] = ["sm", "md", "lg", "xl"];
const KINDS: CritterKind[] = ["agent", "human", "runner"];
const POSES = Object.keys(CRITTER_POSES);
const STATUS_POSES = new Set(Object.values(STATUS_POSE));
const names = (n: number, prefix = "w") => Array.from({ length: n }, (_, i) => `${prefix}-${i}-${(i * 7919) % 997}`);

function walk(node: VNode, fn: (n: VNode, parent?: VNode) => void, parent?: VNode) {
  fn(node, parent);
  for (const c of node.children) if (typeof c !== "string") walk(c, fn, node);
}
const all = (node: VNode) => {
  const out: VNode[] = [];
  walk(node, (n) => out.push(n));
  return out;
};
const byPart = (node: VNode, part: string) => all(node).filter((n) => n.attrs["data-part"] === part);
const traitsKey = (t: CritterTraits) => JSON.stringify(t);

describe("critter: determinism", () => {
  it("draws the same markup for the same props", () => {
    for (const name of ["planner-01", "", "builder-07"])
      expect(toHtml(critter({ name, status: "running", pose: "think" }))).toBe(
        toHtml(critter({ name, status: "running", pose: "think" })),
      );
  });
  it("seeds from `seed` over the name", () => {
    expect(critterTraits("renamed", { seed: "planner-01" })).toEqual(critterTraits("planner-01"));
    expect(toHtml(critter({ name: "renamed", seed: "planner-01" }))).toBe(toHtml(critter({ name: "planner-01" })));
  });
  it("freezes a look when every trait is pinned", () => {
    const frozen = { ...critterTraits("planner-01") };
    expect(critterTraits("someone-else", { traits: frozen })).toEqual(frozen);
  });
  it("hashes and streams identically to the published algorithms", () => {
    expect(critterHash("")).toBe(2166136261);
    expect(critterHash("a")).toBe(0xe40c292c);
    const a = critterRng(42);
    const b = critterRng(42);
    const xs = Array.from({ length: 5 }, () => a());
    expect(xs).toEqual(Array.from({ length: 5 }, () => b()));
    for (const x of xs) expect(x >= 0 && x < 1).toBe(true);
  });
  it("rounds and guards numbers", () => {
    expect(critterFix(1.23456)).toBe(1.23);
    expect(Object.is(critterFix(-0.001), 0)).toBe(true);
    expect(() => critterFix(NaN, "eye x")).toThrow("critter: eye x is not a finite number");
  });
});

describe("critter: deal", () => {
  it("picks with integer rendezvous: stable, weighted, ties to the lower id", () => {
    const opts = [{ id: "a" }, { id: "b", weight: 3 }, { id: "c", weight: 0 }];
    const won = { a: 0, b: 0, c: 0 } as Record<string, number>;
    for (const n of names(4000)) won[pickStable(n, "slot", opts).id]++;
    expect(won.c).toBe(0);
    expect(won.b / 4000).toBeGreaterThan(0.7);
    expect(won.b / 4000).toBeLessThan(0.8);
    expect(
      pickStable("x", "slot", [
        { id: "z", weight: 0 },
        { id: "y", weight: 0 },
      ]).id,
    ).toBe("z");
    expect(() => pickStable("x", "slot", [])).toThrow("critter: nothing to pick for slot");
  });
  it("deals every plan of the kind asked", () => {
    for (const kind of KINDS) {
      const want = CRITTER_KIT.plans.filter((p) => p.kinds.includes(kind) && (p.weight ?? 1) > 0).map((p) => p.id);
      const got = new Set(names(3000).map((n) => critterTraits(n, { kind }).plan));
      expect([...got].sort()).toEqual([...want].sort());
    }
  });
  it("deals every weighted part a plan allows, over 3000 names", () => {
    const seen = new Set<string>();
    for (const kind of KINDS)
      for (const n of names(3000)) {
        const t = critterTraits(n, { kind });
        for (const s of CRITTER_SLOTS) seen.add(`${t.plan}/${s}/${t[s]}`);
      }
    for (const plan of CRITTER_KIT.plans)
      for (const s of CRITTER_SLOTS)
        for (const part of CRITTER_KIT.parts[s])
          if ((part.weight ?? 1) > 0 && (!plan.slots[s] || plan.slots[s]!.includes(part.id)))
            expect(seen, `${plan.id}/${s}/${part.id}`).toContain(`${plan.id}/${s}/${part.id}`);
  });
  it("moves only the critters that prefer a new topper, and no other trait", () => {
    const fake: CritterPart = { id: "fake-hat", draw: () => null };
    const kit = extendCritterKit(CRITTER_KIT, {
      parts: { topper: [fake] },
      plans: CRITTER_KIT.plans.map((p) => ({
        ...p,
        slots: { ...p.slots, topper: p.slots.topper && [...p.slots.topper, "fake-hat"] },
      })),
    });
    let moved = 0;
    let expected = 0;
    for (const n of names(2000)) {
      const before = critterTraits(n);
      const after = critterTraits(n, { kit });
      for (const s of CRITTER_SLOTS) if (s !== "topper") expect(after[s]).toBe(before[s]);
      expect(after.build).toEqual(before.build);
      expect(after.tool).toBe(before.tool);
      if (after.topper !== before.topper) {
        moved++;
        expect(after.topper).toBe("fake-hat");
      }
      const plan = kit.plans.find((p) => p.id === after.plan)!;
      const options = kit.parts.topper.filter((p) => !plan.slots.topper || plan.slots.topper.includes(p.id));
      expected += 1 / options.reduce((sum, p) => sum + (p.weight ?? 1), 0);
    }
    expect(moved).toBeGreaterThan(0);
    expect(moved).toBeLessThanOrEqual(2 * expected);
  });
  it("moves only a part's owners when its weight goes to 0", () => {
    // hard-hat: every plan that deals it has another topper to fall back on
    const hat = CRITTER_KIT.parts.topper.find((p) => p.id === "hard-hat")!;
    const kit = extendCritterKit(CRITTER_KIT, { parts: { topper: [{ ...hat, weight: 0 }] } });
    for (const kind of KINDS)
      for (const n of names(1500)) {
        const before = critterTraits(n, { kind });
        const after = critterTraits(n, { kind, kit });
        if (before.topper !== "hard-hat") expect(after).toEqual(before);
        else expect(after.topper).not.toBe("hard-hat");
      }
  });
  it("throws naming the slot when a pinned id is not in the kit", () => {
    expect(() => critterTraits("x", { traits: { topper: "nope" } })).toThrow(
      'critter: no topper part "nope" in the kit',
    );
    expect(() => critterTraits("x", { traits: { plan: "nope" } })).toThrow('critter: no plan "nope" in the kit');
  });
  it("treats a pin set to undefined as no pin, cold or warm, and never spoils the plain deal", () => {
    const fresh = () => extendCritterKit(CRITTER_KIT, {});
    const plain = critterTraits("builder-07", { kit: fresh() });
    for (const pins of [
      { tool: undefined },
      { body: undefined },
      { topper: undefined },
      { plan: undefined },
      { build: { width: undefined } as unknown as CritterTraits["build"] },
    ] as Partial<CritterTraits>[]) {
      // cold: the first call this kit sees
      const cold = fresh();
      expect(critterTraits("builder-07", { kit: cold, traits: pins })).toEqual(plain);
      expect(critterTraits("builder-07", { kit: cold })).toEqual(plain);
      // warm: after the plain deal is remembered
      const warm = fresh();
      critterTraits("builder-07", { kit: warm });
      expect(critterTraits("builder-07", { kit: warm, traits: pins })).toEqual(plain);
    }
    // the default kit too: a render with an undefined pin leaves the plain critter its tool
    critter({ name: "undefined-pin-07", status: "running", pose: "work", size: "lg", traits: { tool: undefined } });
    expect(critterTraits("undefined-pin-07").tool).toBeTruthy();
    const held = critter({ name: "undefined-pin-07", status: "running", pose: "work", size: "lg" });
    expect(byPart(held, "prop").length).toBeGreaterThan(0);
  });
  it("looks ids up as the kit's own, never Object's", () => {
    expect(() => critterTraits("x", { traits: { tool: "constructor" } })).toThrow(
      'critter: no tool prop "constructor" in the kit',
    );
    for (const word of ["constructor", "toString", "valueOf", "hasOwnProperty", "__proto__", "__defineGetter__"]) {
      expect(critterPose(word, "running")).toMatchObject({ known: false, name: "work" });
      expect(critter({ name: "a", status: "running", pose: word }).attrs["data-pose"]).toBe("work");
    }
    for (const size of ["constructor", "toString"]) {
      const node = critter({ name: "a", size: size as CritterSize });
      expect(node.attrs.width).toBe(32);
    }
    for (const status of ["constructor", "toString"])
      expect(critter({ name: "a", status: status as Status }).attrs["data-status"]).toBe("idle");
    expect(() => critterPose({ extends: "constructor" }, "running")).toThrow(/extends "constructor", which is unknown/);
    expect(() => critterPose({ loops: [{ part: "armR", motion: "constructor" }] }, "running")).not.toThrow();
    const custom = critterPose({ loops: [{ part: "armR", motion: "constructor" }] }, "running");
    expect(custom.loops[0]).toMatchObject({ period: 1, amount: 0 });
  });
  it("memoises per kit: the same object for the same input", () => {
    expect(critterTraits("memo-1")).toBe(critterTraits("memo-1"));
    expect(critterTraits("memo-1", { kind: "human" })).not.toBe(critterTraits("memo-1"));
  });
});

describe("critter variety", () => {
  it("draws at least 280 distinct critters in 300 names, and 120 distinct silhouettes", () => {
    const ts = names(300, "v").map((n) => critterTraits(n));
    expect(new Set(ts.map(traitsKey)).size).toBeGreaterThanOrEqual(280);
    expect(new Set(ts.map((t) => `${t.plan}|${t.body}|${t.head}|${t.topper}`)).size).toBeGreaterThanOrEqual(120);
  });
  it("pins five names, so drift in the default kit is deliberate", () => {
    expect({
      planner: critterTraits("planner-01"),
      builder: critterTraits("builder-07"),
      human: critterTraits("human-ana", { kind: "human" }),
      cart: critterTraits("cart-12", { kind: "runner" }),
      empty: critterTraits(""),
    }).toMatchInlineSnapshot(`
      {
        "builder": {
          "arms": "stub",
          "body": "fluff",
          "build": {
            "head": 0.5,
            "height": 1,
            "limbs": 0.75,
            "width": 0.5,
          },
          "eyes": "ovals",
          "gear": "none",
          "head": "wide-round",
          "legs": "paws",
          "livery": "plain",
          "mouth": "none",
          "plan": "beast",
          "quirk": "none",
          "side": "R",
          "tint": "critter-4",
          "tool": "hammer",
          "topper": "feelers",
        },
        "cart": {
          "arms": "crane",
          "body": "hopper",
          "build": {
            "head": 0.5,
            "height": 1,
            "limbs": 0.5,
            "width": 1,
          },
          "eyes": "dots",
          "gear": "none",
          "head": "sensor",
          "legs": "treads",
          "livery": "number-bars",
          "mouth": "none",
          "plan": "cart",
          "quirk": "none",
          "side": "L",
          "tint": "critter-3",
          "tool": "soldering-iron",
          "topper": "dish",
        },
        "empty": {
          "arms": "stick",
          "body": "chamfer",
          "build": {
            "head": 0.25,
            "height": 0.5,
            "limbs": 0.5,
            "width": 0.75,
          },
          "eyes": "visor",
          "gear": "backpack",
          "head": "box",
          "legs": "dock",
          "livery": "plain",
          "mouth": "grille",
          "plan": "bot",
          "quirk": "dent",
          "side": "R",
          "tint": "critter-5",
          "tool": "wrench",
          "topper": "exhaust",
        },
        "human": {
          "arms": "sleeve",
          "body": "hoodie",
          "build": {
            "head": 0.5,
            "height": 1,
            "limbs": 0,
            "width": 1,
          },
          "eyes": "specs",
          "gear": "toolbelt",
          "head": "round-head",
          "legs": "boots",
          "livery": "plain",
          "mouth": "line",
          "plan": "operator",
          "quirk": "none",
          "side": "L",
          "tint": "critter-4",
          "tool": "screwdriver",
          "topper": "crop",
        },
        "planner": {
          "arms": "stick",
          "body": "box",
          "build": {
            "head": 0,
            "height": 0,
            "limbs": 0.5,
            "width": 0.5,
          },
          "eyes": "squares",
          "gear": "backpack",
          "head": "monitor",
          "legs": "unicycle",
          "livery": "plain",
          "mouth": "line",
          "plan": "bot",
          "quirk": "patch",
          "side": "R",
          "tint": "critter-2",
          "tool": "hammer",
          "topper": "antenna",
        },
      }
    `);
  });
});

describe("critter: degenerate input", () => {
  it("draws the empty name, a long name, an unknown size and an unknown pose", () => {
    expect(critter({ name: "" }).tag).toBe("svg");
    expect(critter({ name: "x".repeat(200) }).tag).toBe("svg");
    const odd = critter({ name: "a", size: "huge" as CritterSize });
    expect(odd.attrs.width).toBe(32);
    expect(odd.attrs.class).toContain("size-8");
    const unknown = critter({ name: "a", status: "queued", pose: "frobnicate" });
    expect(unknown.attrs["data-pose"]).toBe("wait");
    expect(critterPose("frobnicate", "queued").known).toBe(false);
    expect(critterPose("", "done").name).toBe("cheer");
    expect(critterPose(undefined, "failed").name).toBe("slump");
  });
  it("normalises the word: case, spaces and underscores", () => {
    expect(critterPose("  Switch_Mode ", "running").name).toBe("work");
    expect(critterPose("Needs You", "blocked").name).toBe("ask");
  });
  it("throws naming the pose for an extends cycle or an unknown parent", () => {
    const kit = extendCritterKit(CRITTER_KIT, {
      poses: { a: { extends: "b" }, b: { extends: "a" }, c: { extends: "zz-top" } },
    });
    expect(() => critterPose("a", "idle", { kit })).toThrow(/critter: pose "b" extends "a", which loops/);
    expect(() => critterPose("c", "idle", { kit })).toThrow('critter: pose "c" extends "zz-top", which is unknown');
  });
  it("throws for four loops and for an unsafe keyframe name", () => {
    const four: CritterPose = {
      loops: [
        { part: "body", motion: "bob" },
        { part: "head", motion: "nod" },
        { part: "eyes", motion: "scan" },
        { part: "mark", motion: "spin" },
      ],
    };
    expect(() => critterPose(four, "running")).toThrow(/at most three/);
    expect(() => critterPose({ loops: [{ part: "body", motion: "x;background:red" }] }, "running")).toThrow(
      /not a safe keyframe name/,
    );
    expect(() => critterPose({ loops: [{ part: "body", motion: "my-wobble" }] }, "running")).not.toThrow();
  });
  it("clamps periods and reaches", () => {
    const p = critterPose({ loops: [{ part: "body", motion: "bob", period: 99, amount: 99 }] }, "running");
    expect(p.loops[0]).toMatchObject({ period: 4, amount: 4 });
    const q = critterPose({ loops: [{ part: "armR", motion: "swing", period: 0, amount: 99 }] }, "running");
    expect(q.loops[0]).toMatchObject({ period: 0.2, amount: 40 });
  });
});

describe("critter: never NaN", () => {
  it("draws only finite numbers across names, kinds, poses, statuses, sizes, crops and frames", () => {
    // every combination of the drawing's inputs, each with a few names in turn, so every name is drawn too:
    // the cost grows with the catalogue, not with the catalogue times the names
    const bad = /NaN|Infinity/;
    const first = names(10, "nan");
    let turn = 0;
    for (const kind of KINDS)
      for (const pose of POSES)
        for (const status of STATUSES)
          for (const size of SIZES)
            for (let k = 0; k < 2; k++) {
              const name = first[turn++ % first.length];
              const html = toHtml(critter({ name, kind, pose, status, size }));
              if (bad.test(html)) throw new Error(`${name} ${kind} ${pose} ${status} ${size}`);
            }
    const second = names(50, "nan2");
    for (const kind of KINDS)
      for (const status of STATUSES)
        for (const size of SIZES)
          for (const crop of ["bust", "full"] as const)
            for (const frame of ["none", "plate"] as const)
              for (let k = 0; k < 5; k++) {
                const name = second[turn++ % second.length];
                const html = toHtml(critter({ name, kind, status, size, crop, frame }));
                if (bad.test(html)) throw new Error(`${name} ${kind} ${status} ${size} ${crop} ${frame}`);
              }
    expect(turn).toBeGreaterThan(first.length + second.length);
  }, 30_000);
  it("throws naming the part that drew a non-finite number", () => {
    const kit = extendCritterKit(CRITTER_KIT, {
      parts: { topper: [{ id: "bad-hat", draw: () => h("circle", { cx: 0, cy: 0, r: NaN }) }] },
    });
    expect(() => critter({ name: "x", kit, traits: { topper: "bad-hat" } })).toThrow(
      "critter: part topper/bad-hat drew a non-finite number",
    );
    const kit2 = extendCritterKit(CRITTER_KIT, {
      parts: { topper: [{ id: "bad-fix", draw: (c) => h("circle", { r: c.fix(0 / 0, "hat r") }) }] },
    });
    expect(() => critter({ name: "x", kit: kit2, traits: { topper: "bad-fix" } })).toThrow(
      /critter: part topper\/bad-fix failed: hat r is not a finite number/,
    );
  });
});

const SAMPLE: CritterProps[] = KINDS.flatMap((kind) =>
  names(6, kind).flatMap((name) =>
    SIZES.flatMap((size) =>
      (["running", "done", "failed", "blocked"] as Status[]).flatMap((status) =>
        ["work", "think", "read", "ship", "test", undefined].map((pose) => ({ name, kind, size, status, pose })),
      ),
    ),
  ),
);

describe("critter: tokens", () => {
  it("paints only with tokens, currentColor or none", () => {
    for (const p of SAMPLE)
      for (const n of all(critter(p)))
        for (const k of ["fill", "stroke", "color", "stop-color"])
          if (k in n.attrs) expect(String(n.attrs[k])).toMatch(/^(?:var\(--color-[a-z0-9-]+\)|currentColor|none)$/);
  });
  it("passes the rule checker attribute by attribute", () => {
    for (const p of SAMPLE.slice(0, 200))
      for (const n of all(critter(p)))
        for (const v of Object.values(n.attrs)) expect(checkLine("src/core/critter/x.ts", String(v))).toEqual([]);
  });
  it("has no text, ids, url() or round pills", () => {
    for (const p of SAMPLE.slice(0, 300)) {
      const html = toHtml(critter(p));
      expect(html).not.toMatch(/<text|\sid=|url\(|rounded-full/);
    }
  });
  it("colours only the lamp, by status", () => {
    const tones = all(critter({ name: "a", status: "running" }))
      .map((n) => String(n.attrs.class ?? ""))
      .filter((c) => /\btext-/.test(c));
    expect(tones).toEqual(["text-signal"]);
  });
});

describe("critter: colour", () => {
  const fills = (node: VNode) => new Set(all(node).map((n) => String(n.attrs.fill ?? "")));
  const torsoFills = (node: VNode) =>
    new Set(byPart(node, "torso").flatMap((g) => all(g).map((n) => String(n.attrs.fill ?? ""))));

  it("paints with the theme's critter tokens by default", () => {
    expect(Object.values(CRITTER_PAINT).every((v) => /^var\(--color-critter-[a-z]+\)$/.test(v))).toBe(true);
    const css = readFileSync(new URL("../src/styles/kitbash.css", import.meta.url), "utf8");
    for (const v of [...Object.values(CRITTER_PAINT), ...CRITTER_TINTS.flatMap((t) => Object.values(t.paint))]) {
      const name = v.slice(4, -1);
      expect(css, name).toContain(`${name}: var(--bl-`);
    }
  });
  it("deals every seeded tint by name, and plain only when pinned", () => {
    const dealt = new Map<string, number>();
    for (const n of names(600)) {
      const t = critterTraits(n).tint;
      dealt.set(t, (dealt.get(t) ?? 0) + 1);
    }
    expect([...dealt.keys()].sort()).toEqual(
      CRITTER_TINTS.filter((t) => t.weight !== 0)
        .map((t) => t.id)
        .sort(),
    );
    for (const count of dealt.values()) expect(count).toBeGreaterThan(50);
    expect(critterTraits("x", { traits: { tint: "plain" } }).tint).toBe("plain");
  });
  it("fills the body with its tint, and keeps eyes, props and the tag untinted", () => {
    const node = critter({ name: "a", status: "running", pose: "read", size: "xl", traits: { tint: "critter-3" } });
    expect(torsoFills(node)).toContain("var(--color-critter-3)");
    for (const part of ["prop", "tag", "eyes"])
      for (const g of byPart(node, part)) expect(fills(g)).not.toContain("var(--color-critter-3)");
    expect(byPart(node, "tag")[0].attrs.fill).toBe("var(--color-critter-face)");
  });
  it("draws a pinned plain critter in the theme's own face", () => {
    const node = critter({ name: "a", size: "lg", traits: { tint: "plain" } });
    expect([...fills(node)].filter((f) => /critter-\d/.test(f))).toEqual([]);
  });
  it("lets a critter's own paint win, role by role", () => {
    const node = critter({
      name: "a",
      status: "running",
      pose: "read",
      size: "xl",
      traits: { tint: "critter-3" },
      paint: { face: "var(--color-series-1)", line: "currentColor" },
    });
    expect(torsoFills(node)).toContain("var(--color-series-1)");
    expect(torsoFills(node)).not.toContain("var(--color-critter-3)");
    expect(all(node).some((n) => n.attrs.stroke === "var(--color-critter-line)")).toBe(false);
    // a face given outright is the face of what it holds too
    expect(byPart(node, "tag")[0].attrs.fill).toBe("var(--color-series-1)");
    // a role left undefined keeps the one before
    const kept = critter({ name: "a", size: "lg", traits: { tint: "critter-2" }, paint: { face: undefined } });
    expect(torsoFills(kept)).toContain("var(--color-critter-2)");
  });
  it("refuses a paint that is not a colour token, naming the role", () => {
    expect(() => critter({ name: "a", paint: { face: "#ff0000" } })).toThrow(
      /paint\.face "#ff0000" is not a colour token/,
    );
    expect(() => critter({ name: "a", paint: { face: "var(--brand)" } })).toThrow(/paint\.face/);
    expect(() => critter({ name: "a", paint: { body: "var(--color-ok)" } as never })).toThrow(
      /paint\.body is not a paint role/,
    );
    expect(() => extendCritterKit(CRITTER_KIT, { paint: { line: "red" } })).toThrow(/kit paint\.line/);
    expect(() => extendCritterKit(CRITTER_KIT, { tints: [{ id: "x", paint: { face: "orange" } }] })).toThrow(
      /tint "x" paint\.face/,
    );
  });
  it("throws on a pinned tint the kit does not have", () => {
    expect(() => critterTraits("a", { traits: { tint: "teal" } })).toThrow(/no tint "teal" in the kit/);
  });
  it("takes a kit's paint, tints of its own, and no tints at all", () => {
    const brand = extendCritterKit(CRITTER_KIT, {
      paint: { shade: "var(--color-series-4)" },
      tints: [{ id: "brand", weight: 10, paint: { face: "var(--color-series-3)" } }],
      remove: { tints: CRITTER_TINTS.map((t) => t.id) },
    });
    expect(brand.tints?.map((t) => t.id)).toEqual(["brand"]);
    expect(CRITTER_KIT.tints).toBe(CRITTER_TINTS);
    const node = critter({ name: "a", kit: brand, size: "lg" });
    expect(critterTraits("a", { kit: brand }).tint).toBe("brand");
    expect(torsoFills(node)).toContain("var(--color-series-3)");
    expect(byPart(node, "chest")[0].children.map((c) => (c as VNode).attrs?.fill)).toContain("var(--color-series-4)");
    expect(lintCritterKit(brand)).toEqual([]);

    const mono = extendCritterKit(CRITTER_KIT, { remove: { tints: CRITTER_TINTS.map((t) => t.id) } });
    expect(critterTraits("a", { kit: mono }).tint).toBe("");
    expect([...fills(critter({ name: "a", kit: mono, size: "lg" }))].filter((f) => /critter-\d/.test(f))).toEqual([]);
    // the upgrade note's way back to the untinted look
    expect(critterTraits("a", { kit: { ...CRITTER_KIT, tints: [] } }).tint).toBe("");
  });
  it("keeps a genome written before tints working, with no tint", () => {
    const old: CritterGenome = (t) => {
      const { tint: _drop, ...rest } = t.roll();
      return rest as CritterTraits;
    };
    const kit = extendCritterKit(CRITTER_KIT, { genome: old });
    expect(critterTraits("a", { kit }).tint).toBe("");
  });
  it("lints a tint or kit paint that breaks the rules", () => {
    const bad = {
      ...CRITTER_KIT,
      paint: { face: "#fff" },
      tints: [
        ...CRITTER_TINTS,
        { id: "critter-1", paint: { face: "var(--color-ok)" } },
        { id: "neon", paint: { face: "lime" } },
      ],
    };
    const report = lintCritterKit(bad).join("\n");
    expect(report).toMatch(/tint "critter-1": the id is used twice/);
    expect(report).toMatch(/tint "neon" paint\.face "lime" is not a colour token/);
    expect(report).toMatch(/kit paint\.face "#fff" is not a colour token/);
  });
});

describe("critter: lines", () => {
  it("draws every contour 1 screen pixel wide (a feature's ring 1.5) at every size, crop and frame", () => {
    const statuses = [...STATUSES];
    for (const size of SIZES)
      for (const crop of ["bust", "full"] as const)
        for (const frame of ["none", "plate"] as const)
          for (const kind of KINDS)
            POSES.forEach((pose, i) => {
              const name = names(6, `line-${kind}`)[i % 6];
              const status = statuses[i % statuses.length];
              const node = critter({ name, kind, size, crop, frame, pose, status });
              const inner = CRITTER_PX[size] - (frame === "plate" ? (size === "sm" ? 4 : 6) : 0);
              const cropW = crop === "full" ? 48 : 32;
              expect(node.attrs.viewBox).toMatch(crop === "full" ? /^0 0 48 48$/ : / 32 32$/);
              // a contour is the stroke of a filled shape, in every part: body, head, limbs, toppers, props, the tag
              let contours = 0;
              walk(node, (n) => {
                const fill = n.attrs.fill;
                if (n.attrs["stroke-width"] === undefined || fill === undefined || fill === "none") return;
                contours++;
                const px = (Number(n.attrs["stroke-width"]) * inner) / cropW;
                if (!(Math.abs(px - 1) < 0.01 || Math.abs(px - 1.5) < 0.015))
                  throw new Error(`${name} ${kind} ${pose} ${size} ${crop} ${frame}: a ${n.tag} contour is ${px} px`);
              });
              expect(contours).toBeGreaterThan(3);
            });
  });
  it("lints a part whose contour is not 1 screen pixel", () => {
    const kit = extendCritterKit(CRITTER_KIT, {
      parts: {
        topper: [
          {
            id: "thick-hat",
            weight: 0,
            draw: (c) => h("rect", { ...c.outline(), "stroke-width": c.line * 2, x: 0, y: 0, width: 2, height: 2 }),
          },
          {
            id: "fixed-hat",
            weight: 0,
            draw: (c) => h("rect", { ...c.outline(), "stroke-width": 1.5, x: 0, y: 0, width: 2, height: 2 }),
          },
        ],
      },
    });
    const found = lintCritterKit(kit, { names: ["a"] });
    expect(found).toEqual(
      expect.arrayContaining([
        "part topper/thick-hat: draws a contour that is not 1 screen pixel; use ctx.line or ctx.outline()",
        "part topper/fixed-hat: draws a contour that is not 1 screen pixel; use ctx.line or ctx.outline()",
      ]),
    );
  }, 30_000);
});

describe("critter: motion", () => {
  const animated = (node: VNode) => all(node).filter((n) => n.style?.animation !== undefined);
  it("is completely still unless running and not still", () => {
    for (const status of STATUSES.filter((s) => s !== "running"))
      for (const pose of POSES) expect(animated(critter({ name: "a", status, pose, size: "lg" }))).toEqual([]);
    for (const pose of POSES)
      expect(animated(critter({ name: "a", status: "running", pose, still: true }))).toEqual([]);
  });
  it("loops only built-in keyframes, forever, while running", () => {
    const frames = new Set(Object.values(CRITTER_MOTION).map((m) => m.keyframes));
    for (const pose of POSES)
      for (const n of animated(critter({ name: "a", status: "running", pose, size: "lg" }))) {
        const anim = String(n.style!.animation);
        expect(anim).toContain("infinite");
        expect(frames.has(anim.split(" ")[0])).toBe(true);
        expect(n.key).toBeTruthy();
      }
    expect(animated(critter({ name: "a", status: "running", pose: "work", size: "lg" })).length).toBeGreaterThan(0);
  });
  it("defines every keyframe in kitbash.css, each starting and ending at no change", () => {
    const css = readFileSync("src/styles/kitbash.css", "utf8");
    for (const m of Object.values(CRITTER_MOTION)) {
      const block = css.match(new RegExp(`@keyframes ${m.keyframes} \\{([\\s\\S]*?)\\n\\}`));
      expect(block, m.keyframes).toBeTruthy();
      if (m.keyframes === "critter-spin") continue;
      const first = block![1].match(/0%,\s*(?:50%,\s*)?100% \{\s*([^}]*)\}/);
      expect(first, m.keyframes).toBeTruthy();
      expect(first![1]).toMatch(/translate[XY]?\(0\)|rotate\(0deg\)|scaleY\(1\)|opacity: 1/);
    }
  });
  it("keeps pose and loop off any element with a transform attribute, and keys them", () => {
    for (const pose of POSES) {
      for (const n of all(critter({ name: "a", status: "running", pose, size: "xl" }))) {
        if (n.style?.transform !== undefined || n.style?.animation !== undefined) {
          expect(n.attrs.transform).toBeUndefined();
          expect(n.key).toBeTruthy();
        }
        if (n.key?.endsWith(":pose") && n.style?.transform && !n.key.startsWith("prop:"))
          expect(String(n.style.transform)).toMatch(/^translate\([^)]*\) rotate\([^)]*\) scale\([^)]*\)$/);
      }
    }
  });
  it("keeps the same joints across every pose, so a pose change glides", () => {
    const joints = (pose: string) =>
      all(critter({ name: "planner-01", status: "running", pose, size: "lg" }))
        .map((n) => n.key ?? "")
        .filter((k) => /^(?:body|head|eyes|mouth|topper|arm[LR]|hand[LR]|leg[LR]|mark)(?::pose|:loop)?$/.test(k))
        .sort();
    const first = joints("rest");
    expect(first.length).toBe(36);
    for (const pose of POSES) expect(joints(pose)).toEqual(first);
  });
  it("animates at most six nodes per critter", () => {
    for (const pose of POSES)
      for (const size of SIZES)
        expect(animated(critter({ name: "a", status: "running", pose, size })).length).toBeLessThanOrEqual(6);
  });
  it("places a pose's loops against each other by their beat: legs and hands alternate", () => {
    const delayOf = (node: VNode, key: string) => {
      const n = all(node).find((x) => x.key === key)!;
      const [, period, , delay] = String(n.style!.animation).split(" ");
      return { period: Number(period.replace("s", "")), delay: Number(delay.replace("s", "")) };
    };
    const relative = (node: VNode, a: string, b: string) => {
      const x = delayOf(node, a);
      const y = delayOf(node, b);
      expect(x.period).toBe(y.period);
      return ((((x.delay - y.delay) / x.period) % 1) + 1) % 1;
    };
    for (const name of ["planner-01", "builder-07", "tester-03", "scribe", ...names(12, "beat")]) {
      const ship = critter({ name, status: "running", pose: "ship", size: "lg" });
      expect(relative(ship, "legL:loop", "legR:loop")).toBeCloseTo(0.5, 2);
      const execute = critter({ name, status: "running", pose: "execute", size: "lg" });
      expect(relative(execute, "handL:loop", "handR:loop")).toBeCloseTo(0.5, 2);
    }
  });
  it("gives each critter its own phase, the same every time", () => {
    const delay = (name: string) =>
      String(animated(critter({ name, status: "running", pose: "work", size: "lg" }))[0].style!.animation).split(
        " ",
      )[3];
    expect(delay("one")).toBe(delay("one"));
    expect(new Set(["one", "two", "three", "four"].map(delay)).size).toBeGreaterThan(1);
  });
});

/** The four channels a still pose is read by. */
function channels(pose: string, status: Status) {
  const r = critterPose(pose, status);
  return { r, mark: r.mark, eyes: r.eyes, hold: JSON.stringify(r.hold) };
}

describe("critter: poses", () => {
  it("gives every built-in pose that is not a status's own a mark", () => {
    for (const p of POSES.filter((p) => !STATUS_POSES.has(p))) expect(CRITTER_POSES[p].mark, p).toBeTruthy();
  });
  it("reads every built-in pose apart from its status's own pose in at least two channels", () => {
    const alike: string[] = [];
    for (const p of POSES.filter((p) => !STATUS_POSES.has(p)))
      for (const status of STATUSES) {
        const a = channels(p, status);
        const b = channels(STATUS_POSE[status], status);
        const arms = (["armL", "armR"] as const).some((j) => Math.abs(a.r.joints[j].turn - b.r.joints[j].turn) > 20);
        const differ = [a.mark !== b.mark, arms, a.hold !== b.hold, a.eyes !== b.eyes].filter(Boolean).length;
        if (differ < 2) alike.push(`${p} at ${status}`);
      }
    expect(alike).toEqual([]);
  });
  it("knows every chat tool kind, plus agent and switch_mode", () => {
    for (const kind of [
      "read",
      "edit",
      "delete",
      "move",
      "search",
      "execute",
      "think",
      "fetch",
      "switch_mode",
      "other",
      "agent",
    ])
      expect(critterPose(kind, "running").known, kind).toBe(true);
  });
  it("never uses a status word as a pose word", () => {
    for (const w of [...POSES, ...Object.keys(CRITTER_POSE_ALIASES)])
      expect(["success", "error", "pending"]).not.toContain(w);
  });
  it("puts the status in the face too", () => {
    expect(critterStatusFace("failed", "human")).toEqual({ eyes: "closed", mouth: "flat" });
    expect(critterStatusFace("failed", "agent")).toEqual({ eyes: "cross", mouth: "frown" });
    expect(critterStatusFace("blocked", "agent").eyes).toBe("wide");
    expect(critterPose("think", "failed").eyes).toBe("cross");
  });
  it("merges extends: joints per field, hold per hand, loops replaced, mark null counts", () => {
    const kit = extendCritterKit(CRITTER_KIT, {
      poses: { triage: { extends: "read", label: "Triaging", mark: null, joints: { head: { turn: -6 } }, loops: [] } },
    });
    const r = critterPose("triage", "running", { kit });
    expect(r).toMatchObject({ name: "triage", label: "Triaging", mark: null, eyes: "down", hold: { R: "page" } });
    expect(r.joints.head).toEqual({ turn: -6, x: 0, y: 1, scale: 1 });
    expect(r.loops).toEqual([]);
    expect(critterPose("read", "idle").loops).toEqual([]);
    expect(critterPose("read", "running").loops.length).toBe(1);
  });
});

describe("critter: level of detail", () => {
  it("leaves props and livery out at sm", () => {
    for (const n of names(30)) {
      const node = critter({ name: n, size: "sm", status: "running", pose: "read" });
      expect(byPart(node, "prop")).toEqual([]);
      expect(byPart(node, "livery")).toEqual([]);
    }
  });
  it("stands a full critter on the ground with its legs", () => {
    const node = critter({ name: "a", size: "lg" });
    expect(byPart(node, "ground").length).toBe(1);
    expect(byPart(node, "leg-l").length + byPart(node, "leg-r").length).toBe(2);
    expect(byPart(critter({ name: "a", size: "md" }), "ground")).toEqual([]);
  });
  it("draws the lamp at every size and the mark tag whenever the pose has one", () => {
    for (const size of SIZES) {
      expect(byPart(critter({ name: "a", size }), "lamp").length).toBe(1);
      expect(byPart(critter({ name: "a", size, pose: "think" }), "tag").length).toBe(1);
      expect(byPart(critter({ name: "a", size, pose: "rest" }), "tag")).toEqual([]);
    }
  });
  it("holds the signature tool in the work pose", () => {
    const t = critterTraits("a");
    const prop = byPart(critter({ name: "a", size: "lg", status: "running", pose: "work" }), "prop");
    expect(prop.map((n) => n.key)).toEqual([`prop:${t.tool}`]);
  });
});

describe("critter: accessibility", () => {
  it("is decoration by default", () => {
    const node = critter({ name: "a" });
    expect(node.attrs["aria-hidden"]).toBe("true");
    expect(node.attrs.role).toBeUndefined();
  });
  it("is an image with words when labelled", () => {
    const node = critter({ name: "a", label: "planner-01, Running, thinking" });
    expect(node.attrs).toMatchObject({ role: "img", "aria-label": "planner-01, Running, thinking" });
    expect(node.attrs["aria-hidden"]).toBeUndefined();
  });
  it("stands in an identity plate's frame", () => {
    const node = critter({ name: "a", frame: "plate", class: "crit" });
    expect(String(node.attrs.class).split(" ")).toEqual(
      expect.arrayContaining(["size-8", "border", "border-edge", "bg-paper", "p-0.5", "rounded-xs", "crit"]),
    );
  });
});

describe("critter: kits", () => {
  it("extends without touching the base, and removes", () => {
    const before = JSON.stringify(Object.keys(CRITTER_KIT.poses)) + CRITTER_KIT.parts.topper.length;
    const kit = extendCritterKit(CRITTER_KIT, {
      poses: { triage: { extends: "read" } },
      remove: { topper: ["hard-hat"], poses: ["sleep"] },
    });
    expect(JSON.stringify(Object.keys(CRITTER_KIT.poses)) + CRITTER_KIT.parts.topper.length).toBe(before);
    expect(kit.parts.topper.some((p) => p.id === "hard-hat")).toBe(false);
    expect(kit.poses.sleep).toBeUndefined();
    expect(kit.poses.triage).toBeTruthy();
    for (const n of names(200)) expect(critterTraits(n, { kit }).topper).not.toBe("hard-hat");
  });
  it("throws naming the slot when a plan's list names no part left in the kit", () => {
    const ids = CRITTER_KIT.parts.arms.map((p) => p.id);
    expect(() => extendCritterKit(CRITTER_KIT, { remove: { arms: ids } })).toThrow(/arms names no arms part/);
  });
  it("lints the default kit clean", () => {
    expect(lintCritterKit(CRITTER_KIT)).toEqual([]);
  }, 30_000);
  it("names what a bad kit breaks", () => {
    const kit = extendCritterKit(CRITTER_KIT, {
      parts: {
        topper: [
          {
            id: "hex-hat",
            draw: (c) => h("rect", { x: 0, y: 0, width: 2, height: 2, fill: "#ff8800", stroke: c.paint.line }),
          },
          { id: "word-hat", draw: () => h("text", { x: 0, y: 0 }, "hi") },
          { id: "spin-hat", draw: () => h("g", { style: { animation: "spin 1s linear infinite" } }) },
        ],
      },
      plans: [{ ...CRITTER_KIT.plans[0], slots: { ...CRITTER_KIT.plans[0].slots, legs: ["legs", "hover-pad"] } }],
      poses: { juggle: { hold: { R: "torch" }, mark: "fire" } },
    });
    const found = lintCritterKit(kit, { names: ["a", "b"] });
    expect(found).toEqual(
      expect.arrayContaining([
        'part topper/hex-hat: fill "#ff8800" is not a token',
        "part topper/word-hat: draws <text>; draw with paths and shapes",
        "part topper/word-hat: draws text",
        "part topper/spin-hat: writes its own animation; use ctx.loop",
        'plan bot: legs names "hover-pad", which is not in the kit',
        'pose "juggle": holds "torch", which is not a prop',
        'pose "juggle": its mark "fire" is not in the kit',
      ]),
    );
  }, 30_000);
  it("names a part that paints with a class or moves far with a transform", () => {
    const rect = { x: 0, y: 0, width: 4, height: 4 };
    const kit = extendCritterKit(CRITTER_KIT, {
      parts: {
        quirk: [
          {
            id: "red-patch",
            weight: 0,
            draw: () => h("rect", { ...rect, fill: "currentColor", class: "text-[#ff0000]" }),
          },
          {
            id: "grey-patch",
            weight: 0,
            draw: () => h("rect", { ...rect, fill: "currentColor", class: "fill-gray-500" }),
          },
          {
            id: "far",
            weight: 0,
            draw: () => h("g", { transform: "translate(400 0)" }, h("rect", { ...rect, fill: "none" })),
          },
          {
            id: "huge",
            weight: 0,
            draw: () => h("g", { transform: "scale(40)" }, h("rect", { ...rect, fill: "none" })),
          },
          { id: "near", weight: 0, draw: () => h("g", { transform: "translate(2 -3) rotate(30 1 1) scale(-1 1)" }) },
        ],
      },
    });
    const found = lintCritterKit(kit, { names: ["a"] });
    expect(found).toEqual(
      expect.arrayContaining([
        'part quirk/red-patch: class "text-[#ff0000]" paints; paint with var(--color-*) attributes',
        'part quirk/grey-patch: class "fill-gray-500" paints; paint with var(--color-*) attributes',
        'part quirk/far: transform "translate(400 0)" draws far outside its box',
        'part quirk/huge: transform "scale(40)" scales past 4',
      ]),
    );
    expect(found.filter((m) => m.startsWith("part quirk/near"))).toEqual([]);
  }, 30_000);
  it("runs a kit's own genome, deterministically, with the built-in deal one call away", () => {
    const genome: CritterGenome = (t) => {
      if (t.seed.startsWith("human-")) return t.roll({ kind: "human" });
      const base = t.roll();
      return t.seed.startsWith("tester-") ? { ...base, topper: "antenna" } : base;
    };
    const kit = extendCritterKit(CRITTER_KIT, { genome });
    expect(critterTraits("human-bo", { kit }).plan).toBe("operator");
    expect(critterTraits("tester-9", { kit }).topper).toBe("antenna");
    expect(critterTraits("other", { kit })).toEqual(critterTraits("other"));
    const rolled: CritterTraits[] = [];
    critterTraits("roll-check", {
      kit: extendCritterKit(CRITTER_KIT, {
        genome: (t) => {
          rolled.push(t.roll(), defaultCritterGenome(t));
          return rolled[0];
        },
      }),
    });
    expect(rolled[0]).toEqual(rolled[1]);
    expect(lintCritterKit(kit, { names: ["human-a", "tester-b", "c"] })).toEqual([]);
  }, 30_000);
});
