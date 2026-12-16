// Props (what a hand holds, drawn with the grip at 0,0 and +y down) and corner marks (a pose's signal at small
// sizes, drawn in a 10×10 box in ink lines only). "?", "!" and "z" are paths, never text.
//
// Props are drawn from md up and must read in a hand at lg, where one drawing unit is one screen pixel: each has a
// silhouette of its own (a jaw, a claw, a feather, a cable, a pennant), fills from the paint, and fine detail only at
// lod 2, spaced by `line` so it never closes up. A prop that follows the forearm (`upright: false`) points along +y,
// away from the elbow; +x is away from the body on either hand.
//
// Marks sit in a 7 px (sm) to 16 px (xl) tag. Their main stroke is `feature`; anything inside an outline is drawn
// at `line` or left out at lod 0, and a few are solid shapes with a hole cut out (fill-rule evenodd), which stay
// sharp when a stroke would close up. A mark that spins (gear, hourglass, globe) is centred on 5,5.
import { h, type VNode } from "../vnode";
import type { CritterMark, CritterPartCtx, CritterProp } from "./critter-kit";

type Pt = readonly [number, number];

/** A fine detail line in ink-3: the ruled lines on a page, a tape seam. */
const rule = (c: CritterPartCtx, d: string) => h("path", { d, ...c.stroke(c.paint.detail, c.line) });

/** Evenly spaced rows between `top` and `bottom`, never closer than about two lines apart, at most `max`. */
function rows(c: CritterPartCtx, top: number, bottom: number, max: number): number[] {
  const gap = Math.max(1.5, c.line * 2.4);
  const n = Math.max(1, Math.min(max, Math.floor((bottom - top) / gap) + 1));
  return Array.from({ length: n }, (_, i) => c.fix(top + i * gap, "prop row"));
}

/** A path whose points are given as [x, y] pairs, turned by `deg` about 0,0 (clockwise, as on screen). */
const turned =
  (c: CritterPartCtx, deg: number) =>
  (strings: TemplateStringsArray, ...pts: Pt[]): string => {
    const a = (deg * Math.PI) / 180;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    return strings.reduce((out, s, i) => {
      const p = pts[i];
      if (!p) return out + s;
      return `${out}${s}${c.fix(p[0] * cos - p[1] * sin, "prop x")} ${c.fix(p[0] * sin + p[1] * cos, "prop y")}`;
    }, "");
  };

