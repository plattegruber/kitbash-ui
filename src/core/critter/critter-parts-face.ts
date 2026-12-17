// Eyes, mouths and toppers: the parts that carry most of a critter's personality. Eyes are drawn about their pivot
// (box: the face, centred there) and always through ctx.eyes, so every style does every expression. Mouths draw their
// housing, then ctx.mouth. Toppers stand on the crown (box: the head, relative to the crown, so its top edge is y 0);
// a topper marked `behind` (ears, horns) is painted before the head, so the head's outline covers its root.
import { h, type VInput, type VNode } from "../vnode";
import type { CritterEyes, CritterEyeSocket, CritterPart, CritterPartCtx } from "./critter-kit";

type Ctx = CritterPartCtx;
type Pt = readonly [number, number];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** A path from commands and numbers, every number rounded and checked. */
const d = (c: Ctx, ...bits: (string | number)[]) =>
  bits.map((b) => (typeof b === "number" ? c.fix(b, "path") : b)).join(" ");
/** Polygon points, every number rounded and checked. */
const pts = (c: Ctx, list: readonly Pt[]) =>
  list.map(([x, y]) => `${c.fix(x, "point")},${c.fix(y, "point")}`).join(" ");
/** +1 when its one-sided details sit on the right, −1 on the left. */
const dirOf = (c: Ctx) => (c.traits.side === "L" ? -1 : 1);
/** Both sides, for the symmetric pieces of a topper. */
const SIDES = [-1, 1] as const;

// ── Eyes ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Eye spacing and size for a face: seeded a little per critter, so two dotted faces still differ. */
const eyeGeometry = (c: Ctx) => {
  const s = c.fix(c.box.w * (0.22 + 0.06 * c.rng()));
  const e = c.fix(clamp(c.box.h * 0.18, 1.2, 2.4));
  return { s, e };
};
/** Two sockets at ±s, never so big that they touch. */
const pair = (c: Ctx, s: number, rx: number, ry: number, shape: CritterEyeSocket["shape"]): CritterEyeSocket[] => {
  const fit = Math.max(1, s - 0.9);
  const x = c.fix(Math.min(rx, fit));
  const y = c.fix(shape === "square" ? Math.min(ry, fit) : ry);
  return [
    { cx: -s, cy: 0, rx: x, ry: y, shape },
    { cx: s, cy: 0, rx: x, ry: y, shape },
  ];
};

/** Where a looking pupil sits in its socket: the expressions that show one. */
const LOOK: Partial<Record<CritterEyes, (s: CritterEyeSocket) => Pt>> = {
  open: () => [0, 0],
  up: (s) => [0, -0.35 * s.ry],
  down: (s) => [0, 0.35 * s.ry],
  side: (s) => [0.35 * s.rx, 0],
};
/**
 * Sockets with a pupil bigger than ctx.eyes draws (`scale` of the socket's short radius), for a creature's soft look.
 * Only while the expression shows a pupil (open, half, up, down, side): every other expression is ctx.eyes's own.
 */
function bigPupils(c: Ctx, sockets: readonly CritterEyeSocket[], scale: number): VNode[] {
  const half = c.pose.eyes === "half";
  const look = half ? LOOK.open : LOOK[c.pose.eyes];
  if (!look) return c.eyes(sockets, "dot");
  const f = c.fix;
  return sockets.flatMap((s) => {
    const [dx, dy] = look(s);
    const p = f(Math.min(s.rx, s.ry) * scale, "pupil");
    const x = f(s.cx + dx);
    const y = f(s.cy + dy);
    const socket = h("ellipse", {
      cx: f(s.cx),
      cy: f(s.cy),
      rx: f(s.rx, "eye rx"),
      ry: f(s.ry, "eye ry"),
      ...c.outline(c.paint.face),
    });
    // half: the lid covers the top of the eye, so only the pupil's lower half shows under a lid line
    if (half)
      return [
        socket,
        h("path", { d: d(c, "M", x - p, y, "A", p, p, 0, 0, 0, x + p, y, "Z"), fill: c.paint.line }),
        h("path", { d: d(c, "M", s.cx - s.rx, s.cy, "H", s.cx + s.rx), ...c.stroke(c.paint.line, c.feature) }),
      ];
    return [
      socket,
      h("circle", { cx: x, cy: y, r: p, fill: c.paint.line }),
      c.lod === 2 && h("circle", { cx: f(x - p * 0.38), cy: f(y - p * 0.38), r: f(p * 0.34), fill: c.paint.face }),
    ].filter((n): n is VNode => !!n);
  });
}

