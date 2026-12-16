// Arms and legs, drawn once as the right-hand copy (the left is mirrored for you), so +x always points away from the
// body. An arm's `draw` is the upper arm, from the shoulder (0,0) down to the elbow (0, arm[0]); its `hand` is the
// forearm from the elbow (0,0) down to the hand (0, arm[1]), where a held prop's grip lands. A leg hangs from the hip
// (0,0) to the ground (0, anchors.leg), starting 2 above so a bob never shows a gap. At lod 0 arms are single strokes
// and legs keep only their silhouette; rivets, treads and toes come in at lod 2.
import { h, type VNode } from "../vnode";
import type { CritterPart, CritterPartCtx } from "./critter-kit";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A limb segment as one stroke, from (0, from) down to (0, to). */
const bone = (c: CritterPartCtx, from: number, to: number, width = c.feature) =>
  h("path", { d: `M0 ${c.fix(from)}V${c.fix(to)}`, ...c.stroke(c.paint.line, width) });
/** A limb segment as a rounded bar `w` wide, outlined, its round ends reaching w/2 past `from` and `to`. */
const bar = (c: CritterPartCtx, from: number, to: number, w: number, fill = c.paint.face) =>
  h("rect", {
    x: c.fix(-w / 2),
    y: c.fix(from - w / 2),
    width: c.fix(w),
    height: c.fix(Math.max(to - from, 0) + w),
    rx: c.fix(w / 2),
    ...c.outline(fill),
  });
/** A thin line in the detail ink: seams, ticks, treads. */
const fine = (c: CritterPartCtx, d: string, color = c.paint.detail) => h("path", { d, ...c.stroke(color, c.line) });
/** A dot. */
const dot = (c: CritterPartCtx, x: number, y: number, r: number, fill = c.paint.line) =>
  h("circle", { cx: c.fix(x), cy: c.fix(y), r: c.fix(r), fill });
/** An outlined circle. */
const disc = (c: CritterPartCtx, x: number, y: number, r: number, fill = c.paint.face) =>
  h("circle", { cx: c.fix(x), cy: c.fix(y), r: c.fix(r), ...c.outline(fill) });
/** A lattice down a boom `w` wide from `from` to `to`: the crane's zigzag. */
const lattice = (c: CritterPartCtx, from: number, to: number, w: number) => {
  const n = Math.max(2, Math.round((to - from) / 1.5));
  const step = (to - from) / n;
  let d = `M${c.fix(-w / 2)} ${c.fix(from)}`;
  for (let i = 1; i <= n; i++) d += `L${c.fix(i % 2 ? w / 2 : -w / 2)} ${c.fix(from + i * step)}`;
  return fine(c, d);
};
/** Where the critter's middle is, in a right leg's frame: the hips sit either side of it. */
const middle = (c: CritterPartCtx) => c.fix(24 - c.anchors.hipR[0]);
/** Where the torso's outer edge is, in a right leg's frame. */
const edge = (c: CritterPartCtx) => c.fix(c.anchors.torso.x + c.anchors.torso.w - c.anchors.hipR[0]);

