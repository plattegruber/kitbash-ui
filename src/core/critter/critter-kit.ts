// The critter contract: every type a kit, a part or a pose is written against, the pixel sizes, the number guard,
// the seeded hash and stream, the built-in motions, and the drawing context a part is handed. No drawing lives here
// beyond the shared helpers (eyes, mouth, outline), so a part written in an app draws exactly like a built-in one.
import { h, type StyleMap, type VInput, type VNode } from "../vnode";
import type { Status } from "../status";

// prettier-ignore
export type CritterKind = "agent" | "human" | "runner";
// prettier-ignore
export type CritterSlot = "body" | "head" | "eyes" | "mouth" | "topper" | "arms" | "legs" | "gear" | "livery" | "quirk";
// prettier-ignore
export type CritterSize = "sm" | "md" | "lg" | "xl";
// prettier-ignore
export type CritterCrop = "bust" | "full";
// prettier-ignore
export type CritterJoint = "body" | "head" | "eyes" | "mouth" | "topper" | "armL" | "armR" | "handL" | "handR" | "legL" | "legR" | "mark";
// prettier-ignore
export type CritterMotion = "bob" | "nod" | "tap" | "swing" | "scan" | "spin" | "talk" | "type" | "beat";
// prettier-ignore
export type CritterEyes = "open" | "half" | "closed" | "up" | "down" | "side" | "wide" | "squint" | "happy" | "cross";
// prettier-ignore
export type CritterMouth = "none" | "flat" | "smile" | "open" | "o" | "grit" | "frown";
// prettier-ignore
export type CritterPupil = "dot" | "bar" | "ring" | "pixel";

/** Every slot, in the order a kit lists them. */
export const CRITTER_SLOTS: readonly CritterSlot[] = [
  "body",
  "head",
  "eyes",
  "mouth",
  "topper",
  "arms",
  "legs",
  "gear",
  "livery",
  "quirk",
];

/** Every joint of the rig. */
export const CRITTER_JOINTS: readonly CritterJoint[] = [
  "body",
  "head",
  "eyes",
  "mouth",
  "topper",
  "armL",
  "armR",
  "handL",
  "handR",
  "legL",
  "legR",
  "mark",
];

/** Pixels for each size: `sm` beside a line of text, `md` where an identity plate stands, `lg` on a card, `xl` on its own. */
export const CRITTER_PX: Record<CritterSize, number> = { sm: 24, md: 32, lg: 48, xl: 96 };

export type CritterPoint = readonly [number, number];

/** A box in drawing units. */
export interface CritterBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Proportions, each one of 0, 0.25, 0.5, 0.75 or 1. */
export interface CritterBuild {
  width: number;
  height: number;
  head: number;
  limbs: number;
}

/** Everything a name decides, as plain JSON: store it to keep a look forever. Ids name entries in the kit. */
export interface CritterTraits {
  /** The body plan: which joints exist and where they pivot. */
  plan: string;
  body: string;
  head: string;
  eyes: string;
  mouth: string;
  topper: string;
  arms: string;
  legs: string;
  gear: string;
  livery: string;
  quirk: string;
  /** Its signature tool: a prop id, held when a pose holds "tool". */
  tool: string;
  /** Its identity colour: a tint id in the kit, or "" for none. */
  tint: string;
  build: CritterBuild;
  /** The side its one-sided details sit on (a patch, a backpack, a brim). Poses always work with the right hand. */
  side: "L" | "R";
}

/** Where a plan's joints pivot, in drawing units (48×48, ground at y 44, centred on x 24). */
export interface CritterAnchors {
  ground: number;
  hip: CritterPoint;
  neck: CritterPoint;
  /** Top centre of the head, where toppers stand. */
  crown: CritterPoint;
  shoulderL: CritterPoint;
  shoulderR: CritterPoint;
  hipL: CritterPoint;
  hipR: CritterPoint;
  /** Upper arm and forearm lengths. */
  arm: readonly [number, number];
  /** Hip to ground. */
  leg: number;
  torso: CritterBox;
  head: CritterBox;
  face: CritterBox;
  /** The panel that carries the status lamp. */
  chest: CritterBox;
  /** Where the eyes pivot. Default 42% down the face, centred. */
  eyes?: CritterPoint;
  /** Where the mouth pivots. Default centred, 1.4 above the face's bottom edge. */
  mouth?: CritterPoint;
}

