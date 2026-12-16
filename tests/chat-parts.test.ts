// @vitest-environment jsdom
// The parts of a transcript: messages, thoughts, tool blocks and the plan strip. Pure views, read as VNodes or HTML.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync, mount as mountSvelte, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { STATUSES, STATUS_META, TONE_TEXT, type Status } from "../src/core/status";
import { h, toHtml, type VChild, type VNode } from "../src/core/vnode";
import { ICONS, type IconName } from "../src/core/ui/icon";
import {
  CHAT_LIMITS,
  chatMessage,
  chatMore,
  chatPart,
  chatThought,
  clampLines,
  linesLabel,
} from "../src/core/chat/chat-message";
import type {
  ChatItem,
  ChatMessage,
  ChatPart,
  ChatPlanEntry,
  ChatQuestion,
  ChatThought,
  ChatTool,
} from "../src/core/chat/chat-model";
import { chatPlan, planProgress } from "../src/core/chat/chat-plan";
import { chatTool, toolNeedsAttention } from "../src/core/chat/chat-tool";
import { TOOL_ICON } from "../src/core/chat/tool-icon";
import { statusGlyph } from "../src/core/ui/status-lamp";
import { render } from "../src/react/view";
import View from "../src/svelte/View.svelte";
import { reactive } from "./fixtures/props.svelte";

/* ── reading a VNode tree ── */

type Path = { node: VNode; ancestors: VNode[] };

function walk(root: VChild, visit: (found: Path) => void, ancestors: VNode[] = []): void {
  if (typeof root === "string") return;
  visit({ node: root, ancestors });
  for (const child of root.children) walk(child, visit, [...ancestors, root]);
}
function all(root: VChild, test: (node: VNode) => boolean): Path[] {
  const out: Path[] = [];
  walk(root, (found) => test(found.node) && out.push(found));
  return out;
}
const one = (root: VChild, test: (node: VNode) => boolean): VNode => {
  const found = all(root, test);
  expect(found.length, "exactly one match").toBe(1);
  return found[0].node;
};
const part = (name: string) => (node: VNode) => node.attrs["data-part"] === name;
const tag = (name: string) => (node: VNode) => node.tag === name;
const text = (node: VChild): string => (typeof node === "string" ? node : node.children.map(text).join(""));
const classes = (node: VNode) => String(node.attrs.class ?? "").split(/\s+/);
const count = (root: VChild): number => {
  let n = 0;
  walk(root, () => n++);
  return n;
};
/** Every class in the tree that starts an animation, one entry per element that carries it. */
const moving = (root: VChild): string[] => {
  const out: string[] = [];
  walk(root, ({ node }) => out.push(...classes(node).filter((name) => /^(animate-|tx-belt$)/.test(name))));
  return out;
};
const mount = (node: VNode) => {
  const root = document.createElement("div");
  root.innerHTML = toHtml(node);
  return root;
};
const iconPath = (name: IconName) => (node: VNode) => node.tag === "path" && node.attrs.d === ICONS[name];

/* ── fixtures ── */

const message = (parts: ChatPart[] | string, more: Partial<ChatMessage> = {}): ChatMessage => ({
  kind: "message",
  id: "m1",
  from: "agent",
  parts: typeof parts === "string" ? [{ type: "text", text: parts }] : parts,
  ...more,
});
const thought = (more: Partial<ChatThought> = {}): ChatThought => ({
  kind: "thought",
  id: "th1",
  text: "Look at the **tests** first.",
  ...more,
});

/* ── limits ── */

describe("clampLines", () => {
  const numbered = (n: number) => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join("\n");

  it("returns the text itself when it fits", () => {
    const whole = numbered(5);
    const kept = clampLines(whole, { lines: 5, bytes: 1000 });
    expect(kept).toEqual({ text: whole, hidden: 0 });
    expect(clampLines("", { lines: 5, bytes: 10 })).toEqual({ text: "", hidden: 0 });
    // a final line end is not a sixth line
    expect(clampLines(whole + "\n", { lines: 5, bytes: 1000 })).toEqual({ text: whole + "\n", hidden: 0 });
  });

  it("keeps the last lines of output and counts what it left out", () => {
    expect(clampLines(numbered(10), { lines: 3, bytes: 1000 })).toEqual({
      text: "line 8\nline 9\nline 10",
      hidden: 7,
    });
    expect(clampLines(numbered(10) + "\n", { lines: 3, bytes: 1000 })).toEqual({
      text: "line 8\nline 9\nline 10",
      hidden: 7,
    });
    expect(clampLines("a\nb\nc", { lines: 1, bytes: 1000 })).toEqual({ text: "c", hidden: 2 });
  });

  it("keeps the first lines of a file", () => {
    expect(clampLines(numbered(10), { lines: 3, bytes: 1000, keep: "start" })).toEqual({
      text: "line 1\nline 2\nline 3",
      hidden: 7,
    });
    expect(clampLines("a\nb\nc\n", { lines: 2, bytes: 1000, keep: "start" })).toEqual({ text: "a\nb", hidden: 1 });
  });

  it("cuts by size between lines", () => {
    // 10 lines of 9 characters and a line end: 40 characters hold the last four whole lines
    const lines = Array.from({ length: 10 }, (_, i) => `row ${i}....`).join("\n");
    const tail = clampLines(lines, { lines: 100, bytes: 40 });
    expect(tail.text).toBe("row 6....\nrow 7....\nrow 8....\nrow 9....");
    expect(tail.hidden).toBe(6);
    const head = clampLines(lines, { lines: 100, bytes: 40, keep: "start" });
    expect(head.text).toBe("row 0....\nrow 1....\nrow 2....\nrow 3....");
    expect(head.hidden).toBe(6);
    // a boundary that would give up more than half of what fits is not taken: the long line is cut instead
    const lopsided = `{\n  "blob": "${"x".repeat(500)}"\n}`;
    const start = clampLines(lopsided, { lines: 100, bytes: 100, keep: "start" });
    expect(start.text).toBe(lopsided.slice(0, 100));
    expect(start.hidden).toBe(2);
    const finish = clampLines(lopsided, { lines: 100, bytes: 100 });
    expect(finish.text).toBe(lopsided.slice(-100));
    expect(finish.hidden).toBe(2);
    // exactly on a boundary nothing more is given up
    expect(clampLines("aaaa\nbbbb", { lines: 100, bytes: 4 })).toEqual({ text: "bbbb", hidden: 1 });
    expect(clampLines("aaaa\nbbbb", { lines: 100, bytes: 4, keep: "start" })).toEqual({ text: "aaaa", hidden: 1 });
  });

  it("cuts inside a single long line, counts it as left out, and never splits a character", () => {
    const long = "x".repeat(100);
    expect(clampLines(long, { lines: 10, bytes: 10 })).toEqual({ text: "x".repeat(10), hidden: 1 });
    expect(clampLines(long, { lines: 10, bytes: 10, keep: "start" })).toEqual({ text: "x".repeat(10), hidden: 1 });
    expect(clampLines(`first\n${long}`, { lines: 10, bytes: 10 })).toEqual({ text: "x".repeat(10), hidden: 2 });
    expect(clampLines(`${long}\nlast`, { lines: 10, bytes: 10, keep: "start" })).toEqual({
      text: "x".repeat(10),
      hidden: 2,
    });
    // U+1F600 is two code units: a cut that would land between them moves off the pair
    const faces = "😀".repeat(10);
    const tail = clampLines(faces, { lines: 10, bytes: 5 });
    expect(tail.text).toBe("😀😀");
    const head = clampLines(faces, { lines: 10, bytes: 5, keep: "start" });
    expect(head.text).toBe("😀😀");
  });

  it("treats a limit that is not a number as no limit, and stays fast on 2 MB", () => {
    const whole = numbered(50);
    expect(clampLines(whole, { lines: Number.NaN, bytes: Number.NaN }).hidden).toBe(0);
    expect(clampLines(whole, { lines: 0, bytes: 1000 })).toEqual({ text: "line 50", hidden: 49 });
    const big = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcde\n".repeat(32768); // 2 MB
    const started = performance.now();
    const kept = clampLines(big, { lines: CHAT_LIMITS.lines, bytes: CHAT_LIMITS.bytes });
    expect(performance.now() - started).toBeLessThan(250);
    expect(kept.text.split("\n")).toHaveLength(200);
    expect(kept.hidden).toBe(32768 - 200);
  });

  it("says how many lines in words", () => {
    expect(linesLabel(1)).toBe("1 more line");
    expect(linesLabel(9600)).toBe("9,600 more lines");
    expect(linesLabel(1800, "earlier")).toBe("1,800 earlier lines");
  });
});

describe("chatMore", () => {
  it("names what is hidden and carries the item id on a real button", () => {
    const row = chatMore({ id: "t7", label: "9,600 more lines", detail: "+10,000 −10,000 in all" });
    expect(row.attrs["data-part"]).toBe("more");
    const button = one(row, tag("button"));
    expect(button.attrs).toMatchObject({ type: "button", "data-expand": "t7" });
    expect(text(button)).toBe("Show all: 9,600 more lines");
    expect(text(row)).toContain("+10,000 −10,000 in all");
  });
});

/* ── messages ── */

