import { STATUS_META, TONE_VAR, type Tone } from "../status";
import { h, type VNode } from "../vnode";
import { drawBox, drawPlane } from "./parts";
import { project, type Vec3 } from "./projection";
import {
  checkHeld,
  checkStatus,
  checkText,
  checkTone,
  checkWord,
  groundAreas,
  groundRound,
  moverTarget,
  routeTrack,
} from "./iso-internal";
import { routeMotion, type IsoRouteProps } from "./route";
import type { IsoCtx, IsoPart, IsoPose } from "./scene";

const INK = "var(--color-ink)";

export interface IsoRoverProps extends IsoRouteProps {
  /**
   * cart = a low cart on wheels that drives the floor (an AMR, a courier). drone = a quadcopter that flies the route
   * at the height of its waypoints, with a faint mark on the floor under it; give them a `z` above what it flies over.
   */
  variant?: "cart" | "drone";
  /** Tone of the crate it carries. Omit for an empty deck. */
  carrying?: Tone;
  /**
   * A press on it selects this id (`onSelect`), wherever it is on its route: a `PanZoom` given the same id as its
   * `spotlight` follows it. It is not a stop for the keyboard (a moving thing is hard to press, and focus would chase
   * it): give the same id a button too (an `isoLabel` with `select`, or a list beside the scene).
   */
  select?: string;
  /**
   * Fix the draw order by hand: a number compared with the middle (x + y + z) of every other object's box, higher
   * drawn in front. A mover given one is drawn once, in that place in the order, instead of following its route
   * through it. Leave it out and the scene works the order out as it moves.
   */
  depth?: number;
  key?: string;
}

/** Cart: length along the way it drives, width across, deck height, ground clearance. */
const CART = { L: 0.62, W: 0.46, H: 0.16, lift: 0.07 };
/** Drone: body, rotor reach and height of the whole craft (with a crate slung under it). */
const DRONE = { body: 0.3, reach: 0.62, H: 0.2 };

/**
 * A mover that follows a route: a cart on the floor (an AMR, a courier between stations, a job in transit) or a
 * drone in the air. It faces the way it is going and moves only while running. The scene draws one copy for each
 * place in the drawing order that its route passes through and shows only the copy for where it is now, so it goes
 * behind and in front of other objects (under a crane beam, round a tower) without any script. Movers that share an
 * aisle drive lanes of their own: offset their routes across it by at least a mover's width and a margin (a cart is
 * 0.46 wide, an agent 0.38), as FactoryFloor does for its rovers, or they drive through each other.
 */
