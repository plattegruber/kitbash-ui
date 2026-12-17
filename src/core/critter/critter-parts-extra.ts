// Gear, livery and quirks: what makes two critters of the same build tell apart up close. All drawn in the hip's
// frame on the torso box (head quirks: the neck's frame on the head box), and from md up only, except a tail, which
// is silhouette. One-sided details sit on traits.side. Bodies come in many shapes (a capsule, a hex, a pear), so
// nothing here reaches into the torso's corners: details keep an inset that every built-in body covers.
import { h, type VNode } from "../vnode";
import type { CritterPart, CritterPartCtx } from "./critter-kit";

/** +1 when the critter's one-sided details sit on the right, -1 on the left. */
const sideSign = (c: CritterPartCtx) => (c.traits.side === "L" ? -1 : 1);
/** How far in from the torso's sides a detail stays, so it lands on any body shape. */
const inset = (c: CritterPartCtx) => Math.max(2, 0.14 * c.box.w);
/** A thin line in the detail ink. */
const fine = (c: CritterPartCtx, d: string, color = c.paint.detail) => h("path", { d, ...c.stroke(color, c.line) });
/** A dot. */
const dot = (c: CritterPartCtx, x: number, y: number, r: number, fill = c.paint.line) =>
  h("circle", { cx: c.fix(x), cy: c.fix(y), r: c.fix(r), fill });
/** A stroke with an ink edge: a tube `w` wide, for tails and cables that must read as solid things. */
const tube = (c: CritterPartCtx, d: string, w: number, fill = c.paint.face): VNode[] => [
  h("path", { d, ...c.stroke(c.paint.line, w + 2 * c.line) }),
  h("path", { d, ...c.stroke(fill, w) }),
];
/** The lamp's side in screen px at each size, as critter() draws it: the chest panel grows to hold it. */
const LAMP_PX = { sm: 5, md: 6, lg: 7, xl: 11 } as const;
/** The chest panel's side once grown round the lamp, in drawing units. */
const grown = (c: CritterPartCtx, side: number) => Math.max(side, (LAMP_PX[c.size] ?? 6) * c.line + 2 * c.line);
/** The chest panel's half width, as drawn, in the hip's frame. */
const chestHalf = (c: CritterPartCtx) => grown(c, c.anchors.chest.w) / 2;
/** The chest panel's top and bottom, as drawn, in the hip's frame. */
const chestSpan = (c: CritterPartCtx) => {
  const ch = c.anchors.chest;
  const mid = ch.y + ch.h / 2 - c.anchors.hip[1];
  const half = grown(c, ch.h) / 2;
  return [mid - half, mid + half] as const;
};

