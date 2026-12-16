// Poses: what a critter is doing, as a body. A pose owns shape (joints, eyes, mouth, what the hands hold, the corner
// mark); the status owns colour, the lamp's glyph, a face override and whether anything loops. The two never cross.
import { STATUS_META, type Status } from "../status";
import {
  CRITTER_JOINTS,
  CRITTER_KEYFRAME_NAME,
  CRITTER_MOTION,
  critterFix,
  critterMotionSpec,
  type CritterEyes,
  type CritterJoint,
  type CritterJointPose,
  type CritterKind,
  type CritterKit,
  type CritterLoop,
  type CritterMotion,
  type CritterMouth,
  type CritterPose,
  type ResolvedCritterPose,
} from "./critter-kit";

type Arm = readonly [turn: number, bend: number];
/** Arm presets, [turn, bend]: where the upper arm points and how far the elbow bends. */
const ARM = {
  hang: [6, 0],
  limp: [3, 0],
  front: [26, -90],
  fold: [12, -102],
  chin: [34, -160],
  raise: [160, 10],
  cheer: [140, 20],
  gesture: [70, 40],
  point: [88, 12],
  shade: [150, 70],
  lens: [30, 108],
  hold: [32, -72],
  swingup: [100, 75],
  overhead: [165, 25],
  write: [40, -60],
  pillow: [32, -150],
} as const satisfies Record<string, Arm>;

/** Both arms from presets: the left first, then the right. */
const arms = (left: Arm, right: Arm): Partial<Record<CritterJoint, CritterJointPose>> => ({
  armL: { turn: left[0] },
  handL: { turn: left[1] },
  armR: { turn: right[0] },
  handR: { turn: right[1] },
});

