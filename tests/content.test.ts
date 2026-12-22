// @vitest-environment jsdom
// Content and feedback: icons, callouts, code, diffs and the small content views. Pure logic and DOM controllers.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STATUSES } from "../src/core/status";
import { h, toHtml, type VNode } from "../src/core/vnode";
import { agentCard } from "../src/core/ui/agent-card";
import { critter } from "../src/core/critter/critter";
import { CRITTER_KIT } from "../src/core/critter/critter-default";
import { critterTraits } from "../src/core/critter/critter-genome";
import { lintCritterKit } from "../src/core/critter/critter-lint";
import { buttonClass } from "../src/core/ui/button";
import { CALLOUT, callout, calloutRole } from "../src/core/ui/callout";
import { attachCopy, CODE_INLINE_CLASS, codeBlock, type CopyHandlers } from "../src/core/ui/code-block";
import { cursor, CURSOR_CLASS } from "../src/core/ui/cursor";
import { diff, diffLines, diffStat, type DiffHunk } from "../src/core/ui/diff";
import { DISCLOSURE, disclosure, isSummaryPress } from "../src/core/ui/disclosure";
import { DIVIDER, dividerClass } from "../src/core/ui/divider";
import { EMPTY_STATE, emptyState } from "../src/core/ui/empty-state";
import { icon, ICONS, type IconName } from "../src/core/ui/icon";
import { identityPlate } from "../src/core/ui/identity-plate";
import { keyValues } from "../src/core/ui/key-values";
import { logStreamLines } from "../src/core/ui/log-stream";
import { LINK_CLASS, PROSE_CLASS } from "../src/core/ui/prose";
import { toastList } from "../src/core/ui/toast";

const mount = (node: VNode) => {
  const root = document.createElement("div");
  root.innerHTML = toHtml(node);
  document.body.append(root);
  return root;
};
const classes = (el: Element | null) => (el?.getAttribute("class") ?? "").split(/\s+/);
const disposers: (() => void)[] = [];
afterEach(() => {
  disposers.splice(0).forEach((off) => off());
  document.body.innerHTML = "";
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, "clipboard");
});

/* ── icons ─────────────────────────────────────────────────────────────────── */

const ARGS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

/** Every point a path's centre line passes through: segment ends, curve control points and samples along each arc. */
function pathPoints(d: string): [number, number][] {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)/g) ?? [];
  expect(tokens.join(""), `"${d}" has only commands and numbers`).toBe(d.replace(/[\s,]+/g, ""));
  const points: [number, number][] = [];
  let x = 0,
    y = 0,
    start: [number, number] = [0, 0],
    i = 0,
    command = "";
  const read = () => {
    const n = Number(tokens[i++]);
    expect(Number.isFinite(n), `a number in "${d}"`).toBe(true);
    return n;
  };
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) command = tokens[i++];
    // after a moveto, further pairs are implicit linetos
    else command = command === "M" ? "L" : command === "m" ? "l" : command;
    const kind = command.toUpperCase();
    const relative = command !== kind;
    expect(ARGS[kind], `"${command}" is a path command`).toBeDefined();
    if (points.length === 0) expect(kind, `"${d}" starts with a moveto`).toBe("M");
    const a = Array.from({ length: ARGS[kind] }, read);
    const [ox, oy] = relative ? [x, y] : [0, 0];
    if (kind === "Z") [x, y] = start;
    else if (kind === "H") x = ox + a[0];
    else if (kind === "V") y = oy + a[0];
    else if (kind === "A") {
      const [rx, ry, , large, sweep] = a;
      const [x1, y1, x2, y2] = [x, y, ox + a[5], oy + a[6]];
      // endpoint → centre form (SVG implementation notes F.6.5); every arc here is unrotated
      expect(a[2], "arcs are not rotated").toBe(0);
      const [dx, dy] = [(x1 - x2) / 2, (y1 - y2) / 2];
      const scale = Math.max(1, Math.sqrt((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry)));
      const [rxs, rys] = [rx * scale, ry * scale];
      const num = rxs * rxs * rys * rys - rxs * rxs * dy * dy - rys * rys * dx * dx;
      const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num) / (rxs * rxs * dy * dy + rys * rys * dx * dx));
      const [cx, cy] = [(k * rxs * dy) / rys + (x1 + x2) / 2, (-k * rys * dx) / rxs + (y1 + y2) / 2];
      const t1 = Math.atan2((y1 - cy) / rys, (x1 - cx) / rxs);
      let sweepAngle = Math.atan2((y2 - cy) / rys, (x2 - cx) / rxs) - t1;
      if (sweep && sweepAngle < 0) sweepAngle += 2 * Math.PI;
      if (!sweep && sweepAngle > 0) sweepAngle -= 2 * Math.PI;
      for (let s = 1; s < 24; s++) {
        const t = t1 + (sweepAngle * s) / 24;
        points.push([cx + rxs * Math.cos(t), cy + rys * Math.sin(t)]);
      }
      [x, y] = [x2, y2];
    } else {
      // M, L, T: a point. C, S, Q: control points, then a point. The curve stays inside their hull.
      for (let p = 0; p < a.length; p += 2) points.push([ox + a[p], oy + a[p + 1]]);
      [x, y] = [ox + a[a.length - 2], oy + a[a.length - 1]];
    }
    if (kind === "M") start = [x, y];
    points.push([x, y]);
  }
  return points;
}

describe("icons", () => {
  const names = Object.keys(ICONS) as IconName[];
  it("has the whole set", () => {
    expect(names).toHaveLength(25);
    for (const name of ["check", "close", "send", "stop", "copy", "attach", "warning", "question", "mic"] as const)
      expect(ICONS[name], name).toBeTruthy();
  });
  it.each(names)("%s is valid path data that stays inside the 12×12 box, stroke included", (name) => {
    const points = pathPoints(ICONS[name]);
    expect(points.length).toBeGreaterThan(1);
    // the stroke is 1.5 wide, so the centre line keeps 0.75 clear of every edge
    for (const [x, y] of points) {
      expect(x, `${name} x`).toBeGreaterThanOrEqual(0.75);
      expect(x, `${name} x`).toBeLessThanOrEqual(11.25);
      expect(y, `${name} y`).toBeGreaterThanOrEqual(0.75);
      expect(y, `${name} y`).toBeLessThanOrEqual(11.25);
    }
  });
  it("the path checker itself notices a path that leaves the box", () => {
    expect(Math.max(...pathPoints("M2 6a5 5 0 0 1 8 0").map(([, y]) => 6 - y))).toBeGreaterThan(1.9);
    expect(pathPoints("M1 1h4v4").at(-1)).toEqual([5, 5]);
  });
  it("draws one stroked path, never a fill", () => {
    const path = icon({ name: "send" }).children[0] as VNode;
    expect(path.attrs).toMatchObject({ d: ICONS.send, fill: "none", stroke: "currentColor", "stroke-width": 1.5 });
    expect(path.attrs["stroke-linecap"]).toBe("square");
  });
  it("is decoration unless it is given a label", () => {
    const plain = icon({ name: "copy" }).attrs;
    expect(plain["aria-hidden"]).toBe("true");
    expect(plain.role).toBeUndefined();
    expect(plain["aria-label"]).toBeUndefined();
    const named = icon({ name: "copy", label: "Copy" }).attrs;
    expect(named.role).toBe("img");
    expect(named["aria-label"]).toBe("Copy");
    expect(named["aria-hidden"]).toBeUndefined();
  });
  it("sizes by a literal class and lets the caller's class win", () => {
    expect(classes(mount(icon({ name: "plus" })).firstElementChild)).toContain("size-3");
    expect(classes(mount(icon({ name: "plus", size: 16 })).firstElementChild)).toContain("size-4");
    const custom = classes(mount(icon({ name: "plus", size: 14, class: "size-5 text-fail" })).firstElementChild);
    expect(custom).toContain("size-5");
    expect(custom).not.toContain("size-3.5");
  });
});

