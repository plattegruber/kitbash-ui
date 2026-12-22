// @vitest-environment jsdom
// The question card (a pure view, read as VNodes) and the controller that makes cards answer (run in a page).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { foldOther } from "../src/core/chat/acp";
import type {
  ChatAnswer,
  ChatAsk,
  ChatAskOption,
  ChatItem,
  ChatOutcome,
  ChatQuestion,
  ChatTool,
} from "../src/core/chat/chat-model";
import {
  ANSWER_GUARD_MS,
  attachQuestion,
  chatQuestion,
  createAnswerGuard,
  findQuestion,
  primaryOption,
  shouldIgnoreAnswer,
  type QuestionHandlers,
} from "../src/core/chat/chat-question";
import { createChat } from "../src/core/chat/chat-store";
import { chatTool } from "../src/core/chat/chat-tool";
import { ICONS, type IconName } from "../src/core/ui/icon";
import { schemaFields, type SchemaField } from "../src/core/ui/schema-fields";
import { toHtml, type VChild, type VNode } from "../src/core/vnode";

/* ── reading a VNode tree ── */

function walk(root: VChild, visit: (node: VNode, parent: VNode | null) => void, parent: VNode | null = null): void {
  if (typeof root === "string") return;
  visit(root, parent);
  for (const child of root.children) walk(child, visit, root);
}
function all(root: VChild, test: (node: VNode) => boolean): VNode[] {
  const out: VNode[] = [];
  walk(root, (node) => test(node) && out.push(node));
  return out;
}
const one = (root: VChild, test: (node: VNode) => boolean): VNode => {
  const found = all(root, test);
  expect(found.length, "exactly one match").toBe(1);
  return found[0];
};
const part = (name: string) => (node: VNode) => node.attrs["data-part"] === name;
const tag = (name: string) => (node: VNode) => node.tag === name;
const text = (node: VChild): string => (typeof node === "string" ? node : node.children.map(text).join(""));
const classes = (node: VNode) => String(node.attrs.class ?? "").split(/\s+/);
const buttons = (root: VNode) => all(root, tag("button"));
const iconsOf = (root: VNode): (IconName | undefined)[] =>
  all(root, tag("path")).map((path) => (Object.keys(ICONS) as IconName[]).find((name) => ICONS[name] === path.attrs.d));

/* ── fixtures ── */

const allow: ChatAskOption = { id: "allow", label: "Allow", intent: "allow" };
const always: ChatAskOption = { id: "always", label: "Always allow edits", intent: "allow", lasting: true };
const reject: ChatAskOption = { id: "reject", label: "Reject", intent: "reject" };
const neutral: ChatAskOption = { id: "plan-b", label: "Plan B", intent: "neutral" };

const question = (ask: ChatAsk, more: Partial<ChatQuestion> = {}): ChatQuestion => ({
  kind: "question",
  id: "q1",
  title: "Edit src/a.ts",
  ask,
  status: "blocked",
  ...more,
});
const ended = (ask: ChatAsk, outcome: ChatOutcome, more: Partial<ChatQuestion> = {}): ChatQuestion =>
  question(ask, { outcome, status: outcome === "answered" || outcome === "declined" ? "done" : "idle", ...more });
const tool = (more: Partial<ChatTool> = {}): ChatTool => ({
  kind: "tool",
  id: "t1",
  toolCallId: "call-1",
  title: "Edit src/a.ts",
  toolKind: "edit",
  status: "blocked",
  reported: "queued",
  content: [],
  locations: [],
  ...more,
});

/** Claude's multiple-choice shape: a choice with a free-text sibling, a multi-select, and plain fields. */
const SCHEMA = {
  type: "object",
  properties: {
    question_0: {
      type: "string",
      title: "Which database?",
      oneOf: [
        { const: "pg", title: "Postgres" },
        { const: "sqlite", title: "SQLite" },
      ],
    },
    question_0_custom: { type: "string", title: "Other" },
    checks: {
      type: "array",
      title: "Checks",
      minItems: 2,
      items: {
        anyOf: [
          { const: "types", title: "Types" },
          { const: "rules", title: "Rules" },
          { const: "tests", title: "Tests" },
        ],
      },
    },
    name: { type: "string", title: "Branch name", minLength: 3 },
    port: { type: "integer", title: "Port", default: 5432 },
    seed: { type: "boolean", title: "Seed", default: true },
  },
  required: ["name", "checks"],
};
const FIELDS: SchemaField[] = foldOther(schemaFields(SCHEMA), SCHEMA);
const formAsk: ChatAsk = { type: "form", fields: FIELDS };
const urlAsk: ChatAsk = {
  type: "url",
  url: "https://github.com/login/oauth/authorize?client_id=abc&state=xyz",
  host: "github.com",
};
const P = "chat";

/* ── the view ── */

describe("chatQuestion: the card", () => {
  it("is a labelled group that carries the question's id and status, with ids no other question shares", () => {
    const card = chatQuestion({ question: question({ type: "options", options: [allow, reject] }), idPrefix: P });
    expect(card.tag).toBe("section");
    expect(card.attrs.role).toBe("group");
    expect(card.attrs["data-question"]).toBe("q1");
    expect(card.attrs["data-status"]).toBe("blocked");
    expect("data-outcome" in card.attrs).toBe(false);
    const title = one(card, part("title"));
    expect(text(title)).toBe("Edit src/a.ts");
    expect(title.attrs.id).toBe("chat-q1-title");
    expect(card.attrs["aria-labelledby"]).toBe(title.attrs.id);
    const other = chatQuestion({
      question: question({ type: "options", options: [allow] }, { id: "q2" }),
      idPrefix: P,
    });
    expect(one(other, part("title")).attrs.id).toBe("chat-q2-title");
    // a heading level is the page's to choose
    expect(all(card, (node) => /^h[1-6]$/.test(node.tag))).toEqual([]);
  });

  it("is the one plate: a drawn edge, hard shadow, a warn edge and the words 'Needs you'; nothing moves", () => {
    const card = chatQuestion({
      question: question({ type: "options", options: [allow, reject] }, { detail: "Two lines.\nOf detail." }),
      idPrefix: P,
      primary: true,
    });
    expect(classes(card)).toEqual(expect.arrayContaining(["border-edge", "shadow-plate", "bg-surface"]));
    const edge = one(card, (node) => node.key === "edge");
    expect(edge.attrs["aria-hidden"]).toBe("true");
    expect(classes(edge)).toEqual(expect.arrayContaining(["text-warn", "bg-current", "w-1"]));
    expect(toHtml(card)).toContain("Needs you");
    // colour is not the only signal: the blocked glyph (a diamond) is drawn
    expect(all(card, (node) => node.attrs.d === "M6 0.8 11.2 6 6 11.2 0.8 6Z")).toHaveLength(1);
    const detail = one(card, part("detail"));
    expect(text(detail)).toBe("Two lines.\nOf detail.");
    expect(classes(detail)).toContain("whitespace-pre-wrap");
    const moving: string[] = [];
    walk(card, (node) => moving.push(...classes(node).filter((name) => /^(animate-|tx-belt$)/.test(name))));
    expect(moving).toEqual([]);
  });

  it("keys every child of the card, of its head and of its actions, so none can shift another", () => {
    const cards = [
      chatQuestion({ question: question({ type: "options", options: [allow, always, reject] }), idPrefix: P }),
      chatQuestion({ question: question(formAsk, { detail: "d" }), idPrefix: P, errors: { name: "Enter an answer" } }),
      chatQuestion({ question: question(urlAsk), idPrefix: P }),
      chatQuestion({ question: ended(urlAsk, "awaiting", { status: "queued" }), idPrefix: P }),
      chatQuestion({ question: question({ type: "unsupported", reason: "No." }), idPrefix: P }),
      chatQuestion({ question: ended({ type: "options", options: [allow] }, "cancelled"), idPrefix: P }),
    ];
    for (const card of cards) {
      const holders = [
        card,
        ...all(card, (node) => node.key === "head" || node.key === "form"),
        ...all(card, part("actions")),
      ];
      for (const holder of holders)
        for (const child of holder.children)
          expect(typeof child !== "string" && child.key !== undefined, `${holder.tag} > ${text(child)}`).toBe(true);
    }
  });

  it("falls back to words of its own for a question with no title, and survives a question it cannot read", () => {
    const untitled = chatQuestion({
      question: question({ type: "options", options: [allow] }, { title: "  " }),
      idPrefix: P,
    });
    expect(text(one(untitled, part("title")))).toBe("The agent asks for your input");
    const broken = { kind: "question", id: "q9", title: "Broken", status: "blocked" } as unknown as ChatQuestion;
    const card = chatQuestion({ question: broken, idPrefix: P });
    expect(text(one(card, part("reason")))).toBe("This question cannot be shown here.");
    expect(buttons(card).map(text)).toEqual(["Dismiss"]);
    const odd = question({ type: "options", options: null as unknown as ChatAskOption[] });
    expect(buttons(chatQuestion({ question: odd, idPrefix: P })).map(text)).toEqual(["Dismiss"]);
  });
});

