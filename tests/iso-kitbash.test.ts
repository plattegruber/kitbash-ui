// Kitbashing a scene from the kit: a part's own label, and a FactoryFloor line standing on a floor of the app's.
import { describe, expect, it } from "vitest";
import { STATUS_META, TONE_VAR } from "../src/core/status";
import { isoTank, isoTower, isoShed } from "../src/core/iso/buildings";
import { factoryFloor } from "../src/core/iso/factory-floor";
import { isoMast } from "../src/core/iso/mast";
import { isoFloor } from "../src/core/iso/parts";
import { isoRack } from "../src/core/iso/rack";
import { isoGroup, isoScene, type IsoChild, type IsoPart } from "../src/core/iso/scene";
import { isoStation } from "../src/core/iso/station";
import { toHtml, type VNode } from "../src/core/vnode";

const html = (parts: IsoChild[]) => toHtml(isoScene({ extent: [8, 8, 3], label: "Site", parts }, "k"));
/** The label among what stands apart from a part: the one in the overlay layer. */
const flagOf = (p: IsoPart) => p.apart?.find((q) => q.layer === 1);
/** How high a part reaches, with what stands apart from it on the floor (a chimney, a lamp, a mast's rings). */
const topOf = (p: IsoPart) => Math.max(...[p, ...(p.apart ?? [])].map((q) => q.at[2] + (q.height ?? 0)));

describe("a part's own label", () => {
  const parts = {
    shed: isoShed({ at: [1, 1, 0], status: "running", label: { title: "Hall" } }),
    flat: isoShed({ at: [1, 1, 0], roof: "flat", label: { title: "Plant" } }),
    tank: isoTank({ at: [1, 1, 0], label: { title: "Cache" } }),
    tower: isoTower({ at: [1, 1, 0], label: { title: "Control" } }),
    rack: isoRack({ at: [1, 1, 0], count: 3, label: { title: "Store" } }),
    mast: isoMast({ at: [1, 1, 0], label: { title: "Live" } }),
    machine: isoStation({ at: [1, 1, 0], label: { title: "Build" } }),
    dock: isoStation({ at: [1, 1, 0], variant: "dock", label: { title: "Ship" } }),
    gate: isoStation({ at: [1, 1, 0], variant: "gate", label: { title: "Review" } }),
  };

  it("stands on the part's own top, within its footprint, whatever the part", () => {
    for (const [name, p] of Object.entries(parts)) {
      const flag = flagOf(p)!;
      expect(flag, name).toBeDefined();
      const [x, y, z] = flag.at;
      expect(x, name).toBeGreaterThanOrEqual(p.at[0]);
      expect(x, name).toBeLessThanOrEqual(p.at[0] + p.footprint[0]);
      expect(y, name).toBeGreaterThanOrEqual(p.at[1]);
      expect(y, name).toBeLessThanOrEqual(p.at[1] + p.footprint[1]);
      // on its body, never in the air above it nor inside it: at the top of what it stands on
      expect(z, name).toBeGreaterThan(0);
      expect(z, name).toBeLessThanOrEqual(topOf({ ...p, apart: p.apart?.filter((q) => q !== flag) }) + 1e-9);
    }
    expect(flagOf(parts.tank)!.at).toEqual([1.8, 1.8, 1.6]);
    expect(flagOf(parts.dock)!.at[2]).toBeCloseTo(0.22);
    expect(flagOf(parts.machine)!.at).toEqual([1.2, 1.2, 1.3]);
  });

  it("stands clear of a hall's chimney and its lamp", () => {
    for (const p of [parts.shed, parts.flat]) {
      const [x] = flagOf(p)!.at;
      for (const q of p.apart!.filter((q) => q.layer === 0))
        expect(x < q.at[0] - 0.05 || x > q.at[0] + q.footprint[0] + 0.05).toBe(true);
    }
  });

  it("shows the part's status, unless it gives its own, and is named by the part's key", () => {
    const out = html([parts.shed]);
    expect(out).toContain(">Hall</text>");
    expect(out).toContain("var(--color-signal)");
    const own = isoShed({ status: "running", key: "h1", label: { title: "Hall", status: "failed" } });
    expect(flagOf(own)!.key).toBe("h1-label");
    expect(html([own])).toContain("var(--color-fail)");
    // a rack without a status: a label without one
    expect(html([parts.rack])).not.toContain('aria-hidden="true" style="color');
  });

  it("shows the status the part shows: idle where none is given, none on a rack without one", () => {
    const glyph = (p: IsoPart) =>
      (flagOf(p)!.render({ unit: 32, offset: [0, 0, 0], pid: "k" }) as VNode).children.find(
        (c): c is VNode => typeof c === "object" && !!c && c.key === "glyph",
      );
    for (const [n, p] of Object.entries(parts)) {
      if (n === "rack" || n === "shed") continue;
      // a tank, a tower, a mast, a flat-roofed shed and the stations draw idle with no status: so do their labels
      expect(glyph(p), n).toBeDefined();
      expect(toHtml(glyph(p)!), n).toContain(`color:${TONE_VAR[STATUS_META.idle.tone]}`);
    }
    expect(glyph(parts.rack)).toBeUndefined();
    // a rack given a status draws a beacon, and its label shows it
    expect(glyph(isoRack({ at: [1, 1, 0], count: 3, status: "blocked", label: { title: "Store" } }))).toBeDefined();
  });

  it("with `select`, is the button for the part, and the part's body selects it too", () => {
    const out = html([isoTower({ at: [1, 1, 0], status: "running", label: { title: "Control", select: "ct" } })]);
    expect(out.match(/data-select="ct"/g)!.length).toBeGreaterThanOrEqual(1);
    expect(out).toContain('aria-label="Control, running"');
    const rack = isoRack({
      at: [1, 1, 0],
      count: 2,
      stacker: true,
      status: "running",
      label: { title: "S", select: "s" },
    });
    const bodies = [rack, ...rack.apart!.filter((q) => q.layer === 0)];
    for (const b of bodies)
      expect(toHtml(b.render({ unit: 30, offset: [0, 0, 0], pid: "k" } as never))).toContain('data-select="s"');
    // without one, nothing in it is a target
    expect(html([parts.tower])).not.toContain("data-select");
  });

  it("without a label, a part is as it was", () => {
    expect(html([isoShed({ at: [1, 1, 0], status: "running" })])).toBe(
      html([isoShed({ at: [1, 1, 0], status: "running" })]),
    );
    expect(isoTank({}).apart).toBeUndefined();
  });
});