describe("buttonClass", () => {
  it("icon sizes are square with no horizontal padding", () => {
    const icon = buttonClass({ size: "icon" }).split(" ");
    const small = buttonClass({ size: "icon-sm" }).split(" ");
    expect(icon).toContain("size-9");
    expect(small).toContain("size-7");
    for (const list of [icon, small]) expect(list.filter((c) => /^(px|pl|pr|h|w)-/.test(c))).toEqual([]);
  });
  it("hover and press styles do not depend on :enabled, so they also work on a link", () => {
    for (const variant of ["primary", "secondary", "ghost", "danger"] as const) {
      const list = buttonClass({ variant }).split(" ");
      expect(list.filter((c) => c.startsWith("enabled:"))).toEqual([]);
      expect(list.some((c) => c.startsWith("not-disabled:hover:"))).toBe(true);
    }
  });
  it("a pending plate does not move under the pointer", () => {
    expect(buttonClass({ pending: true })).not.toContain("translate");
    expect(buttonClass({ variant: "ghost", pending: true })).toContain("not-disabled:hover:bg-surface");
  });
});

describe("agentCard figure", () => {
  const props = { name: "impl-01", role: "Implementer", status: "running" as const, task: "Writing tests" };
  it("without it, the card keeps its identity plate and draws no critter", () => {
    const html = toHtml(agentCard(props));
    expect(html).not.toContain("data-critter");
    expect(html).toBe(toHtml(agentCard({ ...props, figure: undefined })));
    expect(mount(agentCard(props)).querySelector("header > svg")?.getAttribute("viewBox")).toBe("0 0 16 16");
  });
  it("does not pull the critter in: the card's file imports nothing from it", () => {
    expect(readFileSync("src/core/ui/agent-card.ts", "utf8")).not.toMatch(/from "\.\.\/critter\//);
  });
  it("with a critter, it stands in the plate's 32 px box beside the same lamp", () => {
    const root = mount(
      agentCard({ ...props, figure: critter({ name: props.name, status: props.status, frame: "plate" }) }),
    );
    const figure = root.querySelector("header > [data-critter]");
    expect(figure).not.toBeNull();
    expect(figure?.getAttribute("aria-hidden")).toBe("true");
    expect(classes(figure)).toEqual(expect.arrayContaining(["size-8", "border-edge"]));
    expect(figure?.getAttribute("data-status")).toBe("running");
    expect(root.querySelector('header [data-part="name"]')?.textContent).toBe("impl-01");
    // the status lamp and its word are unchanged
    const lamp = root.querySelector("header > :last-child");
    expect(lamp?.textContent).toContain("Running");
    expect(root.querySelector('header svg[viewBox="0 0 16 16"]')).toBeNull();
  });
  it("draws the figure it is given as it is", () => {
    const figure = critter({
      name: props.name,
      status: "running",
      frame: "plate",
      pose: "think",
      kind: "human",
      still: true,
    });
    const root = mount(agentCard({ ...props, figure }));
    const drawn = root.querySelector("[data-critter]");
    expect(drawn?.getAttribute("data-pose")).toBe("think");
    expect(drawn?.getAttribute("data-kind")).toBe("human");
    expect(root.innerHTML).not.toContain("animation");
  });
});

describe("the docs' critter kits", () => {
  // imported here, so a kit that does not build fails these tests alone
  const kits = () => import("../src/docs/critter-kits");
  it("keep every rule a kit must keep", async () => {
    const { PARTY_KIT, TEAM_KIT } = await kits();
    const names = ["party-01", "tester-01", "builder-02", "ops-01", "human-kai", "planner-01", ""];
    expect(lintCritterKit(PARTY_KIT, { names })).toEqual([]);
    expect(lintCritterKit(TEAM_KIT, { names })).toEqual([]);
  }, 30_000);
  it("dress each team alike, and leave the rest to the name", async () => {
    const { PARTY_KIT, TEAM_KIT } = await kits();
    const testers = ["tester-01", "tester-02", "tester-03"].map((n) => critterTraits(n, { kit: TEAM_KIT }));
    for (const t of testers) expect(t).toMatchObject({ plan: "pod", eyes: "lens", tool: "magnifier" });
    expect(new Set(testers.map((t) => JSON.stringify(t))).size).toBe(3);
    for (const n of ["builder-01", "builder-02", "builder-03"])
      expect(critterTraits(n, { kit: TEAM_KIT })).toMatchObject({ plan: "bot", arms: "mitt", tool: "hammer" });
    expect(critterTraits("human-kai", { kit: TEAM_KIT }).plan).toBe("operator");
    expect(critterTraits("planner-01", { kit: TEAM_KIT })).toEqual(critterTraits("planner-01", { kit: PARTY_KIT }));
  });
  it("offer each pose word once on the workbench, so the select shows the one picked", async () => {
    const { TEAM_KIT } = await kits();
    const { critterPoseGroups } = await import("../src/docs/kit-samples");
    for (const [kit, current] of [
      [CRITTER_KIT, ""],
      [TEAM_KIT, ""],
      [CRITTER_KIT, "fetch"],
      [CRITTER_KIT, "frobnicate"],
    ] as const) {
      const words = critterPoseGroups(kit, current).flatMap((g) => g.words);
      expect(new Set(words).size, `${current}`).toBe(words.length);
      if (current) expect(words).toContain(current);
      for (const w of Object.keys(kit.poses)) expect(words).toContain(w);
    }
    const tools = critterPoseGroups(CRITTER_KIT).find((g) => g.label === "Chat tool kinds")!.words;
    expect(tools).toEqual(expect.arrayContaining(["read", "edit", "search", "execute", "fetch"]));
  });
});

describe("cursor", () => {
  it("is a hidden, blinking block", () => {
    const node = cursor();
    expect(node.attrs["aria-hidden"]).toBe("true");
    expect(String(node.attrs.class).split(" ")).toEqual(expect.arrayContaining(CURSOR_CLASS.split(" ")));
    expect(CURSOR_CLASS).toContain("animate-blink");
  });
  it("is the one an agent card shows, only while it is running", () => {
    const running = mount(agentCard({ name: "impl-01", status: "running", task: "Writing tests" }));
    expect(running.querySelectorAll('[data-part="cursor"]')).toHaveLength(1);
    expect(running.querySelector("p")?.lastElementChild?.getAttribute("data-part")).toBe("cursor");
    for (const status of STATUSES.filter((s) => s !== "running"))
      expect(mount(agentCard({ name: "impl-01", status })).querySelector('[data-part="cursor"]'), status).toBeNull();
  });
  it("is the one a live log shows, on its last line only", () => {
    const lines = [
      { id: 1, text: "one" },
      { id: 2, text: "two" },
    ];
    const live = logStreamLines({ lines, live: true }).map((n) => toHtml(n));
    expect(live[0]).not.toContain('data-part="cursor"');
    expect(live[1]).toContain('data-part="cursor"');
    // the log keeps its wider gap; the later class replaces the default margin
    expect(live[1]).toContain("ml-1");
    expect(live[1]).not.toContain("ml-0.5");
    expect(
      logStreamLines({ lines })
        .map((n) => toHtml(n))
        .join(""),
    ).not.toContain("cursor");
  });
});

/* ── callout and toast ─────────────────────────────────────────────────────── */

describe("callout", () => {
  it.each([
    ["failed", "alert"],
    ["blocked", "alert"],
    ["idle", "status"],
    ["queued", "status"],
    ["running", "status"],
    ["done", "status"],
  ] as const)("%s is announced as %s", (status, role) => {
    expect(calloutRole(status)).toBe(role);
    expect(callout({ status, title: "T" }).attrs.role).toBe(role);
  });
  it("pairs the tone with the status glyph and names the status for screen readers", () => {
    const root = mount(callout({ status: "failed", title: "Push rejected", detail: "The branch is protected." }));
    const el = root.firstElementChild!;
    expect(el.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(classes(el.querySelector("svg"))).toContain("text-fail");
    expect(classes(el.firstElementChild)).toEqual(expect.arrayContaining(["bg-current", "text-fail"]));
    expect(el.querySelector('[data-part="title"]')?.textContent).toBe("Failed: Push rejected");
    expect(el.querySelector('[data-part="title"] .sr-only')?.textContent).toBe("Failed: ");
    expect(el.querySelector('[data-part="detail"]')?.textContent).toBe("The branch is protected.");
  });
  it("draws an exception border only for failed and blocked", () => {
    expect(CALLOUT.root("failed").split(" ")).toContain("border-fail");
    expect(CALLOUT.root("blocked").split(" ")).toContain("border-warn");
    for (const status of ["idle", "queued", "running", "done"] as const)
      expect(CALLOUT.root(status).split(" "), status).toContain("border-line");
    expect(CALLOUT.root("done", "border-ink").split(" ")).not.toContain("border-line");
  });
  it("leaves the detail out when there is none", () => {
    expect(mount(callout({ status: "done", title: "Saved" })).querySelector('[data-part="detail"]')).toBeNull();
  });
  it("`live: false` writes no role at all (the region around it does the announcing); anything else keeps it", () => {
    for (const status of ["failed", "blocked", "running", "done"] as const) {
      const quiet = callout({ status, title: "T", live: false });
      expect("role" in quiet.attrs && quiet.attrs.role !== undefined, status).toBe(false);
      expect(toHtml(quiet), status).not.toContain("role=");
      expect(callout({ status, title: "T", live: true }).attrs.role, status).toBe(calloutRole(status));
    }
    // and nothing else about it changes
    const strip = (html: string) => html.replace(/ role="[a-z]+"/, "");
    expect(toHtml(callout({ status: "failed", title: "T", detail: "D", live: false }))).toBe(
      strip(toHtml(callout({ status: "failed", title: "T", detail: "D" }))),
    );
  });
});

describe("toastList after sharing its drawing with callout", () => {
  const root = () =>
    mount(
      toastList({
        toasts: [
          { id: "t1", title: "Saved" },
          { id: "t2", title: "Deploy failed", detail: "exit 1", status: "failed" },
          { id: "t3", title: "Parked", status: "idle" },
        ],
      }),
    );
  it("keeps the list a polite status region in the corner", () => {
    const list = root().firstElementChild!;
    expect(list.getAttribute("role")).toBe("status");
    expect(list.getAttribute("aria-live")).toBe("polite");
    expect(classes(list)).toEqual(expect.arrayContaining(["fixed", "right-3", "bottom-3"]));
  });
  it("keeps each row's structure: edge bar, glyph, text, dismiss button", () => {
    const [saved, failed] = [...root().firstElementChild!.children];
    expect([...failed.children].map((c) => c.tagName.toLowerCase())).toEqual(["span", "svg", "div", "button"]);
    expect(failed.getAttribute("class")).toBe(
      "pointer-events-auto relative flex animate-enter items-start gap-2.5 rounded-sm border border-edge bg-surface py-2.5 pr-2 pl-3.5 shadow-plate",
    );
    expect(failed.children[0].getAttribute("class")).toBe("absolute inset-y-0 left-0 w-1 bg-current text-fail");
    expect(failed.children[1].getAttribute("class")).toBe("mt-1 size-3 shrink-0 text-fail");
    expect(failed.children[2].getAttribute("class")).toBe("min-w-0 flex-1");
    expect(failed.querySelector('[data-part="title"]')?.textContent).toBe("Failed: Deploy failed");
    expect(failed.querySelector('[data-part="title"]')?.getAttribute("class")).toBe(
      "text-sm leading-5 font-medium text-ink",
    );
    expect(failed.querySelector('[data-part="detail"]')?.getAttribute("class")).toBe("text-xs leading-5 text-ink-2");
    expect(failed.querySelector("button")?.getAttribute("data-dismiss")).toBe("t2");
    expect(failed.querySelector("button")?.getAttribute("aria-label")).toBe("Dismiss: Deploy failed");
    // a toast is not itself an alert or a second status region, and it has no role of its own
    expect(failed.hasAttribute("role")).toBe(false);
    // default status is done; no detail, no detail element
    expect(saved.querySelector('[data-part="title"]')?.textContent).toBe("Done: Saved");
    expect(classes(saved.children[1])).toContain("text-ok");
    expect(saved.querySelector('[data-part="detail"]')).toBeNull();
  });
  it("a neutral status still gets a visible tone", () => {
    const idle = root().firstElementChild!.children[2];
    expect(classes(idle.children[0])).toContain("text-info");
  });
});

/* ── code ──────────────────────────────────────────────────────────────────── */

describe("codeBlock", () => {
  it("shows the text exactly, in a focusable scrolling region named by the title", () => {
    const code = 'const a = "<b>";\n\treturn a && 1;\n';
    const root = mount(codeBlock({ code, title: "src/a.ts", language: "ts" }));
    const pre = root.querySelector("pre")!;
    expect(pre.textContent).toBe(code);
    expect(pre.getAttribute("tabindex")).toBe("0");
    expect(pre.getAttribute("aria-label")).toBe("src/a.ts");
    expect(pre.getAttribute("role")).toBe("group");
    expect(pre.hasAttribute("data-copy-source")).toBe(true);
    expect(classes(pre)).toEqual(expect.arrayContaining(["num", "overflow-x-auto"]));
    expect(root.querySelector('[data-part="title"]')?.textContent).toBe("src/a.ts");
    expect(root.querySelector('[data-part="language"]')?.textContent).toBe("ts");
    expect(root.querySelector("pre b")).toBeNull();
  });
  it("`label` names the region instead of the title; with neither it has no name and no role", () => {
    expect(
      mount(codeBlock({ code: "x", title: "a.ts", label: "Proposed file" }))
        .querySelector("pre")
        ?.getAttribute("aria-label"),
    ).toBe("Proposed file");
    const bare = mount(codeBlock({ code: "x" })).querySelector("pre")!;
    expect(bare.hasAttribute("aria-label")).toBe(false);
    expect(bare.hasAttribute("role")).toBe(false);
  });
  it("is not a tab stop when it wraps, because it no longer scrolls sideways", () => {
    const pre = mount(codeBlock({ code: "x", wrap: true })).querySelector("pre")!;
    expect(pre.hasAttribute("tabindex")).toBe(false);
    expect(classes(pre)).toContain("whitespace-pre-wrap");
    expect(classes(pre)).not.toContain("overflow-x-auto");
  });
  it("has a header only when there is a title or a language to put in it", () => {
    expect(mount(codeBlock({ code: "x" })).querySelector('[data-part="header"]')).toBeNull();
    expect(mount(codeBlock({ code: "x", language: "sh" })).querySelector('[data-part="header"]')).not.toBeNull();
    const titled = mount(codeBlock({ code: "x", title: "a.sh", copy: true }));
    expect(titled.querySelector('[data-part="header"] [data-copy]')).not.toBeNull();
    // a bare command with a copy button: the button stands beside the code, after it, with no empty bar above
    const bare = mount(codeBlock({ code: "npm test", copy: true })).firstElementChild!;
    expect(bare.querySelector('[data-part="header"]')).toBeNull();
    expect([...bare.children].map((c) => c.tagName)).toEqual(["PRE", "BUTTON"]);
    expect(classes(bare)).toContain("flex");
  });
  it("the copy button is a labelled native button that carries only the hook", () => {
    expect(mount(codeBlock({ code: "x" })).querySelector("[data-copy]")).toBeNull();
    const button = mount(codeBlock({ code: "x", copy: true })).querySelector("[data-copy]")!;
    expect(button.tagName).toBe("BUTTON");
    expect(button.getAttribute("type")).toBe("button");
    expect(button.getAttribute("data-copy")).toBe("");
    expect(button.getAttribute("aria-label")).toBe("Copy");
    expect(button.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(2);
  });
  it("everything focusable inside a well that clips draws its focus ring inside itself, where it can be seen", () => {
    const wells = [
      codeBlock({ code: "x", title: "a.ts", copy: true }),
      codeBlock({ code: "x", copy: true }),
      diff({ path: "a.ts", oldText: "a", newText: "b" }),
    ];
    for (const well of wells) {
      const root = mount(well).firstElementChild!;
      expect(classes(root)).toContain("overflow-hidden");
      const stops = [...root.querySelectorAll("button, [tabindex]")];
      expect(stops.length).toBeGreaterThan(0);
      for (const stop of stops)
        expect(classes(stop), stop.tagName).toEqual(
          expect.arrayContaining(["focus-visible:focus-ring", "focus-visible:-outline-offset-2"]),
        );
    }
  });
  it("inline code is set in the number face on a sunk chip", () => {
    expect(CODE_INLINE_CLASS.split(" ")).toEqual(expect.arrayContaining(["num", "bg-sunk"]));
  });
});

describe("attachCopy", () => {
  const stubClipboard = (writeText: (text: string) => unknown) =>
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const setup = (on?: CopyHandlers) => {
    const root = document.createElement("div");
    root.innerHTML =
      toHtml(codeBlock({ code: "first", copy: true })) + toHtml(codeBlock({ code: "second\nblock", copy: true }));
    document.body.append(root);
    const off = attachCopy(root, on);
    disposers.push(off);
    const buttons = [...root.querySelectorAll<HTMLButtonElement>("[data-copy]")];
    return { root, off, buttons };
  };
  /** Let the promise returned by writeText settle. */
  const settle = async () => {
    await Promise.resolve();
    await Promise.resolve();
  };

  it("copies the text of the button's own block, not the first block in the container", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    const onCopy = vi.fn();
    const { buttons } = setup({ onCopy });
    buttons[1].click();
    await settle();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith("second\nblock");
    expect(onCopy).toHaveBeenCalledWith("second\nblock");
    buttons[0].querySelector("svg")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await settle();
    expect(writeText).toHaveBeenLastCalledWith("first");
  });
  it("marks the button copied and renames it, then puts both back after 1.5 s", async () => {
    vi.useFakeTimers();
    stubClipboard(() => Promise.resolve());
    const { buttons } = setup();
    buttons[0].click();
    await settle();
    expect(buttons[0].hasAttribute("data-copied")).toBe(true);
    expect(buttons[0].getAttribute("aria-label")).toBe("Copied");
    expect(buttons[1].hasAttribute("data-copied")).toBe(false);
    vi.advanceTimersByTime(1499);
    expect(buttons[0].hasAttribute("data-copied")).toBe(true);
    vi.advanceTimersByTime(1);
    expect(buttons[0].hasAttribute("data-copied")).toBe(false);
    expect(buttons[0].getAttribute("aria-label")).toBe("Copy");
    expect(vi.getTimerCount()).toBe(0);
  });
  it("a second press restarts the clock and still restores the original name", async () => {
    vi.useFakeTimers();
    stubClipboard(() => Promise.resolve());
    const { buttons } = setup();
    buttons[0].click();
    await settle();
    vi.advanceTimersByTime(1000);
    buttons[0].click();
    await settle();
    vi.advanceTimersByTime(1000);
    expect(buttons[0].getAttribute("aria-label")).toBe("Copied");
    vi.advanceTimersByTime(500);
    expect(buttons[0].getAttribute("aria-label")).toBe("Copy");
    expect(buttons[0].hasAttribute("data-copied")).toBe(false);
  });
  it("cleanup removes the listener, clears the timer and restores a button that still says copied", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    const { buttons, off } = setup();
    buttons[0].click();
    await settle();
    off();
    expect(buttons[0].hasAttribute("data-copied")).toBe(false);
    expect(buttons[0].getAttribute("aria-label")).toBe("Copy");
    expect(vi.getTimerCount()).toBe(0);
    buttons[1].click();
    await settle();
    expect(writeText).toHaveBeenCalledTimes(1);
  });
  it("does nothing, quietly, when there is no clipboard", async () => {
    expect(navigator.clipboard).toBeUndefined();
    const onCopy = vi.fn();
    const { buttons } = setup({ onCopy });
    expect(() => buttons[0].click()).not.toThrow();
    await settle();
    expect(onCopy).not.toHaveBeenCalled();
    expect(buttons[0].hasAttribute("data-copied")).toBe(false);
    expect(buttons[0].getAttribute("aria-label")).toBe("Copy");
  });
  it("does not claim success when the clipboard refuses or throws", async () => {
    const onCopy = vi.fn();
    stubClipboard(() => Promise.reject(new Error("denied")));
    const { buttons } = setup({ onCopy });
    buttons[0].click();
    await settle();
    stubClipboard(() => {
      throw new Error("not allowed");
    });
    expect(() => buttons[1].click()).not.toThrow();
    await settle();
    expect(onCopy).not.toHaveBeenCalled();
    expect(buttons.some((b) => b.hasAttribute("data-copied"))).toBe(false);
  });
  it("a write that finishes after cleanup marks nothing, reports nothing and leaves no timer", async () => {
    vi.useFakeTimers();
    let finish!: () => void;
    stubClipboard(() => new Promise<void>((resolve) => (finish = resolve)));
    const onCopy = vi.fn();
    const { buttons, off } = setup({ onCopy });
    buttons[0].click();
    off();
    finish();
    await settle();
    expect(onCopy).not.toHaveBeenCalled();
    expect(buttons[0].hasAttribute("data-copied")).toBe(false);
    expect(buttons[0].getAttribute("aria-label")).toBe("Copy");
    expect(vi.getTimerCount()).toBe(0);
  });
  it("serves only the copy buttons inside its root, not a hook on an element around it", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    const outer = document.createElement("div");
    outer.setAttribute("data-copy", "");
    outer.innerHTML = "<pre data-copy-source>outer text</pre><section><p>inside the root</p></section>";
    document.body.append(outer);
    const root = outer.querySelector("section")!;
    disposers.push(attachCopy(root));
    root.querySelector("p")!.click();
    await settle();
    expect(writeText).not.toHaveBeenCalled();
    expect(outer.hasAttribute("data-copied")).toBe(false);
  });
  it("a block inside two controllers (its own shell's and a page-wide one) is copied once and gets its name back", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    const inner = vi.fn();
    const outer = vi.fn();
    const { root, buttons } = setup({ onCopy: outer });
    disposers.push(attachCopy(root.firstElementChild as HTMLElement, { onCopy: inner }));
    buttons[0].click();
    await settle();
    expect(writeText).toHaveBeenCalledTimes(1);
    // the nearest controller answers; the one further out stays out of it
    expect(inner.mock.calls).toEqual([["first"]]);
    expect(outer).not.toHaveBeenCalled();
    expect(buttons[0].getAttribute("aria-label")).toBe("Copied");
    vi.advanceTimersByTime(1500);
    expect(buttons[0].hasAttribute("data-copied")).toBe(false);
    expect(buttons[0].getAttribute("aria-label")).toBe("Copy");
    // a block that only the outer controller covers is still its business
    buttons[1].click();
    await settle();
    expect(outer.mock.calls).toEqual([["second\nblock"]]);
  });
  it("hands the text to `write` in place of the page's clipboard, and marks the button only when that worked", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    const write = vi.fn<(text: string) => void | Promise<void>>(() => Promise.resolve());
    const onCopy = vi.fn();
    const { buttons } = setup({ write, onCopy });
    buttons[1].click();
    await settle();
    expect(write.mock.calls).toEqual([["second\nblock"]]);
    expect(writeText).not.toHaveBeenCalled();
    expect(buttons[1].getAttribute("aria-label")).toBe("Copied");
    expect(onCopy.mock.calls).toEqual([["second\nblock"]]);
    // one that returns nothing has copied too
    write.mockImplementationOnce(() => undefined);
    buttons[0].click();
    await settle();
    expect(buttons[0].hasAttribute("data-copied")).toBe(true);
    expect(onCopy).toHaveBeenCalledTimes(2);
  });
  it("leaves the button alone when `write` rejects or throws, and never falls back to the clipboard", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    const write = vi.fn<(text: string) => void | Promise<void>>(() => Promise.reject(new Error("refused")));
    const onCopy = vi.fn();
    const { buttons } = setup({ write, onCopy });
    buttons[0].click();
    await settle();
    write.mockImplementationOnce(() => {
      throw new Error("refused");
    });
    expect(() => buttons[0].click()).not.toThrow();
    await settle();
    expect(write).toHaveBeenCalledTimes(2);
    expect(buttons[0].hasAttribute("data-copied")).toBe(false);
    expect(buttons[0].getAttribute("aria-label")).toBe("Copy");
    expect(onCopy).not.toHaveBeenCalled();
    expect(writeText).not.toHaveBeenCalled();
  });
  it("reads `write` when the button is pressed, and copies with it where the page has no clipboard at all", async () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    const write = vi.fn();
    const on: CopyHandlers = {};
    const { buttons } = setup(on);
    buttons[0].click();
    await settle();
    expect(buttons[0].hasAttribute("data-copied")).toBe(false);
    on.write = write;
    buttons[0].click();
    await settle();
    expect(write.mock.calls).toEqual([["first"]]);
    expect(buttons[0].hasAttribute("data-copied")).toBe(true);
    // and when it goes away again, the page's clipboard is asked
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    on.write = undefined;
    buttons[1].click();
    await settle();
    expect(write).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls).toEqual([["second\nblock"]]);
  });
  it("a controller with `write` answers for its own blocks; one further out does not copy them again", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    const write = vi.fn();
    const { root, buttons } = setup();
    disposers.push(attachCopy(root.firstElementChild as HTMLElement, { write }));
    // other listeners on the way up still hear the press
    const heard = vi.fn();
    document.body.addEventListener("click", heard);
    disposers.push(() => document.body.removeEventListener("click", heard));
    buttons[0].click();
    await settle();
    expect(write.mock.calls).toEqual([["first"]]);
    expect(writeText).not.toHaveBeenCalled();
    expect(heard).toHaveBeenCalledTimes(1);
    buttons[1].click();
    await settle();
    expect(writeText.mock.calls).toEqual([["second\nblock"]]);
  });
  it("ignores clicks that are not on a copy button", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    const { root } = setup();
    root.querySelector("pre")!.click();
    await settle();
    expect(writeText).not.toHaveBeenCalled();
  });
});

