/**
 * The iso kit's own helpers, shared between its files and not part of the API. This file is not in the barrel, and its
 * helpers are declared first and exported by name at the end, so llms.txt (which lists the core's `export function`
 * and `export const` declarations) does not offer them either. It imports nothing from parts.ts, which imports it.
 */
import { h } from "../vnode";
import { add, project, type Vec3 } from "./projection";
import type { IsoRouteProps } from "./route";
import type { IsoCtx, IsoPart } from "./scene";

/** A beacon's pole, from its foot to the middle of its lamp, in world units (drawBeacon's default). */
const BEACON_POLE = 0.45;

/**
 * The radius of a beacon's lamp in px (drawBeacon's): it follows the scale of the scene down to 2.5 px, so a compact
 * one is not a field of balls bigger than its crates; from a unit of 32 up it is 4.5.
 */
function beaconRadius(unit: number): number {
  return Math.round(Math.min(4.5, Math.max(2.5, unit * 0.14)) * 10) / 10;
}

/**
 * The route painted on the floor: a dashed line along it, under where it climbs, closed for a circuit. A marking, as a
 * zone is: it does not move. Null for a route of one waypoint, or without `track`.
 */
function routeTrack({ route, loop = "circuit", track }: IsoRouteProps, key?: string): IsoPart | null {
  if (!track || !route || route.length < 2) return null;
  const ground = route.map((p): Vec3 => [p[0], p[1], 0]);
  const min = [0, 1].map((k) => Math.min(...ground.map((p) => p[k])));
  const max = [0, 1].map((k) => Math.max(...ground.map((p) => p[k])));
  const points = (ctx: IsoCtx) => ground.map((p) => project(add(ctx.offset, p), ctx.unit));
  return {
    at: [min[0], min[1], 0],
    footprint: [max[0] - min[0], max[1] - min[1]],
    height: 0,
    layer: -1,
    key,
    render: (ctx) =>
      h("path", {
        d: `${points(ctx)
          .map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`)
          .join("")}${loop === "circuit" && route.length > 2 ? "Z" : ""}`,
        fill: "none",
        stroke: "var(--color-ink-3)",
        "stroke-width": 1.5,
        "stroke-dasharray": "6 5",
        "stroke-linejoin": "round",
        "stroke-linecap": "round",
      }),
    screen: (ctx) => {
      const pts = points(ctx);
      const xs = pts.map(([x]) => x),
        ys = pts.map(([, y]) => y);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    },
  };
}

export { BEACON_POLE, beaconRadius, routeTrack };
