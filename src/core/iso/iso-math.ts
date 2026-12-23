/**
 * The iso kit's projection constants and vector helpers, shared between its files and not part of the API. This file
 * is not in the barrel: an app draws through `project`, `planeMatrix` and `silhouette` (projection.ts) instead.
 */
import type { Vec3 } from "./projection";

/** How far one world unit along x or y moves across the screen, in units of `unit`: cos 30°. */
const ISO_COS = Math.cos(Math.PI / 6);
/** How far one world unit along x or y moves down the screen, in units of `unit`: sin 30°. */
const ISO_SIN = 0.5;

/** A 0–1 prop made safe to draw: clamped, and 0 for a value that is not a number (a 0/0 load). */
const ratio = (v: number | undefined) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v as number)) : 0);

/** The sum of two world points: a position `b` in the space that starts at `a`. */
function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export { ISO_COS, ISO_SIN, add, ratio };