/** The only colours a part may use: tokens. Each role has a theme token of its own, `--color-critter-<role>`. */
export interface CritterPaint {
  /** Outlines, features, pupils: var(--color-critter-line), the ink. */
  line: string;
  /** Bodies and heads, the fill a tint changes: var(--color-critter-face), the surface. */
  face: string;
  /** Screens, visors, undersides, hair, trousers: var(--color-critter-shade), the sunk ground. */
  shade: string;
  /** Seams, rivets, livery, the ground: var(--color-critter-detail), the third ink. */
  detail: string;
  /** Eye sockets, glints, the inside of a mouth: var(--color-critter-eye), the surface. Never tinted. */
  eye: string;
}

/** The paint every critter draws with: the theme's critter tokens, so a critter follows the theme. */
export const CRITTER_PAINT: CritterPaint = {
  line: "var(--color-critter-line)",
  face: "var(--color-critter-face)",
  shade: "var(--color-critter-shade)",
  detail: "var(--color-critter-detail)",
  eye: "var(--color-critter-eye)",
};

/** The roles of a paint, in order. */
export const CRITTER_PAINT_ROLES = ["line", "face", "shade", "detail", "eye"] as const;

/** A colour a critter may paint with: a colour token, `currentColor` (the text colour where it stands) or `none`. */
export const CRITTER_COLOUR = /^(?:var\(--color-[a-z0-9-]+\)|currentColor|none)$/;

/** A seeded identity colour: changes to the paint, dealt by name like a part. */
export interface CritterTint {
  /** Unique in the kit; the `tint` trait names it. */
  id: string;
  /** Integer 0–10: relative odds. 0 means only when pinned. Default 1. */
  weight?: number;
  /** The roles it repaints, usually `face`: { face: "var(--color-critter-3)" }. */
  paint: Partial<CritterPaint>;
}

/** Checks a paint override: every role a known one, every value a colour token. Throws naming `where` otherwise. */
export function critterPaintCheck(paint: Partial<CritterPaint> | undefined, where: string): Partial<CritterPaint> {
  if (paint === undefined || paint === null) return {};
  if (typeof paint !== "object") throw new Error(`critter: ${where} is not an object of paint roles`);
  for (const [role, value] of Object.entries(paint)) {
    if (value === undefined) continue;
    if (!(CRITTER_PAINT_ROLES as readonly string[]).includes(role))
      throw new Error(`critter: ${where}.${role} is not a paint role (${CRITTER_PAINT_ROLES.join(", ")})`);
    if (typeof value !== "string" || !CRITTER_COLOUR.test(value))
      throw new Error(
        `critter: ${where}.${role} "${String(value)}" is not a colour token: use var(--color-…) or currentColor`,
      );
  }
  return paint;
}

/** A paint from a base and its overrides in order, later ones winning; an undefined role leaves the one before. */
export function critterPaint(...layers: (Partial<CritterPaint> | undefined)[]): CritterPaint {
  const out = { ...CRITTER_PAINT };
  for (const layer of layers)
    if (layer) for (const role of CRITTER_PAINT_ROLES) if (layer[role] !== undefined) out[role] = layer[role]!;
  return out;
}

/** An eye socket in the eyes joint's frame. `none` draws no socket: the pupil is the eye. */
export interface CritterEyeSocket {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  shape: "round" | "square" | "none";
}

/** Where a joint sits in a pose, relative to its rest. Arms and legs: `turn` 0 hangs down, 90 points out, 180 up, -90 across the body. */
export interface CritterJointPose {
  /** Degrees. For hands it is the elbow's bend, in the same sense as the arm's turn. */
  turn?: number;
  /** Shift in drawing units. */
  x?: number;
  y?: number;
  scale?: number;
}

/** A loop on a joint. It plays only while the status is active (`running`) and the critter is not `still`. */
export interface CritterLoop {
  part: CritterJoint;
  /** A built-in motion, or a keyframe name your own CSS defines that starts and ends at no change (lower-case letters, digits, dashes). */
  motion: CritterMotion | (string & {});
  /** Seconds per cycle, 0.2–4. Default per motion. */
  period?: number;
  /** Reach: screen px for bob, scan and type; degrees for nod, tap and swing; a ratio for talk. Default per motion. */
  amount?: number;
  /** 0–1: where in its cycle it starts, against the critter's seeded phase that all of a pose's loops share: legs at beats 0 and 0.5 alternate. */
  beat?: number;
}