/** Gear: something a critter wears or carries. */
export const GEAR_PARTS: readonly CritterPart[] = [
  { id: "none", weight: 3, draw: () => null },
  {
    // a knitted band round the neck, knotted on the side, its two ends hanging
    id: "scarf",
    minLod: 1,
    draw: (c) => {
      const { y, w } = c.box;
      const f = c.fix;
      const k = sideSign(c);
      const bw = Math.min(w + 1, 0.7 * w + 4);
      // the knot beside the chest panel, so the panel never hides it
      const kx = f(k * Math.min(chestHalf(c) + 1.4, bw / 2 - 0.6));
      const ky = f(y + 1.5);
      const end = (dx: number, len: number) => {
        const x = kx + k * dx;
        return `M${f(x - 0.9)} ${ky}L${f(x - 0.9 + k * 0.8)} ${f(ky + len)}H${f(x + 0.9 + k * 0.8)}L${f(x + 0.9)} ${ky}Z`;
      };
      // the other end trails out and down past the torso's edge, so the scarf shows in the silhouette; a notched
      // tail that sags, not a bar that sticks straight out
      const fx = f(k * (w / 2 + 2.6));
      const fy = f(ky + 3.2);
      const mx = f((kx + fx) / 2 + k * 0.6);
      const fly = `M${kx} ${f(ky - 0.9)}Q${mx} ${f(ky - 0.9)} ${f(fx + k * 0.5)} ${f(fy - 0.9)}L${f(fx - k * 0.2)} ${f(fy - 0.1)}L${f(fx + k * 0.1)} ${f(fy + 1)}Q${f(mx - k * 0.8)} ${f(ky + 1.4)} ${kx} ${f(ky + 0.9)}Z`;
      return [
        h("path", { d: fly, ...c.outline(c.paint.shade) }),
        h("path", { d: end(0.2, 5), ...c.outline(c.paint.shade) }),
        h("rect", {
          x: f(-bw / 2),
          y: f(y - 0.3),
          width: f(bw),
          height: 3,
          rx: 1.2,
          ...c.outline(c.paint.shade),
        }),
        h("ellipse", { cx: kx, cy: ky, rx: 1.2, ry: 1.1, ...c.outline(c.paint.shade) }),
        c.lod >= 2 &&
          fine(
            c,
            [-0.3, 0.3]
              .map((t) => `M${f(t * bw)} ${f(y + 0.2)}v1.8`)
              .concat(
                [kx + k * 0.2].map(
                  (x) => `M${f(x + k * 0.8 - 0.5)} ${f(ky + 5)}v0.7M${f(x + k * 0.8 + 0.5)} ${f(ky + 5)}v0.7`,
                ),
              )
              .join(""),
          ),
      ];
    },
  },
  {
    // a name badge clipped beside the chest panel
    id: "badge",
    minLod: 1,
    draw: (c) => {
      const { y, w, h: bh } = c.box;
      const f = c.fix;
      const k = sideSign(c);
      const half = chestHalf(c);
      const [, below] = chestSpan(c);
      const room = w / 2 - half;
      const bw = room >= 4.2 ? 3 : 2.5;
      // beside the panel where there is room, else under it
      const beside = room >= bw + 1.1;
      const cx = f(beside ? -k * (half + room / 2) : -k * half * 0.5);
      const [above] = chestSpan(c);
      const top = f(beside ? Math.max(y + 3.2, above + 0.8) : Math.min(below + 0.6, y + bh - 3.2));
      if (!beside && top < below) return null;
      return [
        h("rect", { x: f(cx - bw / 2), y: top, width: bw, height: 2.3, rx: 0.4, ...c.outline() }),
        h("rect", { x: f(cx - 0.5), y: f(top - 0.5), width: 1, height: 0.9, rx: 0.2, ...c.outline(c.paint.shade) }),
        c.lod >= 2 &&
          fine(
            c,
            `M${f(cx - bw / 2 + 0.6)} ${f(top + 1)}H${f(cx + bw / 2 - 0.6)}M${f(cx - bw / 2 + 0.6)} ${f(top + 1.6)}H${f(cx + 0.2)}`,
          ),
      ];
    },
  },
  {
    // a belt at the hip with a buckle, a pouch on the side and a tool in it
    id: "toolbelt",
    minLod: 1,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const f = c.fix;
      const k = sideSign(c);
      const by = f(y + bh - 3.4);
      const px = f(k * (w / 2 - inset(c) - 0.2));
      return [
        h("rect", { x: f(x - 0.3), y: by, width: f(w + 0.6), height: 2, rx: 0.6, ...c.outline(c.paint.shade) }),
        // a wrench standing in the pouch, then the pouch over its handle
        h("path", { d: `M${f(px - k * 0.3)} ${f(by + 1)}V${f(by - 1.8)}`, ...c.stroke() }),
        h("path", {
          d: `M${f(px - k * 0.3 - 0.9)} ${f(by - 1.4)}V${f(by - 2.4)}M${f(px - k * 0.3 + 0.9)} ${f(by - 1.4)}V${f(by - 2.4)}`,
          ...c.stroke(c.paint.line, c.line),
        }),
        h("rect", { x: f(px - 1.3), y: f(by + 0.4), width: 2.6, height: 2.6, rx: 0.5, ...c.outline(c.paint.shade) }),
        h("rect", { x: -0.9, y: f(by + 0.2), width: 1.8, height: 1.6, rx: 0.3, ...c.outline() }),
        c.lod >= 2 && fine(c, `M${f(px - 1.3)} ${f(by + 1.3)}H${f(px + 1.3)}`),
        c.lod >= 2 && fine(c, `M0 ${f(by + 0.5)}V${f(by + 1.5)}`, c.paint.line),
      ];
    },
  },
  {
    // a pack on the back, peeking out on the side, with a grab loop and a pocket
    id: "backpack",
    minLod: 1,
    behind: true,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const f = c.fix;
      const k = sideSign(c);
      const ph = f(bh * 0.72);
      const px = f(k > 0 ? x + w - 2.5 : x - 2.5);
      const out = f(k > 0 ? px + 5 : px);
      return [
        h("path", {
          d: `M${f(px + 1.4)} ${f(y + 1.6)}Q${f(px + 2.5)} ${f(y - 0.6)} ${f(px + 3.6)} ${f(y + 1.6)}`,
          ...c.stroke(c.paint.line, c.feature),
        }),
        h("rect", { x: px, y: f(y + 1.4), width: 5, height: ph, rx: c.radius, ...c.outline(c.paint.shade) }),
        h("path", {
          d: `M${f(out - k * 2.2)} ${f(y + 1.4 + ph * 0.55)}h${f(k * 2.2)}`,
          ...c.stroke(c.paint.line, c.line),
        }),
        c.lod >= 2 && fine(c, `M${f(out - k * 1.6)} ${f(y + 2.3)}V${f(y + 1.4 + ph * 0.55 - 0.6)}`),
      ];
    },
  },
  {
    // a power lead from the back of the torso to a plug lying on the ground
    id: "cable",
    minLod: 1,
    behind: true,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const f = c.fix;
      const k = sideSign(c);
      const g = c.anchors.leg;
      const sx = f(k > 0 ? x + w - 1.5 : x + 1.5);
      const sy = f(y + bh - 2);
      const lie = f(g - 0.6);
      const px = f(sx + k * 6.5);
      const d = `M${sx} ${sy}C${f(sx + k * 3.5)} ${f(sy + 0.5)} ${f(sx + k * 1)} ${lie} ${f(sx + k * 3.5)} ${lie}H${f(px - k * 1)}`;
      return [
        h("path", { d, ...c.stroke(c.paint.line, c.feature) }),
        h("rect", {
          x: f(px - 1),
          y: f(g - 1.6),
          width: 2,
          height: 1.6,
          rx: 0.3,
          ...c.outline(c.paint.shade),
        }),
        c.lod >= 2 &&
          fine(
            c,
            `M${f(px + k * 1)} ${f(g - 1.1)}h${f(k * 0.8)}M${f(px + k * 1)} ${f(g - 0.5)}h${f(k * 0.8)}`,
            c.paint.line,
          ),
      ];
    },
  },
  {
    // a curling tail from behind: a silhouette, so drawn at every size
    id: "tail",
    behind: true,
    draw: (c) => {
      const { y, w, h: bh } = c.box;
      const f = c.fix;
      const k = sideSign(c);
      const sx = f(k * (w / 2 - 2.5));
      const sy = f(y + bh - 2.2);
      const tx = f(k * (w / 2 + 5.2));
      const ty = f(sy - 8.5);
      const d = `M${sx} ${sy}C${f(k * (w / 2 + 5))} ${f(sy + 1.5)} ${f(k * (w / 2 + 1.5))} ${f(sy - 6.5)} ${tx} ${ty}`;
      if (c.lod === 0) return h("path", { d, ...c.stroke(c.paint.line, c.feature * 1.4) });
      return [
        ...tube(c, d, 2.1),
        // a tuft at the tip
        c.lod >= 2 &&
          h("path", {
            d: `M${tx} ${ty}l${f(-k * 0.2)} -1.4M${tx} ${ty}l${f(k * 0.9)} -1M${tx} ${ty}l${f(k * 1.3)} 0`,
            ...c.stroke(c.paint.line, c.line),
          }),
      ];
    },
  },
  {
    // an ID card on a cord round the neck, hanging beside the chest panel
    id: "lanyard",
    minLod: 1,
    draw: (c) => {
      const { y } = c.box;
      const f = c.fix;
      const k = sideSign(c);
      const ny = c.anchors.neck[1] - c.anchors.hip[1];
      const cx = f(-k * (chestHalf(c) + 1.6));
      const top = f(y + 3.4);
      return [
        h("path", {
          d: `M${f(-k * 1.8)} ${f(ny + 0.6)}L${cx} ${top}M${f(k * 1.2)} ${f(ny + 0.6)}L${f(cx + k * 0.6)} ${top}`,
          ...c.stroke(c.paint.line, c.line),
        }),
        h("rect", { x: f(cx - 1.25), y: top, width: 2.5, height: 3.2, rx: 0.4, ...c.outline() }),
        h("rect", { x: f(cx - 0.75), y: f(top + 0.6), width: 1.5, height: 1.2, rx: 0.2, fill: c.paint.detail }),
        c.lod >= 2 && fine(c, `M${f(cx - 0.75)} ${f(top + 2.4)}H${f(cx + 0.75)}`),
      ];
    },
  },
  {
    // a whip flag on a pole at the back (the side away from the working hand), above the head; it flutters while running
    id: "pennant",
    minLod: 1,
    behind: true,
    draw: (c) => {
      const { x, y } = c.box;
      const f = c.fix;
      const px = f(x + 2);
      // a whip flag: at least 10 tall, and always clear of the head
      const top = f(Math.min(y - 9, c.anchors.crown[1] - c.anchors.hip[1] - 4));
      return [
        h("path", { d: `M${px} ${f(y + 1)}V${top}`, ...c.stroke() }),
        h(
          "g",
          { transform: `translate(${px} ${f(top + 0.6)})` },
          h("g", { style: c.loop("swing", { period: 0.9, amount: 8 }) }, [
            h("path", { d: "M0 0L-4.6 1.4L0 3Z", ...c.outline(c.paint.shade) }),
            c.lod >= 2 && fine(c, "M-0.8 0.6L-2.4 1.4L-0.8 2.2"),
          ]),
        ),
        h("circle", { cx: px, cy: top, r: 0.7, ...c.outline() }),
      ];
    },
  },
];