/* ── diff ──────────────────────────────────────────────────────────────────── */

const linesOf = (text: string) => (text === "" ? [] : text.replace(/\r?\n$/, "").split(/\r?\n/));

/** Apply hunks to the old lines, checking every claim a hunk makes on the way. Returns the new lines. */
function applyHunks(old: string[], hunks: DiffHunk[]): string[] {
  const out: string[] = [];
  let at = 0;
  for (const hunk of hunks) {
    const from = hunk.oldLines ? hunk.oldStart - 1 : hunk.oldStart;
    expect(from, "hunks are in order and do not overlap").toBeGreaterThanOrEqual(at);
    out.push(...old.slice(at, from));
    at = from;
    expect(out.length, "newStart").toBe(hunk.newLines ? hunk.newStart - 1 : hunk.newStart);
    for (const line of hunk.lines) {
      if (line.kind !== "add") {
        expect(line.oldNo, "oldNo").toBe(at + 1);
        expect(old[at], `old line ${at + 1}`).toBe(line.text);
        at++;
      } else expect(line.oldNo).toBeUndefined();
      if (line.kind !== "remove") {
        out.push(line.text);
        expect(line.newNo, "newNo").toBe(out.length);
      } else expect(line.newNo).toBeUndefined();
    }
    expect(hunk.lines.filter((l) => l.kind !== "add")).toHaveLength(hunk.oldLines);
    expect(hunk.lines.filter((l) => l.kind !== "remove")).toHaveLength(hunk.newLines);
  }
  out.push(...old.slice(at));
  return out;
}
const kinds = (hunk: DiffHunk) =>
  hunk.lines.map((l) => (l.kind === "add" ? "+" : l.kind === "remove" ? "-" : " ")).join("");