/** What a critter is doing, as a body. Never a colour, and never permission to move. */
export interface CritterPose {
  /** Start from another pose and change only what is given here. */
  extends?: string;
  /** Words for it ("Thinking"), for a label you write. */
  label?: string;
  joints?: Partial<Record<CritterJoint, CritterJointPose>>;
  eyes?: CritterEyes;
  mouth?: CritterMouth;
  /** Prop ids held in each hand; "tool" is the critter's own signature tool. */
  hold?: { L?: string; R?: string };
  /** The corner mark (a kit mark id), the pose's signal at small sizes. Null for none. */
  mark?: string | null;
  /** At most three. */
  loops?: readonly CritterLoop[];
}

/** A pose resolved for a status: everything filled in. */
export interface ResolvedCritterPose {
  /** The pose drawn: the word's own, else the status's. */
  name: string;
  /** False when the word was unknown and the status's pose stands in. */
  known: boolean;
  label: string;
  joints: Record<CritterJoint, Required<CritterJointPose>>;
  eyes: CritterEyes;
  mouth: CritterMouth;
  hold: { L?: string; R?: string };
  mark: string | null;
  /** Empty unless `active`. */
  loops: readonly Required<CritterLoop>[];
  /** STATUS_META[status].active and not `still`: the only time anything loops. */
  active: boolean;
}

/** What a part draws with. Coordinates are in its joint's frame (the pivot is 0,0). */
export interface CritterPartCtx {
  /** The text the critter is seeded from: `seed`, else the name. */
  seed: string;
  traits: CritterTraits;
  kind: CritterKind;
  status: Status;
  pose: ResolvedCritterPose;
  size: CritterSize;
  /** 0 at sm (silhouette, face, lamp, mark), 1 at md, 2 at lg and xl (rivets, seams, fine detail). */
  lod: 0 | 1 | 2;
  /** Which copy of a mirrored slot (arms, legs) is drawing. Both are drawn as the right-hand copy; the left is flipped for you. */
  side: "L" | "R";
  /** One screen pixel in drawing units: the width of every contour. */
  line: number;
  /** 1.5 screen px: features and limbs drawn as strokes. */
  feature: number;
  /** A 2 px corner. */
  radius: number;
  paint: CritterPaint;
  anchors: CritterAnchors;
  /** This part's box in its joint's frame: the torso for body parts, the head for heads, the face for eyes … */
  box: CritterBox;
  /** A seeded stream for this part of this critter. Never Math.random. */
  rng: () => number;
  /** A contour: { fill, stroke: paint.line, "stroke-width": line, "stroke-linejoin": "round" }. Default fill paint.face. */
  outline(fill?: string): Record<string, string | number>;
  /** A stroke with no fill and round ends: { fill: "none", stroke, "stroke-width", "stroke-linecap", "stroke-linejoin" }. Default paint.line at `feature`. */
  stroke(color?: string, width?: number): Record<string, string | number>;
  /** The inline style for a loop inside the part (propeller, thought dots). Undefined unless active. */
  loop(
    motion: CritterMotion | (string & {}),
    options?: { period?: number; amount?: number; beat?: number },
  ): StyleMap | undefined;
  /** Eyes in the pose's expression, so any eye style does every expression. */
  eyes(sockets: readonly CritterEyeSocket[], pupil?: CritterPupil): VNode[];
  /** The pose's mouth, centred at 0,0, `width` wide. */
  mouth(width: number): VNode[];
  /** Rounds to 0.01 and throws naming `where` when not finite. */
  fix(value: number, where?: string): number;
}

/** One interchangeable piece in a slot. Pure: the same ctx always draws the same thing. */
export interface CritterPart {
  /** Unique in its slot; also the data-variant of its group. */
  id: string;
  /** Integer 0–10: relative odds among the parts a plan allows. 0 means only when pinned. Default 1. */
  weight?: number;
  /** Smallest level of detail it is drawn at. Default 0. */
  minLod?: 0 | 1 | 2;
  /** Painted behind its joint's other pieces (ears behind a head, a backpack behind a torso). */
  behind?: boolean;
  /** Quirks only: on the head or the body. Default "body". */
  on?: "head" | "body";
  /** Toppers only: grows from the head (hair, ears, fins), so it moves with the head and never on its own: a pose's topper turn and loop leave it be. */
  fixed?: boolean;
  draw: (ctx: CritterPartCtx) => VInput;
  /** Arms only: the forearm and hand, drawn about the elbow, hanging along +y. */
  hand?: (ctx: CritterPartCtx) => VInput;
}