describe("factoryFloor with floor: false", () => {
  const stations = [
    { id: "a", label: "Build", status: "running" as const },
    { id: "b", label: "Test", status: "queued" as const },
  ];

  it("leaves out its slab and its title, and keeps its extent", () => {
    const own = factoryFloor({ stations, title: "LINE 1" });
    const bare = factoryFloor({ stations, title: "LINE 1", floor: false });
    expect(bare.extent).toEqual(own.extent);
    expect(bare.parts.length).toBe(own.parts.length - 1);
    expect(toHtml(isoScene(bare, "k"))).not.toContain("LINE 1");
    expect(toHtml(isoScene(own, "k"))).toContain("LINE 1");
  });

  it("stands on a site's floor through isoGroup: one slab, the line moved with the group", () => {
    const line = factoryFloor({ stations, rovers: 1, floor: false });
    const [w, d] = line.extent;
    const site = isoScene(
      {
        extent: [w + 4, d + 4, 3],
        label: "Site",
        parts: [isoFloor({ size: [w + 4, d + 4] }), isoGroup({ at: [2, 0, 0], key: "line" }, line.parts)],
      },
      "k",
    );
    const out = toHtml(site);
    // one slab: the site's, its right face crossed
    expect(out.match(/url\(#k-cross-neutral\)/g)!.length).toBe(1);
    expect(out).toContain(">Build</text>");
  });
});
