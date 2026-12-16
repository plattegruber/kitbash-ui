// Body plans: where a critter's joints pivot for a build, and which parts each slot accepts. Every plan stands on the
// ground at y 44 and is centred on x 24 of a 48×48 drawing. Poses are written against joints, not plans, so every pose
// works on every plan. A slot a plan does not list accepts every part in the kit.
import type { CritterAnchors, CritterBox, CritterBuild, CritterPlan, CritterPoint } from "./critter-kit";

/** The common shape: a head standing on a torso standing on two legs. `overlap` sinks the head into the torso. */
function standing(o: {
  leg: number;
  W: number;
  H: number;
  HW: number;
  HH: number;
  arm: readonly [number, number];
  overlap?: number;
  /** How far in from the torso's sides the shoulders pivot. Default 1.5. */
  shoulderIn?: number;
  /** How far down the torso the shoulders pivot. Default 2.5. */
  shoulderDown?: number;
  /** Face insets: sides, top, bottom. */
  inset?: readonly [number, number, number];
  hipSpread?: number;
  /** The chest panel's width and height before the lamp grows it, and how far down the torso it starts. */
  chest?: readonly [w: number, h: number, down?: number];
}): CritterAnchors {
  const hipY = 44 - o.leg;
  const torso: CritterBox = { x: 24 - o.W / 2, y: hipY - o.H + 1, w: o.W, h: o.H };
  const neck: CritterPoint = [24, torso.y + (o.overlap ?? 0)];
  const head: CritterBox = { x: 24 - o.HW / 2, y: neck[1] - o.HH + 1, w: o.HW, h: o.HH };
  const [side, top, bottom] = o.inset ?? [2.5, 2.5, 3];
  const cw = o.chest?.[0] ?? Math.min(9, o.W - 6);
  const ch = o.chest?.[1] ?? Math.min(6, o.H - 4);
  const cDown = o.chest?.[2] ?? 2.5;
  const sIn = o.shoulderIn ?? 1.5;
  const sDown = o.shoulderDown ?? 2.5;
  const spread = o.hipSpread ?? o.W / 4;
  return {
    ground: 44,
    hip: [24, hipY],
    neck,
    crown: [24, head.y],
    shoulderL: [torso.x + sIn, torso.y + sDown],
    shoulderR: [torso.x + o.W - sIn, torso.y + sDown],
    hipL: [24 - spread, hipY],
    hipR: [24 + spread, hipY],
    arm: o.arm,
    leg: o.leg,
    torso,
    head,
    face: { x: head.x + side, y: head.y + top, w: o.HW - 2 * side, h: o.HH - top - bottom },
    chest: { x: 24 - cw / 2, y: Math.max(torso.y + cDown, neck[1] + 2), w: cw, h: ch },
  };
}

/** Machines: a boxy torso, a head on a short neck, and whatever legs it rolls or walks on. */
const bot: CritterPlan = {
  id: "bot",
  kinds: ["agent"],
  weight: 4,
  anchors: (b: CritterBuild) =>
    standing({
      leg: 4 + 3 * b.limbs,
      W: 14 + 6 * b.width,
      H: 10 + 5 * b.height,
      HW: 15 + 7 * b.head,
      HH: 11 + 4 * b.head,
      // hands hang to about the hip, whatever the torso's height (the spec's fixed lengths reached the ground)
      arm: [0.5 * (8 + 5 * b.height) + b.limbs, 0.45 * (8 + 5 * b.height) + b.limbs],
      // the arms hang beside the torso from shoulder joints at its top corners, so its outline stays in sight
      shoulderIn: -0.6,
      shoulderDown: 2.4,
      inset: [2, 2, 2],
      chest: [Math.min(8, 7 + 6 * b.width), 5],
    }),
  slots: {
    body: ["box", "chamfer", "capsule", "hex", "trapezoid", "barrel", "stacked"],
    head: ["box", "chamfer", "dome", "wide", "monitor"],
    eyes: ["dots", "squares", "visor", "lens", "slits", "pixel", "stalks"],
    mouth: ["none", "line", "grille", "teeth", "speaker"],
    topper: [
      "none",
      "antenna",
      "mast-lamp",
      "twin-antenna",
      "hard-hat",
      "fins",
      "brace-ears",
      "dish",
      "exhaust",
      "propeller",
    ],
    arms: ["stick", "claw", "pincer", "mitt"],
    legs: ["legs", "treads", "wheels", "skid", "spider", "dock", "unicycle"],
    gear: ["none", "scarf", "badge", "toolbelt", "backpack", "cable"],
    // every livery but the creature ones (belly, spots)
    livery: ["plain", "stripe", "rivets", "seams", "number-bars"],
    // quirk: every one
  },
};