/** A thing a hand can hold, drawn with the grip at 0,0. */
export interface CritterProp {
  draw: (ctx: CritterPartCtx) => VInput;
  /** Kept upright whatever the arm does (a page, a mug). False: it follows the forearm along +y (a hammer). Default true. */
  upright?: boolean;
  /** May be dealt as a critter's signature tool. */
  tool?: boolean;
  /** Integer odds as a signature tool. Default 1. */
  weight?: number;
}

/** A corner mark, drawn in a 10×10 box. */
export type CritterMark = (ctx: CritterPartCtx) => VInput;

/** A body plan: which kinds it suits, where its joints pivot, which parts each slot accepts. */
export interface CritterPlan {
  id: string;
  kinds: readonly CritterKind[];
  /** Integer odds among the plans of a kind. Default 1. */
  weight?: number;
  /** Where its joints pivot for a build. Pure. */
  anchors: (build: CritterBuild) => CritterAnchors;
  /** Part ids each slot accepts; omitted means every part in the slot. Unknown ids are ignored (lint reports them). */
  slots: Partial<Record<CritterSlot, readonly string[]>>;
}

/** What a genome is given. */
export interface CritterGenomeTools {
  seed: string;
  kind: CritterKind;
  kit: CritterKit;
  /** Traits pinned by the caller; the core applies them again after your genome runs. */
  pins: Partial<CritterTraits>;
  /** A stable weighted pick for one slot: adding an option moves only the critters that now prefer it. */
  pick<T extends { id: string; weight?: number }>(slot: string, options: readonly T[]): T;
  /** A seeded stream for one trait of this critter. */
  rng(trait: string): () => number;
  /** The built-in deal, optionally for another kind or with more pins: wrap it rather than rewrite it. */
  roll(over?: { kind?: CritterKind; pins?: Partial<CritterTraits> }): CritterTraits;
}
/** Turns a seed into traits. Must be pure: no Math.random, no Date. */
export type CritterGenome = (tools: CritterGenomeTools) => CritterTraits;

/** A whole critter design. CRITTER_KIT is one; extendCritterKit makes yours. Define it once at module level. */
export interface CritterKit {
  plans: readonly CritterPlan[];
  parts: Record<CritterSlot, readonly CritterPart[]>;
  props: Readonly<Record<string, CritterProp>>;
  marks: Readonly<Record<string, CritterMark>>;
  poses: Readonly<Record<string, CritterPose>>;
  /** Other words for poses, normalised (lower case, dashes): "execute" → "execute", "agent" → "delegate". */
  aliases: Readonly<Record<string, string>>;
  /** The pose each status takes when none is given or the word is unknown. */
  statusPoses: Readonly<Record<Status, string>>;
  /** What a status does to any pose's face, so status reads in shape too. */
  statusFace: (status: Status, kind: CritterKind) => { eyes?: CritterEyes; mouth?: CritterMouth };
  /** Your own generator. Default: the built-in deal. */
  genome?: CritterGenome;
  /** Identity colours a name is dealt from. Empty: every critter in the theme's own paint. */
  tints?: readonly CritterTint[];
  /** The kit's own paint, over the theme's critter tokens and under a tint. */
  paint?: Partial<CritterPaint>;
}

/** Changes to a kit. Entries with an id already there replace it; `remove` drops ids. */
export interface CritterKitPatch {
  plans?: readonly CritterPlan[];
  parts?: Partial<Record<CritterSlot, readonly CritterPart[]>>;
  props?: Readonly<Record<string, CritterProp>>;
  marks?: Readonly<Record<string, CritterMark>>;
  poses?: Readonly<Record<string, CritterPose>>;
  aliases?: Readonly<Record<string, string>>;
  statusPoses?: Partial<Record<Status, string>>;
  statusFace?: CritterKit["statusFace"];
  genome?: CritterGenome;
  tints?: readonly CritterTint[];
  /** Merged over the base kit's paint, role by role. */
  paint?: Partial<CritterPaint>;
  remove?: Partial<
    Record<CritterSlot | "plans" | "props" | "marks" | "poses" | "aliases" | "tints", readonly string[]>
  >;
}

