// lintCritterKit: every rule a kit breaks, as messages that name their source. An app keeps
// `expect(lintCritterKit(MY_KIT)).toEqual([])` in its tests, so a part, pose or genome written later cannot slip a
// colour, a text node, an id or its own animation into a drawing.
import { STATUSES } from "../status";
import type { VChild, VInput, VNode } from "../vnode";
import { critter } from "./critter";
import { critterTraits } from "./critter-genome";
import {
  CRITTER_SLOTS,
  critterPaintCheck,
  isCritterLoopStyle,
  type CritterKind,
  type CritterKit,
  type CritterPart,
  type CritterPartCtx,
  type CritterSize,
} from "./critter-kit";
import { critterPose, critterPoseWord } from "./critter-poses";

const KINDS: readonly CritterKind[] = ["agent", "human", "runner"];
const SIZES: readonly CritterSize[] = ["sm", "md", "lg", "xl"];
const STATUS_WORDS = new Set(["success", "error", "pending"]);
/** The elements a part may draw. */
const SHAPES = new Set(["g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon"]);
const COLOUR_ATTRS = new Set(["fill", "stroke", "color", "stop-color", "flood-color", "lighting-color"]);
const TOKEN = /^(?:var\(--color-[a-z0-9-]+\)|currentColor|none)$/;
const GEOMETRY = new Set(["x", "y", "cx", "cy", "x1", "y1", "x2", "y2", "width", "height", "r", "rx", "ry"]);
/** How far from its pivot a part may draw, in drawing units: the whole drawing is 48 wide. */
const FAR = 48;
/** A class that paints: a colour utility or an arbitrary value. A part paints with attributes, so colour stays a token. */
const PAINT_CLASS =
  /(?:^|[\s:!])(?:text|fill|stroke|bg|border|outline|ring|decoration|accent|caret|shadow|from|via|to|color)-|\[/;
const NUMBER = /-?\d*\.?\d+(?:e[-+]?\d+)?/gi;

/** What a transform attribute breaks: a move or a pivot far outside the box, or a scale past 4. */
function badTransform(value: string): string | undefined {
  for (const [, fn, args] of value.matchAll(/([a-zA-Z]+)\s*\(([^)]*)\)/g)) {
    const n = (args.match(NUMBER) ?? []).map(Number);
    const far = (xs: number[]) => xs.some((x) => !(Math.abs(x) <= FAR));
    const big = (xs: number[]) => xs.some((x) => !(Math.abs(x) <= 4));
    const name = fn.toLowerCase();
    if (name === "translate" && far(n)) return "draws far outside its box";
    if (name === "rotate" && far(n.slice(1))) return "draws far outside its box";
    if (name === "scale" && big(n)) return "scales past 4";
    if (name === "matrix" && (big(n.slice(0, 4)) || far(n.slice(4)))) return "draws far outside its box";
    if (!["translate", "rotate", "scale", "matrix", "skewx", "skewy"].includes(name))
      return `transform "${fn}" is not SVG`;
  }
  return undefined;
}

/** Names a kit is drawn with when none are given: varied lengths, cases and characters. */
const SAMPLE_NAMES: readonly string[] = [
  "",
  "planner-01",
  "builder-07",
  "tester-03",
  "reviewer-02",
  "scribe",
  "human-ana",
  "cart-12",
  "a",
  "Z",
  "impl-agent-0042",
  "triage",
  "deploy-bot",
  "lint_runner",
  "x".repeat(64),
  "ops 7",
  "ÜNICODE-ñame",
  "🤖-bot",
  "ci-9f3a",
  "doc-writer",
  "migrator",
  "gc",
  "watcher-west",
  "release-captain",
  "sre-on-call",
  "fuzz-03",
  "indexer",
  "bisect",
  "packager",
  "router-ii",
  "sentinel",
  "merge-queue",
];

/** Every VNode in what a draw function returned, flattened. */
function nodesOf(input: VInput, out: VChild[] = []): VChild[] {
  if (Array.isArray(input)) input.forEach((i) => nodesOf(i, out));
  else if (input === null || input === undefined || input === false) return out;
  else if (typeof input === "number") out.push(String(input));
  else out.push(input);
  return out;
}

