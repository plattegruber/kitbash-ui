// Every built-in part, by slot, gathered from the four part files. Read a slot's ids here; draw your own with the
// same shape (see CritterPart) and add them with extendCritterKit.
import type { CritterPart, CritterSlot } from "./critter-kit";
import { BODY_PARTS, HEAD_PARTS } from "./critter-parts-body";
import { EYES_PARTS, MOUTH_PARTS, TOPPER_PARTS } from "./critter-parts-face";
import { ARMS_PARTS, LEGS_PARTS } from "./critter-parts-limbs";
import { GEAR_PARTS, LIVERY_PARTS, QUIRK_PARTS } from "./critter-parts-extra";

/** Every built-in part, by slot. Read a slot's ids here; draw your own with the same shape. */
export const CRITTER_PARTS: Record<CritterSlot, readonly CritterPart[]> = {
  body: BODY_PARTS,
  head: HEAD_PARTS,
  eyes: EYES_PARTS,
  mouth: MOUTH_PARTS,
  topper: TOPPER_PARTS,
  arms: ARMS_PARTS,
  legs: LEGS_PARTS,
  gear: GEAR_PARTS,
  livery: LIVERY_PARTS,
  quirk: QUIRK_PARTS,
};