/** One tall body with a screen for a face: the head joint moves only the screen. */
const pod: CritterPlan = {
  id: "pod",
  kinds: ["agent"],
  weight: 2,
  anchors: (b) => {
    const leg = 2 + 2 * b.limbs;
    const W = 18 + 6 * b.width;
    const H = 20 + 6 * b.height;
    const hipY = 44 - leg;
    const torso: CritterBox = { x: 24 - W / 2, y: hipY - H + 1, w: W, h: H };
    const head: CritterBox = { x: torso.x + 3, y: torso.y + 3, w: W - 6, h: 0.45 * H };
    const neck: CritterPoint = [24, head.y + head.h];
    const cw = Math.min(8, W - 10);
    const ch = Math.min(5, H * 0.22);
    return {
      ground: 44,
      hip: [24, hipY],
      neck,
      crown: [24, torso.y],
      // shoulder joints on its sides, so the arms hang clear of its outline
      shoulderL: [torso.x - 0.2, torso.y + 0.62 * H],
      shoulderR: [torso.x + W + 0.2, torso.y + 0.62 * H],
      hipL: [24 - W / 4, hipY],
      hipR: [24 + W / 4, hipY],
      arm: [3 + 1.5 * b.limbs, 3 + 1.5 * b.limbs],
      leg,
      torso,
      head,
      face: { x: head.x + 1.5, y: head.y + 1.5, w: head.w - 3, h: head.h - 3 },
      chest: { x: 24 - cw / 2, y: neck[1] + 2, w: cw, h: ch },
    };
  },
  slots: {
    body: ["capsule", "chamfer", "barrel"],
    head: ["screen", "porthole"],
    eyes: ["dots", "visor", "pixel", "squares", "lens"],
    mouth: ["none", "line", "grille"],
    topper: ["none", "antenna", "twin-antenna", "dish", "propeller", "fins"],
    arms: ["stick", "mitt", "pincer"],
    legs: ["stubs", "wheels", "skid", "dock"],
    gear: ["none", "badge", "cable", "backpack"],
    // livery and quirk: every one
  },
};

/** Creatures: a chibi head on a soft body. */
const beast: CritterPlan = {
  id: "beast",
  kinds: ["agent"],
  weight: 3,
  anchors: (b) =>
    standing({
      leg: 3 + 2 * b.limbs,
      W: 15 + 6 * b.width,
      H: 10 + 5 * b.height,
      HW: 16 + 6 * b.head,
      HH: 13 + 4 * b.head,
      arm: [3 + 1.5 * b.limbs, 3 + 1.5 * b.limbs],
      // the head sinks 2 into the torso: its bottom edge is 1 below the neck
      overlap: 1,
      // paws hang beside the body, so its shape shows
      shoulderIn: -0.4,
      shoulderDown: 3.5,
      inset: [2.5, 3, 2.5],
      chest: [6, 5, 3.5],
    }),
  slots: {
    body: ["bean", "loaf", "pear", "fluff"],
    head: ["round", "wide-round", "muzzle", "owl"],
    eyes: ["dots", "ovals", "beady"],
    mouth: ["none", "cat", "snout", "beak", "line"],
    topper: ["cat-ears", "round-ears", "long-ears", "horns", "tuft", "feelers"],
    arms: ["paw", "stub"],
    legs: ["paws", "feet", "stubs"],
    gear: ["none", "scarf", "tail", "badge"],
    livery: ["plain", "belly", "spots", "stripe"],
    // quirk: every one
  },
};

/** People: a head, a shirt, sleeves and shoes. */
const operator: CritterPlan = {
  id: "operator",
  kinds: ["human"],
  weight: 1,
  anchors: (b) =>
    standing({
      leg: 6 + 2 * b.limbs,
      W: 13 + 4 * b.width,
      H: 11 + 3 * b.height,
      // a little big-headed, so a face has room for glasses and a grin at 48 px
      HW: 13 + 2 * b.head,
      HH: 13.5 + 2 * b.head,
      arm: [5 + b.limbs, 5 + b.limbs],
      shoulderIn: 1,
      shoulderDown: 1.5,
      inset: [2, 3, 2],
      hipSpread: 2.5 + b.width,
      // a person wears the lamp as a badge: the panel only as big as the lamp needs
      chest: [4, 4, 3],
    }),
  slots: {
    body: ["shirt", "coat", "hoodie", "overalls"],
    head: ["round-head", "long-head", "square-head"],
    eyes: ["dots", "specs", "ovals"],
    mouth: ["line"],
    topper: ["crop", "cap", "bun", "hard-hat", "headset", "beanie", "curls"],
    arms: ["sleeve"],
    legs: ["shoes", "boots"],
    gear: ["none", "lanyard", "badge", "toolbelt", "scarf"],
    livery: ["plain", "stripe", "seams"],
    quirk: ["none", "bandage", "sticker"],
  },
};

