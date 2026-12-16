// The kit you get by default: the built-in plans, parts, props, marks and poses, assembled. Never imports genome
// code, so critter-genome can take it as its default without a cycle.
import type { CritterKit } from "./critter-kit";
import { CRITTER_PARTS } from "./critter-parts";
import { CRITTER_PLANS } from "./critter-plans";
import { CRITTER_POSE_ALIASES, CRITTER_POSES, critterStatusFace, STATUS_POSE } from "./critter-poses";
import { CRITTER_MARKS, CRITTER_PROPS } from "./critter-things";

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
};
