// critters.ts: an app's own critters, in one file, defined once at module level. Check every kit in a test:
//   expect(lintCritterKit(TEAM_KIT)).toEqual([]);
import {
  CRITTER_KIT,
  CRITTER_PLANS,
  extendCritterKit,
  h,
  type CritterGenome,
  type CritterPart,
  type CritterPose,
  type CritterTraits,
} from "@/core";

/* ── 1. Parts, a prop, a mark and poses of your own ─────────────────────────────────────────────── */

/** A topper. It draws about the crown (y 0 is the top of the head) and sizes itself from the head under it. */
const partyHat: CritterPart = {
  id: "party-hat",
  draw: (c) => {
    const half = c.fix(c.box.w * 0.22, "party-hat half");
    return [
      h("path", { d: `M${-half} 0L0 -9L${half} 0Z`, ...c.outline() }),
      // fine detail only where there is room for it: lod 2 is lg and xl
      c.lod >= 2 &&
        h("path", {
          key: "stripes",
          d: `M${c.fix(-half * 0.66)} -3L${c.fix(half * 0.66)} -3M${c.fix(-half * 0.33)} -6L${c.fix(half * 0.33)} -6`,
          ...c.stroke(c.paint.detail, c.line),
        }),
      c.lod >= 1 && h("circle", { key: "pom", cx: 0, cy: -9, r: 1.2, ...c.outline(c.paint.shade) }),
    ];
  },
};

/** Triage: reading, head tilted, eyes scanning while it runs. Only `running` ever plays the loop. */
const triage: CritterPose = {
  extends: "read",
  label: "Triaging",
  hold: { R: "ticket" },
  mark: "deploy",
  joints: { head: { turn: -6 } },
  loops: [{ part: "eyes", motion: "scan", period: 1 }],
};

/** Built-in parts, props, marks and poses, plus the hat, a ticket, a mark and two poses as words for the whole app. */
export const PARTY_KIT = extendCritterKit(CRITTER_KIT, {
  parts: { topper: [partyHat] },
  // a plan that lists its toppers deals the hat only once the hat is on its list
  plans: CRITTER_PLANS.map((p) =>
    p.slots.topper ? { ...p, slots: { ...p.slots, topper: [...p.slots.topper, "party-hat"] } } : p,
  ),
  props: {
    ticket: {
      draw: (c) => [
        h("rect", { x: -2.5, y: -6, width: 5, height: 6, rx: c.radius / 2, ...c.outline() }),
        h("path", { d: "M-1.5 -4h3M-1.5 -2.5h2", ...c.stroke(c.paint.detail, c.line) }),
      ],
    },
  },
  marks: {
    // marks draw in a 10×10 box, in ink lines; a loop inside one goes through c.loop
    deploy: (c) =>
      h("g", { style: c.loop("bob", { period: 1 }) }, h("path", { d: "M5 8V2M2.5 4.5 5 2l2.5 2.5", ...c.stroke() })),
  },
  poses: {
    triage,
    "on-call": { extends: "rest", hold: { R: "ticket" }, mark: "clock", label: "On call" },
  },
  // the app's own words for them: "label_issue" and "Label issue" find triage too
  aliases: { "label-issue": "triage", page: "on-call" },
});

/* ── 2. A generator of your own ──────────────────────────────────────────────────────────────────── */

/** What each team wears, colour included (a tint of the theme). Anything a team does not set still comes from the name. */
const UNIFORMS: Record<string, Partial<CritterTraits>> = {
  tester: { plan: "pod", eyes: "lens", tool: "magnifier", tint: "critter-3" },
  builder: { plan: "bot", arms: "mitt", tool: "hammer", tint: "critter-2" },
  ops: { plan: "beast", gear: "scarf", tint: "critter-4" },
};

/**
 * A name like "tester-04" says which team a worker is on, and the team decides part of its look: colleagues, not
 * twins. `roll` is the built-in deal, so this wraps it rather than rewrites it. Pure: no Math.random, no Date.
 */
const teamGenome: CritterGenome = (t) => {
  if (t.seed.startsWith("human-")) return t.roll({ kind: "human" });
  const uniform = UNIFORMS[t.seed.split("-")[0]];
  if (!uniform) return t.roll();
  // one builder in three wears the hard hat: a seeded stream of its own, so nothing else moves
  const hat = t.seed.startsWith("builder") && t.rng("hard-hat")() < 1 / 3;
  return t.roll({ pins: hat ? { ...uniform, topper: "hard-hat" } : uniform });
};

/** PARTY_KIT, dealt by the team generator. */
export const TEAM_KIT = extendCritterKit(PARTY_KIT, { genome: teamGenome });