const numbered = (n: number, prefix = "line ") => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);

describe("diffLines", () => {
  it("a new file (null or empty old text) is all additions", () => {
    for (const old of [null, ""]) {
      const hunks = diffLines(old, "a\nb\nc\n");
      expect(hunks).toHaveLength(1);
      expect(hunks[0]).toMatchObject({ oldStart: 0, oldLines: 0, newStart: 1, newLines: 3 });
      expect(hunks[0].lines).toEqual([
        { kind: "add", text: "a", newNo: 1 },
        { kind: "add", text: "b", newNo: 2 },
        { kind: "add", text: "c", newNo: 3 },
      ]);
    }
  });
  it("a deleted file is all removals", () => {
    const [hunk, ...rest] = diffLines("a\nb\n", "");
    expect(rest).toEqual([]);
    expect(hunk).toMatchObject({ oldStart: 1, oldLines: 2, newStart: 0, newLines: 0 });
    expect(kinds(hunk)).toBe("--");
  });
  it("identical texts, and two empty ones, have no hunks", () => {
    expect(diffLines("a\nb\n", "a\nb\n")).toEqual([]);
    expect(diffLines("", "")).toEqual([]);
    expect(diffLines(null, "")).toEqual([]);
  });
  it("a pure insertion keeps its context and numbers both sides", () => {
    const [hunk] = diffLines("a\nb\nc", "a\nb\nNEW\nc");
    expect(kinds(hunk)).toBe("  + ");
    expect(hunk).toMatchObject({ oldStart: 1, oldLines: 3, newStart: 1, newLines: 4 });
    expect(hunk.lines[2]).toEqual({ kind: "add", text: "NEW", newNo: 3 });
    expect(hunk.lines[3]).toEqual({ kind: "same", text: "c", oldNo: 3, newNo: 4 });
  });
  it("a pure deletion", () => {
    const [hunk] = diffLines("a\nb\nc", "a\nc");
    expect(kinds(hunk)).toBe(" - ");
    expect(hunk.lines[1]).toEqual({ kind: "remove", text: "b", oldNo: 2 });
    expect(hunk.lines[2]).toEqual({ kind: "same", text: "c", oldNo: 3, newNo: 2 });
  });
  it("a replacement in the middle lists the removals before the additions", () => {
    const [hunk] = diffLines("a\nb\nc\nd\ne", "a\nB\nC\nd\ne");
    expect(kinds(hunk)).toBe(" --++  ");
    expect(hunk.lines.map((l) => l.text)).toEqual(["a", "b", "c", "B", "C", "d", "e"]);
  });
  it("a final line ending is not a line, and its absence is not a change", () => {
    expect(diffLines("a\nb\n", "a\nb")).toEqual([]);
    expect(diffLines("a\nb", "a\nb\n")).toEqual([]);
    // a blank last line is a real line
    const [hunk] = diffLines("a\n", "a\n\n");
    expect(hunk.lines.at(-1)).toEqual({ kind: "add", text: "", newNo: 2 });
  });
  it("CRLF and LF texts compare line by line, and no line keeps a carriage return", () => {
    expect(diffLines("a\r\nb\r\n", "a\nb\n")).toEqual([]);
    const [hunk] = diffLines("a\r\nb\r\nc\r\n", "a\r\nX\r\nc\r\n");
    expect(hunk.lines.map((l) => l.text)).toEqual(["a", "b", "X", "c"]);
  });
  it("collapses unchanged runs to the context and writes unified hunk headers", () => {
    const old = numbered(30);
    const next = [...old];
    next[4] = "CHANGED 5";
    next[24] = "CHANGED 25";
    const hunks = diffLines(old.join("\n"), next.join("\n"));
    expect(hunks).toHaveLength(2);
    expect(hunks[0]).toMatchObject({ oldStart: 2, oldLines: 7, newStart: 2, newLines: 7 });
    expect(hunks[1]).toMatchObject({ oldStart: 22, oldLines: 7, newStart: 22, newLines: 7 });
    expect(kinds(hunks[0])).toBe("   -+   ");
    expect(hunks[0].lines[0]).toEqual({ kind: "same", text: "line 2", oldNo: 2, newNo: 2 });
  });
  it("honours the context option, down to none and up to the whole file", () => {
    const old = numbered(30);
    const next = [...old];
    next[14] = "CHANGED";
    expect(kinds(diffLines(old.join("\n"), next.join("\n"), { context: 1 })[0])).toBe(" -+ ");
    const [bare] = diffLines(old.join("\n"), next.join("\n"), { context: 0 });
    expect(kinds(bare)).toBe("-+");
    expect(bare).toMatchObject({ oldStart: 15, oldLines: 1, newStart: 15, newLines: 1 });
    const [whole] = diffLines(old.join("\n"), next.join("\n"), { context: Infinity });
    expect(whole.lines).toHaveLength(31);
    expect(diffLines(old.join("\n"), next.join("\n"), { context: NaN })[0].lines).toHaveLength(8);
    expect(diffLines(old.join("\n"), next.join("\n"), { context: -2 })[0].lines).toHaveLength(2);
  });
  it("with no context, an insertion or deletion is anchored to the line it follows", () => {
    const [inserted] = diffLines("a\nb\nc\nd", "a\nb\nNEW\nc\nd", { context: 0 });
    expect(inserted).toMatchObject({ oldStart: 2, oldLines: 0, newStart: 3, newLines: 1 });
    const [deleted] = diffLines("a\nb\nc\nd", "a\nb\nd", { context: 0 });
    expect(deleted).toMatchObject({ oldStart: 3, oldLines: 1, newStart: 2, newLines: 0 });
  });
  it("merges changes whose contexts touch and splits them when a line would be hidden", () => {
    const old = numbered(20);
    const edit = (...at: number[]) => {
      const next = [...old];
      for (const i of at) next[i - 1] = `CHANGED ${i}`;
      return diffLines(old.join("\n"), next.join("\n"), { context: 2 });
    };
    // lines 5 and 10 are four unchanged lines apart: 2 + 2 context, nothing hidden
    expect(edit(5, 10)).toHaveLength(1);
    expect(edit(5, 11)).toHaveLength(2);
  });
  it("aligns on the longest common subsequence, not line by line", () => {
    const [hunk] = diffLines("a\nb\nc\nd\ne\nf", "b\nc\nX\nd\nf", { context: 0 });
    expect(diffStat(diffLines("a\nb\nc\nd\ne\nf", "b\nc\nX\nd\nf"))).toEqual({ added: 1, removed: 2 });
    expect(hunk.lines).toEqual([{ kind: "remove", text: "a", oldNo: 1 }]);
  });
  it("applying the hunks to the old text gives the new text, for generated inputs at every context", () => {
    // a small deterministic generator (mulberry32) so a failure can be reproduced
    let seed = 0x9e3779b9;
    const random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const pick = (n: number) => Math.floor(random() * n);
    const words = ["alpha", "beta", "gamma", "delta", "", "  indented", "}"];
    for (let round = 0; round < 300; round++) {
      const old = Array.from({ length: pick(14) }, () => words[pick(words.length)]);
      // either an edit of the old lines or something unrelated
      const next =
        random() < 0.8
          ? old.flatMap((line) => (random() < 0.2 ? [] : random() < 0.2 ? [line, words[pick(words.length)]] : [line]))
          : Array.from({ length: pick(14) }, () => words[pick(words.length)]);
      const context = pick(5);
      const eol = random() < 0.5 ? "\n" : "\r\n";
      const text = (lines: string[]) => (lines.length ? lines.join(eol) + eol : "");
      const hunks = diffLines(text(old), text(next), { context });
      expect(applyHunks(old, hunks), `round ${round}: ${JSON.stringify([old, next, context])}`).toEqual(next);
      for (const hunk of hunks) {
        // no more context than asked for at either end, and never a hunk with nothing changed
        expect(kinds(hunk).match(/^ */)![0].length).toBeLessThanOrEqual(context);
        expect(kinds(hunk).match(/ *$/)![0].length).toBeLessThanOrEqual(context);
        expect(kinds(hunk)).toMatch(/[+-]/);
        expect(kinds(hunk)).not.toMatch(/\+-/);
      }
      if (text(old) === text(next)) expect(hunks).toEqual([]);
    }
  });
  it("gives up on a stretch that would take more than 4,000 edits, even when both sides hold the same lines", () => {
    const old = numbered(2100);
    const next = [...old].reverse();
    const hunks = diffLines(old.join("\n"), next.join("\n"));
    expect(hunks).toHaveLength(1);
    expect(kinds(hunks[0])).toBe("-".repeat(2100) + "+".repeat(2100));
    // just under the limit it is aligned: one line survives a reversal
    const small = numbered(1900);
    expect(diffStat(diffLines(small.join("\n"), [...small].reverse().join("\n")))).toEqual({
      added: 1899,
      removed: 1899,
    });
  });
  it("past 4,000 changed lines it reports one replacement instead of aligning", () => {
    const old = numbered(4001, "old ");
    const next = numbered(4001, "new ");
    // a line the two share in the middle would be found by aligning; the fallback does not look
    old[2000] = next[2000] = "shared";
    const started = performance.now();
    const hunks = diffLines(old.join("\n"), next.join("\n"));
    expect(performance.now() - started).toBeLessThan(1000);
    expect(hunks).toHaveLength(1);
    expect(diffStat(hunks)).toEqual({ added: 4001, removed: 4001 });
    expect(kinds(hunks[0])).toBe("-".repeat(4001) + "+".repeat(4001));
    expect(applyHunks(old, hunks)).toEqual(next);
  });
  it("a huge file with a small change is still diffed exactly, because unchanged ends are set aside first", () => {
    const old = numbered(20000);
    const next = [...old];
    next[9999] = "CHANGED";
    next.splice(15000, 0, "INSERTED");
    const hunks = diffLines(old.join("\n"), next.join("\n"));
    expect(diffStat(hunks)).toEqual({ added: 2, removed: 1 });
    expect(hunks.map((h) => [h.oldStart, h.oldLines, h.newStart, h.newLines])).toEqual([
      [9997, 7, 9997, 7],
      [14998, 6, 14998, 7],
    ]);
    expect(applyHunks(old, hunks)).toEqual(next);
  });
  it("aligns a region just under the limit", () => {
    const old = numbered(1500, "a ");
    const next = old.filter((_, i) => i % 3 !== 0).map((line, i) => (i % 50 === 0 ? `${line}!` : line));
    const hunks = diffLines(old.join("\n"), next.join("\n"));
    expect(applyHunks(old, hunks)).toEqual(next);
    expect(diffStat(hunks).removed).toBe(500 + 20);
  });
});

