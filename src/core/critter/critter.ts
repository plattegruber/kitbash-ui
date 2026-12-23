// critter(): a worker drawn from its name and posed by what it is doing. Every joint is three nested layers: the rig
// (an SVG transform attribute, never animated), the pose (a CSS transform that glides for 200 ms) and the loop (a CSS
// animation that plays only while the status is active). Tone reaches the drawing in one place: the chest lamp.
import { cn } from "../cn";
import { STATUS_META, TONE_TEXT, type Status } from "../status";
import { statusGlyph } from "../ui/status-lamp";
import { h, type VChild, type VInput, type VNode } from "../vnode";
import { CRITTER_KIT } from "./critter-default";
import { critterTraits } from "./critter-genome";
import { critterCtx } from "./critter-internal";
import {
  critterPaint,
  critterPaintCheck,
  type CritterPaint,
  CRITTER_PX,
  critterFix,
  critterLoopStyle,
  type CritterAnchors,
  type CritterBox,
  type CritterCrop,
  type CritterJoint,
  type CritterKind,
  type CritterKit,
  type CritterPart,
  type CritterPartCtx,
  type CritterPoint,
  type CritterPose,
  type CritterSize,
  type CritterSlot,
  type CritterTraits,
  type ResolvedCritterPose,
} from "./critter-kit";
import { critterPose } from "./critter-poses";

export interface CritterProps {
  /** Seeds the critter: the same name always draws the same one. */
  name: string;
  /** Owns the colour of its chest lamp, the lamp's shape, a face override, and whether anything moves: only `running` loops. Default `idle`. */
  status?: Status;
  /** What it is doing, in your own word ("thinking", "triage", a tool kind) or a pose written inline. Shape only, never colour; an unknown word takes the status's pose. */
  pose?: string | CritterPose;
  /** `sm` 24 px, `md` 32 px (an identity plate's place), `lg` 48 px, `xl` 96 px. Default `md`. */
  size?: CritterSize;
  /** `bust` (head and shoulders) or `full`. Default `bust` at sm and md, `full` at lg and xl. */
  crop?: CritterCrop;
  /** `agent` (default), `human` or `runner`: which body plans it is drawn from. */
  kind?: CritterKind;
  /** Seed from this instead of the name, so a renamed worker keeps its look. */
  seed?: string;
  /** Pin traits ({ plan: "pod", topper: "dish" }); the rest still come from the seed. */
  traits?: Partial<CritterTraits>;
  /** Your catalogue, poses and generator, from extendCritterKit. Default CRITTER_KIT. */
  kit?: CritterKit;
  /** The pose without its loops: a crowd, a thumbnail, print. */
  still?: boolean;
  /**
   * Colours over the theme's, the kit's and the tint's, role by role: `{ face: "var(--color-series-3)" }`. Tokens
   * only (`var(--color-…)` or `currentColor`). Props and the corner mark keep the untinted face.
   */
  paint?: Partial<CritterPaint>;
  /** `plate` stands it in an identity plate's frame (paper, 1px ink border, 2px corner). Default `none`. */
  frame?: "none" | "plate";
  /** Standalone: an image with these words ("planner-01, Running, thinking"). Omit beside a visible name: it is then decoration. */
  label?: string;
  class?: string;
}

const SIZE_CLASS: Record<CritterSize, string> = { sm: "size-6", md: "size-8", lg: "size-12", xl: "size-24" };
const PLATE_CLASS: Record<CritterSize, string> = {
  sm: "rounded-xs border border-edge bg-paper p-px",
  md: "rounded-xs border border-edge bg-paper p-0.5",
  lg: "rounded-xs border border-edge bg-paper p-0.5",
  xl: "rounded-xs border border-edge bg-paper p-0.5",
};
/** The pose layer's glide: a pose or status change is feedback, 200 ms. */
const POSE_CLASS = "transition-transform duration-200 ease-snap";
const LAMP_PX: Record<CritterSize, number> = { sm: 5, md: 6, lg: 7, xl: 11 };
const TAG_PX: Record<CritterSize, number> = { sm: 9, md: 11, lg: 12, xl: 18 };
const LOD: Record<CritterSize, 0 | 1 | 2> = { sm: 0, md: 1, lg: 2, xl: 2 };
const JOINT_PART: Record<CritterJoint, string> = {
  body: "body",
  head: "head",
  eyes: "eyes",
  mouth: "mouth",
  topper: "topper",
  armL: "arm-l",
  armR: "arm-r",
  handL: "hand-l",
  handR: "hand-r",
  legL: "leg-l",
  legR: "leg-r",
  mark: "mark",
};
/** Limbs turn the other way, so `turn` 90 points out on both sides once the left copy is mirrored. */
const LIMB = new Set<CritterJoint>(["armL", "armR", "handL", "handR", "legL", "legR"]);
const SLOT_PART: Record<CritterSlot, string> = {
  body: "torso",
  head: "head",
  eyes: "eyes",
  mouth: "mouth",
  topper: "topper",
  arms: "arms",
  legs: "legs",
  gear: "gear",
  livery: "livery",
  quirk: "quirk",
};