describe("chatQuestion: options", () => {
  const long =
    "Yes, and always allow access to `src/core/chat/` and `tests/` from this project, for every session to come";

  it("stacks one button per option in the agent's order, each a plain button that names its option", () => {
    const options = [reject, always, allow, neutral];
    const card = chatQuestion({ question: question({ type: "options", options }), idPrefix: P });
    const stack = one(card, part("actions"));
    expect(classes(stack)).toEqual(expect.arrayContaining(["flex", "flex-col"]));
    const drawn = buttons(stack);
    expect(drawn.map((button) => button.attrs["data-answer-option"])).toEqual(["reject", "always", "allow", "plan-b"]);
    expect(drawn.map((button) => button.attrs.type)).toEqual(["button", "button", "button", "button"]);
    expect(drawn.map((button) => text(button))).toEqual([
      "Reject",
      "Always allow edits (remembered)",
      "Allow",
      "Plan B",
    ]);
    expect(buttons(card)).toHaveLength(4);
  });

  it("lets a long name wrap instead of clipping it, and is 44 px tall under a finger", () => {
    expect(long.length).toBeGreaterThan(100);
    const card = chatQuestion({
      question: question({ type: "options", options: [{ ...always, label: long }, reject] }),
      idPrefix: P,
    });
    for (const button of buttons(card)) {
      const names = classes(button);
      expect(names).toEqual(
        expect.arrayContaining(["h-auto", "min-h-9", "w-full", "whitespace-normal", "text-left", "justify-start"]),
      );
      // the fixed height and the one-line rule of a plain button are gone
      expect(names).not.toContain("h-9");
      expect(names).not.toContain("whitespace-nowrap");
      expect(names).toContain("pointer-coarse:min-h-11");
    }
    expect(toHtml(card)).toContain(long);
  });

  it("leads each option with an icon for what it means, and marks a remembered one twice", () => {
    const card = chatQuestion({
      question: question({ type: "options", options: [allow, always, reject, neutral] }),
      idPrefix: P,
    });
    const [a, b, c, d] = buttons(card);
    expect(iconsOf(a)).toEqual(["check"]);
    expect(iconsOf(b)).toEqual(["check", "refresh"]);
    expect(iconsOf(c)).toEqual(["close"]);
    // no icon for a neutral option, but its words stay in line with the others
    expect(iconsOf(d)).toEqual([]);
    expect(d.children[0]).toMatchObject({ tag: "span", attrs: { "aria-hidden": "true" } });
    const note = one(b, (node) => classes(node).includes("sr-only"));
    expect(text(note)).toBe(" (remembered)");
    expect(all(a, (node) => classes(node).includes("sr-only"))).toEqual([]);
    // icons are decoration here: the words carry the meaning
    for (const svg of all(card, tag("svg"))) expect(svg.attrs["aria-hidden"]).toBe("true");
  });

  it("leaves no gap where no option of the stack has an icon", () => {
    const plain = chatQuestion({
      question: question({ type: "options", options: [neutral, { ...neutral, id: "c" }] }),
      idPrefix: P,
    });
    for (const button of buttons(plain)) expect(button.children[0]).toMatchObject({ tag: "span", key: "name" });
  });

  const signal = (card: VNode) =>
    buttons(card)
      .filter((button) => classes(button).includes("bg-signal"))
      .map((button) => button.attrs["data-answer-option"]);

  it("makes the first option primary only for the primary card, and never a rejection or a remembered grant", () => {
    const draw = (options: ChatAskOption[], primary: boolean) =>
      chatQuestion({ question: question({ type: "options", options }), idPrefix: P, primary });
    expect(signal(draw([allow, always, reject], true))).toEqual(["allow"]);
    expect(signal(draw([allow, always, reject], false))).toEqual([]);
    expect(signal(draw([reject, allow], true))).toEqual([]);
    expect(signal(draw([always, allow, reject], true))).toEqual([]);
    expect(signal(draw([neutral, reject], true))).toEqual(["plan-b"]);
    // two options with one id: only the first place is ever primary
    expect(buttons(draw([allow, allow], true)).map((button) => classes(button).includes("bg-signal"))).toEqual([
      true,
      false,
    ]);
  });

  it("has no primary button unless the card is told it is the primary one", () => {
    const card = chatQuestion({ question: question({ type: "options", options: [allow, reject] }), idPrefix: P });
    expect(signal(card)).toEqual([]);
  });

  it("names an option that came without words by its id", () => {
    const bare = [
      { id: "opt-7", label: "  ", intent: "allow" },
      { id: "opt-8", label: 8 as unknown as string, intent: "neutral" },
    ] as ChatAskOption[];
    const card = chatQuestion({ question: question({ type: "options", options: bare }), idPrefix: P });
    expect(buttons(card).map(text)).toEqual(["opt-7", "opt-8"]);
  });

  it("primaryOption: the first option's id unless it rejects or is remembered", () => {
    expect(primaryOption([allow, always, reject])).toBe("allow");
    expect(primaryOption([reject, allow])).toBeNull();
    expect(primaryOption([always, allow])).toBeNull();
    expect(primaryOption([neutral])).toBe("plan-b");
    expect(primaryOption([])).toBeNull();
    expect(primaryOption(undefined as unknown as ChatAskOption[])).toBeNull();
    // an intent from the future is not a rejection
    expect(primaryOption([{ id: "x", label: "X", intent: "later" as "neutral" }])).toBe("x");
  });

  it("with no options offers only Dismiss, which cancels", () => {
    const card = chatQuestion({ question: question({ type: "options", options: [] }), idPrefix: P, primary: true });
    const [only, ...rest] = buttons(card);
    expect(rest).toEqual([]);
    expect(text(only)).toBe("Dismiss");
    expect(only.attrs).toMatchObject({ type: "button", "data-answer-action": "cancel" });
    expect(classes(only)).not.toContain("bg-signal");
    expect(classes(only)).toContain("pointer-coarse:min-h-11");
  });
});

describe("chatQuestion: form", () => {
  it("draws the fields in a form that never validates natively and is no landmark of its own, with Send answer and Skip", () => {
    const card = chatQuestion({
      question: question(formAsk, { title: "Set up the database" }),
      idPrefix: P,
      primary: true,
    });
    const form = one(card, tag("form"));
    expect(form.attrs["data-question-form"]).toBe("");
    expect(form.attrs.novalidate).toBe("");
    // the card is the named group; a form with a name of its own would be one more landmark per question
    expect("aria-labelledby" in form.attrs || "aria-label" in form.attrs).toBe(false);
    expect(card.attrs["aria-labelledby"]).toBe("chat-q1-title");
    expect(toHtml(card)).toMatch(/<form[^>]* novalidate=""/);
    const fields = one(form, (node) => "data-schema-form" in node.attrs);
    // every control belongs to this question: its id and its name start with the question's own base
    const controls = all(fields, (node) => "data-field" in node.attrs);
    expect(controls.length).toBeGreaterThan(5);
    for (const control of controls) expect(String(control.attrs.name)).toMatch(/^chat-q1-f:/);
    const [send, skip, ...rest] = buttons(card);
    expect(rest).toEqual([]);
    expect(text(send)).toBe("Send answer");
    expect(send.attrs.type).toBe("submit");
    expect(classes(send)).toEqual(expect.arrayContaining(["bg-signal", "h-9", "pointer-coarse:min-h-11"]));
    expect(text(skip)).toBe("Skip");
    expect(skip.attrs).toMatchObject({ type: "button", "data-answer-action": "decline" });
    expect(classes(skip)).toContain("pointer-coarse:min-h-11");
    // only the primary card holds the primary button
    const second = chatQuestion({ question: question(formAsk), idPrefix: P });
    expect(classes(buttons(second)[0])).not.toContain("bg-signal");
  });

  it("gives two questions that reuse a key controls of their own", () => {
    const names = (id: string) =>
      all(chatQuestion({ question: question(formAsk, { id }), idPrefix: P }), (node) => "data-field" in node.attrs).map(
        (node) => `${node.attrs.id}|${node.attrs.name}`,
      );
    const first = names("q1");
    const second = names("q2");
    expect(first.filter((name) => second.includes(name))).toEqual([]);
  });

  it("draws the errors it is given under their fields", () => {
    const card = chatQuestion({ question: question(formAsk), idPrefix: P, errors: { name: "At least 3 characters" } });
    const error = one(card, part("error"));
    expect(text(error)).toBe("At least 3 characters");
    const input = one(card, (node) => node.attrs["aria-invalid"] === "true");
    expect(String(input.attrs["aria-describedby"]).split(" ")).toContain(error.attrs.id);
    expect(all(chatQuestion({ question: question(formAsk), idPrefix: P }), part("error"))).toEqual([]);
  });

  it("does not show a lone field's label twice when the question is its label", () => {
    const fields = schemaFields({ type: "object", properties: { answer: { type: "string" } }, required: ["answer"] });
    const asked = { type: "form" as const, fields: [{ ...fields[0], label: "What should the branch be called?" }] };
    const card = chatQuestion({
      question: question(asked, { title: "What should the branch be called?" }),
      idPrefix: P,
    });
    const label = one(card, part("label"));
    expect(text(label)).toContain("What should the branch be called?");
    expect(classes(label)).toContain("sr-only");
    // a field with words of its own keeps them in sight
    const named = chatQuestion({ question: question(asked, { title: "Name the branch" }), idPrefix: P });
    expect(classes(one(named, part("label")))).not.toContain("sr-only");
    // and the fields the controller reads are not touched
    expect(asked.fields[0].label).toBe("What should the branch be called?");
  });

  it("with no fields is a plain confirm: Confirm and Decline, no fields", () => {
    const card = chatQuestion({
      question: question({ type: "form", fields: [] }, { title: "Delete 14 branches?" }),
      idPrefix: P,
    });
    expect(all(card, (node) => "data-schema-form" in node.attrs)).toEqual([]);
    const form = one(card, tag("form"));
    expect(form.attrs.novalidate).toBe("");
    const [confirm, decline, ...rest] = buttons(card);
    expect(rest).toEqual([]);
    expect(text(confirm)).toBe("Confirm");
    expect(confirm.attrs.type).toBe("submit");
    expect(text(decline)).toBe("Decline");
    expect(decline.attrs).toMatchObject({ type: "button", "data-answer-action": "decline" });
  });

  it("has no Send answer when a field that must be answered cannot be shown: only Skip", () => {
    const stuck = schemaFields({
      type: "object",
      properties: { when: { type: "object", title: "Schedule" }, name: { type: "string" } },
      required: ["when"],
    });
    const card = chatQuestion({ question: question({ type: "form", fields: stuck }), idPrefix: P, primary: true });
    expect(buttons(card).map((button) => [text(button), button.attrs.type])).toEqual([["Skip", "button"]]);
    // the one thing left to press is drawn as a button, not as a quiet second choice
    expect(classes(buttons(card)[0])).toEqual(expect.arrayContaining(["border-edge", "shadow-plate"]));
    expect(classes(buttons(card)[0])).not.toContain("bg-signal");
    expect(toHtml(card)).toContain("This field cannot be shown here");
    // an optional one does not stop the form
    const optional = schemaFields({ type: "object", properties: { when: { type: "object" } } });
    const open = chatQuestion({ question: question({ type: "form", fields: optional }), idPrefix: P });
    expect(buttons(open).map(text)).toEqual(["Send answer", "Skip"]);
  });

  it("gives every button in every card a type, so none sends a form by accident", () => {
    const cards = [
      chatQuestion({ question: question(formAsk), idPrefix: P }),
      chatQuestion({ question: question({ type: "options", options: [allow, reject] }), idPrefix: P }),
      chatQuestion({ question: question(urlAsk), idPrefix: P }),
      chatQuestion({ question: ended(urlAsk, "awaiting"), idPrefix: P }),
      chatQuestion({ question: question({ type: "unsupported", reason: "No." }), idPrefix: P }),
    ];
    for (const card of cards) {
      const types = buttons(card).map((button) => button.attrs.type);
      expect(types.length).toBeGreaterThan(0);
      expect(types.filter((type) => type !== "button" && type !== "submit")).toEqual([]);
      expect(types.filter((type) => type === "submit").length).toBeLessThanOrEqual(1);
    }
  });
});