describe("diffStat", () => {
  it("counts added and removed lines across hunks, and nothing for no hunks", () => {
    expect(diffStat([])).toEqual({ added: 0, removed: 0 });
    expect(diffStat(diffLines("a\nb\nc", "a\nX\nY\nc"))).toEqual({ added: 2, removed: 1 });
    expect(linesOf("a\nb\n")).toEqual(["a", "b"]);
  });
});

describe("diff view", () => {
  const view = () => mount(diff({ path: "src/dispatch.ts", oldText: "a\nb\nc\n", newText: "a\nB\nc\nd\n" }));
  it("shows the path and a +n −m stat that also reads as words", () => {
    const root = view();
    expect(root.querySelector('[data-part="path"]')?.textContent).toBe("src/dispatch.ts");
    const stat = root.querySelector('[data-part="stat"]')!;
    expect([...stat.querySelectorAll('[aria-hidden="true"]')].map((s) => s.textContent)).toEqual(["+2", "−1"]);
    expect(stat.querySelector(".sr-only")?.textContent).toBe("2 added, 1 removed");
    expect(classes(stat)).toContain("num");
  });
  it("every changed row carries its sign and a word for screen readers, not only a tone", () => {
    const rows = [...view().querySelectorAll("[data-kind]")];
    expect(rows.map((r) => r.getAttribute("data-kind"))).toEqual(["same", "remove", "add", "same", "add"]);
    const [same, removed, added] = rows;
    expect(removed.children[2].textContent).toBe("−");
    expect(removed.querySelector(".sr-only")?.textContent).toBe("removed: ");
    expect(classes(removed)).toContain("text-fail");
    expect(added.children[2].textContent).toBe("+");
    expect(added.querySelector(".sr-only")?.textContent).toBe("added: ");
    expect(classes(added)).toContain("text-ok");
    expect(same.children[2].textContent).toBe(" ");
    expect(same.querySelector(".sr-only")).toBeNull();
    for (const row of rows)
      expect(classes(row), "cross-hatch means scrap, not a removed line").not.toContain("tx-cross");
  });
  it("numbers the old and new side, leaving the missing side blank", () => {
    const [same, removed, added] = [...view().querySelectorAll("[data-kind]")];
    const gutter = (row: Element) => [row.children[0].textContent, row.children[1].textContent];
    expect(gutter(same)).toEqual(["1", "1"]);
    expect(gutter(removed)).toEqual(["2", ""]);
    expect(gutter(added)).toEqual(["", "2"]);
    expect(view().textContent).not.toMatch(/NaN|undefined/);
  });
  it("widens both number columns together for a long file, so five digits and more keep clear of the sign", () => {
    // the long number is on one side only: a removal deep in the old file, or an addition deep in the new one
    const at = (n: number, side: "old" | "new"): DiffHunk => ({
      oldStart: 7,
      oldLines: side === "old" ? 2 : 1,
      newStart: 7,
      newLines: side === "new" ? 2 : 1,
      lines: [
        { kind: "same", text: "a", oldNo: 7, newNo: 7 },
        side === "old" ? { kind: "remove", text: "b", oldNo: n } : { kind: "add", text: "B", newNo: n },
      ],
    });
    const widths = (n: number, side: "old" | "new" = "old") => {
      const rows = [...mount(diff({ hunks: [at(n, side)] })).querySelectorAll("[data-kind]")];
      const all = rows.flatMap((row) =>
        [row.children[0], row.children[1]].map((c) => classes(c).filter((k) => /^w-/.test(k))),
      );
      // every row and both columns share one width, whatever number that row holds
      expect(new Set(all.map((w) => w.join(" "))).size, `line ${n}`).toBe(1);
      expect(all[0], `line ${n}`).toHaveLength(1);
      return Number(all[0][0].slice(2)) * 4;
    };
    // 12 px mono digits are 7.2 px wide, and the column has 8 px of padding
    for (const n of [1, 999, 9999, 10000, 99999, 123456, 1234567, 12345678, 1234567890])
      for (const side of ["old", "new"] as const)
        expect(widths(n, side), `${side} line ${n}`).toBeGreaterThanOrEqual(String(n).length * 7.2 + 8);
    expect(widths(9999)).toBe(widths(1));
    expect(widths(10000)).toBeGreaterThan(widths(9999));
    expect(widths(10000, "new")).toBe(widths(10000, "old"));
  });
  it("keeps the text of a line exactly, as text", () => {
    const root = mount(diff({ oldText: null, newText: "\tif (a < b && c) {\n  <img onerror=x>\n" }));
    const rows = [...root.querySelectorAll("[data-kind]")];
    expect(rows[0].lastElementChild?.textContent).toBe("\tif (a < b && c) {");
    expect(rows[1].lastElementChild?.textContent).toBe("  <img onerror=x>");
    expect(root.querySelector("img")).toBeNull();
  });
  it("scrolls inside a focusable, named region", () => {
    const region = view().querySelector('[role="group"]')!;
    expect(region.getAttribute("tabindex")).toBe("0");
    expect(region.getAttribute("aria-label")).toBe("Changes to src/dispatch.ts");
    expect(classes(region)).toContain("overflow-x-auto");
    expect(
      mount(diff({ newText: "a" }))
        .querySelector('[role="group"]')
        ?.getAttribute("aria-label"),
    ).toBe("Changes");
    expect(
      mount(diff({ newText: "a", label: "Proposed edit" }))
        .querySelector('[role="group"]')
        ?.getAttribute("aria-label"),
    ).toBe("Proposed edit");
  });
  it("uses ready-made hunks when given, and says where each hunk sits when there are several", () => {
    const old = numbered(30);
    const next = [...old];
    next[4] = "X";
    next[24] = "Y";
    const hunks = diffLines(old.join("\n"), next.join("\n"), { context: 1 });
    const root = mount(diff({ hunks, oldText: "ignored", newText: "ignored too" }));
    expect([...root.querySelectorAll('[data-part="range"]')].map((r) => r.textContent)).toEqual([
      "@@ −4,3 +4,3 @@",
      "@@ −24,3 +24,3 @@",
    ]);
    expect(root.querySelectorAll("[data-kind]")).toHaveLength(8);
    // one hunk from the top of the file needs no range row
    expect(mount(diff({ oldText: "a", newText: "b" })).querySelector('[data-part="range"]')).toBeNull();
  });
  it("passes `context` to the diff it computes", () => {
    const old = numbered(9).join("\n");
    const next = old.replace("line 5", "five");
    expect(mount(diff({ oldText: old, newText: next, context: 0 })).querySelectorAll("[data-kind]")).toHaveLength(2);
  });
  it("identical texts are an empty state, not an empty box", () => {
    const root = mount(diff({ path: "a.ts", oldText: "same", newText: "same" }));
    expect(root.querySelectorAll("[data-kind]")).toHaveLength(0);
    expect(root.textContent).toContain("No changes");
    // nothing to scroll, so it is not a tab stop
    expect(root.querySelector('[role="group"]')?.hasAttribute("tabindex")).toBe(false);
    expect(root.querySelector(".sr-only")?.textContent).toBe("0 added, 0 removed");
  });
});