/** Throws naming `where` when any attribute or style value of the tree is not a finite number. */
function assertFinite(children: readonly VChild[], where: string) {
  for (const child of children) {
    if (typeof child === "string") continue;
    for (const v of Object.values(child.attrs))
      if (typeof v === "number" ? !Number.isFinite(v) : /NaN|Infinity/.test(v))
        throw new Error(`critter: ${where} drew a non-finite number`);
    for (const v of Object.values(child.style ?? {}))
      if (v !== undefined && (typeof v === "number" ? !Number.isFinite(v) : /NaN|Infinity/.test(v)))
        throw new Error(`critter: ${where} drew a non-finite number`);
    assertFinite(child.children, where);
  }
}

/** Runs a draw function and returns what it drew, or throws naming the piece. */
function drawn(fn: (ctx: CritterPartCtx) => VInput, ctx: CritterPartCtx, where: string): VChild[] {
  let out: VNode;
  try {
    out = h("g", null, fn(ctx));
  } catch (err) {
    const msg = err instanceof Error ? err.message.replace(/^critter: /, "") : String(err);
    throw new Error(`critter: ${where} failed: ${msg}`);
  }
  assertFinite(out.children, where);
  return out.children;
}

const point = (p: CritterPoint, where: string): CritterPoint => [critterFix(p[0], where), critterFix(p[1], where)];
const box = (b: CritterBox, where: string): CritterBox => ({
  x: critterFix(b.x, where),
  y: critterFix(b.y, where),
  w: critterFix(b.w, where),
  h: critterFix(b.h, where),
});

/** A plan's anchors with every number checked and rounded, and the eye and mouth pivots filled in. */
function fixAnchors(a: CritterAnchors, plan: string): Required<CritterAnchors> {
  const w = (k: string) => `plan "${plan}" anchors.${k}`;
  const face = box(a.face, w("face"));
  return {
    ground: critterFix(a.ground, w("ground")),
    hip: point(a.hip, w("hip")),
    neck: point(a.neck, w("neck")),
    crown: point(a.crown, w("crown")),
    shoulderL: point(a.shoulderL, w("shoulderL")),
    shoulderR: point(a.shoulderR, w("shoulderR")),
    hipL: point(a.hipL, w("hipL")),
    hipR: point(a.hipR, w("hipR")),
    arm: [critterFix(a.arm[0], w("arm")), critterFix(a.arm[1], w("arm"))],
    leg: critterFix(a.leg, w("leg")),
    torso: box(a.torso, w("torso")),
    head: box(a.head, w("head")),
    face,
    chest: box(a.chest, w("chest")),
    eyes: a.eyes ? point(a.eyes, w("eyes")) : point([face.x + face.w / 2, face.y + face.h * 0.42], w("eyes")),
    mouth: a.mouth ? point(a.mouth, w("mouth")) : point([face.x + face.w / 2, face.y + face.h - 1.4], w("mouth")),
  };
}

// every loop of a pose shares one seeded phase, so a loop's `beat` places it against the others (legs alternate)
const POSE_LOOPS = "pose";

const rel = (b: CritterBox, p: CritterPoint): CritterBox => ({
  x: critterFix(b.x - p[0]),
  y: critterFix(b.y - p[1]),
  w: b.w,
  h: b.h,
});
const sub = (a: CritterPoint, b: CritterPoint): CritterPoint => [critterFix(a[0] - b[0]), critterFix(a[1] - b[1])];

