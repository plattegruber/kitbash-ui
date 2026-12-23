// A FactoryFloor's tracked items as an app drives them: a crate sent to a full station travels to its pile before it
// goes into it, an item moved by changing it in place joins the back of its row, a click on a pile's count selects the
// crate it counts on, two stations with one id are refused, and a crew of more than three is drawn as three.
import { describe, expect, it } from "vitest";
import { arrivalOrder, factoryFloor, placeItems, type FloorItem } from "../src/core/iso/factory-floor";
import type { IsoPart } from "../src/core/iso/scene";
import type { VChild, VNode } from "../src/core/vnode";
import { toHtml } from "../src/core/vnode";

const ctx = { unit: 40, pid: "t", offset: [0, 0, 0] as [number, number, number] };
const stations = ["Intake", "Build", "Test", "Ship"].map((label, i) => ({
  id: `s${i}`,
  label,
  status: "running" as const,
}));
/** X waits at Build; P1 to P5 wait at Test, whose row holds four: P4 on top of the pile, P5 under it. */
const items = (x: string): FloorItem[] => [
  ...[1, 2, 3, 4, 5].map((k) => ({ id: `P${k}`, at: "s2" })),
  { id: "X", at: x, status: "failed" },
];
const all = (props: Parameters<typeof factoryFloor>[0]) =>
  (factoryFloor(props).parts.flat(9) as (IsoPart | null | false)[]).filter((p): p is IsoPart => !!p);
const lanes = (props: Parameters<typeof factoryFloor>[0]) => all(props).filter((p) => String(p.key).endsWith("-lane"));
/** Each copy of crate `id` in a lane's drawing: the group that holds its box (its last move, along z). */
function copies(node: VChild, id: string, inside = false): VNode[] {
  if (typeof node === "string") return [];
  if (inside && node.children.some((c) => typeof c === "object" && c?.key === "pennant")) return [];
  const here = inside || node.key === id;
  const z = here && node.style?.transition && !node.children.some((c) => typeof c === "object" && c?.style);
  return z ? [node] : node.children.flatMap((c) => copies(c, id, here));
}
const boxed = (z: VNode) => z.children.some((c) => typeof c === "object" && c?.key === "box");

describe("a crate sent to a station whose row is full", () => {
  it("is drawn on its way to the pile, and fades out as it lands, under the crate on top", () => {
    const props = { stations, items: arrivalOrder(items("s2"), arrivalOrder(items("s1"))), unit: 40 };
    const into = placeItems(props.items, ["s0", "s1", "s2", "s3"]).find((p) => p.item.id === "X")!;
    expect(into).toMatchObject({ hidden: true, slot: 3 });
    const zs = lanes(props).flatMap((lane) => copies(lane.render(ctx), "X"));
    expect(zs.length).toBeGreaterThan(1);
    for (const z of zs) {
      // its box is drawn in every lane it may pass through, and goes from sight when its move (690 ms) is done
      expect(boxed(z)).toBe(true);
      expect(z.style).toMatchObject({ opacity: 0 });
      expect(String(z.style!.transition)).toMatch(/, opacity 1ms linear 690ms$/);
    }
    // it names its place, so it glides there and not when the layout moves under it
    expect(toHtml(lanes(props)[0].render(ctx))).toMatch(/data-place="s2 3"/);
  });

  it("draws every crate buried in a pile, each by reference to one drawing of its look", () => {
    // the case reported: only the newest crate buried in a spot was drawn, so one sent to a pile less than 690 ms after
    // another cut that one's glide short (it went from sight on its way), and of two sent in one update only the second
    // was drawn at all
    const once = arrivalOrder(
      [...items("s2"), { id: "Y", at: "s2" }],
      arrivalOrder([...items("s1"), { id: "Y", at: "s1" }]),
    );
    const after = arrivalOrder(
      [...items("s2"), { id: "Y", at: "s2" }],
      arrivalOrder([...items("s2"), { id: "Y", at: "s1" }], arrivalOrder([...items("s1"), { id: "Y", at: "s1" }])),
    );
    for (const [name, order] of [
      ["in one update", once],
      ["one after the other", after],
    ] as const) {
      const props = { stations, items: order, unit: 40 };
      for (const id of ["P5", "X", "Y"]) {
        const zs = lanes(props).flatMap((lane) => copies(lane.render(ctx), id));
        expect(zs.length, `${name}: ${id}`).toBeGreaterThan(1);
        for (const z of zs) {
          // in every lane it may pass through, and from sight as its move (690 ms) ends
          expect(boxed(z), `${name}: ${id}`).toBe(true);
          expect(z.style, `${name}: ${id}`).toMatchObject({ opacity: 0 });
          expect(String(z.style!.transition), `${name}: ${id}`).toMatch(/, opacity 1ms linear 690ms$/);
        }
      }
      // buried, by reference to the drawing of its look in the lane: X's (failed) is the crossed crate's
      const lane = lanes(props)[2];
      const html = toHtml(lane.render(ctx));
      const href = /<use href="#([^"]+)"/.exec(toHtml(copies(lane.render(ctx), "X")[0]))![1];
      expect(html).toMatch(new RegExp(`<g id="${href}">.*-cross-`));
      // a crate on show names the fade too, so one that comes to be buried has it to change
      expect(copies(lane.render(ctx), "P4")[0].style).toMatchObject({ opacity: 1 });
      expect(String(copies(lane.render(ctx), "P4")[0].style!.transition)).toMatch(/, opacity 1ms$/);
    }
  });

  it("goes in under the crate on top of the pile", () => {
    const props = { stations, items: arrivalOrder(items("s2"), arrivalOrder(items("s1"))), unit: 40 };
    const find = (n: VChild): VNode | undefined =>
      typeof n === "string" ? undefined : n.key === "crates" ? n : n.children.map(find).find(Boolean);
    const order = find(lanes(props)[2].render(ctx))!.children.map((c) => (c as VNode).key);
    // the pile's crates stand in one spot: those buried first, the top one over them
    expect(order.filter((k) => ["P4", "P5", "X"].includes(String(k)))).toEqual(["P5", "X", "P4"]);
  });
});