/** Rounds to 0.01; throws `critter: <where> is not a finite number` otherwise. */
export function critterFix(value: number, where?: string): number {
  if (typeof value !== "number" || !Number.isFinite(value))
    throw new Error(`critter: ${where ?? "a value"} is not a finite number`);
  const r = Math.round(value * 100) / 100;
  return r === 0 ? 0 : r; // never -0
}

/** FNV-1a of a string: the hash identityPlate seeds from. "" hashes like any other string. */
export function critterHash(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return hash >>> 0;
}

/** A seeded stream of numbers in [0, 1) (mulberry32). The same seed always gives the same stream. */
export function critterRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The keyframe each built-in motion plays (defined in kitbash.css), with its default period, reach, unit and easing. */
export const CRITTER_MOTION: Readonly<
  Record<CritterMotion, { keyframes: string; period: number; amount: number; unit: "deg" | "px" | ""; ease: string }>
> = {
  bob: { keyframes: "critter-bob", period: 1.6, amount: 1, unit: "px", ease: "ease-in-out" },
  nod: { keyframes: "critter-nod", period: 2.4, amount: 5, unit: "deg", ease: "ease-in-out" },
  tap: { keyframes: "critter-tap", period: 0.5, amount: 14, unit: "deg", ease: "ease-in-out" },
  swing: { keyframes: "critter-swing", period: 1.2, amount: 10, unit: "deg", ease: "ease-in-out" },
  scan: { keyframes: "critter-scan", period: 1.6, amount: 1, unit: "px", ease: "ease-in-out" },
  spin: { keyframes: "critter-spin", period: 2, amount: 0, unit: "", ease: "linear" },
  talk: { keyframes: "critter-talk", period: 0.32, amount: 0.4, unit: "", ease: "ease-in-out" },
  type: { keyframes: "critter-type", period: 0.36, amount: 1, unit: "px", ease: "ease-in-out" },
  beat: { keyframes: "critter-beat", period: 1.2, amount: 0, unit: "", ease: "ease-in-out" },
};

/** What a motion name plays: a built-in, or a custom keyframe name your CSS defines (period 1, no reach). */
export function critterMotionSpec(motion: string): (typeof CRITTER_MOTION)[CritterMotion] {
  return (
    (Object.hasOwn(CRITTER_MOTION, motion) ? CRITTER_MOTION[motion as CritterMotion] : undefined) ?? {
      keyframes: motion,
      period: 1,
      amount: 0,
      unit: "",
      ease: "ease-in-out",
    }
  );
}

/** A custom motion name is a keyframe name your own CSS defines: lower-case letters, digits and dashes. */
export const CRITTER_KEYFRAME_NAME = /^[a-z][a-z0-9-]*$/;

/** Styles a loop hands out, so lint can tell a loop from an animation a part wrote itself. */
const LOOP_STYLES = new WeakSet<object>();

/** Whether a style object came from a critter loop (a pose's or `ctx.loop`), not written by hand. */
export function isCritterLoopStyle(style: object | undefined): boolean {
  return !!style && LOOP_STYLES.has(style);
}

/**
 * The one gate for motion: the inline style of a loop, or undefined unless `active`. The phase is hashed from `seed`
 * and `key`, so each critter's phase is its own and the same critter always has the same phase; loops that share a
 * key (a pose's joints, a part's dots) share it, and their `beat` places them against each other. `unit` is one
 * screen pixel in drawing units.
 */
export function critterLoopStyle(
  loop: { motion: string; period?: number; amount?: number; beat?: number },
  key: string,
  seed: string,
  unit: number,
  active: boolean,
): StyleMap | undefined {
  if (!active) return undefined;
  const m = critterMotionSpec(loop.motion);
  const period = critterFix(Math.min(4, Math.max(0.2, loop.period ?? m.period)), "loop period");
  const amount = critterFix(loop.amount ?? m.amount, "loop amount");
  const reach = m.unit === "px" ? `${critterFix(amount * unit)}px` : m.unit === "deg" ? `${amount}deg` : `${amount}`;
  const phase = ((critterHash(`${seed}\u0000${key}`) % 1000) / 1000 + (loop.beat ?? 0)) % 1;
  const delay = critterFix(-(phase * period), "loop delay");
  const style: StyleMap = { "--cr-a": reach, animation: `${m.keyframes} ${period}s ${m.ease} ${delay}s infinite` };
  LOOP_STYLES.add(style);
  return style;
}

