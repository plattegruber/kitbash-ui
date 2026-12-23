// isoCritter: a critter() standing in a scene. Where its feet land, how it scales with the unit, what moves, what a
// press selects, and where the scene sorts and frames it.
import { describe, expect, it } from "vitest";
import { critter } from "../src/core/critter/critter";
import { isoCritter } from "../src/core/iso/iso-critter";
import { isoBox } from "../src/core/iso/parts";
import { project, type Vec3 } from "../src/core/iso/projection";
import { drawOrder, isoGroup, isoScene, type IsoCtx, type IsoPart } from "../src/core/iso/scene";
import { STATUSES } from "../src/core/status";
import { HIT_MIN } from "../src/core/ui/selectable";
import { toHtml, type VNode } from "../src/core/vnode";

const ctx = (unit = 32, offset: Vec3 = [0, 0, 0]): IsoCtx => ({ unit, pid: "t", offset });
/** The first node with `tag` in a tree, depth first. */
function find(node: VNode, test: (n: VNode) => boolean): VNode | undefined {
  if (test(node)) return node;
  for (const child of node.children) {
    const hit = typeof child === "string" ? undefined : find(child, test);
    if (hit) return hit;
  }
  return undefined;
}
/** The translate and the scale a part's drawing is placed with. */
function placed(part: IsoPart, c = ctx()) {
  const g = find(part.render(c), (n) => typeof n.attrs.transform === "string" && /scale/.test(n.attrs.transform))!;
  const [, x, y, scale] = /^translate\((\S+) (\S+)\) scale\((\S+)\)$/.exec(String(g.attrs.transform))!.map(Number);
  return { x, y, scale, figure: g.children[0] as VNode };
}