/** Arms. Every one draws an upper arm and a hand that the props can be held in. */
export const ARMS_PARTS: readonly CritterPart[] = [
  {
    // a wire arm on ball joints: the plain robot
    id: "stick",
    draw: (c) => {
      const a = c.anchors.arm[0];
      if (c.lod === 0) return bone(c, 0, a);
      return [bone(c, 0, a), disc(c, 0, 0, 1.2, c.paint.shade), c.lod >= 2 && dot(c, 0, 0, 0.35)];
    },
    hand: (c) => {
      const a = c.anchors.arm[1];
      if (c.lod === 0) return bone(c, 0, a);
      return [
        bone(c, 0, a - 1),
        disc(c, 0, 0, 0.85),
        disc(c, 0, a, 1.3),
        // a thumb, so the ball reads as a hand up close
        c.lod >= 2 && fine(c, `M-1.25 ${c.fix(a - 0.2)}Q-1.9 ${c.fix(a + 0.3)} -1.4 ${c.fix(a + 0.9)}`, c.paint.line),
      ];
    },
  },
  {
    // a grabber: a wire arm with two hooked fingers that close round what it holds
    id: "claw",
    draw: (c) => {
      const a = c.anchors.arm[0];
      if (c.lod === 0) return bone(c, 0, a);
      return [
        bone(c, 0, a),
        disc(c, 0, 0, 1.1, c.paint.shade),
        c.lod >= 2 && fine(c, `M-0.9 ${c.fix(a * 0.5)}H0.9`, c.paint.line),
      ];
    },
    hand: (c) => {
      const a = c.anchors.arm[1];
      const f = c.fix;
      if (c.lod === 0) return bone(c, 0, a);
      return [
        bone(c, 0, a - 1.6),
        disc(c, 0, 0, 0.8),
        // the fingers bow out from the wrist and hook back in, leaving a gap round the grip
        h("path", {
          d: `M-0.5 ${f(a - 1.2)}C-2.6 ${f(a - 0.6)} -2.4 ${f(a + 1.6)} -0.7 ${f(a + 1.7)}M0.5 ${f(a - 1.2)}C2.6 ${f(a - 0.6)} 2.4 ${f(a + 1.6)} 0.7 ${f(a + 1.7)}`,
          ...c.stroke(),
        }),
        h("rect", { x: -1.1, y: f(a - 2), width: 2.2, height: 1.2, rx: 0.4, ...c.outline(c.paint.shade) }),
        c.lod >= 2 && dot(c, 0, a - 1.4, 0.3),
      ];
    },
  },
  {
    // a crab's arm: a plated forearm ending in two filled jaws, one bigger than the other
    id: "pincer",
    draw: (c) => {
      const a = c.anchors.arm[0];
      if (c.lod === 0) return bone(c, 0, a, c.feature * 1.3);
      return [bar(c, 0, a, 2.2), c.lod >= 2 && fine(c, `M-1.1 ${c.fix(a * 0.5)}H1.1`)];
    },
    hand: (c) => {
      const a = c.anchors.arm[1];
      const f = c.fix;
      if (c.lod === 0) return bone(c, 0, a, c.feature * 1.3);
      return [
        bar(c, 0, a - 2.4, 2.2),
        c.lod >= 2 && fine(c, `M-1.1 ${f((a - 2.4) * 0.5)}H1.1`),
        // the fixed jaw, outside: a thick crescent whose tip curls in under the grip
        h("path", {
          d: `M-0.4 ${f(a - 2.2)}C2.6 ${f(a - 2.4)} 3.1 ${f(a + 1.4)} 0.6 ${f(a + 2.1)}C1.4 ${f(a + 0.8)} 1.2 ${f(a - 0.5)} -0.2 ${f(a - 0.6)}Z`,
          ...c.outline(c.paint.shade),
        }),
        // the moving jaw, inside: smaller, hinged at the wrist
        h("path", {
          d: `M0.2 ${f(a - 2)}C-2.1 ${f(a - 2)} -2.4 ${f(a + 0.6)} -0.6 ${f(a + 1.3)}C-1 ${f(a + 0.2)} -0.7 ${f(a - 0.8)} 0.3 ${f(a - 1)}Z`,
          ...c.outline(c.paint.shade),
        }),
        c.lod >= 2 && dot(c, 0, a - 1.7, 0.35, c.paint.detail),
      ];
    },
  },
  {
    // a padded arm and a cartoon glove: a cuff, a mitten and a thumb
    id: "mitt",
    draw: (c) => {
      const a = c.anchors.arm[0];
      if (c.lod === 0) return bone(c, 0, a, c.feature * 1.7);
      return bar(c, 0, a, 2.6);
    },
    hand: (c) => {
      const a = c.anchors.arm[1];
      const f = c.fix;
      if (c.lod === 0) return bone(c, 0, a, c.feature * 1.7);
      return [
        bar(c, 0, a - 1.8, 2.6),
        // the thumb first, so the mitten sits over its root
        h("ellipse", {
          cx: -1.55,
          cy: f(a - 0.4),
          rx: 0.75,
          ry: 1.15,
          transform: `rotate(-25 -1.55 ${f(a - 0.4)})`,
          ...c.outline(),
        }),
        h("rect", { x: -1.5, y: f(a - 1.2), width: 3.2, height: 3, rx: 1.4, ...c.outline() }),
        h("rect", { x: -1.7, y: f(a - 2), width: 3.4, height: 1.1, rx: 0.5, ...c.outline(c.paint.shade) }),
        c.lod >= 2 && fine(c, `M0.6 ${f(a + 1.6)}V${f(a + 0.6)}`),
      ];
    },
  },
  {
    // a furry foreleg and a round paw
    id: "paw",
    draw: (c) => {
      const a = c.anchors.arm[0];
      if (c.lod === 0) return bone(c, 0, a, c.feature * 1.7);
      return bar(c, 0, a, 2.8);
    },
    hand: (c) => {
      const a = c.anchors.arm[1];
      const f = c.fix;
      if (c.lod === 0) return bone(c, 0, a, c.feature * 1.7);
      return [
        bar(c, 0, a - 0.8, 2.8),
        disc(c, 0, a + 0.2, 1.8),
        // toes
        c.lod >= 2 && fine(c, `M-0.6 ${f(a + 2)}V${f(a + 1.2)}M0.6 ${f(a + 2)}V${f(a + 1.2)}`, c.paint.line),
      ];
    },
  },
  {
    // a nub: one short, soft flipper with no hand at all
    id: "stub",
    draw: (c) => {
      const a = c.anchors.arm[0];
      if (c.lod === 0) return bone(c, 0, a, c.feature * 1.7);
      return bar(c, 0, a, 3);
    },
    hand: (c) => {
      const a = c.anchors.arm[1];
      const f = c.fix;
      if (c.lod === 0) return bone(c, 0, a, c.feature * 1.7);
      return [
        h("path", {
          d: `M-1.5 0V${f(a - 0.6)}Q-1.4 ${f(a + 1.4)} 0.2 ${f(a + 1.3)}Q1.5 ${f(a + 1.1)} 1.5 ${f(a - 0.8)}V0A1.5 1.5 0 0 0 -1.5 0Z`,
          ...c.outline(),
        }),
        c.lod >= 2 && fine(c, `M-0.6 ${f(a + 0.2)}Q0.1 ${f(a + 0.7)} 0.8 ${f(a + 0.1)}`),
      ];
    },
  },
  {
    // a person's arm: a shirt sleeve with a cuff, a bare forearm and a hand
    id: "sleeve",
    draw: (c) => {
      const a = c.anchors.arm[0];
      const f = c.fix;
      if (c.lod === 0) return bone(c, 0, a, c.feature * 1.3);
      // a little flared, as cloth hangs
      const len = a + 0.4;
      return [
        h("path", {
          d: `M-1.5 0V${f(len - 0.4)}Q-1.75 ${f(len)} -1.4 ${f(len)}H1.4Q1.75 ${f(len)} 1.5 ${f(len - 0.4)}V0A1.5 1.5 0 0 0 -1.5 0Z`,
          ...c.outline(),
        }),
        fine(c, `M-1.5 ${f(len - 1)}H1.5`),
        c.lod >= 2 && fine(c, `M0.6 0.8Q0.2 ${f(len * 0.5)} 0.7 ${f(len - 1.6)}`),
      ];
    },
    hand: (c) => {
      const a = c.anchors.arm[1];
      const f = c.fix;
      if (c.lod === 0) return bone(c, 0, a, c.feature * 1.3);
      return [
        bone(c, 0.4, a - 1),
        disc(c, 0, a, 1.4),
        c.lod >= 2 && fine(c, `M-1.35 ${f(a - 0.4)}Q-2 ${f(a + 0.2)} -1.3 ${f(a + 0.8)}`, c.paint.line),
      ];
    },
  },
  {
    // a lattice boom on a turret, a second boom from the elbow, and a hook on a cable: one arm, on the right
    id: "crane",
    draw: (c) => {
      if (c.side !== "R") return null;
      const a = c.anchors.arm[0];
      if (c.lod === 0) return bone(c, 0, a, c.feature * 1.3);
      return [
        h("rect", { x: -1.2, y: -0.4, width: 2.4, height: c.fix(a + 0.8), rx: 0.4, ...c.outline() }),
        lattice(c, 0.2, a - 0.2, 1.6),
        disc(c, 0, 0, 1.6, c.paint.shade),
        dot(c, 0, 0, 0.5),
      ];
    },
    hand: (c) => {
      if (c.side !== "R") return null;
      const a = c.anchors.arm[1];
      const f = c.fix;
      if (c.lod === 0) return bone(c, 0, a, c.feature * 1.3);
      const tip = f(a - 2.2);
      return [
        h("rect", { x: -0.95, y: -0.4, width: 1.9, height: f(tip + 0.4), rx: 0.4, ...c.outline() }),
        lattice(c, 0.4, tip - 0.2, 1.2),
        disc(c, 0, 0, 1),
        // the cable runs from the boom's pulley to the hook block
        h("path", { d: `M0 ${tip}V${f(a - 0.9)}`, ...c.stroke(c.paint.line, c.line) }),
        disc(c, 0, tip, 0.8, c.paint.shade),
        h("rect", { x: -0.8, y: f(a - 1), width: 1.6, height: 1, rx: 0.3, ...c.outline(c.paint.shade) }),
        h("path", { d: `M0 ${f(a)}V${f(a + 1.2)}A1.1 1.1 0 0 1 -2.2 ${f(a + 1.2)}V${f(a + 0.6)}`, ...c.stroke() }),
      ];
    },
  },
];