describe("chatQuestion: a page to open", () => {
  it("shows the whole address as text with the host set apart, and opens it with a real button", () => {
    const card = chatQuestion({
      question: question(urlAsk, { title: "Sign in to GitHub" }),
      idPrefix: P,
      primary: true,
    });
    const address = one(card, part("url"));
    expect(text(address)).toBe("https://github.com/login/oauth/authorize?client_id=abc&state=xyz");
    expect(classes(address)).toEqual(expect.arrayContaining(["num", "select-text", "break-all"]));
    const host = one(address, part("value"));
    expect(text(host)).toBe("github.com");
    expect(classes(host)).toEqual(expect.arrayContaining(["font-medium", "text-ink"]));
    // the address is read and selected, never followed: the answer could not be tied to a link
    expect(all(card, tag("a"))).toEqual([]);
    expect(toHtml(card)).not.toMatch(/\shref=/);
    const [open, later, ...rest] = buttons(card);
    expect(rest).toEqual([]);
    expect(text(open)).toBe("Open github.com in your browser");
    expect(open.attrs).toMatchObject({
      type: "button",
      "data-answer-action": "accept",
      "data-href": "https://github.com/login/oauth/authorize?client_id=abc&state=xyz",
    });
    expect(classes(open)).toEqual(
      expect.arrayContaining(["bg-signal", "pointer-coarse:min-h-11", "whitespace-normal"]),
    );
    expect(text(later)).toBe("Not now");
    expect(later.attrs).toMatchObject({ type: "button", "data-answer-action": "decline" });
    expect(classes(later)).toContain("pointer-coarse:min-h-11");
    const second = chatQuestion({ question: question(urlAsk), idPrefix: P });
    expect(classes(buttons(second)[0])).not.toContain("bg-signal");
  });

  it("sets apart the real host, not a name before '@' written to look like one", () => {
    const card = chatQuestion({
      question: question({
        type: "url",
        url: "https://github.com:x@login.example.io:8443/start?next=github.com",
        host: "login.example.io:8443",
      }),
      idPrefix: P,
    });
    const address = one(card, part("url"));
    expect(text(one(address, part("value")))).toBe("login.example.io:8443");
    expect(address.children[0]).toBe("https://github.com:x@");
    expect(address.children[2]).toBe("/start?next=github.com");
  });

  it("ends the host where the address does: at a path, a query or a fragment", () => {
    for (const [url, rest] of [
      ["https://github.com?next=a/b@c", "?next=a/b@c"],
      ["https://github.com#a/b", "#a/b"],
      ["https://github.com", ""],
    ]) {
      const address = one(
        chatQuestion({ question: question({ type: "url", url, host: "github.com" }), idPrefix: P }),
        part("url"),
      );
      expect(text(one(address, part("value")))).toBe("github.com");
      expect(text(address)).toBe(url);
      expect(address.children.slice(2).join("")).toBe(rest);
    }
  });

  it("names the host the address leads to, whatever host came with the question", () => {
    const lied = chatQuestion({
      question: question({ type: "url", url: "https://a.example/b.example", host: "b.example" }),
      idPrefix: P,
    });
    expect(text(one(lied, part("url")))).toBe("https://a.example/b.example");
    expect(text(one(one(lied, part("url")), part("value")))).toBe("a.example");
    expect(text(buttons(lied)[0])).toBe("Open a.example in your browser");
    // and when none came at all
    for (const host of [undefined, "", "  "]) {
      const bare = chatQuestion({
        question: question({ type: "url", url: "https://x.example:8443/a", host } as unknown as ChatAsk),
        idPrefix: P,
      });
      expect(text(buttons(bare)[0])).toBe("Open x.example:8443 in your browser");
      expect(text(one(one(bare, part("url")), part("value")))).toBe("x.example:8443");
      expect(toHtml(bare)).not.toContain("undefined");
    }
    // the same once the page has been opened
    const waiting = chatQuestion({
      question: ended({ type: "url", url: "https://a.example/b", host: "b.example" }, "awaiting"),
      idPrefix: P,
    });
    expect(text(one(one(waiting, part("url")), part("value")))).toBe("a.example");
  });

  it("marks no host where the address writes it another way, and still names the real one on the button", () => {
    // letters that only look alike: the address is shown as it came, the button says where it goes
    const alike = chatQuestion({
      question: question({ type: "url", url: "https://bücher.example/x", host: "bücher.example" }),
      idPrefix: P,
    });
    expect(all(one(alike, part("url")), part("value"))).toEqual([]);
    expect(text(one(alike, part("url")))).toBe("https://bücher.example/x");
    expect(text(buttons(alike)[0])).toBe("Open xn--bcher-kva.example in your browser");
    // a backslash is where a browser ends the host, whatever follows an '@' after it
    const slash = chatQuestion({
      question: question({ type: "url", url: "https://evil.example\\@github.com/", host: "github.com" }),
      idPrefix: P,
    });
    expect(all(one(slash, part("url")), part("value"))).toEqual([]);
    expect(text(buttons(slash)[0])).toBe("Open evil.example in your browser");
  });

  it("offers nothing to open for an address a browser cannot read, though it starts like a page", () => {
    for (const url of ["https://", "http://:80/", "https://exa mple.com/"]) {
      const card = chatQuestion({ question: question({ type: "url", url, host: "kept.example" }), idPrefix: P });
      expect(buttons(card).map(text)).toEqual(["Dismiss"]);
      expect(toHtml(card)).not.toContain("data-href");
    }
  });

  it("writes out marks that reverse or hide letters in an address, and opens the address as it came", () => {
    const url = "https://a.example/\u202Emoc.buhtig//:sptth\u200B?x=\u2066y";
    const card = chatQuestion({ question: question({ type: "url", url, host: "a.example" }), idPrefix: P });
    const address = one(card, part("url"));
    expect(text(address)).toBe("https://a.example/%E2%80%AEmoc.buhtig//:sptth%E2%80%8B?x=%E2%81%A6y");
    expect(text(one(address, part("value")))).toBe("a.example");
    expect(buttons(card)[0].attrs["data-href"]).toBe(url);
  });

  it("offers nothing to open for an address that is not a page", () => {
    for (const url of ["javascript:alert(1)", "file:///etc/passwd", "data:text/html,x", "", undefined]) {
      const card = chatQuestion({ question: question({ type: "url", url: url as string, host: "x" }), idPrefix: P });
      expect(buttons(card).map(text)).toEqual(["Dismiss"]);
      expect(buttons(card)[0].attrs["data-answer-action"]).toBe("cancel");
      expect(toHtml(card)).not.toContain("data-href");
      expect(text(one(card, part("reason")))).toBe("This link cannot be opened from here.");
    }
  });

  it("once opened waits quietly: a queued lamp, Open again and Dismiss, no plate", () => {
    const card = chatQuestion({
      question: ended(urlAsk, "awaiting", { status: "queued", answer: { type: "accept" }, answerLabel: "github.com" }),
      idPrefix: P,
      primary: true,
    });
    expect(card.attrs).toMatchObject({ role: "group", "data-outcome": "awaiting", "data-status": "queued" });
    expect(classes(card)).toContain("border-line");
    // its words stay where they were while the card was the plate
    const plate = chatQuestion({ question: question(urlAsk), idPrefix: P });
    const padding = (node: VNode) => classes(node).filter((name) => /^p[lrtbxy]?-/.test(name));
    expect(padding(card)).toEqual(padding(plate));
    expect(classes(card)).not.toContain("shadow-plate");
    expect(classes(card)).not.toContain("border-ink");
    expect(classes(card)).not.toContain("border-edge");
    expect(all(card, (node) => node.key === "edge")).toEqual([]);
    const html = toHtml(card);
    expect(html).toContain("Waiting for the page");
    expect(html).not.toContain("Needs you");
    // the dashed ring of `queued`, and nothing that moves: nobody is computing
    expect(all(card, (node) => node.attrs["stroke-dasharray"] !== undefined)).toHaveLength(1);
    expect(html).not.toMatch(/animate-/);
    const [again, dismiss, ...rest] = buttons(card);
    expect(rest).toEqual([]);
    expect(text(again)).toBe("Open again");
    expect(again.attrs).toMatchObject({
      type: "button",
      "data-answer-action": "open",
      "data-href": "https://github.com/login/oauth/authorize?client_id=abc&state=xyz",
    });
    expect(text(dismiss)).toBe("Dismiss");
    expect(dismiss.attrs).toMatchObject({ type: "button", "data-answer-action": "cancel" });
    // waiting on a page is not the view's primary action
    expect(html).not.toContain("bg-signal");
    expect(all(card, tag("a"))).toEqual([]);
  });
});