/* ── small content views ───────────────────────────────────────────────────── */

describe("keyValues", () => {
  const items = [
    { label: "Branch", value: "fix/retry" },
    { label: "Tokens", value: "182,440", numeric: true },
  ];
  it("is a description list of label and value pairs with styling hooks", () => {
    const dl = mount(keyValues({ items })).firstElementChild!;
    expect(dl.tagName).toBe("DL");
    expect([...dl.querySelectorAll("dt")].map((n) => n.textContent)).toEqual(["Branch", "Tokens"]);
    expect([...dl.querySelectorAll("dd")].map((n) => n.textContent)).toEqual(["fix/retry", "182,440"]);
    expect(dl.querySelectorAll('dt[data-part="label"]')).toHaveLength(2);
    expect(dl.querySelectorAll('dd[data-part="value"]')).toHaveLength(2);
    // every dt/dd pair is wrapped in a div, the only grouping a dl allows
    expect([...dl.children].every((c) => c.tagName === "DIV" && c.children.length === 2)).toBe(true);
  });
  it("sets only numeric values in the number face", () => {
    const [branch, tokens] = [...mount(keyValues({ items })).querySelectorAll("dd")];
    expect(classes(branch)).not.toContain("num");
    expect(classes(tokens)).toContain("num");
  });
  it("numeric and plain rows stand on the same line height, so a list of both stays even", () => {
    const [branch, tokens] = [...mount(keyValues({ items })).querySelectorAll("dd")];
    const leading = (el: Element) => classes(el).filter((c) => c.startsWith("leading-"));
    expect(leading(branch)).toEqual(["leading-5"]);
    expect(leading(tokens)).toEqual(["leading-5"]);
  });
  it("rows are ruled lines; inline pairs sit side by side", () => {
    const rows = mount(keyValues({ items })).firstElementChild!;
    expect(classes(rows)).toContain("flex-col");
    expect(classes(rows.firstElementChild)).toEqual(expect.arrayContaining(["border-b", "border-line"]));
    const inline = mount(keyValues({ items, layout: "inline", class: "gap-x-8" })).firstElementChild!;
    expect(classes(inline)).toEqual(expect.arrayContaining(["flex-wrap", "gap-x-8"]));
    expect(classes(inline)).not.toContain("gap-x-4");
    expect(classes(inline.firstElementChild)).not.toContain("border-b");
  });
  it("no items is an empty list, not an error", () => {
    expect(mount(keyValues({ items: [] })).firstElementChild?.children).toHaveLength(0);
  });
});