/** What critterCtx needs to hand a part its context. */
export interface CritterCtxInit {
  seed: string;
  traits: CritterTraits;
  kind: CritterKind;
  status: Status;
  pose: ResolvedCritterPose;
  size: CritterSize;
  lod: 0 | 1 | 2;
  /** One screen pixel in drawing units. */
  line: number;
  anchors: CritterAnchors;
  box: CritterBox;
  /** Default "R". */
  side?: "L" | "R";
  /** Names the part's seeded stream and its loops' phase: "part:<slot>:<id>", "prop:<id>", "mark:<id>". */
  stream: string;
  /** Default CRITTER_PAINT. */
  paint?: CritterPaint;
}

/** Internal, exported for lint and for tests: the context a part draws with. */
export function critterCtx(init: CritterCtxInit): CritterPartCtx {
  const fix = critterFix;
  // to a thousandth, so a contour is one screen pixel within 0.01 at every size
  const line = Math.round(fix(init.line * 1000, "line")) / 1000;
  const feature = fix(init.line * 1.5, "feature");
  const radius = fix(init.line * 2, "radius");
  const paint = init.paint ?? CRITTER_PAINT;
  const pose = init.pose;
  const lod = init.lod;
  const outline = (fill: string = paint.face) => ({
    fill,
    stroke: paint.line,
    "stroke-width": line,
    "stroke-linejoin": "round",
  });
  const stroke = (color: string = paint.line, width: number = feature) => ({
    fill: "none",
    stroke: color,
    "stroke-width": fix(width, "stroke width"),
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  });

  function pupilAt(kind: CritterPupil, x: number, y: number, p: number, s: CritterEyeSocket, glint: boolean): VNode[] {
    switch (kind) {
      case "bar":
        return [
          h("rect", {
            x: fix(x - s.rx * 0.6, "eye x"),
            y: fix(y - s.ry * 0.25, "eye y"),
            width: fix(s.rx * 1.2, "eye width"),
            height: fix(Math.max(s.ry * 0.5, line), "eye height"),
            rx: fix(Math.min(s.ry * 0.2, radius / 2)),
            fill: paint.line,
          }),
        ];
      case "ring":
        return [
          h("circle", { cx: fix(x), cy: fix(y), r: fix(p * 0.6, "eye r"), ...stroke(paint.line, feature) }),
          lod >= 1 && h("circle", { cx: fix(x), cy: fix(y), r: fix(Math.max(p * 0.2, line * 0.6)), fill: paint.line }),
        ].filter((n): n is VNode => !!n);
      case "pixel": {
        const m = Math.min(s.rx, s.ry);
        if (lod === 0) {
          const side = fix(m * 0.9, "eye pixel");
          return [
            h("rect", { x: fix(x - side / 2), y: fix(y - side / 2), width: side, height: side, fill: paint.line }),
          ];
        }
        const side = fix(m * 0.45, "eye pixel");
        const gap = fix(m * 0.1);
        const out: VNode[] = [];
        for (const dx of [-1, 1])
          for (const dy of [-1, 1])
            out.push(
              h("rect", {
                x: fix(x + (dx < 0 ? -side - gap / 2 : gap / 2)),
                y: fix(y + (dy < 0 ? -side - gap / 2 : gap / 2)),
                width: side,
                height: side,
                fill: paint.line,
              }),
            );
        return out;
      }
      default:
        return [
          h("circle", { cx: fix(x, "eye x"), cy: fix(y, "eye y"), r: fix(p, "eye r"), fill: paint.line }),
          glint &&
            h("circle", {
              cx: fix(x - p * 0.35),
              cy: fix(y - p * 0.35),
              r: fix(p * 0.32),
              fill: paint.eye,
            }),
        ].filter((n): n is VNode => !!n);
    }
  }

  function eyes(sockets: readonly CritterEyeSocket[], pupil: CritterPupil = "dot"): VNode[] {
    const expr = pose.eyes;
    const out: VNode[] = [];
    for (const given of sockets) {
      const s = { ...given };
      const { cx, cy } = s;
      const none = s.shape === "none";
      if (expr === "wide" && !none) {
        s.rx *= 1.2;
        s.ry *= 1.2;
      }
      const m = Math.min(s.rx, s.ry);
      // a bare dot made wide grows a socket round it: an eye that has seen something
      if (expr === "wide" && none)
        out.push(h("circle", { cx: fix(cx), cy: fix(cy), r: fix(m * 1.3, "eye socket"), ...outline(paint.eye) }));
      else if (!none)
        out.push(
          s.shape === "square"
            ? h("rect", {
                x: fix(cx - s.rx, "eye x"),
                y: fix(cy - s.ry, "eye y"),
                width: fix(s.rx * 2, "eye width"),
                height: fix(s.ry * 2, "eye height"),
                rx: fix(Math.min(radius, m * 0.6)),
                ...outline(paint.eye),
              })
            : h("ellipse", {
                cx: fix(cx),
                cy: fix(cy),
                rx: fix(s.rx, "eye rx"),
                ry: fix(s.ry, "eye ry"),
                ...outline(paint.eye),
              }),
        );
      let p = none ? m : m * 0.55;
      if (expr === "wide") p = none ? m * 0.5 : p * 0.6;
      const glint = lod === 2 && pupil === "dot" && p >= 1.2 && expr !== "wide";
      const ex = s.rx;
      const ey = s.ry;
      const curve = (d: string) => h("path", { d, ...stroke(paint.line, feature) });
      switch (expr) {
        case "up":
          out.push(...pupilAt(pupil, cx, cy - (none ? 0 : 0.35 * ey), p, s, glint));
          break;
        case "down":
          out.push(...pupilAt(pupil, cx, cy + (none ? 0.2 * ey : 0.35 * ey), p, s, glint));
          break;
        case "side":
          out.push(...pupilAt(pupil, cx + (none ? 0.2 * ex : 0.35 * ex), cy, p, s, glint));
          break;
        case "half": {
          const r = fix(p, "eye r");
          out.push(
            h("path", { d: `M${fix(cx - r)} ${fix(cy)}A${r} ${r} 0 0 0 ${fix(cx + r)} ${fix(cy)}Z`, fill: paint.line }),
            h("path", {
              d: `M${fix(cx - r - line)} ${fix(cy)}H${fix(cx + r + line)}`,
              ...stroke(paint.line, line),
            }),
          );
          break;
        }
        case "closed":
          out.push(curve(`M${fix(cx - ex)} ${fix(cy)}Q${fix(cx)} ${fix(cy + 0.7 * ey)} ${fix(cx + ex)} ${fix(cy)}`));
          break;
        case "happy":
          out.push(
            curve(
              `M${fix(cx - ex)} ${fix(cy + 0.3 * ey)}Q${fix(cx)} ${fix(cy - 0.9 * ey)} ${fix(cx + ex)} ${fix(cy + 0.3 * ey)}`,
            ),
          );
          break;
        case "squint":
          out.push(curve(`M${fix(cx - ex)} ${fix(cy)}Q${fix(cx)} ${fix(cy - 0.3 * ey)} ${fix(cx + ex)} ${fix(cy)}`));
          break;
        case "cross": {
          const ax = fix(0.7 * ex);
          const ay = fix(0.7 * ey);
          out.push(
            curve(
              `M${fix(cx - ax)} ${fix(cy - ay)}L${fix(cx + ax)} ${fix(cy + ay)}M${fix(cx + ax)} ${fix(cy - ay)}L${fix(cx - ax)} ${fix(cy + ay)}`,
            ),
          );
          break;
        }
        default:
          out.push(...pupilAt(pupil, cx, cy, p, s, glint));
      }
    }
    return out;
  }

  function mouth(width: number): VNode[] {
    const w = fix(width, "mouth width");
    const hw = fix(w / 2);
    const st = stroke(paint.line, feature);
    switch (pose.mouth) {
      case "none":
        return [];
      case "smile":
        return [h("path", { d: `M${-hw} ${fix(-0.08 * w)}Q0 ${fix(0.5 * w)} ${hw} ${fix(-0.08 * w)}`, ...st })];
      case "frown":
        return [h("path", { d: `M${-hw} ${fix(0.2 * w)}Q0 ${fix(-0.4 * w)} ${hw} ${fix(0.2 * w)}`, ...st })];
      case "open":
        return [h("ellipse", { cx: 0, cy: fix(0.05 * w), rx: fix(0.25 * w), ry: fix(0.18 * w), fill: paint.line })];
      case "o":
        return [
          h("circle", {
            cx: 0,
            cy: 0,
            r: fix(Math.max(0.18 * w, line)),
            ...outline(paint.eye),
            "stroke-width": feature,
          }),
        ];
      case "grit": {
        const gh = fix(Math.max(1.6, line * 2.4));
        return [
          h("rect", {
            x: -hw,
            y: fix(-gh / 2),
            width: w,
            height: gh,
            rx: fix(Math.min(radius / 2, gh / 3)),
            ...outline(paint.eye),
          }),
          h("path", {
            d: `M${fix(-hw + line)} 0H${fix(hw - line)}`,
            stroke: paint.line,
            "stroke-width": fix(line * 0.75),
          }),
          w >= 4 &&
            h("path", {
              d: `M${fix(-w / 6)} ${fix(-gh / 2)}V${fix(gh / 2)}M${fix(w / 6)} ${fix(-gh / 2)}V${fix(gh / 2)}`,
              stroke: paint.line,
              "stroke-width": fix(line * 0.75),
            }),
        ].filter((n): n is VNode => !!n);
      }
      default:
        return [h("path", { d: `M${-hw} 0H${hw}`, ...st })];
    }
  }

  return {
    seed: init.seed,
    traits: init.traits,
    kind: init.kind,
    status: init.status,
    pose,
    size: init.size,
    lod,
    side: init.side ?? "R",
    line,
    feature,
    radius,
    paint,
    anchors: init.anchors,
    box: init.box,
    rng: critterRng(critterHash(`${init.seed}\u0000${init.stream}`)),
    outline,
    stroke,
    loop: (motion, options) =>
      critterLoopStyle({ motion, ...options }, init.stream, init.seed, line, pose.active && lod >= 1),
    eyes,
    mouth,
    fix,
  };
}

