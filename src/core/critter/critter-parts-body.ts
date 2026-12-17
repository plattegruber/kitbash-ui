// Torsos and heads. A torso is drawn in the hip's frame (its box ends 1 below the hip); a head in the neck's frame
// (its box ends 1 below the neck, or at the neck for a pod's screen and a cart's mast). Every part paints with
// ctx.paint and ctx.outline and sizes its lines with ctx.line, ctx.feature and ctx.radius, so it is 1 screen pixel and
// token-coloured at every size and in every theme. Level 0 is the silhouette alone; level 1 adds the one or two lines
// that say what it is made of (a seam, a hoop, a collar); level 2 adds the hardware (rivets, vents, screws, stitches).
import { h, type VNode } from "../vnode";
import { critterFix, type CritterBox, type CritterPart, type CritterPartCtx, type CritterPoint } from "./critter-kit";

type C = CritterPartCtx;
type Pt = readonly [number, number];

/** A path written as a template; every number in it goes through critterFix (ctx.fix): path`M${x} ${y}H${x + w}`. */
const path = (text: TemplateStringsArray, ...values: number[]) =>
  text.reduce((out, part, i) => out + part + (i < values.length ? critterFix(values[i], "path") : ""), "");
/** A polygon's points. */
const pts = (c: C, list: readonly Pt[]) => list.map(([x, y]) => `${c.fix(x, "point")},${c.fix(y, "point")}`).join(" ");
/** A short detail stroke: seams, vents, hoops. */
const seam = (c: C, path: string) => h("path", { d: path, ...c.stroke(c.paint.detail, c.line) });
/** A bolt head: a dot in detail. */
const bolt = (c: C, x: number, y: number, r = 0.5) =>
  h("circle", { cx: c.fix(x), cy: c.fix(y), r: c.fix(Math.max(r, c.line * 0.6)), fill: c.paint.detail });
/** A screw: a small face-coloured head with a contour, for the larger plates. */
const screw = (c: C, x: number, y: number, r = 0.6) =>
  h("circle", { cx: c.fix(x), cy: c.fix(y), r: c.fix(Math.max(r, c.line)), ...c.outline(c.paint.face) });
/** Horizontal vent slots, `n` of them, `len` long, starting at x,y and stepping down by `gap`. */
const vents = (c: C, x: number, y: number, n: number, len: number, gap = 1.2) =>
  seam(c, Array.from({ length: n }, (_, i) => path`M${x} ${y + i * gap}h${len}`).join(""));
/** +1 on the critter's own side (`traits.side`), -1 on the other: where one-sided details sit. */
const sideSign = (c: C) => (c.traits.side === "L" ? -1 : 1);
const pointIn = (p: CritterPoint, o: CritterPoint): Pt => [p[0] - o[0], p[1] - o[1]];

/**
 * Shoulder joints for a machine: an axle running into the torso (drawn behind it) and a round cap where the arm hangs
 * (drawn over it), so an arm hanging beside the torso, or from a narrow top, is still fixed to something.
 */
const shoulders = (c: C, r = 1.6) => {
  const at = [c.anchors.shoulderL, c.anchors.shoulderR].map((s) => pointIn(s, c.anchors.hip));
  const mid = c.box.x + c.box.w / 2;
  return {
    behind: at.map(([x, y]) => {
      const inward = x < mid ? 1 : -1;
      return h("rect", {
        x: c.fix(Math.min(x, x + inward * 3.5)),
        y: c.fix(y - 1),
        width: 3.5,
        height: 2,
        ...c.outline(c.paint.shade),
      });
    }),
    front: at.map(([x, y]) => [
      h("circle", { cx: c.fix(x), cy: c.fix(y), r: c.fix(r), ...c.outline(c.paint.shade) }),
      c.lod >= 2 && bolt(c, x, y, 0.4),
    ]),
  };
};

/** Short arcs at a creature's lower flanks: the haunches it sits on. */
const haunches = (c: C, b: CritterBox, inset = 0.14, rise = 0.32) => {
  const bot = b.y + b.h;
  return seam(
    c,
    [-1, 1]
      .map((s) => {
        const x0 = b.x + b.w / 2 + s * (b.w / 2 - b.w * inset);
        return path`M${x0} ${bot - b.h * rise}Q${x0 - s * 1.4} ${bot - b.h * 0.08} ${x0 - s * 3.2} ${bot - 0.6}`;
      })
      .join(""),
  );
};

/** A few short fur ticks: little V notches in detail. */
const fur = (c: C, at: readonly Pt[], size = 0.9) =>
  seam(
    c,
    at
      .map(([x, y]) => path`M${x - size} ${y - size * 0.6}L${x} ${y + size * 0.4}L${x + size} ${y - size * 0.6}`)
      .join(""),
  );

/** The face box, the eye pivot and the mouth pivot, in the head's (neck) frame. */
function faceIn(c: C) {
  const a = c.anchors;
  const [nx, ny] = a.neck;
  const face = { x: a.face.x - nx, y: a.face.y - ny, w: a.face.w, h: a.face.h };
  const eyes = a.eyes ? pointIn(a.eyes, a.neck) : ([face.x + face.w / 2, face.y + face.h * 0.42] as Pt);
  const mouth = a.mouth ? pointIn(a.mouth, a.neck) : ([face.x + face.w / 2, face.y + face.h - 1.4] as Pt);
  return { face, eyes, mouth };
}

/** The shirt every person's torso starts from: a V at the neck, sloped shoulders, straight sides. */
function shirtPath(b: CritterBox, hem = 0, flare = 0) {
  const { x, y, w } = b;
  const cx = x + w / 2;
  const bot = y + b.h + hem;
  return path`M${cx - 2} ${y}L${cx} ${y + 2}L${cx + 2} ${y}L${x + w - 1.6} ${y + 1.5}Q${x + w} ${y + 1.9} ${x + w} ${y + 3.4}L${x + w + flare} ${bot}H${x - flare}L${x} ${y + 3.4}Q${x} ${y + 1.9} ${x + 1.6} ${y + 1.5}Z`;
}