/** Treads for any leg length: a track that reaches from the ground to as high as the leg allows. */
function tread(c: CritterPartCtx): VNode[] {
  const L = c.anchors.leg;
  const f = c.fix;
  const th = clamp(L + 1, 3.6, 5.4);
  const top = f(L - th);
  // long enough to read as a track, not a wheel
  const w = clamp(th + 2.8, 6.6, 8.2);
  const x0 = f(0.3 - w / 2);
  const mid = f(top + th / 2);
  const r = f(th * 0.27);
  // a wheel at each end, and road wheels between them up close; no hubs, or the track looks back at you
  const wheels = c.lod >= 2 ? [0.2, 0.5, 0.8].map((t) => x0 + t * w) : [x0 + th / 2, x0 + w - th / 2];
  const out: (VNode | false)[] = [
    top > -1 && bar(c, -2, top + 0.6, 2, c.paint.shade),
    h("rect", { x: x0, y: top, width: w, height: f(th), rx: f(th / 2), ...c.outline(c.paint.shade) }),
    c.lod >= 1 &&
      h(
        "g",
        null,
        wheels.map((x) => disc(c, x, mid, c.lod >= 2 ? Math.min(r, w * 0.13) : r)),
      ),
    c.lod >= 2 &&
      fine(
        c,
        [-0.35, -0.15, 0.05, 0.25]
          .map((t) => x0 + w / 2 + t * w)
          .map((x) => `M${f(x)} ${f(L - 0.15)}v-0.6M${f(x)} ${f(top + 0.15)}v0.6`)
          .join(""),
      ),
  ];
  return out.filter((n): n is VNode => !!n);
}