describe("arrivalOrder", () => {
  it("puts an item the app moved by changing it in place at the back of its row", () => {
    const list: FloorItem[] = [
      { id: "A", at: "s1" },
      { id: "B", at: "s2" },
      { id: "C", at: "s2" },
    ];
    const first = arrivalOrder(list);
    // as a Svelte `$state` list is changed, and as a React app that changes an item and passes a new array
    list[0].at = "s2";
    const row = (order: FloorItem[]) =>
      placeItems(order, ["s1", "s2"])
        .filter((p) => p.station === 1)
        .map((p) => p.item.id);
    expect(row(arrivalOrder(list, first))).toEqual(["B", "C", "A"]);
    expect(row(arrivalOrder([...list], arrivalOrder([...list], first)))).toEqual(["B", "C", "A"]);
    // what it returns is its own: the app's objects are not changed
    expect(arrivalOrder(list, first)[2]).not.toBe(list[0]);
  });

  it("copies an item whose fields are accessors (a class, a Svelte class with `$state` fields) field by field", () => {
    class Job {
      #at: string;
      constructor(
        public id: string,
        at: string,
      ) {
        this.#at = at;
      }
      get at() {
        return this.#at;
      }
      set at(at: string) {
        this.#at = at;
      }
      get status() {
        return this.id === "A" ? ("failed" as const) : undefined;
      }
    }
    const list = [new Job("A", "s1"), new Job("B", "s2")];
    const first = arrivalOrder(list);
    expect(first).toEqual([
      { id: "A", at: "s1", status: "failed" },
      { id: "B", at: "s2" },
    ]);
    list[0].at = "s2";
    expect(arrivalOrder(list, first)).toEqual([
      { id: "B", at: "s2" },
      { id: "A", at: "s2", status: "failed" },
    ]);
  });
});

describe("a pile's count", () => {
  it("selects the crate it counts on when clicked, where the reader selects", () => {
    const props = { stations, items: items("s2"), unit: 32, selectable: true };
    const counts = all(props).flatMap((p) => p.apart ?? []);
    const html = counts.map((p) => toHtml(p.render({ ...ctx, unit: 32 }))).join("");
    expect(html).toMatch(/<text[^>]*data-select="P4"[^>]*aria-hidden="true"[^>]*>\+2<\/text>/);
    expect(html).toMatch(/<text[^>]*class="cursor-pointer num fill-ink/);
    // where nothing is selected, it is only drawing
    const still = all({ ...props, selectable: false })
      .flatMap((p) => p.apart ?? [])
      .map((p) => toHtml(p.render({ ...ctx, unit: 32 })))
      .join("");
    expect(still).toMatch(/<text[^>]*aria-hidden="true"[^>]*>\+2<\/text>/);
    expect(still).not.toMatch(/data-select/);
  });
});

describe("factoryFloor station ids", () => {
  it("throws, naming the station and the id, when two stations share one", () => {
    const twice = [stations[0], stations[1], { ...stations[2], id: "s1" }, stations[3]];
    for (const props of [{ stations: twice }, { stations: twice, items: [{ id: "x", at: "s1" }], selectable: true }])
      expect(() => factoryFloor(props)).toThrow(
        /^factoryFloor: `stations\[2\]\.id` is "s1", the id of `stations\[1\]`: .*give each station an id of its own$/,
      );
    // two without an id are told to give one, and an id that is not a string is named as it is
    const none = stations.map(({ label, status }) => ({ label, status })) as unknown as typeof stations;
    expect(() => factoryFloor({ stations: none })).toThrow(
      /^factoryFloor: `stations\[1\]\.id` must be given \(got undefined, as `stations\[0\]\.id` was\): /,
    );
    const numbers = [0, 1, 1].map((id, i) => ({ ...stations[i], id })) as unknown as typeof stations;
    expect(() => factoryFloor({ stations: numbers })).toThrow(
      /^factoryFloor: `stations\[2\]\.id` is 1, the id of `stations\[1\]`/,
    );
  });
});

describe("a station's crew", () => {
  it("draws at most three workers, as FloorStation.agents says", () => {
    const crew = (agents: number) =>
      all({ stations: [{ ...stations[1], agents }] }).filter((p) => /-agent\d$/.test(String(p.key))).length;
    expect([1, 3, 7].map(crew)).toEqual([1, 3, 3]);
  });
});