function inspect(
  children: readonly VChild[],
  source: string,
  say: (m: string) => void,
  widths?: { line: number; feature: number },
) {
  for (const child of children) {
    if (typeof child === "string") {
      if (child.trim()) say(`${source}: draws text`);
      continue;
    }
    const node = child as VNode;
    if (!SHAPES.has(node.tag)) say(`${source}: draws <${node.tag}>; draw with paths and shapes`);
    for (const [k, raw] of Object.entries(node.attrs)) {
      const v = String(raw);
      if (k === "id") say(`${source}: sets an id`);
      if (/url\(/i.test(v)) say(`${source}: uses url()`);
      if (/NaN|Infinity/.test(v)) say(`${source}: ${k} is not a finite number`);
      if (COLOUR_ATTRS.has(k) && !TOKEN.test(v)) say(`${source}: ${k} "${v}" is not a token`);
      if (k === "class") {
        if (/\brounded-full\b/.test(v)) say(`${source}: class rounded-full`); // rules-ignore: looks for it, does not use it
        if (/\b(?:animate-|transition)/.test(v)) say(`${source}: animates with a class; use ctx.loop`);
        if (PAINT_CLASS.test(v)) say(`${source}: class "${v}" paints; paint with var(--color-*) attributes`);
      }
      if (k === "transform") {
        const bad = badTransform(v);
        if (bad) say(`${source}: transform "${v}" ${bad}`);
      }
      if (k === "style") say(`${source}: writes an inline style; paint with attributes`);
      if (GEOMETRY.has(k) && Math.abs(Number(v)) > FAR) say(`${source}: draws far outside its box`);
      // a filled shape's stroke is its contour, one screen pixel (ctx.line, ctx.outline()), or a feature's ring
      const filled = node.attrs.fill !== undefined && String(node.attrs.fill) !== "none";
      const near = (w: number) => Math.abs(Number(v) / w - 1) <= 0.02;
      if (k === "stroke-width" && filled && widths && !near(widths.line) && !near(widths.feature))
        say(`${source}: draws a contour that is not 1 screen pixel; use ctx.line or ctx.outline()`);
      if ((k === "d" || k === "points") && (v.match(NUMBER) ?? []).some((n) => Math.abs(Number(n)) > FAR + 12))
        say(`${source}: draws far outside its box`);
    }
    if (node.style) {
      const keys = Object.keys(node.style);
      if (!isCritterLoopStyle(node.style)) {
        if (keys.some((k) => /^(?:animation|transition)/.test(k)))
          say(`${source}: writes its own animation; use ctx.loop`);
        else if (keys.length) say(`${source}: writes an inline style; paint with attributes`);
      }
    }
    inspect(node.children, source, say, widths);
  }
}

/** The same kit with every drawing checked as it is drawn. */
function watched(kit: CritterKit, say: (m: string) => void): CritterKit {
  const watch =
    <C extends { line: number; feature: number }>(fn: (c: C) => VInput, source: string) =>
    (c: C) => {
      const drawn = fn(c);
      inspect(nodesOf(drawn), source, say, { line: c.line, feature: c.feature });
      return drawn;
    };
  const parts = {} as Record<(typeof CRITTER_SLOTS)[number], readonly CritterPart[]>;
  for (const slot of CRITTER_SLOTS)
    parts[slot] = (kit.parts[slot] ?? []).map((p) => ({
      ...p,
      draw: watch<CritterPartCtx>(p.draw, `part ${slot}/${p.id}`),
      hand: p.hand && watch<CritterPartCtx>(p.hand, `part ${slot}/${p.id}`),
    }));
  return {
    ...kit,
    parts,
    props: Object.fromEntries(
      Object.entries(kit.props).map(([id, p]) => [id, { ...p, draw: watch<CritterPartCtx>(p.draw, `prop ${id}`) }]),
    ),
    marks: Object.fromEntries(Object.entries(kit.marks).map(([id, m]) => [id, watch<CritterPartCtx>(m, `mark ${id}`)])),
  };
}

const intWeight = (w: unknown) => w === undefined || (Number.isInteger(w) && (w as number) >= 0 && (w as number) <= 10);

/** Every rule a kit breaks, drawn across sample names × kinds × every pose × every status × every size: non-finite numbers, colours that are not tokens (in an attribute or a class), contours that are not 1 screen pixel (or a feature's 1.5), text, ids or url(), animation or transition written by a part, ids a plan names that do not exist, missing poses or marks, extends cycles, more than three loops, unsafe keyframe names, drawing far outside the box (by geometry, path or transform). Empty when clean. */
export function lintCritterKit(kit: CritterKit, options: { names?: readonly string[] } = {}): string[] {
  const found = new Set<string>();
  const say = (m: string) => found.add(m);
  const names = options.names?.length ? options.names : SAMPLE_NAMES;

  // ── the catalogue, read without drawing
  for (const slot of CRITTER_SLOTS) {
    const parts = kit.parts?.[slot];
    if (!parts?.length) {
      say(`slot ${slot}: has no parts`);
      continue;
    }
    const seen = new Set<string>();
    for (const p of parts) {
      if (seen.has(p.id)) say(`slot ${slot}: two parts are named "${p.id}"`);
      seen.add(p.id);
      if (!intWeight(p.weight)) say(`part ${slot}/${p.id}: weight must be an integer 0–10`);
      if (p.minLod !== undefined && ![0, 1, 2].includes(p.minLod))
        say(`part ${slot}/${p.id}: minLod must be 0, 1 or 2`);
    }
  }
  const planIds = new Set<string>();
  for (const plan of kit.plans) {
    if (planIds.has(plan.id)) say(`plan ${plan.id}: two plans have this id`);
    planIds.add(plan.id);
    if (!intWeight(plan.weight)) say(`plan ${plan.id}: weight must be an integer 0–10`);
    if (!plan.kinds.length || plan.kinds.some((k) => !KINDS.includes(k)))
      say(`plan ${plan.id}: kinds must be agent, human or runner`);
    for (const [slot, ids] of Object.entries(plan.slots) as [(typeof CRITTER_SLOTS)[number], readonly string[]][])
      for (const id of ids ?? [])
        if (!kit.parts[slot]?.some((p) => p.id === id))
          say(`plan ${plan.id}: ${slot} names "${id}", which is not in the kit`);
    for (const v of [0, 0.5, 1]) {
      try {
        const a = plan.anchors({ width: v, height: v, head: v, limbs: v });
        // JSON writes NaN and Infinity as null
        if (/null/.test(JSON.stringify(a))) say(`plan ${plan.id}: anchors are not finite numbers`);
        if (a.crown[1] < 0 || a.ground !== 44) say(`plan ${plan.id}: anchors leave the 48×48 drawing`);
      } catch (err) {
        say(`plan ${plan.id}: anchors threw: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }
  for (const kind of KINDS) if (!kit.plans.some((p) => p.kinds.includes(kind))) say(`kind ${kind}: no plan draws it`);
  for (const [id, p] of Object.entries(kit.props))
    if (!intWeight(p.weight)) say(`prop ${id}: weight must be an integer 0–10`);

  const tintIds = new Set<string>();
  for (const t of kit.tints ?? []) {
    if (tintIds.has(t.id)) say(`tint "${t.id}": the id is used twice`);
    tintIds.add(t.id);
    if (!intWeight(t.weight)) say(`tint "${t.id}": weight must be an integer 0–10`);
    try {
      critterPaintCheck(t.paint, `tint "${t.id}" paint`);
    } catch (e) {
      say((e as Error).message.replace(/^critter: /, ""));
    }
  }
  try {
    critterPaintCheck(kit.paint, "kit paint");
  } catch (e) {
    say((e as Error).message.replace(/^critter: /, ""));
  }

  for (const status of STATUSES) {
    const p = kit.statusPoses[status];
    if (!p || !Object.hasOwn(kit.poses, p)) say(`status ${status}: its pose "${p}" is not in the kit`);
  }
  for (const [word, target] of Object.entries(kit.aliases)) {
    if (critterPoseWord(word) !== word) say(`alias "${word}": write it normalised, "${critterPoseWord(word)}"`);
    if (!Object.hasOwn(kit.poses, target)) say(`alias "${word}": its pose "${target}" is not in the kit`);
    if (STATUS_WORDS.has(word)) say(`alias "${word}": a status word; put it in status`);
  }
  for (const name of Object.keys(kit.poses)) {
    if (critterPoseWord(name) !== name) say(`pose "${name}": write it normalised, "${critterPoseWord(name)}"`);
    if (STATUS_WORDS.has(name)) say(`pose "${name}": a status word; put it in status`);
    try {
      const r = critterPose(name, "running", { kit });
      for (const hand of ["L", "R"] as const) {
        const held = r.hold[hand];
        if (held && held !== "tool" && !Object.hasOwn(kit.props, held))
          say(`pose "${name}": holds "${held}", which is not a prop`);
      }
      if (r.mark !== null && !Object.hasOwn(kit.marks, r.mark))
        say(`pose "${name}": its mark "${r.mark}" is not in the kit`);
    } catch (err) {
      say(err instanceof Error ? err.message.replace(/^critter: /, "") : String(err));
    }
  }
  if (kit.genome) {
    // a fresh copy of the kit each time, so nothing is remembered between the two deals
    for (const n of names.slice(0, 8))
      try {
        const a = JSON.stringify(critterTraits(n, { kit: { ...kit } }));
        const b = JSON.stringify(critterTraits(n, { kit: { ...kit } }));
        if (a !== b) say(`genome: "${n}" deals differently twice; a genome must be pure`);
      } catch (err) {
        say(`genome: ${err instanceof Error ? err.message.replace(/^critter: /, "") : String(err)}`);
      }
  }

  // ── the catalogue, drawn
  const watchedKit = watched(kit, say);
  const draw = (p: Parameters<typeof critter>[0]) => {
    try {
      critter({ ...p, kit: watchedKit });
    } catch (err) {
      say(err instanceof Error ? err.message.replace(/^critter: /, "") : String(err));
    }
  };
  // Every combination that can matter is drawn once, not once per name: each name at every kind and size (the
  // status turning with them), every kind × pose × status at sm and lg, every part in every plan that takes it at
  // every size (the pose turning with them). That keeps the sweep a second or two, however many poses a kit has.
  // every tint drawn once, so a tint's paint meets the same token checks as the parts
  for (const t of kit.tints ?? []) draw({ name: "tint", traits: { tint: t.id }, size: "lg", crop: "full" });
  const poses = Object.keys(kit.poses);
  names.forEach((name, i) =>
    KINDS.forEach((kind, k) =>
      SIZES.forEach((size, s) => draw({ name, kind, size, status: STATUSES[(i + k + s) % STATUSES.length] })),
    ),
  );
  let turn = 0;
  for (const kind of KINDS)
    for (const pose of poses)
      for (const status of STATUSES) {
        const name = names[turn++ % Math.min(4, names.length)];
        draw({ name, kind, pose, status, size: "lg" });
        draw({ name, kind, pose, status, size: "sm" });
      }
  const partPoses = ["work", "cheer", "think"].filter((p) => Object.hasOwn(kit.poses, p)).concat(poses.slice(0, 1));
  for (const slot of CRITTER_SLOTS)
    for (const part of kit.parts[slot] ?? []) {
      const plans = kit.plans.filter((p) => !p.slots[slot] || p.slots[slot]!.includes(part.id));
      (plans.length ? plans : kit.plans.slice(0, 1)).forEach((plan, i) =>
        SIZES.forEach((size, s) =>
          draw({
            name: `lint ${slot} ${part.id}`,
            kind: plan.kinds[0],
            traits: { plan: plan.id, [slot]: part.id },
            size,
            status: "running",
            pose: partPoses[(i + s) % partPoses.length],
          }),
        ),
      );
    }
  for (const id of Object.keys(kit.props))
    for (const size of ["md", "xl"] as const)
      draw({
        name: "lint prop",
        size,
        status: "running",
        pose: { joints: { armR: { turn: 25 }, handR: { turn: -70 } }, hold: { L: id, R: id } },
      });
  for (const id of Object.keys(kit.marks))
    for (const size of SIZES) draw({ name: "lint mark", size, status: "running", pose: { mark: id } });

  return [...found];
}