describe("chatQuestion: what cannot be shown", () => {
  it.each([
    "This form cannot be shown here.",
    "This question came without a form.",
    "This kind of question cannot be shown here.",
  ])("says why (%s) and can only be dismissed", (reason) => {
    const card = chatQuestion({
      question: question({ type: "unsupported", reason }, { title: "Pick a file", detail: "From your disk." }),
      idPrefix: P,
      primary: true,
    });
    expect(text(one(card, part("reason")))).toBe(reason);
    expect(text(one(card, part("detail")))).toBe("From your disk.");
    expect(buttons(card).map((button) => [text(button), button.attrs["data-answer-action"]])).toEqual([
      ["Dismiss", "cancel"],
    ]);
    expect(toHtml(card)).not.toContain("bg-signal");
    // it still waits on the reader
    expect(classes(card)).toContain("shadow-plate");
  });
});

describe("chatQuestion: the record of an ended question", () => {
  const optionsAsk: ChatAsk = { type: "options", options: [allow, always, reject, neutral] };
  const cases: [string, ChatQuestion, string, IconName, string | undefined][] = [
    [
      "allowed",
      ended(optionsAsk, "answered", { answer: { type: "option", optionId: "allow" }, answerLabel: "Allow" }),
      "Allowed",
      "check",
      "Allow",
    ],
    [
      "rejected",
      ended(optionsAsk, "answered", { answer: { type: "option", optionId: "reject" }, answerLabel: "Reject" }),
      "Rejected",
      "close",
      "Reject",
    ],
    [
      "a neutral option",
      ended(optionsAsk, "answered", { answer: { type: "option", optionId: "plan-b" }, answerLabel: "Plan B" }),
      "Answered",
      "check",
      "Plan B",
    ],
    [
      "a form",
      ended(formAsk, "answered", {
        answer: { type: "form", values: { name: "main" } },
        answerLabel: "Branch name: main",
      }),
      "Answered",
      "check",
      "Branch name: main",
    ],
    ["a form skipped", ended(formAsk, "declined", { answer: { type: "decline" } }), "Skipped", "minus", undefined],
    [
      "a confirm",
      ended({ type: "form", fields: [] }, "answered", { answer: { type: "form", values: {} } }),
      "Confirmed",
      "check",
      undefined,
    ],
    ["a confirm declined", ended({ type: "form", fields: [] }, "declined"), "Declined", "minus", undefined],
    [
      "a page that finished",
      ended(urlAsk, "answered", { answerLabel: "The page reported it is finished" }),
      "Opened",
      "check",
      "The page reported it is finished",
    ],
    ["a page not opened", ended(urlAsk, "declined"), "Skipped", "minus", undefined],
    [
      "a page dismissed while waiting",
      ended(urlAsk, "cancelled", { answerLabel: "github.com" }),
      "Cancelled",
      "minus",
      "github.com",
    ],
    ["cancelled", ended(optionsAsk, "cancelled", { answer: { type: "cancel" } }), "Cancelled", "minus", undefined],
    ["withdrawn", ended(optionsAsk, "withdrawn"), "Withdrawn", "minus", undefined],
    [
      "unsupported dismissed",
      ended({ type: "unsupported", reason: "No." }, "cancelled"),
      "Cancelled",
      "minus",
      undefined,
    ],
  ];

  it.each(cases)("%s: one line with the word, the title and what was chosen", (_name, asked, word, glyph, chosen) => {
    const line = chatQuestion({ question: asked, idPrefix: P, primary: true });
    expect(line.tag).toBe("section");
    expect(line.attrs["data-question"]).toBe("q1");
    expect(line.attrs["data-outcome"]).toBe(asked.outcome);
    expect(line.attrs["data-status"]).toBe(asked.status);
    // nothing is left to group or to press
    expect("role" in line.attrs).toBe(false);
    expect(all(line, (node) => ["button", "form", "input", "a"].includes(node.tag))).toEqual([]);
    const outcome = one(line, part("outcome"));
    expect(outcome.tag).toBe("p");
    // focus can be sent to it, Tab does not stop on it
    expect(outcome.attrs.tabindex).toBe(-1);
    expect(text(one(outcome, part("label")))).toBe(word);
    expect(text(one(outcome, part("title")))).toBe("Edit src/a.ts");
    expect(iconsOf(outcome)).toEqual([glyph]);
    if (chosen === undefined) expect(all(outcome, part("value"))).toEqual([]);
    else expect(text(one(outcome, part("value")))).toBe(chosen);
    // decided and quiet: no plate, no edge, no stamp, no status tone, nothing faint
    const html = toHtml(line);
    expect(html).not.toMatch(
      /shadow-plate|border-ink|border-edge|animate-|text-ok|text-warn|text-fail|text-ink-3|bg-signal/,
    );
    expect(html).not.toContain("Needs you");
    // on its own it is a bare line: the hairline belongs to a tool's block
    expect(classes(line)).not.toContain("border-t");
  });

  it("reads an outcome it does not know as ended, not as open", () => {
    const line = chatQuestion({ question: ended(formAsk, "expired" as ChatOutcome), idPrefix: P });
    expect(all(line, tag("button"))).toEqual([]);
    expect(text(one(line, part("label")))).toBe("Cancelled");
    // 'awaiting' means something only for a page
    const odd = chatQuestion({ question: ended(formAsk, "awaiting"), idPrefix: P });
    expect(all(odd, tag("button"))).toEqual([]);
    expect(one(odd, part("outcome")).attrs.tabindex).toBe(-1);
  });

  it("keeps the same element from open to ended, so a keyed card stays where it is", () => {
    const open = chatQuestion({ question: question({ type: "options", options: [allow] }), idPrefix: P });
    const closed = chatQuestion({ question: ended({ type: "options", options: [allow] }, "answered"), idPrefix: P });
    expect([open.tag, open.attrs["data-question"]]).toEqual([closed.tag, closed.attrs["data-question"]]);
  });
});

describe("chatQuestion: inside a tool's block", () => {
  it("has no frame of its own: a section under a hairline, still saying it needs the reader", () => {
    const card = chatQuestion({
      question: question({ type: "options", options: [allow, reject] }),
      idPrefix: P,
      tool: tool(),
      primary: true,
    });
    const names = classes(card);
    expect(names).toEqual(expect.arrayContaining(["border-t", "border-line"]));
    for (const name of ["shadow-plate", "border-ink", "border-edge", "rounded-sm", "bg-surface", "border"])
      expect(names).not.toContain(name);
    expect(all(card, (node) => node.key === "edge")).toEqual([]);
    expect(toHtml(card)).toContain("Needs you");
    expect(text(one(card, part("title")))).toBe("Edit src/a.ts");
    // under its own tool's row the tool is not named a second time, whatever the question is called
    expect(all(card, part("tool"))).toEqual([]);
    const asks = chatQuestion({ question: question(formAsk, { title: "Which database?" }), idPrefix: P, tool: tool() });
    expect(all(asks, part("tool"))).toEqual([]);
  });

  it("goes after the tool's detail, never inside it", () => {
    const edit = tool({ content: [{ type: "diff", path: "src/a.ts", oldText: "a\n", newText: "b\n" }] });
    const card = chatQuestion({
      question: question({ type: "options", options: [allow, reject] }),
      idPrefix: P,
      tool: edit,
    });
    const block = chatTool({ tool: edit }, { questions: [{ ...card, key: "q1" }] });
    const details = one(block, (node) => node.tag === "details" && node.key === "detail");
    expect(all(details, (node) => "data-question" in node.attrs)).toEqual([]);
    const order = block.children.map((child) => (typeof child === "string" ? child : child.key));
    expect(order.indexOf("questions")).toBeGreaterThan(order.indexOf("detail"));
    expect(all(block, (node) => "data-question" in node.attrs)).toHaveLength(1);
  });

  it("shows a command whole, with its line breaks, in the face it has in the tool's row", () => {
    const command = "cd /tmp/build\nrm -rf dist &&\n  npm ci";
    const run = tool({ toolKind: "execute", title: command });
    const card = chatQuestion({
      question: question({ type: "options", options: [allow] }, { title: command }),
      idPrefix: P,
      tool: run,
    });
    const title = one(card, part("title"));
    expect(text(title)).toBe(command);
    expect(classes(title)).toEqual(expect.arrayContaining(["num", "whitespace-pre-wrap"]));
    for (const name of classes(title)) expect(name).not.toMatch(/^(line-clamp|truncate)/);
    // any other title keeps its line breaks too, in the prose face
    const plain = chatQuestion({
      question: question({ type: "options", options: [allow] }, { title: "One\nTwo" }),
      idPrefix: P,
    });
    expect(classes(one(plain, part("title")))).toContain("whitespace-pre-wrap");
    expect(classes(one(plain, part("title")))).not.toContain("num");
  });

  it("names the tool when the card stands in another tool's block and asks something of its own", () => {
    const nested = tool({ id: "t2", parentId: "t1", toolKind: "execute", title: "npm install --registry" });
    const card = chatQuestion({ question: question(formAsk, { title: "Which registry?" }), idPrefix: P, tool: nested });
    const about = one(card, part("tool"));
    expect(text(about)).toBe("npm install --registry");
    expect(iconsOf(about)).toEqual(["terminal"]);
    expect(text(one(card, (node) => node.key === "title" && node.tag === "p"))).toBe("Which registry?");
    // a permission is titled with its tool already
    const same = chatQuestion({
      question: question({ type: "options", options: [allow] }, { title: "npm install --registry" }),
      idPrefix: P,
      tool: nested,
    });
    expect(all(same, part("tool"))).toEqual([]);
    // a kind with no icon still gets its name
    const odd = chatQuestion({
      question: question(formAsk, { title: "Which?" }),
      idPrefix: P,
      tool: { ...nested, toolKind: "teleport" },
    });
    expect(iconsOf(one(odd, part("tool")))).toEqual([]);
  });

  it("leaves its record in the block, under the same hairline", () => {
    const line = chatQuestion({
      question: ended({ type: "options", options: [allow] }, "answered", {
        answer: { type: "option", optionId: "allow" },
        answerLabel: "Allow",
      }),
      idPrefix: P,
      tool: tool(),
    });
    expect(classes(line)).toEqual(expect.arrayContaining(["border-t", "border-line"]));
    expect(text(one(line, part("label")))).toBe("Allowed");
    const waiting = chatQuestion({ question: ended(urlAsk, "awaiting"), idPrefix: P, tool: tool() });
    expect(classes(waiting)).toEqual(expect.arrayContaining(["border-t", "border-line"]));
    expect(classes(waiting)).not.toContain("rounded-sm");
  });

  it("passes a class to the root in every state", () => {
    for (const asked of [question(formAsk), ended(formAsk, "declined"), ended(urlAsk, "awaiting")])
      expect(classes(chatQuestion({ question: asked, idPrefix: P, class: "mt-7" }))).toContain("mt-7");
  });
});