/** A worker drawn from its name and posed by what it is doing. Only `running` moves; every pose reads still. Decoration unless given a `label`: show the name and a status lamp too. */
export function critter(props: CritterProps): VNode {
  const kit = props.kit ?? CRITTER_KIT;
  const status: Status = props.status && Object.hasOwn(STATUS_META, props.status) ? props.status : "idle";
  const size: CritterSize = props.size && Object.hasOwn(CRITTER_PX, props.size) ? props.size : "md";
  const kind: CritterKind = props.kind === "human" || props.kind === "runner" ? props.kind : "agent";
  const frame = props.frame === "plate" ? "plate" : "none";
  const crop: CritterCrop =
    props.crop === "bust" || props.crop === "full" ? props.crop : size === "sm" || size === "md" ? "bust" : "full";
  const seed = String(props.seed ?? props.name ?? "");
  const traits = critterTraits(props.name ?? "", { kind, kit, seed: props.seed, traits: props.traits });
  const plan = kit.plans.find((p) => p.id === traits.plan);
  if (!plan) throw new Error(`critter: no plan "${traits.plan}" in the kit`);
  const anchors = fixAnchors(plan.anchors(traits.build), plan.id);
  const pose: ResolvedCritterPose = critterPose(props.pose, status, { kit, kind, still: props.still });

  const px = CRITTER_PX[size];
  const inner = px - (frame === "plate" ? (size === "sm" ? 4 : 6) : 0);
  // the bust starts 8.5 above the crown: room for the tallest topper (a dish, feelers) under the tag
  const view: CritterBox =
    crop === "full"
      ? { x: 0, y: 0, w: 48, h: 48 }
      : { x: 8, y: Math.min(16, Math.max(0, Math.round(anchors.crown[1] - 8.5))), w: 32, h: 32 };
  // one screen pixel, to a thousandth: a contour is 1 px within 0.01 at every size
  const u = Math.round((view.w / inner) * 1000) / 1000;
  const lod = LOD[size];
  // the body: the theme, the kit, its tint, then this critter's own; held things and the tag keep the kit's face
  const tint = traits.tint ? kit.tints?.find((t) => t.id === traits.tint) : undefined;
  const own = critterPaintCheck(props.paint, "paint");
  const paint = critterPaint(kit.paint, tint?.paint, own);
  const thingPaint: CritterPaint = { ...paint, face: own.face ?? critterPaint(kit.paint).face };
  const base = { seed, traits, kind, status, pose, size, lod, line: u, anchors, paint };

  const partOf = (slot: CritterSlot): CritterPart | undefined => {
    const part = kit.parts[slot].find((p) => p.id === traits[slot]);
    return part && (part.minLod ?? 0) <= lod ? part : undefined;
  };
  const piece = (
    slot: CritterSlot,
    part: CritterPart | undefined,
    frameBox: CritterBox,
    opts: { side?: "L" | "R"; hand?: boolean; key?: string } = {},
  ): VNode | false => {
    if (!part) return false;
    const fn = opts.hand ? part.hand : part.draw;
    if (!fn) return false;
    const ctx = critterCtx({ ...base, box: frameBox, side: opts.side, stream: `part:${slot}:${part.id}` });
    return h(
      "g",
      {
        key: opts.key ?? `part:${slot}:${part.id}${opts.hand ? ":hand" : ""}`,
        "data-part": SLOT_PART[slot],
        "data-variant": part.id,
      },
      drawn(fn, ctx, `part ${slot}/${part.id}`),
    );
  };

  // a topper that grows from the head keeps still on it: the pose layer stays, at rest, so its key survives
  const fixedJoint = (joint: CritterJoint) => joint === "topper" && partOf("topper")?.fixed === true;
  const REST = { turn: 0, x: 0, y: 0, scale: 1 };
  const rig = (joint: CritterJoint, at: CritterPoint, children: VInput, mirror = false): VNode => {
    const fixed = fixedJoint(joint);
    const p = fixed ? REST : pose.joints[joint];
    const r = LIMB.has(joint) ? -p.turn : p.turn;
    const loop = fixed ? undefined : pose.loops.find((l) => l.part === joint);
    return h(
      "g",
      {
        key: joint,
        "data-part": JOINT_PART[joint],
        transform: `translate(${at[0]} ${at[1]})${mirror ? " scale(-1 1)" : ""}`,
      },
      h(
        "g",
        {
          key: `${joint}:pose`,
          class: POSE_CLASS,
          style: { transform: `translate(${p.x}px, ${p.y}px) rotate(${critterFix(r)}deg) scale(${p.scale})` },
        },
        h(
          "g",
          { key: `${joint}:loop`, style: loop && critterLoopStyle(loop, POSE_LOOPS, seed, u, pose.active) },
          children,
        ),
      ),
    );
  };

  // a held prop: at the hand, upright or along the forearm, from md up
  const held = (hand: "L" | "R"): VNode | false => {
    const id0 = pose.hold[hand];
    if (!id0 || lod < 1) return false;
    const id = id0 === "tool" ? traits.tool : id0;
    const prop = Object.hasOwn(kit.props, id) ? kit.props[id] : undefined;
    if (!prop) return false;
    const ctx = critterCtx({
      ...base,
      paint: thingPaint,
      box: { x: -3, y: -3, w: 6, h: 6 },
      side: hand,
      stream: `prop:${id}`,
    });
    const art = drawn(prop.draw, ctx, `prop ${id}`);
    const arm = pose.joints[hand === "L" ? "armL" : "armR"].turn;
    const bend = pose.joints[hand === "L" ? "handL" : "handR"].turn;
    return h(
      "g",
      { key: `prop:${id}`, "data-part": "prop", transform: `translate(0 ${anchors.arm[1]})` },
      prop.upright === false
        ? art
        : h(
            "g",
            {
              key: `prop:${id}:pose`,
              class: POSE_CLASS,
              style: { transform: `rotate(${critterFix(arm + bend)}deg)` },
            },
            art,
          ),
    );
  };

  const armsPart = partOf("arms");
  const arm = (side: "L" | "R") => {
    const shoulder = side === "L" ? anchors.shoulderL : anchors.shoulderR;
    const upper = { x: -1.5, y: 0, w: 3, h: anchors.arm[0] };
    const fore = { x: -1.5, y: 0, w: 3, h: anchors.arm[1] };
    const hand = side === "L" ? "handL" : "handR";
    const drawnArm = piece("arms", armsPart, upper, { side });
    const forearm = piece("arms", armsPart, fore, { side, hand: true });
    // a side the arms part leaves empty (a cart's one crane) has no hand to hold anything
    const armless = !(drawnArm && drawnArm.children.length) && !(forearm && forearm.children.length);
    return rig(
      side === "L" ? "armL" : "armR",
      sub(shoulder, anchors.hip),
      [drawnArm, rig(hand, [0, anchors.arm[0]], [forearm, !armless && held(side)])],
      side === "L",
    );
  };
  const leg = (side: "L" | "R") =>
    rig(
      side === "L" ? "legL" : "legR",
      side === "L" ? anchors.hipL : anchors.hipR,
      piece("legs", partOf("legs"), { x: -2, y: -2, w: 4, h: anchors.leg + 2 }, { side }),
      side === "L",
    );

  const torsoBox = rel(anchors.torso, anchors.hip);
  const headBox = rel(anchors.head, anchors.neck);
  const gear = partOf("gear");
  const quirk = partOf("quirk");
  const topper = partOf("topper");
  const livery = partOf("livery");
  const quirkOnHead = quirk?.on === "head";

  // the chest panel, grown round its centre to hold the lamp
  const lamp = critterFix(LAMP_PX[size] * u);
  const c = rel(anchors.chest, anchors.hip);
  const cw = critterFix(Math.max(c.w, lamp + 2 * u));
  const ch = critterFix(Math.max(c.h, lamp + 2 * u));
  const ccx = c.x + c.w / 2;
  const ccy = c.y + c.h / 2;
  const radius = critterFix(2 * u);
  const chest = h(
    "g",
    { key: "chest", "data-part": "chest" },
    h("rect", {
      x: critterFix(ccx - cw / 2),
      y: critterFix(ccy - ch / 2),
      width: cw,
      height: ch,
      rx: radius,
      fill: paint.shade,
      stroke: paint.line,
      "stroke-width": u,
      "stroke-linejoin": "round",
    }),
    h(
      "g",
      { key: `lamp:${status}`, "data-part": "lamp" },
      h(
        "svg",
        {
          x: critterFix(ccx - lamp / 2),
          y: critterFix(ccy - lamp / 2),
          width: lamp,
          height: lamp,
          viewBox: "0 0 12 12",
          class: TONE_TEXT[STATUS_META[status].tone],
        },
        statusGlyph(status),
      ),
    ),
  );

  const topperRig = rig(
    "topper",
    sub(anchors.crown, anchors.neck),
    piece("topper", topper, rel(anchors.head, anchors.crown)),
  );
  const head = rig("head", sub(anchors.neck, anchors.hip), [
    topper?.behind && topperRig,
    piece("head", partOf("head"), headBox),
    quirkOnHead && piece("quirk", quirk, headBox),
    rig("eyes", sub(anchors.eyes, anchors.neck), [
      h(
        "g",
        { key: `part:eyes:${traits.eyes}:${pose.eyes}`, "data-part": "eyes", "data-variant": traits.eyes },
        (piece("eyes", partOf("eyes"), rel(anchors.face, anchors.eyes)) || h("g")).children,
      ),
    ]),
    rig("mouth", sub(anchors.mouth, anchors.neck), [
      h(
        "g",
        { key: `part:mouth:${traits.mouth}:${pose.mouth}`, "data-part": "mouth", "data-variant": traits.mouth },
        (piece("mouth", partOf("mouth"), rel(anchors.face, anchors.mouth)) || h("g")).children,
      ),
    ]),
    !topper?.behind && topperRig,
  ]);

  const body = rig("body", anchors.hip, [
    gear?.behind && piece("gear", gear, torsoBox),
    piece("body", partOf("body"), torsoBox),
    livery &&
      h(
        "g",
        { key: "livery", "data-part": "livery", "data-variant": livery.id },
        (piece("livery", livery, torsoBox) || h("g")).children,
      ),
    !gear?.behind && piece("gear", gear, torsoBox),
    !quirkOnHead && piece("quirk", quirk, torsoBox),
    chest,
    // the left arm in front of the torso and behind the head: what its hand holds at the chest stays in sight
    arm("L"),
    head,
    arm("R"),
  ]);

  // the corner mark: a tag that carries the pose at every size; only its glyph loops
  const markId = pose.mark !== null && Object.hasOwn(kit.marks, pose.mark) ? pose.mark : null;
  const tag = critterFix(TAG_PX[size] * u);
  const scale = (tag - 2 * u) / 10;
  const markLoop = pose.loops.find((l) => l.part === "mark");
  const glyph =
    markId &&
    h(
      "g",
      { key: `glyph:${markId}`, "data-part": "glyph", transform: "translate(-5 -5)" },
      drawn(
        kit.marks[markId],
        critterCtx({
          ...base,
          paint: thingPaint,
          line: u / scale,
          box: { x: 0, y: 0, w: 10, h: 10 },
          stream: `mark:${markId}`,
        }),
        `mark ${markId}`,
      ),
    );
  const markPose = pose.joints.mark;
  const mark = h(
    "g",
    {
      key: "mark",
      "data-part": "mark",
      transform: `translate(${critterFix(view.x + view.w - tag - u / 2)} ${critterFix(view.y + u / 2)})`,
    },
    h(
      "g",
      {
        key: "mark:pose",
        class: POSE_CLASS,
        style: {
          transform: `translate(${markPose.x}px, ${markPose.y}px) rotate(${markPose.turn}deg) scale(${markPose.scale})`,
        },
      },
      markId &&
        h(
          "g",
          { key: `mark:${markId}` },
          h("rect", {
            "data-part": "tag",
            x: 0,
            y: 0,
            width: tag,
            height: tag,
            rx: radius,
            fill: thingPaint.face,
            stroke: thingPaint.line,
            "stroke-width": u,
            "stroke-linejoin": "round",
          }),
        ),
      h(
        "g",
        {
          key: "mark:glyph",
          transform: `translate(${critterFix(tag / 2)} ${critterFix(tag / 2)}) scale(${critterFix(scale * 1000) / 1000})`,
        },
        h(
          "g",
          {
            key: "mark:loop",
            style: markId && markLoop ? critterLoopStyle(markLoop, "mark", seed, u, pose.active) : undefined,
          },
          glyph,
        ),
      ),
    ),
  );

  const groundHalf = critterFix(anchors.torso.w / 2 + 5);
  const ground =
    crop === "full" &&
    h("path", {
      key: "ground",
      "data-part": "ground",
      d: `M${critterFix(24 - groundHalf)} ${critterFix(44 - u / 2)}H${critterFix(24 + groundHalf)}`,
      stroke: paint.detail,
      "stroke-width": u,
    });

  const label = props.label || undefined;
  return h(
    "svg",
    {
      viewBox: `${view.x} ${view.y} ${view.w} ${view.h}`,
      width: px,
      height: px,
      "data-critter": "",
      "data-status": status,
      "data-pose": pose.name,
      "data-plan": traits.plan,
      "data-kind": kind,
      role: label ? "img" : undefined,
      "aria-label": label,
      "aria-hidden": label ? undefined : "true",
      class: cn(SIZE_CLASS[size], "shrink-0", frame === "plate" && PLATE_CLASS[size], props.class),
    },
    ground,
    leg("L"),
    leg("R"),
    body,
    mark,
  );
}