/** Runners: a cart with a sensor on a mast and a crane arm. */
const cart: CritterPlan = {
  id: "cart",
  kinds: ["runner"],
  weight: 2,
  anchors: (b) => {
    const leg = 6 + b.limbs;
    const W = 20 + 6 * b.width;
    const H = 10 + 3 * b.height;
    const hipY = 44 - leg;
    const torso: CritterBox = { x: 24 - W / 2, y: hipY - H + 1, w: W, h: H };
    const neck: CritterPoint = [24 - W / 4, torso.y];
    const mast = 4 + 3 * b.head;
    const HW = 10 + 2 * b.head;
    const HH = 6 + 2 * b.head;
    const head: CritterBox = { x: neck[0] - HW / 2, y: neck[1] - mast - HH, w: HW, h: HH };
    const cw = Math.min(9, W - 6);
    const ch = Math.min(6, H - 4);
    return {
      ground: 44,
      hip: [24, hipY],
      neck,
      crown: [neck[0], head.y],
      shoulderL: [torso.x + 2, torso.y + 2],
      shoulderR: [torso.x + W - 2, torso.y + 2],
      hipL: [24 - W / 3, hipY],
      hipR: [24 + W / 3, hipY],
      arm: [5 + 1.5 * b.limbs, 4.5 + b.limbs],
      leg,
      torso,
      head,
      face: { x: head.x + 1.5, y: head.y + 1, w: HW - 3, h: HH - 2 },
      chest: { x: 24 + W / 8 - cw / 2, y: torso.y + 2.5, w: cw, h: ch },
      eyes: [neck[0], head.y + HH / 2],
      mouth: [neck[0], head.y + HH - 1],
    };
  },
  slots: {
    body: ["crate", "hopper", "tank"],
    head: ["sensor", "camera"],
    eyes: ["lens", "visor", "dots"],
    mouth: ["none"],
    topper: ["none", "antenna", "dish"],
    arms: ["crane"],
    legs: ["treads", "wheels"],
    gear: ["none", "cable", "pennant"],
    // livery and quirk: every one
  },
};

/** Low and wide, on many legs: an agent or a runner. */
const crawler: CritterPlan = {
  id: "crawler",
  kinds: ["agent", "runner"],
  weight: 1,
  anchors: (b) => {
    const a = standing({
      leg: 5 + 2 * b.limbs,
      W: 24 + 6 * b.width,
      H: 8 + 3 * b.height,
      HW: 11 + 3 * b.head,
      HH: 8 + 2 * b.head,
      arm: [3 + 1.5 * b.limbs, 3 + b.limbs],
      overlap: 2,
      inset: [2, 1.5, 1.5],
    });
    return { ...a, hipL: [a.torso.x + 3, a.hip[1]], hipR: [a.torso.x + a.torso.w - 3, a.hip[1]] };
  },
  slots: {
    body: ["hex", "chamfer", "barrel", "shell"],
    head: ["box", "dome", "wide"],
    eyes: ["dots", "lens", "slits", "pixel"],
    mouth: ["none", "grille", "line"],
    topper: ["none", "antenna", "dish"],
    arms: ["claw", "pincer"],
    legs: ["spider", "treads", "wheels"],
    gear: ["none", "cable", "backpack"],
    // livery and quirk: every one
  },
};

/** A seedling: a round head with leaves on a pear body. */
const sprout: CritterPlan = {
  id: "sprout",
  kinds: ["agent"],
  weight: 1,
  anchors: (b) =>
    standing({
      leg: 3 + 2 * b.limbs,
      W: 14 + 6 * b.width,
      H: 13 + 5 * b.height,
      HW: 13 + 4 * b.head,
      HH: 11 + 3 * b.head,
      arm: [2.5 + b.limbs, 2 + b.limbs],
      overlap: 1,
      shoulderIn: 1,
      shoulderDown: 4.5,
      chest: [6, 5, 4],
    }),
  slots: {
    body: ["pear", "drop"],
    head: ["round", "dome"],
    eyes: ["dots", "ovals", "beady"],
    mouth: ["none", "line", "cat"],
    topper: ["leaf", "twin-leaf", "bud"],
    arms: ["stub"],
    legs: ["feet", "stubs"],
    gear: ["none", "scarf", "badge"],
    livery: ["plain", "spots"],
    quirk: ["none", "bandage", "sticker"],
  },
};

/** The built-in body plans: bot, pod, beast, crawler, sprout, operator, cart. */
export const CRITTER_PLANS: readonly CritterPlan[] = [bot, pod, beast, crawler, sprout, operator, cart];