/** Livery: detail strokes on the torso, never texture. */
export const LIVERY_PARTS: readonly CritterPart[] = [
  { id: "plain", weight: 2, minLod: 1, draw: () => null },
  {
    // a racing stripe: two lines round the lower torso
    id: "stripe",
    minLod: 1,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const f = c.fix;
      const i = inset(c);
      const sy = y + bh * 0.72;
      return fine(c, `M${f(x + i)} ${f(sy)}H${f(x + w - i)}M${f(x + i)} ${f(sy + 1.3)}H${f(x + w - i)}`);
    },
  },
  {
    // four rivets, only where they can be seen
    id: "rivets",
    minLod: 2,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const i = inset(c) + 0.2;
      const r = Math.max(0.5, 0.65 * c.line);
      return [
        [x + i, y + 2.4],
        [x + w - i, y + 2.4],
        [x + i, y + bh - 1.9],
        [x + w - i, y + bh - 1.9],
      ].map(([cx, cy]) => dot(c, cx, cy, r, c.paint.detail));
    },
  },
  {
    // panel seams: a door outline on one side, with a bolt where the seams meet
    id: "seams",
    minLod: 1,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const f = c.fix;
      const k = sideSign(c);
      const i = inset(c);
      const sx = f(-k * (w / 2 - i - 1.4));
      const sy = f(y + bh * 0.62);
      return [
        fine(c, `M${f(x + i)} ${sy}H${f(x + w - i)}M${sx} ${sy}V${f(y + bh - 1.2)}`),
        c.lod >= 2 && dot(c, sx - k * 0.9, sy + 1, 0.4, c.paint.detail),
      ];
    },
  },
  {
    // a fleet code: a few bars of different heights, low on the working side
    id: "number-bars",
    minLod: 1,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const f = c.fix;
      const k = sideSign(c);
      const n = 3 + Math.floor(c.rng() * 3);
      const base = f(y + bh - 1.6);
      const right = k > 0 ? x + w - inset(c) : x + inset(c) + n * 0.95 - 0.45;
      const out: VNode[] = [];
      for (let i = 0; i < n; i++) {
        const bh2 = f(0.9 + c.rng() * 1.8);
        out.push(
          h("rect", {
            x: f(right - (i + 1) * 0.95 + 0.4),
            y: f(base - bh2),
            width: 0.55,
            height: bh2,
            fill: c.paint.detail,
          }),
        );
      }
      return out;
    },
  },
  {
    // a pale belly with a ruff of fur at its top
    id: "belly",
    minLod: 1,
    draw: (c) => {
      const { y, w, h: bh } = c.box;
      const f = c.fix;
      const rx = f(0.275 * w);
      const ry = f(0.3 * bh);
      const cy = f(Math.min(y + bh * 0.62, y + bh - 0.9 - ry));
      return [
        h("ellipse", { cx: 0, cy, rx, ry, ...c.stroke(c.paint.detail, c.line), fill: c.paint.face }),
        c.lod >= 2 &&
          fine(c, [-0.4, 0, 0.4].map((t) => `M${f(t * rx - 0.4)} ${f(cy - ry * 0.55)}l0.4 0.6l0.4 -0.6`).join("")),
      ];
    },
  },
  {
    // three spots, one either side of the chest panel and one low: seeded, so each critter wears its own
    id: "spots",
    minLod: 1,
    draw: (c) => {
      const { x, y, w, h: bh } = c.box;
      const f = c.fix;
      const at = [
        [x + w * (0.2 + 0.1 * c.rng()), y + bh * (0.35 + 0.2 * c.rng())],
        [x + w * (0.7 + 0.1 * c.rng()), y + bh * (0.3 + 0.25 * c.rng())],
        [x + w * (0.4 + 0.2 * c.rng()), y + bh * (0.78 + 0.06 * c.rng())],
      ];
      return at.map(([cx, cy], i) => {
        const rx = f(0.9 + 0.6 * c.rng() - (i === 2 ? 0.2 : 0));
        const deg = f(-30 + 60 * c.rng());
        return h("ellipse", {
          cx: f(cx),
          cy: f(cy),
          rx,
          ry: f(rx * 0.7),
          transform: `rotate(${deg} ${f(cx)} ${f(cy)})`,
          fill: c.paint.detail,
        });
      });
    },
  },
];