/** Torsos. */
export const BODY_PARTS: readonly CritterPart[] = [
  {
    id: "box",
    weight: 3,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const bot = y + bh;
      const cx = x + w / 2;
      const joints = shoulders(c);
      return [
        joints.behind,
        h("rect", { x, y, width: w, height: bh, rx: c.radius, ...c.outline() }),
        // a skirt plate above the base, screwed at its ends, with a vent in the middle at full detail
        c.lod >= 1 && seam(c, path`M${x + c.line} ${bot - 2.2}H${x + w - c.line}`),
        c.lod >= 2 && [
          screw(c, x + 2.4, bot - 1.1, 0.5),
          screw(c, x + w - 2.4, bot - 1.1, 0.5),
          seam(c, [-1.2, 0, 1.2].map((dx) => path`M${cx + dx} ${bot - 1.7}v${1.2}`).join("")),
        ],
        joints.front,
      ];
    },
  },
  {
    id: "chamfer",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const bot = y + bh;
      const k = Math.min(3, w / 5, bh / 3);
      const corners: Pt[] = [
        [x + k, y],
        [x + w - k, y],
        [x + w, y + k],
        [x + w, bot - k],
        [x + w - k, bot],
        [x + k, bot],
        [x, bot - k],
        [x, y + k],
      ];
      const i = k * 0.5 + 0.5;
      const joints = shoulders(c);
      return [
        joints.behind,
        h("polygon", { points: pts(c, corners), ...c.outline() }),
        // bevels under the top edge and over the bottom one; a bolt in each cut corner at full detail
        c.lod >= 1 &&
          seam(c, path`M${x + k + 0.4} ${y + 1.4}H${x + w - k - 0.4}M${x + k + 0.4} ${bot - 1.4}H${x + w - k - 0.4}`),
        c.lod >= 2 && [
          bolt(c, x + i, y + i),
          bolt(c, x + w - i, y + i),
          bolt(c, x + i, bot - i),
          bolt(c, x + w - i, bot - i),
        ],
        joints.front,
      ];
    },
  },
  {
    id: "capsule",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const bot = y + bh;
      const cx = x + w / 2;
      const r = Math.min(w, bh) / 2;
      const sy = y + bh * 0.62;
      // where the belt meets the rounded ends
      const run = Math.max(0, Math.abs(sy - (y + bh / 2)) - (bh / 2 - r));
      const ex = r - Math.sqrt(Math.max(0, r * r - run * run)) + c.line;
      const joints = shoulders(c);
      return [
        joints.behind,
        h("rect", { x, y, width: w, height: bh, rx: c.fix(r), ...c.outline() }),
        // a belt where the two halves meet, bolted either side, and a hatch below it at full detail
        c.lod >= 1 && seam(c, path`M${x + ex} ${sy}H${x + w - ex}`),
        c.lod >= 2 && [
          bolt(c, x + ex + 1.4, sy + 1.1),
          bolt(c, x + w - ex - 1.4, sy + 1.1),
          bot - sy > 5 &&
            h("rect", {
              x: c.fix(cx - 2),
              y: c.fix(sy + 1.8),
              width: 4,
              height: 1.6,
              rx: c.fix(c.radius / 2),
              ...c.outline(c.paint.shade),
            }),
        ],
        joints.front,
      ];
    },
  },
  {
    id: "hex",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const bot = y + bh;
      const k = Math.min(3, w / 5);
      const joints = shoulders(c);
      return [
        joints.behind,
        h("polygon", {
          points: pts(c, [
            [x + k, y],
            [x + w - k, y],
            [x + w, y + bh / 2],
            [x + w - k, bot],
            [x + k, bot],
            [x, y + bh / 2],
          ]),
          ...c.outline(),
        }),
        // the facets of a nut: two edges running down from the top corners
        c.lod >= 1 && seam(c, path`M${x + k} ${y + c.line}V${bot - c.line}M${x + w - k} ${y + c.line}V${bot - c.line}`),
        c.lod >= 2 && [
          bolt(c, x + k + 1.1, y + 1.2),
          bolt(c, x + w - k - 1.1, y + 1.2),
          bolt(c, x + k + 1.1, bot - 1.2),
          bolt(c, x + w - k - 1.1, bot - 1.2),
          vents(c, x + k * 0.35, y + bh / 2 - 0.6, 2, k * 0.4),
          vents(c, x + w - k * 0.75, y + bh / 2 - 0.6, 2, k * 0.4),
        ],
        joints.front,
      ];
    },
  },
  {
    id: "trapezoid",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const bot = y + bh;
      const cx = x + w / 2;
      const left = (yy: number) => x + 2 * (1 - (yy - y) / bh);
      const by = bot - 2.4;
      const joints = shoulders(c);
      return [
        joints.behind,
        h("polygon", {
          points: pts(c, [
            [x + 2, y],
            [x + w - 2, y],
            [x + w, bot],
            [x, bot],
          ]),
          ...c.outline(),
        }),
        // a footing band, riveted at full detail; a keel line up the middle
        c.lod >= 1 && seam(c, path`M${left(by) + c.line} ${by}H${2 * cx - left(by) - c.line}`),
        c.lod >= 2 && [
          bolt(c, left(by) + 1.6, by + 1.2),
          bolt(c, cx, by + 1.2),
          bolt(c, 2 * cx - left(by) - 1.6, by + 1.2),
          seam(
            c,
            path`M${x + 3.4} ${y + 1.4}L${x + 2.6} ${by - 1.2}M${x + w - 3.4} ${y + 1.4}L${x + w - 2.6} ${by - 1.2}`,
          ),
        ],
        joints.front,
      ];
    },
  },
  {
    id: "barrel",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const bot = y + bh;
      const b = Math.min(1.2, w / 12);
      // the sides bulge: x on the right side at a height ratio t
      const at = (t: number) => x + w - b + 4 * b * t * (1 - t);
      const hoop = (t: number) => {
        const yy = y + bh * t;
        const xr = at(t) - c.line;
        return path`M${2 * (x + w / 2) - xr} ${yy}Q${x + w / 2} ${yy + 1} ${xr} ${yy}`;
      };
      const stave = (s: number) => {
        const sx = x + w / 2 + s * w * 0.24;
        return path`M${sx} ${y + c.line}Q${sx + s * b * 1.2} ${y + bh / 2} ${sx} ${bot - c.line}`;
      };
      const joints = shoulders(c);
      return [
        joints.behind,
        h("path", {
          d: path`M${x + b} ${y}H${x + w - b}Q${x + w + b} ${y + bh / 2} ${x + w - b} ${bot}H${x + b}Q${x - b} ${y + bh / 2} ${x + b} ${y}Z`,
          ...c.outline(),
        }),
        // two hoops round it, and the staves between them at full detail
        c.lod >= 2 && seam(c, stave(-1) + stave(1)),
        c.lod >= 1 && h("path", { d: hoop(0.22) + hoop(0.78), ...c.stroke(c.paint.line, c.line) }),
        c.lod >= 2 && [0.22, 0.78].map((t) => bolt(c, x + w / 2 - w * 0.36, y + bh * t + 0.75, 0.4)),
        joints.front,
      ];
    },
  },
  {
    id: "stacked",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const bot = y + bh;
      const split = y + bh * 0.45;
      const joints = shoulders(c);
      return [
        joints.behind,
        h("rect", {
          x: c.fix(x + 1.5),
          y,
          width: c.fix(w - 3),
          height: c.fix(split - y + 1),
          rx: c.radius,
          ...c.outline(),
        }),
        h("rect", { x, y: c.fix(split), width: w, height: c.fix(bot - split), rx: c.radius, ...c.outline() }),
        // a band on the upper block and vent ticks on the lower one
        c.lod >= 1 && seam(c, path`M${x + 1.5 + c.line} ${y + 1.4}H${x + w - 1.5 - c.line}`),
        c.lod >= 2 && [
          vents(c, x + w - 4.4, split + 1.4, 3, 1.8, 1.1),
          vents(c, x + 2.6, split + 1.4, 3, 1.8, 1.1),
          bolt(c, x + 2.8, y + 0.7 + 1.4),
          bolt(c, x + w - 2.8, y + 0.7 + 1.4),
        ],
        joints.front,
      ];
    },
  },
  {
    id: "crate",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const bot = y + bh;
      const i = 1.5;
      return [
        h("rect", { x, y, width: w, height: bh, rx: c.radius, ...c.outline() }),
        // a frame and a cross brace, nailed at the corners at full detail
        c.lod >= 1 && [
          h("rect", {
            x: c.fix(x + i),
            y: c.fix(y + i),
            width: c.fix(w - 2 * i),
            height: c.fix(bh - 2 * i),
            ...c.stroke(c.paint.detail, c.line),
          }),
          seam(c, path`M${x + i} ${y + i}L${x + w - i} ${bot - i}M${x + w - i} ${y + i}L${x + i} ${bot - i}`),
        ],
        c.lod >= 2 &&
          [
            [x + i / 2 + 0.2, y + i / 2 + 0.2],
            [x + w - i / 2 - 0.2, y + i / 2 + 0.2],
            [x + i / 2 + 0.2, bot - i / 2 - 0.2],
            [x + w - i / 2 - 0.2, bot - i / 2 - 0.2],
          ].map(([px, py]) => bolt(c, px, py)),
      ];
    },
  },
  {
    id: "hopper",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const bot = y + bh;
      const lip = 1.6;
      // the left wall at a height
      const left = (yy: number) => x + 3 * ((yy - y) / bh);
      return [
        h("polygon", {
          points: pts(c, [
            [x - 0.5, y],
            [x + w + 0.5, y],
            [x + w - 3, bot],
            [x + 3, bot],
          ]),
          ...c.outline(),
        }),
        // its open mouth: the dark inside, under a lip
        c.lod >= 1 &&
          h("polygon", {
            points: pts(c, [
              [x + 0.6, y + c.line],
              [x + w - 0.6, y + c.line],
              [x + w - left(y + lip) + x, y + lip],
              [left(y + lip) + 0.3, y + lip],
            ]),
            fill: c.paint.shade,
          }),
        c.lod >= 1 &&
          h("path", {
            d: path`M${left(y + lip) + 0.1} ${y + lip}H${2 * x + w - left(y + lip) - 0.1}`,
            ...c.stroke(c.paint.line, c.line),
          }),
        // ribs down its walls and rivets along the lip at full detail
        c.lod >= 2 && [
          seam(
            c,
            [1 / 3, 2 / 3]
              .map((t) => path`M${x + w * t} ${y + lip + c.line}L${x + 3 + (w - 6) * t} ${bot - c.line}`)
              .join(""),
          ),
          [0.12, 0.5, 0.88].map((t) => bolt(c, x + w * t, y + lip + 1)),
        ],
      ];
    },
  },
  {
    id: "tank",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const bot = y + bh;
      const r = Math.min(bh / 2, w / 2);
      const capX = x + w * 0.7;
      return [
        // the filler cap peeks over the top
        h("rect", { x: c.fix(capX - 1), y: c.fix(y - 1.2), width: 2, height: 2, ...c.outline(c.paint.shade) }),
        h("rect", {
          x: c.fix(capX - 1.6),
          y: c.fix(y - 1.9),
          width: 3.2,
          height: 1,
          rx: c.fix(c.radius / 4),
          ...c.outline(c.paint.shade),
        }),
        h("rect", { x, y, width: w, height: bh, rx: c.fix(r), ...c.outline() }),
        // welds where the domed ends meet the shell; a sight glass and rivets at full detail
        c.lod >= 1 && seam(c, path`M${x + r} ${y + c.line}V${bot - c.line}M${x + w - r} ${y + c.line}V${bot - c.line}`),
        c.lod >= 2 && [
          h("rect", {
            x: c.fix(x + r + 1.3),
            y: c.fix(y + bh * 0.3),
            width: 1.6,
            height: c.fix(bh * 0.45),
            rx: 0.8,
            ...c.outline(c.paint.face),
          }),
          h("rect", {
            x: c.fix(x + r + 1.3),
            y: c.fix(y + bh * 0.52),
            width: 1.6,
            height: c.fix(bh * 0.23),
            rx: 0.8,
            fill: c.paint.shade,
          }),
          [0.25, 0.5, 0.75].flatMap((t) => [
            bolt(c, x + r - 0.9, y + bh * t, 0.4),
            bolt(c, x + w - r + 0.9, y + bh * t, 0.4),
          ]),
        ],
      ];
    },
  },
  {
    id: "bean",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const bot = y + bh;
      const cx = x + w / 2;
      const mid = y + bh * 0.5;
      return [
        h("path", {
          d: path`M${x} ${mid}C${x} ${y + bh * 0.12} ${x + w * 0.12} ${y} ${cx - w * 0.2} ${y}Q${cx - w * 0.06} ${y} ${cx} ${y + 1}Q${cx + w * 0.06} ${y} ${cx + w * 0.2} ${y}C${x + w * 0.88} ${y} ${x + w} ${y + bh * 0.12} ${x + w} ${mid}C${x + w} ${y + bh * 0.9} ${x + w * 0.8} ${bot} ${cx} ${bot}C${x + w * 0.2} ${bot} ${x} ${y + bh * 0.9} ${x} ${mid}Z`,
          ...c.outline(),
        }),
        c.lod >= 1 && haunches(c, c.box, 0.1, 0.36),
        c.lod >= 2 &&
          fur(c, [
            [x + 1.6, mid - 1.2],
            [x + w - 1.6, mid - 1.2],
          ]),
      ];
    },
  },
  {
    id: "loaf",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const bot = y + bh;
      const rx = w * 0.35;
      const ry = Math.min(rx, bh * 0.6);
      const r = c.radius;
      return [
        h("path", {
          d: path`M${x} ${y + ry}A${rx} ${ry} ${0} ${0} ${1} ${x + rx} ${y}H${x + w - rx}A${rx} ${ry} ${0} ${0} ${1} ${x + w} ${y + ry}V${bot - r}Q${x + w} ${bot} ${x + w - r} ${bot}H${x + r}Q${x} ${bot} ${x} ${bot - r}Z`,
          ...c.outline(),
        }),
        c.lod >= 1 && haunches(c, c.box, 0.1, 0.34),
        // three scores across its crust, either side of the head
        c.lod >= 2 &&
          seam(
            c,
            [-1, 1]
              .map((s) => {
                const sx = x + w / 2 + s * w * 0.36;
                return path`M${sx - s * 0.9} ${y + ry * 0.45}l${s * 1.4} ${1.2}`;
              })
              .join(""),
          ),
      ];
    },
  },
  {
    id: "pear",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const bot = y + bh;
      const cx = x + w / 2;
      const t = w * 0.34;
      return [
        h("path", {
          d: path`M${cx - t + 1.2} ${y}H${cx + t - 1.2}Q${cx + t} ${y} ${cx + t + 0.2} ${y + 1.2}C${cx + t + 0.6} ${y + bh * 0.4} ${x + w} ${y + bh * 0.42} ${x + w} ${y + bh * 0.7}C${x + w} ${y + bh * 0.95} ${x + w * 0.78} ${bot} ${cx} ${bot}C${x + w * 0.22} ${bot} ${x} ${y + bh * 0.95} ${x} ${y + bh * 0.7}C${x} ${y + bh * 0.42} ${cx - t - 0.6} ${y + bh * 0.4} ${cx - t - 0.2} ${y + 1.2}Q${cx - t} ${y} ${cx - t + 1.2} ${y}Z`,
          ...c.outline(),
        }),
        c.lod >= 1 && haunches(c, c.box, 0.08, 0.3),
        c.lod >= 2 &&
          fur(c, [
            [x + w * 0.16, y + bh * 0.6],
            [x + w * 0.84, y + bh * 0.6],
          ]),
      ];
    },
  },
  {
    id: "fluff",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const bot = y + bh;
      const i = 1.6;
      const L = x + i;
      const R = x + w - i;
      const T = y + i;
      const B = bot - 0.6;
      const n = Math.max(2, Math.round(w / 4));
      const m = Math.max(2, Math.round((B - T) / 4));
      // bumps along a run, bulging outward (clockwise), each a half circle on its chord
      const bumps = (from: Pt, to: Pt, count: number) => {
        let out = "";
        for (let k = 1; k <= count; k++) {
          const px = from[0] + ((to[0] - from[0]) * k) / count;
          const py = from[1] + ((to[1] - from[1]) * k) / count;
          const chord = Math.hypot(to[0] - from[0], to[1] - from[1]) / count;
          out += path`A${chord * 0.55} ${chord * 0.55} ${0} ${0} ${1} ${px} ${py}`;
        }
        return out;
      };
      return [
        h("path", {
          d:
            path`M${L} ${B}` +
            bumps([L, B], [L, T], m) +
            bumps([L, T], [R, T], n) +
            bumps([R, T], [R, B], m) +
            path`Q${x + w / 2} ${bot + 0.9} ${L} ${B}Z`,
          ...c.outline(),
        }),
        // tufts in the fluff
        c.lod >= 1 &&
          seam(
            c,
            [-1, 1]
              .map((s) => {
                const sx = x + w / 2 + s * (w / 2 - 3.2);
                return path`M${sx} ${bot - 4}q${s * 1.2} ${0.4} ${s * 1.4} ${1.8}`;
              })
              .join(""),
          ),
        c.lod >= 2 &&
          seam(
            c,
            [-1, 1]
              .map((s) => {
                const sx = x + w / 2 + s * (w / 2 - 3);
                return path`M${sx} ${T + 3.2}q${s * 1} ${0.3} ${s * 1.2} ${1.5}`;
              })
              .join(""),
          ),
      ];
    },
  },
  {
    id: "shell",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const bot = y + bh;
      const rim = 1.8;
      const base = bot - rim + 0.4;
      const ry = base - y;
      const cx = x + w / 2;
      const dome = (k: number) =>
        path`M${cx - (w / 2) * k} ${base}A${(w / 2) * k} ${ry * k} ${0} ${0} ${1} ${cx + (w / 2) * k} ${base}`;
      const joints = shoulders(c);
      return [
        joints.behind,
        h("path", { d: dome(1) + "Z", ...c.outline() }),
        // the shell's rings, and the plates between them at full detail
        c.lod >= 1 && seam(c, dome(0.66)),
        c.lod >= 2 &&
          seam(
            c,
            [-0.62, -0.25, 0.25, 0.62]
              .map((t) => {
                const a = Math.acos(t);
                const ix = cx + (w / 2) * 0.66 * Math.cos(a);
                const iy = base - ry * 0.66 * Math.sin(a);
                const ox = cx + (w / 2) * Math.cos(a) * 0.97;
                const oy = base - ry * Math.sin(a) * 0.97;
                return path`M${ix} ${iy}L${ox} ${oy}`;
              })
              .join(""),
          ),
        // its rim, a lip it rests on
        h("rect", {
          x: c.fix(x - 0.6),
          y: c.fix(bot - rim),
          width: c.fix(w + 1.2),
          height: rim,
          rx: c.fix(Math.min(c.radius, rim / 2)),
          ...c.outline(c.paint.shade),
        }),
        joints.front,
      ];
    },
  },
  {
    id: "drop",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const bot = y + bh;
      const cx = x + w / 2;
      const ry = Math.min(w / 2, bh * 0.55);
      const cy = bot - ry;
      const s = sideSign(c);
      return [
        h("path", {
          d: path`M${cx} ${y}C${cx + w * 0.16} ${y + (cy - y) * 0.45} ${x + w} ${cy - ry * 0.75} ${x + w} ${cy}A${w / 2} ${ry} ${0} ${0} ${1} ${x} ${cy}C${x} ${cy - ry * 0.75} ${cx - w * 0.16} ${y + (cy - y) * 0.45} ${cx} ${y}Z`,
          ...c.outline(),
        }),
        // a seed's seam down one side, and speckles at full detail
        c.lod >= 1 &&
          seam(
            c,
            path`M${cx - s * w * 0.18} ${cy - ry * 0.55}Q${cx - s * w * 0.36} ${cy + ry * 0.2} ${cx - s * w * 0.14} ${bot - 1}`,
          ),
        c.lod >= 2 && [
          bolt(c, cx + s * w * 0.28, cy + ry * 0.25, 0.35),
          bolt(c, cx + s * w * 0.2, cy + ry * 0.5, 0.35),
          bolt(c, cx + s * w * 0.34, cy + ry * 0.55, 0.35),
        ],
      ];
    },
  },
  {
    id: "shirt",
    weight: 3,
    draw: (c) => {
      const b = c.box;
      const cx = b.x + b.w / 2;
      const bot = b.y + b.h;
      return [
        h("path", { d: shirtPath(b), ...c.outline() }),
        // a pointed collar either side of the V; buttons down the placket at full detail
        c.lod >= 1 &&
          h("path", {
            d: path`M${cx - 2} ${b.y + 0.1}L${cx - 3.1} ${b.y + 2.6}L${cx - 0.5} ${b.y + 2.3}M${cx + 2} ${b.y + 0.1}L${cx + 3.1} ${b.y + 2.6}L${cx + 0.5} ${b.y + 2.3}`,
            ...c.stroke(c.paint.line, c.line),
          }),
        c.lod >= 2 && [
          seam(c, path`M${cx} ${b.y + 2.4}V${bot - c.line}`),
          [0.45, 0.72].map((t) => bolt(c, cx + 0.8, b.y + b.h * t, 0.4)),
          seam(c, path`M${b.x + c.line} ${bot - 1.6}H${b.x + b.w - c.line}`),
        ],
      ];
    },
  },
  {
    id: "coat",
    weight: 2,
    draw: (c) => {
      const b = c.box;
      const cx = b.x + b.w / 2;
      const hem = 2.2;
      const bot = b.y + b.h + hem;
      const s = sideSign(c);
      return [
        h("path", { d: shirtPath(b, hem, 1), ...c.outline() }),
        // lapels from the neck down to the chest, and the opening below them
        h("path", {
          d: path`M${cx - 2} ${b.y + 0.1}L${cx - 3.4} ${b.y + 2.4}L${cx} ${b.y + 5.6}L${cx + 3.4} ${b.y + 2.4}L${cx + 2} ${b.y + 0.1}`,
          ...c.stroke(c.paint.line, c.line),
        }),
        c.lod >= 1 && h("path", { d: path`M${cx} ${b.y + 5.6}V${bot}`, ...c.stroke(c.paint.line, c.line) }),
        // buttons, a breast pocket and hip pocket slits at full detail
        c.lod >= 2 && [
          [0.55, 0.8].map((t) => bolt(c, cx - 1, b.y + b.h * t, 0.45)),
          seam(c, path`M${cx - s * (b.w * 0.36)} ${bot - 4}h${s * 2.6}M${cx + s * (b.w * 0.12)} ${bot - 4}h${s * 2.6}`),
        ],
      ];
    },
  },
  {
    id: "hoodie",
    weight: 2,
    draw: (c) => {
      const b = c.box;
      const cx = b.x + b.w / 2;
      const bot = b.y + b.h;
      // the hood, down behind the head: a little wider than it, so it shows round the jaw
      const hw = c.anchors.head.w / 2 + 1.2;
      const up = Math.min(c.anchors.head.h * 0.55, 8);
      return [
        h("path", {
          d: path`M${cx - hw} ${b.y + 2}C${cx - hw - 0.4} ${b.y - up} ${cx + hw + 0.4} ${b.y - up} ${cx + hw} ${b.y + 2}Z`,
          ...c.outline(c.paint.shade),
        }),
        h("path", { d: shirtPath(b), ...c.outline() }),
        // the pocket across the front and the ribbed hem
        c.lod >= 1 && [
          h("path", {
            d: path`M${cx - b.w * 0.3} ${bot - 1.3}L${cx - b.w * 0.22} ${bot - 4.4}H${cx + b.w * 0.22}L${cx + b.w * 0.3} ${bot - 1.3}`,
            ...c.stroke(c.paint.line, c.line),
          }),
          seam(c, path`M${b.x + c.line} ${bot - 1.3}H${b.x + b.w - c.line}`),
        ],
        // drawstrings and ribbing at full detail
        c.lod >= 2 && [
          seam(c, path`M${cx - 1.3} ${b.y + 1.6}v${3.2}M${cx + 1.3} ${b.y + 1.6}v${3.6}`),
          seam(
            c,
            Array.from(
              { length: Math.floor(b.w / 1.6) - 1 },
              (_, k) => path`M${b.x + 1.2 + k * 1.6} ${bot - 1.1}v${0.9}`,
            ).join(""),
          ),
        ],
      ];
    },
  },
  {
    id: "overalls",
    weight: 2,
    draw: (c) => {
      const b = c.box;
      const cx = b.x + b.w / 2;
      const bot = b.y + b.h;
      const bw = b.w * 0.5;
      const waist = bot - 3.6;
      return [
        h("path", { d: shirtPath(b), ...c.outline() }),
        // the bib and the trousers it hangs from, on two straps
        h("path", {
          d: path`M${cx - bw / 2} ${b.y + 3}H${cx + bw / 2}V${waist}H${b.x + b.w}V${bot}H${b.x}V${waist}H${cx - bw / 2}Z`,
          ...c.outline(c.paint.shade),
        }),
        h("path", {
          d: path`M${b.x + 1.8} ${b.y + 1.4}L${cx - bw / 2 + 0.6} ${b.y + 3}M${b.x + b.w - 1.8} ${b.y + 1.4}L${cx + bw / 2 - 0.6} ${b.y + 3}`,
          ...c.stroke(c.paint.line, c.feature),
        }),
        c.lod >= 1 && seam(c, path`M${cx} ${waist + 0.8}V${bot - c.line}`),
        c.lod >= 2 && [
          screw(c, cx - bw / 2 + 0.9, b.y + 3.9, 0.45),
          screw(c, cx + bw / 2 - 0.9, b.y + 3.9, 0.45),
          seam(
            c,
            path`M${b.x + 1} ${waist + 1.2}q${1.2} ${0.8} ${2.4} ${0}M${b.x + b.w - 1} ${waist + 1.2}q${-1.2} ${0.8} ${-2.4} ${0}`,
          ),
        ],
      ];
    },
  },
];

