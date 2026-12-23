/**
 * The critter kit's own helpers, shared between its files and not part of the API: this file is not in the barrel, so
 * llms.txt does not offer them either.
 */
import type { Status } from "../status";
import { h, type VNode } from "../vnode";
import {
  CRITTER_PAINT,
  critterFix,
  critterHash,
  critterLoopStyle,
  critterRng,
  type CritterAnchors,
  type CritterBox,
  type CritterEyeSocket,
  type CritterKind,
  type CritterPaint,
  type CritterPartCtx,
  type CritterPupil,
  type CritterSize,
  type CritterTraits,
  type ResolvedCritterPose,
} from "./critter-kit";

/** What critterCtx needs to hand a part its context. */
interface CritterCtxInit {
  seed: string;
  traits: CritterTraits;
  kind: CritterKind;
  status: Status;
  pose: ResolvedCritterPose;
  size: CritterSize;
  lod: 0 | 1 | 2;
  /** One screen pixel in drawing units. */
  line: number;
  anchors: CritterAnchors;
  box: CritterBox;
  /** Default "R". */
  side?: "L" | "R";
  /** Names the part's seeded stream and its loops' phase: "part:<slot>:<id>", "prop:<id>", "mark:<id>". */
  stream: string;
  /** Default CRITTER_PAINT. */
  paint?: CritterPaint;
}