describe("chatMessage", () => {
  it("shows the reader's text exactly as typed: no Markdown, no markup", () => {
    const typed = "# not a heading\n  **stars** `ticks` [x](https://example.com)\n<script>alert(1)</script>";
    const view = chatMessage({ message: message(typed, { from: "user" }) });
    expect(view.attrs["data-role"]).toBe("user");
    expect(classes(view)).toEqual(expect.arrayContaining(["rounded-sm", "border", "border-line", "bg-sunk"]));
    expect(text(one(view, part("label")))).toBe("You");
    const body = one(view, part("body"));
    expect(text(body)).toBe(typed);
    // one text node holds it all, and line breaks and runs of spaces are kept by CSS
    const holder = all(body, (node) => node.children.includes(typed));
    expect(holder).toHaveLength(1);
    expect(classes(holder[0].node)).toEqual(expect.arrayContaining(["whitespace-pre-wrap", "break-words"]));
    expect(all(view, (node) => ["a", "strong", "code", "script", "p"].includes(node.tag))).toHaveLength(0);
    // through the serialiser and a real parser it is still text
    const dom = mount(view);
    expect(dom.querySelector("script")).toBeNull();
    expect(dom.querySelector("[data-part=body]")?.textContent).toBe(typed);
    expect(toHtml(view)).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("draws the agent's text as Markdown, with no box and no caption", () => {
    const view = chatMessage({ message: message("Done. See **the diff**.\n\n# Next", { id: "m9" }), level: 4 });
    expect(view.attrs["data-role"]).toBe("agent");
    expect(classes(view)).not.toContain("border");
    expect(classes(view)).not.toContain("bg-sunk");
    expect(all(view, part("label"))).toHaveLength(0);
    expect(text(one(view, tag("strong")))).toBe("the diff");
    // the heading is a paragraph with a level, starting at `level`
    const heading = one(view, (node) => node.attrs.role === "heading");
    expect(heading.tag).toBe("p");
    expect(heading.attrs["aria-level"]).toBe(4);
    expect(moving(view)).toEqual([]);
  });

  it("shows markup in the agent's text as text", () => {
    const view = chatMessage({ message: message('<img src=x onerror="alert(1)"> <script>alert(2)</script>') });
    const dom = mount(view);
    expect(dom.querySelector("img, script")).toBeNull();
    expect(dom.textContent).toContain('<img src=x onerror="alert(1)">');
  });

  it("puts one cursor at the end of a live message and none on a settled one", () => {
    const live = chatMessage({ message: message("Reading the fi", { live: true }) });
    expect(moving(live)).toEqual(["animate-blink"]);
    const paragraph = one(live, tag("p"));
    expect(paragraph.children[paragraph.children.length - 1]).toMatchObject({ attrs: { "data-part": "cursor" } });
    expect(moving(chatMessage({ message: message("Reading the file.") }))).toEqual([]);
    // text, then an image: the cursor waits on a line of its own, still exactly one
    const mixed = chatMessage({
      message: message(
        [
          { type: "text", text: "A chart:" },
          { type: "image", src: "data:image/png;base64,AAAA" },
        ],
        { live: true },
      ),
    });
    expect(moving(mixed)).toEqual(["animate-blink"]);
    // nothing has arrived yet
    expect(moving(chatMessage({ message: message([], { live: true }) }))).toEqual(["animate-blink"]);
    // the reader's own message never shows one
    expect(moving(chatMessage({ message: message("hello", { from: "user", live: true }) }))).toEqual([]);
    const attached: ChatPart[] = [{ type: "file", name: "a.txt" }];
    expect(moving(chatMessage({ message: message(attached, { from: "user", live: true }) }))).toEqual([]);
  });

  it.each(["user", "agent"] as const)("marks a dropped %s message with a crossed edge and words", (from) => {
    const view = chatMessage({ message: message("Please delete the repository.", { from, dropped: true }) });
    expect(view.attrs["data-dropped"]).toBe("");
    expect(classes(view)).toContain("relative");
    const edge = one(view, (node) => classes(node).includes("tx-cross"));
    expect(edge.attrs["aria-hidden"]).toBe("true");
    expect(classes(edge)).toEqual(expect.arrayContaining(["absolute", "inset-y-0", "left-0", "w-1", "text-ink-3"]));
    expect(text(one(view, part("detail")))).toBe("Not kept in the conversation");
    expect(classes(one(view, part("body")))).toContain("text-ink-3");
    // greyed, never struck through
    expect(toHtml(view)).not.toMatch(/line-through|<del|<s>/);
    expect(text(one(view, part("body")))).toBe("Please delete the repository.");
    // a kept message has none of it
    const kept = chatMessage({ message: message("Fine.", { from }) });
    expect("data-dropped" in kept.attrs).toBe(false);
    expect(all(kept, (node) => classes(node).includes("tx-cross"))).toHaveLength(0);
    expect(all(kept, part("detail"))).toHaveLength(0);
    expect(classes(one(kept, part("body")))).toContain("text-ink");
  });

  it("has no visual for a local message", () => {
    const sent = chatMessage({ message: message("run the tests", { from: "user" }) });
    const local = chatMessage({ message: message("run the tests", { from: "user", local: true }) });
    expect(toHtml(local)).toBe(toHtml(sent));
  });

  it("keeps the order of mixed parts and keys each by position and type", () => {
    const view = chatMessage({
      message: message([
        { type: "text", text: "Two files:" },
        { type: "link", href: "https://example.com/a.ts", label: "a.ts", detail: "12 KB" },
        { type: "file", name: "notes.txt" },
        { type: "other", label: "Audio" },
        { type: "text", text: "That is all." },
      ]),
    });
    const body = one(view, part("body"));
    expect(body.children.map((child) => (child as VNode).key)).toEqual([
      "0:text",
      "1:link",
      "2:file",
      "3:other",
      "4:text",
    ]);
    expect(text(body)).toBe("Two files:a.ts12 KBnotes.txtAudioThat is all.");
  });

  it("survives a message with no parts", () => {
    const empty = chatMessage({ message: message([]) });
    expect(text(empty)).toBe("");
    expect(() => chatMessage({ message: { ...message([]), parts: undefined as unknown as ChatPart[] } })).not.toThrow();
    expect(text(chatMessage({ message: message([null as unknown as ChatPart, { type: "text", text: "ok" }]) }))).toBe(
      "ok",
    );
  });
});

describe("chatPart", () => {
  it("links only where a link may go", () => {
    const link = chatPart({ part: { type: "link", href: "https://example.com/a b", label: "Spec" }, id: "m1" });
    const anchor = one(link, tag("a"));
    expect(anchor.attrs).toMatchObject({ href: "https://example.com/a%20b", target: "_blank", rel: "noreferrer" });
    expect(text(anchor)).toBe("Spec");
    for (const href of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,<b>", "file:///etc/passwd", ""]) {
      const refused = chatPart({ part: { type: "link", href, label: "Spec" }, id: "m1" });
      expect(all(refused, tag("a")), href).toHaveLength(0);
      expect(text(refused)).toBe("Spec");
      expect(toHtml(refused)).not.toContain("href");
    }
    // a link inside the app does not open a new tab
    const inside = one(chatPart({ part: { type: "link", href: "/runs/12", label: "Run 12" }, id: "m1" }), tag("a"));
    expect(inside.attrs.href).toBe("/runs/12");
    expect("target" in inside.attrs).toBe(false);
  });

  it("draws an image with a text alternative", () => {
    const image = chatPart({ part: { type: "image", src: "data:image/png;base64,AAAA", alt: "A chart" }, id: "m1" });
    expect(image.tag).toBe("img");
    expect(image.attrs).toMatchObject({ src: "data:image/png;base64,AAAA", alt: "A chart" });
    expect(classes(image)).toEqual(expect.arrayContaining(["max-h-64", "max-w-full", "border-line"]));
    expect(chatPart({ part: { type: "image", src: "data:image/png;base64,AAAA" }, id: "m1" }).attrs.alt).toBe("Image");
  });

  it("names a file, and opens to its text when it came along", () => {
    const bare = chatPart({ part: { type: "file", name: "notes.txt" }, id: "m1" });
    expect(all(bare, tag("details"))).toHaveLength(0);
    expect(text(bare)).toBe("notes.txt");
    const withText = chatPart({ part: { type: "file", name: "a.ts", text: "<b>const a = 1;</b>\n" }, id: "m1" });
    expect(withText.tag).toBe("details");
    expect("open" in withText.attrs).toBe(false);
    expect(text(one(withText, tag("summary")))).toBe("a.ts");
    expect(text(one(withText, tag("pre")))).toBe("<b>const a = 1;</b>\n");
    expect(all(withText, part("more"))).toHaveLength(0);
    expect(mount(withText).querySelector("b")).toBeNull();
  });

  it("shows the first 200 lines of a long file until it is expanded", () => {
    const long = Array.from({ length: 1000 }, (_, i) => `line ${i + 1}`).join("\n");
    const file: ChatPart = { type: "file", name: "big.log", text: long };
    const clamped = chatPart({ part: file, id: "m4" });
    const shown = text(one(clamped, tag("pre")));
    expect(shown.split("\n")).toHaveLength(CHAT_LIMITS.lines);
    expect(shown.startsWith("line 1\nline 2\n")).toBe(true);
    const more = one(clamped, part("more"));
    expect(text(more)).toContain("800 more lines");
    expect(one(more, tag("button")).attrs["data-expand"]).toBe("m4");
    // a copy button would copy only what is shown, so there is none until the text is whole
    expect(all(clamped, (node) => "data-copy" in node.attrs)).toHaveLength(0);
    const whole = chatPart({ part: file, id: "m4", expanded: true });
    expect(text(one(whole, tag("pre")))).toBe(long);
    expect(all(whole, part("more"))).toHaveLength(0);
    expect(all(whole, (node) => "data-copy" in node.attrs)).toHaveLength(1);
  });

  it("puts a word on a badge for what it cannot show", () => {
    const other = chatPart({ part: { type: "other", label: "Audio" }, id: "m1" });
    expect(text(other)).toBe("Audio");
    expect(classes(other)).toEqual(expect.arrayContaining(["label", "border", "rounded-xs"]));
  });

  it("draws a part of a type from the future as a badge instead of throwing", () => {
    const future = { type: "hologram", label: "Hologram" } as unknown as ChatPart;
    expect(text(chatPart({ part: future, id: "m1" }))).toBe("Hologram");
    expect(() => chatPart({ part: { type: "hologram" } as unknown as ChatPart, id: "m1" })).not.toThrow();
  });
});

/* ── thoughts ── */

describe("chatThought", () => {
  it("is a closed disclosure reading Thought once settled", () => {
    const view = chatThought({ thought: thought() });
    expect(view.tag).toBe("details");
    expect("open" in view.attrs).toBe(false);
    const label = one(view, part("label"));
    expect(text(label)).toBe("Thought");
    expect(classes(label)).toEqual(expect.arrayContaining(["label", "text-ink-3"]));
    expect(all(view, part("label"))[0].ancestors.map((node) => node.tag)).toContain("summary");
    const body = one(view, part("body"));
    expect(text(one(body, tag("strong")))).toBe("tests");
    expect(classes(one(body, part("prose")))).toContain("text-ink-2");
    expect(moving(view)).toEqual([]);
    // no texture: a finished thought is not provisional
    expect(toHtml(view)).not.toMatch(/\btx-/);
  });

  it("reads Thinking with the one cursor in its summary while live", () => {
    const view = chatThought({ thought: thought({ live: true, text: "Look at" }) });
    expect(text(one(view, part("label")))).toBe("Thinking");
    expect(moving(view)).toEqual(["animate-blink"]);
    const cursors = all(view, part("cursor"));
    expect(cursors).toHaveLength(1);
    expect(cursors[0].ancestors.map((node) => node.tag)).toContain("summary");
    expect("open" in view.attrs).toBe(false);
  });

  it("draws the hairline beside the body from the root class and keeps a consumer class", () => {
    const view = chatThought({ thought: thought(), class: "mt-4" });
    expect(classes(view)).toEqual(
      expect.arrayContaining(["mt-4", "[&>[data-part=body]]:border-l", "[&>[data-part=body]]:border-line"]),
    );
  });

  it("says when a thought was not kept", () => {
    const view = chatThought({ thought: thought({ dropped: true }) });
    expect(text(one(view, part("detail")))).toBe("Not kept");
    expect(all(chatThought({ thought: thought() }), part("detail"))).toHaveLength(0);
  });

  it("survives an empty thought", () => {
    expect(() => chatThought({ thought: thought({ text: "" }) })).not.toThrow();
    expect(() => chatThought({ thought: thought({ text: undefined as unknown as string }) })).not.toThrow();
  });
});

/* ── tools ── */

let toolSeq = 0;
const tool = (more: Partial<ChatTool> = {}): ChatTool => ({
  kind: "tool",
  id: `t${++toolSeq}`,
  toolCallId: `call-${toolSeq}`,
  title: "Read src/a.ts",
  toolKind: "read",
  status: "done",
  reported: "done",
  content: [],
  locations: [],
  ...more,
});
const question = (more: Partial<ChatQuestion> = {}): ChatQuestion => ({
  kind: "question",
  id: "q1",
  title: "Edit src/a.ts",
  ask: { type: "options", options: [{ id: "allow", label: "Allow", intent: "allow" }] },
  status: "blocked",
  ...more,
});
/** What chatThread hands over for a question about a tool: a drawn card, keyed by the question's id. */
const card = (id = "q1") => h("section", { key: id, role: "group", "data-question": id }, "Allow?");
const numbered = (n: number, word = "line") => Array.from({ length: n }, (_, i) => `${word} ${i + 1}`).join("\n");

describe("chatTool: the row", () => {
  const WORDS: Record<Status, { word: string; shown: boolean; frame: string[]; not: string[] }> = {
    idle: { word: "Idle", shown: false, frame: ["border-line"], not: ["shadow-plate", "border-fail"] },
    queued: { word: "Queued", shown: true, frame: ["border-line"], not: ["shadow-plate", "border-fail"] },
    running: { word: "Running", shown: true, frame: ["border-line"], not: ["shadow-plate", "border-fail"] },
    blocked: { word: "Needs you", shown: true, frame: ["border-ink", "shadow-plate"], not: ["border-fail"] },
    failed: { word: "Failed", shown: true, frame: ["border-fail"], not: ["shadow-plate", "border-ink"] },
    done: { word: "Done", shown: false, frame: ["border-line"], not: ["shadow-plate", "border-fail"] },
  };

  it.each(STATUSES)("draws a %s tool with its glyph, its word and its frame", (status) => {
    const view = chatTool({ tool: tool({ status, reported: status }) });
    expect(view.attrs["data-status"]).toBe(status);
    expect(classes(view)).toEqual(expect.arrayContaining(["relative", "rounded-sm", "border", "bg-surface"]));
    expect(classes(view)).toEqual(expect.arrayContaining(WORDS[status].frame));
    for (const absent of WORDS[status].not) expect(classes(view)).not.toContain(absent);
    // shape and colour both say the status
    const glyph = all(view, (node) => node.tag === "svg" && node.attrs.viewBox === "0 0 12 12")[0].node;
    expect(glyph.children).toEqual(statusGlyph(status));
    expect(glyph.attrs["aria-hidden"]).toBe("true");
    expect(classes(glyph)).toContain(status === "idle" ? "text-ink-3" : TONE_TEXT[STATUS_META[status].tone]);
    // and a word does too: shown when it needs saying, otherwise there for screen readers
    const word = one(view, part("status"));
    expect(text(word)).toBe(WORDS[status].word);
    expect(classes(word).includes("sr-only")).toBe(!WORDS[status].shown);
    if (WORDS[status].shown) expect(classes(word)).toEqual(expect.arrayContaining(["label", "text-ink-2"]));
    // only a running tool moves, and by exactly one mark: the belt
    expect(moving(view)).toEqual(status === "running" ? ["animate-belt"] : []);
    expect(classes(one(view, part("title")))).toContain(status === "done" ? "text-ink-2" : "text-ink");
  });

  it("puts the belt of a running tool along the bottom edge, hidden from assistive technology", () => {
    const view = chatTool({ tool: tool({ status: "running", reported: "running" }) });
    const belt = one(view, (node) => classes(node).includes("animate-belt"));
    expect(belt.key).toBe("belt");
    expect(belt.attrs["aria-hidden"]).toBe("true");
    expect(classes(belt)).toEqual(expect.arrayContaining(["absolute", "inset-x-0", "bottom-0", "h-0.5"]));
    expect(view.children[view.children.length - 1]).toBe(belt);
    // no lamp halo beside it
    expect(toHtml(view)).not.toContain("animate-lamp");
  });

  it("lets a note replace the status word, visibly", () => {
    const stopped = chatTool({ tool: tool({ status: "idle", reported: "idle", note: "Stopped" }) });
    const word = one(stopped, part("status"));
    expect(text(word)).toBe("Stopped");
    expect(classes(word)).not.toContain("sr-only");
    expect(classes(word)).toContain("label");
    // the hollow glyph of an idle tool goes with it
    const glyph = all(stopped, tag("svg"))[0].node;
    expect(glyph.children).toEqual(statusGlyph("idle"));
    // a note wins over a word that would have been shown, too
    const failed = chatTool({ tool: tool({ status: "failed", reported: "failed", note: "Timed out" }) });
    expect(text(one(failed, part("status")))).toBe("Timed out");
    // an empty note is no note
    expect(text(one(chatTool({ tool: tool({ note: "" }) }), part("status")))).toBe("Done");
  });

  it.each(Object.entries(TOOL_ICON))("draws the %s kind with the %s icon", (kind, name) => {
    const view = chatTool({ tool: tool({ toolKind: kind }) });
    expect(all(view, iconPath(name))).toHaveLength(1);
    const svg = all(
      view,
      (node) => node.tag === "svg" && node.children.some((child) => iconPath(name)(child as VNode)),
    );
    expect(svg[0].node.attrs["aria-hidden"]).toBe("true");
    expect(classes(svg[0].node)).toContain("text-ink-3");
  });

  it("covers every kind the protocol names, each with its own icon, and none reuses the question mark", () => {
    expect(Object.keys(TOOL_ICON).sort()).toEqual(
      ["delete", "edit", "execute", "fetch", "move", "read", "search", "switch_mode", "think"].sort(),
    );
    expect(new Set(Object.values(TOOL_ICON)).size).toBe(Object.keys(TOOL_ICON).length);
    expect(Object.values(TOOL_ICON)).not.toContain("question");
    for (const name of Object.values(TOOL_ICON)) expect(ICONS[name], name).toBeTruthy();
    expect(TOOL_ICON).toMatchObject({ move: "folder", fetch: "external", think: "more" });
  });

  it.each(["other", "telepathy", "constructor", "toString", "__proto__", ""])(
    "leaves a gap instead of an icon for the kind %j",
    (kind) => {
      const view = chatTool({ tool: tool({ toolKind: kind }) });
      // only the status glyph is drawn
      expect(all(view, tag("svg"))).toHaveLength(1);
      const gap = all(view, (node) => node.key === "no-icon");
      expect(gap).toHaveLength(1);
      expect(classes(gap[0].node)).toEqual(expect.arrayContaining(["size-3", "shrink-0"]));
      expect(toHtml(view)).not.toContain("undefined");
    },
  );

  it("sets a command in the mono face and lets a long title wrap", () => {
    const run = chatTool({ tool: tool({ toolKind: "execute", title: "npm run check" }) });
    expect(classes(one(run, part("title")))).toContain("num");
    const read = one(chatTool({ tool: tool() }), part("title"));
    expect(classes(read)).not.toContain("num");
    expect(classes(read)).toContain("break-words");
    expect(classes(read)).not.toContain("truncate");
  });

  it("shows where a tool works beside the title, unless the title already names the file", () => {
    const view = chatTool({
      tool: tool({
        title: "Read the model",
        locations: [{ path: "/home/u/kitbash/src/core/chat/chat-model.ts", line: 120 }],
      }),
    });
    const where = one(view, part("detail"));
    expect(text(where)).toBe("…/chat/chat-model.ts:120");
    expect(classes(where)).toEqual(expect.arrayContaining(["num", "truncate", "text-ink-3", "hidden", "sm:block"]));
    const short = chatTool({ tool: tool({ title: "Read it", locations: [{ path: "src/a.ts" }] }) });
    expect(text(one(short, part("detail")))).toBe("src/a.ts");
    const named = chatTool({
      tool: tool({ title: "Read src/a.ts", locations: [{ path: "/repo/src/a.ts", line: 3 }] }),
    });
    expect(all(named, part("detail"))).toHaveLength(0);
    expect(all(chatTool({ tool: tool() }), part("detail"))).toHaveLength(0);
  });

  it("marks a dropped tool with the crossed edge and the words Not kept", () => {
    const view = chatTool({ tool: tool({ dropped: true }) });
    expect(all(view, (node) => classes(node).includes("tx-cross"))).toHaveLength(1);
    const word = one(view, part("status"));
    expect(text(word)).toBe("Not kept");
    expect(classes(word)).not.toContain("sr-only");
    expect(classes(one(view, part("title")))).toContain("text-ink-3");
    expect(all(chatTool({ tool: tool() }), (node) => classes(node).includes("tx-cross"))).toHaveLength(0);
  });

  it("draws a tool whose status is not one of the six as idle instead of throwing", () => {
    const view = chatTool({ tool: tool({ status: "exploded" as Status }) });
    expect(view.attrs["data-status"]).toBe("idle");
    expect(text(one(view, part("status")))).toBe("Idle");
  });

  it("carries the tool's id and takes a class", () => {
    const view = chatTool({ tool: tool({ id: "t77" }), class: "mt-4" });
    expect(view.attrs["data-tool"]).toBe("t77");
    expect(classes(view)).toContain("mt-4");
  });
});

describe("chatTool: the evidence", () => {
  it("is a plain row, with no disclosure, when there is nothing to open", () => {
    for (const nothing of [
      tool(),
      // what an agent sends before it knows the input
      tool({ input: {}, output: "" }),
      tool({ input: null, output: [] as unknown }),
      tool({ content: [{ type: "parts", parts: [] }] }),
      tool({ content: [{ type: "parts", parts: [{ type: "text", text: "" }] }] }),
    ]) {
      const view = chatTool({ tool: nothing });
      expect(all(view, tag("details"))).toHaveLength(0);
      expect(all(view, tag("summary"))).toHaveLength(0);
      expect(all(view, part("body"))).toHaveLength(0);
      expect(text(one(view, part("title")))).toBe("Read src/a.ts");
      // a gap stands where the chevron would, so glyphs line up down a run of tools
      const row = all(view, (node) => node.key === "row")[0].node;
      expect(classes(row.children[0] as VNode)).toEqual(expect.arrayContaining(["size-3", "shrink-0"]));
    }
  });

  it("makes the row the summary of a details once there is evidence, closed unless asked", () => {
    const view = chatTool({ tool: tool({ input: { file_path: "src/a.ts" } }) });
    const details = all(view, tag("details"))[0];
    expect(details.ancestors).toEqual([view]);
    expect("open" in details.node.attrs).toBe(false);
    const summary = all(view, tag("summary"))[0].node;
    expect(text(one(summary, part("title")))).toBe("Read src/a.ts");
    expect(all(summary, part("status"))).toHaveLength(1);
    // the chevron comes first in the summary
    expect(all(summary, iconPath("chevron-right"))).toHaveLength(1);
    const body = all(view, part("body"))[0].node;
    expect(classes(details.node)).toEqual(
      expect.arrayContaining(["[&>[data-part=body]]:border-t", "[&>[data-part=body]]:border-line"]),
    );
    expect(body.children.length).toBeGreaterThan(0);
  });

  it("draws a diff for an edit", () => {
    const view = chatTool({
      tool: tool({
        toolKind: "edit",
        content: [{ type: "diff", path: "src/a.ts", oldText: "one\ntwo\nthree\n", newText: "one\n2\nthree\n" }],
      }),
    });
    const body = all(view, part("body"))[0].node;
    expect(text(one(body, part("path")))).toBe("src/a.ts");
    expect(all(body, (node) => node.attrs["data-kind"] === "add")).toHaveLength(1);
    expect(all(body, (node) => node.attrs["data-kind"] === "remove")).toHaveLength(1);
    expect(text(one(body, part("stat")))).toContain("1 added, 1 removed");
    expect(all(body, part("more"))).toHaveLength(0);
    // a new file: every line is an addition
    const created = chatTool({
      tool: tool({ content: [{ type: "diff", path: "b.ts", oldText: null, newText: "a\nb\n" }] }),
    });
    expect(all(created, (node) => node.attrs["data-kind"] === "add")).toHaveLength(2);
  });

  it("reads a tool's text as Markdown and never as markup", () => {
    const view = chatTool({
      tool: tool({
        content: [
          { type: "parts", parts: [{ type: "text", text: "Found **3** matches\n\n<script>alert(1)</script>" }] },
        ],
      }),
      level: 5,
    });
    const body = all(view, part("body"))[0].node;
    expect(text(one(body, tag("strong")))).toBe("3");
    const dom = mount(view);
    expect(dom.querySelector("script")).toBeNull();
    expect(dom.textContent).toContain("<script>alert(1)</script>");
    const headed = chatTool({
      tool: tool({ content: [{ type: "parts", parts: [{ type: "text", text: "# Result" }] }] }),
      level: 5,
    });
    expect(one(headed, (node) => node.attrs.role === "heading").attrs["aria-level"]).toBe(5);
  });

  it("draws the other parts a tool can return", () => {
    const view = chatTool({
      tool: tool({
        content: [
          {
            type: "parts",
            parts: [
              { type: "other", label: "Terminal output" },
              { type: "image", src: "data:image/png;base64,AAAA", alt: "Screenshot" },
              { type: "link", href: "javascript:alert(1)", label: "report" },
            ],
          },
        ],
      }),
    });
    const body = all(view, part("body"))[0].node;
    expect(text(body)).toContain("Terminal output");
    expect(one(body, tag("img")).attrs.alt).toBe("Screenshot");
    expect(all(body, tag("a"))).toHaveLength(0);
  });

  it("shows text output in a code well when it is all there is", () => {
    const view = chatTool({ tool: tool({ toolKind: "execute", output: "error TS2322\nFound 1 error" }) });
    const body = all(view, part("body"))[0].node;
    const well = one(body, tag("pre"));
    expect(text(well)).toBe("error TS2322\nFound 1 error");
    expect(text(one(body, part("title")))).toBe("Output");
    // shown directly, not behind a second disclosure
    expect(all(body, tag("details"))).toHaveLength(0);
    expect(all(body, (node) => "data-copy" in node.attrs)).toHaveLength(1);
  });

  it("keeps raw output behind its own closed disclosure when there is content, or when it is not text", () => {
    const beside = chatTool({
      tool: tool({ content: [{ type: "parts", parts: [{ type: "text", text: "3 matches" }] }], output: "3 matches\n" }),
    });
    const inner = all(all(beside, part("body"))[0].node, tag("details"));
    expect(inner).toHaveLength(1);
    expect("open" in inner[0].node.attrs).toBe(false);
    expect(text(one(inner[0].node, tag("summary")))).toBe("Raw output");
    const data = chatTool({ tool: tool({ output: { exitCode: 0, lines: ["a"] } }) });
    const raw = all(all(data, part("body"))[0].node, tag("details"))[0].node;
    expect(text(one(raw, tag("summary")))).toBe("Raw output");
    expect(text(one(raw, tag("pre")))).toBe('{\n  "exitCode": 0,\n  "lines": [\n    "a"\n  ]\n}');
  });

  it("lists every location with its line", () => {
    const view = chatTool({
      tool: tool({
        title: "Search",
        toolKind: "search",
        locations: [{ path: "src/a.ts", line: 12 }, { path: "src/b.ts" }, { path: "src/c.ts", line: Number.NaN }],
      }),
    });
    const list = one(view, part("locations"));
    expect(list.tag).toBe("ul");
    expect(list.children.map(text)).toEqual(["src/a.ts:12", "src/b.ts", "src/c.ts"]);
    expect(toHtml(view)).not.toContain("NaN");
    // nothing else is in the detail
    const body = all(view, part("body"))[0].node;
    expect(body.children).toEqual([list]);
  });

  it("offers the raw input, collapsed, as indented JSON", () => {
    const view = chatTool({ tool: tool({ input: { file_path: "src/a.ts", limit: 20 } }) });
    const body = all(view, part("body"))[0].node;
    expect(body.children).toHaveLength(1);
    const input = body.children[0] as VNode;
    expect(input.tag).toBe("details");
    expect("open" in input.attrs).toBe(false);
    expect(text(one(input, tag("summary")))).toBe("Input");
    expect(text(one(input, tag("pre")))).toBe('{\n  "file_path": "src/a.ts",\n  "limit": 20\n}');
    // a string is shown as it is
    const command = chatTool({ tool: tool({ input: "ls -la" }) });
    expect(text(one(command, tag("pre")))).toBe("ls -la");
  });

  it("writes out input that JSON cannot", () => {
    const loop: Record<string, unknown> = { name: "loop" };
    loop.self = loop;
    expect(() => chatTool({ tool: tool({ input: loop }) })).not.toThrow();
    expect(() => chatTool({ tool: tool({ input: { big: 10n } }) })).not.toThrow();
    expect(text(one(chatTool({ tool: tool({ input: 42 }) }), tag("pre")))).toBe("42");
  });

  it("keeps the reading order: content, output, locations, input, then what is nested", () => {
    const view = chatTool(
      {
        tool: tool({
          title: "Edit",
          content: [
            { type: "parts", parts: [{ type: "text", text: "Changing one line." }] },
            { type: "diff", path: "src/a.ts", oldText: "a\n", newText: "b\n" },
          ],
          output: { ok: true },
          locations: [{ path: "src/a.ts" }],
          input: { file_path: "src/a.ts" },
        }),
      },
      { children: [h("div", { key: "m5" }, "nested message")] },
    );
    const body = all(view, part("body"))[0].node;
    expect(body.children.map((child) => (child as VNode).key)).toEqual([
      "content:0:0:text",
      "content:1",
      "output",
      "locations",
      "input",
      "children",
    ]);
    expect(new Set(body.children.map((child) => (child as VNode).key)).size).toBe(body.children.length);
  });

  it("survives a tool that lost its fields", () => {
    const broken = { kind: "tool", id: "t0", toolCallId: "x", status: "done", reported: "done" } as unknown as ChatTool;
    expect(() => chatTool({ tool: broken })).not.toThrow();
    const odd = tool({ content: [null, { type: "hologram" }, { type: "parts" }] as unknown as ChatTool["content"] });
    expect(all(chatTool({ tool: odd }), tag("details"))).toHaveLength(0);
    const holes = tool({
      content: [{ type: "parts", parts: [null] }] as unknown as ChatTool["content"],
      locations: [null] as unknown as ChatTool["locations"],
    });
    expect(all(chatTool({ tool: holes }), tag("details"))).toHaveLength(0);
  });
});

describe("chatTool: nested items and questions", () => {
  it("puts nested items last in the detail, behind a hairline, in the order given", () => {
    const first = chatMessage({ message: message("Looking.", { id: "m5", parentId: "t1" }) });
    const second = chatTool({ tool: tool({ id: "t9", parentId: "t1", input: { a: 1 } }), nested: true });
    const view = chatTool(
      { tool: tool({ toolKind: "think", input: { prompt: "Audit" } }) },
      { children: [first, [second, null, false]] },
    );
    const body = all(view, part("body"))[0].node;
    const nested = body.children[body.children.length - 1] as VNode;
    expect(nested.attrs["data-part"]).toBe("children");
    expect(classes(nested)).toEqual(expect.arrayContaining(["border-l", "border-line", "pl-3"]));
    expect(nested.children).toEqual([first, second]);
    // inside the part that opens
    expect(all(view, part("children"))[0].ancestors.map((node) => node.tag)).toContain("details");
  });

  it("gives a tool with nothing but nested items a detail to hold them", () => {
    const view = chatTool({ tool: tool() }, { children: [h("div", null, "inside")] });
    expect(all(view, tag("details"))).toHaveLength(1);
    expect(text(all(view, part("children"))[0].node)).toBe("inside");
    expect(all(chatTool({ tool: tool() }, { children: [null, false, []] }), tag("details"))).toHaveLength(0);
  });

  it("draws a nested tool without a frame of its own", () => {
    const view = chatTool({ tool: tool({ status: "failed", reported: "failed", output: "boom" }), nested: true });
    for (const framed of ["border", "bg-surface", "rounded-sm", "border-fail", "shadow-plate"])
      expect(classes(view)).not.toContain(framed);
    // the glyph and the word still say it failed
    expect(text(one(view, part("status")))).toBe("Failed");
    expect(classes(view)).toContain("relative");
    const blocked = chatTool({ tool: tool({ status: "blocked", reported: "running" }), nested: true });
    expect(classes(blocked)).not.toContain("shadow-plate");
  });

  it("draws questions after the detail and never inside a details", () => {
    const view = chatTool(
      {
        tool: tool({
          status: "blocked",
          reported: "queued",
          toolKind: "edit",
          content: [{ type: "diff", path: "src/a.ts", oldText: "a\n", newText: "b\n" }],
        }),
      },
      { questions: [card("q1"), card("q2")], children: [h("div", null, "nested")] },
    );
    const found = all(view, (node) => "data-question" in node.attrs);
    expect(found.map((entry) => entry.node.key)).toEqual(["q1", "q2"]);
    for (const entry of found) expect(entry.ancestors.map((node) => node.tag)).not.toContain("details");
    // evidence first, then the decision
    const order = view.children.map((child) => (child as VNode).key);
    expect(order).toEqual(["detail", "questions"]);
    expect((view.children[0] as VNode).tag).toBe("details");
    // and in the browser's own tree
    const dom = mount(view);
    for (const el of dom.querySelectorAll("[data-question]")) expect(el.closest("details")).toBeNull();
    expect(dom.querySelectorAll("[data-question]")).toHaveLength(2);
  });

  it("draws a question on a tool that has no evidence at all", () => {
    const view = chatTool({ tool: tool({ status: "blocked", reported: "queued" }) }, { questions: [card()] });
    expect(all(view, tag("details"))).toHaveLength(0);
    expect(all(view, (node) => "data-question" in node.attrs)).toHaveLength(1);
  });

  describe("asks the detail open exactly when the tool needs the reader", () => {
    const withInput = (more: Partial<ChatTool> = {}) => tool({ input: { a: 1 }, ...more });
    const openOf = (view: VNode) => "open" in all(view, tag("details"))[0].node.attrs;

    it.each(STATUSES)("%s", (status) => {
      const view = chatTool({ tool: withInput({ status, reported: status }) });
      expect(openOf(view)).toBe(status === "blocked" || status === "failed");
    });

    it("a question about it, open or answered", () => {
      // answered: the tool is running again, and the detail the reader was looking at must not lose its request
      expect(
        openOf(chatTool({ tool: withInput({ status: "running", reported: "running" }) }, { questions: [card()] })),
      ).toBe(true);
      expect(openOf(chatTool({ tool: withInput() }, { questions: [card()] }))).toBe(true);
      expect(openOf(chatTool({ tool: withInput() }, { questions: [] }))).toBe(false);
      expect(openOf(chatTool({ tool: withInput() }, { questions: [null, false] }))).toBe(false);
    });

    it("something inside it that needs attention", () => {
      expect(openOf(chatTool({ tool: withInput() }, { open: true }))).toBe(true);
      expect(openOf(chatTool({ tool: withInput() }, { open: false }))).toBe(false);
      expect(openOf(chatTool({ tool: withInput() }, {}))).toBe(false);
    });

    it("never the raw input or output, which stay closed", () => {
      const view = chatTool({ tool: withInput({ status: "failed", reported: "failed", output: { code: 1 } }) });
      const [outer, ...inner] = all(view, tag("details"));
      expect("open" in outer.node.attrs).toBe(true);
      expect(inner).toHaveLength(2);
      for (const entry of inner) expect("open" in entry.node.attrs).toBe(false);
    });
  });
});

describe("toolNeedsAttention", () => {
  const parent = tool({ id: "t1", status: "running", reported: "running" });
  const child = tool({ id: "t2", parentId: "t1", status: "running", reported: "running" });
  const grandchild = tool({ id: "t3", parentId: "t2" });
  const other = tool({ id: "t4" });

  it("is true for a blocked or failed tool and for every tool around it", () => {
    for (const status of ["blocked", "failed"] as const) {
      const items: ChatItem[] = [parent, child, { ...grandchild, status }, other];
      expect(toolNeedsAttention(parent, items)).toBe(true);
      expect(toolNeedsAttention(child, items)).toBe(true);
      expect(toolNeedsAttention(items[2] as ChatTool, items)).toBe(true);
      expect(toolNeedsAttention(other, items)).toBe(false);
    }
    for (const status of ["idle", "queued", "running", "done"] as const) {
      const items: ChatItem[] = [parent, child, { ...grandchild, status }, other];
      expect(toolNeedsAttention(parent, items)).toBe(false);
    }
  });

  it("is true for a tool with a question about it or about something inside it, open or answered", () => {
    const open: ChatItem[] = [parent, child, grandchild, other, question({ toolId: "t3" })];
    expect([parent, child, grandchild, other].map((item) => toolNeedsAttention(item, open))).toEqual([
      true,
      true,
      true,
      false,
    ]);
    const answered: ChatItem[] = [parent, child, question({ toolId: "t2", status: "done", outcome: "answered" })];
    expect(toolNeedsAttention(parent, answered)).toBe(true);
    expect(toolNeedsAttention(child, answered)).toBe(true);
    // a question about no tool, or about one that is not in the list, opens nothing
    const loose: ChatItem[] = [parent, child, question(), question({ id: "q2", toolId: "t99" })];
    expect(toolNeedsAttention(parent, loose)).toBe(false);
    expect(toolNeedsAttention(child, loose)).toBe(false);
    expect(toolNeedsAttention(tool({ id: "t99" }), loose)).toBe(false);
  });

  it("does not hang on parents that loop, and answers for a tool that is not in the list", () => {
    const a = tool({ id: "ta", parentId: "tb", status: "failed", reported: "failed" });
    const b = tool({ id: "tb", parentId: "ta" });
    const items: ChatItem[] = [a, b];
    expect(toolNeedsAttention(a, items)).toBe(true);
    expect(toolNeedsAttention(b, items)).toBe(true);
    expect(toolNeedsAttention(other, items)).toBe(false);
    expect(toolNeedsAttention(other, [])).toBe(false);
  });

  it("reads a new list afresh", () => {
    const before: ChatItem[] = [parent, child];
    expect(toolNeedsAttention(parent, before)).toBe(false);
    expect(toolNeedsAttention(parent, before)).toBe(false);
    const after: ChatItem[] = [parent, { ...child, status: "failed" }];
    expect(toolNeedsAttention(parent, after)).toBe(true);
    expect(toolNeedsAttention(parent, before)).toBe(false);
  });
});

/* ── limits in the views ── */

describe("limits", () => {
  it("draws at most 400 rows of a 10,000-line rewrite, and all of them once expanded", () => {
    const rewrite = tool({
      id: "t50",
      toolKind: "edit",
      content: [{ type: "diff", path: "big.txt", oldText: numbered(10_000, "old"), newText: numbered(10_000, "new") }],
    });
    const view = chatTool({ tool: rewrite });
    expect(all(view, (node) => "data-kind" in node.attrs)).toHaveLength(CHAT_LIMITS.diffRows);
    expect(count(view)).toBeLessThan(3000);
    const more = one(view, part("more"));
    expect(text(more)).toContain("19,600 more lines");
    // the header would count only the rows shown, so it is hidden and the row gives the whole
    expect(text(more)).toContain("+10,000 −10,000 in all");
    expect(classes(all(view, part("stat"))[0].ancestors.at(-2)!)).toContain("[&_[data-part=stat]]:hidden");
    expect(one(more, tag("button")).attrs["data-expand"]).toBe("t50");
    // the row follows the diff it belongs to
    const body = all(view, part("body"))[0].node;
    expect(body.children.map((child) => (child as VNode).key)).toEqual(["content:0", "content:0:more"]);

    const whole = chatTool({ tool: rewrite, expanded: true });
    expect(all(whole, (node) => "data-kind" in node.attrs)).toHaveLength(20_000);
    expect(all(whole, part("more"))).toHaveLength(0);
    expect(text(one(whole, part("stat")))).toContain("10000 added, 10000 removed");
  });

  it("leaves a diff of exactly 400 rows alone", () => {
    const view = chatTool({
      tool: tool({
        content: [{ type: "diff", path: "a.txt", oldText: null, newText: numbered(CHAT_LIMITS.diffRows) }],
      }),
    });
    expect(all(view, (node) => "data-kind" in node.attrs)).toHaveLength(400);
    expect(all(view, part("more"))).toHaveLength(0);
    const over = chatTool({
      tool: tool({ content: [{ type: "diff", path: "a.txt", oldText: null, newText: numbered(401) }] }),
    });
    expect(all(over, (node) => "data-kind" in node.attrs)).toHaveLength(400);
    expect(text(one(over, part("more")))).toContain("1 more line");
  });

  it("cuts inside a hunk, which then says what it still covers, and keeps the hunks before it whole", () => {
    // 60 changes far apart: the first touches two lines (a hunk of 10 rows), the others one (8 rows each)
    const lines = Array.from({ length: 3000 }, (_, i) => `row ${i}`);
    const changed = lines.map((line, i) => (i % 50 === 25 || i === 26 ? `${line} changed` : line));
    const view = chatTool({
      tool: tool({
        content: [{ type: "diff", path: "a.txt", oldText: lines.join("\n"), newText: changed.join("\n") }],
      }),
    });
    expect(all(view, (node) => "data-kind" in node.attrs)).toHaveLength(400);
    const ranges = all(view, part("range")).map((entry) => text(entry.node));
    expect(ranges[0]).toBe("@@ −23,8 +23,8 @@");
    expect(ranges[1]).toBe("@@ −73,7 +73,7 @@");
    // 10 + 48 × 8 = 394 rows are whole hunks; the 50th gives its first six: three unchanged, the change, one unchanged
    expect(ranges).toHaveLength(50);
    expect(ranges[49]).toBe("@@ −2473,5 +2473,5 @@");
    expect(text(one(view, part("more")))).toContain("82 more lines");
    expect(text(one(view, part("more")))).toContain("+61 −61 in all");
  });

  it("draws the last 200 lines of a 2 MB output with a bounded tree, quickly", () => {
    const line = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcde\n";
    const big = line.repeat((2 * 1024 * 1024) / line.length);
    expect(big.length).toBe(2 * 1024 * 1024);
    const running = tool({ id: "t60", toolKind: "execute", status: "running", reported: "running", output: big });
    const started = performance.now();
    const view = chatTool({ tool: running });
    expect(performance.now() - started).toBeLessThan(500);
    expect(count(view)).toBeLessThan(80);
    const shown = text(one(view, tag("pre")));
    expect(shown.split("\n")).toHaveLength(CHAT_LIMITS.lines);
    expect(toHtml(view).length).toBeLessThan(40_000);
    const more = one(view, part("more"));
    expect(text(more)).toContain("32,568 earlier lines");
    expect(one(more, tag("button")).attrs["data-expand"]).toBe("t60");
    // what was left out came before: the row stands above the well
    const body = all(view, part("body"))[0].node;
    expect(body.children.map((child) => (child as VNode).key)).toEqual(["output:more", "output"]);
    expect(all(view, (node) => "data-copy" in node.attrs)).toHaveLength(0);

    const whole = chatTool({ tool: running, expanded: true });
    expect(text(one(whole, tag("pre")))).toBe(big);
    expect(all(whole, part("more"))).toHaveLength(0);
    expect(all(whole, (node) => "data-copy" in node.attrs)).toHaveLength(1);
  });

  it("shows a tool's text past 32 KB as written, not as Markdown, without its fence", () => {
    const inner = numbered(5000, "**bold** line");
    const fenced = "```text\n" + inner + "\n```\n";
    expect(fenced.length).toBeGreaterThan(CHAT_LIMITS.markdownBytes);
    const view = chatTool({ tool: tool({ content: [{ type: "parts", parts: [{ type: "text", text: fenced }] }] }) });
    expect(all(view, tag("strong"))).toHaveLength(0);
    expect(all(view, part("prose"))).toHaveLength(0);
    const shown = text(one(view, tag("pre")));
    expect(shown.split("\n")).toHaveLength(CHAT_LIMITS.lines);
    expect(shown.endsWith("**bold** line 5000")).toBe(true);
    expect(shown).not.toContain("```");
    expect(text(one(view, part("more")))).toContain("4,800 earlier lines");
    expect(count(view)).toBeLessThan(80);
    // unfenced text of the same size is shown as it is
    const plain = chatTool({ tool: tool({ content: [{ type: "parts", parts: [{ type: "text", text: inner }] }] }) });
    expect(text(one(plain, tag("pre"))).endsWith("**bold** line 5000")).toBe(true);
    // a fence that opens and never closes is part of the text
    const open = chatTool({
      tool: tool({ content: [{ type: "parts", parts: [{ type: "text", text: "```\n" + inner }] }] }),
      expanded: true,
    });
    expect(text(one(open, tag("pre"))).startsWith("```\n")).toBe(true);
    // at the limit it is still Markdown
    const small = "**b** ".repeat(Math.floor(CHAT_LIMITS.markdownBytes / 6));
    const prose = chatTool({ tool: tool({ content: [{ type: "parts", parts: [{ type: "text", text: small }] }] }) });
    expect(all(prose, part("prose"))).toHaveLength(1);
  });

  it("writes raw input out to at most 16 KB", () => {
    const input = { blob: "x".repeat(200_000), list: Array.from({ length: 5000 }, (_, i) => i) };
    const view = chatTool({ tool: tool({ id: "t70", input }) });
    const shown = text(one(view, tag("pre")));
    expect(shown.length).toBeLessThanOrEqual(CHAT_LIMITS.rawBytes);
    expect(shown.startsWith('{\n  "blob": "xxx')).toBe(true);
    expect(one(one(view, part("more")), tag("button")).attrs["data-expand"]).toBe("t70");
    const whole = chatTool({ tool: tool({ id: "t70", input }), expanded: true });
    expect(text(one(whole, tag("pre")))).toBe(JSON.stringify(input, null, 2));
  });

  it("lists at most 50 locations", () => {
    const locations = Array.from({ length: 500 }, (_, i) => ({ path: `src/file-${i}.ts` }));
    const view = chatTool({ tool: tool({ id: "t80", title: "Search", locations }) });
    expect(one(view, part("locations")).children).toHaveLength(CHAT_LIMITS.locations);
    expect(text(one(view, part("more")))).toContain("450 more locations");
    const whole = chatTool({ tool: tool({ id: "t80", title: "Search", locations }), expanded: true });
    expect(one(whole, part("locations")).children).toHaveLength(500);
    expect(all(whole, part("more"))).toHaveLength(0);
  });

  it("states its limits as the design gives them", () => {
    expect(CHAT_LIMITS).toEqual({
      diffRows: 400,
      lines: 200,
      bytes: 64 * 1024,
      markdownBytes: 32 * 1024,
      rawBytes: 16 * 1024,
      locations: 50,
    });
  });
});

/* ── plan ── */

describe("chatPlan", () => {
  const entries: ChatPlanEntry[] = [
    { title: "Read the reducer", status: "done" },
    { title: "Rename the helper", status: "done" },
    { title: "Update the call sites", status: "running", priority: "high" },
    { title: "Run the checks", status: "queued", priority: "medium" },
    { title: "Summarise", status: "queued", priority: "low" },
  ];

  it("returns null for an empty plan", () => {
    expect(chatPlan({ entries: [] })).toBeNull();
    expect(chatPlan({ entries: undefined as unknown as ChatPlanEntry[] })).toBeNull();
  });

  it("is a closed strip: Plan, the current entry with its glyph, and how far it has come", () => {
    const view = chatPlan({ entries, class: "border-t" })!;
    expect(view.tag).toBe("details");
    expect("open" in view.attrs).toBe(false);
    expect(classes(view)).toContain("border-t");
    const summary = one(view, tag("summary"));
    expect(text(one(summary, part("label")))).toBe("Plan");
    expect(classes(one(summary, part("label")))).toEqual(expect.arrayContaining(["label", "text-ink-3"]));
    const current = one(summary, part("current"));
    expect(text(current)).toBe("Running: Update the call sites");
    expect(classes(current)).toEqual(expect.arrayContaining(["truncate", "text-sm", "text-ink"]));
    const value = one(summary, part("value"));
    expect(classes(value)).toEqual(expect.arrayContaining(["num", "text-xs", "text-ink-2"]));
    expect(value.children.map(text)).toEqual(["2 / 5", "2 of 5 done"]);
    expect((value.children[0] as VNode).attrs["aria-hidden"]).toBe("true");
    expect(classes(value.children[1] as VNode)).toContain("sr-only");
    // the glyph in the row is the current entry's
    const glyphs = all(
      summary,
      (node) => node.tag === "svg" && node.children.length > 0 && !iconPath("chevron-right")(node.children[0] as VNode),
    );
    expect(glyphs).toHaveLength(1);
    expect(glyphs[0].node.children).toEqual(statusGlyph("running"));
    expect(classes(glyphs[0].node)).toContain("text-signal");
  });

  it("lists every entry in order, marks the running one as the current step and strikes nothing", () => {
    const view = chatPlan({ entries })!;
    const list = one(view, tag("ol"));
    expect(classes(list)).toEqual(expect.arrayContaining(["max-h-48", "overflow-y-auto"]));
    // it scrolls, so the keyboard can reach it, and it has a name
    expect(list.attrs).toMatchObject({ tabindex: 0, "aria-label": "Plan" });
    const rows = list.children as VNode[];
    expect(rows.map((row) => row.tag)).toEqual(["li", "li", "li", "li", "li"]);
    expect(rows.map((row) => text(one(row, part("title"))))).toEqual([
      "Done: Read the reducer",
      "Done: Rename the helper",
      "Running: Update the call sites",
      "Queued: Run the checks",
      "Queued: Summarise",
    ]);
    expect(rows.map((row) => row.attrs["aria-current"])).toEqual([undefined, undefined, "step", undefined, undefined]);
    expect(classes(one(rows[0], part("title")))).toContain("text-ink-3");
    expect(classes(one(rows[2], part("title")))).toEqual(expect.arrayContaining(["font-medium", "text-ink"]));
    expect(classes(one(rows[3], part("title")))).toContain("text-ink-2");
    rows.forEach((row, i) => expect(one(row, tag("svg")).children).toEqual(statusGlyph(entries[i].status)));
    expect(toHtml(view)).not.toMatch(/line-through|<del|<s>/);
    // only a high priority is spelled out
    expect(rows.map((row) => all(row, part("priority")).map((entry) => text(entry.node)))).toEqual([
      [],
      [],
      ["High"],
      [],
      [],
    ]);
  });

  it("does not move: a plan is a read-out, the work is shown where it happens", () => {
    expect(moving(chatPlan({ entries })!)).toEqual([]);
  });

  it("picks the entry to show: the one running, else the next unfinished, else none", () => {
    expect(planProgress(entries)).toEqual({ done: 2, total: 5, current: entries[2] });
    const waiting: ChatPlanEntry[] = [
      { title: "One", status: "done" },
      { title: "Two", status: "idle" },
      { title: "Three", status: "queued" },
    ];
    expect(planProgress(waiting)).toEqual({ done: 1, total: 3, current: waiting[1] });
    const view = chatPlan({ entries: waiting })!;
    expect(text(one(view, part("current")))).toBe("Idle: Two");
    expect(text(one(view, part("value")))).toContain("1 / 3");
    expect(classes(one(one(view, tag("ol")).children[1] as VNode, part("title")))).toContain("text-ink-3");
    // an entry the agent skipped does not hide the one that is running after it
    const skipped: ChatPlanEntry[] = [
      { title: "One", status: "queued" },
      { title: "Two", status: "running" },
    ];
    expect(planProgress(skipped).current).toBe(skipped[1]);
    expect(text(one(chatPlan({ entries: skipped })!, part("current")))).toBe("Running: Two");
    const finished: ChatPlanEntry[] = [
      { title: "One", status: "done" },
      { title: "Two", status: "done" },
    ];
    expect(planProgress(finished)).toEqual({ done: 2, total: 2, current: null });
    const done = chatPlan({ entries: finished })!;
    expect(text(one(done, part("current")))).toBe("Done: All steps done");
    expect(text(one(done, part("value")))).toContain("2 / 2");
    expect(all(done, (node) => node.attrs["aria-current"] !== undefined)).toHaveLength(0);
    expect(planProgress([])).toEqual({ done: 0, total: 0, current: null });
  });

  it("shows an entry's title as text and survives a status it does not know", () => {
    const odd = chatPlan({
      entries: [{ title: "<b>bold</b> **stars**", status: "melting" as Status }],
    })!;
    expect(mount(odd).querySelector("b")).toBeNull();
    expect(text(one(one(odd, tag("ol")), part("title")))).toBe("Idle: <b>bold</b> **stars**");
  });
});

/* ── across the parts ── */

describe("transcript parts together", () => {
  // one busy moment of a turn: the reader asked, the agent thought, two tools run (one inside the other), one waits on
  // the reader, one failed, and the answer is arriving
  const busy = (): VNode[] => {
    const inner = chatTool({ tool: tool({ status: "running", reported: "running", parentId: "t1" }), nested: true });
    return [
      chatMessage({ message: message("Rename the helper, please.", { from: "user", id: "m1" }) }),
      chatThought({ thought: thought({ text: "Check the call sites." }) }),
      chatTool(
        {
          tool: tool({
            id: "t1",
            toolKind: "think",
            status: "running",
            reported: "running",
            input: { prompt: "Audit" },
          }),
        },
        { children: [chatMessage({ message: message("Looking.", { id: "m2", parentId: "t1" }) }), inner] },
      ),
      chatTool(
        {
          tool: tool({
            toolKind: "edit",
            status: "blocked",
            reported: "queued",
            content: [{ type: "diff", path: "src/a.ts", oldText: "a\n", newText: "b\n" }],
          }),
        },
        { questions: [card()] },
      ),
      chatTool({ tool: tool({ toolKind: "execute", status: "failed", reported: "failed", output: "boom" }) }),
      chatTool({ tool: tool({ toolKind: "search", status: "queued", reported: "queued" }) }),
      chatTool({ tool: tool({ toolKind: "read" }) }),
      chatMessage({ message: message("# Summary\n\nI renamed it in **three** places", { id: "m3", live: true }) }),
      chatPlan({
        entries: [
          { title: "Rename", status: "running" },
          { title: "Check", status: "queued" },
        ],
      })!,
    ];
  };

  it("keeps to the motion budget: one cursor, one belt per running tool, nothing else", () => {
    const marks = busy().flatMap(moving).sort();
    expect(marks).toEqual(["animate-belt", "animate-belt", "animate-blink"]);
    // nothing enters by itself: the thread decides which rows are new
    expect(busy().map(toHtml).join("")).not.toMatch(/animate-(enter|lamp|stamp|draw|grow)/);
  });

  it("keeps to one cursor when it is a thought that is live", () => {
    const marks = [
      chatMessage({ message: message("Rename it.", { from: "user" }) }),
      chatThought({ thought: thought({ live: true }) }),
      chatMessage({ message: message("Earlier answer.") }),
    ].flatMap(moving);
    expect(marks).toEqual(["animate-blink"]);
  });

  it("never hard-codes a heading element", () => {
    const html = busy().map(toHtml).join("");
    expect(html).not.toMatch(/<h[1-6][\s>]/);
    for (const view of busy()) expect(all(view, (node) => /^h[1-6]$/.test(node.tag))).toHaveLength(0);
    // the heading the agent wrote is a paragraph with a role and a level
    expect(html).toContain('role="heading"');
  });

  it("carries the data-part hooks a consumer restyles", () => {
    const user = chatMessage({ message: message("Hi", { from: "user", dropped: true }) });
    for (const name of ["label", "body", "detail"]) expect(all(user, part(name)), `message ${name}`).toHaveLength(1);
    const thinking = chatThought({ thought: thought() });
    for (const name of ["label", "body"]) expect(all(thinking, part(name)), `thought ${name}`).toHaveLength(1);
    const block = chatTool({
      tool: tool({ title: "Read the model", locations: [{ path: "src/core/chat/chat-model.ts" }] }),
    });
    for (const name of ["title", "detail", "status", "body"])
      expect(all(block, part(name)), `tool ${name}`).toHaveLength(1);
    const plan = chatPlan({ entries: [{ title: "Rename", status: "running" }] })!;
    for (const name of ["label", "value", "title"]) expect(all(plan, part(name)), `plan ${name}`).toHaveLength(1);
  });

  it("uses colours only through tokens and writes no inline colour", () => {
    const html = busy().map(toHtml).join("");
    expect(html).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
    expect(html).not.toMatch(/rounded-full|blur|bg-gradient/);
  });

  it("gives every element that appears conditionally a key, unique among its siblings", () => {
    for (const view of busy())
      walk(view, ({ node }) => {
        const keys = node.children.flatMap((child) =>
          typeof child === "string" || child.key === undefined ? [] : [child.key],
        );
        expect(new Set(keys).size, `siblings under <${node.tag}>: ${keys.join(", ")}`).toBe(keys.length);
      });
    // the same tool drawn again in another state keeps the keys of what stays
    const before = chatTool({ tool: tool({ id: "t5", status: "running", reported: "running", input: { a: 1 } }) });
    const after = chatTool({ tool: tool({ id: "t5", input: { a: 1 } }) });
    expect(before.children.map((child) => (child as VNode).key)).toEqual(["detail", "belt"]);
    expect(after.children.map((child) => (child as VNode).key)).toEqual(["detail"]);
  });
});

/* ── what an agent, a tool or a stored transcript can send ── */

/** Everything in a tree that a renderer cannot take: a child that is not text or a node, an attribute that is not text. */
function unfit(node: VChild, path = "root"): string[] {
  if (typeof node === "string") return [];
  if (node === null || typeof node !== "object" || typeof node.tag !== "string" || !Array.isArray(node.children))
    return [`${path}: not a node`];
  const out: string[] = [];
  for (const [name, value] of Object.entries(node.attrs))
    if (typeof value !== "string" && !(typeof value === "number" && Number.isFinite(value)))
      out.push(`${path}@${name}: ${typeof value}`);
  node.children.forEach((child, i) => out.push(...unfit(child, `${path}/${node.tag}[${i}]`)));
  return out;
}

describe("names are never empty", () => {
  it("names a link by its address when it has no label, and by a word when it has neither", () => {
    const link = one(
      chatPart({ part: { type: "link", href: "https://example.com/a", label: "  " }, id: "m1" }),
      tag("a"),
    );
    expect(text(link)).toBe("https://example.com/a");
    const nothing = chatPart({ part: { type: "link", href: "", label: "" }, id: "m1" });
    expect(all(nothing, tag("a"))).toHaveLength(0);
    expect(text(nothing)).toBe("Link");
  });

  it("names a file without a name, in its row and on its code", () => {
    expect(text(chatPart({ part: { type: "file", name: "" }, id: "m1" }))).toBe("File");
    const opened = chatPart({ part: { type: "file", name: "", text: "abc" }, id: "m1" });
    expect(text(one(opened, tag("summary")))).toBe("File");
    expect(one(opened, tag("pre")).attrs["aria-label"]).toBe("File");
  });

  it("puts a word on the badge of something it cannot show even when none came", () => {
    expect(text(chatPart({ part: { type: "other", label: "" }, id: "m1" }))).toBe("Unsupported content");
  });

  it("draws an image that has nothing to load as its words, not as an img", () => {
    for (const src of ["", "   "]) {
      const view = chatPart({ part: { type: "image", src, alt: "A chart" }, id: "m1" });
      expect(all(view, tag("img"))).toHaveLength(0);
      expect(text(view)).toBe("A chart");
    }
    expect(text(chatPart({ part: { type: "image", src: "" }, id: "m1" }))).toBe("Image");
  });

  it("gives a tool without a title the model's word for one", () => {
    for (const title of ["", "   "]) {
      expect(text(one(chatTool({ tool: tool({ title }) }), part("title")))).toBe("Tool call");
      const [row] = all(chatTool({ tool: tool({ title, input: { a: 1 } }) }), tag("summary"));
      expect(text(row.node)).toContain("Tool call");
    }
  });
});

describe("fields that do not hold what the model promises", () => {
  const bad = (value: unknown) => value as never;

  it("draws a tree every renderer can take, and never throws", () => {
    const views: [string, () => VNode | null][] = [
      [
        "user text null",
        () => chatMessage({ message: message([{ type: "text", text: bad(null) }], { from: "user" }) }),
      ],
      [
        "user text object",
        () => chatMessage({ message: message([{ type: "text", text: bad({ a: 1 }) }], { from: "user" }) }),
      ],
      ["agent text number", () => chatMessage({ message: message([{ type: "text", text: bad(42) }]) })],
      ["agent text object", () => chatMessage({ message: message([{ type: "text", text: bad({}) }]) })],
      [
        "link of nulls",
        () =>
          chatMessage({ message: message([{ type: "link", href: bad(null), label: bad(null), detail: bad(null) }]) }),
      ],
      [
        "link of objects",
        () =>
          chatMessage({ message: message([{ type: "link", href: bad({}), label: bad({ x: 1 }), detail: bad([]) }]) }),
      ],
      ["image of nulls", () => chatMessage({ message: message([{ type: "image", src: bad(null), alt: bad(null) }]) })],
      ["image of objects", () => chatMessage({ message: message([{ type: "image", src: bad({}), alt: bad({}) }]) })],
      ["file of nulls", () => chatMessage({ message: message([{ type: "file", name: bad(null), text: bad(null) }]) })],
      [
        "file named by an object",
        () => chatMessage({ message: message([{ type: "file", name: bad({}), text: "abc" }]) }),
      ],
      ["other labelled by an object", () => chatMessage({ message: message([{ type: "other", label: bad({}) }]) })],
      ["parts that are not parts", () => chatMessage({ message: message(bad(["text", 7, null, true])) })],
      ["parts that are text", () => chatMessage({ message: message(bad("just a string")) })],
      ["thought text object", () => chatThought({ thought: thought({ text: bad({}) }) })],
      [
        "tool of nulls",
        () =>
          chatTool({
            tool: tool({
              title: bad(null),
              toolKind: bad(null),
              status: bad(null),
              note: bad(null),
              content: bad(null),
              locations: bad(null),
              input: null,
              output: null,
            }),
          }),
      ],
      [
        "tool of objects",
        () =>
          chatTool({
            tool: tool({
              title: bad({}),
              toolKind: bad({}),
              note: bad({}),
              content: [
                { type: "diff", path: bad(null), oldText: null, newText: bad(null) },
                { type: "diff", path: bad({}), oldText: bad(5), newText: bad({}) },
                {
                  type: "parts",
                  parts: [{ type: "text", text: bad({}) }, { type: "link", href: bad(1), label: bad(2) }, bad("x")],
                },
                bad(null),
              ],
              locations: [{ path: bad(null), line: bad("7") }, { path: bad({}), line: bad(null) }, bad("str"), bad(5)],
              input: () => 1,
              output: Symbol("x"),
            }),
          }),
      ],
      [
        "plan with holes",
        () =>
          chatPlan({
            entries: [
              { title: bad(null), status: bad(null) },
              bad(null),
              bad("x"),
              { title: bad({}), status: "running" },
            ],
          }),
      ],
      ["plan that is text", () => chatPlan({ entries: bad("nope") })],
    ];
    const problems: string[] = [];
    for (const [name, make] of views) {
      try {
        const view = make();
        if (view) problems.push(...unfit(view).map((problem) => `${name}: ${problem}`));
      } catch (error) {
        problems.push(`${name}: threw ${String(error)}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("shows nothing for text that is not text, and a number as written", () => {
    const user = chatMessage({ message: message([{ type: "text", text: bad({ a: 1 }) }], { from: "user" }) });
    expect(text(one(user, part("body")))).toBe("");
    expect(text(chatPart({ part: { type: "text", text: bad(42) }, id: "m1" }))).toBe("42");
    // a link whose address is not text is not a link
    const link = chatPart({ part: { type: "link", href: bad(null), label: "Notes" }, id: "m1" });
    expect(all(link, tag("a"))).toHaveLength(0);
    expect(text(link)).toBe("Notes");
  });

  it("counts a plan and reads a transcript that hold something else", () => {
    const progress = planProgress([
      bad(null),
      { title: "a", status: "done" },
      bad(7),
      { title: "b", status: "queued" },
    ]);
    expect(progress).toEqual({ done: 1, total: 2, current: { title: "b", status: "queued" } });
    expect(planProgress(bad(undefined))).toEqual({ done: 0, total: 0, current: null });
    const failed = tool({ id: "t1", status: "failed", reported: "failed" });
    expect(toolNeedsAttention(failed, [bad(null), failed, bad(undefined)])).toBe(true);
    expect(toolNeedsAttention(failed, bad(undefined))).toBe(false);
    expect(toolNeedsAttention(failed, bad("items"))).toBe(false);
  });
});

describe("text that would not fit", () => {
  it("cuts a long note or status word short instead of pushing the title out of the row", () => {
    const view = chatTool({ tool: tool({ status: "idle", reported: "idle", note: "x".repeat(5000) }) });
    expect(classes(one(view, part("status")))).toEqual(expect.arrayContaining(["truncate", "max-w-[40%]", "shrink-0"]));
    expect(classes(one(view, part("title")))).toEqual(expect.arrayContaining(["min-w-0", "flex-1"]));
    // the hidden word of a quiet status is not laid out at all
    expect(classes(one(chatTool({ tool: tool() }), part("status")))).toEqual(["sr-only"]);
  });

  it("cuts the word on a badge short on one line", () => {
    const view = chatPart({ part: { type: "other", label: "x".repeat(5000) }, id: "m1" });
    expect(classes(view)).toEqual(expect.arrayContaining(["max-w-full", "min-w-0"]));
    expect(classes(view.children[0] as VNode)).toEqual(expect.arrayContaining(["block", "truncate"]));
    expect(classes(view.children[0] as VNode)).not.toContain("inline-flex");
  });

  it("stops stepping in after three levels of nesting, so a deep chain keeps its width", () => {
    const deep = "[[data-part=children]_[data-part=children]_[data-part=children]_&]";
    const outer = chatTool(
      { tool: tool() },
      { children: [chatTool({ tool: tool({ input: { a: 1 } }), nested: true })] },
    );
    const [holder] = all(outer, part("children"));
    expect(classes(holder.node)).toEqual(
      expect.arrayContaining(["ml-1.5", "border-l", "pl-3", `${deep}:ml-0`, `${deep}:border-l-0`, `${deep}:pl-0`]),
    );
    // the evidence of a nested tool steps in under its row, and stops doing so at the same depth
    const [inner] = all(holder.node, tag("details"));
    expect(classes(inner.node)).toContain(
      "[[data-part=children]_[data-part=children]_[data-part=children]_&>[data-part=body]]:pl-0",
    );
  });

  it("wraps what comes with a link, and breaks a long location anywhere", () => {
    const link = chatPart({
      part: { type: "link", href: "https://example.com", label: "a", detail: "x".repeat(900) },
      id: "m1",
    });
    const detail = all(link, (node) => text(node) === "x".repeat(900) && node.tag === "span").pop()!.node;
    expect(classes(detail)).toEqual(expect.arrayContaining(["min-w-0", "break-words"]));
  });
});

describe("a tool's title, read as carefully as it is acted on", () => {
  it("keeps the line breaks of a command", () => {
    const run = one(chatTool({ tool: tool({ toolKind: "execute", title: "echo hi\nrm -rf build" }) }), part("title"));
    expect(text(run)).toBe("echo hi\nrm -rf build");
    expect(classes(run)).toContain("whitespace-pre-wrap");
    expect(classes(one(chatTool({ tool: tool() }), part("title")))).not.toContain("whitespace-pre-wrap");
  });

  it("shows three lines of a long title, and all of it while the tool waits on the reader", () => {
    const long = "x ".repeat(2000);
    for (const status of STATUSES) {
      const title = one(chatTool({ tool: tool({ status, reported: status, title: long }) }), part("title"));
      expect(text(title)).toBe(long);
      expect(classes(title).includes("line-clamp-3"), status).toBe(status !== "blocked");
    }
  });
});

describe("what was not kept does not move", () => {
  it("draws no belt on a dropped tool that still reads running", () => {
    const view = chatTool({ tool: tool({ status: "running", reported: "running", dropped: true, input: { a: 1 } }) });
    expect(moving(view)).toEqual([]);
    expect(view.attrs["data-status"]).toBe("running");
    expect(moving(chatTool({ tool: tool({ status: "running", reported: "running" }) }))).toEqual(["animate-belt"]);
  });

  it("keeps a nested dropped row clear of the crossed edge", () => {
    const nested = chatTool({ tool: tool({ dropped: true }), nested: true });
    expect(classes(nested)).toEqual(expect.arrayContaining(["relative", "pl-3"]));
    expect(classes(chatTool({ tool: tool(), nested: true }))).not.toContain("pl-3");
    // with a frame the row's own padding does it
    expect(classes(chatTool({ tool: tool({ dropped: true }) }))).not.toContain("pl-3");
  });
});

describe("where text and links point", () => {
  it("lets each line of the reader's text take its own direction", () => {
    const body = one(chatMessage({ message: message("مرحبا\nhello", { from: "user" }) }), part("body"));
    expect(classes(body.children[0] as VNode)).toContain("[unicode-bidi:plaintext]");
  });

  it("opens a link to another site beside the app, whichever way the address names the site", () => {
    const target = (href: string) =>
      one(chatPart({ part: { type: "link", href, label: "x" }, id: "m1" }), tag("a")).attrs.target;
    expect(target("https://example.com/a")).toBe("_blank");
    expect(target("HTTP://example.com/a")).toBe("_blank");
    expect(target("//example.com/a")).toBe("_blank");
    expect(target("/docs/a")).toBeUndefined();
    expect(target("#top")).toBeUndefined();
    expect(target("mailto:a@example.com")).toBeUndefined();
  });
});

/* ── through the renderers ── */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe.each(["react", "svelte"] as const)("mounted through the %s renderer", (shell) => {
  const cleanups: (() => void)[] = [];
  let errors: MockInstance<typeof console.error>;
  let warnings: MockInstance<typeof console.warn>;
  beforeEach(() => {
    errors = vi.spyOn(console, "error").mockImplementation(() => {});
    warnings = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
    document.body.innerHTML = "";
    const said = [...errors.mock.calls, ...warnings.mock.calls].map((call) => String(call[0]).slice(0, 200));
    errors.mockRestore();
    warnings.mockRestore();
    expect(said).toEqual([]);
  });

  function show(node: VNode) {
    const el = document.body.appendChild(document.createElement("div"));
    if (shell === "react") {
      let root!: Root;
      act(() => {
        root = createRoot(el);
        root.render(render(node));
      });
      cleanups.push(() => act(() => root.unmount()));
      return { el, draw: (next: VNode) => act(() => root.render(render(next))) };
    }
    const props = reactive({ node });
    const instance = mountSvelte(View, { target: el, props });
    flushSync();
    cleanups.push(() => void unmount(instance));
    return {
      el,
      draw: (next: VNode) => {
        props.node = next;
        flushSync();
      },
    };
  }

  /** The same tool, built afresh for every draw as a thread would after each update. */
  const edit = (status: Status, more: Partial<ChatTool> = {}, asked = false) =>
    h(
      "ol",
      null,
      h(
        "li",
        { key: "t1" },
        chatTool(
          {
            tool: tool({
              id: "t1",
              toolKind: "edit",
              title: "Edit src/a.ts",
              status,
              reported: status,
              content: [{ type: "diff", path: "src/a.ts", oldText: "a\n", newText: "b\n" }],
              input: { path: "src/a.ts" },
              ...more,
            }),
          },
          { questions: asked ? [card()] : [] },
        ),
      ),
    );

  it("keeps a tool's detail, and what the reader did with it, through every status", () => {
    const { el, draw } = show(edit("queued"));
    const details = el.querySelector<HTMLDetailsElement>("[data-tool=t1] > details")!;
    const input = details.querySelector<HTMLDetailsElement>("details")!;
    expect(details.open).toBe(false);
    // the reader opens the tool and its raw input
    details.open = true;
    input.open = true;
    for (const status of ["running", "blocked", "running", "failed", "idle", "done", "queued"] as const) {
      draw(edit(status));
      expect(el.querySelector("[data-tool=t1] > details"), status).toBe(details);
      expect(details.querySelector("details"), status).toBe(input);
      expect([details.open, input.open], status).toEqual([true, true]);
      expect(el.querySelectorAll(".animate-belt"), status).toHaveLength(status === "running" ? 1 : 0);
      expect(el.querySelector("[data-tool=t1]")!.getAttribute("data-status")).toBe(status);
    }
  });

  it("opens the detail when the tool comes to need the reader, and leaves it as the reader then sets it", () => {
    const { el, draw } = show(edit("running"));
    const details = el.querySelector<HTMLDetailsElement>("[data-tool=t1] > details")!;
    expect(details.open).toBe(false);
    draw(edit("blocked", {}, true));
    expect(details.open).toBe(true);
    expect(details.querySelector<HTMLDetailsElement>("details")!.open).toBe(false);
    // the question stands after the detail, never inside it
    const asked = el.querySelector("[data-question=q1]")!;
    expect(asked.closest("details")).toBeNull();
    expect(details.compareDocumentPosition(asked) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // answered: the tool runs again and stays open; the card is the same node
    draw(edit("running", {}, true));
    expect(details.open).toBe(true);
    expect(el.querySelector("[data-question=q1]")).toBe(asked);
    // the reader closes it: no later draw opens it again while the same request stands
    details.open = false;
    draw(edit("running", { title: "Edit src/a.ts (again)" }, true));
    draw(edit("done", {}, true));
    expect(details.open).toBe(false);
    expect(el.querySelector("[data-tool=t1] > details")).toBe(details);
  });

  it("turns a bare row into a detail when evidence arrives, on the same block", () => {
    const bare = (status: Status, more: Partial<ChatTool> = {}) =>
      h("ol", null, h("li", { key: "t1" }, chatTool({ tool: tool({ id: "t1", status, reported: status, ...more }) })));
    const { el, draw } = show(bare("queued"));
    const block = el.querySelector("[data-tool=t1]")!;
    expect(el.querySelector("details")).toBeNull();
    draw(bare("running", { input: { command: "ls" } }));
    expect(el.querySelector("[data-tool=t1]")).toBe(block);
    const details = el.querySelector<HTMLDetailsElement>("[data-tool=t1] > details")!;
    expect(details.open).toBe(false);
    draw(bare("failed", { input: { command: "ls" }, output: "ls: no such file" }));
    expect(el.querySelector("[data-tool=t1] > details")).toBe(details);
    expect(details.open).toBe(true);
    expect(details.querySelector("pre")!.textContent).toBe("ls: no such file");
  });

  it("keeps a thought and the plan strip open while they change under the reader", () => {
    const both = (live: boolean, words: string, entries: ChatPlanEntry[]) =>
      h(
        "div",
        null,
        h("div", { key: "thought" }, chatThought({ thought: thought({ text: words, live }) })),
        h("div", { key: "plan" }, chatPlan({ entries })!),
      );
    const { el, draw } = show(both(true, "Look", [{ title: "One", status: "running" }]));
    const [thinking, strip] = Array.from(el.querySelectorAll<HTMLDetailsElement>("details"));
    expect(el.querySelectorAll(".animate-blink")).toHaveLength(1);
    thinking.open = true;
    strip.open = true;
    draw(
      both(false, "Look at the tests first.", [
        { title: "One", status: "done" },
        { title: "Two", status: "running", priority: "high" },
      ]),
    );
    expect(Array.from(el.querySelectorAll("details"))).toEqual([thinking, strip]);
    expect([thinking.open, strip.open]).toEqual([true, true]);
    expect(el.querySelectorAll(".animate-blink")).toHaveLength(0);
    expect(thinking.querySelector("[data-part=label]")!.textContent).toBe("Thought");
    expect(strip.querySelector("[aria-current=step]")!.textContent).toContain("Two");
  });

  it("mounts thirty tools inside one another, each detail open down to the one that failed", () => {
    let inner: VNode | null = null;
    for (let depth = 30; depth >= 1; depth--)
      inner = chatTool(
        {
          tool: tool({
            id: `d${depth}`,
            status: depth === 30 ? "failed" : "running",
            reported: "running",
            output: depth === 30 ? "boom" : undefined,
          }),
          nested: depth > 1,
        },
        { children: inner ? [{ ...inner, key: `d${depth + 1}` }] : [], open: true },
      );
    const { el } = show(inner!);
    expect(el.querySelectorAll("[data-tool]")).toHaveLength(30);
    const details = Array.from(el.querySelectorAll<HTMLDetailsElement>("[data-tool] > details"));
    expect(details).toHaveLength(30);
    expect(details.every((one) => one.open)).toBe(true);
    expect(el.querySelector("[data-tool=d30] pre")!.textContent).toBe("boom");
  });
});