export function isoRover(
  props: IsoRoverProps,
  /**
   * Stopped (its status is not running), stand where it was when it stopped, and set off from there when it runs
   * again, rather than at `progress`: its motion pauses, held by this object (as a stopped belt's crates are), and
   * `attachMotion` brings it back onto the page's clock without a jump. FactoryFloor holds its carts this way. Until it
   * has been seen running it stands where `progress` puts it (without one, where its `delay` does). Share one object between movers that stop together (a
   * convoy): the scene orders them against each other where their `progress` puts them and wherever they stop. Held
   * movers on one cycle are ordered against each other so too when each has an object of its own, where one change
   * stopped them all at once; stopped at moments of their own, only where one stays wholly on one side of the other's
   * route. The scene takes held movers on one cycle to have all run or none: one added stopped, never seen running,
   * beside others that ran and stopped (a cart that joins a stopped convoy) can be drawn in the wrong order with them
   * until it has run. Carts whose `delay` and `progress` put them apart differently move to their clocks' spacing as
   * they first set off, each as little as it can (a `progress` that agrees with `delay` sets them off without a step).
   * Null is as not given.
   */
  { held }: { held?: object } = {},
): IsoPart {
  const { variant = "cart", status = "running", carrying, select, depth, key } = props;
  checkWord("isoRover", "variant", variant, ["cart", "drone"]);
  if (carrying !== undefined) checkTone("isoRover", "carrying", carrying);
  if (select !== undefined) checkText("isoRover", "select", select);
  // before its status is looked up: a word from another vocabulary is named, not a TypeError
  checkStatus("isoRover", "status", status);
  checkHeld("isoRover", held);
  const meta = STATUS_META[status];
  const hold = held != null && !meta.active;
  const motion = routeMotion(hold ? { ...props, status: "running" } : props, "isoRover", {
    held: hold ? held : undefined,
  });
  const drone = variant === "drone";

  /** The box it fills with its centre at `p`, heading along `heading`. */
  const pose = (p: Vec3, heading: "x" | "y"): IsoPose => {
    if (drone) {
      const r = DRONE.reach / 2,
        hang = carrying ? 0.34 : 0;
      return { at: [p[0] - r, p[1] - r, p[2] - hang], size: [DRONE.reach, DRONE.reach, DRONE.H + hang], look: "d" };
    }
    const [l, w] = heading === "x" ? [CART.L, CART.W] : [CART.W, CART.L];
    const tall = CART.lift + CART.H + (carrying ? 0.3 : 0.32); // the mast or the crate, whichever is up
    return { at: [p[0] - l / 2, p[1] - w / 2, p[2]], size: [l, w, tall], look: heading };
  };

  /** One drawing of the rover around the origin, heading along `look`: with `select`, over what a press takes. */
  const body = (ctx: IsoCtx, look: string | undefined): VNode[] => {
    const local = { ...ctx, offset: [0, 0, 0] as Vec3 };
    const heading = look === "y" ? "y" : "x";
    return moverTarget(
      select,
      pose([0, 0, 0], heading),
      local,
      drone ? drawDrone(local, status, meta, carrying) : drawCart(local, heading, status, meta, carrying),
    );
  };

  const here = motion.point(motion.still);
  const copy = (
    show: [number, number][] | null,
    look: string | undefined,
    copyKey: string | undefined,
    laps = 1,
  ): IsoPart => {
    const rest = pose(here.p, here.heading);
    return {
      at: rest.at,
      footprint: [rest.size[0], rest.size[1]],
      height: rest.size[2],
      layer: 0,
      depth,
      key: copyKey,
      render: (ctx) => motion.carrier(ctx, show, body(ctx, look ?? here.heading), undefined, laps),
    };
  };
  // A drone's mark on the floor right under it, so its height reads: a ground marking, under every object, so what
  // the drone flies over covers it as it would its shadow
  const mark: IsoPart | null = drone
    ? {
        at: [here.p[0] - DRONE.reach / 2, here.p[1] - DRONE.reach / 2, 0],
        footprint: [DRONE.reach, DRONE.reach],
        height: 0,
        layer: -1,
        key: key && `${key}-mark`,
        render: (ctx) =>
          motion.ground(ctx, [h("ellipse", { rx: ctx.unit * 0.34, ry: ctx.unit * 0.17, fill: INK, opacity: 0.12 })]),
      }
    : null;
  // the floor it rides over, round the whole route, for a group standing on something that draws it on its top
  if (mark && props.route?.length) groundAreas.set(mark, groundRound(props.route, DRONE.reach / 2));
  const marks = [mark, routeTrack(props, key && `${key}-track`)].filter((p): p is IsoPart => !!p);
  const whole: IsoPart = {
    ...copy(null, pose(here.p, here.heading).look, key),
    apart: marks.length ? marks : undefined,
  };
  // standing still, it is one box where it stands: sorted exactly, like anything else
  if (depth !== undefined || !motion.active) return whole;
  return {
    ...whole,
    travel: {
      pose: (f) => {
        const { p, heading } = motion.point(f);
        return pose(p, heading);
      },
      copy: (show, look, copyKey, laps) => copy(show, look, copyKey, laps),
      clock: motion.clock,
      still: motion.still,
      lapped: true,
    },
  };
}

type Meta = (typeof STATUS_META)[keyof typeof STATUS_META];

function lamp(ctx: IsoCtx, at: Vec3, rise: number, status: string, meta: Meta): VNode[] {
  const [mx, my] = project(at, ctx.unit);
  return [
    h("line", { key: "mast", x1: mx, y1: my, x2: mx, y2: my - rise, stroke: INK, "stroke-width": 1.25 }),
    h("circle", {
      key: "lamp",
      cx: mx,
      cy: my - rise,
      r: 2.2,
      fill: status === "idle" ? "var(--color-surface)" : TONE_VAR[meta.tone],
      stroke: INK,
      "stroke-width": 1,
      class: status === "failed" ? "animate-blink" : undefined,
    }),
  ];
}