/** Eyes. */
export const EYES_PARTS: readonly CritterPart[] = [
  {
    // two ink dots: the plainest face, seeded a little bigger or smaller
    id: "dots",
    weight: 3,
    draw: (c) => {
      const { s, e } = eyeGeometry(c);
      const r = c.fix(Math.max(1.2, e * (0.92 + 0.22 * c.rng())));
      return c.eyes(pair(c, s, r, r, "none"), "dot");
    },
  },
  {
    // square sockets with pixel pupils: a terminal looking back
    id: "squares",
    weight: 2,
    draw: (c) => {
      const { s, e } = eyeGeometry(c);
      const r = c.fix(Math.max(1.3, e * 1.08));
      return c.eyes(pair(c, s, r, r, "square"), "pixel");
    },
  },
  {
    // a dark band across the face with bar pupils behind it; a glare tick up close
    id: "visor",
    weight: 2,
    draw: (c) => {
      const { s, e } = eyeGeometry(c);
      const f = c.fix;
      const vw = f(c.box.w * 0.84);
      const vh = f(Math.max(c.box.h * 0.38, e * 2 + c.line * 2));
      const x = f(-vw / 2);
      const y = f(-vh / 2);
      return [
        h("rect", { x, y, width: vw, height: vh, rx: f(Math.min(c.radius, vh / 2)), ...c.outline(c.paint.shade) }),
        c.lod >= 2 &&
          h("path", {
            d: d(
              c,
              "M",
              x + 1.3,
              y + vh * 0.62,
              "L",
              x + 2.1,
              y + vh * 0.25,
              "M",
              x + 2.3,
              y + vh * 0.62,
              "L",
              x + 2.7,
              y + vh * 0.42,
            ),
            ...c.stroke(c.paint.detail, c.line),
          }),
        ...c.eyes(pair(c, s, f(e * 0.9), f(e * 0.9), "none"), "bar"),
      ];
    },
  },
  {
    // one big eye in a bezel: a camera that has become a face
    id: "lens",
    weight: 1,
    draw: (c) => {
      const f = c.fix;
      const r = f(Math.min(c.box.h * 0.36, c.box.w * 0.3));
      return [
        // a bezel ring round the one big eye, with four screws from lg
        c.lod >= 1 && h("circle", { cx: 0, cy: 0, r: f(r + 1), ...c.outline(c.paint.shade) }),
        c.lod >= 2 &&
          [45, 135, 225, 315].map((a) =>
            h("circle", {
              cx: f(Math.cos((a * Math.PI) / 180) * (r + 0.5)),
              cy: f(Math.sin((a * Math.PI) / 180) * (r + 0.5)),
              r: f(Math.max(0.3, c.line * 0.6)),
              fill: c.paint.line,
            }),
          ),
        ...c.eyes([{ cx: 0, cy: 0, rx: r, ry: r, shape: "round" }], "ring"),
      ];
    },
  },
  {
    // long thin bars, seeded stern, level or soft: the same slit reads three ways
    id: "slits",
    weight: 2,
    draw: (c) => {
      const { s, e } = eyeGeometry(c);
      const tilt = [7, 0, 0, -7][Math.floor(c.rng() * 4)];
      // a wide slit grows a round socket: keep the bar inside it
      const wide = c.pose.eyes === "wide";
      const rx = c.fix(wide ? e : e * 1.5);
      const ry = c.fix(wide ? e : e * 0.8);
      return pair(c, s, rx, ry, "none").map((sock, i) =>
        h("g", { transform: `rotate(${i === 0 ? tilt : -tilt} ${sock.cx} ${sock.cy})` }, c.eyes([sock], "bar")),
      );
    },
  },
  {
    // pixel pupils, no sockets: a screen drawing a face
    id: "pixel",
    weight: 2,
    draw: (c) => {
      const { s, e } = eyeGeometry(c);
      const r = c.fix(Math.max(1.8, e * 1.5));
      return c.eyes(pair(c, s, r, r, "none"), "pixel");
    },
  },
  {
    // eyes on stalks that stand above the head: a snail's curiosity
    id: "stalks",
    weight: 1,
    draw: (c) => {
      const { s, e } = eyeGeometry(c);
      const f = c.fix;
      const top = c.box.y + 0.8;
      const tip = f(-0.5 * c.box.h - 3);
      const r = f(clamp(e, 1.3, 2));
      const sx = f(Math.max(s, r + 0.9));
      return [
        SIDES.map((k) =>
          h("path", {
            d: d(c, "M", k * sx * 0.45, top, "Q", k * sx * 1.15, (top + tip) / 2, k * sx, tip + r * 0.8),
            ...c.stroke(c.paint.line, c.lod === 0 ? c.feature : c.line * 1.25),
          }),
        ),
        c.lod >= 1 &&
          SIDES.map((k) =>
            h("ellipse", { cx: f(k * sx * 0.45), cy: f(top), rx: 1, ry: 0.6, ...c.outline(c.paint.shade) }),
          ),
        ...c.eyes(
          [
            { cx: -sx, cy: tip, rx: r, ry: r, shape: "round" },
            { cx: sx, cy: tip, rx: r, ry: r, shape: "round" },
          ],
          "dot",
        ),
      ];
    },
  },
  {
    // tall whites with a pupil: a creature's eyes
    id: "ovals",
    weight: 3,
    draw: (c) => {
      const { s, e } = eyeGeometry(c);
      const ry = c.fix(Math.min(e * 1.25, c.box.h * 0.32));
      return bigPupils(c, pair(c, s, c.fix(e * 0.9), ry, "round"), 0.62);
    },
  },
  {
    // small dots set wide apart, with a catch-light up close: a mouse, a sparrow
    id: "beady",
    weight: 2,
    draw: (c) => {
      const { s, e } = eyeGeometry(c);
      const f = c.fix;
      const r = f(clamp(e * 0.62, 1, 1.15));
      const sx = f(Math.min(s * 1.12, c.box.w / 2 - r - 0.6));
      const out: VInput[] = [...c.eyes(pair(c, sx, r, r, "none"), "dot")];
      // the catch-light follows the pupil wherever the expression puts it
      const at: Partial<Record<string, Pt>> = { open: [0, 0], up: [0, 0], down: [0, 0.2 * r], side: [0.2 * r, 0] };
      const shift = at[c.pose.eyes];
      if (c.lod === 2 && shift)
        for (const k of SIDES)
          out.push(
            h("circle", {
              cx: f(k * sx + shift[0] - r * 0.35),
              cy: f(shift[1] - r * 0.35),
              r: f(Math.max(0.35, r * 0.32)),
              fill: c.paint.face,
            }),
          );
      return out;
    },
  },
  {
    // dots behind round or square frames, with a bridge, and temples from md
    id: "specs",
    weight: 2,
    draw: (c) => {
      const { s, e } = eyeGeometry(c);
      const f = c.fix;
      const ring = f(clamp(e + 0.9, 1.6, s - 0.5));
      const r = f(clamp(Math.min(e, ring - 0.7), 0.9, 2));
      const square = c.rng() < 0.35;
      const frames = SIDES.map((k) =>
        square
          ? h("rect", {
              x: f(k * s - ring),
              y: f(-ring * 0.85),
              width: f(ring * 2),
              height: f(ring * 1.7),
              rx: f(Math.min(c.radius, ring * 0.5)),
              ...c.outline(c.paint.face),
            })
          : h("circle", { cx: f(k * s), cy: 0, r: ring, ...c.outline(c.paint.face) }),
      );
      return [
        c.lod >= 1 &&
          h("path", {
            d: SIDES.map((k) => d(c, "M", k * (s + ring), -0.3, "L", k * (c.box.w / 2 + 1.5), -0.9)).join(""),
            ...c.stroke(c.paint.line, c.line),
          }),
        frames,
        h("path", {
          d: d(c, "M", -s + ring * 0.92, -0.35, "Q", 0, -ring * 0.75, s - ring * 0.92, -0.35),
          ...c.stroke(c.paint.line, c.line),
        }),
        ...c.eyes(pair(c, s, r, r, "none"), "dot"),
      ];
    },
  },
];