/** Things a hand can hold; those marked `tool` may be a critter's signature tool. */
export const CRITTER_PROPS: Readonly<Record<string, CritterProp>> = {
  // ── tools: they follow the forearm, the working end beyond the hand ──
  wrench: {
    tool: true,
    upright: false,
    weight: 3,
    draw: (c) => [
      h("rect", { x: -0.8, y: -1.4, width: 1.6, height: 6.6, rx: 0.6, ...c.outline() }),
      // an open jaw: a ring with a bite out of its far side
      h("path", {
        d: "M-0.8 4.4A2.4 2.4 0 0 0 -0.85 9.06V7.2H0.85V9.06A2.4 2.4 0 0 0 0.8 4.4Z",
        ...c.outline(c.paint.shade),
      }),
      c.lod >= 2 && rule(c, "M0 -0.2V3.4"),
    ],
  },
  hammer: {
    tool: true,
    upright: false,
    weight: 2,
    draw: (c) => [
      h("rect", { x: -0.75, y: -1.6, width: 1.5, height: 7.4, rx: 0.6, ...c.outline() }),
      // the head: a striking face out from the body, a split claw curling back toward it
      h("path", {
        d: "M-1.2 5H2.5V4.7H3.7V8.7H2.5V8.4H-1.2V7.2Q-3.2 7 -4 4.4Q-2.6 5.6 -1.2 5.6Z",
        ...c.outline(c.paint.shade),
      }),
      c.lod >= 2 && rule(c, "M2.5 5V8.4M-1.4 6.4Q-2.9 6.3 -3.6 5.2"),
    ],
  },
  screwdriver: {
    tool: true,
    upright: false,
    weight: 2,
    draw: (c) => [
      h("path", { d: "M0 2.4V7.2", ...c.stroke(c.paint.line, c.feature) }),
      h("path", { d: "M-0.75 7H0.75L0.5 8.2H-0.5Z", fill: c.paint.line }),
      h("rect", { x: -1.25, y: -2.4, width: 2.5, height: 4.9, rx: 1, ...c.outline(c.paint.shade) }),
      c.lod >= 2 && rule(c, "M-0.45 -1.5V1.6M0.45 -1.5V1.6"),
    ],
  },
  quill: {
    tool: true,
    upright: false,
    weight: 2,
    draw: (c) => {
      // drawn along its own axis, then tipped out: the nib to the page, the feather up past the hand
      const q = turned(c, 26);
      return [
        h("path", { d: q`M${[0, 4]}L${[-0.55, 1.8]}L${[0.55, 1.8]}Z`, fill: c.paint.line }),
        h("path", {
          d: q`M${[0, -0.4]}Q${[-2.6, -3.8]} ${[-0.1, -8.6]}Q${[1.9, -4.2]} ${[0, -0.4]}Z`,
          ...c.outline(),
        }),
        h("path", { d: q`M${[0, 1.9]}L${[0, -7.6]}`, ...c.stroke(c.paint.line, c.line) }),
        c.lod >= 2 &&
          rule(
            c,
            q`M${[0, -2.2]}L${[-1.1, -3]}M${[0, -3.9]}L${[-1.3, -4.9]}M${[0, -5.6]}L${[-0.9, -6.6]}M${[0, -3]}L${[0.8, -3.8]}M${[0, -4.9]}L${[0.8, -5.8]}`,
          ),
      ];
    },
  },
  "soldering-iron": {
    tool: true,
    upright: false,
    weight: 1,
    draw: (c) => [
      // the cable out of the back of the handle, in a lazy curl
      h("path", {
        d: "M0 -2.6C0 -4.4 -2.6 -4.2 -2.4 -5.9C-2.2 -7.3 0.3 -6.9 0.1 -8.7",
        ...c.stroke(c.paint.line, c.line),
      }),
      h("rect", { x: -1.2, y: -2.8, width: 2.4, height: 5.2, rx: 1, ...c.outline(c.paint.shade) }),
      h("rect", { x: -0.7, y: 2.4, width: 1.4, height: 1.4, ...c.outline() }),
      h("path", { d: "M0 3.8V6.6", ...c.stroke(c.paint.line, c.feature) }),
      h("path", { d: "M-0.45 6.4H0.45L0 8.2Z", fill: c.paint.line }),
      c.lod >= 2 && rule(c, "M-1.2 -1.4H1.2M-1.2 -0.2H1.2M-1.2 1H1.2"),
      // a wisp off the hot tip
      c.lod >= 2 && rule(c, "M0.9 8.4Q1.9 8.9 1.4 9.7Q0.9 10.4 1.8 10.9"),
    ],
  },

  // ── held up: kept upright, the grip at the bottom so the hand shows under it ──
  page: {
    draw: (c) => [
      h("path", { d: "M-2.9 -7.6H1.3L2.9 -6V1H-2.9Z", ...c.outline() }),
      h("path", { d: "M1.3 -7.6V-6H2.9", ...c.outline(c.paint.shade) }),
      rule(
        c,
        rows(c, -5.6, -0.6, 4)
          .map((y, i) => `M-2 ${y}H${i % 2 ? 1.2 : 1.9}`)
          .join(""),
      ),
    ],
  },
  pencil: {
    upright: false,
    draw: (c) => [
      h("path", { d: "M-0.8 -1.8H0.8V3.8L0 5.8L-0.8 3.8Z", ...c.outline() }),
      h("rect", { x: -0.8, y: -3, width: 1.6, height: 1.2, rx: 0.5, ...c.outline(c.paint.shade) }),
      h("path", { d: "M-0.36 4.9L0 5.8L0.36 4.9Z", fill: c.paint.line }),
      h("path", { d: "M-0.8 3.8H0.8", ...c.stroke(c.paint.line, c.line) }),
      c.lod >= 2 && rule(c, "M0 -1.6V3.6M-0.8 -1.2H0.8"),
    ],
  },
  magnifier: {
    draw: (c) => [
      h("rect", { x: -0.8, y: -2.2, width: 1.6, height: 4.2, rx: 0.6, fill: c.paint.line }),
      h("circle", { cx: 0, cy: -5.1, r: 3, ...c.outline(c.paint.shade), "stroke-width": c.feature }),
      c.lod >= 2 && h("path", { d: "M-1.7 -5.5A1.9 1.9 0 0 1 -0.5 -6.9", ...c.stroke(c.paint.face, c.feature) }),
    ],
  },
  beaker: {
    draw: (c) => [
      h("path", {
        d: "M-1.3 -6.4H1.3M-0.85 -6.4V-3.4L-3 0.9Q-3.4 1.9 -2.3 1.9H2.3Q3.4 1.9 3 0.9L0.85 -3.4V-6.4",
        ...c.outline(),
      }),
      // what is in it: the bottom third, a level line across
      h("path", { d: "M-2.1 -0.6H2.1L2.6 0.6Q2.9 1.3 2.1 1.3H-2.1Q-2.9 1.3 -2.6 0.6Z", fill: c.paint.shade }),
      rule(c, "M-2.1 -0.6H2.1"),
      c.lod >= 2 && h("circle", { cx: -0.6, cy: -1.9, r: 0.45, ...c.stroke(c.paint.detail, c.line) }),
      c.lod >= 2 && h("circle", { cx: 0.4, cy: -3, r: 0.3, ...c.stroke(c.paint.detail, c.line) }),
    ],
  },
  box: {
    draw: (c) => [
      // a parcel turned a little: front, top and side
      h("path", { d: "M-4.8 -6.8L-3 -8.8H6L4.2 -6.8Z", ...c.outline(c.paint.shade) }),
      h("path", { d: "M4.2 -6.8L6 -8.8V-1L4.2 1Z", ...c.outline(c.paint.shade) }),
      h("rect", { x: -4.8, y: -6.8, width: 9, height: 7.8, ...c.outline() }),
      // the tape over the top and down the front
      rule(c, "M-0.3 -6.8V-2.4M0.9 -8.8L-0.3 -6.8"),
      c.lod >= 2 && h("rect", { x: 1.2, y: -1.8, width: 2.2, height: 1.6, ...c.stroke(c.paint.detail, c.line) }),
    ],
  },
  clipboard: {
    draw: (c) => [
      h("rect", { x: -3, y: -7.6, width: 6, height: 8.6, rx: 0.6, ...c.outline(c.paint.shade) }),
      h("rect", { x: -2.2, y: -6.4, width: 4.4, height: 6.6, ...c.outline() }),
      h("rect", { x: -1.3, y: -8.3, width: 2.6, height: 1.6, rx: 0.4, fill: c.paint.line }),
      ...rows(c, -4.9, -0.8, 3).map((y) =>
        h("g", { key: `row:${y}` }, [
          c.lod >= 2 &&
            h("path", {
              d: `M-1.5 ${y}L-1.1 ${c.fix(y + 0.4)}L-0.4 ${c.fix(y - 0.5)}`,
              ...c.stroke(c.paint.line, c.line),
            }),
          rule(c, `M${c.lod >= 2 ? 0.2 : -1.4} ${y}H1.4`),
        ]),
      ),
    ],
  },
  mug: {
    draw: (c) => [
      h("path", { d: "M1.8 -4.4H2.6Q4 -4.4 4 -2.6Q4 -0.8 2.4 -0.8H1.8", ...c.stroke(c.paint.line, c.feature) }),
      h("path", { d: "M-2.4 -5.4H2V0.2Q2 1 1.2 1H-1.6Q-2.4 1 -2.4 0.2Z", ...c.outline() }),
      h("path", { d: "M-2.4 -5.4H2V-4.4H-2.4Z", ...c.outline(c.paint.shade) }),
      c.lod >= 2 && rule(c, "M-2.4 -1.6H2"),
      // steam
      c.lod >= 2 && rule(c, "M-1 -6.4Q-1.7 -7.3 -1 -8.2Q-0.3 -9.1 -1 -10M0.8 -6.6Q0.1 -7.4 0.8 -8.2"),
    ],
  },
  flag: {
    draw: (c) => [
      h("path", { d: "M0.4 -10.2Q3.8 -9.6 7.6 -7.9Q3.8 -6.4 0.4 -5.2Z", ...c.outline(c.paint.shade) }),
      c.lod >= 2 && rule(c, "M0.8 -7.7Q3.2 -7.7 5.4 -7.9"),
      h("path", { d: "M0 2V-9.8", ...c.stroke(c.paint.line, c.feature) }),
      h("circle", { cx: 0, cy: -10.3, r: 0.75, fill: c.paint.line }),
    ],
  },
};