/** The built-in poses: rest, wait, work, ask, slump, cheer, think, speak, read, edit, search, execute, fetch, delegate, test, build, ship, review, sleep. */
export const CRITTER_POSES: Readonly<Record<string, CritterPose>> = {
  rest: {
    label: "Idle",
    joints: { ...arms(ARM.hang, ARM.hang), body: { y: 0.5 } },
    // open, not half-lidded: a crowd at rest should look ready, not sullen
    eyes: "open",
    mouth: "flat",
    mark: null,
  },
  wait: {
    label: "Waiting",
    joints: { ...arms(ARM.fold, ARM.fold), head: { turn: -4 } },
    eyes: "up",
    mark: "hourglass",
    loops: [{ part: "mark", motion: "spin", period: 2.4 }],
  },
  work: {
    label: "Working",
    joints: { ...arms(ARM.front, ARM.front), body: { turn: 3 }, head: { turn: 6 } },
    hold: { R: "tool" },
    eyes: "squint",
    mouth: "grit",
    mark: "gear",
    loops: [
      { part: "body", motion: "bob", period: 1.6, amount: 1 },
      { part: "handR", motion: "tap", period: 0.48, amount: 14 },
      { part: "mark", motion: "spin", period: 1.8 },
    ],
  },
  ask: {
    label: "Needs you",
    joints: { ...arms(ARM.hang, ARM.raise), head: { turn: -6 } },
    mouth: "o",
    mark: "question",
    loops: [{ part: "armR", motion: "swing", period: 1.2, amount: 6 }],
  },
  slump: {
    label: "Failed",
    joints: {
      ...arms(ARM.limp, ARM.limp),
      body: { y: 1.5, scale: 0.96 },
      head: { turn: 12, y: 1 },
      topper: { turn: 25 },
    },
    mark: null,
  },
  cheer: {
    label: "Done",
    joints: { ...arms(ARM.cheer, ARM.cheer), head: { turn: -6 } },
    eyes: "happy",
    mouth: "smile",
    mark: null,
  },
  think: {
    label: "Thinking",
    joints: { ...arms(ARM.fold, ARM.chin), head: { turn: -8 } },
    eyes: "up",
    mark: "thought",
    loops: [{ part: "head", motion: "nod", period: 2.4, amount: 4 }],
  },
  speak: {
    label: "Speaking",
    joints: arms(ARM.hang, ARM.gesture),
    mouth: "open",
    mark: "bubble",
    loops: [
      { part: "mouth", motion: "talk", period: 0.32, amount: 0.4 },
      { part: "armR", motion: "swing", period: 1.2, amount: 10 },
    ],
  },
  read: {
    label: "Reading",
    joints: { ...arms(ARM.hold, ARM.hold), head: { turn: 4, y: 1 } },
    hold: { R: "page" },
    eyes: "down",
    mark: "page",
    loops: [{ part: "eyes", motion: "scan", period: 1.6, amount: 1 }],
  },
  edit: {
    label: "Editing",
    joints: arms(ARM.hold, ARM.write),
    hold: { L: "page", R: "pencil" },
    eyes: "down",
    mark: "pencil",
    loops: [{ part: "handR", motion: "tap", period: 0.45, amount: 12 }],
  },
  search: {
    label: "Searching",
    joints: { ...arms(ARM.hang, ARM.lens), body: { turn: 4 } },
    hold: { R: "magnifier" },
    eyes: "side",
    mark: "magnifier",
    loops: [
      { part: "armR", motion: "swing", period: 1.4, amount: 10 },
      { part: "eyes", motion: "scan", period: 1.4, amount: 1 },
    ],
  },
  execute: {
    label: "Running a command",
    joints: arms(ARM.front, ARM.front),
    eyes: "squint",
    mark: "terminal",
    loops: [
      { part: "handL", motion: "type", period: 0.36, amount: 1 },
      { part: "handR", motion: "type", period: 0.36, amount: 1, beat: 0.5 },
      { part: "body", motion: "bob", period: 1.6, amount: 1 },
    ],
  },
  fetch: {
    label: "Fetching",
    // peering into the distance with one hand, reaching out to catch what comes back with the other
    joints: { ...arms(ARM.gesture, ARM.shade), topper: { turn: -10 } },
    eyes: "up",
    mark: "globe",
    loops: [
      { part: "topper", motion: "nod", period: 1, amount: 8 },
      { part: "mark", motion: "spin", period: 3 },
    ],
  },
  delegate: {
    label: "Handing off",
    joints: arms(ARM.hang, ARM.point),
    eyes: "side",
    mouth: "open",
    mark: "branch",
    loops: [{ part: "armR", motion: "nod", period: 1.2, amount: 6 }],
  },
  test: {
    label: "Testing",
    joints: arms(ARM.hold, ARM.write),
    hold: { L: "clipboard", R: "beaker" },
    eyes: "down",
    mark: "beaker",
    loops: [{ part: "handR", motion: "swing", period: 0.6, amount: 10 }],
  },
  build: {
    label: "Building",
    joints: arms(ARM.hang, ARM.swingup),
    hold: { R: "hammer" },
    eyes: "squint",
    mouth: "grit",
    mark: "wrench",
    loops: [
      { part: "armR", motion: "tap", period: 0.5, amount: 30 },
      { part: "body", motion: "bob", period: 1.6, amount: 1 },
    ],
  },
  ship: {
    label: "Shipping",
    joints: arms(ARM.overhead, ARM.overhead),
    hold: { R: "box" },
    mark: "box",
    loops: [
      { part: "legL", motion: "swing", period: 0.6, amount: 8 },
      { part: "legR", motion: "swing", period: 0.6, amount: 8, beat: 0.5 },
      { part: "body", motion: "bob", period: 0.6, amount: 1 },
    ],
  },
  review: {
    label: "Reviewing",
    joints: { ...arms(ARM.hold, ARM.chin), head: { turn: -6 } },
    hold: { L: "clipboard" },
    eyes: "down",
    mark: "check",
    loops: [{ part: "eyes", motion: "scan", period: 2, amount: 1 }],
  },
  sleep: {
    label: "Paused",
    // the right hand is its pillow: the head leans onto it
    joints: { ...arms([4, 0], ARM.pillow), head: { turn: 10, y: 1 }, body: { y: 1 } },
    eyes: "closed",
    mark: "zz",
  },
};

const alias = (pose: string, words: readonly string[]) => Object.fromEntries(words.map((w) => [w, pose]));