/** Ears for a person: half ovals at the sides, at the eyes' height, drawn before the head. */
const humanEars = (c: C, inset = 0) => {
  const { x, w } = c.box;
  const { eyes } = faceIn(c);
  const ey = eyes[1] + 0.6;
  return [-1, 1].map((s) => {
    const ex = x + w / 2 + s * (w / 2 - inset);
    return [
      h("ellipse", { cx: c.fix(ex), cy: c.fix(ey), rx: 1.5, ry: 1.9, ...c.outline() }),
      c.lod >= 2 && seam(c, path`M${ex + s * 0.5} ${ey - 0.9}q${s * 0.6} ${0.9} ${0} ${1.8}`),
    ];
  });
};

/** A nose between the eyes and the mouth, from full detail. */
const nose = (c: C, kind: "dot" | "hook" | "line") => {
  const { eyes, mouth } = faceIn(c);
  const nx = eyes[0];
  const ny = (eyes[1] + mouth[1]) / 2 + 0.2;
  if (kind === "dot") return bolt(c, nx, ny, 0.45);
  if (kind === "hook") return seam(c, path`M${nx} ${ny - 1.3}L${nx - 0.7} ${ny + 0.4}H${nx + 0.3}`);
  return seam(c, path`M${nx} ${ny - 1}V${ny + 0.5}`);
};