// ── Mouths ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Mouths. */
export const MOUTH_PARTS: readonly CritterPart[] = [
  { id: "none", weight: 1, draw: () => null },
  {
    // the pose's mouth alone, seeded a little wider or narrower
    id: "line",
    weight: 3,
    draw: (c) => c.mouth(c.box.w * (0.34 + 0.12 * c.rng())),
  },
  {
    // a slotted housing the mouth is drawn over
    id: "grille",
    weight: 2,
    draw: (c) => {
      const f = c.fix;
      const mw = f(c.box.w * 0.4);
      const gh = 3;
      return [
        h("rect", {
          x: f(-mw / 2 - 0.6),
          y: f(-gh / 2),
          width: f(mw + 1.2),
          height: gh,
          rx: f(c.radius / 2),
          ...c.outline(c.paint.shade),
        }),
        c.lod >= 1 &&
          h("path", {
            d: [-0.25, 0, 0.25].map((t) => `M${f(t * mw)} ${f(-gh / 2 + 0.6)}V${f(gh / 2 - 0.6)}`).join(""),
            ...c.stroke(c.paint.detail, c.line),
          }),
        ...c.mouth(mw),
      ];
    },
  },
  {
    // teeth: two fangs under a flat mouth, a toothy grin, a top row when it opens
    id: "teeth",
    weight: 2,
    draw: (c) => {
      const f = c.fix;
      const mw = f(c.box.w * 0.42);
      const hw = f(mw / 2);
      const thin = c.stroke(c.paint.line, c.line);
      switch (c.pose.mouth) {
        case "flat": {
          const fx = f(Math.max(0.9, mw * 0.22));
          return [
            SIDES.map((k) =>
              h("polygon", {
                points: pts(c, [
                  [k * fx - 0.7, 0],
                  [k * fx + 0.7, 0],
                  [k * fx, 1.4],
                ]),
                ...c.outline(c.paint.face),
              }),
            ),
            ...c.mouth(mw),
          ];
        }
        case "smile": {
          const deep = f(Math.max(1.6, mw * 0.4));
          return [
            h("path", { d: d(c, "M", -hw, -0.5, "H", hw, "Q", 0, deep * 1.6, -hw, -0.5, "Z"), ...c.outline() }),
            c.lod >= 1 &&
              h("path", {
                d: d(
                  c,
                  "M",
                  -hw * 0.75,
                  0.45,
                  "H",
                  hw * 0.75,
                  "M",
                  -hw * 0.3,
                  -0.5,
                  "V",
                  deep * 0.7,
                  "M",
                  hw * 0.3,
                  -0.5,
                  "V",
                  deep * 0.7,
                ),
                ...thin,
              }),
            h("path", { d: d(c, "M", -hw, -0.5, "H", hw, "Q", 0, deep * 1.6, -hw, -0.5, "Z"), ...c.stroke() }),
          ];
        }
        case "open": {
          const rx = f(0.27 * mw);
          const ry = f(Math.max(1.1, 0.2 * mw));
          return [
            h("ellipse", { cx: 0, cy: 0.2, rx, ry, fill: c.paint.line }),
            // a row of top teeth: the mouth's upper edge in face colour
            h("path", {
              d: d(c, "M", -rx * 0.7, 0.2 - ry * 0.7, "H", rx * 0.7, "V", 0.2 - ry * 0.2, "H", -rx * 0.7, "Z"),
              fill: c.paint.face,
            }),
            c.lod >= 1 && h("path", { d: d(c, "M", 0, 0.2 - ry * 0.75, "V", 0.2 - ry * 0.2), ...thin }),
          ];
        }
        default:
          return c.mouth(mw);
      }
    },
  },
  {
    // a round speaker beside the mouth, on its own side
    id: "speaker",
    weight: 1,
    draw: (c) => {
      const f = c.fix;
      const mw = f(c.box.w * 0.34);
      const r = f(clamp(c.box.h * 0.24, 1.5, 2.2));
      const k = dirOf(c);
      const cx = f(k * Math.min(c.box.w / 2 - r * 0.2, mw / 2 + r + 1.2));
      const cy = -0.3;
      return [
        h("circle", { cx, cy, r, ...c.outline(c.paint.shade) }),
        c.lod >= 2 && h("circle", { cx, cy, r: f(r * 0.62), ...c.stroke(c.paint.detail, c.line) }),
        c.lod >= 1 &&
          [0, 120, 240].map((a) =>
            h("circle", {
              cx: f(cx + Math.sin((a * Math.PI) / 180) * r * 0.42),
              cy: f(cy - Math.cos((a * Math.PI) / 180) * r * 0.42),
              r: f(Math.max(0.3, r * 0.15)),
              fill: c.paint.line,
            }),
          ),
        h("g", { transform: `translate(${f(-k * 0.6)} 0)` }, c.mouth(mw)),
      ];
    },
  },
  {
    // ω at rest, a tiny nose and whiskers from md
    id: "cat",
    weight: 2,
    draw: (c) => {
      const f = c.fix;
      const mw = f(c.box.w * 0.4);
      const a = f(clamp(mw * 0.5, 1.4, 2.4));
      const reach = f(Math.min(a + 3.4, c.box.w / 2 + 1.2));
      return [
        c.lod === 2 &&
          h("path", {
            d: SIDES.map((k) =>
              d(c, "M", k * (a + 0.9), -0.9, "L", k * reach, -1.6, "M", k * (a + 0.9), 0.1, "L", k * reach, 0.5),
            ).join(""),
            ...c.stroke(c.paint.detail, c.line),
          }),
        c.lod >= 1 &&
          h("polygon", {
            points: pts(c, [
              [-0.75, -1.9],
              [0.75, -1.9],
              [0, -1.1],
            ]),
            fill: c.paint.line,
            stroke: c.paint.line,
            "stroke-width": c.line,
            "stroke-linejoin": "round",
          }),
        c.pose.mouth === "flat"
          ? h("path", {
              d: d(c, "M", -a, -0.5, "Q", -a / 2, a * 0.75, 0, -0.5, "Q", a / 2, a * 0.75, a, -0.5),
              ...c.stroke(),
            })
          : c.mouth(mw * 0.8),
      ];
    },
  },
  {
    // a dark nose over a short line: a dog, a bear
    id: "snout",
    weight: 2,
    draw: (c) => {
      const f = c.fix;
      const mw = f(c.box.w * 0.3);
      return [
        h("ellipse", { cx: 0, cy: -0.9, rx: 1.6, ry: 1.05, fill: c.paint.line }),
        c.lod === 2 && h("ellipse", { cx: -0.55, cy: -1.3, rx: 0.45, ry: 0.28, fill: c.paint.face }),
        c.lod >= 1 && h("path", { d: d(c, "M", 0, 0, "V", 0.9), ...c.stroke(c.paint.line, c.line) }),
        h("g", { transform: "translate(0 1.2)" }, c.mouth(mw)),
      ];
    },
  },
  {
    // a beak that parts when the pose opens its mouth
    id: "beak",
    weight: 1,
    draw: (c) => {
      const f = c.fix;
      const bw = f(clamp(c.box.w * 0.3, 2.6, 4.2));
      const bh = f(bw * 0.85);
      const m = c.pose.mouth;
      if (m === "open" || m === "o" || m === "grit") {
        const gap = m === "grit" ? 0.35 : m === "o" ? 0.7 : 1;
        return [
          h("polygon", {
            points: pts(c, [
              [-bw * 0.34, 0.1],
              [bw * 0.34, 0.1],
              [0, 0.1 + bh * 0.5 + gap],
            ]),
            fill: c.paint.line,
          }),
          h("polygon", {
            points: pts(c, [
              [-bw * 0.3, 0.1 + gap * 0.4],
              [bw * 0.3, 0.1 + gap * 0.4],
              [0, 0.1 + bh * 0.5 + gap],
            ]),
            ...c.outline(c.paint.shade),
          }),
          h("polygon", {
            points: pts(c, [
              [-bw / 2, -bh * 0.55],
              [bw / 2, -bh * 0.55],
              [0, 0.1],
            ]),
            ...c.outline(c.paint.shade),
          }),
        ];
      }
      const tipY = f(bh * 0.45 + (m === "frown" ? 0.3 : 0));
      return [
        h("polygon", {
          points: pts(c, [
            [-bw / 2, -bh * 0.5],
            [bw / 2, -bh * 0.5],
            [0, tipY],
          ]),
          ...c.outline(c.paint.shade),
        }),
        // the line where the two halves meet, curling up at the corners in a smile
        c.lod >= 1 &&
          h("path", {
            d:
              m === "smile"
                ? d(c, "M", -bw * 0.46, -bh * 0.5, "Q", 0, -bh * 0.05, bw * 0.46, -bh * 0.5)
                : d(c, "M", -bw * 0.3, -bh * 0.2, "L", bw * 0.3, -bh * 0.2),
            ...c.stroke(c.paint.line, c.line),
          }),
      ];
    },
  },
];

