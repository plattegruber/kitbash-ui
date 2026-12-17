// The deal: a seed (a name) to traits, instantly and identically in every engine. Picks are weighted rendezvous on
// integers, so adding a part moves only the critters that now prefer it, and never touches another slot.
import { CRITTER_KIT } from "./critter-default";
import {
  CRITTER_SLOTS,
  critterHash,
  critterRng,
  type CritterBuild,
  type CritterGenome,
  type CritterGenomeTools,
  type CritterKind,
  type CritterKit,
  type CritterPlan,
  type CritterTraits,
} from "./critter-kit";

const weightOf = (w: number | undefined) => {
  const n = w === undefined ? 1 : Math.floor(w);
  return Number.isFinite(n) ? Math.min(10, Math.max(0, n)) : 1;
};

/** Weighted rendezvous pick: the option that wins for (seed, slot). Adding an option moves only the seeds that now prefer it. */
export function pickStable<T extends { id: string; weight?: number }>(
  seed: string,
  slot: string,
  options: readonly T[],
): T {
  if (!options.length) throw new Error(`critter: nothing to pick for ${slot}`);
  let best: T | undefined;
  let bestScore = -1;
  for (const option of options) {
    const w = weightOf(option.weight);
    let score = -1;
    for (let k = 0; k < w; k++) {
      const s = (critterRng(critterHash(`${seed}\u0000${slot}\u0000${option.id}\u0000${k}`))() * 2 ** 32) >>> 0;
      if (s > score) score = s;
    }
    if (score < 0) continue;
    if (score > bestScore || (score === bestScore && best && option.id < best.id)) {
      best = option;
      bestScore = score;
    }
  }
  return best ?? options[0];
}

/** The parts a plan accepts in a slot, in kit order: its list, or every part when it has none. */
export function critterPlanParts(kit: CritterKit, plan: CritterPlan, slot: (typeof CRITTER_SLOTS)[number]) {
  const ids = plan.slots[slot];
  const all = kit.parts[slot] ?? [];
  return ids ? all.filter((p) => ids.includes(p.id)) : all;
}

function makeTools(seed: string, kind: CritterKind, kit: CritterKit, pins: Partial<CritterTraits>): CritterGenomeTools {
  const tools: CritterGenomeTools = {
    seed,
    kind,
    kit,
    pins,
    pick: (slot, options) => pickStable(seed, slot, options),
    rng: (trait) => critterRng(critterHash(`${seed}\u0000${trait}`)),
    roll: (over = {}) => {
      const k = over.kind ?? kind;
      const p = { ...pins, ...definedPins(over.pins) };
      return withPins(defaultCritterGenome(makeTools(seed, k, kit, p)), p);
    },
  };
  return tools;
}

/** The pins that are set: a member set to undefined pins nothing, so `{ tool: undefined }` deals as `{}` does. */
function definedPins(pins: Partial<CritterTraits> | undefined): Partial<CritterTraits> {
  const out: Record<string, unknown> = {};
  if (!pins || typeof pins !== "object") return out;
  for (const [k, v] of Object.entries(pins)) {
    if (v === undefined) continue;
    if (k === "build") {
      if (typeof v !== "object" || v === null) continue;
      const build = Object.fromEntries(Object.entries(v).filter(([, n]) => n !== undefined));
      if (Object.keys(build).length) out.build = build;
    } else out[k] = v;
  }
  return out as Partial<CritterTraits>;
}

const withPins = (traits: CritterTraits, pins: Partial<CritterTraits>): CritterTraits => ({
  ...traits,
  ...pins,
  build: { ...traits.build, ...pins.build },
});