/** Other words for the built-ins, including every chat tool kind: "thinking" → think, "agent" → delegate, "deploy" → ship. */
export const CRITTER_POSE_ALIASES: Readonly<Record<string, string>> = {
  ...alias("think", ["thinking", "plan", "planning", "think"]),
  ...alias("speak", ["speaking", "reply", "message", "talk"]),
  ...alias("read", ["reading", "open"]),
  ...alias("edit", ["editing", "write", "writing", "delete"]),
  ...alias("search", ["searching", "grep", "find"]),
  ...alias("execute", ["executing", "run", "command", "terminal", "bash", "shell", "typing"]),
  ...alias("fetch", ["fetching", "download", "web", "browse"]),
  ...alias("delegate", ["agent", "delegating", "subagent", "handoff"]),
  ...alias("test", ["testing", "check", "verify", "inspect"]),
  ...alias("build", ["building", "compile", "make"]),
  ...alias("ship", ["shipping", "deploy", "release", "move"]),
  ...alias("review", ["reviewing", "approve"]),
  ...alias("sleep", ["sleeping", "paused", "off"]),
  ...alias("wait", ["waiting"]),
  ...alias("ask", ["asking", "question", "needs-you"]),
  ...alias("work", ["working", "busy", "starting", "switch-mode", "other"]),
  ...alias("rest", ["idle", "ready"]),
  ...alias("cheer", ["finished", "merged", "celebrating"]),
  ...alias("slump", ["broken", "crashed"]),
};

/** The pose each status takes when no word is given or the word is unknown. */
export const STATUS_POSE: Readonly<Record<Status, string>> = {
  idle: "rest",
  queued: "wait",
  running: "work",
  blocked: "ask",
  failed: "slump",
  done: "cheer",
};

/** The built-in status faces: failed crosses the eyes and frowns (closes them and flattens the mouth for people); blocked widens the eyes. */
export function critterStatusFace(status: Status, kind: CritterKind): { eyes?: CritterEyes; mouth?: CritterMouth } {
  if (status === "failed")
    return kind === "human" ? { eyes: "closed", mouth: "flat" } : { eyes: "cross", mouth: "frown" };
  if (status === "blocked") return { eyes: "wide" };
  return {};
}

/** The word a pose is looked up by: trimmed, lower case, each run of spaces or `_` a dash. */
export function critterPoseWord(word: string): string {
  return word
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-");
}

const BUILT_IN: Pick<CritterKit, "poses" | "aliases" | "statusPoses" | "statusFace"> = {
  poses: CRITTER_POSES,
  aliases: CRITTER_POSE_ALIASES,
  statusPoses: STATUS_POSE,
  statusFace: critterStatusFace,
};
const JOINT_SET = new Set<string>(CRITTER_JOINTS);
const capitalise = (s: string) => (s ? s[0].toUpperCase() + s.slice(1).replace(/-/g, " ") : s);