// ── Toppers ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** Where the eyes and the mouth sit, measured down from the crown. */
const faceLine = (c: Ctx) => {
  const a = c.anchors;
  const eyeY = a.eyes ? a.eyes[1] - a.crown[1] : c.box.y + c.box.h * 0.45;
  const mouthY = a.mouth ? a.mouth[1] - a.crown[1] : c.box.y + c.box.h * 0.75;
  return { eyeY, mouthY };
};

type HairStyle = "fringe" | "swept" | "buzz";
const HAIR_STYLES: readonly HairStyle[] = ["fringe", "swept", "buzz"];

/** A cap of hair over the top of the head: the dome, sideburns to ear level, and a fringe that stops above the eyes. */
function hairCap(c: Ctx, style: HairStyle): VNode {
  const B = c.box;
  const k = dirOf(c);
  const hw = B.w / 2;
  const { eyeY } = faceLine(c);
  const o = style === "buzz" ? 0.3 : 0.7; // how far the hair stands off the head
  const top = B.y - (style === "buzz" ? 0.4 : 1);
  const fy = clamp(eyeY - 2.6, B.y + 1.6, B.y + B.h * 0.34); // the fringe line
  const sy = clamp(eyeY + 0.6, fy + 1.2, B.y + B.h * 0.62); // the sideburns' foot
  const ry0 = Math.min(hw, B.h * 0.45);
  const rx = hw + o;
  const a = hw - 1.6; // the sideburns' inner edge
  const head = [
    "M",
    -rx,
    sy,
    "L",
    -rx,
    B.y + ry0,
    "A",
    rx,
    ry0 - top,
    0,
    0,
    1,
    rx,
    B.y + ry0,
    "L",
    rx,
    sy,
    "L",
    a,
    sy - 0.6,
  ];
  let fringe: (string | number)[];
  if (style === "fringe") {
    // three bangs combed towards its side
    const n = 3;
    fringe = ["L", a, fy];
    for (let i = 0; i < n; i++) {
      const x0 = a - (2 * a * i) / n;
      const x1 = a - (2 * a * (i + 1)) / n;
      fringe.push("Q", x0 - k * 0.3, fy - 1.6, (x0 + x1) / 2 + k * 0.6, fy + 0.7);
      fringe.push("L", x1, i === n - 1 ? fy : fy - 1);
    }
  } else if (style === "swept") {
    // one sweep from the parting across the brow
    fringe = ["L", a, k > 0 ? fy - 0.6 : fy + 1.2, "Q", 0, fy - 1.8, -a, k > 0 ? fy + 1.2 : fy - 0.6];
  } else {
    fringe = ["L", a, fy - 0.8, "Q", 0, fy - 1.6, -a, fy - 0.8];
  }
  const back = ["L", -a, sy - 0.6, "Z"];
  return h("path", { d: d(c, ...head, ...fringe, ...back), ...c.outline(c.paint.shade) });
}

/** Hair showing below a hat at the temples, for people. */
function sideburns(c: Ctx, from: number): VNode | false {
  if (c.kind !== "human") return false;
  const B = c.box;
  const hw = B.w / 2;
  const { eyeY } = faceLine(c);
  const sy = clamp(eyeY + 0.4, from + 1.2, B.y + B.h * 0.62);
  return h("path", {
    d: SIDES.map((k) =>
      d(
        c,
        "M",
        k * (hw + 0.5),
        from,
        "L",
        k * (hw + 0.5),
        sy,
        "L",
        k * (hw - 1.5),
        sy - 0.8,
        "L",
        k * (hw - 1.5),
        from,
        "Z",
      ),
    ).join(""),
    ...c.outline(c.paint.shade),
  });
}