/** The context a part draws with. */
function critterCtx(init: CritterCtxInit): CritterPartCtx {
  const fix = critterFix;
  // to a thousandth, so a contour is one screen pixel within 0.01 at every size
  const line = Math.round(fix(init.line * 1000, "line")) / 1000;
  const feature = fix(init.line * 1.5, "feature");
  const radius = fix(init.line * 2, "radius");
  const paint = init.paint ?? CRITTER_PAINT;
  const pose = init.pose;
  const lod = init.lod;
  const outline = (fill: string = paint.face) => ({
    fill,
    stroke: paint.line,
    "stroke-width": line,
    "stroke-linejoin": "round",
  });
  const stroke = (color: string = paint.line, width: number = feature) => ({
    fill: "none",
    stroke: color,
    "stroke-width": fix(width, "stroke width"),
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  });

  function pupilAt(kind: CritterPupil, x: number, y: number, p: number, s: CritterEyeSocket, glint: boolean): VNode[] {
    switch (kind) {
      case "bar":
        return [
          h("rect", {
            x: fix(x - s.rx * 0.6, "eye x"),
            y: fix(y - s.ry * 0.25, "eye y"),
            width: fix(s.rx * 1.2, "eye width"),
            height: fix(Math.max(s.ry * 0.5, line), "eye height"),
            rx: fix(Math.min(s.ry * 0.2, radius / 2)),
            fill: paint.line,
          }),
        ];
      case "ring":
        return [
          h("circle", { cx: fix(x), cy: fix(y), r: fix(p * 0.6, "eye r"), ...stroke(paint.line, feature) }),
          lod >= 1 && h("circle", { cx: fix(x), cy: fix(y), r: fix(Math.max(p * 0.2, line * 0.6)), fill: paint.line }),
        ].filter((n): n is VNode => !!n);
      case "pixel": {
        const m = Math.min(s.rx, s.ry);
        if (lod === 0) {
          const side = fix(m * 0.9, "eye pixel");
          return [
            h("rect", { x: fix(x - side / 2), y: fix(y - side / 2), width: side, height: side, fill: paint.line }),
          ];
        }
        const side = fix(m * 0.45, "eye pixel");
        const gap = fix(m * 0.1);
        const out: VNode[] = [];
        for (const dx of [-1, 1])
          for (const dy of [-1, 1])
            out.push(
              h("rect", {
                x: fix(x + (dx < 0 ? -side - gap / 2 : gap / 2)),
                y: fix(y + (dy < 0 ? -side - gap / 2 : gap / 2)),
                width: side,
                height: side,
                fill: paint.line,
              }),
            );
        return out;
      }
      default:
        return [
          h("circle", { cx: fix(x, "eye x"), cy: fix(y, "eye y"), r: fix(p, "eye r"), fill: paint.line }),
          glint &&
            h("circle", {
              cx: fix(x - p * 0.35),
              cy: fix(y - p * 0.35),
              r: fix(p * 0.32),
              fill: paint.eye,
            }),
        ].filter((n): n is VNode => !!n);
    }
  }

  function eyes(sockets: readonly CritterEyeSocket[], pupil: CritterPupil = "dot"): VNode[] {
    const expr = pose.eyes;
    const out: VNode[] = [];
    for (const given of sockets) {
      const s = { ...given };
      const { cx, cy } = s;
      const none = s.shape === "none";
      if (expr === "wide" && !none) {
        s.rx *= 1.2;
        s.ry *= 1.2;
      }
      const m = Math.min(s.rx, s.ry);
      // a bare dot made wide grows a socket round it: an eye that has seen something
      if (expr === "wide" && none)
        out.push(h("circle", { cx: fix(cx), cy: fix(cy), r: fix(m * 1.3, "eye socket"), ...outline(paint.eye) }));
      else if (!none)
        out.push(
          s.shape === "square"
            ? h("rect", {
                x: fix(cx - s.rx, "eye x"),
                y: fix(cy - s.ry, "eye y"),
                width: fix(s.rx * 2, "eye width"),
                height: fix(s.ry * 2, "eye height"),
                rx: fix(Math.min(radius, m * 0.6)),
                ...outline(paint.eye),
              })
            : h("ellipse", {
                cx: fix(cx),
                cy: fix(cy),
                rx: fix(s.rx, "eye rx"),
                ry: fix(s.ry, "eye ry"),
                ...outline(paint.eye),
              }),
        );
      let p = none ? m : m * 0.55;
      if (expr === "wide") p = none ? m * 0.5 : p * 0.6;
      const glint = lod === 2 && pupil === "dot" && p >= 1.2 && expr !== "wide";
      const ex = s.rx;
      const ey = s.ry;
      const curve = (d: string) => h("path", { d, ...stroke(paint.line, feature) });
      switch (expr) {
        case "up":
          out.push(...pupilAt(pupil, cx, cy - (none ? 0 : 0.35 * ey), p, s, glint));
          break;
        case "down":
          out.push(...pupilAt(pupil, cx, cy + (none ? 0.2 * ey : 0.35 * ey), p, s, glint));
          break;
        case "side":
          out.push(...pupilAt(pupil, cx + (none ? 0.2 * ex : 0.35 * ex), cy, p, s, glint));
          break;
        case "half": {
          const r = fix(p, "eye r");
          out.push(
            h("path", { d: `M${fix(cx - r)} ${fix(cy)}A${r} ${r} 0 0 0 ${fix(cx + r)} ${fix(cy)}Z`, fill: paint.line }),
            h("path", {
              d: `M${fix(cx - r - line)} ${fix(cy)}H${fix(cx + r + line)}`,
              ...stroke(paint.line, line),
            }),
          );
          break;
        }
        case "closed":
          out.push(curve(`M${fix(cx - ex)} ${fix(cy)}Q${fix(cx)} ${fix(cy + 0.7 * ey)} ${fix(cx + ex)} ${fix(cy)}`));
          break;
        case "happy":
          out.push(
            curve(
              `M${fix(cx - ex)} ${fix(cy + 0.3 * ey)}Q${fix(cx)} ${fix(cy - 0.9 * ey)} ${fix(cx + ex)} ${fix(cy + 0.3 * ey)}`,
            ),
          );
          break;
        case "squint":
          out.push(curve(`M${fix(cx - ex)} ${fix(cy)}Q${fix(cx)} ${fix(cy - 0.3 * ey)} ${fix(cx + ex)} ${fix(cy)}`));
          break;
        case "cross": {
          const ax = fix(0.7 * ex);
          const ay = fix(0.7 * ey);
          out.push(
            curve(
              `M${fix(cx - ax)} ${fix(cy - ay)}L${fix(cx + ax)} ${fix(cy + ay)}M${fix(cx + ax)} ${fix(cy - ay)}L${fix(cx - ax)} ${fix(cy + ay)}`,
            ),
          );
          break;
        }
        default:
          out.push(...pupilAt(pupil, cx, cy, p, s, glint));
      }
    }
    return out;
  }

  function mouth(width: number): VNode[] {
    const w = fix(width, "mouth width");
    const hw = fix(w / 2);
    const st = stroke(paint.line, feature);
    switch (pose.mouth) {
      case "none":
        return [];
      case "smile":
        return [h("path", { d: `M${-hw} ${fix(-0.08 * w)}Q0 ${fix(0.5 * w)} ${hw} ${fix(-0.08 * w)}`, ...st })];
      case "frown":
        return [h("path", { d: `M${-hw} ${fix(0.2 * w)}Q0 ${fix(-0.4 * w)} ${hw} ${fix(0.2 * w)}`, ...st })];
      case "open":
        return [h("ellipse", { cx: 0, cy: fix(0.05 * w), rx: fix(0.25 * w), ry: fix(0.18 * w), fill: paint.line })];
      case "o":
        return [
          h("circle", {
            cx: 0,
            cy: 0,
            r: fix(Math.max(0.18 * w, line)),
            ...outline(paint.eye),
            "stroke-width": feature,
          }),
        ];
      case "grit": {
        const gh = fix(Math.max(1.6, line * 2.4));
        return [
          h("rect", {
            x: -hw,
            y: fix(-gh / 2),
            width: w,
            height: gh,
            rx: fix(Math.min(radius / 2, gh / 3)),
            ...outline(paint.eye),
          }),
          h("path", {
            d: `M${fix(-hw + line)} 0H${fix(hw - line)}`,
            stroke: paint.line,
            "stroke-width": fix(line * 0.75),
          }),
          w >= 4 &&
            h("path", {
              d: `M${fix(-w / 6)} ${fix(-gh / 2)}V${fix(gh / 2)}M${fix(w / 6)} ${fix(-gh / 2)}V${fix(gh / 2)}`,
              stroke: paint.line,
              "stroke-width": fix(line * 0.75),
            }),
        ].filter((n): n is VNode => !!n);
      }
      default:
        return [h("path", { d: `M${-hw} 0H${hw}`, ...st })];
    }
  }

  return {
    seed: init.seed,
    traits: init.traits,
    kind: init.kind,
    status: init.status,
    pose,
    size: init.size,
    lod,
    side: init.side ?? "R",
    line,
    feature,
    radius,
    paint,
    anchors: init.anchors,
    box: init.box,
    rng: critterRng(critterHash(`${init.seed}\u0000${init.stream}`)),
    outline,
    stroke,
    loop: (motion, options) =>
      critterLoopStyle({ motion, ...options }, init.stream, init.seed, line, pose.active && lod >= 1),
    eyes,
    mouth,
    fix,
  };
}

export { critterCtx, type CritterCtxInit };