/** Legs. Each reaches the ground at y = anchors.leg. */
export const LEGS_PARTS: readonly CritterPart[] = [
  {
    // a piston: a thigh sleeve, a rod and a flat foot
    id: "legs",
    draw: (c) => {
      const L = c.anchors.leg;
      const f = c.fix;
      const knee = f(Math.max(L * 0.45, 0.6));
      const foot = h("rect", {
        x: -1.2,
        y: f(L - 1.7),
        width: 4,
        height: 1.7,
        rx: 0.7,
        ...c.outline(c.paint.shade),
      });
      if (c.lod === 0) return [bone(c, -2, L - 1.2), foot];
      return [
        bone(c, knee, L - 1.2),
        h("rect", { x: -1.1, y: -2, width: 2.2, height: f(knee + 2.4), rx: 0.8, ...c.outline(c.paint.shade) }),
        foot,
        c.lod >= 2 && dot(c, 0, L - 2.1, 0.45),
      ];
    },
  },
  {
    // a tank track with its road wheels
    id: "treads",
    draw: tread,
  },
  {
    // a wheel on a strut
    id: "wheels",
    draw: (c) => {
      const L = c.anchors.leg;
      const f = c.fix;
      const r = f(clamp(0.5 * L + 1.2, 2.2, 3.4));
      const cy = f(L - r);
      const spokes =
        c.lod >= 2 &&
        fine(
          c,
          [0, 1, 2, 3]
            .map((i) => {
              const t = (i * Math.PI) / 2 + Math.PI / 4;
              return `M${f(Math.cos(t) * r * 0.22)} ${f(cy + Math.sin(t) * r * 0.22)}L${f(Math.cos(t) * r * 0.55)} ${f(cy + Math.sin(t) * r * 0.55)}`;
            })
            .join(""),
        );
      return [
        cy > -1 && bar(c, -2, cy, 1.6, c.paint.shade),
        disc(c, 0, cy, r, c.paint.shade),
        c.lod >= 1 && disc(c, 0, cy, r * 0.6),
        spokes,
        dot(c, 0, cy, Math.max(r * 0.17, 0.45)),
      ];
    },
  },
  {
    // a hover skid: a strut out to a runner with an upturned toe, floating on two lines of air
    id: "skid",
    draw: (c) => {
      const L = c.anchors.leg;
      const f = c.fix;
      const y = f(L - (L >= 5 ? 3 : 2.4));
      return [
        h("path", { d: `M0 -2L${f(1.6)} ${f(y - 0.6)}`, ...c.stroke(c.paint.line, c.feature) }),
        c.lod >= 1 && h("path", { d: `M0 ${f(y * 0.4)}L-0.6 ${f(y - 0.6)}`, ...c.stroke(c.paint.line, c.line) }),
        h("path", {
          d: `M-1.4 ${f(y - 0.6)}H3Q4.6 ${f(y - 0.6)} 4.6 ${f(y - 2)}Q5.2 ${f(y + 0.6)} 3 ${f(y + 0.6)}H-1.4Z`,
          ...c.outline(c.paint.shade),
        }),
        fine(c, `M-0.4 ${f(y + 1.4)}H2.6${L >= 4 ? `M0.4 ${f(y + 2.4)}H1.8` : ""}`),
      ];
    },
  },
  {
    // jointed legs that arch out beside the body: one per side, two from md up
    id: "spider",
    draw: (c) => {
      const L = c.anchors.leg;
      const f = c.fix;
      const e = Math.max(edge(c), 1.5);
      const kneeY = f(Math.min(-0.4, 1 - 0.25 * L));
      const main = `M0 -1L${f(e + 1.8)} ${kneeY}L${f(e + 3)} ${f(L)}`;
      const back = `M0 0L${f(e + 0.4)} ${f(0.45 * L)}L${f(e - 0.8)} ${f(L)}`;
      return [
        c.lod >= 1 && h("path", { d: back, ...c.stroke() }),
        h("path", { d: main, ...c.stroke() }),
        c.lod >= 1 && disc(c, e + 1.8, kneeY, 0.75),
        c.lod >= 2 && disc(c, e + 0.4, 0.45 * L, 0.6),
        c.lod >= 2 && dot(c, e + 3, L - 0.4, 0.45),
        c.lod >= 2 && dot(c, e - 0.8, L - 0.4, 0.45),
      ];
    },
  },
  {
    // a pedestal: a column and a flared base; the two halves meet in the middle
    id: "dock",
    draw: (c) => {
      const L = c.anchors.leg;
      const f = c.fix;
      const x0 = f(middle(c) - 0.1);
      const x1 = f(Math.max(edge(c) + 0.5, 3));
      const bh = f(clamp(L * 0.6, 2.4, 4));
      const top = f(L - bh);
      const col = f(Math.max(x0 + 0.1 + 3, 1.6));
      const lip = f(x1 - 1.4);
      return [
        // the column: its outer edge drawn, its inner edge open where the halves meet
        h("path", { d: `M${x0} -2H${col}V${top}H${x0}Z`, fill: c.paint.shade }),
        h("path", { d: `M${col} -2V${top}`, ...c.stroke(c.paint.line, c.line) }),
        h("path", { d: `M${x0} ${top}H${lip}L${x1} ${f(L)}H${x0}Z`, fill: c.paint.face }),
        h("path", { d: `M${x0} ${top}H${lip}L${x1} ${f(L)}H${x0}`, ...c.stroke(c.paint.line, c.line) }),
        c.lod >= 1 && fine(c, `M${x0} ${f(top + bh * 0.45)}H${f(lip + 0.45 * (x1 - lip))}`),
        c.lod >= 2 && dot(c, (x0 + lip) / 2 + 0.6, top + bh * 0.72, 0.4, c.paint.detail),
      ];
    },
  },
  {
    // one wheel under the middle, on a fork: drawn by the right leg alone
    id: "unicycle",
    draw: (c) => {
      if (c.side !== "R") return null;
      const L = c.anchors.leg;
      const f = c.fix;
      const cx = middle(c);
      const r = f(clamp(0.45 * L + 1.6, 3, 4.6));
      const cy = f(L - r);
      const ticks =
        c.lod >= 2 &&
        fine(
          c,
          Array.from({ length: 10 }, (_, i) => {
            const t = (i * Math.PI) / 5;
            return `M${f(cx + Math.cos(t) * (r - 0.1))} ${f(cy + Math.sin(t) * (r - 0.1))}L${f(cx + Math.cos(t) * (r - 0.7))} ${f(cy + Math.sin(t) * (r - 0.7))}`;
          }).join(""),
        );
      const spokes =
        c.lod >= 1 &&
        fine(
          c,
          [0, 1, 2]
            .map((i) => {
              const t = (i * Math.PI) / 3 + Math.PI / 6;
              const dx = Math.cos(t) * (r - 1);
              const dy = Math.sin(t) * (r - 1);
              return `M${f(cx - dx)} ${f(cy - dy)}L${f(cx + dx)} ${f(cy + dy)}`;
            })
            .join(""),
        );
      return [
        disc(c, cx, cy, r, c.paint.shade),
        c.lod >= 1 && disc(c, cx, cy, r - 1),
        spokes,
        ticks,
        h("path", {
          d: `M${f(cx - 1.4)} -2L${f(cx - 0.9)} ${cy}M${f(cx + 1.4)} -2L${f(cx + 0.9)} ${cy}`,
          ...c.stroke(),
        }),
        disc(c, cx, cy, 0.7, c.paint.shade),
      ];
    },
  },
  {
    // stumpy legs that widen to the ground, with a sole
    id: "stubs",
    draw: (c) => {
      const L = c.anchors.leg;
      const f = c.fix;
      return [
        h("path", {
          d: `M-1.3 -2L-1.7 ${f(L - 1)}Q-1.7 ${f(L)} -0.8 ${f(L)}H0.8Q1.7 ${f(L)} 1.7 ${f(L - 1)}L1.3 -2Z`,
          ...c.outline(),
        }),
        c.lod >= 1 && fine(c, `M-1.6 ${f(L - 0.9)}H1.6`),
        c.lod >= 2 && fine(c, `M0.5 ${f(L - 0.1)}V${f(L - 0.7)}`),
      ];
    },
  },
  {
    // a short furry leg on a round paw with toes
    id: "paws",
    draw: (c) => {
      const L = c.anchors.leg;
      const f = c.fix;
      return [
        h("rect", { x: -1.25, y: -2, width: 2.5, height: f(L + 0.6), rx: 1.2, ...c.outline() }),
        h("ellipse", { cx: 0.5, cy: f(L - 1.3), rx: 2.4, ry: 1.3, ...c.outline() }),
        c.lod >= 2 && fine(c, `M0.1 ${f(L - 0.05)}V${f(L - 0.8)}M1.3 ${f(L - 0.1)}V${f(L - 0.8)}`, c.paint.line),
      ];
    },
  },
  {
    // a thin leg on a big flat foot that points out
    id: "feet",
    draw: (c) => {
      const L = c.anchors.leg;
      const f = c.fix;
      return [
        bone(c, -2, L - 1.2),
        h("ellipse", { cx: 1.3, cy: f(L - 1.3), rx: 2.7, ry: 1.3, ...c.outline(c.paint.shade) }),
        c.lod >= 2 && fine(c, `M2.1 ${f(L - 0.1)}Q2.6 ${f(L - 1.1)} 3.4 ${f(L - 1.3)}`),
      ];
    },
  },
  {
    // trousers and a shoe
    id: "shoes",
    draw: (c) => {
      const L = c.anchors.leg;
      const f = c.fix;
      return [
        h("rect", { x: -1.3, y: -2, width: 2.6, height: f(L + 0.6), rx: 0.4, ...c.outline(c.paint.shade) }),
        c.lod >= 2 && fine(c, `M0.3 0V${f(L - 2)}`),
        h("path", { d: `M-2 ${f(L)}A2.6 1.5 0 0 1 3.2 ${f(L)}Z`, fill: c.paint.line }),
        c.lod >= 2 && fine(c, `M0.2 ${f(L - 1)}L0.9 ${f(L - 1.15)}`, c.paint.face),
      ];
    },
  },
  {
    // trousers tucked into a work boot with a toe cap
    id: "boots",
    draw: (c) => {
      const L = c.anchors.leg;
      const f = c.fix;
      const top = f(L - 3.6);
      return [
        h("rect", { x: -1.3, y: -2, width: 2.6, height: f(top + 2.6), rx: 0.4, ...c.outline(c.paint.shade) }),
        h("path", {
          d: `M-1.6 ${top}H1.5V${f(L - 1.9)}Q3.1 ${f(L - 1.9)} 3.1 ${f(L - 0.5)}V${f(L)}H-1.6Z`,
          fill: c.paint.line,
          stroke: c.paint.line,
          "stroke-width": c.line,
          "stroke-linejoin": "round",
        }),
        c.lod >= 1 && fine(c, `M-1.2 ${f(top + 0.8)}H1.1`, c.paint.face),
        c.lod >= 2 &&
          fine(c, `M-1.3 ${f(L - 0.55)}H2.7M1.7 ${f(L - 1.6)}Q2.5 ${f(L - 1.4)} 2.6 ${f(L - 0.8)}`, c.paint.face),
      ];
    },
  },
];