describe("emptyState", () => {
  it("is a dotted field (waiting) with the text on chips of the ground colour", () => {
    const el = mount(emptyState({ title: "No runs yet", detail: "Start one from the queue." })).firstElementChild!;
    expect(classes(el)).toEqual(expect.arrayContaining(["tx-dots", "bg-surface"]));
    const title = el.querySelector('[data-part="title"]')!;
    expect(title.textContent).toBe("No runs yet");
    expect(classes(title)).toEqual(expect.arrayContaining(["label", "bg-inherit"]));
    expect(el.querySelector('[data-part="detail"]')?.textContent).toBe("Start one from the queue.");
    expect(el.getAttribute("class")).not.toMatch(/animate-/);
  });
  it("leaves the detail out when there is none, and takes the caller's ground", () => {
    const el = mount(emptyState({ title: "Nothing", class: "bg-sunk" })).firstElementChild!;
    expect(el.querySelector('[data-part="detail"]')).toBeNull();
    expect(classes(el)).toContain("bg-sunk");
    expect(classes(el)).not.toContain("bg-surface");
    expect(EMPTY_STATE.actions).toContain("flex");
  });
});

describe("identityPlate", () => {
  const cells = (node: VNode) => (node.children as VNode[]).map((r) => `${r.attrs.x},${r.attrs.y}`).sort();
  it("draws the same plate for the same name and different plates for different names", () => {
    expect(toHtml(identityPlate({ name: "impl-01" }))).toBe(toHtml(identityPlate({ name: "impl-01" })));
    const plates = new Set(
      ["impl-01", "impl-02", "review-01", "ada", "grace", "linus"].map((name) =>
        cells(identityPlate({ name })).join(" "),
      ),
    );
    expect(plates.size).toBeGreaterThanOrEqual(5);
  });
  it("is mirrored left to right", () => {
    for (const name of ["impl-01", "review-07", "a", "", "long worker name with spaces"]) {
      const at = new Set(cells(identityPlate({ name })));
      for (const cell of at) {
        const [x, y] = cell.split(",").map(Number);
        expect(at.has(`${12 - x},${y}`), `${name}: ${cell} has a mirror`).toBe(true);
        expect([0, 4, 8, 12]).toContain(x);
        expect([0, 4, 8, 12]).toContain(y);
      }
    }
  });
  it("is decoration, turns signal while active and comes in two sizes", () => {
    const idle = identityPlate({ name: "a" });
    expect(idle.attrs["aria-hidden"]).toBe("true");
    expect(String(idle.attrs.class).split(" ")).toEqual(expect.arrayContaining(["size-8", "text-ink"]));
    expect(String(identityPlate({ name: "a", active: true }).attrs.class).split(" ")).toContain("text-signal");
    const small = String(identityPlate({ name: "a", size: "sm", class: "border-ink-3" }).attrs.class).split(" ");
    expect(small).toEqual(expect.arrayContaining(["size-3.5", "p-px", "border-ink-3"]));
    expect(small).not.toContain("size-8");
    expect(small).not.toContain("border-edge");
  });
});