describe("isoCritter", () => {
  it("stands its feet on the middle of the square at `at`, at any unit and inside a group", () => {
    for (const unit of [12, 16, 24, 32, 48, 80]) {
      const part = isoCritter({ at: [2, 1, 0.5], name: "builder-07", size: 1.5 });
      const { x, y, scale, figure } = placed(part, ctx(unit));
      const [fx, fy] = project([2.25, 1.25, 0.5], unit);
      const px = Number(figure.attrs.width) * scale;
      // the drawing is 48 wide and its ground line 44 down: the feet are those shares of the square it is drawn in
      expect(x + px / 2).toBeCloseTo(fx, 0);
      expect(y + (px * 44) / 48).toBeCloseTo(fy, 0);
      expect(px).toBeCloseTo(1.5 * unit, 1);
    }
    const moved = placed(isoCritter({ name: "a" }), ctx(32, [3, 0, 0]));
    const still = placed(isoCritter({ name: "a" }));
    expect(moved.x - still.x).toBeCloseTo(project([3, 0, 0], 32)[0], 0);
    expect(moved.y - still.y).toBeCloseTo(project([3, 0, 0], 32)[1], 0);
  });

  it("draws the critter its name draws anywhere else, whole, line for line at the default size and unit", () => {
    const { scale, figure } = placed(isoCritter({ name: "builder-07", status: "blocked", pose: "review" }));
    const own = critter({ name: "builder-07", status: "blocked", pose: "review", size: "lg", crop: "full" });
    expect(scale).toBe(1);
    expect(figure.children).toEqual(own.children);
    expect(figure.attrs.viewBox).toBe("0 0 48 48");
    expect(figure.attrs["data-pose"]).toBe("review");
    // decoration, and sized by the scene: no rem-sized class of the page's critter
    expect(figure.attrs["aria-hidden"]).toBe("true");
    expect(figure.attrs.class).toBeUndefined();
    // a seed keeps the look when the name changes; traits pin it
    const renamed = placed(isoCritter({ name: "builder-08", seed: "builder-07", status: "blocked", pose: "review" }));
    expect(renamed.figure.children).toEqual(own.children);
    expect(placed(isoCritter({ name: "a", traits: { plan: "pod" } })).figure.attrs["data-plan"]).toBe("pod");
    expect(placed(isoCritter({ name: "a", kind: "human" })).figure.attrs["data-kind"]).toBe("human");
  });

  it("is drawn in the detail of the critter size nearest to its pixels, so its lines stay about 1 px", () => {
    const sizes: [unit: number, size: number, px: number][] = [
      [16, 1.5, 24],
      [22, 1.5, 32],
      [32, 1.5, 48],
      [32, 3, 96],
      [64, 1.5, 96],
      [32, 0.75, 24],
    ];
    for (const [unit, size, px] of sizes) {
      const { scale, figure } = placed(isoCritter({ name: "a", size }), ctx(unit));
      expect(figure.attrs.width, `unit ${unit}, size ${size}`).toBe(px);
      expect(scale).toBeCloseTo((size * unit) / px, 3);
      expect(scale).toBeGreaterThan(0.5);
      expect(scale).toBeLessThan(1.6);
    }
  });

  it("only a running critter loops, and `still` stops that one too", () => {
    const html = (status: (typeof STATUSES)[number], still?: boolean) =>
      toHtml(isoCritter({ name: "builder-07", status, still }).render(ctx()));
    expect(html("running")).toMatch(/animation:[^;"]*critter-/);
    expect(html("running", true)).not.toMatch(/animation:[^;"]*critter-/);
    for (const status of STATUSES.filter((s) => s !== "running"))
      expect(html(status), status).not.toMatch(/animation:[^;"]*critter-/);
    // the lamp says the status either way
    expect(html("failed")).toContain('data-status="failed"');
  });

  it("with `select`, a press on it selects that id: a target, not a stop for the keyboard", () => {
    const plain = isoCritter({ name: "a" }).render(ctx());
    expect(toHtml(plain)).not.toContain("data-select");
    for (const unit of [8, 16, 32]) {
      const node = isoCritter({ name: "a", select: "worker:a" }).render(ctx(unit));
      expect(node.attrs["data-select"]).toBe("worker:a");
      expect(node.attrs["aria-hidden"]).toBe("true");
      expect(node.attrs.tabindex).toBeUndefined();
      expect(node.attrs.role).toBeUndefined();
      // under the drawing, a rectangle that takes the pointer: never smaller than a pointer target
      const hit = node.children[0] as VNode;
      expect(hit.tag).toBe("rect");
      expect(hit.attrs["pointer-events"]).toBe("visible");
      expect(Number(hit.attrs.width)).toBeGreaterThanOrEqual(HIT_MIN);
      expect(Number(hit.attrs.height)).toBeGreaterThanOrEqual(HIT_MIN);
    }
    // in a scene that selects, it stays out of the accessibility tree and the scene still has its one group
    const scene = toHtml(
      isoScene(
        { extent: [2, 2, 2], label: "Crew", selectable: true, parts: [isoCritter({ name: "a", select: "a" })] },
        "s",
      ),
    );
    expect(scene).toContain('role="group"');
    expect(scene).not.toContain("tabindex");
  });

  it("sorts as a slim box where it stands, and the scene frames the whole drawing", () => {
    const part = isoCritter({ at: [1, 1, 0], name: "a", size: 1.5 });
    expect(part.footprint).toEqual([0.5, 0.5]);
    expect(part.height).toBe(1.5);
    expect(part.layer).toBe(0);
    const behind = isoBox({ at: [0, 1, 0], size: [0.8, 0.5, 1], key: "behind" });
    const front = isoBox({ at: [1.6, 1, 0], size: [0.8, 0.5, 1], key: "front" });
    const keyed = { ...part, key: "critter" };
    expect(drawOrder([front, keyed, behind]).map((p) => p.key)).toEqual(["behind", "critter", "front"]);
    // the square it is drawn in is wider than the one it stands in: `screen` is that square
    for (const unit of [16, 32]) {
      const [l, t, r, b] = part.screen!(ctx(unit));
      const { x, y } = placed(part, ctx(unit));
      expect(r - l).toBeCloseTo(1.5 * unit, 6);
      expect(b - t).toBeCloseTo(1.5 * unit, 6);
      expect(l).toBeCloseTo(x, 0);
      expect(t).toBeCloseTo(y, 0);
      const svg = isoScene({ extent: [0, 0, 0], unit, padding: 0, label: "One", parts: [part] }, "s");
      const [vx, vy, vw, vh] = String(svg.attrs.viewBox).split(" ").map(Number);
      expect(vx).toBeLessThanOrEqual(l + 0.1);
      expect(vy).toBeLessThanOrEqual(t + 0.1);
      expect(vx + vw).toBeGreaterThanOrEqual(r - 0.1);
      expect(vy + vh).toBeGreaterThanOrEqual(b - 0.1);
    }
  });

  it("keeps its key and a depth given by hand, and moves with its group", () => {
    const part = isoCritter({ name: "a", key: "crew-a", depth: 7 });
    expect(part.key).toBe("crew-a");
    expect(part.depth).toBe(7);
    const group = isoGroup({ at: [2, 0, 0] }, [part]);
    const inGroup = find(group.render(ctx()), (n) => /scale/.test(String(n.attrs.transform ?? "")))!;
    const [dx] = project([2, 0, 0], 32);
    expect(String(inGroup.attrs.transform)).toBe(
      `translate(${(placed(part).x + dx).toFixed(1)} ${(placed(part).y + project([2, 0, 0], 32)[1]).toFixed(1)}) scale(1)`,
    );
    // and the scene frames it there, by the square it is drawn in
    const [l, , r] = group.screen!(ctx());
    expect(r - l).toBeCloseTo(48, 6);
  });

  it("throws naming the part and the prop for what it cannot draw", () => {
    expect(() => isoCritter({ name: "a", size: 0 })).toThrow("isoCritter: `size` must be a finite number, more than 0");
    expect(() => isoCritter({ name: "a", at: [0, NaN, 0] })).toThrow("isoCritter: `at`");
    expect(() => isoCritter({ name: "a", status: "busy" as never })).toThrow("isoCritter: `status`");
    expect(() => isoCritter({} as never)).toThrow("isoCritter: `name` must be a string (got none)");
    expect(() => isoCritter({ name: "a", select: 3 as never })).toThrow("isoCritter: `select`");
  });
});
