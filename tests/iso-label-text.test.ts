// A label's plate holds its words, in any script: the detail line is measured sign by sign, as the title is, so a CJK,
// Hangul, full-width or emoji detail stays inside its plate and inside the scene's frame.
import { describe, expect, it } from "vitest";
import { factoryFloor } from "../src/core/iso/factory-floor";
import { isoLabel } from "../src/core/iso/parts";
import { isoScene } from "../src/core/iso/scene";
import { isoStation } from "../src/core/iso/station";
import { toHtml, type VNode } from "../src/core/vnode";

const ctx = { unit: 32, pid: "", offset: [0, 0, 0] as [number, number, number] };

/** The plate an isoLabel draws, and where its words start. */
function plate(props: Parameters<typeof isoLabel>[0]) {
  const kids = isoLabel(props)
    .render(ctx)
    .children.filter((c): c is VNode => typeof c !== "string");
  const box = kids.find((c) => c.key === "box")!.attrs;
  const detail = kids.find((c) => c.key === "detail")!.attrs;
  return { right: Number(box.x) + Number(box.width), start: Number(detail.x) };
}

// How wide each detail runs in the label's mono type at 10px, in px, the widest of Chromium, Firefox and WebKit on
// Linux with the kit's fonts loaded (getBBox of the drawn text; CJK and Hangul fall back to Noto Sans CJK, emoji to
// Noto Color Emoji). The plate must leave at least its 5px margin past the words.
const MEASURED: [detail: string, px: number][] = [
  ["Waiting 3m", 59.4],
  ["WWWWWWWWWW", 60.3],
  ["Überprüfung läuft", 100.8],
  ["Ünïcødé", 41.6],
  ["Δοκιμή", 35.7],
  ["ビルド待ち", 50.6],
  ["レビュー待ち中です", 90.7],
  ["テスト中です", 60.7],
  ["进行中进行", 49.7],
  ["검토 대기 중", 61.5],
  ["한국어 텍스트", 65.5],
  ["ＷＯ－１０９３", 69.5],
  ["🚀🚀🚀", 37.8],
  ["🚀🚀🚀 shipped", 84.6],
  ["👍🏽 ok", 30.3],
  ["👨‍👩‍👧 3", 24.4],
  ["🇯🇵 東京 2/3", 61.9],
  ["QA レビュー 3m", 76.0],
  ["مرحبا بالعالم", 78.2],
  ["שלום עולם", 53.4],
  ["नमस्ते दुनिया", 60.6],
  ["สวัสดีครับ", 42.2],
  ["ⓐ①②", 37.6],
];

describe("isoLabel's plate", () => {
  it("holds its detail in any script", () => {
    for (const [detail, px] of MEASURED)
      for (const status of [undefined, "running"] as const) {
        const { right, start } = plate({ at: [0, 0, 0], title: "QA", detail, status });
        expect(right - start, `${detail}${status ? " with a status" : ""}`).toBeGreaterThanOrEqual(px + 5);
      }
  });

  it("is as wide as it was for a Latin detail", () => {
    // 6.1px a sign, as 1.0.0 measured them: plates of Latin words do not move
    for (const detail of ["Waiting 3m", "Überprüfung läuft", "41 today"])
      expect(plate({ at: [0, 0, 0], title: "QA", detail }).right).toBeCloseTo(detail.length * 6.1 + 14, 6);
  });

  it("does not count a sign that draws on the one before it: a mark, a joined emoji, a skin tone", () => {
    const one = plate({ at: [0, 0, 0], title: "QA", detail: "👨 a" }).right;
    expect(plate({ at: [0, 0, 0], title: "QA", detail: "👨‍👩‍👧 a" }).right).toBeCloseTo(one, 6);
    expect(plate({ at: [0, 0, 0], title: "QA", detail: "👍🏽 a" }).right).toBeCloseTo(one, 6);
    expect(plate({ at: [0, 0, 0], title: "QA", detail: "e\u0301e\u0301e\u0301e\u0301e\u0301" }).right).toBeCloseTo(
      plate({ at: [0, 0, 0], title: "QA", detail: "eeeee" }).right,
      6,
    );
  });
});

/** The viewBox's right edge, and each label plate's left and right edges, in a scene's markup. */
function frame(html: string) {
  const [vx, , vw] = html
    .match(/viewBox="([^"]+)"/)![1]
    .split(" ")
    .map(Number);
  const plates = [
    ...html.matchAll(/<rect x="([-\d.]+)" y="[-\d.]+" width="([\d.]+)" height="31" fill="var\(--color-surface\)"/g),
  ];
  return { right: vx + vw, plates: plates.map((m) => [Number(m[1]), Number(m[1]) + Number(m[2])]) };
}

describe("a label with a wide detail", () => {
  it("holds it inside the scene's frame, on FactoryFloor's last station", () => {
    for (const unit of [16, 32]) {
      const props = factoryFloor({
        unit,
        stations: [
          { id: "a", label: "QA", status: "blocked", detail: "レビュー待ち中です" },
          { id: "b", label: "CI", status: "running", detail: "レビュー待ち中です" },
        ],
      });
      const { right, plates } = frame(toHtml(isoScene(props, "f")));
      expect(plates.length).toBe(2);
      for (const [x0, x1] of plates) {
        // the words start 9px in, past a 14px glyph, and run 90.7px
        expect(x1 - x0).toBeGreaterThanOrEqual(9 + 14 + 90.7 + 5);
        expect(x1).toBeLessThanOrEqual(right);
      }
    }
  });

  it("is measured the same on a station's own label", () => {
    const html = toHtml(
      isoScene(
        {
          extent: [2, 2, 2],
          label: "x",
          parts: [isoStation({ at: [0, 0, 0], status: "running", label: { title: "QA", detail: "검토 대기 중" } })],
        },
        "s",
      ),
    );
    const { right, plates } = frame(html);
    expect(plates.length).toBe(1);
    const [[x0, x1]] = plates;
    expect(x1 - x0).toBeGreaterThanOrEqual(9 + 14 + 61.5 + 5);
    expect(x1).toBeLessThanOrEqual(right);
  });
});
