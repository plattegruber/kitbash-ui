// The kit you get by default: the built-in plans, parts, props, marks and poses, assembled. Never imports genome
// code, so critter-genome can take it as its default without a cycle.
import type { CritterKit, CritterTint } from "./critter-kit";
import { CRITTER_PARTS } from "./critter-parts";
import { CRITTER_PLANS } from "./critter-plans";
import { CRITTER_POSE_ALIASES, CRITTER_POSES, critterStatusFace, STATUS_POSE } from "./critter-poses";
import { CRITTER_MARKS, CRITTER_PROPS } from "./critter-things";

/**
 * The identity colours a name is dealt from: the theme's six critter tints on the body, one each. `plain` (the
 * theme's own face) is dealt only when pinned: `traits={{ tint: "plain" }}`.
 */
export const CRITTER_TINTS: readonly CritterTint[] = [
  { id: "plain", weight: 0, paint: {} },
  { id: "critter-1", paint: { face: "var(--color-critter-1)" } },
  { id: "critter-2", paint: { face: "var(--color-critter-2)" } },
  { id: "critter-3", paint: { face: "var(--color-critter-3)" } },
  { id: "critter-4", paint: { face: "var(--color-critter-4)" } },
  { id: "critter-5", paint: { face: "var(--color-critter-5)" } },
  { id: "critter-6", paint: { face: "var(--color-critter-6)" } },
];

/** The kit you get by default. */
export const CRITTER_KIT: CritterKit = {
  plans: CRITTER_PLANS,
  parts: CRITTER_PARTS,
  props: CRITTER_PROPS,
  marks: CRITTER_MARKS,
  poses: CRITTER_POSES,
  aliases: CRITTER_POSE_ALIASES,
  statusPoses: STATUS_POSE,
  statusFace: critterStatusFace,
  tints: CRITTER_TINTS,
};
