// #region vault
import {
  drawBeacon,
  drawBox,
  drawPlane,
  h,
  routeMotion,
  STATUS_META,
  type IsoFill,
  type IsoPart,
  type IsoPose,
  type IsoRouteProps,
  type IsoSpan,
  type Status,
  type Vec3,
} from "@/core";

export interface IsoVaultProps {
  /** Far-bottom corner. The vault is 1.2 × 1.2 × 1; its lamp stands 0.4 beyond it along x. */
  at?: Vec3;
  status?: Status;
  key?: string;
}

// what the door says, by texture as well as colour: hatch in progress, dots waiting, cross failed
const DOOR: Partial<Record<Status, IsoFill>> = { running: "hatch", queued: "dots", failed: "cross" };

/** A secrets vault: a squat safe whose door shows its status, and a lamp on a post beside it. */
export function isoVault({ at = [0, 0, 0], status = "idle", key }: IsoVaultProps): IsoPart {
  if (at.length !== 3 || !at.every(Number.isFinite)) throw new Error("isoVault: `at` must be three finite numbers");
  const { tone } = STATUS_META[status];
  const [x, y, z] = at;
  // the lamp stands apart from the safe, so the scene sorts it on its own: a pod can pass behind one, not the other
  const lamp: IsoPart = {
    at: [x + 1.55, y + 0.15, z],
    footprint: [0.1, 0.1],
    height: 1.45, // its post and its lamp
    layer: 0,
    key: key && `${key}-lamp`,
    render: (ctx) => drawBeacon(ctx, { at: [x + 1.6, y + 0.2, z], status, height: 1.3 }),
  };
  return {
    at,
    footprint: [1.2, 1.2], // what it stands on, so the scene can sort it
    height: 1, // how far it reaches up, so a drone can fly over it
    layer: 0,
    key,
    apart: [lamp],
    render: (ctx) =>
      h(
        "g",
        null,
        drawBox(ctx, { at, size: [1.2, 1.2, 1], tone, top: "tint" }),
        // the door, on the face that looks toward +y; its handle is drawn in the face's own flat space
        drawPlane(ctx, {
          plane: "left",
          at: [x + 0.3, y + 1.2, z + 0.85],
          size: [0.6, 0.7],
          fill: DOOR[status] ?? "paper",
          tone,
          decal: h("circle", {
            cx: 0.45 * ctx.unit,
            cy: 0.35 * ctx.unit,
            r: 0.07 * ctx.unit,
            fill: "var(--color-surface)",
            stroke: "var(--color-ink)",
          }),
        }),
      ),
  };
}

// #endregion

// #region courier
const POD = 0.4;

/** A courier pod that carries a secret along a route. It moves only while running. */
export function isoCourier(props: IsoRouteProps & { key?: string }): IsoPart {
  const motion = routeMotion(props, "isoCourier"); // checks the route; names the part in its errors
  const { tone } = STATUS_META[props.status ?? "running"];
  // the box it fills with its centre on the floor at p
  const pose = (p: Vec3): IsoPose => ({ at: [p[0] - POD / 2, p[1] - POD / 2, p[2]], size: [POD, POD, POD] });
  // one drawing of it, shown only during `show`: the scene asks for one per stretch of its route
  const copy = (show: IsoSpan[] | null, _look: string | undefined, key: string | undefined, laps = 1): IsoPart => {
    const rest = pose(motion.point(motion.still).p);
    return {
      at: rest.at,
      footprint: [POD, POD],
      height: POD,
      layer: 0,
      key,
      render: (ctx) => {
        // drawn round the origin: the carrier moves it along the route
        const pod = drawBox(
          { ...ctx, offset: [0, 0, 0] },
          { at: [-POD / 2, -POD / 2, 0], size: [POD, POD, POD], tone, top: "tint" },
        );
        return motion.carrier(ctx, show, [pod], undefined, laps);
      },
    };
  };
  const still = copy(null, undefined, props.key);
  if (!motion.active) return still; // standing still, it is one box, sorted like anything else
  return {
    ...still,
    travel: { pose: (f) => pose(motion.point(f).p), copy, clock: motion.clock, lapped: true },
  };
}
// #endregion