/** An ink stroke at `feature` (or `width`): how most marks draw. */
const ink = (c: CritterPartCtx, d: string, width = c.feature) => h("path", { d, ...c.stroke(c.paint.line, width) });
const dot = (c: CritterPartCtx, cx: number, cy: number, r = 0.9) => h("circle", { cx, cy, r, fill: c.paint.line });
/** A solid ink shape; inner subpaths cut holes. */
const solid = (c: CritterPartCtx, d: string): VNode => h("path", { d, fill: c.paint.line, "fill-rule": "evenodd" });
/** A circle as a path: inside a `solid` it cuts a hole. */
const ring = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}A${r} ${r} 0 1 0 ${cx + r} ${cy}A${r} ${r} 0 1 0 ${cx - r} ${cy}Z`;

/** A gear of `teeth` teeth about 5,5: a solid with a hub hole, so it stays a gear at 7 px. */
function gearPath(c: CritterPartCtx, teeth: number, outer: number, root: number, hole: number): string {
  const step = (Math.PI * 2) / teeth;
  const at = (a: number, r: number) =>
    `${c.fix(5 + Math.cos(a) * r, "gear x")} ${c.fix(5 + Math.sin(a) * r, "gear y")}`;
  let d = "";
  for (let i = 0; i < teeth; i++) {
    const a = i * step - Math.PI / 2;
    d += `${i ? "L" : "M"}${at(a - step * 0.32, root)}L${at(a - step * 0.18, outer)}L${at(a + step * 0.18, outer)}L${at(a + step * 0.32, root)}`;
  }
  return `${d}Z${ring(5, 5, hole)}`;
}

/** Corner marks: the pose's signal at small sizes. */
export const CRITTER_MARKS: Readonly<Record<string, CritterMark>> = {
  thought: (c) =>
    (c.lod === 0 ? [1.6, 5, 8.4] : [2.2, 5, 7.8]).map((x, i) =>
      h("g", { key: `dot:${i}`, style: c.loop("beat", { period: 1.2, beat: i / 3 }) }, dot(c, x, 5.2, 1.1)),
    ),
  bubble: (c) => [
    ink(c, "M2.6 1.8H7.4Q8.6 1.8 8.6 3V5.6Q8.6 6.8 7.4 6.8H4.8L2.6 8.6V6.8Q1.4 6.8 1.4 5.6V3Q1.4 1.8 2.6 1.8Z"),
    c.lod >= 2 && ink(c, "M3.4 3.8H6.6M3.4 5H5.4", c.line),
  ],
  gear: (c) => solid(c, gearPath(c, c.lod === 0 ? 6 : 8, 4.3, 3.2, c.lod === 0 ? 1.5 : 1.4)),
  hourglass: (c) =>
    c.lod === 0
      ? [ink(c, "M2.4 1.6H7.6M2.4 8.4H7.6"), solid(c, "M3.2 2.2H6.8L5 5L6.8 7.8H3.2L5 5Z")]
      : [
          ink(c, "M2.4 1.6H7.6M2.4 8.4H7.6"),
          ink(c, "M3.3 1.8Q3.3 3.9 5 5Q6.7 3.9 6.7 1.8M3.3 8.2Q3.3 6.1 5 5Q6.7 6.1 6.7 8.2", c.line),
          solid(c, "M3.8 8.1Q4.1 6.8 5 6.3Q5.9 6.8 6.2 8.1ZM4.3 3.1H5.7Q5.5 3.9 5 4.3Q4.5 3.9 4.3 3.1Z"),
        ],
  question: (c) => [ink(c, "M3.3 3.5Q3.3 1.6 5 1.6Q6.8 1.6 6.8 3.3Q6.8 4.6 5 5.3V6.3"), dot(c, 5, 8.3, 0.95)],
  bang: (c) => [ink(c, "M5 1.6V6.2"), dot(c, 5, 8.3, 0.95)],
  page: (c) => [
    ink(c, "M2.6 1.4H5.8L7.4 3V8.6H2.6Z"),
    c.lod >= 1 && ink(c, "M5.8 1.4V3H7.4", c.line),
    ink(c, c.lod === 0 ? "M4 5.4H6" : "M3.9 4.6H6.1M3.9 6.6H6.1", c.line),
  ],
  pencil: (c) => [
    ink(c, "M6.4 1.8 8.2 3.6 3.8 8 1.6 8.4 2 6.2Z"),
    c.lod >= 1 && ink(c, "M5.2 3 7 4.8", c.line),
    c.lod >= 2 && solid(c, "M1.6 8.4 1.8 7.2 2.8 8.2Z"),
  ],
  magnifier: (c) => [
    h("circle", { cx: 4.2, cy: 4.2, r: 2.6, ...c.stroke(c.paint.line, c.feature) }),
    ink(c, "M6.2 6.2 8.4 8.4", c.feature * 1.35),
    c.lod >= 2 && ink(c, "M2.9 4A1.4 1.4 0 0 1 4 2.9", c.line),
  ],
  terminal: (c) =>
    c.lod < 2
      ? ink(c, "M1.8 2.6 4.8 5 1.8 7.4M5.6 7.6H8.4")
      : [
          h("rect", { x: 1, y: 1.6, width: 8, height: 6.8, rx: 0.9, ...c.stroke(c.paint.line, c.line) }),
          ink(c, "M2.8 3.8 4.6 5.2 2.8 6.6M5.4 6.7H7.3"),
        ],
  // below lod 2 the rim is thin too, or the lines inside close up into a dark ball
  globe: (c) => {
    const big = c.lod === 2;
    const r = big ? 3.6 : 4;
    return [
      h("circle", { cx: 5, cy: 5, r, ...c.stroke(c.paint.line, big ? c.feature : c.line * 1.2) }),
      h("ellipse", { cx: 5, cy: 5, rx: big ? 1.5 : 1.9, ry: r, ...c.stroke(c.paint.line, c.line) }),
      ink(c, big ? "M1.4 5H8.6" : "M1 5H9", c.line),
      big && ink(c, "M2 3.2H8M2 6.8H8", c.line),
    ];
  },
  branch: (c) =>
    c.lod === 0
      ? [
          ink(c, "M3 2.4V7.6M3 6.4Q3 4.2 7 4.2", c.line),
          dot(c, 3, 2.2, 1.6),
          dot(c, 3, 7.8, 1.6),
          dot(c, 7.2, 4.2, 1.6),
        ]
      : [
          ink(c, "M3 3.4V6.6M3 6.2Q3 4.4 5.9 4.4"),
          h("circle", { cx: 3, cy: 2.3, r: 1.1, ...c.stroke(c.paint.line, c.feature) }),
          h("circle", { cx: 3, cy: 7.7, r: 1.1, ...c.stroke(c.paint.line, c.feature) }),
          h("circle", { cx: 7, cy: 4.4, r: 1.1, ...c.stroke(c.paint.line, c.feature) }),
        ],
  beaker: (c) => [
    ink(c, "M3.6 1.5H6.4M4.2 1.5V4.1L2 7.6Q1.6 8.5 2.6 8.5H7.4Q8.4 8.5 8 7.6L5.8 4.1V1.5"),
    solid(c, "M3.1 6.1H6.9L7.6 7.4Q7.9 8 7.2 8H2.8Q2.1 8 2.4 7.4Z"),
    c.lod >= 2 && h("circle", { cx: 5.4, cy: 4.9, r: 0.45, ...c.stroke(c.paint.line, c.line) }),
  ],
  wrench: (c) => ink(c, "M6.47 1.81A1.9 1.9 0 1 0 8.19 3.53M4.96 5.04 2 8", c.feature * 1.25),
  box: (c) => [
    c.lod === 0
      ? solid(c, "M1.2 1.4H8.8V3.6H1.2ZM2 4.8H8V8.6H2ZM4 5.8V7.2H6V5.8Z")
      : [ink(c, "M1.4 1.8H8.6V4H1.4Z"), ink(c, "M2 4V8.4H8V4"), ink(c, "M4.2 5.6H5.8", c.line)],
  ],
  check: (c) => ink(c, "M2.2 5.2 4.2 7.2 7.9 2.8", c.feature * 1.15),
  zz: (c) => [
    ink(c, "M1.6 4.6H5.2L1.6 8.4H5.2"),
    ink(c, "M5.8 1.6H8.4L5.8 4.4H8.4", c.lod === 0 ? c.feature : c.line * 1.2),
  ],
  clock: (c) => [
    h("circle", { cx: 5, cy: 5, r: 3.9, ...c.stroke(c.paint.line, c.feature) }),
    ink(c, "M5 5V2.4M5 5 6.9 6.1", c.lod === 0 ? c.line : c.feature),
    c.lod >= 2 && dot(c, 5, 5, 0.5),
  ],
};