const byId = <T extends { id: string }>(
  base: readonly T[],
  add: readonly T[] | undefined,
  drop: readonly string[] = [],
) => {
  const out = base.filter((x) => !drop.includes(x.id)).slice();
  for (const item of add ?? []) {
    const at = out.findIndex((x) => x.id === item.id);
    if (at >= 0) out[at] = item;
    else out.push(item);
  }
  return out;
};
const byKey = <T>(
  base: Readonly<Record<string, T>>,
  add: Readonly<Record<string, T>> | undefined,
  drop: readonly string[] = [],
) => {
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(base)) if (!drop.includes(k)) out[k] = v;
  return Object.assign(out, add ?? {});
};

/** A new kit from a base and a patch; the base is untouched. Throws naming the slot when a plan's slot list names no part at all. */
export function extendCritterKit(base: CritterKit, patch: CritterKitPatch): CritterKit {
  const remove = patch.remove ?? {};
  const parts = {} as Record<CritterSlot, readonly CritterPart[]>;
  for (const slot of CRITTER_SLOTS) parts[slot] = byId(base.parts[slot] ?? [], patch.parts?.[slot], remove[slot]);
  const kit: CritterKit = {
    plans: byId(base.plans, patch.plans, remove.plans),
    parts,
    props: byKey(base.props, patch.props, remove.props),
    marks: byKey(base.marks, patch.marks, remove.marks),
    poses: byKey(base.poses, patch.poses, remove.poses),
    aliases: byKey(base.aliases, patch.aliases, remove.aliases),
    statusPoses: { ...base.statusPoses, ...patch.statusPoses },
    statusFace: patch.statusFace ?? base.statusFace,
    genome: patch.genome ?? base.genome,
    tints: byId(base.tints ?? [], patch.tints, remove.tints),
    paint: {
      ...critterPaintCheck(base.paint, "kit paint"),
      ...critterPaintCheck(patch.paint, "kit paint"),
    },
  };
  for (const t of kit.tints ?? []) critterPaintCheck(t.paint, `tint "${t.id}" paint`);
  for (const plan of kit.plans)
    for (const [slot, ids] of Object.entries(plan.slots) as [CritterSlot, readonly string[]][]) {
      if (!ids) continue;
      if (!kit.parts[slot]?.some((p) => ids.includes(p.id)))
        throw new Error(`critter: plan "${plan.id}" ${slot} names no ${slot} part in the kit`);
    }
  return kit;
}