/** Pure: a word (yours, an agent's tool kind, or none) or an inline pose, and a status, to the pose drawn. Normalises case, spaces and `_`; follows `extends`; drops loops unless the status is active. */
export function critterPose(
  pose: string | CritterPose | undefined,
  status: Status,
  options: {
    kit?: Pick<CritterKit, "poses" | "aliases" | "statusPoses" | "statusFace">;
    kind?: CritterKind;
    still?: boolean;
  } = {},
): ResolvedCritterPose {
  const kit = options.kit ?? BUILT_IN;
  const kind = options.kind ?? "agent";
  const st: Status = Object.hasOwn(STATUS_META, status) ? status : "idle";
  let name: string;
  let known = true;
  let own: CritterPose | undefined;
  if (pose && typeof pose === "object") {
    name = "custom";
    own = pose;
  } else {
    const word = critterPoseWord(typeof pose === "string" ? pose : "");
    // own keys only: an agent's tool kind is free text, and "constructor" is not a pose
    const aliased = word && Object.hasOwn(kit.aliases, word) ? kit.aliases[word] : undefined;
    const target = !word
      ? undefined
      : Object.hasOwn(kit.poses, word)
        ? word
        : aliased && Object.hasOwn(kit.poses, aliased)
          ? aliased
          : undefined;
    if (target) {
      name = target;
      own = kit.poses[target];
    } else {
      name = kit.statusPoses[st];
      known = false;
      own = Object.hasOwn(kit.poses, name) ? kit.poses[name] : undefined;
      if (!own) throw new Error(`critter: the ${st} pose "${name}" is not in the kit`);
    }
  }

  // the chain, own pose first, then each parent
  const chain: CritterPose[] = [own];
  const seen = new Set<string>(typeof pose === "object" ? [] : [name]);
  let child = name;
  let cur = own;
  while (cur.extends !== undefined) {
    const parentName = critterPoseWord(cur.extends);
    if (seen.has(parentName)) throw new Error(`critter: pose "${child}" extends "${cur.extends}", which loops`);
    const parent = Object.hasOwn(kit.poses, parentName) ? kit.poses[parentName] : undefined;
    if (!parent) throw new Error(`critter: pose "${child}" extends "${cur.extends}", which is unknown`);
    if (chain.length > 4) throw new Error(`critter: pose "${name}" extends more than four deep`);
    seen.add(parentName);
    chain.push(parent);
    child = parentName;
    cur = parent;
  }

  const joints = {} as Record<CritterJoint, Required<CritterJointPose>>;
  for (const j of CRITTER_JOINTS) joints[j] = { turn: 0, x: 0, y: 0, scale: 1 };
  let eyes: CritterEyes = "open";
  let mouth: CritterMouth = "flat";
  let label: string | undefined;
  let mark: string | null = null;
  const hold: { L?: string; R?: string } = {};
  let loops: readonly CritterLoop[] = [];
  for (const p of chain.slice().reverse()) {
    for (const [j, v] of Object.entries(p.joints ?? {}) as [CritterJoint, CritterJointPose | undefined][]) {
      if (!JOINT_SET.has(j)) throw new Error(`critter: pose "${name}" moves "${j}", which is not a joint`);
      if (v) Object.assign(joints[j], Object.fromEntries(Object.entries(v).filter(([, n]) => n !== undefined)));
    }
    if (p.hold?.L !== undefined) hold.L = p.hold.L;
    if (p.hold?.R !== undefined) hold.R = p.hold.R;
    if (p.eyes !== undefined) eyes = p.eyes;
    if (p.mouth !== undefined) mouth = p.mouth;
    if (p.label !== undefined) label = p.label;
    if (p.mark !== undefined) mark = p.mark;
    if (p.loops !== undefined) loops = p.loops;
  }
  for (const j of CRITTER_JOINTS)
    for (const f of ["turn", "x", "y", "scale"] as const)
      joints[j][f] = critterFix(joints[j][f], `pose "${name}" ${j}.${f}`);

  const face = kit.statusFace(st, kind);
  if (face.eyes) eyes = face.eyes;
  if (face.mouth) mouth = face.mouth;

  if (loops.length > 3) throw new Error(`critter: pose "${name}" has ${loops.length} loops; at most three`);
  const parts = new Set<string>();
  const resolved = loops.map((l): Required<CritterLoop> => {
    if (!JOINT_SET.has(l.part)) throw new Error(`critter: pose "${name}" loops "${l.part}", which is not a joint`);
    if (parts.has(l.part)) throw new Error(`critter: pose "${name}" loops "${l.part}" twice`);
    parts.add(l.part);
    const builtIn = Object.hasOwn(CRITTER_MOTION, l.motion);
    if (!builtIn && !CRITTER_KEYFRAME_NAME.test(String(l.motion)))
      throw new Error(`critter: pose "${name}" motion "${l.motion}" is not a safe keyframe name`);
    const m = critterMotionSpec(l.motion);
    const where = `pose "${name}" ${l.part} loop`;
    const period = Math.min(4, Math.max(0.2, critterFix(l.period ?? m.period, `${where} period`)));
    let amount = critterFix(l.amount ?? m.amount, `${where} amount`);
    if (builtIn && m.unit === "px") amount = Math.min(4, Math.max(0, amount));
    if (builtIn && m.unit === "deg") amount = Math.min(40, Math.max(0, amount));
    const beat = critterFix(l.beat ?? 0, `${where} beat`);
    return { part: l.part, motion: l.motion as CritterMotion, period, amount, beat };
  });

  const active = STATUS_META[st].active && !options.still;
  return {
    name,
    known,
    label: label ?? capitalise(name),
    joints,
    eyes,
    mouth,
    hold,
    mark,
    loops: active ? resolved : [],
    active,
  };
}

/** Every built-in pose name and alias, for a picker. */
export const CRITTER_POSE_WORDS: readonly string[] = [
  ...Object.keys(CRITTER_POSES),
  ...Object.keys(CRITTER_POSE_ALIASES).filter((w) => !(w in CRITTER_POSES)),
];