function drawCart(ctx: IsoCtx, heading: "x" | "y", status: string, meta: Meta, carrying?: Tone): VNode[] {
  const { unit } = ctx;
  const { L, W, H, lift } = CART;
  const [l, w] = heading === "x" ? [L, W] : [W, L];
  const wheel = unit * 0.085;
  // wheels on the long side the reader sees: the left face when it drives along x, the right face along y
  const wheels = [0.2, 0.8].map((f) => h("circle", { cx: L * unit * f, cy: H * unit, r: wheel, fill: INK }));
  return [
    h("ellipse", { key: "shadow", cx: 0, cy: unit * 0.02, rx: unit * 0.42, ry: unit * 0.2, fill: INK, opacity: 0.14 }),
    {
      ...drawBox(ctx, {
        at: [-l / 2, -w / 2, lift],
        size: [l, w, H],
        tone: meta.tone,
        top: status === "idle" ? "paper" : "tint",
        left: "paper",
        right: "dense",
        decals: heading === "x" ? { left: wheels } : { right: wheels },
      }),
      key: "body",
    },
    carrying && {
      ...drawBox(ctx, {
        at: [-0.15, -0.15, lift + H],
        size: [0.3, 0.3, 0.3],
        tone: carrying,
        top: "tint",
        left: "tint",
        right: "hatch",
      }),
      key: "crate",
    },
    ...lamp(ctx, [-l / 2 + 0.06, -w / 2 + 0.06, lift + H], unit * 0.3, status, meta),
  ].filter(Boolean) as VNode[];
}

function drawDrone(ctx: IsoCtx, status: string, meta: Meta, carrying?: Tone): VNode[] {
  const { unit } = ctx;
  const { body: b, reach, H } = DRONE;
  const r = reach / 2;
  const rotor = 0.15;
  const spin = meta.active;
  const rotors = (
    [
      [-r + rotor, -r + rotor],
      [r - rotor, -r + rotor],
      [-r + rotor, r - rotor],
      [r - rotor, r - rotor],
    ] as const
  ).map(([x, y], i) =>
    drawPlane(ctx, {
      plane: "top",
      at: [x - rotor, y - rotor, H],
      size: [rotor * 2, rotor * 2],
      outline: false,
      fill: "paper",
      decal: [
        h("circle", {
          cx: rotor * unit,
          cy: rotor * unit,
          r: rotor * unit,
          fill: "var(--color-surface)",
          "fill-opacity": 0.6,
          stroke: INK,
          "stroke-width": 1,
        }),
        h(
          "g",
          {
            key: `blade${i}`,
            style: {
              "transform-origin": `${(rotor * unit).toFixed(1)}px ${(rotor * unit).toFixed(1)}px`,
              animation: spin ? `iso-spin ${0.35 + i * 0.03}s linear infinite` : undefined,
            },
          },
          h("line", {
            x1: 1.5,
            y1: rotor * unit,
            x2: rotor * unit * 2 - 1.5,
            y2: rotor * unit,
            stroke: INK,
            "stroke-width": 1.5,
          }),
        ),
      ],
    }),
  );
  const arms = h(
    "g",
    { key: "arms", stroke: INK, "stroke-width": 1.5 },
    [
      [-r + rotor, -r + rotor],
      [r - rotor, r - rotor],
      [r - rotor, -r + rotor],
      [-r + rotor, r - rotor],
    ].map(([x, y]) => {
      const [x1, y1] = project([0, 0, H], unit);
      const [x2, y2] = project([x, y, H], unit);
      return h("line", { x1, y1, x2, y2 });
    }),
  );
  const craft = h(
    "g",
    { key: "craft", style: spin ? { animation: "iso-hover 1.2s ease-in-out infinite" } : undefined },
    carrying && [
      h("line", {
        key: "sling",
        ...pair(project([0, 0, H - 0.1], unit), project([0, 0, 0.02 - 0.04], unit)),
        stroke: INK,
        "stroke-width": 1,
      }),
      {
        ...drawBox(ctx, {
          at: [-0.13, -0.13, -0.32],
          size: [0.26, 0.26, 0.26],
          tone: carrying,
          top: "tint",
          left: "tint",
          right: "hatch",
        }),
        key: "crate",
      },
    ],
    arms,
    {
      ...drawBox(ctx, {
        at: [-b / 2, -b / 2, H - 0.12],
        size: [b, b, 0.1],
        tone: meta.tone,
        top: status === "idle" ? "paper" : "solid",
        right: "dense",
      }),
      key: "body",
    },
    rotors,
    ...lamp(ctx, [b / 2 - 0.04, b / 2 - 0.04, H - 0.02], 0, status, meta).slice(1),
  );
  return [craft];
}

const pair = ([x1, y1]: number[], [x2, y2]: number[]) => ({ x1, y1, x2, y2 });