/** The built-in deal: a plan of the kind, then each slot from the parts the plan accepts, a build, a side, a tool and a tint. */
export const defaultCritterGenome: CritterGenome = (t) => {
  const { kit, kind, pins } = t;
  const plans = kit.plans.filter((p) => p.kinds.includes(kind));
  const plan =
    (pins.plan !== undefined ? kit.plans.find((p) => p.id === pins.plan) : undefined) ??
    t.pick("plan", plans.length ? plans : kit.plans);
  const slot = (s: (typeof CRITTER_SLOTS)[number]) => {
    if (pins[s] !== undefined) return pins[s] as string;
    const options = critterPlanParts(kit, plan, s);
    if (!options.length) throw new Error(`critter: plan "${plan.id}" has no ${s} part in the kit`);
    return t.pick(s, options).id;
  };
  const b = t.rng("build");
  const step = () => Math.floor(b() * 5) / 4;
  const build: CritterBuild = { width: step(), height: step(), head: step(), limbs: step() };
  const side = t.rng("side")() < 0.5 ? "L" : "R";
  const tools = Object.entries(kit.props)
    .filter(([, p]) => p.tool)
    .map(([id, p]) => ({ id, weight: p.weight }));
  return {
    plan: plan.id,
    body: slot("body"),
    head: slot("head"),
    eyes: slot("eyes"),
    mouth: slot("mouth"),
    topper: slot("topper"),
    arms: slot("arms"),
    legs: slot("legs"),
    gear: slot("gear"),
    livery: slot("livery"),
    quirk: slot("quirk"),
    tool: pins.tool ?? (tools.length ? t.pick("tool", tools).id : ""),
    tint: pins.tint ?? (kit.tints?.some((x) => (x.weight ?? 1) > 0) ? t.pick("tint", kit.tints).id : ""),
    build,
    side,
  };
};

export interface CritterTraitOptions {
  /** `agent` (default) draws machines and creatures, `human` draws people, `runner` draws carts and crawlers. */
  kind?: CritterKind;
  kit?: CritterKit;
  /** Seed from this instead of the name, so a renamed worker keeps its look. */
  seed?: string;
  /** Pin any trait; the rest still come from the seed. Pass a whole stored CritterTraits to freeze a look. */
  traits?: Partial<CritterTraits>;
}

const MEMO = new WeakMap<CritterKit, Map<string, CritterTraits>>();
const KINDS: readonly CritterKind[] = ["agent", "human", "runner"];
const unit = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.5);

/** The traits a name draws: pure, instant, memoised per kit. Throws naming the slot when a pinned id is not in the kit. */
export function critterTraits(name: string, options: CritterTraitOptions = {}): CritterTraits {
  const kit = options.kit ?? CRITTER_KIT;
  const kind: CritterKind = KINDS.includes(options.kind as CritterKind) ? (options.kind as CritterKind) : "agent";
  const seed = String(options.seed ?? name ?? "");
  const pins = definedPins(options.traits);
  const key = `${kind}\u0000${seed}\u0000${JSON.stringify(pins)}`;
  let memo = MEMO.get(kit);
  const hit = memo?.get(key);
  if (hit) return hit;

  for (const s of CRITTER_SLOTS)
    if (pins[s] !== undefined && !kit.parts[s]?.some((p) => p.id === pins[s]))
      throw new Error(`critter: no ${s} part "${pins[s]}" in the kit`);
  if (pins.plan !== undefined && !kit.plans.some((p) => p.id === pins.plan))
    throw new Error(`critter: no plan "${pins.plan}" in the kit`);

  const genome = kit.genome ?? defaultCritterGenome;
  const raw = withPins(genome(makeTools(seed, kind, kit, pins)), pins);
  const plan = kit.plans.find((p) => p.id === raw.plan);
  if (!plan) throw new Error(`critter: no plan "${raw.plan}" in the kit`);
  for (const s of CRITTER_SLOTS)
    if (!kit.parts[s]?.some((p) => p.id === raw[s])) throw new Error(`critter: no ${s} part "${raw[s]}" in the kit`);
  if (raw.tool && !Object.hasOwn(kit.props, raw.tool))
    throw new Error(`critter: no tool prop "${raw.tool}" in the kit`);
  // a genome written before tints deals none: the critter keeps the kit's own paint
  const tint = typeof raw.tint === "string" ? raw.tint : "";
  if (tint && !kit.tints?.some((x) => x.id === tint)) throw new Error(`critter: no tint "${tint}" in the kit`);
  const traits: CritterTraits = Object.freeze({
    ...raw,
    build: Object.freeze({
      width: unit(raw.build?.width),
      height: unit(raw.build?.height),
      head: unit(raw.build?.head),
      limbs: unit(raw.build?.limbs),
    }),
    side: raw.side === "L" ? "L" : "R",
    tint,
  });

  if (!memo) MEMO.set(kit, (memo = new Map()));
  if (memo.size >= 512) memo.clear();
  memo.set(key, traits);
  return traits;
}