/** Quirks: one small thing that has happened to this critter. */
export const QUIRK_PARTS: readonly CritterPart[] = [
  { id: "none", weight: 6, draw: () => null },
  {
    // a bandage crossed on a top corner of the head
    id: "bandage",
    minLod: 1,
    on: "head",
    draw: (c) => {
      const { y, w } = c.box;
      const f = c.fix;
      const k = sideSign(c);
      const cx = f(k * (w / 2 - 2.8));
      const cy = f(y + 2.6);
      const strip = (deg: number) =>
        h("rect", {
          x: f(cx - 2),
          y: f(cy - 0.65),
          width: 4,
          height: 1.3,
          rx: 0.4,
          transform: `rotate(${deg} ${cx} ${cy})`,
          ...c.outline(),
        });
      return [
        strip(40),
        strip(-40),
        c.lod >= 2 && h("rect", { x: f(cx - 0.5), y: f(cy - 0.45), width: 1, height: 0.9, fill: c.paint.shade }),
      ];
    },
  },
  {
    // a star sticker low on the torso
    id: "sticker",
    minLod: 1,
    on: "body",
    draw: (c) => {
      const { y, w, h: bh } = c.box;
      const f = c.fix;
      const k = sideSign(c);
      const cx = k * (w / 2 - inset(c) - 0.3);
      const cy = y + bh - 2.9;
      const star = (ro: number, ri: number) => {
        const pts: string[] = [];
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 5;
          const r = i % 2 ? ri : ro;
          pts.push(`${f(cx + r * Math.cos(a))},${f(cy + r * Math.sin(a))}`);
        }
        return pts.join(" ");
      };
      return [
        h("polygon", { points: star(1.7, 0.75), ...c.outline() }),
        c.lod >= 2 && h("polygon", { points: star(0.7, 0.32), fill: c.paint.detail }),
      ];
    },
  },
  {
    // a ding in the top of the head, with two hairline cracks
    id: "dent",
    minLod: 1,
    on: "head",
    draw: (c) => {
      const { y, w } = c.box;
      const f = c.fix;
      const k = sideSign(c);
      const cx = f(k * w * 0.24);
      const cy = f(y + 1.5);
      return [
        h("path", {
          d: `M${f(cx - 1.3)} ${f(cy - 0.4)}Q${cx} ${f(cy + 1)} ${f(cx + 1.3)} ${f(cy - 0.4)}`,
          ...c.stroke(),
        }),
        c.lod >= 2 && fine(c, `M${f(cx - 1.3)} ${f(cy - 0.4)}l-0.7 0.6M${f(cx + 0.2)} ${f(cy + 0.5)}l0.3 0.9l-0.3 0.5`),
      ];
    },
  },
  {
    // a seedling come up beside the crown
    id: "sprout",
    minLod: 1,
    on: "head",
    draw: (c) => {
      const { y, w } = c.box;
      const f = c.fix;
      const k = sideSign(c);
      const sx = f(k * w * 0.18);
      const sy = f(y + 0.6);
      const top = f(sy - 2.4);
      const leaf = (dir: number, len: number) =>
        h("path", {
          d: `M${sx} ${top}Q${f(sx + dir * len * 0.5)} ${f(top - len * 0.55)} ${f(sx + dir * len)} ${f(top - 0.2)}Q${f(sx + dir * len * 0.5)} ${f(top + len * 0.35)} ${sx} ${top}Z`,
          ...c.outline(c.paint.shade),
        });
      return [
        h("path", { d: `M${sx} ${sy}Q${f(sx - k * 0.5)} ${f(sy - 1.2)} ${sx} ${top}`, ...c.stroke() }),
        leaf(k, 2.6),
        leaf(-k, 1.8),
        c.lod >= 2 && fine(c, `M${sx} ${top}L${f(sx + k * 1.8)} ${f(top - 0.35)}`),
      ];
    },
  },
  {
    // a square patch sewn over a hole, a little askew
    id: "patch",
    minLod: 1,
    on: "body",
    draw: (c) => {
      const { y, w, h: bh } = c.box;
      const f = c.fix;
      const k = sideSign(c);
      const cx = f(-k * (w / 2 - inset(c) - 1));
      const cy = f(y + bh - 3.2);
      // running stitches just inside the edge, like a dashed seam
      const e = 1.05;
      const stitches = [-0.55, 0.45]
        .flatMap((t) => [
          `M${f(cx + t)} ${f(cy - e)}h0.4`,
          `M${f(cx + t)} ${f(cy + e)}h0.4`,
          `M${f(cx - e)} ${f(cy + t)}v0.4`,
          `M${f(cx + e)} ${f(cy + t)}v0.4`,
        ])
        .join("");
      return h("g", { transform: `rotate(${-k * 8} ${cx} ${cy})` }, [
        h("rect", { x: f(cx - 1.5), y: f(cy - 1.5), width: 3, height: 3, rx: 0.3, ...c.outline(c.paint.shade) }),
        c.lod >= 2 && fine(c, stitches, c.paint.line),
      ]);
    },
  },
];