/** Ear bolts on a machine's head: small shade plates at the sides. */
const earBolts = (c: C, x: number, w: number, y: number, hgt: number) => {
  const ear = Math.min(2.8, hgt * 0.3);
  return [x - 1.3, x + w - 0.7].map((ex) =>
    h("rect", {
      x: c.fix(ex),
      y: c.fix(y - ear / 2),
      width: 2,
      height: c.fix(ear),
      rx: c.fix(c.radius / 2),
      ...c.outline(c.paint.shade),
    }),
  );
};

/** A mast from the neck up to a cart's head, on a collar where it meets the body. */
const mast = (c: C): (VNode | false)[] => {
  const { y, h: bh } = c.box;
  const top = y + bh;
  return [
    h("rect", { x: -0.9, y: c.fix(top - 0.5), width: 1.8, height: c.fix(-top + 0.5), ...c.outline(c.paint.shade) }),
    c.lod >= 1 && seam(c, path`M${-0.9} ${top * 0.35}h${1.8}M${-0.9} ${top * 0.7}h${1.8}`),
    h("rect", { x: -2.2, y: -1.2, width: 4.4, height: 2, rx: c.fix(c.radius / 2), ...c.outline() }),
  ];
};

/** Heads. */
export const HEAD_PARTS: readonly CritterPart[] = [
  {
    id: "box",
    weight: 3,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      return [
        // ear bolts first, so the head's contour sits over them
        c.lod >= 1 && earBolts(c, x, w, y + bh * 0.42, bh),
        h("rect", { x, y, width: w, height: bh, rx: c.radius, ...c.outline() }),
        c.lod >= 2 && [screw(c, x + 1.4, y + 1.4, 0.45), screw(c, x + w - 1.4, y + 1.4, 0.45)],
      ];
    },
  },
  {
    id: "chamfer",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const bot = y + bh;
      const k = Math.min(2.5, w / 5, bh / 4);
      return [
        // cheek plates, set back
        c.lod >= 1 &&
          [-1, 1].map((s) => {
            const ex = x + w / 2 + s * (w / 2);
            return h("polygon", {
              points: pts(c, [
                [ex - s * 0.4, y + bh * 0.3],
                [ex + s * 1.4, y + bh * 0.38],
                [ex + s * 1.4, y + bh * 0.62],
                [ex - s * 0.4, y + bh * 0.7],
              ]),
              ...c.outline(c.paint.shade),
            });
          }),
        h("polygon", {
          points: pts(c, [
            [x + k, y],
            [x + w - k, y],
            [x + w, y + k],
            [x + w, bot - k],
            [x + w - k, bot],
            [x + k, bot],
            [x, bot - k],
            [x, y + k],
          ]),
          ...c.outline(),
        }),
        // a brow plate over the face, bolted at its ends at full detail
        c.lod >= 2 && [
          seam(c, path`M${x + k} ${y + 1.3}H${x + w - k}`),
          bolt(c, x + k * 0.55 + 0.3, y + k * 0.55 + 0.3, 0.4),
          bolt(c, x + w - k * 0.55 - 0.3, y + k * 0.55 + 0.3, 0.4),
        ],
      ];
    },
  },
  {
    id: "dome",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const R = Math.min(bh * 0.5, w / 2);
      const r = Math.min(c.radius, bh / 4);
      const bot = y + bh;
      return [
        h("path", {
          d: path`M${x} ${bot - r}V${y + R}A${w / 2} ${R} ${0} ${0} ${1} ${x + w} ${y + R}V${bot - r}Q${x + w} ${bot} ${x + w - r} ${bot}H${x + r}Q${x} ${bot} ${x} ${bot - r}Z`,
          ...c.outline(),
        }),
        // the join between the dome and its collar, riveted at full detail
        c.lod >= 1 && seam(c, path`M${x + c.line} ${y + R}H${x + w - c.line}`),
        c.lod >= 2 && [
          [0.14, 0.86].map((t) => bolt(c, x + w * t, y + R + 1, 0.45)),
          seam(
            c,
            path`M${x + w * 0.64} ${y + R * 0.32}A${w * 0.32} ${R * 0.7} ${0} ${0} ${1} ${x + w * 0.82} ${y + R * 0.72}`,
          ),
        ],
      ];
    },
  },
  {
    id: "wide",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const hh = bh - 2;
      return [
        // a short neck block under the wide head
        h("rect", { x: -2.5, y: c.fix(y + hh - 1), width: 5, height: c.fix(bh - hh + 1), ...c.outline(c.paint.shade) }),
        c.lod >= 1 &&
          [-1, 1].map((s) =>
            h("circle", {
              cx: c.fix(x + w / 2 + s * (w / 2 + 1.5)),
              cy: c.fix(y + hh * 0.48),
              r: 1.3,
              ...c.outline(c.paint.shade),
            }),
          ),
        h("rect", { x: c.fix(x - 1.5), y, width: c.fix(w + 3), height: c.fix(hh), rx: c.radius, ...c.outline() }),
        // a seam across the brow and vents at the jaw at full detail
        c.lod >= 2 && [
          seam(c, path`M${x - 1.5 + c.line} ${y + 1.4}H${x + w + 1.5 - c.line}`),
          vents(c, x - 0.3, y + hh - 2.6, 2, 1.5, 1),
          vents(c, x + w - 1.2, y + hh - 2.6, 2, 1.5, 1),
        ],
      ];
    },
  },
  {
    id: "monitor",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const top = bh - 1.6;
      return [
        // a short stand down to the neck
        h("rect", {
          x: -2,
          y: c.fix(y + top - 0.5),
          width: 4,
          height: c.fix(bh - top + 0.5),
          ...c.outline(c.paint.shade),
        }),
        h("rect", { x, y, width: w, height: c.fix(top), rx: c.radius, ...c.outline() }),
        h("rect", {
          x: c.fix(x + 1.6),
          y: c.fix(y + 1.6),
          width: c.fix(w - 3.2),
          height: c.fix(top - 3.2),
          rx: c.fix(c.radius / 2),
          ...c.outline(c.paint.shade),
        }),
        // glare on the glass; a power light and a grille on the bezel at full detail
        c.lod >= 1 &&
          h("path", {
            d: path`M${x + w - 4.2} ${y + 2.4}l${1.6} ${-0}M${x + w - 3} ${y + 3.4}l${0.6} ${0}`,
            ...c.stroke(c.paint.face, c.line),
          }),
        c.lod >= 2 && [bolt(c, x + w - 1.6, y + top - 0.8, 0.4), seam(c, path`M${x + 1.6} ${y + top - 0.8}h${2.2}`)],
      ];
    },
  },
  {
    id: "screen",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      return [
        // a bezel round the glass
        h("rect", {
          x: c.fix(x - 1),
          y: c.fix(y - 1),
          width: c.fix(w + 2),
          height: c.fix(bh + 2),
          rx: c.fix(c.radius * 1.5),
          ...c.outline(),
        }),
        h("rect", { x, y, width: w, height: bh, rx: c.radius, ...c.outline(c.paint.shade) }),
        // glare in the corner of the glass, and screws in the bezel at full detail
        c.lod >= 1 &&
          h("path", {
            d: path`M${x + w - 3.4} ${y + 1.2}L${x + w - 1.2} ${y + 3.4}M${x + w - 5} ${y + 1.2}L${x + w - 4.3} ${y + 1.9}`,
            ...c.stroke(c.paint.face, c.line),
          }),
        c.lod >= 2 &&
          [
            [x - 0.3, y - 0.3],
            [x + w + 0.3, y - 0.3],
            [x - 0.3, y + bh + 0.3],
            [x + w + 0.3, y + bh + 0.3],
          ].map(([px, py]) => bolt(c, px, py, 0.35)),
      ];
    },
  },
  {
    id: "porthole",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const cx = x + w / 2;
      const cy = y + bh / 2;
      const r = Math.min(w, bh) / 2 - 0.5;
      const R = r + 1.2;
      return [
        h("circle", { cx: c.fix(cx), cy: c.fix(cy), r: c.fix(R), ...c.outline() }),
        h("circle", { cx: c.fix(cx), cy: c.fix(cy), r: c.fix(r), ...c.outline(c.paint.shade) }),
        // glare on the glass, and bolts round the ring at full detail
        c.lod >= 1 &&
          h("path", {
            d: path`M${cx + r * 0.38} ${cy - r * 0.72}A${r * 0.8} ${r * 0.8} ${0} ${0} ${1} ${cx + r * 0.74} ${cy - r * 0.34}`,
            ...c.stroke(c.paint.face, c.line),
          }),
        c.lod >= 2 &&
          [45, 135, 225, 315].map((deg) => {
            const a = (deg * Math.PI) / 180;
            return bolt(c, cx + Math.cos(a) * (r + 0.6), cy + Math.sin(a) * (r + 0.6), 0.35);
          }),
      ];
    },
  },
  {
    id: "round",
    weight: 3,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const { eyes } = faceIn(c);
      return [
        h("ellipse", {
          cx: c.fix(x + w / 2),
          cy: c.fix(y + bh / 2),
          rx: c.fix(w / 2),
          ry: c.fix(bh / 2),
          ...c.outline(),
        }),
        // blush under the eyes
        c.lod >= 1 &&
          seam(
            c,
            [-1, 1]
              .map((s) => {
                const bx = eyes[0] + s * w * 0.31;
                const by = eyes[1] + bh * 0.16;
                return path`M${bx - 0.9} ${by + 0.5}l${0.7} ${-1}M${bx + 0.1} ${by + 0.5}l${0.7} ${-1}`;
              })
              .join(""),
          ),
      ];
    },
  },
  {
    id: "wide-round",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const rx = w / 2 + 1.5;
      const ry = bh / 2 - 0.4;
      const cx = x + w / 2;
      const cy = y + 0.4 + ry;
      return [
        h("ellipse", { cx: c.fix(cx), cy: c.fix(cy), rx: c.fix(rx), ry: c.fix(ry), ...c.outline() }),
        // full cheeks, and whisker pores in them at full detail
        c.lod >= 1 &&
          seam(
            c,
            [-1, 1]
              .map(
                (s) =>
                  path`M${cx + s * (rx - 2.6)} ${cy + ry * 0.05}Q${cx + s * (rx - 4.2)} ${cy + ry * 0.45} ${cx + s * (rx - 2.6)} ${cy + ry * 0.75}`,
              )
              .join(""),
          ),
        c.lod >= 2 &&
          [-1, 1].flatMap((s) => [
            bolt(c, cx + s * (rx - 4.4), cy + ry * 0.3, 0.3),
            bolt(c, cx + s * (rx - 5.4), cy + ry * 0.42, 0.3),
          ]),
      ];
    },
  },
  {
    id: "muzzle",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const { mouth } = faceIn(c);
      const mx = mouth[0];
      const my = Math.min(mouth[1] - 0.4, y + bh - bh * 0.2);
      const mrx = w * 0.25;
      const mry = bh * 0.175;
      return [
        h("ellipse", {
          cx: c.fix(x + w / 2),
          cy: c.fix(y + bh / 2),
          rx: c.fix(w / 2),
          ry: c.fix(bh / 2),
          ...c.outline(),
        }),
        h("ellipse", {
          cx: c.fix(mx),
          cy: c.fix(my),
          rx: c.fix(mrx),
          ry: c.fix(mry),
          ...c.stroke(c.paint.detail, c.line),
          fill: c.paint.face,
        }),
        // whiskers out past the cheeks, from their pores, at full detail
        c.lod >= 2 && [
          [-1, 1].flatMap((s) => [
            bolt(c, mx + s * mrx * 0.5, my - 0.2, 0.3),
            bolt(c, mx + s * mrx * 0.7, my + 0.7, 0.3),
          ]),
          seam(
            c,
            [-1, 1]
              .map(
                (s) =>
                  path`M${mx + s * (mrx + 0.6)} ${my - 0.3}L${x + w / 2 + s * (w / 2 + 1.8)} ${my - 1.2}M${mx + s * (mrx + 0.6)} ${my + 0.6}L${x + w / 2 + s * (w / 2 + 1.8)} ${my + 1}`,
              )
              .join(""),
          ),
        ],
      ];
    },
  },
  {
    id: "owl",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const cx = x + w / 2;
      const { eyes } = faceIn(c);
      const ey = eyes[1];
      return [
        // brow tufts, up and out from the top corners
        [-1, 1].map((s) =>
          h("polygon", {
            points: pts(c, [
              [cx + s * w * 0.16, y + bh * 0.08],
              [cx + s * w * 0.48, y - 2.6],
              [cx + s * w * 0.44, y + bh * 0.32],
            ]),
            ...c.outline(),
          }),
        ),
        h("ellipse", { cx: c.fix(cx), cy: c.fix(y + bh / 2), rx: c.fix(w / 2), ry: c.fix(bh / 2), ...c.outline() }),
        // the facial disc: a brow that dips to a point over the beak
        c.lod >= 1 &&
          seam(
            c,
            path`M${cx - w * 0.44} ${ey - 1.2}Q${cx - w * 0.26} ${ey - bh * 0.32} ${cx} ${ey - 0.4}Q${cx + w * 0.26} ${ey - bh * 0.32} ${cx + w * 0.44} ${ey - 1.2}`,
          ),
        c.lod >= 2 &&
          fur(
            c,
            [
              [cx - w * 0.3, y + bh * 0.84],
              [cx, y + bh * 0.9],
              [cx + w * 0.3, y + bh * 0.84],
            ],
            0.7,
          ),
      ];
    },
  },
  {
    id: "round-head",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      return [
        c.lod >= 1 && humanEars(c, 0.4),
        h("ellipse", {
          cx: c.fix(x + w / 2),
          cy: c.fix(y + bh / 2),
          rx: c.fix(w / 2),
          ry: c.fix(bh / 2),
          ...c.outline(),
        }),
        c.lod >= 2 && nose(c, "dot"),
      ];
    },
  },
  {
    id: "long-head",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const lw = w - 1.4;
      const lx = x + 0.7;
      const { mouth } = faceIn(c);
      return [
        c.lod >= 1 && humanEars(c, 0.9),
        h("rect", { x: c.fix(lx), y, width: c.fix(lw), height: bh, rx: c.fix(lw * 0.45), ...c.outline() }),
        c.lod >= 2 && [nose(c, "hook"), seam(c, path`M${mouth[0] - 1} ${mouth[1] + 1.6}q${1} ${0.6} ${2} ${0}`)],
      ];
    },
  },
  {
    id: "square-head",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const bot = y + bh;
      return [
        c.lod >= 1 && humanEars(c, 0.2),
        h("rect", { x, y, width: w, height: bh, rx: 3, ...c.outline() }),
        // a jaw line at the corners of the chin
        c.lod >= 2 && [
          nose(c, "line"),
          seam(
            c,
            path`M${x + 1.2} ${bot - 3.2}q${0.4} ${1.6} ${1.8} ${2.2}M${x + w - 1.2} ${bot - 3.2}q${-0.4} ${1.6} ${-1.8} ${2.2}`,
          ),
        ],
      ];
    },
  },
  {
    id: "sensor",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const { eyes } = faceIn(c);
      return [
        mast(c),
        c.lod >= 1 &&
          [-1, 1].map((s) =>
            h("rect", {
              x: c.fix(s < 0 ? x - 1.2 : x + w - 0.6),
              y: c.fix(y + bh * 0.3),
              width: 1.8,
              height: c.fix(bh * 0.4),
              rx: 0.6,
              ...c.outline(c.paint.shade),
            }),
          ),
        h("rect", { x, y, width: w, height: bh, rx: c.radius, ...c.outline() }),
        // the window its eyes look through
        h("rect", {
          x: c.fix(eyes[0] - w * 0.36),
          y: c.fix(eyes[1] - bh * 0.3),
          width: c.fix(w * 0.72),
          height: c.fix(bh * 0.6),
          rx: c.fix(Math.min(bh * 0.3, c.radius * 1.5)),
          ...c.outline(c.paint.shade),
        }),
        c.lod >= 2 && vents(c, x + w / 2 - 1.2, y + 0.9, 1, 2.4),
      ];
    },
  },
  {
    id: "camera",
    weight: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const s = sideSign(c);
      const cy = y + bh / 2;
      const bx = s > 0 ? x + w - 0.5 : x + 0.5 - 3;
      const end = s > 0 ? bx + 3 : bx;
      return [
        mast(c),
        // a viewfinder on top, at the back
        c.lod >= 1 &&
          h("rect", {
            x: c.fix(x + w / 2 - s * w * 0.3 - 1.6),
            y: c.fix(y - 1.4),
            width: 3.2,
            height: 1.8,
            rx: 0.5,
            ...c.outline(c.paint.shade),
          }),
        // the lens barrel out to the side, with its glass at the end
        h("rect", {
          x: c.fix(bx),
          y: c.fix(cy - bh * 0.3),
          width: 3,
          height: c.fix(bh * 0.6),
          rx: 0.6,
          ...c.outline(),
        }),
        h("rect", { x, y, width: w, height: bh, rx: c.radius, ...c.outline() }),
        h("rect", {
          x: c.fix(end - 0.6),
          y: c.fix(cy - bh * 0.34),
          width: 1.2,
          height: c.fix(bh * 0.68),
          rx: 0.5,
          ...c.outline(c.paint.shade),
        }),
        c.lod >= 2 && [
          seam(c, path`M${bx + (s > 0 ? 1.2 : 1.8)} ${cy - bh * 0.3 + c.line}V${cy + bh * 0.3 - c.line}`),
          bolt(c, x + w / 2 + s * (w / 2 - 1.4), y + 1.3, 0.45),
        ],
      ];
    },
  },
];