/** An almond leaf 5 long, from its stem end at 0,0, pointing up. */
const leafPath = (c: Ctx, len: number) =>
  d(c, "M", 0, 0, "Q", len * 0.42, -len * 0.45, 0, -len, "Q", -len * 0.42, -len * 0.45, 0, 0, "Z");
const leaf = (c: Ctx, x: number, y: number, turn: number, len: number): VNode =>
  h(
    "g",
    { transform: `translate(${c.fix(x)} ${c.fix(y)}) rotate(${c.fix(turn)})` },
    h("path", { d: leafPath(c, len), ...c.outline(c.paint.shade) }),
    c.lod >= 1 &&
      h("path", {
        d: d(c, "M", 0, -len * 0.12, "Q", len * 0.06, -len * 0.5, 0, -len * 0.82),
        ...c.stroke(c.paint.detail, c.line),
      }),
  );

/** Toppers. */
export const TOPPER_PARTS: readonly CritterPart[] = [
  { id: "none", weight: 2, draw: () => null },
  {
    // a whip on a little foot: straight, or bent once
    id: "antenna",
    weight: 3,
    draw: (c) => {
      const f = c.fix;
      const len = f(3.6 + 1.2 * c.rng());
      const x = f(dirOf(c) * c.box.w * 0.18 * c.rng());
      const bent = c.rng() < 0.3;
      const k = dirOf(c);
      return [
        h("rect", {
          x: f(x - 1.3),
          y: -0.9,
          width: 2.6,
          height: 1.6,
          rx: f(c.radius / 3),
          ...c.outline(c.paint.shade),
        }),
        h("path", {
          d: bent
            ? d(c, "M", x, -0.9, "V", -len * 0.5, "L", x + k * 1.4, -len * 0.72, "V", -len)
            : d(c, "M", x, -0.9, "V", -len),
          ...c.stroke(),
        }),
        h("circle", { cx: f(bent ? x + k * 1.4 : x), cy: f(-len - 1), r: 1.2, ...c.outline() }),
      ];
    },
  },
  {
    // a beacon on a pole: its bulb blinks while the critter works
    id: "mast-lamp",
    weight: 2,
    draw: (c) => {
      const blink = c.loop("beat", { period: 1 });
      return [
        h("rect", { x: -1.6, y: -0.8, width: 3.2, height: 1.6, rx: 0.5, ...c.outline(c.paint.shade) }),
        h("path", { d: "M0 -0.8V-3.4", ...c.stroke() }),
        c.lod >= 2 && h("path", { d: "M-0.9 -2.1H0.9", ...c.stroke(c.paint.line, c.line) }),
        h("rect", { x: -1.7, y: -6.2, width: 3.4, height: 3, rx: 0.7, ...c.outline() }),
        h("rect", { x: -2.1, y: -6.9, width: 4.2, height: 1, rx: 0.4, ...c.outline(c.paint.shade) }),
        c.lod >= 1 &&
          h("rect", {
            key: "bulb",
            x: -0.85,
            y: -5.4,
            width: 1.7,
            height: 1.5,
            rx: 0.4,
            fill: c.paint.line,
            style: blink,
          }),
      ];
    },
  },
  {
    // two whips splayed apart, on feet that sink into the head
    id: "twin-antenna",
    weight: 2,
    draw: (c) => {
      const f = c.fix;
      const len = f(4.6 + c.rng());
      const x0 = f(c.box.w * 0.25);
      const sin = Math.sin((16 * Math.PI) / 180);
      const cos = Math.cos((16 * Math.PI) / 180);
      return SIDES.map((k) => {
        const tx = f(k * (x0 + len * sin));
        const ty = f(1.2 - len * cos - 0.4);
        return [
          h("path", { d: d(c, "M", k * x0, 1.4, "L", tx, ty), ...c.stroke() }),
          c.lod >= 1 &&
            h("rect", { x: f(k * x0 - 0.9), y: -0.4, width: 1.8, height: 1.6, rx: 0.5, ...c.outline(c.paint.shade) }),
          h("circle", { cx: tx, cy: f(ty - 0.6), r: 1.05, ...c.outline() }),
        ];
      });
    },
  },
  {
    // a site helmet: a dome, a brim and a ridge; people keep their sideburns under it
    id: "hard-hat",
    weight: 2,
    draw: (c) => {
      const f = c.fix;
      const hw = c.box.w;
      const half = f(hw / 2 + 1);
      const base = 1.4; // sits down over the top of the head
      const dome = `M${-half} ${base}V${f(base - 1)}A${half} 4.2 0 0 1 ${half} ${f(base - 1)}V${base}Z`;
      const brim = f(hw / 2 + 2.5);
      return [
        sideburns(c, base + 1),
        h("path", { d: dome, ...c.outline(c.paint.shade) }),
        h("rect", {
          x: -brim,
          y: base,
          width: f(brim * 2),
          height: 1.3,
          rx: f(Math.min(c.radius, 0.65)),
          ...c.outline(c.paint.shade),
        }),
        c.lod >= 1 && h("path", { d: `M0 ${f(base - 4.9)}V${f(base - 0.3)}`, ...c.stroke(c.paint.line, c.line * 1.5) }),
        c.lod >= 2 &&
          h("path", {
            d: `M${f(-half * 0.55)} ${f(base - 3.8)}Q${f(-half * 0.62)} ${f(base - 1.8)} ${f(-half * 0.6)} ${f(base - 0.3)}M${f(half * 0.55)} ${f(base - 3.8)}Q${f(half * 0.62)} ${f(base - 1.8)} ${f(half * 0.6)} ${f(base - 0.3)}`,
            ...c.stroke(c.paint.detail, c.line),
          }),
      ];
    },
  },
  {
    // three cooling fins, the middle one tallest: a heat sink worn like a crest
    id: "fins",
    fixed: true,
    weight: 1,
    draw: (c) => {
      const f = c.fix;
      const gap = f(clamp(c.box.w * 0.17, 2.4, 3.2));
      const grow = 1 + 0.25 * c.rng();
      const fin = (x: number, tall: number) => {
        const t = f(tall * grow);
        return [
          h("path", {
            d: d(
              c,
              "M",
              x - 0.8,
              1.4,
              "V",
              -t + 0.8,
              "Q",
              x - 0.8,
              -t,
              x,
              -t,
              "Q",
              x + 0.8,
              -t,
              x + 0.8,
              -t + 0.8,
              "V",
              1.4,
            ),
            ...c.outline(c.paint.shade),
          }),
          c.lod >= 2 && h("path", { d: d(c, "M", x, -t + 1.2, "V", 0), ...c.stroke(c.paint.detail, c.line) }),
        ];
      };
      return [fin(-gap, 3), fin(gap, 3), fin(0, 4.6)];
    },
  },
  {
    // { and } for ears: a critter made of code
    id: "brace-ears",
    fixed: true,
    weight: 1,
    draw: (c) => {
      const f = c.fix;
      const y = f(c.box.y + 0.45 * c.box.h);
      const t = f(Math.min(3.8, c.box.h * 0.36));
      return SIDES.map((k) => {
        const x = f(k * (c.box.w / 2 + 1.4));
        const inX = f(x - k * 1.3); // the arms reach back towards the head
        return h("path", {
          d: d(
            c,
            "M",
            inX,
            y - t,
            "Q",
            x,
            y - t,
            x,
            y - t * 0.55,
            "V",
            y - 0.6,
            "Q",
            x,
            y,
            x + k * 1.3,
            y,
            "Q",
            x,
            y,
            x,
            y + 0.6,
            "V",
            y + t * 0.55,
            "Q",
            x,
            y + t,
            inX,
            y + t,
          ),
          ...c.stroke(),
        });
      });
    },
  },
  {
    // a dish on a short mast, tipped towards its side, with a feed horn
    id: "dish",
    weight: 2,
    draw: (c) => {
      const k = dirOf(c);
      return [
        h("path", { d: "M0 1V-3", ...c.stroke() }),
        h(
          "g",
          { transform: `translate(0 -3.2) rotate(${k * 22})` },
          h("path", { d: "M-3.6 -1.2Q0 3.1 3.6 -1.2Z", ...c.outline(c.paint.shade) }),
          c.lod >= 1 && h("path", { d: "M-3.3 -1.2L0 -3.6L3.3 -1.2", ...c.stroke(c.paint.detail, c.line) }),
          h("path", { d: "M0 0.4V-3.4", ...c.stroke(c.paint.line, c.line) }),
          h("circle", { cx: 0, cy: -3.7, r: 0.75, fill: c.paint.line }),
        ),
      ];
    },
  },
  {
    // a stack on its side that puffs while it works
    id: "exhaust",
    weight: 1,
    draw: (c) => {
      const f = c.fix;
      const x = f(dirOf(c) * c.box.w * 0.3);
      const puffs = [
        { at: [x + 0.4, -7.6] as Pt, r: 0.9, style: c.loop("beat", { period: 1.4 }) },
        { at: [x + 1.6 * dirOf(c), -9.6] as Pt, r: 1.3, style: c.loop("beat", { period: 1.4, beat: 0.5 }) },
      ];
      return [
        h("path", { d: d(c, "M", x - 1.25, 1.4, "V", -4.6, "H", x + 1.25, "V", 1.4), ...c.outline() }),
        h("rect", { x: f(x - 1.75), y: -5.8, width: 3.5, height: 1.3, rx: 0.4, ...c.outline(c.paint.shade) }),
        c.lod >= 1 && h("path", { d: d(c, "M", x - 1.25, -1.6, "H", x + 1.25), ...c.stroke(c.paint.detail, c.line) }),
        // smoke only while running, so it never stands still in a picture
        puffs.map(
          (p, i) =>
            p.style &&
            h("circle", {
              key: `puff-${i}`,
              cx: f(p.at[0]),
              cy: p.at[1],
              r: p.r,
              ...c.stroke(c.paint.detail, c.line),
              style: p.style,
            }),
        ),
      ];
    },
  },
  {
    // a two-bladed rotor on a hub, seen from the side: while it works the blades flip past each other
    id: "propeller",
    weight: 1,
    draw: (c) => {
      // the rotor is drawn turned a quarter, so the talk loop's vertical squash narrows it across: a blade
      // seen edge-on, then from its other face (amount −1), which is how a spinning rotor looks from the side
      const spin = c.loop("talk", { period: 0.5, amount: -1 });
      return [
        h("path", { d: "M0 1V-2.6", ...c.stroke() }),
        h("rect", { x: -1, y: -3.3, width: 2, height: 1.1, rx: 0.4, ...c.outline(c.paint.shade) }),
        h(
          "g",
          { transform: "translate(0 -3.7) rotate(90)" },
          h(
            "g",
            { key: "rotor", style: spin },
            h("ellipse", { cx: 0, cy: 2.7, rx: 0.85, ry: 2.7, ...c.outline(c.paint.shade) }),
            h("ellipse", { cx: 0, cy: -2.7, rx: 0.85, ry: 2.7, ...c.outline() }),
          ),
        ),
        h("circle", { cx: 0, cy: -3.7, r: 0.6, fill: c.paint.line }),
      ];
    },
  },
  {
    // pointed ears behind the head, leaning out; pink-free: the inner ear is sunk
    id: "cat-ears",
    fixed: true,
    weight: 2,
    behind: true,
    draw: (c) => {
      const f = c.fix;
      const s = clamp(c.box.w / 18, 0.85, 1.2);
      const lean = 0.8 + 0.8 * c.rng();
      return SIDES.map((k) => {
        const bx = k * c.box.w * 0.32;
        const outer: Pt[] = [
          [bx - k * 2.3 * s, 3],
          [bx + k * 2.5 * s, 3],
          [bx + k * lean * s, -4.6 * s],
        ];
        const inner: Pt[] = [
          [bx - k * 1.1 * s, 2],
          [bx + k * 1.5 * s, 2],
          [bx + k * lean * 0.85 * s, -2.6 * s],
        ];
        return [
          h("polygon", { points: pts(c, outer), ...c.outline() }),
          c.lod >= 1 &&
            h("polygon", {
              points: pts(c, inner),
              fill: c.paint.shade,
              stroke: c.paint.detail,
              "stroke-width": f(c.line),
              "stroke-linejoin": "round",
            }),
        ];
      });
    },
  },
  {
    // round ears behind the head: a bear, a mouse
    id: "round-ears",
    fixed: true,
    weight: 2,
    behind: true,
    draw: (c) => {
      const f = c.fix;
      const r = f(clamp(c.box.w * 0.17, 2.6, 3.6) * (0.9 + 0.25 * c.rng()));
      return SIDES.map((k) => {
        const cx = f(k * c.box.w * 0.37);
        return [
          h("circle", { cx, cy: 1.2, r, ...c.outline() }),
          c.lod >= 1 && h("circle", { cx: f(cx + k * 0.2), cy: 1.4, r: f(r * 0.55), fill: c.paint.shade }),
        ];
      });
    },
  },
  {
    // tall ears tilted apart; some critters have one that flops over
    id: "long-ears",
    fixed: true,
    weight: 2,
    behind: true,
    draw: (c) => {
      const f = c.fix;
      const k0 = dirOf(c);
      const flop = c.rng() < 0.4;
      const len = 4.2 + 0.8 * c.rng();
      return SIDES.map((k) => {
        const turn = k * (k === k0 && flop ? 62 : 12);
        return h(
          "g",
          { transform: `translate(${f(k * c.box.w * 0.24)} 2.2) rotate(${turn})` },
          h("ellipse", { cx: 0, cy: f(-len + 1.2), rx: 1.9, ry: f(len), ...c.outline() }),
          c.lod >= 1 && h("ellipse", { cx: 0, cy: f(-len + 1.6), rx: 0.85, ry: f(len * 0.7), fill: c.paint.shade }),
        );
      });
    },
  },
  {
    // two horns sweeping out sideways and hooking up at the tips, ridged from md
    id: "horns",
    fixed: true,
    weight: 1,
    behind: true,
    draw: (c) => {
      const g = 0.85 + 0.3 * c.rng();
      const x = c.box.w * 0.28;
      return SIDES.map((k) => {
        const X = (v: number) => k * (x + v);
        return [
          h("path", {
            d: d(
              c,
              ...["M", X(1.3), 2.6, "C", X(3.8 * g), 1.9, X(4.8 * g), 0.2, X(4.4 * g), -3.6],
              ...["C", X(3.4 * g), -1, X(1.8), -0.4, X(-1.2), 1.4, "Z"],
            ),
            ...c.outline(c.paint.shade),
          }),
          c.lod >= 1 &&
            h("path", {
              d: d(c, "M", X(2.1), 2.1, "L", X(1.6), 0.1, "M", X(3.6 * g), 1.1, "L", X(2.9 * g), -0.4),
              ...c.stroke(c.paint.detail, c.line),
            }),
        ];
      });
    },
  },
  {
    // a cowlick of three strokes, combed to its side
    id: "tuft",
    fixed: true,
    weight: 1,
    draw: (c) => {
      const k = dirOf(c);
      const g = 1.25 + 0.3 * c.rng();
      // drawn combed right, and mirrored for a critter whose side is left
      return h("path", {
        d: d(
          c,
          ...["M", -1.6, 1.2, "Q", -1.6 * g, -0.9, -2.6 * g, -2],
          ...["M", 0, 1.2, "Q", 0.6, -1.6 * g, -0.5, -3.6 * g],
          ...["M", 1.6, 1.2, "Q", 1.8 * g, -0.8, 3 * g, -1.6],
        ),
        transform: k < 0 ? "scale(-1 1)" : undefined,
        ...c.stroke(),
      });
    },
  },
  {
    // a bug's feelers, arching out to dotted tips
    id: "feelers",
    weight: 1,
    draw: (c) => {
      const f = c.fix;
      const x0 = f(clamp(c.box.w * 0.12, 1.8, 2.6));
      const spread = 4.2 + 1.6 * c.rng();
      const rise = 5.2 + 1.2 * c.rng();
      return SIDES.map((k) => [
        h("path", {
          d: d(c, "M", k * x0, 1.2, "Q", k * (x0 + 0.3), -rise * 0.8, k * (x0 + spread), -rise),
          ...c.stroke(),
        }),
        h("circle", { cx: f(k * (x0 + spread)), cy: f(-rise), r: 1, fill: c.paint.line }),
      ]);
    },
  },
  {
    // one leaf on a stem, leaning to its side
    id: "leaf",
    weight: 2,
    draw: (c) => {
      const k = dirOf(c);
      return [
        h("path", { d: d(c, "M", 0, 1.2, "Q", 0.4 * k, -0.6, 0.2 * k, -2.4), ...c.stroke() }),
        leaf(c, 0.2 * k, -2.2, k * (42 + 12 * c.rng()), 5.4),
      ];
    },
  },
  {
    // two leaves in a V, the one on its side a little bigger
    id: "twin-leaf",
    weight: 2,
    draw: (c) => {
      const k = dirOf(c);
      return [
        h("path", { d: "M0 1.2V-1.8", ...c.stroke() }),
        leaf(c, 0, -1.6, -k * 50, 4.2),
        leaf(c, 0, -1.6, k * 46, 5.2),
      ];
    },
  },
  {
    // a closed bud on a stem, with sepals and a small leaf
    id: "bud",
    weight: 1,
    draw: (c) => {
      const k = dirOf(c);
      return [
        h("path", { d: "M0 1.2V-2.6", ...c.stroke() }),
        c.lod >= 1 && leaf(c, 0, -0.6, k * 70, 2.8),
        h("circle", { cx: 0, cy: -4.4, r: 2, ...c.outline() }),
        h("path", { d: "M-1.5 -2.9L-0.6 -3.4L0 -2.6L0.6 -3.4L1.5 -2.9L0 -2.3Z", ...c.outline(c.paint.shade) }),
        c.lod >= 1 &&
          h("path", { d: "M0 -6.2Q-0.9 -4.6 0 -3.2M0 -6.2Q0.9 -4.6 0 -3.2", ...c.stroke(c.paint.detail, c.line) }),
      ];
    },
  },
  {
    // short hair: a fringe, a side sweep or a buzz cut
    id: "crop",
    fixed: true,
    weight: 3,
    draw: (c) => hairCap(c, HAIR_STYLES[Math.floor(c.rng() * HAIR_STYLES.length)]),
  },
  {
    // a cap with its brim turned to one side, over the hair at the temples
    id: "cap",
    weight: 2,
    draw: (c) => {
      const f = c.fix;
      const k = dirOf(c);
      const hw = f(c.box.w / 2 + 0.3);
      const base = 2;
      const tall = 4.6;
      return [
        sideburns(c, base),
        h("path", {
          d: d(c, "M", -hw, base, "V", base - 1.2, "A", hw, tall, 0, 0, 1, hw, base - 1.2, "V", base, "Z"),
          ...c.outline(c.paint.shade),
        }),
        h("path", {
          d: d(
            c,
            "M",
            -k * hw,
            base - 0.6,
            "H",
            k * (hw + 3.6),
            "Q",
            k * (hw + 4.6),
            base,
            k * (hw + 3.4),
            base + 0.6,
            "H",
            -k * hw,
            "Z",
          ),
          ...c.outline(c.paint.shade),
        }),
        c.lod >= 1 &&
          h("path", {
            d: d(c, "M", k * hw * 0.35, base - tall - 0.6, "Q", k * hw * 0.55, base - 3, k * hw * 0.45, base - 0.6),
            ...c.stroke(c.paint.detail, c.line),
          }),
        h("rect", { x: -0.9, y: f(base - tall - 1.7), width: 1.8, height: 1, rx: 0.4, ...c.outline(c.paint.shade) }),
      ];
    },
  },
  {
    // hair tied up in a bun on top, with its band
    id: "bun",
    fixed: true,
    weight: 2,
    draw: (c) => {
      const f = c.fix;
      const style: HairStyle = c.rng() < 0.5 ? "fringe" : "swept";
      const bx = f(dirOf(c) * c.box.w * 0.12 * c.rng());
      return [
        h("circle", { cx: bx, cy: -2.6, r: 2.5, ...c.outline(c.paint.shade) }),
        c.lod >= 1 &&
          h("path", { d: d(c, "M", bx - 1.6, -0.4, "Q", bx, 0.4, bx + 1.6, -0.4), ...c.stroke(c.paint.line, c.line) }),
        c.lod >= 2 &&
          h("path", { d: d(c, "M", bx - 1, -3.6, "Q", bx, -4.4, bx + 1.2, -3.2), ...c.stroke(c.paint.detail, c.line) }),
        hairCap(c, style),
      ];
    },
  },
  {
    // a headset over the hair, its microphone curling to the mouth
    id: "headset",
    fixed: true,
    weight: 2,
    draw: (c) => {
      const f = c.fix;
      const k = dirOf(c);
      const hw = c.box.w / 2;
      const { eyeY, mouthY } = faceLine(c);
      const cupY = f(eyeY + 0.4);
      const cx = f(hw + 0.4);
      return [
        c.kind === "human" && hairCap(c, c.rng() < 0.5 ? "buzz" : "fringe"),
        h("path", { d: d(c, "M", -cx, cupY - 1.6, "C", -cx, -2.6, cx, -2.6, cx, cupY - 1.6), ...c.stroke() }),
        h("path", {
          d: d(c, "M", k * cx, cupY + 1, "Q", k * (hw - 0.4), mouthY + 0.6, k * 1.8, mouthY),
          ...c.stroke(c.paint.line, c.line * 1.25),
        }),
        h("circle", { cx: f(k * 1.6), cy: f(mouthY), r: 0.75, fill: c.paint.line }),
        SIDES.map((s) =>
          h("rect", {
            x: f(s * cx - 1.1),
            y: f(cupY - 2),
            width: 2.2,
            height: 3.8,
            rx: 0.9,
            ...c.outline(c.paint.shade),
          }),
        ),
      ];
    },
  },
  {
    // a knitted hat: a ribbed cuff and a pom on top
    id: "beanie",
    fixed: true,
    weight: 2,
    draw: (c) => {
      const f = c.fix;
      const hw = f(c.box.w / 2 + 0.4);
      const cuff = 1.2;
      const tall = 5.2;
      const ribs: string[] = [];
      if (c.lod >= 1)
        for (let x = -hw + 1.2; x < hw - 0.6; x += 1.5) ribs.push(d(c, "M", x, cuff + 0.4, "V", cuff + 1.6));
      return [
        sideburns(c, cuff + 1.6),
        h("circle", { cx: 0, cy: f(cuff - tall - 0.6), r: 1.3, ...c.outline() }),
        h("path", {
          d: d(c, "M", -hw + 0.3, cuff + 0.2, "A", hw - 0.3, tall, 0, 0, 1, hw - 0.3, cuff + 0.2, "Z"),
          ...c.outline(c.paint.shade),
        }),
        h("rect", {
          x: f(-hw - 0.3),
          y: cuff,
          width: f(hw * 2 + 0.6),
          height: 2,
          rx: 0.6,
          ...c.outline(c.paint.shade),
        }),
        ribs.length > 0 && h("path", { d: ribs.join(""), ...c.stroke(c.paint.detail, c.line) }),
      ];
    },
  },
  {
    // a mop of curls: overlapping rings over the top and down the sides
    id: "curls",
    fixed: true,
    weight: 2,
    draw: (c) => {
      const f = c.fix;
      const B = c.box;
      const hw = B.w / 2;
      const { eyeY } = faceLine(c);
      const r = f(clamp(B.w / 7, 1.5, 1.9));
      const sy = clamp(eyeY - 0.4, 3, B.h * 0.55);
      const ry = Math.min(hw, B.h * 0.45);
      const n = Math.max(4, Math.round(B.w / 3));
      const out: VNode[] = [hairCap(c, "buzz")];
      // round the dome, from one ear to the other
      for (let i = 0; i <= n; i++) {
        const a = Math.PI + (Math.PI * i) / n;
        const x = Math.cos(a) * (hw - 0.4);
        const y = ry + Math.sin(a) * (ry + 0.4);
        out.push(
          h("circle", { cx: f(x), cy: f(Math.min(y, sy)), r: f(r * (i % 2 ? 0.92 : 1)), ...c.outline(c.paint.shade) }),
        );
      }
      // no curls across the brow: on a face 10 px tall they read as a second pair of eyes
      return out;
    },
  },
];