describe("findQuestion", () => {
  it("finds a question by id among the items of a transcript", () => {
    const first = question(formAsk, { id: "q4" });
    const items: ChatItem[] = [tool({ id: "q4" }), first, question(urlAsk, { id: "q5" })];
    expect(findQuestion(items, "q4")).toBe(first);
    expect(findQuestion(items, "t1")).toBeUndefined();
    expect(findQuestion(items, "q9")).toBeUndefined();
    expect(findQuestion(undefined as unknown as ChatItem[], "q4")).toBeUndefined();
  });
});

/* ── the guard ── */

describe("shouldIgnoreAnswer", () => {
  it.each([
    ["a first click long after anything changed", {}, { now: 5000, changed: 1000 }, false],
    ["a click when nothing ever changed", { detail: 1 }, { now: 0, changed: null }, false],
    ["the second click of a double click", { detail: 2 }, { now: 5000, changed: null }, true],
    ["the third click", { detail: 3 }, { now: 5000, changed: 0 }, true],
    ["a held key", { repeat: true }, { now: 5000, changed: null }, true],
    ["a keyboard press (no click count)", { detail: 0 }, { now: 5000, changed: null }, false],
    ["at the moment of the change", {}, { now: 1000, changed: 1000 }, true],
    ["399 ms after a change", {}, { now: 1399, changed: 1000 }, true],
    ["400 ms after a change", {}, { now: 1400, changed: 1000 }, false],
    ["a clock that went backwards", {}, { now: 900, changed: 1000 }, false],
  ])("%s", (_name, event, state, ignored) => {
    expect(shouldIgnoreAnswer(event, state)).toBe(ignored);
  });

  it("the guard waits 400 ms", () => {
    expect(ANSWER_GUARD_MS).toBe(400);
  });

  it("createAnswerGuard remembers when things last changed, on the clock it is given", () => {
    let now = 10_000;
    const guard = createAnswerGuard(() => now);
    expect(guard.ignore({})).toBe(false);
    guard.touch();
    expect(guard.ignore({})).toBe(true);
    now += 399;
    expect(guard.ignore({})).toBe(true);
    now += 1;
    expect(guard.ignore({})).toBe(false);
    expect(guard.ignore({ detail: 2 })).toBe(true);
    guard.touch();
    expect(guard.ignore({ detail: 1 })).toBe(true);
  });
});

/* ── the controller ── */