/* ── recipes and CSS ───────────────────────────────────────────────────────── */

describe("recipes", () => {
  it("disclosure: the summary is the focus target and hides the native marker; the chevron turns for its own details only", () => {
    const summary = DISCLOSURE.summary.split(" ");
    expect(summary).toEqual(
      expect.arrayContaining(["list-none", "focus-visible:focus-ring", "[&::-webkit-details-marker]:hidden"]),
    );
    // a child selector, so a closed disclosure nested in an open one keeps its chevron pointing right
    expect(DISCLOSURE.chevron).toContain("[details[open]>summary>&]:rotate-90");
    expect(DISCLOSURE.chevron).toContain("duration-150");
    expect(DISCLOSURE.root("mt-2")).toContain("mt-2");
  });
  it("disclosure(): native details, chevron first, the summary and the body as parts, and `open` only as a request", () => {
    const root = mount(disclosure({ summary: "Raw input", class: "mt-2" }, h("p", null, "one"), "two"));
    const el = root.firstElementChild as HTMLDetailsElement;
    expect(el.tagName).toBe("DETAILS");
    expect(el.open).toBe(false);
    expect(el.hasAttribute("open")).toBe(false);
    expect(classes(el)).toContain("mt-2");
    const summary = el.firstElementChild!;
    expect(summary.tagName).toBe("SUMMARY");
    expect(summary.firstElementChild?.tagName.toLowerCase()).toBe("svg");
    expect(summary.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
    expect(summary.querySelector('[data-part="summary"]')?.textContent).toBe("Raw input");
    expect(summary.textContent).toBe("Raw input");
    const body = el.querySelector(':scope > [data-part="body"]')!;
    expect(body.textContent).toBe("onetwo");
    expect(body.previousElementSibling).toBe(summary);

    expect("open" in disclosure({ summary: "S", open: true }).attrs).toBe(true);
    expect("open" in disclosure({ summary: "S", open: false }).attrs).toBe(false);
    expect("open" in disclosure({ summary: "S" }).attrs).toBe(false);
    expect(toHtml(disclosure({ summary: "S", open: true }))).toMatch(/^<details [^>]*\bopen\b/);
    // false is "no request", the same as leaving it out: nothing here closes a disclosure
    expect(toHtml(disclosure({ summary: "S", open: false }))).toBe(toHtml(disclosure({ summary: "S" })));
  });
  it("disclosure(): the summary may be drawn content, and an empty body is still a body", () => {
    const root = mount(disclosure({ summary: [h("b", null, "Read"), " src/app.ts"] }));
    expect(root.querySelector('[data-part="summary"]')?.innerHTML).toBe("<b>Read</b> src/app.ts");
    expect(root.querySelector('[data-part="body"]')?.childNodes.length).toBe(0);
  });
  it("disclosure: a press on the summary row is the row's; a press on a control inside it is the control's", () => {
    const root = document.createElement("div");
    root.innerHTML =
      '<label id="around"><details><summary>Ran <b>3</b> commands <button type="button">Copy</button> <a href="#log">log</a> <a id="bare">no link</a> <input /></summary></details></label><button id="outside">x</button>';
    document.body.append(root);
    const summary = root.querySelector("summary")!;
    const press = (target: Element | null, defaultPrevented = false) =>
      isSummaryPress({ target, currentTarget: summary, defaultPrevented });
    expect(press(summary)).toBe(true);
    expect(press(summary.querySelector("b"))).toBe(true);
    // an anchor without href is not a link, and a label around the whole thing is not inside the summary
    expect(press(summary.querySelector("#bare"))).toBe(true);
    expect(press(summary.querySelector("button"))).toBe(false);
    expect(press(summary.querySelector('a[href="#log"]'))).toBe(false);
    expect(press(summary.querySelector("input"))).toBe(false);
    // already cancelled by a handler inside, or not from inside the summary at all (a portal)
    expect(press(summary.querySelector("b"), true)).toBe(false);
    expect(press(root.querySelector("#outside"))).toBe(false);
    expect(press(null)).toBe(false);
  });
  it("divider: a hairline, with or without a caption", () => {
    expect(dividerClass().split(" ")).toEqual(expect.arrayContaining(["h-px", "bg-line"]));
    expect(dividerClass({ class: "bg-ink" }).split(" ")).not.toContain("bg-line");
    expect(DIVIDER.root().split(" ")).toEqual(expect.arrayContaining(["before:bg-line", "after:bg-line"]));
    expect(DIVIDER.label.split(" ")).toContain("label");
  });
});

describe("prose and base styles in kitbash.css", () => {
  // under jsdom `import.meta.url` is not a file URL; tests run from the repository root
  const css = readFileSync("src/styles/kitbash.css", "utf8");
  const start = css.indexOf("@utility prose {");
  const prose = css.slice(start, css.indexOf("\n}\n", start));
  it("PROSE_CLASS names a utility that exists", () => {
    expect(PROSE_CLASS).toBe("prose");
    expect(start).toBeGreaterThan(-1);
    expect(LINK_CLASS.split(" ")).toEqual(expect.arrayContaining(["underline", "focus-visible:focus-ring"]));
  });
  it("styles headings by attribute, never by tag", () => {
    for (const level of [1, 2, 3, 4]) expect(prose).toContain(`[data-heading="${level}"]`);
    expect(prose).not.toMatch(/\bh[1-6]\b/);
  });
  it("covers what the Markdown renderer emits", () => {
    for (const element of [
      "blockquote",
      "ul",
      "ol",
      "li",
      "a",
      "strong",
      "em",
      "del",
      "code",
      "hr",
      "table",
      "th",
      "td",
      'input[type="checkbox"]',
    ])
      expect(prose, element).toMatch(new RegExp(`:where\\([^)]*\\b${element.replace(/[[\]"=]/g, "\\$&")}`));
  });
  it("every rule has zero specificity, so a utility on an element inside always wins", () => {
    const selectors = prose
      .split("\n")
      .filter((line) => /[{,]\s*$/.test(line) && !line.startsWith("@utility"))
      .map((line) => line.trim());
    expect(selectors.length).toBeGreaterThan(25);
    for (const selector of selectors) {
      expect(selector, selector).toMatch(/^:where\(&\)/);
      // nothing outside :where() except combinators, the universal selector, pseudo-elements and :not(:where())
      const bare = selector
        .replace(/:not\(:where\([^()]*\)\)/g, "")
        .replace(/:where\((?:[^()]|\([^()]*\))*\)/g, "")
        .replace(/::(?:marker|before)/g, "");
      expect(bare, selector).toMatch(/^[\s>+*,{]*$/);
    }
  });
  it("uses tokens only", () => {
    expect(prose).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
    expect(prose).toContain("var(--bl-ink)");
  });
  it("bare native controls take the ink accent, not the browser's blue", () => {
    const base = css.slice(css.indexOf("@layer base"), css.indexOf("::selection"));
    expect(base).toMatch(/html \{[^}]*accent-color: var\(--bl-ink\);/s);
  });
});