describe("attachQuestion", () => {
  const disposers: (() => void)[] = [];
  let known: ChatQuestion[] = [];

  beforeEach(() => {
    vi.useFakeTimers();
    known = [];
  });
  afterEach(() => {
    disposers.splice(0).forEach((off) => off());
    document.body.innerHTML = "";
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** What an observer of the page saw is delivered in a microtask. */
  const settle = async () => {
    await Promise.resolve();
    await Promise.resolve();
  };
  /** Past the guard: what is on the page has been there long enough to be read. */
  const wait = (ms = ANSWER_GUARD_MS) => vi.advanceTimersByTime(ms);
  /** One animation frame of the fake clock (frames fall every 16 ms from the moment the clock was faked). */
  const frame = () => vi.advanceTimersByTime(16);

  const draw = (asked: ChatQuestion, errors?: Record<string, string>) => {
    known = [...known.filter((item) => item.id !== asked.id), asked];
    return toHtml(chatQuestion({ question: asked, idPrefix: P, errors }));
  };
  const setup = (cards: ChatQuestion[], more: Partial<QuestionHandlers> = {}) => {
    const root = document.createElement("div");
    root.innerHTML = cards.map((card) => draw(card)).join("");
    document.body.append(root);
    const onAnswer = vi.fn<(id: string, answer: ChatAnswer) => void>();
    const onInvalid = vi.fn<(id: string, errors: Record<string, string>) => void>();
    const handlers: QuestionHandlers = { onAnswer, onInvalid, question: (id) => findQuestion(known, id), ...more };
    const off = attachQuestion(root, handlers);
    disposers.push(off);
    wait();
    return { root, onAnswer, onInvalid, off, handlers };
  };
  const card = (root: Element, id: string) => root.querySelector<HTMLElement>(`[data-question="${id}"]`)!;
  const button = (root: Element, name: string) =>
    [...root.querySelectorAll("button")].find((el) => el.textContent?.trim() === name)!;
  const click = (el: Element, detail = 1) => {
    const event = new MouseEvent("click", { bubbles: true, cancelable: true, detail });
    el.dispatchEvent(event);
    return event;
  };
  /** The control of field number `n` of a card's form. */
  const field = (root: Element, n: number, value?: string) =>
    [...root.querySelectorAll<HTMLInputElement>(`[data-field="${n}"]`)].find(
      (el) => value === undefined || el.value === value,
    )!;
  const N = Object.fromEntries(FIELDS.map((f, n) => [f.key, n])) as Record<string, number>;

  describe("answers", () => {
    it("an option reports exactly once, with the option's id", () => {
      const { root, onAnswer } = setup([question({ type: "options", options: [allow, always, reject] })]);
      click(button(root, "Reject"));
      expect(onAnswer.mock.calls).toEqual([["q1", { type: "option", optionId: "reject" }]]);
    });

    it("a press on the icon or the words inside a button counts as the button", () => {
      const { root, onAnswer } = setup([question({ type: "options", options: [allow, reject] })]);
      click(button(root, "Allow").querySelector("svg")!);
      expect(onAnswer.mock.calls).toEqual([["q1", { type: "option", optionId: "allow" }]]);
    });

    it("Dismiss cancels, for a permission without options and for a question that cannot be shown", () => {
      const { root, onAnswer } = setup([
        question({ type: "options", options: [] }, { id: "q1" }),
        question({ type: "unsupported", reason: "No." }, { id: "q2" }),
      ]);
      click(button(card(root, "q1"), "Dismiss"));
      wait();
      click(button(card(root, "q2"), "Dismiss"));
      expect(onAnswer.mock.calls).toEqual([
        ["q1", { type: "cancel" }],
        ["q2", { type: "cancel" }],
      ]);
    });

    it("Skip declines a form even while a required field is empty, and never sends the form", () => {
      const { root, onAnswer, onInvalid } = setup([question(formAsk)]);
      const submitted = vi.fn();
      root.addEventListener("submit", submitted);
      click(button(root, "Skip"));
      expect(onAnswer.mock.calls).toEqual([["q1", { type: "decline" }]]);
      expect(onInvalid).not.toHaveBeenCalled();
      expect(submitted).not.toHaveBeenCalled();
    });

    it("Not now declines a page, and Decline a plain confirm", () => {
      const { root, onAnswer } = setup([
        question(urlAsk, { id: "q1" }),
        question({ type: "form", fields: [] }, { id: "q2" }),
      ]);
      click(button(root, "Not now"));
      wait();
      click(button(root, "Decline"));
      expect(onAnswer.mock.calls).toEqual([
        ["q1", { type: "decline" }],
        ["q2", { type: "decline" }],
      ]);
    });

    it("Confirm on a form with no fields answers with no values", () => {
      const { root, onAnswer } = setup([question({ type: "form", fields: [] })]);
      click(button(root, "Confirm"));
      expect(onAnswer.mock.calls).toEqual([["q1", { type: "form", values: {} }]]);
    });

    it("ignores a button that is disabled, and anything that is not an answer control", () => {
      const { root, onAnswer } = setup([question({ type: "options", options: [allow, reject] })]);
      button(root, "Allow").setAttribute("aria-disabled", "true");
      click(button(root, "Allow"));
      click(card(root, "q1").querySelector("[data-part=title]")!);
      const stray = document.createElement("button");
      stray.setAttribute("data-answer-action", "launch");
      card(root, "q1").append(stray);
      click(stray);
      expect(onAnswer).not.toHaveBeenCalled();
    });

    it("leaves answer controls outside any card, and cards outside its root, alone", () => {
      const { root, onAnswer } = setup([question({ type: "options", options: [allow] })]);
      const loose = document.createElement("button");
      loose.setAttribute("data-answer-option", "allow");
      root.append(loose);
      const outside = document.createElement("div");
      outside.innerHTML = draw(question({ type: "options", options: [allow] }, { id: "q7" }));
      document.body.append(outside);
      wait();
      click(loose);
      click(button(outside, "Allow"));
      expect(onAnswer).not.toHaveBeenCalled();
    });
  });

  describe("forms", () => {
    const fill = (root: Element) => {
      field(root, N.name).value = "main";
      field(root, N.checks, "types").checked = true;
      field(root, N.checks, "tests").checked = true;
    };

    it("a sound form reports its values once: what was typed, what was chosen, and untouched defaults", () => {
      const { root, onAnswer, onInvalid } = setup([question(formAsk)]);
      fill(root);
      field(root, N.question_0, "sqlite").checked = true;
      const event = click(button(root, "Send answer"));
      expect(event.defaultPrevented).toBe(false);
      expect(onAnswer.mock.calls).toEqual([
        [
          "q1",
          {
            type: "form",
            values: { question_0: "sqlite", checks: ["types", "tests"], name: "main", port: 5432, seed: true },
          },
        ],
      ]);
      expect(onInvalid).not.toHaveBeenCalled();
    });

    it("sends the reader's own answer when Other is chosen, and false for a switch turned off", () => {
      const { root, onAnswer } = setup([question(formAsk)]);
      fill(root);
      root.querySelector<HTMLInputElement>(`[data-field="${N.question_0}"][data-other]`)!.checked = true;
      root.querySelector<HTMLInputElement>(`[data-field-other="${N.question_0}"]`)!.value = "DuckDB";
      field(root, N.seed).checked = false;
      field(root, N.port).value = "";
      root.querySelector("form")!.requestSubmit();
      expect(onAnswer.mock.calls).toEqual([
        [
          "q1",
          {
            type: "form",
            values: { question_0_custom: "DuckDB", checks: ["types", "tests"], name: "main", seed: false },
          },
        ],
      ]);
    });

    it("never lets the page send the form itself, whatever comes of it", () => {
      const { root } = setup([question(formAsk)], { question: () => undefined });
      const seen: boolean[] = [];
      document.body.addEventListener("submit", (e) => seen.push(e.defaultPrevented), { once: true });
      root.querySelector("form")!.requestSubmit();
      expect(seen).toEqual([true]);
    });

    it("does not answer for a question the app does not know, or one that is not a form", () => {
      const lookup = vi.fn((): ChatQuestion | undefined => undefined);
      const { root, onAnswer, onInvalid } = setup([question(formAsk)], { question: lookup });
      fill(root);
      click(button(root, "Send answer"));
      expect(lookup).toHaveBeenCalledWith("q1");
      lookup.mockReturnValue(question({ type: "options", options: [allow] }));
      wait();
      click(button(root, "Send answer"));
      expect(onAnswer).not.toHaveBeenCalled();
      expect(onInvalid).not.toHaveBeenCalled();
    });

    it("a form with mistakes reports them, answers nothing, and two frames later focuses the first of them", () => {
      const { root, onAnswer, onInvalid } = setup([question(formAsk)]);
      field(root, N.name).value = "ab";
      const before = document.activeElement;
      click(button(root, "Send answer"));
      expect(onAnswer).not.toHaveBeenCalled();
      expect(onInvalid.mock.calls).toEqual([["q1", { checks: "Choose at least 2", name: "At least 3 characters" }]]);
      // not yet: the shell draws the messages first
      expect(document.activeElement).toBe(before);
      frame();
      expect(document.activeElement).toBe(before);
      frame();
      // the first field with a mistake, in the form's order: the group of checks
      expect(document.activeElement).toBe(field(root, N.checks, "types"));
    });

    it("focuses the first mistake even when nobody listens for them", () => {
      const { root } = setup([question(formAsk)], { onInvalid: undefined });
      field(root, N.checks, "types").checked = true;
      field(root, N.checks, "rules").checked = true;
      click(button(root, "Send answer"));
      frame();
      frame();
      expect(document.activeElement).toBe(field(root, N.name));
    });

    it("sends focus to the text box of Other when that is chosen and empty", () => {
      const { root, onInvalid } = setup([question(formAsk)]);
      fill(root);
      root.querySelector<HTMLInputElement>(`[data-field="${N.question_0}"][data-other]`)!.checked = true;
      click(button(root, "Send answer"));
      expect(onInvalid.mock.calls).toEqual([["q1", { question_0: "Type your own answer, or choose something else" }]]);
      frame();
      frame();
      expect(document.activeElement).toBe(root.querySelector(`[data-field-other="${N.question_0}"]`));
    });

    it("can be put right and sent: a mistake never sticks to a control", () => {
      const { root, onAnswer, onInvalid } = setup([question(formAsk)]);
      field(root, N.name).value = "main";
      field(root, N.checks, "types").checked = true;
      click(button(root, "Send answer"));
      expect(onInvalid.mock.calls).toEqual([["q1", { checks: "Choose at least 2" }]]);
      expect(onAnswer).not.toHaveBeenCalled();
      field(root, N.checks, "rules").checked = true;
      click(button(root, "Send answer"));
      expect(onInvalid).toHaveBeenCalledTimes(1);
      expect(onAnswer.mock.calls).toEqual([
        ["q1", { type: "form", values: { checks: ["types", "rules"], name: "main", port: 5432, seed: true } }],
      ]);
    });

    it("reads the fields as the card drew them when the list holds an empty entry", () => {
      const fields = [null, ...schemaFields({ type: "object", properties: { name: { type: "string" } } })];
      const { root, onAnswer } = setup([question({ type: "form", fields } as unknown as ChatAsk)]);
      root.querySelector<HTMLInputElement>('input[type="text"]')!.value = "main";
      root.querySelector("form")!.requestSubmit();
      expect(onAnswer.mock.calls).toEqual([["q1", { type: "form", values: { name: "main" } }]]);
    });

    it("sends once when the form is submitted from a field (Enter), without a button", () => {
      const { root, onAnswer } = setup([question(formAsk)]);
      fill(root);
      root.querySelector("form")!.requestSubmit();
      expect(onAnswer).toHaveBeenCalledTimes(1);
      expect(onAnswer.mock.calls[0][1]).toMatchObject({ type: "form", values: { name: "main" } });
    });

    it("does not move focus when the form is gone, or the controller is, before the frames pass", () => {
      const first = setup([question(formAsk)]);
      click(button(first.root, "Send answer"));
      first.root.querySelector("form")!.remove();
      frame();
      frame();
      expect(document.activeElement).toBe(document.body);
      const second = setup([question(formAsk)]);
      click(button(second.root, "Send answer"));
      expect(vi.getTimerCount()).toBe(1);
      second.off();
      // the frame it was waiting for is given back at once, not left to run into nothing
      expect(vi.getTimerCount()).toBe(0);
      frame();
      frame();
      expect(document.activeElement).toBe(document.body);
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  describe("a page to open", () => {
    const href = "https://github.com/login/oauth/authorize?client_id=abc&state=xyz";
    const opened = () => ended(urlAsk, "awaiting", { status: "queued", answer: { type: "accept" } });

    it("opens first, and reports accept only once the page has been opened", async () => {
      let done!: () => void;
      const order: string[] = [];
      const onOpen = vi.fn((address: string) => {
        order.push(`open ${address}`);
        return new Promise<void>((resolve) => (done = resolve));
      });
      const { root, onAnswer } = setup([question(urlAsk)], { onOpen });
      onAnswer.mockImplementation(() => void order.push("answer"));
      click(button(root, "Open github.com in your browser"));
      await settle();
      expect(order).toEqual([`open ${href}`]);
      expect(onAnswer).not.toHaveBeenCalled();
      done();
      await settle();
      expect(order).toEqual([`open ${href}`, "answer"]);
      expect(onAnswer.mock.calls).toEqual([["q1", { type: "accept" }]]);
    });

    it("an opener that returns nothing counts as opened", () => {
      const onOpen = vi.fn();
      const { root, onAnswer } = setup([question(urlAsk)], { onOpen });
      click(button(root, "Open github.com in your browser"));
      expect(onOpen.mock.calls).toEqual([[href]]);
      expect(onAnswer.mock.calls).toEqual([["q1", { type: "accept" }]]);
    });

    it("answers nothing when opening is refused or fails, and can be tried again", async () => {
      const onOpen = vi.fn<(address: string) => void | Promise<void>>(() => Promise.reject(new Error("refused")));
      const { root, onAnswer } = setup([question(urlAsk)], { onOpen });
      const open = button(root, "Open github.com in your browser");
      click(open);
      await settle();
      onOpen.mockImplementation(() => {
        throw new Error("no shell");
      });
      click(open);
      await settle();
      expect(onOpen).toHaveBeenCalledTimes(2);
      expect(onAnswer).not.toHaveBeenCalled();
      onOpen.mockImplementation(() => undefined);
      click(open);
      expect(onAnswer.mock.calls).toEqual([["q1", { type: "accept" }]]);
    });

    it("without an opener uses a new window that cannot reach back, then reports accept", () => {
      const open = vi.spyOn(window, "open").mockImplementation(() => null);
      const { root, onAnswer } = setup([question(urlAsk)]);
      click(button(root, "Open github.com in your browser"));
      expect(open.mock.calls).toEqual([[href, "_blank", "noopener,noreferrer"]]);
      expect(onAnswer.mock.calls).toEqual([["q1", { type: "accept" }]]);
    });

    it("answers nothing when the window cannot be opened", () => {
      vi.spyOn(window, "open").mockImplementation(() => {
        throw new Error("blocked");
      });
      const { root, onAnswer } = setup([question(urlAsk)]);
      click(button(root, "Open github.com in your browser"));
      expect(onAnswer).not.toHaveBeenCalled();
    });

    it("opens one page per question at a time", async () => {
      let done!: () => void;
      const onOpen = vi.fn(() => new Promise<void>((resolve) => (done = resolve)));
      const { root, onAnswer } = setup([question(urlAsk)], { onOpen });
      const open = button(root, "Open github.com in your browser");
      click(open);
      wait();
      click(open);
      expect(onOpen).toHaveBeenCalledTimes(1);
      done();
      await settle();
      expect(onAnswer).toHaveBeenCalledTimes(1);
    });

    it("answers once when the reader says 'Not now' while the page is still opening", async () => {
      let done!: () => void;
      const onOpen = vi.fn(() => new Promise<void>((resolve) => (done = resolve)));
      const { root, onAnswer } = setup([question(urlAsk)], { onOpen });
      click(button(root, "Open github.com in your browser"));
      await settle();
      click(button(root, "Not now"));
      expect(onAnswer.mock.calls).toEqual([["q1", { type: "decline" }]]);
      done();
      await settle();
      // the page did open, but the question has its answer
      expect(onAnswer.mock.calls).toEqual([["q1", { type: "decline" }]]);
      // and the card can open a page again if it is still there
      wait();
      click(button(root, "Open github.com in your browser"));
      expect(onOpen).toHaveBeenCalledTimes(2);
      done();
      await settle();
      expect(onAnswer.mock.calls).toEqual([
        ["q1", { type: "decline" }],
        ["q1", { type: "accept" }],
      ]);
    });

    it("keeps an open in flight for one question apart from an answer to another", async () => {
      let done!: () => void;
      const onOpen = vi.fn(() => new Promise<void>((resolve) => (done = resolve)));
      const { root, onAnswer } = setup(
        [question(urlAsk, { id: "q1" }), question({ type: "options", options: [allow] }, { id: "q2" })],
        { onOpen },
      );
      click(button(root, "Open github.com in your browser"));
      click(button(root, "Allow"));
      done();
      await settle();
      expect(onAnswer.mock.calls).toEqual([
        ["q2", { type: "option", optionId: "allow" }],
        ["q1", { type: "accept" }],
      ]);
    });

    it("says nothing when the page opens after the controller is gone", async () => {
      let done!: () => void;
      const onOpen = vi.fn(() => new Promise<void>((resolve) => (done = resolve)));
      const { root, onAnswer, off } = setup([question(urlAsk)], { onOpen });
      click(button(root, "Open github.com in your browser"));
      off();
      done();
      await settle();
      expect(onAnswer).not.toHaveBeenCalled();
    });

    it("Open again opens without answering; Dismiss ends the wait", () => {
      const onOpen = vi.fn();
      const { root, onAnswer } = setup([opened()], { onOpen });
      click(button(root, "Open again"));
      expect(onOpen.mock.calls).toEqual([[href]]);
      expect(onAnswer).not.toHaveBeenCalled();
      click(button(root, "Dismiss"));
      expect(onAnswer.mock.calls).toEqual([["q1", { type: "cancel" }]]);
    });

    it.each(["javascript:alert(1)", "file:///etc/passwd", "data:text/html,x", "not an address", ""])(
      "never opens %s, whatever a card carries, and does not answer",
      (address) => {
        const onOpen = vi.fn();
        const open = vi.spyOn(window, "open").mockImplementation(() => null);
        const { root, onAnswer } = setup([question(urlAsk)], { onOpen });
        const accept = button(root, "Open github.com in your browser");
        accept.setAttribute("data-href", address);
        click(accept);
        accept.removeAttribute("data-href");
        click(accept);
        expect(onOpen).not.toHaveBeenCalled();
        expect(open).not.toHaveBeenCalled();
        expect(onAnswer).not.toHaveBeenCalled();
      },
    );
  });

  describe("answers nobody meant", () => {
    const two = () => [
      question({ type: "options", options: [allow, reject] }, { id: "q1" }),
      question({ type: "options", options: [allow, reject] }, { id: "q2" }),
    ];

    it("drops the second click of a double click", () => {
      const { root, onAnswer } = setup(two());
      click(button(card(root, "q1"), "Allow"), 1);
      // the first card has collapsed and the next one's button is under the pointer
      click(button(card(root, "q2"), "Allow"), 2);
      wait();
      click(button(card(root, "q2"), "Allow"), 2);
      expect(onAnswer.mock.calls).toEqual([["q1", { type: "option", optionId: "allow" }]]);
    });

    it("drops any answer within 400 ms of the last one, and takes it after", () => {
      const { root, onAnswer } = setup(two());
      click(button(card(root, "q1"), "Allow"));
      wait(ANSWER_GUARD_MS - 1);
      click(button(card(root, "q2"), "Reject"));
      expect(onAnswer).toHaveBeenCalledTimes(1);
      wait(1);
      click(button(card(root, "q2"), "Reject"));
      expect(onAnswer.mock.calls).toEqual([
        ["q1", { type: "option", optionId: "allow" }],
        ["q2", { type: "option", optionId: "reject" }],
      ]);
    });

    it("drops an answer to a card that has just appeared, including one drawn with the controller", async () => {
      const root = document.createElement("div");
      root.innerHTML = draw(question({ type: "options", options: [allow] }, { id: "q1" }));
      document.body.append(root);
      const onAnswer = vi.fn();
      disposers.push(attachQuestion(root, { onAnswer, question: (id) => findQuestion(known, id) }));
      wait(ANSWER_GUARD_MS - 1);
      click(button(root, "Allow"));
      expect(onAnswer).not.toHaveBeenCalled();
      wait(1);
      // a second card arrives above the pointer
      root.insertAdjacentHTML("afterbegin", draw(question({ type: "options", options: [reject] }, { id: "q2" })));
      await settle();
      wait(ANSWER_GUARD_MS - 1);
      click(button(root, "Reject"));
      click(button(root, "Allow"));
      expect(onAnswer).not.toHaveBeenCalled();
      wait(1);
      click(button(root, "Reject"));
      expect(onAnswer.mock.calls).toEqual([["q2", { type: "option", optionId: "reject" }]]);
    });

    it("drops an answer to a card that has just been drawn deep inside the root: in a list, in a tool's block", async () => {
      const { root, onAnswer } = setup([]);
      root.innerHTML = '<ol><li><div data-part="questions"></div></li></ol>';
      await settle();
      wait();
      root
        .querySelector("[data-part=questions]")!
        .insertAdjacentHTML("beforeend", draw(question({ type: "options", options: [allow] }, { id: "q5" })));
      await settle();
      wait(ANSWER_GUARD_MS - 1);
      click(button(root, "Allow"));
      expect(onAnswer).not.toHaveBeenCalled();
      wait(1);
      click(button(root, "Allow"));
      expect(onAnswer.mock.calls).toEqual([["q5", { type: "option", optionId: "allow" }]]);
    });

    it("drops an answer right after another card lost its controls without an answer: what was below has moved up", async () => {
      const { root, onAnswer } = setup(two());
      // the agent withdrew the first question: its card is now one line, the second stands where it was
      card(root, "q1").innerHTML = '<p data-part="outcome" tabindex="-1">Withdrawn</p>';
      await settle();
      wait(ANSWER_GUARD_MS - 1);
      click(button(card(root, "q2"), "Allow"));
      expect(onAnswer).not.toHaveBeenCalled();
      wait(1);
      click(button(card(root, "q2"), "Allow"));
      expect(onAnswer.mock.calls).toEqual([["q2", { type: "option", optionId: "allow" }]]);
      // a whole card taken out of the page counts the same
      root.insertAdjacentHTML("beforeend", draw(question({ type: "options", options: [reject] }, { id: "q3" })));
      root.insertAdjacentHTML("afterbegin", draw(question({ type: "options", options: [allow] }, { id: "q4" })));
      await settle();
      wait();
      card(root, "q4").remove();
      await settle();
      click(button(card(root, "q3"), "Reject"));
      expect(onAnswer).toHaveBeenCalledTimes(1);
    });

    it("drops a press on a button that has just been put into a card that was already there", async () => {
      const { root, onAnswer } = setup([question(urlAsk)]);
      // as when a page has been opened: the card stays, its buttons are new
      const actions = card(root, "q1").querySelector("[data-part=actions]")!;
      actions.insertAdjacentHTML("beforeend", '<button type="button" data-answer-action="cancel">Dismiss</button>');
      await settle();
      wait(ANSWER_GUARD_MS - 1);
      click(button(root, "Dismiss"));
      expect(onAnswer).not.toHaveBeenCalled();
      wait(1);
      click(button(root, "Dismiss"));
      expect(onAnswer.mock.calls).toEqual([["q1", { type: "cancel" }]]);
    });

    it("is not set off by anything else that is drawn: a message, or the errors of a form", async () => {
      const { root, onAnswer } = setup([question({ type: "options", options: [allow] })]);
      root.insertAdjacentHTML("beforeend", "<p>The agent says more.</p><div><span>and more</span></div>");
      card(root, "q1").insertAdjacentHTML("beforeend", '<p data-part="error">Wrong</p>');
      await settle();
      // nor by such things going away again
      root.lastElementChild!.remove();
      card(root, "q1").querySelector("[data-part=error]")!.remove();
      await settle();
      click(button(root, "Allow"));
      expect(onAnswer).toHaveBeenCalledTimes(1);
    });

    it("stops a double click and a quick second press on Send answer from sending the form", () => {
      const { root, onAnswer, onInvalid } = setup([question(formAsk)]);
      const send = button(root, "Send answer");
      const second = click(send, 2);
      expect(second.defaultPrevented).toBe(true);
      expect(onInvalid).not.toHaveBeenCalled();
      // a form sent right after another question was answered
      root.insertAdjacentHTML("beforeend", draw(question({ type: "options", options: [allow] }, { id: "q2" })));
      wait();
      click(button(card(root, "q2"), "Allow"));
      field(root, N.name).value = "main";
      const seen: boolean[] = [];
      document.body.addEventListener("submit", (e) => seen.push(e.defaultPrevented), { once: true });
      root.querySelector("form")!.requestSubmit();
      expect(onInvalid).not.toHaveBeenCalled();
      expect(onAnswer).toHaveBeenCalledTimes(1);
      // dropped, but still never the page's to send
      expect(seen).toEqual([true]);
    });

    it("does not send a form through a Send answer that is marked disabled", () => {
      const { root, onAnswer, onInvalid } = setup([question(formAsk)]);
      const send = button(root, "Send answer");
      send.setAttribute("aria-disabled", "true");
      expect(click(send).defaultPrevented).toBe(true);
      expect(onInvalid).not.toHaveBeenCalled();
      send.removeAttribute("aria-disabled");
      click(send);
      expect(onInvalid).toHaveBeenCalledTimes(1);
      expect(onAnswer).not.toHaveBeenCalled();
    });

    it("cancels a held Enter on a card's buttons and fields, but not in a text area or outside a card", () => {
      const { root } = setup([question(formAsk)]);
      const press = (el: Element, init: KeyboardEventInit) => {
        const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
        el.dispatchEvent(event);
        return event.defaultPrevented;
      };
      const send = button(root, "Send answer");
      expect(press(send, { key: "Enter", repeat: true })).toBe(true);
      expect(press(send, { key: "Enter" })).toBe(false);
      expect(press(field(root, N.name), { key: "Enter", repeat: true })).toBe(true);
      // holding a letter or the space bar is typing
      expect(press(field(root, N.name), { key: " ", repeat: true })).toBe(false);
      expect(press(field(root, N.name), { key: "a", repeat: true })).toBe(false);
      const area = document.createElement("textarea");
      root.querySelector("form")!.append(area);
      expect(press(area, { key: "Enter", repeat: true })).toBe(false);
      const outside = document.createElement("button");
      root.append(outside);
      expect(press(outside, { key: "Enter", repeat: true })).toBe(false);
    });
  });

  describe("cards that come and go", () => {
    it("serves a card that is added after it was attached", async () => {
      const { root, onAnswer } = setup([]);
      root.insertAdjacentHTML("beforeend", draw(question({ type: "options", options: [allow] }, { id: "q3" })));
      await settle();
      wait();
      click(button(root, "Allow"));
      expect(onAnswer.mock.calls).toEqual([["q3", { type: "option", optionId: "allow" }]]);
    });

    it("serves a card that was removed and drawn again, once", async () => {
      const { root, onAnswer } = setup([question(formAsk)]);
      const html = root.innerHTML;
      root.innerHTML = "";
      await settle();
      root.innerHTML = html;
      await settle();
      wait();
      click(button(root, "Skip"));
      expect(onAnswer.mock.calls).toEqual([["q1", { type: "decline" }]]);
    });

    it("serves a single card when the root is the card itself", () => {
      const host = document.createElement("div");
      host.innerHTML = draw(question(formAsk));
      document.body.append(host);
      const section = host.firstElementChild as HTMLElement;
      const onAnswer = vi.fn();
      disposers.push(attachQuestion(section, { onAnswer, question: (id) => findQuestion(known, id) }));
      // drawn together with its controller: it has not been read yet
      click(button(section, "Skip"));
      expect(onAnswer).not.toHaveBeenCalled();
      wait();
      click(button(section, "Skip"));
      expect(onAnswer.mock.calls).toEqual([["q1", { type: "decline" }]]);
    });

    it("reads handlers when they are needed, so they can change after attaching", () => {
      const { root, onAnswer, handlers } = setup([question({ type: "options", options: [allow] })]);
      const later = vi.fn();
      handlers.onAnswer = later;
      click(button(root, "Allow"));
      expect(onAnswer).not.toHaveBeenCalled();
      expect(later).toHaveBeenCalledTimes(1);
    });

    it("answers once when a controller around it serves the same cards", () => {
      const { root, onAnswer } = setup([
        question({ type: "options", options: [allow] }, { id: "q1" }),
        question(formAsk, { id: "q2" }),
      ]);
      const outer = vi.fn();
      const outerInvalid = vi.fn();
      disposers.push(
        attachQuestion(document.body, {
          onAnswer: outer,
          onInvalid: outerInvalid,
          question: (id) => findQuestion(known, id),
        }),
      );
      wait();
      click(button(root, "Allow"));
      wait();
      click(button(root, "Send answer"));
      expect(onAnswer).toHaveBeenCalledTimes(1);
      expect(outer).not.toHaveBeenCalled();
      expect(outerInvalid).not.toHaveBeenCalled();
    });
  });

  describe("cleanup", () => {
    it("removes every listener it added and stops watching the page", async () => {
      const root = document.createElement("div");
      root.innerHTML =
        draw(question({ type: "options", options: [allow] }, { id: "q1" })) + draw(question(formAsk, { id: "q2" }));
      document.body.append(root);
      const added: [string, unknown][] = [];
      const removed: [string, unknown][] = [];
      const add = root.addEventListener.bind(root);
      const remove = root.removeEventListener.bind(root);
      root.addEventListener = ((type: string, listener: EventListener, options?: boolean | AddEventListenerOptions) => {
        added.push([type, listener]);
        add(type, listener, options);
      }) as typeof root.addEventListener;
      root.removeEventListener = ((type: string, listener: EventListener, options?: boolean | EventListenerOptions) => {
        removed.push([type, listener]);
        remove(type, listener, options);
      }) as typeof root.removeEventListener;
      const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");
      const onAnswer = vi.fn();
      const onInvalid = vi.fn();
      const off = attachQuestion(root, { onAnswer, onInvalid, question: (id) => findQuestion(known, id) });
      expect(added.map(([type]) => type).sort()).toEqual(["click", "keydown", "submit"]);
      wait();
      off();
      expect(removed).toEqual(expect.arrayContaining(added));
      expect(removed).toHaveLength(added.length);
      expect(disconnect).toHaveBeenCalledTimes(1);

      click(button(root, "Allow"));
      const seen: boolean[] = [];
      root.addEventListener("submit", (e) => {
        seen.push(e.defaultPrevented);
        e.preventDefault();
      });
      click(button(root, "Send answer"));
      const key = new KeyboardEvent("keydown", { key: "Enter", repeat: true, bubbles: true, cancelable: true });
      button(root, "Allow").dispatchEvent(key);
      expect(onAnswer).not.toHaveBeenCalled();
      expect(onInvalid).not.toHaveBeenCalled();
      expect(seen).toEqual([false]);
      expect(key.defaultPrevented).toBe(false);
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});

/* ── with the store ── */

describe("a card and the store", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("every answer a card can give is one the store takes, once, and the card ends as the store says", async () => {
    vi.useFakeTimers();
    vi.spyOn(window, "open").mockImplementation(() => null);
    const chat = createChat();
    const root = document.createElement("div");
    document.body.append(root);
    const draw = () => {
      root.innerHTML = chat
        .get()
        .items.map((item) => (item.kind === "question" ? toHtml(chatQuestion({ question: item, idPrefix: P })) : ""))
        .join("");
    };
    const taken: [string, boolean][] = [];
    const off = attachQuestion(root, {
      onAnswer: (id, answer) => {
        taken.push([answer.type, chat.answer(id, answer)]);
        draw();
      },
      question: (id) => findQuestion(chat.get().items, id),
    });
    const number = schemaFields({ type: "object", properties: { n: { type: "integer", default: 3 } } });
    const needed = schemaFields({ type: "object", properties: { n: { type: "string" } }, required: ["n"] });
    const hidden = schemaFields({ type: "object", properties: { n: { type: "object" } }, required: ["n"] });
    const page: ChatAsk = { type: "url", url: "https://a.example/x", host: "a.example" };
    const cases: [ChatAsk, string, string, string][] = [
      [{ type: "options", options: [allow, reject] }, "Reject", "option", "Rejected"],
      [{ type: "options", options: [] }, "Dismiss", "cancel", "Cancelled"],
      [{ type: "form", fields: [] }, "Confirm", "form", "Confirmed"],
      [{ type: "form", fields: [] }, "Decline", "decline", "Declined"],
      [{ type: "form", fields: number }, "Send answer", "form", "Answered"],
      [{ type: "form", fields: needed }, "Skip", "decline", "Skipped"],
      [{ type: "form", fields: hidden }, "Skip", "decline", "Skipped"],
      [page, "Open a.example in your browser", "accept", "Waiting for the page"],
      [page, "Not now", "decline", "Skipped"],
      [{ type: "url", url: "ftp://a.example/x", host: "a.example" }, "Dismiss", "cancel", "Cancelled"],
      [{ type: "unsupported", reason: "No." }, "Dismiss", "cancel", "Cancelled"],
    ];
    for (const [ask, press, type, word] of cases) {
      const asked = chat.ask({ title: "Asked", ask }, { turn: null });
      draw();
      await Promise.resolve();
      vi.advanceTimersByTime(ANSWER_GUARD_MS);
      const find = () => root.querySelector<HTMLElement>(`[data-question="${asked.id}"]`)!;
      const control = [...find().querySelectorAll("button")].find((el) => el.textContent?.trim() === press);
      expect(control, press).toBeDefined();
      control!.click();
      expect(taken.splice(0), press).toEqual([[type, true]]);
      expect(find().textContent, press).toContain(word);
      expect(find().querySelectorAll("[data-answer-option], form").length).toBe(0);
    }
    // the page that was opened is still waiting, and can be dismissed
    const waiting = root.querySelector<HTMLElement>('[data-outcome="awaiting"]')!;
    vi.advanceTimersByTime(ANSWER_GUARD_MS);
    [...waiting.querySelectorAll("button")].find((el) => el.textContent?.trim() === "Dismiss")!.click();
    expect(taken).toEqual([["cancel", true]]);
    expect(root.querySelectorAll("button")).toHaveLength(0);
    off();
  });
});
