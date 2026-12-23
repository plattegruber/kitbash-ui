// @vitest-environment jsdom
// The chat components mounted in both shells, with identical expectations: the bindings that read a store, the
// thread, a question on its own, the plan, the composer, and a whole chat driven by an ACP session.
import { act, StrictMode, useEffect, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createRawSnippet, flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { connectAcpChat, createAcpChat, type AcpChat, type AcpPort } from "../src/core/chat/acp-chat";
import type { ChatSource } from "../src/core/chat/chat";
import {
  answeredQuestion,
  appendChunk,
  createChatState,
  decisionQuestion,
  endTurn,
  openQuestion,
  settleQuestion,
  startTurn,
  upsertMessage,
  upsertMessages,
  upsertTool,
  type ChatAnswer,
  type ChatQuestion as Question,
  type ChatState,
} from "../src/core/chat/chat-model";
import { createChat } from "../src/core/chat/chat-store";
import { questionCard, questionControl } from "../src/core/chat/chat-thread";
import type { SchemaField } from "../src/core/ui/schema-fields";
import { Chat, type ChatProps } from "../src/react/chat";
import { ChatComposer, type ChatComposerProps } from "../src/react/chat-composer";
import { ChatPlan } from "../src/react/chat-plan";
import { ChatQuestion, type ChatQuestionProps } from "../src/react/chat-question";
import { ChatThread, type ChatThreadProps } from "../src/react/chat-thread";
import { useChat } from "../src/react/use-chat";
import SvelteChat from "../src/svelte/Chat.svelte";
import SvelteChatComposer from "../src/svelte/ChatComposer.svelte";
import SvelteChatPlan from "../src/svelte/ChatPlan.svelte";
import SvelteChatQuestion from "../src/svelte/ChatQuestion.svelte";
import SvelteChatThread from "../src/svelte/ChatThread.svelte";
import ChatComposerBound from "./fixtures/ChatComposerBound.svelte";
import ChatDraftHost from "./fixtures/ChatDraftHost.svelte";
import ChatHost from "./fixtures/ChatHost.svelte";
import ChatStoreHost from "./fixtures/ChatStoreHost.svelte";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SHELLS = ["react", "svelte"] as const;
type Shell = (typeof SHELLS)[number];

/* ── the page: clocks, what the frameworks say, and everything a component could leave behind ── */

interface Heard {
  target: EventTarget;
  type: string;
  listener: unknown;
  capture: boolean;
}
/**
 * Listeners added and not yet removed, observers still observing, timers and animation frames still to come: a
 * component that is gone must have none of them.
 */
const page = {
  listeners: [] as Heard[],
  observers: new Set<object>(),
  /** Timers and frames that have neither run nor been cancelled, by handle, each with the call that asked for it. */
  timers: new Map<unknown, string>(),
  watching: false,
};
/** The timers and frames the page's own code is still waiting for. */
const waiting = () => [...page.timers.values()];
const TIMERS = [
  ["setTimeout", "clearTimeout"],
  ["setInterval", "clearInterval"],
  ["requestAnimationFrame", "cancelAnimationFrame"],
] as const;
const captureOf = (options: unknown) =>
  typeof options === "boolean" ? options : typeof options === "object" && options !== null && "capture" in options;

const cleanups: (() => void)[] = [];
let errors: MockInstance<typeof console.error>;
let warnings: MockInstance<typeof console.warn>;

beforeEach(() => {
  vi.useFakeTimers();
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
  warnings = vi.spyOn(console, "warn").mockImplementation(() => {});
  page.listeners = [];
  page.observers = new Set();
  page.timers = new Map();
  page.watching = false;

  // over the fake clock: who is waiting for a timer or a frame, and for which
  const scope = globalThis as unknown as Record<string, (...args: unknown[]) => unknown>;
  for (const [set, clear] of TIMERS) {
    const start = scope[set];
    const stop = scope[clear];
    scope[set] = (fn, ...rest) => {
      const from = new Error().stack?.split("\n")[2] ?? "";
      let handle: unknown;
      handle = start(
        (...args: unknown[]) => {
          if (set !== "setInterval") page.timers.delete(handle);
          return (fn as (...args: unknown[]) => unknown)(...args);
        },
        ...rest,
      );
      // jsdom keeps house with timers of its own (the selection, where focus goes): they are not the page's
      if (!from.includes("node_modules/jsdom/")) page.timers.set(handle, `${set} ${from.trim()}`);
      return handle;
    };
    scope[clear] = (handle) => {
      page.timers.delete(handle);
      return stop(handle);
    };
  }

  const add = EventTarget.prototype.addEventListener;
  const remove = EventTarget.prototype.removeEventListener;
  vi.spyOn(EventTarget.prototype, "addEventListener").mockImplementation(function (
    this: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ) {
    const capture = captureOf(options) === true;
    const known = page.listeners.some(
      (l) => l.target === this && l.type === type && l.listener === listener && l.capture === capture,
    );
    if (page.watching && listener && !known) page.listeners.push({ target: this, type, listener, capture });
    return add.call(this, type, listener, options);
  });
  vi.spyOn(EventTarget.prototype, "removeEventListener").mockImplementation(function (
    this: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions,
  ) {
    const capture = captureOf(options) === true;
    page.listeners = page.listeners.filter(
      (l) => !(l.target === this && l.type === type && l.listener === listener && l.capture === capture),
    );
    return remove.call(this, type, listener, options);
  });

  const Mutations = globalThis.MutationObserver;
  vi.stubGlobal(
    "MutationObserver",
    class extends Mutations {
      observe(target: Node, options?: MutationObserverInit) {
        page.observers.add(this);
        super.observe(target, options);
      }
      disconnect() {
        page.observers.delete(this);
        super.disconnect();
      }
    },
  );
  // jsdom has no ResizeObserver: one that only says whether it is still observing
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {
        page.observers.add(this);
      }
      unobserve() {}
      disconnect() {
        page.observers.delete(this);
      }
    },
  );
});
afterEach(() => {
  cleanups.splice(0).forEach((fn) => fn());
  document.body.innerHTML = "";
  // neither framework has anything to say about a chat: checked for every test here
  const said = [...errors.mock.calls, ...warnings.mock.calls].map((call) => String(call[0]).slice(0, 300));
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  expect(said).toEqual([]);
});

/** One animation frame (or several) for both frameworks. */
const frame = (times = 1) => {
  for (let i = 0; i < times; i++) {
    act(() => void vi.advanceTimersByTime(16));
    // what a frame changed is drawn before the next one comes, as in a page
    flushSync();
  }
};
/** Lets promises and observers that are due run. */
const settle = async () => {
  for (let i = 0; i < 3; i++) await act(async () => void (await Promise.resolve()));
  flushSync();
};
/** Past the guard that drops a press too soon after a card appeared or an answer was given. */
const wait = (ms = 400) => {
  act(() => void vi.advanceTimersByTime(ms));
  flushSync();
};

const host = () => document.body.appendChild(document.createElement("div"));

interface Mounted<P> {
  el: HTMLElement;
  /** Renders again with some props replaced, as a parent would. */
  set(next: Partial<P>): void;
  unmount(): void;
}

function react<P extends object>(
  view: (props: P) => ReactNode,
  initial: P,
  { strict = false }: { strict?: boolean } = {},
): Mounted<P> {
  const el = host();
  let props = initial;
  let root!: Root;
  const tree = () => (strict ? <StrictMode>{view(props)}</StrictMode> : view(props));
  act(() => void (root = createRoot(el)));
  // React listens on its root for good: what is counted is what the components add
  page.watching = true;
  act(() => root.render(tree()));
  let gone = false;
  const off = () => {
    if (gone) return;
    gone = true;
    act(() => root.unmount());
  };
  cleanups.push(off);
  return {
    el,
    set(next) {
      props = { ...props, ...next };
      act(() => root.render(tree()));
    },
    unmount: off,
  };
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function svelte<P extends object>(component: any, initial: P): Mounted<P> {
  const el = host();
  page.watching = true;
  const props = { component, initial: initial as Record<string, unknown> };
  const instance = mount(ChatHost, { target: el, props }) as { set(next: Partial<P>): void };
  flushSync();
  let gone = false;
  const off = () => {
    if (gone) return;
    gone = true;
    void unmount(instance);
    flushSync();
  };
  cleanups.push(off);
  return {
    el,
    set(next) {
      instance.set(next);
      flushSync();
    },
    unmount: off,
  };
}

/** Props as both shells take them: the React spelling, with `className` handed to Svelte under its own name. */
const forSvelte = <P extends { className?: string }>(props: P) => {
  if (!("className" in props)) return props;
  const { className, ...rest } = props;
  return { ...rest, class: className };
};
/** A Svelte component mounted with the props of its React twin. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function twin<P extends { className?: string }>(component: any, props: P): Mounted<P> {
  const at = svelte<object>(component, forSvelte(props));
  return { ...at, set: (next) => at.set(forSvelte(next)) };
}

const mountChat = (shell: Shell, props: ChatProps, options?: { strict?: boolean }): Mounted<ChatProps> =>
  shell === "react"
    ? react(
        (p: ChatProps) => (
          <div className="h-96">
            <Chat {...p} />
          </div>
        ),
        props,
        options,
      )
    : twin(SvelteChat, props);
/** A Svelte chat whose parent passes each prop on its own (`bound`: `bind:draft`), as an app does. */
function mountDraftChat(props: ChatProps & { bound?: boolean }): Mounted<ChatProps> & { draft(): string | undefined } {
  const el = host();
  page.watching = true;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const instance = mount(ChatDraftHost, { target: el, props: forSvelte(props) as any }) as {
    setState(next: ChatState): void;
    setDraft(next: string | undefined): void;
    get(): string | undefined;
  };
  flushSync();
  let gone = false;
  const off = () => {
    if (gone) return;
    gone = true;
    void unmount(instance);
    flushSync();
  };
  cleanups.push(off);
  return {
    el,
    set(next) {
      if (next.state) instance.setState(next.state);
      if ("draft" in next) instance.setDraft(next.draft);
      flushSync();
    },
    unmount: off,
    draft: () => instance.get(),
  };
}
const mountThread = (shell: Shell, props: ChatThreadProps, options?: { strict?: boolean }): Mounted<ChatThreadProps> =>
  shell === "react"
    ? react((p: ChatThreadProps) => <ChatThread {...p} />, props, options)
    : twin(SvelteChatThread, props);
const mountQuestion = (shell: Shell, props: ChatQuestionProps): Mounted<ChatQuestionProps> =>
  shell === "react" ? react((p: ChatQuestionProps) => <ChatQuestion {...p} />, props) : twin(SvelteChatQuestion, props);
const mountComposer = (shell: Shell, props: ChatComposerProps): Mounted<ChatComposerProps> =>
  shell === "react" ? react((p: ChatComposerProps) => <ChatComposer {...p} />, props) : twin(SvelteChatComposer, props);

/* ── a page as a reader meets it ── */

const $ = <T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string): T => {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`nothing matches ${selector}`);
  return found;
};
const button = (root: ParentNode, name: string): HTMLButtonElement => {
  const found = [...root.querySelectorAll("button")].filter(
    (b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").trim() === name,
  );
  if (found.length !== 1) throw new Error(`${found.length} buttons named "${name}"`);
  return found[0];
};
const card = (root: ParentNode, id: string) => {
  const found = questionCard(root, id);
  if (!found) throw new Error(`no question ${id}`);
  return found;
};
const textOf = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();

/** Types into a control the way a reader does: the value, then the event both frameworks listen for. */
function type(control: HTMLInputElement | HTMLTextAreaElement, text: string) {
  const proto = control instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const before = control.value;
  act(() => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(control, before + text);
    control.setSelectionRange(control.value.length, control.value.length);
    control.dispatchEvent(new InputEvent("input", { bubbles: true, data: text, inputType: "insertText" }));
  });
  flushSync();
}
/** A key pressed on whatever has focus. Returns whether the page let the key do its own work. */
function press(key: string, more: KeyboardEventInit = {}): boolean {
  const target = document.activeElement ?? document.body;
  let free = true;
  act(() => {
    free = target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...more }));
    target.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true, cancelable: true, ...more }));
  });
  flushSync();
  return free;
}
/**
 * Enter or Space on the button that has focus. jsdom does not turn the key into a click as a browser does, so the
 * click is sent here, as the keyboard sends it: with no pointer and no count.
 */
function activate(key: "Enter" | " " = "Enter") {
  const target = document.activeElement as HTMLElement;
  if (press(key)) {
    act(() => void target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 0 })));
    flushSync();
  }
}
/** A press of the mouse on a button: it takes focus, then clicks once. */
function click(target: HTMLElement) {
  act(() => {
    target.focus();
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
  });
  flushSync();
}
/** Moves focus the way Tab does in a page: to the next thing that can take it, in document order. */
function tab(back = false) {
  const stops = [
    ...document.querySelectorAll<HTMLElement>(
      "a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex='-1'])",
    ),
  ].filter(
    (el) => !el.hasAttribute("disabled") && el.tabIndex >= 0 && !el.closest("details:not([open]) > :not(summary)"),
  );
  const at = stops.indexOf(document.activeElement as HTMLElement);
  const next = stops[at + (back ? -1 : 1)];
  if (!next) throw new Error("no further tab stop");
  act(() => next.focus());
  flushSync();
  return next;
}

/* ── the same page in two shells ── */

const ID_REFS = [
  "for",
  "aria-labelledby",
  "aria-describedby",
  "aria-controls",
  "aria-owns",
  "aria-errormessage",
  "aria-activedescendant",
  "popovertarget",
  "list",
  "form",
];
/**
 * A page as lines of text, one element or text each, for comparing two shells element for element. Attributes are
 * sorted, ids that a framework made up are numbered in the order they appear, comments (the frameworks' own
 * markers) are left out, and what a control holds is written beside it.
 */
function serialise(root: Element): string[] {
  const ids = new Map<string, string>();
  for (const el of root.querySelectorAll("[id]")) if (!ids.has(el.id)) ids.set(el.id, `ID${ids.size + 1}`);
  const names = new Map<string, string>();
  const lines: string[] = [];
  const walk = (node: Node, depth: number) => {
    const pad = "  ".repeat(depth);
    let words = "";
    const flush = () => {
      const said = words.replace(/\s+/g, " ").trim();
      if (said !== "") lines.push(`${pad}"${said}"`);
      words = "";
    };
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) words += child.nodeValue;
      if (!(child instanceof Element)) continue;
      flush();
      const attrs = [...child.attributes]
        .map(({ name, value }) => {
          let shown = value;
          if (name === "id") shown = ids.get(value) ?? value;
          else if (ID_REFS.includes(name))
            shown = value
              .split(/\s+/)
              .map((ref) => ids.get(ref) ?? ref)
              .join(" ");
          else if (name === "name") {
            // a group of radios is named after the id a framework made up: numbered like the ids
            if (!names.has(value)) names.set(value, `NAME${names.size + 1}`);
            shown = names.get(value)!;
          } else if (name === "class") shown = value.split(/\s+/).filter(Boolean).join(" ");
          else if (name === "style") shown = (child as HTMLElement).style.cssText;
          return shown === "" ? name : `${name}="${shown}"`;
        })
        // the namespace of drawn elements is theirs either way: only one shell writes it out as an attribute too
        .filter((attr) => !attr.startsWith("xmlns="))
        .sort();
      const held: string[] = [];
      if (child instanceof HTMLTextAreaElement || child instanceof HTMLSelectElement)
        held.push(`{value=${child.value}}`);
      if (child instanceof HTMLInputElement)
        held.push(
          child.type === "checkbox" || child.type === "radio" ? `{checked=${child.checked}}` : `{value=${child.value}}`,
        );
      if (child instanceof HTMLDetailsElement) held.push(`{open=${child.open}}`);
      if (child === document.activeElement) held.push("{focus}");
      lines.push(`${pad}<${[child.localName, ...attrs, ...held].join(" ")}>`);
      // a text area's text is its value
      if (!(child instanceof HTMLTextAreaElement)) walk(child, depth + 1);
    }
    flush();
  };
  walk(root, 0);
  return lines;
}

/* ── an agent, scripted: the JSON an ACP agent sends, and what it is sent ── */

const SESSION = "sess_1";
const update = (body: Record<string, unknown>) => ({ sessionId: SESSION, update: body });
const says = (text: string, messageId = "msg_1") =>
  update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text }, messageId });
const thinks = (text: string, messageId = "th_1") =>
  update({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text }, messageId });
const PERMISSION = {
  sessionId: SESSION,
  toolCall: {
    toolCallId: "call_1",
    title: "Run `git push --force`",
    kind: "execute",
    status: "pending",
    rawInput: { command: "git push --force" },
  },
  options: [
    { optionId: "allow", name: "Allow", kind: "allow_once" },
    { optionId: "always", name: "Always allow", kind: "allow_always" },
    { optionId: "reject", name: "Reject", kind: "reject_once" },
  ],
};
const FORM = {
  mode: "form",
  sessionId: SESSION,
  message: "Which branch should this go to?",
  requestedSchema: {
    type: "object",
    properties: {
      branch: { type: "string", title: "Branch name", description: "A new branch is made if there is none." },
      draft: { type: "boolean", title: "Open as a draft", default: false },
    },
    required: ["branch"],
  },
};
const CONFIRM = { mode: "form", sessionId: SESSION, message: "Delete the branch?", requestedSchema: {} };
const PAGE = {
  mode: "url",
  sessionId: SESSION,
  elicitationId: "elic_42",
  url: "https://example.com/authorize?state=abc",
  message: "Sign in to the registry",
};
const OPTIONS = [
  {
    id: "mode",
    name: "Mode",
    category: "mode",
    type: "select",
    currentValue: "ask",
    options: [
      { value: "ask", name: "Ask first" },
      { value: "code", name: "Write code" },
    ],
  },
  {
    id: "model",
    name: "Model",
    category: "model",
    type: "select",
    currentValue: "large",
    options: [
      { value: "large", name: "Large" },
      { value: "small", name: "Small" },
    ],
  },
];

interface Wired extends ChatSource<ChatState> {
  onSubmit: (text: string) => unknown;
  onStop: () => void;
  onAnswer: (questionId: string, answer: ChatAnswer) => void;
  onOptionChange: (optionId: string, value: string) => void;
  onOpen: (href: string) => void;
}
/** A chat on a connection whose other end is the test: what was sent is kept, and the prompt is answered by hand. */
function connect() {
  const chat = createAcpChat();
  const requests: { method: string; params: unknown }[] = [];
  const notes: { method: string; params: unknown }[] = [];
  let answerPrompt: ((result: unknown) => void) | undefined;
  const port: AcpPort = {
    request(method, params) {
      requests.push({ method, params });
      if (method === "session/prompt") return new Promise((resolve) => void (answerPrompt = resolve));
      return Promise.resolve({});
    },
    notify(method, params) {
      notes.push({ method, params });
      return Promise.resolve();
    },
  };
  const link = connectAcpChat(chat, port);
  const opened: string[] = [];
  /** How many listeners the page has on the store right now. */
  let listening = 0;
  chat.start(
    { sessionId: SESSION, configOptions: OPTIONS } as Parameters<AcpChat["start"]>[0],
    { agentInfo: { name: "claude-code", title: "Claude" } } as Parameters<AcpChat["start"]>[1],
  );
  const wired: Wired = {
    get: chat.get,
    subscribe(listener) {
      listening++;
      const off = chat.subscribe(listener);
      let on = true;
      return () => {
        if (on) listening--;
        on = false;
        off();
      };
    },
    onSubmit: (text) => link.send(text),
    onStop: () => link.stop(),
    onAnswer: (id, answer) => void chat.answer(id, answer),
    onOptionChange: (id, value) => void link.setOption(id, value),
    onOpen: (href) => void opened.push(href),
  };
  return {
    chat,
    wired,
    requests,
    notes,
    opened,
    listening: () => listening,
    /** The agent ends the turn: the answer to `session/prompt`. */
    end: (stopReason = "end_turn") => answerPrompt?.({ stopReason }),
    update: (body: unknown) => chat.sessionUpdate(body as Parameters<AcpChat["sessionUpdate"]>[0]),
    permission: (body: unknown = PERMISSION) =>
      chat.requestPermission(body as Parameters<AcpChat["requestPermission"]>[0]),
    elicit: (body: unknown) => chat.elicit(body as Parameters<AcpChat["elicit"]>[0]),
  };
}

/** The React page that reads a store with `useChat`, the way the Svelte fixture reads it with `chatState`. */
function StoreHost({ wired, label, onRead, onRender }: StoreHostProps) {
  const state = useChat(wired);
  onRender?.();
  useEffect(() => void onRead?.(), [state, onRead]);
  return (
    <div className="h-96">
      <Chat
        state={state}
        label={label}
        onSubmit={(text) => wired.onSubmit(text)}
        onStop={() => wired.onStop()}
        onAnswer={(id, answer) => wired.onAnswer(id, answer)}
        onOptionChange={wired.onOptionChange}
        onOpen={wired.onOpen}
      />
    </div>
  );
}
interface StoreHostProps {
  wired: Wired;
  label: string;
  /** Called each time what was read from the store changed. */
  onRead?: () => void;
  /** Called each time the host renders (React only). */
  onRender?: () => void;
}
interface StoreMounted {
  el: HTMLElement;
  /** Puts another store in this one's place on the same component. */
  swap(next: Wired): void;
  unmount(): void;
}
function mountStore(shell: Shell, props: StoreHostProps, options?: { strict?: boolean }): StoreMounted {
  if (shell === "react") {
    const at = react((p: StoreHostProps) => <StoreHost {...p} />, props, options);
    return { el: at.el, swap: (wired) => at.set({ wired }), unmount: at.unmount };
  }
  const el = host();
  page.watching = true;
  const instance = mount(ChatStoreHost, {
    target: el,
    props: { initial: props.wired, label: props.label, onRead: props.onRead ?? (() => {}) },
  }) as { swap(next: Wired): void };
  flushSync();
  let gone = false;
  const off = () => {
    if (gone) return;
    gone = true;
    void unmount(instance);
    flushSync();
  };
  cleanups.push(off);
  return {
    el,
    swap(next) {
      instance.swap(next);
      flushSync();
    },
    unmount: off,
  };
}

const openIds = (state: ChatState) =>
  state.items
    .filter((item): item is Question => item.kind === "question" && item.status === "blocked")
    .map((q) => q.id);

/* ── states made by hand, for components that are handed one ── */

const ALLOW = [
  { id: "yes", label: "Allow", intent: "allow" as const },
  { id: "no", label: "Reject", intent: "reject" as const },
];
const NAME: SchemaField = { type: "text", key: "name", label: "Branch name", required: true };
const DRAFT: SchemaField = { type: "boolean", key: "draft", label: "Open as a draft", required: false };
const running = (text = "Go") => startTurn(createChatState(), 1, [{ type: "text", text }]);
const say = (state: ChatState, words: string, messageId = "m") =>
  appendChunk(state, "agent", { type: "text", text: words }, { messageId });
const askAllow = (state: ChatState, title: string) =>
  openQuestion(state, { title, ask: { type: "options", options: ALLOW } });
const askForm = (state: ChatState, title: string, fields: SchemaField[] = [NAME, DRAFT]) =>
  openQuestion(state, { title, ask: { type: "form", fields } });
const lastId = (state: ChatState) => state.items[state.items.length - 1].id;
const finish = (state: ChatState) => endTurn(state, 1, { kind: "stop", reason: "end_turn" });
const nothing = () => {};
/** The buttons drawn as the one primary action. */
const primaries = (root: ParentNode) =>
  [...root.querySelectorAll("button")].filter((b) => b.className.split(/\s+/).includes("bg-signal"));

/* ── the bindings ── */

describe.each(SHELLS)("reading a store: %s", (shell) => {
  it("shows the store's state at most once per frame, and always its last", () => {
    const at = connect();
    let reads = 0;
    const shown = mountStore(shell, { wired: at.wired, label: "Chat", onRead: () => reads++ });
    expect(reads).toBe(1);
    expect(at.listening()).toBe(1);
    void at.wired.onSubmit("Go");
    for (let i = 0; i < 50; i++) at.update(says(`w${i} `));
    // fifty-one changes, none drawn yet
    expect(shown.el.querySelector("[data-item=message]")).toBeNull();
    expect(reads).toBe(1);
    frame();
    expect(reads).toBe(2);
    const reply = $(shown.el, "[data-role=agent]");
    expect(textOf(reply)).toBe(Array.from({ length: 50 }, (_, i) => `w${i}`).join(" "));
    for (let i = 50; i < 60; i++) at.update(says(`w${i} `));
    frame();
    expect(reads).toBe(3);
    expect(textOf(reply)).toContain("w59");
    // a quiet store asks for no frames
    expect(vi.getTimerCount()).toBe(0);
    frame(3);
    expect(reads).toBe(3);
  });

  it("uses a timer while the page is hidden, where no frame comes", () => {
    const at = connect();
    let reads = 0;
    const shown = mountStore(shell, { wired: at.wired, label: "Chat", onRead: () => reads++ });
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    void at.wired.onSubmit("Go");
    at.update(says("Hidden words."));
    wait(99);
    expect(reads).toBe(1);
    wait(1);
    expect(reads).toBe(2);
    expect(textOf($(shown.el, "[data-role=agent]"))).toBe("Hidden words.");
  });

  it("lives with a store that calls its listener while it is being subscribed to", () => {
    const next = say(running(), "Said at once.");
    let state = createChatState();
    let told = 0;
    const eager: Wired = {
      get: () => state,
      subscribe(listener) {
        state = next;
        told++;
        listener(state);
        return nothing;
      },
      onSubmit: nothing,
      onStop: nothing,
      onAnswer: nothing,
      onOptionChange: nothing,
      onOpen: nothing,
    };
    const shown = mountStore(shell, { wired: eager, label: "Chat" });
    frame();
    expect(told).toBeGreaterThan(0);
    expect(textOf($(shown.el, "[data-role=agent]"))).toBe("Said at once.");
  });

  it("follows another store put in its place, and lets go of the first", async () => {
    const first = connect();
    const second = connect();
    void first.wired.onSubmit("First prompt");
    first.update(says("From the first."));
    void second.wired.onSubmit("Second prompt");
    second.update(says("From the second."));
    const shown = mountStore(shell, { wired: first.wired, label: "Chat" });
    expect(textOf($(shown.el, "[data-role=agent]"))).toBe("From the first.");
    const list = $(shown.el, "ol[data-chat]");
    shown.swap(second.wired);
    await settle();
    // at once, without waiting for a frame: and it is another transcript, drawn afresh
    expect(textOf($(shown.el, "[data-role=agent]"))).toBe("From the second.");
    expect($(shown.el, "ol[data-chat]")).not.toBe(list);
    expect(first.listening()).toBe(0);
    expect(second.listening()).toBe(1);
    // the first store is not heard any more, the second is
    first.update(says(" More from the first."));
    second.update(says(" And more."));
    expect(vi.getTimerCount()).toBe(1);
    frame();
    expect(textOf($(shown.el, "[data-role=agent]"))).toBe("From the second. And more.");
    // what the reader does goes to the store that is shown
    const box = $<HTMLTextAreaElement>(shown.el, "textarea");
    second.end();
    await settle();
    frame();
    type(box, "Next");
    box.focus();
    press("Enter");
    expect(second.requests.filter((r) => r.method === "session/prompt")).toHaveLength(2);
    expect(first.requests.filter((r) => r.method === "session/prompt")).toHaveLength(1);
  });

  it("stops listening when it is unmounted, with a change still waiting to be drawn", async () => {
    const at = connect();
    const shown = mountStore(shell, { wired: at.wired, label: "Chat" });
    void at.wired.onSubmit("Go");
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    shown.unmount();
    await settle();
    expect(at.listening()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    // and the store goes on without it
    expect(() => at.update(says("Nobody reads this."))).not.toThrow();
    expect(vi.getTimerCount()).toBe(0);
  });
});

/* ── a whole session, the same in both shells ── */

/** What a session's page looked like at each point worth looking at. */
type Snapshots = Record<string, string[]>;

/**
 * One session from an empty chat to a finished turn, with every kind of question answered on the way. The
 * expectations are the same for both shells; what the page looked like at each point is returned, so the two can be
 * compared element for element.
 */
async function play(shell: Shell): Promise<Snapshots> {
  const seen: Snapshots = {};
  const at = connect();
  const shown = mountStore(shell, { wired: at.wired, label: "Chat with the build agent" });
  const look = (name: string) => void (seen[name] = serialise(shown.el));
  const rows = () => [...shown.el.querySelectorAll<HTMLElement>("ol[data-chat] > li")].map((li) => li.dataset.item);
  const status = () => textOf($(shown.el, "[data-chat-header] [data-part=status]"));
  const box = $<HTMLTextAreaElement>(shown.el, "textarea");
  const action = $<HTMLButtonElement>(shown.el, "[data-part=action]");
  const said = (level: "polite" | "assertive") =>
    [...shown.el.querySelectorAll(`[data-chat-announcer=${level}] > *`)].map(textOf);

  /* empty */
  const region = $(shown.el, "[role=region]");
  expect(region.getAttribute("aria-label")).toBe("Chat with the build agent");
  expect(region.tabIndex).toBe(0);
  // until the session has a title, the chat's own name is its heading
  expect(textOf($(shown.el, "h3[data-part=title]"))).toBe("Chat with the build agent");
  expect(box.getAttribute("aria-label")).toBe("Message Claude");
  expect(box.placeholder).toBe("Message Claude");
  expect(textOf(action)).toBe("Send");
  expect(primaries(shown.el)).toEqual([action]);
  expect(textOf($(shown.el, "[data-part=hint]"))).toBe("Enter sends. Shift+Enter adds a line.");
  expect(box.getAttribute("aria-describedby")).toBe($(shown.el, "[data-part=hint]").id);
  // one menu per option the session offers, named after the option
  expect(
    [...shown.el.querySelectorAll("[data-chat-header] ~ [role=group]")].map((g) => g.getAttribute("aria-label")),
  ).toEqual(["Mode", "Model"]);
  expect(shown.el.querySelectorAll("[data-chat-announcer]")).toHaveLength(2);
  look("empty");

  /* the reader sends with Enter; the agent works up to a permission request */
  box.focus();
  type(box, "Ship the fix");
  expect(press("Enter")).toBe(false);
  expect(box.value).toBe("");
  expect(at.requests).toEqual([
    { method: "session/prompt", params: { sessionId: SESSION, prompt: [{ type: "text", text: "Ship the fix" }] } },
  ]);
  frame();
  expect(textOf(action)).toBe("Stop");
  expect(status()).toBe("Working");
  expect(primaries(shown.el)).toEqual([]);
  at.update(thinks("The branch is behind. "));
  at.update(says("I will **rebase** and push.\n\n"));
  at.update(
    update({
      sessionUpdate: "plan",
      entries: [
        { content: "Rebase on main", priority: "high", status: "completed" },
        { content: "Push the branch", priority: "medium", status: "in_progress" },
        { content: "Open the pull request", priority: "low", status: "pending" },
      ],
    }),
  );
  at.update(
    update({
      sessionUpdate: "tool_call",
      toolCallId: "call_0",
      title: "Run `git rebase main`",
      kind: "execute",
      status: "pending",
      rawInput: { command: "git rebase main" },
    }),
  );
  at.update(
    update({
      sessionUpdate: "tool_call_update",
      toolCallId: "call_0",
      status: "completed",
      content: [{ type: "content", content: { type: "text", text: "Successfully rebased." } }],
    }),
  );
  at.update(update({ sessionUpdate: "session_info_update", title: "Ship the fix" }));
  at.update(
    update({ sessionUpdate: "usage_update", used: 53000, size: 200000, cost: { amount: 0.42, currency: "USD" } }),
  );
  let permission: unknown;
  void at.permission().then((response) => void (permission = response));
  await settle();
  frame();
  expect(rows()).toEqual(["message", "author", "thought", "message", "tool", "tool"]);
  expect(textOf($(shown.el, "h3[data-part=title]"))).toBe("Ship the fix");
  expect(status()).toBe("Needs you");
  expect(textOf($(shown.el, "[data-chat-header] [data-part=plan]"))).toContain("1 of 3 steps done");
  expect(textOf($(shown.el, "[data-chat-header] [data-part=usage]"))).toContain("53,000 of 200,000 tokens");
  expect(textOf($(shown.el, "[data-role=user] [data-part=body]"))).toBe("Ship the fix");
  expect(textOf($(shown.el, "[data-item=author]"))).toBe("Claude");
  expect($(shown.el, "[data-role=agent] strong").textContent).toBe("rebase");
  const [question] = openIds(at.chat.get());
  const asking = card(shown.el, question);
  // the question sits in the tool it is about, and its first answer is the chat's one primary button
  expect(asking.closest("[data-tool]")!.getAttribute("data-status")).toBe("blocked");
  expect([...asking.querySelectorAll("button")].map(textOf)).toEqual(["Allow", "Always allow (remembered)", "Reject"]);
  expect(primaries(shown.el)).toEqual([button(asking, "Allow")]);
  expect(textOf($(shown.el, "[data-chat-attention] p"))).toBe("Waiting on you: Run `git push --force`");
  expect(textOf($(shown.el, "[data-chat-attention] button"))).toBe("Show the question");
  expect(textOf($(shown.el, "footer details summary"))).toContain("Running: Push the branch");
  expect(said("assertive")).toEqual(["Agent asks: Run `git push --force`"]);
  expect(said("polite")).toEqual([]);
  // nothing moved the reader's focus
  expect(document.activeElement).toBe(box);
  look("permission open");

  /* the reader opens the tool's input, then allows: the answer is the ACP response, the detail stays open */
  const input = $<HTMLDetailsElement>(asking.closest("[data-tool]")!, "details details");
  act(() => void (input.open = true));
  wait();
  click(button(asking, "Allow"));
  await settle();
  expect(permission).toEqual({ outcome: { outcome: "selected", optionId: "allow" } });
  frame(2);
  await settle();
  expect(card(shown.el, question).dataset.status).toBe("done");
  expect(textOf($(card(shown.el, question), "[data-part=outcome]"))).toContain("Allow");
  expect($(card(shown.el, question).closest("[data-tool]")!, "details details")).toBe(input);
  expect(input.open).toBe(true);
  expect(shown.el.querySelector("[data-chat-attention]")).toBeNull();
  expect(status()).toBe("Working");
  // the last question was answered from inside its card: focus goes to the composer
  expect(document.activeElement).toBe(box);
  look("permission answered");

  /* a form: a mistake is shown under its field, a second try is sent */
  let form: unknown;
  void at.elicit(FORM).then((response) => void (form = response));
  await settle();
  frame();
  const [formId] = openIds(at.chat.get());
  const formCard = card(shown.el, formId);
  expect(textOf($(formCard, "[data-part=title]"))).toBe("Which branch should this go to?");
  const branch = $<HTMLInputElement>(formCard, "input:not([type=checkbox])");
  const draft = $<HTMLInputElement>(formCard, "input[type=checkbox]");
  expect(branch.required || branch.getAttribute("aria-required") === "true").toBe(true);
  expect(draft.getAttribute("role")).toBe("switch");
  expect(draft.checked).toBe(false);
  expect(primaries(shown.el)).toEqual([button(formCard, "Send answer")]);
  wait();
  click(button(formCard, "Send answer"));
  // the messages are drawn, then focus goes to the first field that has one
  frame(2);
  expect(form).toBeUndefined();
  expect(textOf($(formCard, "[data-part=error]"))).toContain("Enter");
  expect(branch.getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(branch);
  look("form mistaken");
  type(branch, "release/1.4");
  // the mistake goes as soon as the field is changed; the field is the same field
  expect(formCard.querySelector("[data-part=error]")).toBeNull();
  expect($(formCard, "input:not([type=checkbox])")).toBe(branch);
  expect(branch.value).toBe("release/1.4");
  click(draft);
  expect(draft.checked).toBe(true);
  wait();
  click(button(formCard, "Send answer"));
  await settle();
  expect(form).toEqual({ action: "accept", content: { branch: "release/1.4", draft: true } });
  frame(2);
  await settle();
  expect(card(shown.el, formId).dataset.status).toBe("done");
  expect(document.activeElement).toBe(box);
  look("form answered");

  /* a yes or no, and a page to open */
  let confirm: unknown;
  void at.elicit(CONFIRM).then((response) => void (confirm = response));
  await settle();
  frame();
  const [confirmId] = openIds(at.chat.get());
  expect([...card(shown.el, confirmId).querySelectorAll("button")].map(textOf)).toEqual(["Confirm", "Decline"]);
  wait();
  click(button(card(shown.el, confirmId), "Decline"));
  await settle();
  expect(confirm).toEqual({ action: "decline" });
  frame(2);
  await settle();
  expect(card(shown.el, confirmId).dataset.outcome).toBe("declined");

  let page: unknown;
  void at.elicit(PAGE).then((response) => void (page = response));
  await settle();
  frame();
  const [pageId] = openIds(at.chat.get());
  expect(textOf($(card(shown.el, pageId), "[data-part=url]"))).toContain("example.com");
  look("page offered");
  wait();
  click(button(card(shown.el, pageId), "Open example.com in your browser"));
  await settle();
  expect(at.opened).toEqual(["https://example.com/authorize?state=abc"]);
  expect(page).toEqual({ action: "accept" });
  frame(2);
  await settle();
  // the page is open and has not reported back: nothing waits on the reader, and the card says so
  expect(card(shown.el, pageId).dataset.outcome).toBe("awaiting");
  expect(shown.el.querySelector("[data-chat-attention]")).toBeNull();
  look("page opened");
  at.chat.elicitationComplete({ elicitationId: "elic_42" } as Parameters<AcpChat["elicitationComplete"]>[0]);
  frame();
  expect(card(shown.el, pageId).dataset.outcome).toBe("answered");

  /* the turn ends */
  at.update(says("Pushed. The pull request is open."));
  at.end();
  await settle();
  frame();
  expect(textOf(action)).toBe("Send");
  expect($(shown.el, "[data-part=action]")).toBe(action);
  expect(status()).toBe("Ready");
  expect(primaries(shown.el)).toEqual([action]);
  expect(said("polite")).toEqual(["Page finished: Sign in to the registry", "Agent finished. Pushed."]);
  // the three questions that were not about a tool stand in the transcript; the one that was, in its tool
  expect(rows()).toEqual([
    "message",
    "author",
    "thought",
    "message",
    "tool",
    "tool",
    "question",
    "question",
    "question",
    "message",
  ]);
  look("turn over");
  return seen;
}

describe("a whole session", () => {
  it.each(SHELLS)("is drawn and answered: %s", async (shell) => {
    await play(shell);
  });

  it("is the same page in both shells, element for element, at every point", async () => {
    const react = await play("react");
    cleanups.splice(0).forEach((fn) => fn());
    document.body.innerHTML = "";
    const svelte = await play("svelte");
    expect(Object.keys(react)).toEqual(Object.keys(svelte));
    for (const name of Object.keys(react)) {
      expect(react[name].length, name).toBeGreaterThan(40);
      expect(svelte[name], name).toEqual(react[name]);
    }
  });
});

/* ── a chat on a connection: what the reader does reaches the agent as ACP ── */

/** A chat on a connection, mounted, with a turn in flight. */
function begin(shell: Shell, options?: { strict?: boolean }) {
  const at = connect();
  let reads = 0;
  let renders = 0;
  const shown = mountStore(
    shell,
    { wired: at.wired, label: "Chat", onRead: () => reads++, onRender: () => renders++ },
    options,
  );
  void at.wired.onSubmit("Go");
  at.update(says("On it. "));
  frame();
  return {
    at,
    shown,
    el: shown.el,
    box: $<HTMLTextAreaElement>(shown.el, "textarea"),
    action: $<HTMLButtonElement>(shown.el, "[data-part=action]"),
    reads: () => reads,
    renders: () => renders,
    /** Opens a question the way the agent does, and gives what its request is answered with. */
    async ask(kind: "permission" | "form" | "confirm" | "page") {
      const answer: { response?: unknown } = {};
      const request =
        kind === "permission" ? at.permission() : at.elicit({ form: FORM, confirm: CONFIRM, page: PAGE }[kind]);
      void request.then((response) => void (answer.response = response));
      await settle();
      frame();
      const ids = openIds(at.chat.get());
      return { answer, id: ids[ids.length - 1] };
    },
  };
}

/** Each kind of question, how a reader answers it, and the ACP response its request must get. */
const ANSWERS = [
  {
    kind: "permission" as const,
    name: "a permission request, rejected",
    press: "Reject",
    // from the first control of the card to the one to press
    tabs: 2,
    response: { outcome: { outcome: "selected", optionId: "reject" } },
  },
  {
    kind: "form" as const,
    name: "a form, filled in",
    press: "Send answer",
    tabs: 2,
    response: { action: "accept", content: { branch: "main", draft: true } },
  },
  {
    kind: "confirm" as const,
    name: "a yes or no, confirmed",
    press: "Confirm",
    tabs: 0,
    response: { action: "accept", content: {} },
  },
  {
    kind: "page" as const,
    name: "a page to open",
    press: "Open example.com in your browser",
    tabs: 0,
    response: { action: "accept" },
  },
];

describe.each(SHELLS)("answering over ACP: %s", (shell) => {
  it.each(ANSWERS)("$name, with the mouse", async ({ kind, press: name, response }) => {
    const on = begin(shell);
    const { answer, id } = await on.ask(kind);
    const asking = card(on.el, id);
    if (kind === "form") {
      type($<HTMLInputElement>(asking, "input:not([type=checkbox])"), "main");
      click($<HTMLInputElement>(asking, "input[type=checkbox]"));
    }
    // a press that lands as the card appears is nobody's answer
    click(button(asking, name));
    await settle();
    expect(answer.response).toBeUndefined();
    wait();
    click(button(asking, name));
    await settle();
    expect(answer.response).toEqual(response);
    frame(2);
    await settle();
    expect(card(on.el, id).dataset.status).not.toBe("blocked");
    if (kind === "page") expect(on.at.opened).toEqual([PAGE.url]);
    // answered from inside the card, and nothing else waits: focus is in the composer, not on nothing
    expect(document.activeElement).toBe(on.box);
  });

  it.each(ANSWERS)("$name, with the keyboard only", async ({ kind, press: name, tabs, response }) => {
    const on = begin(shell);
    on.box.focus();
    const { answer, id } = await on.ask(kind);
    wait();
    // a question never takes the focus: the reader goes to it, here from the row that says it is waiting
    expect(document.activeElement).toBe(on.box);
    const show = button(on.el, "Show the question");
    for (let i = 0; i < 4 && document.activeElement !== show; i++) tab(true);
    expect(document.activeElement).toBe(show);
    activate();
    frame(2);
    const asking = card(on.el, id);
    expect(asking.contains(document.activeElement)).toBe(true);
    if (kind === "form") {
      // the first control of a form is its first field
      expect(document.activeElement).toBe($(asking, "input:not([type=checkbox])"));
      type(document.activeElement as HTMLInputElement, "main");
      // Enter in a field is not an answer by accident: the reader goes on to the switch and sets it with Space
      tab();
      expect((document.activeElement as HTMLInputElement).type).toBe("checkbox");
      activate(" ");
      tab();
    } else for (let i = 0; i < tabs; i++) tab();
    expect(document.activeElement).toBe(button(asking, name));
    // a key that is held down answers nothing
    press(kind === "permission" ? " " : "Enter", { repeat: true });
    await settle();
    expect(answer.response).toBeUndefined();
    activate(kind === "permission" ? " " : "Enter");
    await settle();
    expect(answer.response).toEqual(response);
    frame(2);
    await settle();
    expect(card(on.el, id).dataset.status).not.toBe("blocked");
    expect(document.activeElement).toBe(on.box);
  });

  it("answers the oldest of two questions first, and moves on to the next one", async () => {
    const on = begin(shell);
    const first = await on.ask("permission");
    const second = await on.ask("confirm");
    // one primary button in the whole chat: the oldest question's
    expect(primaries(on.el)).toEqual([button(card(on.el, first.id), "Allow")]);
    expect(textOf($(on.el, "[data-chat-attention] p"))).toBe("Waiting on you +1 more: Run `git push --force`");
    wait();
    click(button(card(on.el, first.id), "Allow"));
    await settle();
    frame(2);
    await settle();
    expect(first.answer.response).toEqual({ outcome: { outcome: "selected", optionId: "allow" } });
    expect(second.answer.response).toBeUndefined();
    // focus is on the question that is left, and that one is primary now
    const next = card(on.el, second.id);
    expect(next.contains(document.activeElement)).toBe(true);
    expect(primaries(on.el)).toEqual([button(next, "Confirm")]);
    wait();
    activate();
    await settle();
    expect(second.answer.response).toEqual({ action: "accept", content: {} });
  });

  it("Stop during a turn with a permission open answers it cancelled, and tells the agent", async () => {
    const on = begin(shell);
    const { answer, id } = await on.ask("permission");
    expect(textOf(on.action)).toBe("Stop");
    wait();
    click(on.action);
    await settle();
    expect(answer.response).toEqual({ outcome: { outcome: "cancelled" } });
    expect(on.at.notes).toEqual([{ method: "session/cancel", params: { sessionId: SESSION } }]);
    frame();
    expect(card(on.el, id).dataset.outcome).toBe("cancelled");
    expect(on.el.querySelector("[data-chat-attention]")).toBeNull();
    // the turn is over when the agent says so: until then the button stays Stop, the same button, with the focus
    expect(textOf(on.action)).toBe("Stop");
    on.at.end("cancelled");
    await settle();
    frame();
    expect($(on.el, "[data-part=action]")).toBe(on.action);
    expect(textOf(on.action)).toBe("Send");
    expect(document.activeElement).toBe(on.action);
  });

  it("Stop with the keyboard: the button that sent is the button that stops, and a held key does not", async () => {
    const at = connect();
    const shown = mountStore(shell, { wired: at.wired, label: "Chat" });
    const box = $<HTMLTextAreaElement>(shown.el, "textarea");
    const action = $<HTMLButtonElement>(shown.el, "[data-part=action]");
    box.focus();
    type(box, "Go");
    tab();
    expect(document.activeElement).toBe(action);
    activate();
    frame();
    expect(at.requests).toHaveLength(1);
    expect(textOf(action)).toBe("Stop");
    expect(document.activeElement).toBe(action);
    // the same press, still going: not a Stop
    activate();
    expect(at.notes).toEqual([]);
    wait();
    press("Enter", { repeat: true });
    expect(at.notes).toEqual([]);
    activate();
    expect(at.notes).toEqual([{ method: "session/cancel", params: { sessionId: SESSION } }]);
  });

  it("a choice in a header menu is sent to the agent, and shown at once", async () => {
    const on = begin(shell);
    const mode = $(on.el, "[role=group][aria-label=Mode]");
    const trigger = $(mode, "button[aria-haspopup=menu]");
    expect(textOf(trigger)).toBe("Ask first");
    click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    click($(mode, "[role=menu] [data-id=code]"));
    await settle();
    expect(on.at.requests[on.at.requests.length - 1]).toEqual({
      method: "session/set_config_option",
      params: { sessionId: SESSION, configId: "mode", value: "code" },
    });
    frame();
    expect(textOf(trigger)).toBe("Write code");
    expect(textOf($(on.el, "[role=group][aria-label=Model] button[aria-haspopup=menu]"))).toBe("Large");
  });
});

/** What is left listening after a component has gone, as "where:event" lines. */
const leftListening = () =>
  page.listeners.map(({ target, type: event }) => {
    const where =
      target === window
        ? "window"
        : target === document
          ? "document"
          : target instanceof Element
            ? `${target.isConnected ? "" : "detached "}<${target.localName}${target.getAttribute("data-part") ? ` data-part=${target.getAttribute("data-part")}` : ""}>`
            : Object.prototype.toString.call(target);
    return `${where}:${event}`;
  });

/**
 * What each framework leaves on its own account: listeners it puts on single elements, which go with the element,
 * and Svelte's one listener for forms that are reset, which it keeps for the page. Nothing of Kitbash's.
 */
const FRAMEWORKS_OWN: Record<Shell, string[]> = {
  react: [
    "detached <div>:scroll",
    "detached <textarea>:invalid",
    "detached <input>:invalid",
    "detached <details>:toggle",
  ],
  svelte: ["detached <div>:scroll", "detached <textarea>:input", "document:reset"],
};
/** What is left listening that is not the framework's own. */
const leftBehind = (shell: Shell) => leftListening().filter((line) => !FRAMEWORKS_OWN[shell].includes(line));

describe.each(SHELLS)("a chat that goes away: %s", (shell) => {
  it.each(["a question open", "a turn running", "nothing going on"] as const)(
    "unmounted with %s, it leaves no listener, timer, frame or observer",
    async (point) => {
      const on = begin(shell);
      if (point === "a question open") {
        await on.ask("permission");
        await on.ask("form");
        // the reader is in the form, and has sent it with a mistake
        wait();
        const [, formId] = openIds(on.at.chat.get());
        click(button(card(on.el, formId), "Send answer"));
      }
      if (point === "nothing going on") {
        on.at.end();
        await settle();
        frame();
      }
      // the spies see what a chat holds while it is there
      expect(on.at.listening()).toBe(1);
      expect(page.observers.size).toBeGreaterThan(0);
      expect(page.listeners.length).toBeGreaterThan(5);
      // in flight when it goes: a change that is not drawn yet, and a copy button showing its tick
      const copy = on.el.querySelector<HTMLElement>("[data-copy]");
      if (copy) click(copy);
      on.at.update(says("More. "));
      expect(waiting().length).toBeGreaterThan(0);
      on.shown.unmount();
      await settle();
      expect(on.at.listening()).toBe(0);
      expect(waiting()).toEqual([]);
      expect(page.observers.size).toBe(0);
      expect(leftBehind(shell)).toEqual([]);
      // the store goes on without it
      expect(() => on.at.update(says("Nobody reads this."))).not.toThrow();
      expect(waiting()).toEqual([]);
    },
  );
});

describe.each(SHELLS)("a chat while text streams: %s", (shell) => {
  it("typing in the composer and in a question's form goes on while 300 pieces of text arrive", async () => {
    const on = begin(shell);
    const { id } = await on.ask("form");
    const form = $<HTMLFormElement>(card(on.el, id), "form");
    const field = $<HTMLInputElement>(form, "input:not([type=checkbox])");
    const list = $(on.el, "ol[data-chat]");
    const rows = [...list.children];
    act(() => field.focus());
    type(field, "release");
    field.setSelectionRange(2, 5);
    // from here on, nothing may touch the form: not a node, not an attribute, not a character
    const touched: MutationRecord[] = [];
    const watch = new MutationObserver((records) => void touched.push(...records));
    watch.observe(form, { subtree: true, childList: true, attributes: true, characterData: true });
    const reads = on.reads();
    const renders = on.renders();
    let frames = 0;
    for (let i = 0; i < 300; i++) {
      on.at.update(says(`piece ${i} `));
      // five pieces to a frame, as a fast agent sends them
      if (i % 5 === 4) {
        frame();
        frames++;
        touched.push(...watch.takeRecords());
      }
      if (i === 99) {
        // a third of the way: the reader is still where they were, and types over what they selected
        expect(document.activeElement).toBe(field);
        expect([field.selectionStart, field.selectionEnd]).toEqual([2, 5]);
        field.setRangeText("LEA");
        act(() => void field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" })));
        field.setSelectionRange(3, 3);
        // React answers a keystroke by writing the field's own `type` and `name` again, to the same values: that
        // is the keystroke's doing, not the stream's, and it is not counted
        const own = watch.takeRecords();
        expect(own.every((r) => r.type === "attributes" && r.target === field)).toBe(true);
      }
      if (i === 199) {
        expect(document.activeElement).toBe(field);
        expect([field.selectionStart, field.selectionEnd]).toEqual([3, 3]);
        act(() => on.box.focus());
        type(on.box, "And then the docs");
        on.box.setSelectionRange(4, 8);
      }
    }
    await settle();
    touched.push(...watch.takeRecords());
    watch.disconnect();
    expect(
      touched.map(
        (r) => `${r.type} ${r.attributeName ?? ""} on <${(r.target as Element).localName ?? r.target.nodeName}>`,
      ),
    ).toEqual([]);
    // the same nodes, holding what was typed, with the caret where it was left
    expect($(card(on.el, id), "form")).toBe(form);
    expect($(form, "input:not([type=checkbox])")).toBe(field);
    expect(field.value).toBe("reLEAse");
    expect($(on.el, "textarea")).toBe(on.box);
    expect(on.box.value).toBe("And then the docs");
    expect([on.box.selectionStart, on.box.selectionEnd]).toEqual([4, 8]);
    expect(document.activeElement).toBe(on.box);
    // every piece arrived, in rows that were there before, and the page was drawn once per frame
    expect(textOf([...on.el.querySelectorAll("[data-role=agent]")].pop()!)).toContain("piece 299");
    expect([...list.children].slice(0, rows.length).every((row, i) => row === rows[i])).toBe(true);
    expect(frames).toBe(60);
    expect(on.reads() - reads).toBe(frames);
    if (shell === "react") expect(on.renders() - renders).toBe(frames);
    // and the answer is what was typed
    wait();
    click(button(card(on.el, id), "Send answer"));
    await settle();
    expect(openIds(on.at.chat.get())).toEqual([]);
  });

  it("draws nothing for a store that says the same thing twice", () => {
    const on = begin(shell);
    const reads = on.reads();
    on.at.chat.update((state) => state);
    frame(3);
    expect(on.reads()).toBe(reads);
  });
});

describe("React StrictMode", () => {
  it("mounts everything twice and still listens once, answers once and says things once", async () => {
    const on = begin("react", { strict: true });
    expect(on.at.listening()).toBe(1);
    const answered = vi.spyOn(on.at.wired, "onAnswer");
    const { answer, id } = await on.ask("permission");
    expect(on.el.querySelectorAll("[data-chat-announcer]")).toHaveLength(2);
    expect([...on.el.querySelectorAll("[data-chat-announcer=assertive] > *")].map(textOf)).toEqual([
      "Agent asks: Run `git push --force`",
    ]);
    wait();
    click(button(card(on.el, id), "Allow"));
    await settle();
    expect(answered).toHaveBeenCalledTimes(1);
    expect(answer.response).toEqual({ outcome: { outcome: "selected", optionId: "allow" } });
    frame(2);
    await settle();
    expect(document.activeElement).toBe(on.box);
    on.at.end();
    await settle();
    frame();
    type(on.box, "Again");
    press("Enter");
    expect(on.at.requests.filter((r) => r.method === "session/prompt")).toHaveLength(2);
    expect(on.box.value).toBe("");
    frame();
    // pieces are drawn once per frame here too
    const reads = on.reads();
    for (let i = 0; i < 20; i++) on.at.update(says(`w${i} `, "msg_2"));
    frame();
    expect(on.reads() - reads).toBe(1);
    on.shown.unmount();
    await settle();
    expect(on.at.listening()).toBe(0);
    expect(waiting()).toEqual([]);
    expect(page.observers.size).toBe(0);
    expect(leftBehind("react")).toEqual([]);
  });

  it("holds a thread, a question and a composer on their own", () => {
    const state = askForm(say(running(), "Text."), "Name it");
    const id = lastId(state);
    const onAnswer = vi.fn();
    const thread = mountThread("react", { items: state.items, turn: state.turn, onAnswer }, { strict: true });
    wait();
    type($<HTMLInputElement>(thread.el, "input:not([type=checkbox])"), "main");
    click(button(thread.el, "Send answer"));
    expect(onAnswer.mock.calls).toEqual([[id, { type: "form", values: { name: "main", draft: false } }]]);
    const onSubmit = vi.fn();
    const composer = react(
      (p: ChatComposerProps) => <ChatComposer {...p} />,
      { turn: "idle", label: "Message", onSubmit },
      { strict: true },
    );
    const box = $<HTMLTextAreaElement>(composer.el, "textarea");
    act(() => box.focus());
    type(box, "Hello");
    press("Enter");
    expect(onSubmit.mock.calls).toEqual([["Hello"]]);
  });
});

/* ── the thread on its own ── */

const BRANCH: SchemaField = { type: "text", key: "name", label: "Branch name", required: true, default: "main" };
const AS_DRAFT: SchemaField = {
  type: "boolean",
  key: "draft",
  label: "Open as a draft",
  required: false,
  default: true,
};
const BASE: SchemaField = {
  type: "select",
  key: "base",
  label: "Base",
  required: true,
  default: "b3",
  // more than a handful of choices: a native select
  options: Array.from({ length: 8 }, (_, i) => ({ value: `b${i}`, label: `Base ${i}` })),
};
const LONG = Array.from({ length: 300 }, (_, i) => `line ${i}`).join("\n");
/** A turn with a tool that waits for permission: the tool's id and its question's. */
function permissionState() {
  let state = say(running(), "Text.");
  state = upsertTool(state, {
    toolCallId: "call_1",
    title: "Run the tests",
    toolKind: "execute",
    status: "running",
    input: { command: "npm test" },
  });
  const toolId = lastId(state);
  state = openQuestion(state, { title: "Run the tests", ask: { type: "options", options: ALLOW }, toolId, turn: 1 });
  return { state, toolId, id: lastId(state) };
}

describe.each(SHELLS)("ChatThread: %s", (shell) => {
  const base = { turn: "running" as const, onAnswer: nothing };

  it("draws the transcript, and says so when there is none", () => {
    const at = mountThread(shell, { ...base, turn: "idle", items: [] });
    expect($(at.el, "ol[data-chat]").children).toHaveLength(1);
    expect(textOf($(at.el, "[data-item=empty]"))).toBe("No messages yet");
    at.set({ empty: "Ask the agent for something" });
    expect(textOf($(at.el, "[data-item=empty]"))).toBe("Ask the agent for something");
    const state = say(running("Ship it"), "# Plan\n\nFirst the **tests**.");
    at.set({ items: state.items, turn: state.turn, agent: { name: "Builder" }, label: "Transcript", level: 4 });
    const list = $(at.el, "ol[data-chat]");
    expect(list.getAttribute("aria-label")).toBe("Transcript");
    expect([...list.children].map((li) => (li as HTMLElement).dataset.item)).toEqual(["message", "author", "message"]);
    expect(textOf($(at.el, "[data-item=author]"))).toBe("Builder");
    // the agent's own headings fit under the level the page gave
    const heading = $(at.el, "[data-role=agent] [role=heading]");
    expect([heading.textContent, heading.getAttribute("aria-level")]).toEqual(["Plan", "4"]);
    expect($(at.el, "[data-role=agent] strong").textContent).toBe("tests");
    at.set({ className: "max-w-prose" });
    expect($(at.el, "ol[data-chat]").classList.contains("max-w-prose")).toBe(true);
  });

  it("keeps the rows it has drawn while the transcript grows", () => {
    let state = say(running(), "First.");
    const at = mountThread(shell, { ...base, items: state.items });
    const list = $(at.el, "ol[data-chat]");
    const reply = $(at.el, "[data-role=agent]");
    const paragraph = $(reply, "p");
    state = say(state, " Second.");
    at.set({ items: state.items });
    // the message that grew is the same row; the text in it is new
    expect($(at.el, "[data-role=agent]")).toBe(reply);
    expect(textOf(reply)).toBe("First. Second.");
    const rows = [...list.children];
    state = askAllow(state, "Allow the push?");
    state = say(state, "Waiting.", "m2");
    at.set({ items: state.items });
    expect($(at.el, "ol[data-chat]")).toBe(list);
    expect([...list.children].slice(0, rows.length)).toEqual(rows);
    expect(rows.every((row, i) => list.children[i] === row)).toBe(true);
    expect(list.children.length).toBe(rows.length + 2);
    expect($(reply, "p")).toBe(paragraph);
    // rendering again with nothing new changes nothing at all
    const touched: MutationRecord[] = [];
    const watch = new MutationObserver((records) => void touched.push(...records));
    watch.observe(at.el, { subtree: true, childList: true, attributes: true, characterData: true });
    at.set({ items: state.items });
    at.set({ onAnswer: () => {} });
    touched.push(...watch.takeRecords());
    watch.disconnect();
    expect(touched).toEqual([]);
  });

  it("what is typed in a question's form survives 50 pieces of text: nothing in the form is touched", () => {
    let state = askForm(say(running(), "Text."), "Where does it go?", [BRANCH, AS_DRAFT, BASE]);
    const id = lastId(state);
    const at = mountThread(shell, { ...base, items: state.items });
    const form = $<HTMLFormElement>(card(at.el, id), "form");
    const name = $<HTMLInputElement>(form, "input:not([type=checkbox])");
    const draft = $<HTMLInputElement>(form, "input[type=checkbox]");
    const pick = $<HTMLSelectElement>(form, "select");
    // what the agent proposed is there from the start
    expect([name.value, draft.checked, pick.value]).toEqual(["main", true, "b3"]);
    act(() => name.focus());
    type(name, "tenance");
    click(draft);
    act(() => {
      pick.value = "b6";
      pick.dispatchEvent(new Event("change", { bubbles: true }));
    });
    act(() => name.focus());
    name.setSelectionRange(2, 6);
    const touched: MutationRecord[] = [];
    const watch = new MutationObserver((records) => void touched.push(...records));
    watch.observe(form, { subtree: true, childList: true, attributes: true, characterData: true });
    for (let i = 0; i < 50; i++) {
      state = say(state, `piece ${i} `, "m2");
      at.set({ items: state.items });
    }
    touched.push(...watch.takeRecords());
    watch.disconnect();
    expect(touched).toEqual([]);
    expect($(card(at.el, id), "form")).toBe(form);
    expect([...form.querySelectorAll("input, select")]).toEqual([name, draft, pick]);
    expect([name.value, draft.checked, pick.value]).toEqual(["maintenance", false, "b6"]);
    expect([name.selectionStart, name.selectionEnd]).toEqual([2, 6]);
    expect(document.activeElement).toBe(name);
    expect(textOf([...at.el.querySelectorAll("[data-role=agent]")].pop()!)).toContain("piece 49");
    // the controls are the page's own: a reset gives back what the agent proposed
    act(() => form.reset());
    expect([name.value, draft.checked, pick.value]).toEqual(["main", true, "b3"]);
  });

  it("answers a choice, and a form once it has no mistakes", () => {
    let state = askAllow(say(running(), "Text."), "Allow the push?");
    const first = lastId(state);
    state = askForm(state, "Name it", [NAME, DRAFT]);
    const second = lastId(state);
    const onAnswer = vi.fn();
    const at = mountThread(shell, { ...base, items: state.items, onAnswer });
    // the oldest question holds the one primary button
    expect(primaries(at.el)).toEqual([button(card(at.el, first), "Allow")]);
    click(button(card(at.el, first), "Reject"));
    expect(onAnswer).not.toHaveBeenCalled();
    wait();
    click(button(card(at.el, first), "Reject"));
    expect(onAnswer.mock.calls).toEqual([[first, { type: "option", optionId: "no" }]]);
    // the thread draws what it is given: the answer shows when the state says so
    expect(card(at.el, first).dataset.status).toBe("blocked");
    state = settleQuestion(state, first, "answered", { type: "option", optionId: "no" });
    at.set({ items: state.items });
    expect(card(at.el, first).dataset.status).not.toBe("blocked");
    expect(textOf($(card(at.el, first), "[data-part=outcome]"))).toContain("Reject");
    expect(primaries(at.el)).toEqual([button(card(at.el, second), "Send answer")]);

    const form = card(at.el, second);
    const name = $<HTMLInputElement>(form, "input:not([type=checkbox])");
    wait();
    click(button(form, "Send answer"));
    frame(2);
    expect(onAnswer).toHaveBeenCalledTimes(1);
    const error = $(form, "[data-part=error]");
    expect(textOf(error)).toBe("Enter an answer");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(name.getAttribute("aria-describedby")!.split(" ")).toContain(error.id);
    expect(document.activeElement).toBe(name);
    // still there after the transcript moves on, gone once the field is changed
    state = say(state, "More.", "m2");
    at.set({ items: state.items });
    expect(textOf($(form, "[data-part=error]"))).toBe("Enter an answer");
    type(name, "release");
    expect(form.querySelector("[data-part=error]")).toBeNull();
    expect(name.hasAttribute("aria-invalid")).toBe(false);
    expect($(form, "input:not([type=checkbox])")).toBe(name);
    wait();
    click(button(form, "Send answer"));
    expect(onAnswer.mock.calls[1]).toEqual([second, { type: "form", values: { name: "release", draft: false } }]);
    click(button(form, "Skip"));
    expect(onAnswer).toHaveBeenCalledTimes(2);
    wait();
    click(button(form, "Skip"));
    expect(onAnswer.mock.calls[2]).toEqual([second, { type: "decline" }]);
  });

  it("a permission that is answered keeps the detail the reader opened", () => {
    const { state, toolId, id } = permissionState();
    const at = mountThread(shell, { ...base, items: state.items });
    const block = $(at.el, `[data-tool=${toolId}]`);
    const outer = $<HTMLDetailsElement>(block, "details");
    const input = $<HTMLDetailsElement>(block, "details details");
    expect(card(block, id).dataset.status).toBe("blocked");
    // a tool that waits on the reader is open; they open its input too
    expect(outer.open).toBe(true);
    act(() => {
      input.open = true;
      input.dispatchEvent(new Event("toggle"));
    });
    let next = settleQuestion(state, id, "answered", { type: "option", optionId: "yes" });
    at.set({ items: next.items });
    next = upsertTool(next, {
      toolCallId: "call_1",
      status: "done",
      content: [{ type: "parts", parts: [{ type: "text", text: "12 passed" }] }],
    });
    at.set({ items: next.items });
    expect($(at.el, `[data-tool=${toolId}]`)).toBe(block);
    expect(block.dataset.status).toBe("done");
    expect($(block, "details")).toBe(outer);
    expect($(block, "details details")).toBe(input);
    expect([outer.open, input.open]).toEqual([true, true]);
    expect(card(block, id).dataset.outcome).toBe("answered");
    expect(textOf(block)).toContain("12 passed");
  });

  it("Show all lifts an item's limit, and it stays lifted", () => {
    let state = upsertTool(say(running(), "Text."), {
      toolCallId: "call_2",
      title: "Print the log",
      toolKind: "execute",
      status: "done",
      output: LONG,
    });
    const toolId = lastId(state);
    const at = mountThread(shell, { ...base, items: state.items });
    const block = $(at.el, `[data-tool=${toolId}]`);
    act(() => void ($<HTMLDetailsElement>(block, "details").open = true));
    const more = $(block, "[data-expand]");
    expect(more.getAttribute("data-expand")).toBe(toolId);
    expect(textOf(block)).not.toContain("line 5 ");
    click(more);
    expect(block.querySelector("[data-expand]")).toBeNull();
    expect(textOf(block)).toContain("line 0 line 1");
    expect(textOf(block)).toContain("line 299");
    state = say(state, "Done.", "m2");
    at.set({ items: state.items });
    expect(block.querySelector("[data-expand]")).toBeNull();
    expect(textOf($(at.el, `[data-tool=${toolId}]`))).toContain("line 299");
  });

  it("starts over when another transcript is put in its place", () => {
    const first = askForm(say(running(), "Text."), "Name it", [NAME]);
    const id = lastId(first);
    const at = mountThread(shell, { ...base, items: first.items });
    wait();
    click(button(card(at.el, id), "Send answer"));
    frame(2);
    expect(card(at.el, id).querySelector("[data-part=error]")).not.toBeNull();
    const list = $(at.el, "ol[data-chat]");
    const oldTitle = $(card(at.el, id), "[data-part=title]").id;
    const oldField = $(card(at.el, id), "input");
    type(oldField as HTMLInputElement, "half an answer");
    // another session whose question has the same id: not the same question
    const other = askForm(say(running("Else"), "Other."), "Name the tag", [NAME]);
    expect(lastId(other)).toBe(id);
    at.set({ items: other.items });
    const fresh = card(at.el, id);
    expect($(at.el, "ol[data-chat]")).not.toBe(list);
    expect(textOf($(fresh, "[data-part=title]"))).toBe("Name the tag");
    expect(fresh.querySelector("[data-part=error]")).toBeNull();
    const field = $<HTMLInputElement>(fresh, "input");
    expect(field).not.toBe(oldField);
    expect(field.value).toBe("");
    expect(field.hasAttribute("aria-invalid")).toBe(false);
    // no id of the old transcript is used again
    expect($(fresh, "[data-part=title]").id).not.toBe(oldTitle);
    expect(new Set([...at.el.querySelectorAll("[id]")].map((el) => el.id)).size).toBe(
      at.el.querySelectorAll("[id]").length,
    );
    // a mistake made in the new one is held for it, like the first one's was
    wait();
    click(button(fresh, "Send answer"));
    frame(2);
    expect(textOf($(card(at.el, id), "[data-part=error]"))).toBe("Enter an answer");
    expect($(card(at.el, id), "input")).toBe(field);
    // and it works: the new question answers
    const onAnswer = vi.fn();
    at.set({ onAnswer });
    type(field, "v2");
    expect(at.el.querySelector("[data-part=error]")).toBeNull();
    wait();
    click(button(fresh, "Send answer"));
    expect(onAnswer.mock.calls).toEqual([[id, { type: "form", values: { name: "v2" } }]]);
    // a third transcript starts over once more: every one has its own fields and ids
    const third = askForm(say(running("Third"), "Third."), "Name the release", [NAME]);
    at.set({ items: third.items });
    const last = $<HTMLInputElement>(card(at.el, id), "input");
    expect(last).not.toBe(field);
    expect(last.value).toBe("");
    expect(last.id).not.toBe(field.id);
    expect(last.id).not.toBe(oldField.id);
  });

  it("is attached once: a new handler is used at once, and rendering again makes no question deaf", () => {
    const state = askAllow(say(running(), "Text."), "Allow the push?");
    const id = lastId(state);
    const first = vi.fn();
    const second = vi.fn();
    const at = mountThread(shell, { ...base, items: state.items, onAnswer: first });
    const root = $(at.el, "ol[data-chat]").parentElement!;
    const heard = () => page.listeners.filter((l) => l.target === root).length;
    const before = heard();
    expect(before).toBeGreaterThan(4);
    wait();
    const adds = vi.mocked(EventTarget.prototype.addEventListener).mock.calls.length;
    at.set({ onAnswer: second, items: say(state, "More.", "m2").items });
    expect(heard()).toBe(before);
    expect(
      vi
        .mocked(EventTarget.prototype.addEventListener)
        .mock.contexts.slice(adds)
        .filter((target) => target === root),
    ).toEqual([]);
    // straight away: attaching again would have started the wait that drops a press too soon after a card appears
    click(button(card(at.el, id), "Allow"));
    expect(first).not.toHaveBeenCalled();
    expect(second.mock.calls).toEqual([[id, { type: "option", optionId: "yes" }]]);
  });

  it("hands links and copies to the app when it asks for them", async () => {
    const { state, toolId } = permissionState();
    const linked = say(state, "See [the docs](https://example.com/docs?a=1).", "m2");
    const onOpen = vi.fn();
    const onCopy = vi.fn();
    const at = mountThread(shell, { ...base, items: linked.items, onOpen, onCopy });
    const link = $<HTMLAnchorElement>(at.el, "[data-role=agent] a[href]");
    const pressed = new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 });
    act(() => void link.dispatchEvent(pressed));
    expect(pressed.defaultPrevented).toBe(true);
    expect(onOpen.mock.calls).toEqual([["https://example.com/docs?a=1"]]);
    const copy = $(at.el, `[data-tool=${toolId}] [data-copy]`);
    click(copy);
    await settle();
    expect(onCopy).toHaveBeenCalledTimes(1);
    expect(onCopy.mock.calls[0][0]).toContain("npm test");
    expect(copy.hasAttribute("data-copied")).toBe(true);
    // a handler that arrives later is the one used
    const later = vi.fn();
    at.set({ onOpen: later });
    act(() => void link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })));
    expect(later).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("sends focus to the composer it is told of, after the last answer", async () => {
    const state = askAllow(say(running(), "Text."), "Allow the push?");
    const id = lastId(state);
    const composer = document.body.appendChild(document.createElement("textarea"));
    const at = mountThread(shell, { ...base, items: state.items, composer: () => composer });
    wait();
    click(button(card(at.el, id), "Allow"));
    at.set({ items: settleQuestion(state, id, "answered", { type: "option", optionId: "yes" }).items });
    frame(2);
    await settle();
    expect(document.activeElement).toBe(composer);
  });

  it("leaves nothing behind when it is unmounted", async () => {
    const { state } = permissionState();
    const at = mountThread(shell, { ...base, items: state.items });
    wait();
    click($(at.el, "[data-copy]"));
    click(button(at.el, "Allow"));
    expect(page.listeners.length).toBeGreaterThan(4);
    at.unmount();
    await settle();
    expect(waiting()).toEqual([]);
    expect(page.observers.size).toBe(0);
    expect(leftBehind(shell)).toEqual([]);
  });
});

/* ── a question on its own ── */

const optionsQuestion = (more: Partial<Question> = {}): Question => ({
  kind: "question",
  id: "q1",
  title: "Allow the push?",
  ask: { type: "options", options: ALLOW },
  status: "blocked",
  ...more,
});

describe.each(SHELLS)("ChatQuestion: %s", (shell) => {
  it("draws a choice and answers it; the first answer is primary only where it is told so", () => {
    const onAnswer = vi.fn();
    const at = mountQuestion(shell, { question: optionsQuestion(), onAnswer });
    const group = card(at.el, "q1");
    expect(group.getAttribute("role")).toBe("group");
    expect(textOf(document.getElementById(group.getAttribute("aria-labelledby")!)!)).toBe("Allow the push?");
    expect([...group.querySelectorAll("button")].map(textOf)).toEqual(["Allow", "Reject"]);
    expect(primaries(at.el)).toEqual([]);
    at.set({ primary: true });
    expect(primaries(at.el)).toEqual([button(group, "Allow")]);
    wait();
    click(button(group, "Allow"));
    expect(onAnswer.mock.calls).toEqual([["q1", { type: "option", optionId: "yes" }]]);
    // it draws what it is given: the answer shows when the question says so
    at.set({
      question: optionsQuestion({
        status: "done",
        outcome: "answered",
        answer: { type: "option", optionId: "yes" },
        answerLabel: "Allow",
      }),
      className: "max-w-md",
    });
    const ended = card(at.el, "q1");
    expect(ended.dataset.outcome).toBe("answered");
    expect(ended.querySelectorAll("button")).toHaveLength(0);
    expect(textOf($(ended, "[data-part=outcome]"))).toContain("Allow");
    expect(ended.classList.contains("max-w-md")).toBe(true);
  });

  it("keeps a form's mistakes, shows them under its fields, and lets go of them", () => {
    const onAnswer = vi.fn();
    const question = optionsQuestion({ title: "Name it", ask: { type: "form", fields: [NAME, DRAFT] } });
    const at = mountQuestion(shell, { question, onAnswer });
    const group = card(at.el, "q1");
    const name = $<HTMLInputElement>(group, "input:not([type=checkbox])");
    wait();
    click(button(group, "Send answer"));
    frame(2);
    expect(onAnswer).not.toHaveBeenCalled();
    expect(textOf($(group, "[data-part=error]"))).toBe("Enter an answer");
    expect(document.activeElement).toBe(name);
    // drawn again by its parent: the message and what was typed stay
    type(name, " ");
    expect(group.querySelector("[data-part=error]")).toBeNull();
    wait();
    click(button(group, "Send answer"));
    frame(2);
    expect(textOf($(group, "[data-part=error]"))).toBe("Enter an answer");
    at.set({ onAnswer });
    expect(textOf($(group, "[data-part=error]"))).toBe("Enter an answer");
    type(name, "main");
    expect(group.querySelector("[data-part=error]")).toBeNull();
    expect($(group, "input:not([type=checkbox])")).toBe(name);
    wait();
    click(button(group, "Send answer"));
    expect(onAnswer.mock.calls).toEqual([["q1", { type: "form", values: { name: " main", draft: false } }]]);
  });

  it("starts over when another question stands in its place under the same id", () => {
    // every session counts its ids from one: the question of another session can bear the id of this one
    const onAnswer = vi.fn();
    const note: SchemaField = { type: "text", key: "note", label: "Note", required: false };
    const fields = [NAME, note, DRAFT];
    const branch = optionsQuestion({ title: "Name the branch", ask: { type: "form", fields } });
    const at = mountQuestion(shell, { question: branch, onAnswer });
    const texts = () => [...card(at.el, "q1").querySelectorAll<HTMLInputElement>("input:not([type=checkbox])")];
    const draft = () => $<HTMLInputElement>(card(at.el, "q1"), "input[type=checkbox]");
    const [name, words] = texts();
    wait();
    click(button(at.el, "Send answer"));
    frame(2);
    type(words, "wip");
    click(draft());
    expect(textOf($(at.el, "[data-part=error]"))).toBe("Enter an answer");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(draft().checked).toBe(true);

    // the same question a step later (the store hands out a new object): the fields, the mistake and the tick stay
    at.set({ question: { ...branch } });
    expect(texts()).toEqual([name, words]);
    expect(words.value).toBe("wip");
    expect(textOf($(at.el, "[data-part=error]"))).toBe("Enter an answer");
    expect(draft().checked).toBe(true);

    // another question: nothing typed, ticked or marked wrong for the old one is shown for it, and no id is reused
    const ids = [...at.el.querySelectorAll("[id]")].map((el) => el.id);
    const old = card(at.el, "q1");
    at.set({ question: optionsQuestion({ title: "Name the tag", ask: { type: "form", fields } }) });
    expect(card(at.el, "q1")).not.toBe(old);
    expect(textOf(card(at.el, "q1"))).toContain("Name the tag");
    expect(at.el.querySelector("[data-part=error]")).toBeNull();
    expect(texts().map((field) => field.value)).toEqual(["", ""]);
    expect(texts().some((field) => field === name || field === words)).toBe(false);
    expect(texts()[0].getAttribute("aria-invalid")).toBeNull();
    expect(draft().checked).toBe(false);
    const now = [...at.el.querySelectorAll("[id]")].map((el) => el.id);
    expect(now.length).toBe(new Set(now).size);
    expect(now.filter((id) => ids.includes(id))).toEqual([]);
    // a mistake made in it is its own
    wait();
    click(button(at.el, "Send answer"));
    frame(2);
    expect(textOf($(at.el, "[data-part=error]"))).toBe("Enter an answer");
    expect(document.activeElement).toBe(texts()[0]);
    // and it answers as the question it is now
    type(texts()[0], "v2");
    wait();
    click(button(at.el, "Send answer"));
    expect(onAnswer.mock.calls).toEqual([["q1", { type: "form", values: { name: "v2", draft: false } }]]);
  });

  it("answers a yes or no, and opens a page through the app", async () => {
    const onAnswer = vi.fn();
    const onOpen = vi.fn();
    const confirm = optionsQuestion({ title: "Delete the branch?", ask: { type: "form", fields: [] } });
    const at = mountQuestion(shell, { question: confirm, onAnswer, onOpen });
    expect([...card(at.el, "q1").querySelectorAll("button")].map(textOf)).toEqual(["Confirm", "Decline"]);
    wait();
    click(button(at.el, "Confirm"));
    expect(onAnswer.mock.calls).toEqual([["q1", { type: "form", values: {} }]]);

    // another question in its place: the same controller serves it, with no wait of its own to sit out
    const page = optionsQuestion({
      id: "q2",
      title: "Sign in to the registry",
      ask: { type: "url", url: "https://example.com/authorize?state=abc", host: "example.com" },
    });
    at.set({ question: page });
    wait();
    click(button(at.el, "Open example.com in your browser"));
    await settle();
    expect(onOpen.mock.calls).toEqual([["https://example.com/authorize?state=abc"]]);
    expect(onAnswer.mock.calls[1]).toEqual(["q2", { type: "accept" }]);
    // the page is open and has not reported back: it can be opened again, or let go
    at.set({ question: { ...page, status: "idle", outcome: "awaiting", answer: { type: "accept" } } });
    expect([...card(at.el, "q2").querySelectorAll("button")].map(textOf)).toEqual(["Open again", "Dismiss"]);
    wait();
    click(button(at.el, "Open again"));
    await settle();
    expect(onOpen).toHaveBeenCalledTimes(2);
    wait();
    click(button(at.el, "Dismiss"));
    expect(onAnswer.mock.calls[2]).toEqual(["q2", { type: "cancel" }]);
    // and a form in its place is read as the form it is now, not as the question the card started with
    at.set({ question: optionsQuestion({ id: "q3", title: "Name it", ask: { type: "form", fields: [NAME] } }) });
    type($<HTMLInputElement>(card(at.el, "q3"), "input"), "main");
    wait();
    click(button(at.el, "Send answer"));
    expect(onAnswer.mock.calls[3]).toEqual(["q3", { type: "form", values: { name: "main" } }]);
  });

  it("opens a page in a new window itself when the app has no way of its own, and through the app once it has", async () => {
    const onAnswer = vi.fn();
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const href = "https://example.com/authorize?state=abc";
    const question = optionsQuestion({ title: "Sign in", ask: { type: "url", url: href, host: "example.com" } });
    const at = mountQuestion(shell, { question, onAnswer });
    wait();
    click(button(at.el, "Open example.com in your browser"));
    await settle();
    expect(open.mock.calls).toEqual([[href, "_blank", "noopener,noreferrer"]]);
    expect(onAnswer.mock.calls).toEqual([["q1", { type: "accept" }]]);
    // the app gets a way of its own while the card is there: the same controller uses it, and no window is opened
    const onOpen = vi.fn();
    at.set({ onOpen, question: { ...question, status: "idle", outcome: "awaiting", answer: { type: "accept" } } });
    wait();
    click(button(at.el, "Open again"));
    await settle();
    expect(onOpen.mock.calls).toEqual([[href]]);
    expect(open).toHaveBeenCalledTimes(1);
    // and loses it again
    at.set({ onOpen: undefined });
    wait();
    click(button(at.el, "Open again"));
    await settle();
    expect(open).toHaveBeenCalledTimes(2);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("leaves nothing behind when it is unmounted", async () => {
    const at = mountQuestion(shell, { question: optionsQuestion(), onAnswer: nothing });
    expect(page.listeners.length).toBeGreaterThan(3);
    at.unmount();
    await settle();
    expect(waiting()).toEqual([]);
    expect(page.observers.size).toBe(0);
    expect(leftBehind(shell)).toEqual([]);
  });
});

/* ── the plan ── */

describe.each(SHELLS)("ChatPlan: %s", (shell) => {
  const mountPlan = (props: {
    entries: { title: string; status: "done" | "running" | "queued" }[];
    className?: string;
  }) => (shell === "react" ? react((p: typeof props) => <ChatPlan {...p} />, props) : twin(SvelteChatPlan, props));

  it("draws the plan as a strip that opens, and nothing at all for no plan", () => {
    const at = mountPlan({ entries: [] });
    expect(at.el.querySelector("*")).toBeNull();
    at.set({
      entries: [
        { title: "Rebase on main", status: "done" },
        { title: "Push the branch", status: "running" },
        { title: "Open the pull request", status: "queued" },
      ],
      className: "border-t",
    });
    const strip = $<HTMLDetailsElement>(at.el, "details");
    expect(strip.classList.contains("border-t")).toBe(true);
    expect(strip.open).toBe(false);
    expect(textOf($(strip, "summary [data-part=current]"))).toBe("Running: Push the branch");
    expect(textOf($(strip, "summary [data-part=value]"))).toContain("1 of 3 done");
    expect([...strip.querySelectorAll("ol > li")].map(textOf)).toEqual([
      "Done: Rebase on main",
      "Running: Push the branch",
      "Queued: Open the pull request",
    ]);
    expect($(strip, "li[aria-current=step]").textContent).toContain("Push the branch");
    // the reader opens it; the plan moving on does not close it
    act(() => void (strip.open = true));
    at.set({
      entries: [
        { title: "Rebase on main", status: "done" },
        { title: "Push the branch", status: "done" },
        { title: "Open the pull request", status: "running" },
      ],
    });
    expect($(at.el, "details")).toBe(strip);
    expect(strip.open).toBe(true);
    expect(textOf($(strip, "summary [data-part=current]"))).toBe("Running: Open the pull request");
  });
});

/* ── the composer ── */

describe.each(SHELLS)("ChatComposer: %s", (shell) => {
  const parts = (at: { el: HTMLElement }) => ({
    box: $<HTMLTextAreaElement>(at.el, "textarea"),
    action: $<HTMLButtonElement>(at.el, "[data-part=action]"),
    hint: $(at.el, "[data-part=hint]"),
  });

  it("holds its own text: Enter sends it and empties the box, Shift+Enter is a new line", () => {
    const onSubmit = vi.fn();
    const onChange = vi.fn();
    const at = mountComposer(shell, {
      turn: "idle",
      label: "Message the agent",
      defaultValue: "Fix",
      onSubmit,
      onChange,
    });
    const { box, action, hint } = parts(at);
    expect(box.value).toBe("Fix");
    expect(box.getAttribute("aria-label")).toBe("Message the agent");
    expect(box.rows).toBe(1);
    expect(box.getAttribute("enterkeyhint")).toBe("send");
    expect(box.getAttribute("aria-describedby")).toBe(hint.id);
    expect(hint.textContent!.trim()).toBe("Enter sends. Shift+Enter adds a line.");
    expect([textOf(action), action.type, action.disabled]).toEqual(["Send", "button", false]);
    expect(primaries(at.el)).toEqual([action]);
    act(() => box.focus());
    type(box, " the tests");
    expect(onChange).toHaveBeenLastCalledWith("Fix the tests");
    // a new line is the browser's to add
    expect(press("Enter", { shiftKey: true })).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(press("Enter")).toBe(false);
    expect(onSubmit.mock.calls).toEqual([["Fix the tests"]]);
    expect(box.value).toBe("");
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(document.activeElement).toBe(box);
    // nothing to send: nothing is sent, by key or by button
    press("Enter");
    type(box, "   ");
    press("Enter");
    click(action);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    // the parent rendering again does not put the first text back
    type(box, "x");
    at.set({ label: "Message" });
    expect(box.value).toBe("   x");
    expect(box.getAttribute("aria-label")).toBe("Message");
  });

  it("shows the text its parent holds, and tells the parent of every change", () => {
    const onSubmit = vi.fn();
    const heard: string[] = [];
    // eslint-disable-next-line prefer-const
    let at: Mounted<ChatComposerProps>;
    const onChange = (text: string) => {
      heard.push(text);
      at.set({ value: text });
    };
    at = mountComposer(shell, { turn: "idle", label: "Message", value: "Draft", onSubmit, onChange });
    const { box, action } = parts(at);
    expect(box.value).toBe("Draft");
    act(() => box.focus());
    type(box, " one");
    expect(heard).toEqual(["Draft one"]);
    expect(box.value).toBe("Draft one");
    // the parent changes it (a draft restored, a template chosen)
    at.set({ value: "From outside" });
    expect(box.value).toBe("From outside");
    click(action);
    expect(onSubmit.mock.calls).toEqual([["From outside"]]);
    // emptied through the parent, like every other change
    expect(heard).toEqual(["Draft one", ""]);
    expect(box.value).toBe("");
    expect($(at.el, "textarea")).toBe(box);
  });

  it("keeps the text when the send is refused, and puts it back when the send fails", async () => {
    const results: unknown[] = [false];
    const onSubmit = vi.fn((_text: string) => results.shift());
    const at = mountComposer(shell, { turn: "idle", label: "Message", onSubmit });
    const { box } = parts(at);
    act(() => box.focus());
    type(box, "First");
    // refused outright: the text never leaves
    press("Enter");
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(box.value).toBe("First");
    // sent, then it fails: the box is emptied at once and the text comes back
    let fail!: (reason: Error) => void;
    results.push(new Promise((_, reject) => void (fail = reject)));
    press("Enter");
    expect(box.value).toBe("");
    fail(new Error("offline"));
    await settle();
    expect(box.value).toBe("First");
    // the same for a send that resolves to false, and what was typed meanwhile is kept under it
    let answer!: (sent: boolean) => void;
    results.push(new Promise((resolve) => void (answer = resolve)));
    press("Enter");
    expect(box.value).toBe("");
    type(box, "Second");
    answer(false);
    await settle();
    expect(box.value).toBe("First\nSecond");
    // and one that goes through leaves the box as the reader has it
    results.push(Promise.resolve(undefined));
    press("Enter");
    type(box, "Third");
    await settle();
    expect(box.value).toBe("Third");
    expect(onSubmit.mock.calls.map(([text]) => text)).toEqual(["First", "First", "First", "First\nSecond"]);
  });

  it("is one button: Send becomes Stop under the reader's focus, and stops", () => {
    const onSubmit = vi.fn();
    const onStop = vi.fn();
    const at = mountComposer(shell, { turn: "idle", label: "Message", onSubmit, onStop });
    const { box, action, hint } = parts(at);
    type(box, "Go");
    click(action);
    expect(onSubmit.mock.calls).toEqual([["Go"]]);
    expect(document.activeElement).toBe(action);
    const icon = $(action, "svg").innerHTML;
    at.set({ turn: "running" });
    // the same element, so the focus is still on it; only what it says and shows has changed
    expect($(at.el, "[data-part=action]")).toBe(action);
    expect(document.activeElement).toBe(action);
    expect(textOf(action)).toBe("Stop");
    expect($(action, "svg").innerHTML).not.toBe(icon);
    expect(action.disabled).toBe(false);
    // Stop is never the orange button
    expect(primaries(at.el)).toEqual([]);
    expect(hint.textContent!.trim()).toBe("The agent is working. Your message stays here until it is done.");
    // the press that sent is not a Stop
    click(action);
    expect(onStop).not.toHaveBeenCalled();
    wait();
    click(action);
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    // while the agent works, the next message can be written, and it stays
    act(() => box.focus());
    type(box, "And then");
    // Enter sends nothing now, and does not break the line either: it will send again when the turn is over
    expect(press("Enter")).toBe(false);
    expect(press("Enter", { shiftKey: true })).toBe(true);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(box.value).toBe("And then");
    at.set({ turn: "idle" });
    expect(textOf(action)).toBe("Send");
    expect($(at.el, "[data-part=action]")).toBe(action);
    // the press that stopped is not a Send: the draft is not sent by a slow double press
    click(action);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    wait();
    click(action);
    expect(onSubmit.mock.calls[1]).toEqual(["And then"]);
    expect(box.value).toBe("");
  });

  it("gives the orange to a question that waits", () => {
    const at = mountComposer(shell, { turn: "idle", label: "Message", onSubmit: nothing, questions: 1 });
    const { action } = parts(at);
    expect(textOf(action)).toBe("Send");
    expect(primaries(at.el)).toEqual([]);
    at.set({ questions: 0 });
    expect(primaries(at.el)).toEqual([action]);
  });

  it("says what the page it is in can do: a finger has the button, an Apple keyboard has ⌘", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(pointer: coarse)" }));
    const touch = mountComposer(shell, { turn: "idle", label: "Message", onSubmit: nothing });
    frame();
    expect(parts(touch).hint.textContent!.trim()).toBe("Enter adds a line. The button sends.");
    expect(parts(touch).box.getAttribute("enterkeyhint")).toBe("enter");
    touch.unmount();
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
    const mac = mountComposer(shell, { turn: "idle", label: "Message", onSubmit: nothing, submitOn: "mod-enter" });
    frame();
    expect(parts(mac).hint.textContent!.trim()).toBe("Enter adds a line. ⌘+Enter sends.");
  });

  it("sizes the box again when its text is changed from outside", () => {
    // a browser that does not size a text area to its text by itself (jsdom says it does), under a parent that
    // hands its props over as one object, as the hosts of this file do
    vi.stubGlobal("CSS", { supports: () => false });
    const at = mountComposer(shell, { turn: "idle", label: "Message", onSubmit: nothing, value: "One line" });
    const { box } = parts(at);
    // jsdom lays nothing out: the box is told how tall its text is
    let tall = 40;
    Object.defineProperty(box, "scrollHeight", { configurable: true, get: () => tall });
    at.set({ value: "One line\nand another" });
    frame();
    expect(box.style.height).toBe("40px");
    tall = 64;
    at.set({ value: "One line\nand another\nand a third" });
    frame();
    expect(box.style.height).toBe("64px");
  });

  it("sends on Ctrl+Enter when asked to, and says so", () => {
    const onSubmit = vi.fn();
    const at = mountComposer(shell, { turn: "idle", label: "Message", onSubmit, submitOn: "mod-enter" });
    const { box, hint } = parts(at);
    expect(hint.textContent!.trim()).toBe("Enter adds a line. Ctrl+Enter sends.");
    expect(box.getAttribute("enterkeyhint")).toBe("enter");
    act(() => box.focus());
    type(box, "Go");
    expect(press("Enter")).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(press("Enter", { ctrlKey: true })).toBe(false);
    expect(onSubmit.mock.calls).toEqual([["Go"]]);
    // changed while mounted: the same controller reads it
    at.set({ submitOn: "enter" });
    expect(hint.textContent!.trim()).toBe("Enter sends. Shift+Enter adds a line.");
    type(box, "Again");
    expect(press("Enter")).toBe(false);
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it("passes a text area's own attributes on, and is switched off as a whole", () => {
    const at = mountComposer(shell, {
      turn: "idle",
      label: "Message",
      onSubmit: nothing,
      placeholder: "Ask for a change",
      name: "prompt",
      className: "mt-2",
    });
    const { box, action } = parts(at);
    expect([box.placeholder, box.name]).toEqual(["Ask for a change", "prompt"]);
    expect((at.el.firstElementChild as HTMLElement).classList.contains("mt-2")).toBe(true);
    expect(box.classList.contains("mt-2")).toBe(false);
    at.set({ disabled: true });
    expect([box.disabled, action.disabled]).toEqual([true, true]);
  });

  it("leaves nothing behind when it is unmounted", async () => {
    const at = mountComposer(shell, { turn: "idle", label: "Message", onSubmit: nothing });
    const { box, action } = parts(at);
    expect(page.listeners.filter((l) => l.target === box || l.target === action).length).toBeGreaterThan(1);
    at.unmount();
    await settle();
    expect(waiting()).toEqual([]);
    expect(page.observers.size).toBe(0);
    expect(leftBehind(shell)).toEqual([]);
  });
});

describe("ChatComposer, each shell's own way to hold it", () => {
  it("React: start and end are nodes inside the frame, and ref is the text area", () => {
    const ref = { current: null as HTMLTextAreaElement | null };
    const at = react((p: ChatComposerProps) => <ChatComposer {...p} />, {
      turn: "idle",
      label: "Message",
      onSubmit: nothing,
      ref,
      start: <span data-slot="start">+</span>,
      end: <span data-slot="end">@</span>,
    });
    const box = $(at.el, "textarea");
    expect(ref.current).toBe(box);
    const frame = box.parentElement!;
    expect(frame.contains($(at.el, "[data-slot=start]"))).toBe(true);
    expect(frame.contains($(at.el, "[data-slot=end]"))).toBe(true);
    expect($(at.el, "[data-slot=start]").compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(box.compareDocumentPosition($(at.el, "[data-slot=end]")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(frame.contains($(at.el, "[data-part=action]"))).toBe(false);
  });

  it("Svelte: start and end are snippets inside the frame, value and element are bindable", async () => {
    const onSubmit = vi.fn();
    const el = host();
    page.watching = true;
    const slot = (name: string, text: string) =>
      createRawSnippet(() => ({ render: () => `<span data-slot="${name}">${text}</span>` }));
    const instance = mount(ChatComposerBound, {
      target: el,
      props: {
        text: "Draft",
        turn: "idle",
        label: "Message",
        onSubmit,
        start: slot("start", "+"),
        end: slot("end", "@"),
      },
    }) as { get(): string | undefined; set(next: string): void; box(): HTMLTextAreaElement | undefined };
    flushSync();
    cleanups.push(() => void unmount(instance));
    const box = $<HTMLTextAreaElement>(el, "textarea");
    expect(instance.box()).toBe(box);
    const frame = box.parentElement!;
    expect(frame.contains($(el, "[data-slot=start]"))).toBe(true);
    expect(frame.contains($(el, "[data-slot=end]"))).toBe(true);
    expect($(el, "[data-slot=start]").compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(box.compareDocumentPosition($(el, "[data-slot=end]")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // bound both ways
    expect(box.value).toBe("Draft");
    type(box, " one");
    expect(instance.get()).toBe("Draft one");
    instance.set("From outside");
    flushSync();
    expect(box.value).toBe("From outside");
    act(() => box.focus());
    press("Enter");
    expect(onSubmit.mock.calls).toEqual([["From outside"]]);
    expect(instance.get()).toBe("");
    expect(box.value).toBe("");
    // a send that fails puts the text back into the parent's value too
    let fail!: (reason: Error) => void;
    onSubmit.mockImplementationOnce(() => new Promise((_, reject) => void (fail = reject)));
    type(box, "Lost?");
    press("Enter");
    expect(instance.get()).toBe("");
    fail(new Error("offline"));
    await settle();
    expect(instance.get()).toBe("Lost?");
    expect(box.value).toBe("Lost?");
  });
});

/* ── a chat handed its state ── */

describe.each(SHELLS)("Chat: %s", (shell) => {
  const handlers = { onSubmit: nothing, onStop: nothing, onAnswer: nothing };
  /** jsdom lays nothing out: the scroller is told its size, and the reader scrolls it. */
  function scrollable(el: HTMLElement) {
    const scroller = $(el, "[role=region]");
    Object.defineProperty(scroller, "clientHeight", { configurable: true, value: 100 });
    Object.defineProperty(scroller, "scrollHeight", { configurable: true, value: 1000 });
    return {
      scroller,
      scrollTo(top: number) {
        act(() => {
          scroller.scrollTop = top;
          scroller.dispatchEvent(new Event("scroll"));
        });
        flushSync();
      },
    };
  }

  it("is named by its label until the session has a title, and fits the outline it is given", () => {
    const state = say(running(), "# Plan\n\nText.");
    const at = mountChat(shell, { ...handlers, state, label: "Build agent", level: 2, className: "max-w-xl" });
    const panel = $(at.el, "section");
    expect(panel.classList.contains("max-w-xl")).toBe(true);
    expect($(at.el, "h2[data-part=title]").textContent).toBe("Build agent");
    expect($(at.el, "[role=region]").getAttribute("aria-label")).toBe("Build agent");
    // the agent's headings come one level under the chat's own
    expect($(at.el, "[data-role=agent] [role=heading]").getAttribute("aria-level")).toBe("3");
    // no agent named: the rows and the box say what they can
    expect(textOf($(at.el, "[data-item=author]"))).toBe("Agent");
    expect($(at.el, "textarea").getAttribute("aria-label")).toBe("Message");
    at.set({ state: { ...state, title: "Ship the fix", agent: { name: "Claude" } } });
    expect($(at.el, "h2[data-part=title]").textContent).toBe("Ship the fix");
    // the transcript keeps the name the app gave it: a title can be anything, and two chats may share one
    expect($(at.el, "[role=region]").getAttribute("aria-label")).toBe("Build agent");
    expect(textOf($(at.el, "[data-item=author]"))).toBe("Claude");
    expect($(at.el, "textarea").getAttribute("aria-label")).toBe("Message Claude");
    at.set({ agent: { name: "Builder" } });
    expect(textOf($(at.el, "[data-item=author]"))).toBe("Builder");
    expect($<HTMLTextAreaElement>(at.el, "textarea").placeholder).toBe("Message Builder");
    at.set({ level: undefined });
    expect($(at.el, "h3[data-part=title]").textContent).toBe("Ship the fix");
    expect($(at.el, "[data-role=agent] [role=heading]").getAttribute("aria-level")).toBe("4");
  });

  it("offers the session's options only when it can change them", () => {
    const options = [
      {
        id: "mode",
        label: "Mode",
        category: "mode",
        kind: "select" as const,
        value: "ask",
        choices: [
          { value: "ask", label: "Ask first" },
          { value: "code", label: "Write code" },
        ],
      },
    ];
    const state = { ...say(running(), "Text."), options };
    const at = mountChat(shell, { ...handlers, state, label: "Chat" });
    expect(at.el.querySelector("[data-menu]")).toBeNull();
    const onOptionChange = vi.fn();
    at.set({ onOptionChange });
    const mode = $(at.el, "[role=group][aria-label=Mode]");
    // where the frame's recipe looks for them (CHAT.root lays a narrow header out by this): beside the status, in the Panel's actions
    expect(mode.parentElement?.dataset.part).toBe("actions");
    expect($(at.el, "[data-chat-header]").parentElement).toBe(mode.parentElement);
    expect($(at.el, "[data-part=actions]:has(> [role=group]) > [data-chat-header]")).toBe(
      $(at.el, "[data-chat-header]"),
    );
    click($(mode, "button[aria-haspopup=menu]"));
    click($(mode, "[role=menu] [data-id=code]"));
    expect(onOptionChange.mock.calls).toEqual([["mode", "code"]]);
    // it shows what the state says, not what was pressed
    expect(textOf($(mode, "button[aria-haspopup=menu]"))).toBe("Ask first");
    at.set({ state: { ...state, options: [{ ...options[0], value: "code" }] } });
    expect(textOf($(mode, "button[aria-haspopup=menu]"))).toBe("Write code");
  });

  it("has one primary button at a time: the oldest question's, else Send", () => {
    // a question asked outside a turn: the agent is idle, and Send would be orange if nothing waited
    let state = askAllow(createChatState(), "Allow the hook to run?");
    const first = lastId(state);
    state = askAllow(state, "And the other one?");
    const second = lastId(state);
    const at = mountChat(shell, { ...handlers, state, label: "Chat" });
    const send = button(at.el, "Send");
    expect(primaries(at.el)).toEqual([button(card(at.el, first), "Allow")]);
    at.set({ state: (state = settleQuestion(state, first, "answered", { type: "option", optionId: "yes" })) });
    expect(primaries(at.el)).toEqual([button(card(at.el, second), "Allow")]);
    at.set({ state: (state = settleQuestion(state, second, "answered", { type: "option", optionId: "no" })) });
    expect(primaries(at.el)).toEqual([send]);
    // while the agent works nothing is orange but the work
    at.set({ state: startTurn(state, 1, [{ type: "text", text: "Go" }]) });
    expect(primaries(at.el)).toEqual([]);
    expect(textOf($(at.el, "[data-part=action]"))).toBe("Stop");
  });

  it("starts the composer with a draft, and says how it changes", () => {
    const onDraftChange = vi.fn();
    const onSubmit = vi.fn();
    const state = createChatState();
    const props: ChatProps = { ...handlers, onSubmit, onDraftChange, state, label: "Chat", draft: "Half a thought" };
    // an app passes each prop on its own: rendering again with a new state passes the same draft, which is not news
    const at = shell === "react" ? mountChat(shell, props) : mountDraftChat(props);
    const box = $<HTMLTextAreaElement>(at.el, "textarea");
    expect(box.value).toBe("Half a thought");
    act(() => box.focus());
    type(box, ", finished");
    expect(onDraftChange).toHaveBeenLastCalledWith("Half a thought, finished");
    // the chat rendering again does not bring the first draft back
    at.set({ state: { ...state, title: "Renamed" } });
    expect(box.value).toBe("Half a thought, finished");
    press("Enter");
    expect(onSubmit.mock.calls).toEqual([["Half a thought, finished"]]);
    expect(onDraftChange).toHaveBeenLastCalledWith("");
    expect(box.value).toBe("");
  });

  it("two chats on a page are two regions with their own names and ids", () => {
    const state = askForm(say(running(), "Text."), "Name it", [NAME]);
    const first = mountChat(shell, { ...handlers, state, label: "Build agent" });
    const second = mountChat(shell, { ...handlers, state, label: "Review agent" });
    const names = [...document.querySelectorAll("[role=region]")].map((el) => el.getAttribute("aria-label"));
    expect(names).toEqual(["Build agent", "Review agent"]);
    const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
    expect(ids.length).toBeGreaterThanOrEqual(6);
    expect(new Set(ids).size).toBe(ids.length);
    // each label points at a field of its own chat
    for (const at of [first, second]) {
      const label = $<HTMLLabelElement>(at.el, "label[for]");
      expect(at.el.contains(document.getElementById(label.htmlFor))).toBe(true);
    }
  });

  it("shows where to go while the reader is somewhere else in the transcript", () => {
    let state = say(running(), "Text.");
    const at = mountChat(shell, { ...handlers, state, label: "Chat" });
    const { scroller, scrollTo } = scrollable(at.el);
    // at the end: nothing stands over the transcript
    scrollTo(1000);
    expect(at.el.querySelector("[data-chat-jump]")).toBeNull();
    scrollTo(300);
    const latest = $(at.el, "[data-chat-jump]");
    expect(textOf(latest)).toBe("Latest");
    expect(latest.hasAttribute("data-jump-end")).toBe(true);
    // a question opens while the reader is away: the button leads to it, and nothing moves under them
    state = askAllow(state, "Allow the push?");
    const id = lastId(state);
    at.set({ state });
    expect(scroller.scrollTop).toBe(300);
    const needs = $(at.el, "[data-chat-jump]");
    expect(textOf(needs)).toBe("Needs you");
    expect(needs.getAttribute("data-jump-question")).toBe(id);
    expect(document.activeElement).not.toBe(questionControl(card(at.el, id)));
    click(needs);
    frame(2);
    expect(document.activeElement).toBe(questionControl(card(at.el, id)));
    // the row over the composer goes to the same place
    act(() => $<HTMLElement>(at.el, "textarea").focus());
    click(button(at.el, "Show the question"));
    frame(2);
    expect(document.activeElement).toBe(questionControl(card(at.el, id)));
    // back at the end, the button goes away
    state = settleQuestion(state, id, "answered", { type: "option", optionId: "yes" });
    at.set({ state });
    scrollTo(300);
    click($(at.el, "[data-chat-jump]"));
    expect(scroller.scrollTop).toBe(1000);
    act(() => void scroller.dispatchEvent(new Event("scroll")));
    flushSync();
    expect(at.el.querySelector("[data-chat-jump]")).toBeNull();
  });

  it("brings a question that opens in front of a reader who is following, and not of one who is not", () => {
    let state = say(running(), "Text.");
    const at = mountChat(shell, { ...handlers, state, label: "Chat" });
    const { scroller, scrollTo } = scrollable(at.el);
    scrollTo(900);
    expect(at.el.querySelector("[data-chat-jump]")).toBeNull();
    // the view is the first 100 px of the page; every card is drawn 300 tall, 500 down the transcript
    const real = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this === scroller) return { top: 0, bottom: 100 } as DOMRect;
      if (this.hasAttribute("data-question"))
        return { top: 500 - scroller.scrollTop, bottom: 800 - scroller.scrollTop } as DOMRect;
      return real.call(this);
    });
    state = askAllow(state, "Allow the push?");
    at.set({ state });
    // its start is in view, and the transcript no longer runs away under it
    expect(scroller.scrollTop).toBe(500);
    expect($(at.el, "[data-chat-jump]")).not.toBeNull();
    // a second question while the reader is up there moves nothing
    scrollTo(200);
    state = askAllow(state, "And the tag?");
    at.set({ state });
    expect(scroller.scrollTop).toBe(200);
  });

  it("shows a question that is open when the chat arrives", () => {
    // the view is 100 px; every card is drawn 300 tall, 500 down the transcript, with more text after it
    const real = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this.getAttribute("role") === "region") return { top: 0, bottom: 100 } as DOMRect;
      const scroller = this.closest<HTMLElement>("[role=region]");
      if (scroller && this.hasAttribute("data-question"))
        return { top: 500 - scroller.scrollTop, bottom: 800 - scroller.scrollTop } as DOMRect;
      return real.call(this);
    });
    const state = say(askAllow(say(running(), "Text."), "Allow the push?"), "And more text after it.", "m2");
    const at = mountChat(shell, { ...handlers, state, label: "Chat" });
    // its start is in view: not the end of the transcript, where the question would be out of sight
    expect($(at.el, "[role=region]").scrollTop).toBe(500);
    // focus is not moved for a question nobody asked to see
    expect(
      card(at.el, lastId(askAllow(say(running(), "Text."), "Allow the push?"))).contains(document.activeElement),
    ).toBe(false);
    at.unmount();
    // a chat with nothing open arrives at its end
    const plain = mountChat(shell, { ...handlers, state: say(running(), "Text."), label: "Chat" });
    expect($(plain.el, "[role=region]").scrollTop).toBe(0);
  });

  it("does not move the transcript under a reader who is inside a question", async () => {
    let state = askForm(say(running(), "Text."), "Name it", [NAME]);
    const id = lastId(state);
    const at = mountChat(shell, { ...handlers, state, label: "Chat" });
    const { scroller, scrollTo } = scrollable(at.el);
    const grow = (height: number) =>
      Object.defineProperty(scroller, "scrollHeight", { configurable: true, value: height });
    scrollTo(900);
    expect(at.el.querySelector("[data-chat-jump]")).toBeNull();
    // the reader is at the end and follows: text that arrives takes them along
    grow(1200);
    at.set({ state: (state = say(state, " More.", "m2")) });
    await settle();
    expect(scroller.scrollTop).toBe(1200);
    // they start to fill in the form: what arrives now leaves the card where it is
    act(() => $<HTMLInputElement>(card(at.el, id), "input").focus());
    grow(1500);
    at.set({ state: (state = say(state, " And more.", "m2")) });
    await settle();
    expect(scroller.scrollTop).toBe(1200);
    // they leave it for the composer: the transcript follows again
    act(() => $<HTMLElement>(at.el, "textarea").focus());
    grow(1800);
    at.set({ state: (state = say(state, " The last of it.", "m2")) });
    await settle();
    expect(scroller.scrollTop).toBe(1800);
  });

  it("leads to the end, not to a question the reader already has in front of them", () => {
    let state = askAllow(say(running(), "Text."), "Allow the push?");
    const id = lastId(state);
    const at = mountChat(shell, { ...handlers, state, label: "Chat" });
    const { scroller, scrollTo } = scrollable(at.el);
    // the view is the first 100 px; the question's first button is drawn 40 tall, 500 down the transcript
    const real = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this === scroller) return { top: 0, bottom: 100 } as DOMRect;
      if (this === questionControl(card(at.el, id)))
        return { top: 500 - scroller.scrollTop, bottom: 540 - scroller.scrollTop } as DOMRect;
      return real.call(this);
    });
    const jump = () => $(at.el, "[data-chat-jump]");
    scrollTo(900);
    // the reader scrolls up past the question: the button leads to it
    scrollTo(100);
    expect(textOf(jump())).toBe("Needs you");
    expect(jump().getAttribute("data-jump-question")).toBe(id);
    // they scroll down until its button is in view: nothing to lead to but the end, and the button is the same button
    const button = jump();
    scrollTo(480);
    expect(jump()).toBe(button);
    expect(textOf(button)).toBe("Latest");
    expect(button.hasAttribute("data-jump-end")).toBe(true);
    expect(button.hasAttribute("data-jump-question")).toBe(false);
    // past it again
    scrollTo(700);
    expect(textOf(jump())).toBe("Needs you");
    // and without a scroll: the transcript is drawn again with the question where the reader is
    scroller.scrollTop = 470;
    at.set({ state: (state = say(state, " More.", "m2")) });
    frame();
    expect(textOf(jump())).toBe("Latest");
  });

  it("goes to the end when the reader sends a message, wherever they were reading", () => {
    let state = finish(say(running(), "Text."));
    const at = mountChat(shell, { ...handlers, state, label: "Chat" });
    const { scroller, scrollTo } = scrollable(at.el);
    scrollTo(1000);
    scrollTo(300);
    expect($(at.el, "[data-chat-jump]")).not.toBeNull();
    // what the agent adds leaves a reader who is away where they are
    at.set({ state: (state = { ...state, title: "Renamed" }) });
    expect(scroller.scrollTop).toBe(300);
    // what they send themselves is what they look for next
    at.set({ state: (state = startTurn(state, 2, [{ type: "text", text: "And now this" }])) });
    expect(scroller.scrollTop).toBe(1000);
    act(() => void scroller.dispatchEvent(new Event("scroll")));
    flushSync();
    expect(at.el.querySelector("[data-chat-jump]")).toBeNull();
    // and only that step: the answer streaming in does not pull a reader who went up again
    scrollTo(300);
    at.set({ state: (state = say(state, "Sure.", "m2")) });
    expect(scroller.scrollTop).toBe(300);
  });

  it("goes to the end when the reader answers the last question that waits, and not before", () => {
    let state = askAllow(say(running(), "Text."), "Allow the push?");
    const first = lastId(state);
    state = askAllow(state, "And the tag?");
    const second = lastId(state);
    const onAnswer = vi.fn();
    const at = mountChat(shell, { ...handlers, onAnswer, state, label: "Chat" });
    const { scroller, scrollTo } = scrollable(at.el);
    // the reader went up to the questions
    scrollTo(1000);
    scrollTo(300);
    expect($(at.el, "[data-chat-jump]")).not.toBeNull();
    wait();
    click(button(card(at.el, first), "Allow"));
    expect(onAnswer.mock.calls).toEqual([[first, { type: "option", optionId: "yes" }]]);
    at.set({ state: (state = settleQuestion(state, first, "answered", { type: "option", optionId: "yes" })) });
    frame(2);
    // another question still waits: focus takes the reader to it, and nothing goes to the end
    expect(scroller.scrollTop).toBe(300);
    expect(card(at.el, second).contains(document.activeElement)).toBe(true);
    wait();
    click(button(card(at.el, second), "Reject"));
    at.set({ state: (state = settleQuestion(state, second, "answered", { type: "option", optionId: "no" })) });
    // nothing waits any more: what the agent does with the answer is what the reader looks for next
    expect(scroller.scrollTop).toBe(1000);
    act(() => void scroller.dispatchEvent(new Event("scroll")));
    flushSync();
    expect(at.el.querySelector("[data-chat-jump]")).toBeNull();
    frame(2);
    expect(document.activeElement).toBe($(at.el, "textarea"));
    // only that step: a reader who goes up again is left there while the agent goes on
    scrollTo(300);
    at.set({ state: (state = say(state, " Pushed.", "m2")) });
    expect(scroller.scrollTop).toBe(300);
    // and a question that is taken from the reader moves nobody
    state = askAllow(state, "One more?");
    const third = lastId(state);
    at.set({ state });
    scrollTo(300);
    at.set({ state: (state = settleQuestion(state, third, "withdrawn")) });
    expect(scroller.scrollTop).toBe(300);
  });

  it("says aloud what happened, once, and nothing for what the reader did", () => {
    let state = say(running(), "Text.");
    const at = mountChat(shell, { ...handlers, state, label: "Chat" });
    const said = (level: string) => [...at.el.querySelectorAll(`[data-chat-announcer=${level}] > *`)].map(textOf);
    // nothing for the state it arrived with, nor for text as it comes
    at.set({ state: (state = say(state, " More.")) });
    expect([said("polite"), said("assertive")]).toEqual([[], []]);
    state = askAllow(state, "Allow the push?");
    const id = lastId(state);
    at.set({ state });
    expect(said("assertive")).toEqual(["Agent asks: Allow the push?"]);
    // rendering again with the same state says nothing twice
    at.set({ label: "Chat with the agent" });
    at.set({ state });
    expect(said("assertive")).toEqual(["Agent asks: Allow the push?"]);
    at.set({ state: (state = settleQuestion(state, id, "answered", { type: "option", optionId: "yes" })) });
    expect(said("polite")).toEqual([]);
    at.set({ state: (state = finish(state)) });
    expect(said("polite")).toEqual(["Agent finished. Text."]);
    // a message is taken out again once it has been read out
    wait(10_000);
    expect([said("polite"), said("assertive")]).toEqual([[], []]);
  });

  it("starts the transcript over when another session's state is handed to it", () => {
    const first = askForm(say(running(), "Text."), "Name it", [NAME]);
    const id = lastId(first);
    const at = mountChat(shell, { ...handlers, state: first, label: "Chat" });
    wait();
    click(button(card(at.el, id), "Send answer"));
    frame(2);
    expect(card(at.el, id).querySelector("[data-part=error]")).not.toBeNull();
    const list = $(at.el, "ol[data-chat]");
    const box = $(at.el, "textarea");
    const other = askAllow(say(running("Else"), "Other."), "Delete the branch?");
    at.set({ state: other });
    expect($(at.el, "ol[data-chat]")).not.toBe(list);
    expect(at.el.querySelector("[data-part=error]")).toBeNull();
    expect(textOf($(card(at.el, id), "[data-part=title]"))).toBe("Delete the branch?");
    // the frame around it is the same frame: the composer and what is in it stay
    expect($(at.el, "textarea")).toBe(box);
    // of what the other session holds, only the question that waits is said
    expect([...at.el.querySelectorAll("[data-chat-announcer=assertive] > *")].map(textOf)).toEqual([
      "Agent asks: Delete the branch?",
    ]);
  });
});

/* ── a chat without ACP: whole messages in, the composer extended ── */

describe.each(SHELLS)("a chat fed whole messages: %s", (shell) => {
  /** jsdom lays nothing out: the scroller is told its size, and the reader scrolls it. */
  function scrollable(el: HTMLElement) {
    const scroller = $(el, "[role=region]");
    Object.defineProperty(scroller, "clientHeight", { configurable: true, value: 100 });
    Object.defineProperty(scroller, "scrollHeight", { configurable: true, value: 1000 });
    return {
      scroller,
      scrollTo(top: number) {
        act(() => {
          scroller.scrollTop = top;
          scroller.dispatchEvent(new Event("scroll"));
        });
        flushSync();
      },
    };
  }
  const message = (messageId: string, from: "user" | "agent", text: string) => ({ messageId, from, text });

  it("shows what a poll brings, with no Stop and no answers to give, and keeps the reader's place", () => {
    // the app's backend: a list of whole messages, handed over whole at every poll
    const chat = createChat();
    let backend = [message("w-1", "user", "Why is the login test red?"), message("w-2", "agent", "The fixture.")];
    chat.update((state) => upsertMessages(state, backend));
    let turn = 0;
    const onSubmit = vi.fn((text: string) => void (turn = chat.startTurn([{ type: "text", text }])));
    // no onStop, no onAnswer: this app has neither
    const at = mountChat(shell, { state: chat.get(), label: "Work order chat", onSubmit });
    const show = () => at.set({ state: chat.get() });
    const poll = (list: typeof backend) => {
      chat.update((state) => upsertMessages(state, list));
      show();
    };
    const rows = () => [...at.el.querySelectorAll<HTMLElement>("ol[data-chat] > li")];
    // a message of the reader's is marked "You" for a screen reader
    const words = () => rows().map((li) => `${li.dataset.item}:${textOf(li)}`);
    const action = $<HTMLButtonElement>(at.el, "[data-part=action]");
    const box = $<HTMLTextAreaElement>(at.el, "textarea");
    const hint = () => textOf($(at.el, "[data-part=hint]"));
    const said = () => [...at.el.querySelectorAll("[data-chat-announcer=polite] > *")].map(textOf);
    expect(words()).toEqual(["message:YouWhy is the login test red?", "author:Agent", "message:The fixture."]);
    expect(primaries(at.el)).toEqual([action]);

    // the reader sends: the app starts a turn with their words and waits for the reply
    act(() => box.focus());
    type(box, "Fix it");
    press("Enter");
    expect(onSubmit.mock.calls).toEqual([["Fix it"]]);
    show();
    expect(words()).toEqual([
      "message:YouWhy is the login test red?",
      "author:Agent",
      "message:The fixture.",
      "message:YouFix it",
      "activity:Working",
    ]);
    // nothing stops this app's turn, so no Stop: the one button is Send, and it waits
    expect(textOf(action)).toBe("Send");
    expect(action.getAttribute("aria-disabled")).toBe("true");
    expect(action.disabled).toBe(false);
    expect(primaries(at.el)).toEqual([]);
    expect([...at.el.querySelectorAll("button")].some((b) => textOf(b) === "Stop")).toBe(false);
    expect(hint()).toBe("The agent is working. Your message stays here until it is done.");
    // and Enter, a click or a key on it sends nothing: the draft stays, and so does focus
    type(box, "And the other one");
    press("Enter");
    expect(document.activeElement).toBe(box);
    click(action);
    activate();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(box.value).toBe("And the other one");
    expect(document.activeElement).toBe(action);

    // the next poll has the reader's message under the backend's id, and the start of the reply
    backend = [...backend, message("w-3", "user", "Fix it"), message("w-4", "agent", "Updating the")];
    poll(backend);
    expect(words()).toEqual([
      "message:YouWhy is the login test red?",
      "author:Agent",
      "message:The fixture.",
      "message:YouFix it",
      "author:Agent",
      "message:Updating the",
    ]);
    // the reader goes up to read; the reply grows in its place, and they stay where they are
    const { scroller, scrollTo } = scrollable(at.el);
    scrollTo(1000);
    scrollTo(300);
    const reply = rows()[5];
    backend = backend.map((m) => (m.messageId === "w-4" ? { ...m, text: "Updating the fixture. Done." } : m));
    poll(backend);
    expect(rows()[5]).toBe(reply);
    expect(textOf(reply)).toBe("Updating the fixture. Done.");
    expect(rows()).toHaveLength(6);
    expect(scroller.scrollTop).toBe(300);
    expect(textOf($(at.el, "[data-chat-jump]"))).toBe("Latest");
    // the same list again draws nothing new
    const before = serialise(at.el);
    poll(backend.map((m) => ({ ...m })));
    expect(serialise(at.el)).toEqual(before);

    // the app knows the reply is whole: the turn ends, and Send is the primary action again
    chat.endTurn(turn, { kind: "stop", reason: "end_turn" });
    show();
    expect(action.hasAttribute("aria-disabled")).toBe(false);
    expect(primaries(at.el)).toEqual([action]);
    expect(hint()).toBe("Enter sends. Shift+Enter adds a line.");
    expect(said()).toEqual(["Agent finished. Updating the fixture."]);
    expect(scroller.scrollTop).toBe(300);
    // a message that arrives outside a turn is shown, and not said aloud
    backend = [...backend, message("w-5", "agent", "Also: the nightly run is green.")];
    poll(backend);
    expect(textOf(rows()[rows().length - 1])).toBe("Also: the nightly run is green.");
    expect(said()).toEqual(["Agent finished. Updating the fixture."]);
    // what was kept in the box is sent now
    act(() => box.focus());
    press("Enter");
    expect(onSubmit.mock.calls[1]).toEqual(["And the other one"]);
  });

  it("holds the app's own things in its composer: before the text, after it, and the line under it", () => {
    const start =
      shell === "react" ? (
        <span data-slot="start">About: WO-1093</span>
      ) : (
        createRawSnippet(() => ({ render: () => `<span data-slot="start">About: WO-1093</span>` }))
      );
    const end =
      shell === "react" ? (
        <button type="button" data-slot="end">
          Dictate
        </button>
      ) : (
        createRawSnippet(() => ({ render: () => `<button type="button" data-slot="end">Dictate</button>` }))
      );
    const props = {
      state: createChatState(),
      label: "Chat",
      onSubmit: nothing,
      composerStart: start,
      composerEnd: end,
      composerHint: "Recording · 0:03. Press Dictate to finish.",
    } as ChatProps;
    const at = mountChat(shell, props);
    const box = $<HTMLTextAreaElement>(at.el, "textarea");
    const frame = box.parentElement!;
    expect(frame.contains($(at.el, "[data-slot=start]"))).toBe(true);
    expect(frame.contains($(at.el, "[data-slot=end]"))).toBe(true);
    expect($(at.el, "[data-slot=start]").compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(box.compareDocumentPosition($(at.el, "[data-slot=end]")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // the line under the box says the app's words, and is still only the box's description: it does not chatter
    const hint = $(at.el, "[data-part=hint]");
    expect(textOf(hint)).toBe("Recording · 0:03. Press Dictate to finish.");
    expect(box.getAttribute("aria-describedby")).toBe(hint.id);
    expect(hint.closest("[aria-live]")).toBeNull();
    at.set({ composerHint: "Recording · 0:04. Press Dictate to finish." });
    expect($(at.el, "[data-part=hint]")).toBe(hint);
    expect(textOf(hint)).toBe("Recording · 0:04. Press Dictate to finish.");
    expect([...at.el.querySelectorAll("[data-chat-announcer] > *")]).toEqual([]);
    // the app is done with it: the line says which key sends again
    at.set({ composerHint: undefined });
    expect(textOf(hint)).toBe("Enter sends. Shift+Enter adds a line.");
    // it was the primary button all along: the app's own button is not
    expect(primaries(at.el)).toEqual([$(at.el, "[data-part=action]")]);
  });
});

describe.each(SHELLS)("Chat and ChatComposer slots as plain text: %s", (shell) => {
  it("takes a string before and after the text, as well as markup", () => {
    const composer = mountComposer(shell, {
      turn: "idle",
      label: "Message the agent",
      onSubmit: nothing,
      start: "About: WO-1093",
      end: "Draft",
    });
    const addons = [...composer.el.querySelectorAll("[data-part=addon]")].map(textOf);
    expect(addons).toEqual(["About: WO-1093", "Draft"]);
    const chat = mountChat(shell, {
      state: createChatState(),
      label: "Chat",
      onSubmit: nothing,
      composerStart: "About: WO-1094",
      composerEnd: "Draft",
    });
    expect([...chat.el.querySelectorAll("[data-part=addon]")].map(textOf)).toEqual(["About: WO-1094", "Draft"]);
  });
});

describe("a chat fed whole messages, in both shells", () => {
  it("is the same page in both shells, with the composer's slots and hint", () => {
    const state = upsertMessage(startTurn(createChatState(), 1, [{ type: "text", text: "Go" }]), {
      messageId: "a",
      from: "agent",
      text: "On it.",
    });
    const hint = "Recording · 0:03. Press Dictate to finish.";
    const html = `<button type="button" aria-pressed="true">Dictate</button>`;
    const react = mountChat("react", {
      state,
      label: "Chat",
      onSubmit: nothing,
      composerEnd: (
        <button type="button" aria-pressed="true">
          Dictate
        </button>
      ),
      composerHint: hint,
    });
    const svelteAt = mountChat("svelte", {
      state,
      label: "Chat",
      onSubmit: nothing,
      composerEnd: createRawSnippet(() => ({ render: () => html })) as unknown as ReactNode,
      composerHint: hint,
    });
    expect(serialise(svelteAt.el)).toEqual(serialise(react.el.firstElementChild!));
    expect(textOf($(react.el, "[data-part=action]"))).toBe("Send");
    expect($(react.el, "[data-part=action]").getAttribute("aria-disabled")).toBe("true");
  });
});

/* ── package G: the draft an app writes, a decision, commands in the composer ── */

describe.each(SHELLS)("Chat: a draft the app holds: %s", (shell) => {
  const nothing = () => undefined;
  const TRANSCRIPT = "Ask the platform team.";

  /** A chat whose app keeps the draft in its own state, as `draft` with `onDraftChange` (Svelte: also bound). */
  function held(bound = false) {
    const heard: string[] = [];
    const onSubmit = vi.fn();
    // eslint-disable-next-line prefer-const
    let at: Mounted<ChatProps>;
    const props: ChatProps = {
      state: createChatState(),
      label: "Chat",
      onSubmit,
      onStop: nothing,
      onAnswer: nothing,
      draft: "",
      onDraftChange: (text) => {
        heard.push(text);
        if (!bound) at.set({ draft: text });
      },
    };
    at = shell === "react" ? mountChat(shell, props) : mountDraftChat({ ...props, bound });
    const box = $<HTMLTextAreaElement>(at.el, "textarea");
    return { at, box, heard, onSubmit };
  }

  for (const bound of shell === "svelte" ? [false, true] : [false])
    it(`shows what the app writes, tells it every edit, and empties through it on Send${bound ? " (bind:draft)" : ""}`, () => {
      const { at, box, heard, onSubmit } = held(bound);
      // the app writes a transcript into the box while the reader is in it, at the end
      act(() => box.focus());
      at.set({ draft: TRANSCRIPT });
      expect(box.value).toBe(TRANSCRIPT);
      expect(box.selectionStart).toBe(TRANSCRIPT.length);
      // the app's own change is not reported back to it
      expect(heard).toEqual([]);
      type(box, " Today.");
      expect(heard).toEqual([`${TRANSCRIPT} Today.`]);
      if (bound) expect((at as ReturnType<typeof mountDraftChat>).draft()).toBe(`${TRANSCRIPT} Today.`);
      // a second transcript lands at the end; a reader who was in the middle stays there
      box.setSelectionRange(3, 3);
      at.set({ draft: `${TRANSCRIPT} Today. More.` });
      expect(box.value).toBe(`${TRANSCRIPT} Today. More.`);
      expect(box.selectionStart).toBe(3);
      press("Enter");
      expect(onSubmit.mock.calls).toEqual([[`${TRANSCRIPT} Today. More.`]]);
      expect(heard.at(-1)).toBe("");
      expect(box.value).toBe("");
      if (bound) expect((at as ReturnType<typeof mountDraftChat>).draft()).toBe("");
    });

  it("defaultDraft is only where the box starts: a new one, or rendering again, keeps what the reader typed", () => {
    const props: ChatProps = {
      state: createChatState(),
      label: "Chat",
      onSubmit: nothing,
      onAnswer: nothing,
      defaultDraft: "Start",
    };
    const at = mountChat(shell, props);
    const box = $<HTMLTextAreaElement>(at.el, "textarea");
    expect(box.value).toBe("Start");
    act(() => box.focus());
    type(box, " here");
    at.set({ state: { ...createChatState(), title: "Renamed" } });
    expect(box.value).toBe("Start here");
    at.set({ defaultDraft: "Something else" });
    expect(box.value).toBe("Start here");
  });

  it("draft without onDraftChange is still the text: rendering again keeps what the reader typed, a new draft replaces it", () => {
    const onSubmit = vi.fn();
    const props: ChatProps = { state: createChatState(), label: "Chat", onSubmit, onAnswer: nothing, draft: "Start" };
    const at = shell === "react" ? mountChat(shell, props) : mountDraftChat(props);
    const box = $<HTMLTextAreaElement>(at.el, "textarea");
    expect(box.value).toBe("Start");
    act(() => box.focus());
    type(box, " here");
    // the same draft again is not news
    at.set({ state: { ...createChatState(), title: "Renamed" } });
    expect(box.value).toBe("Start here");
    at.set({ draft: "A template" });
    expect(box.value).toBe("A template");
    press("Enter");
    expect(onSubmit.mock.calls).toEqual([["A template"]]);
    expect(box.value).toBe("");
  });

  it("a draft the app stops holding stays in the box, and the box holds it from there", () => {
    const onSubmit = vi.fn();
    const props: ChatProps = { state: createChatState(), label: "Chat", onSubmit, onAnswer: nothing, draft: "Start" };
    const at = shell === "react" ? mountChat(shell, props) : mountDraftChat(props);
    const box = $<HTMLTextAreaElement>(at.el, "textarea");
    act(() => box.focus());
    at.set({ draft: "A template" });
    at.set({ draft: undefined });
    expect(box.value).toBe("A template");
    type(box, " here");
    at.set({ state: { ...createChatState(), title: "Renamed" } });
    expect(box.value).toBe("A template here");
    press("Enter");
    expect(onSubmit.mock.calls).toEqual([["A template here"]]);
    expect(box.value).toBe("");
  });
});

describe.each(SHELLS)("ChatComposer and Chat: commands: %s", (shell) => {
  const COMMANDS = [
    { id: "retry", label: "retry", detail: "Send the last message again" },
    { id: "plan", label: "plan" },
  ];

  it("lists the commands above the box on '/', and Enter takes one without sending", () => {
    const onSubmit = vi.fn();
    const onCommand = vi.fn();
    const at = mountComposer(shell, { turn: "idle", label: "Message", onSubmit, commands: COMMANDS, onCommand });
    const box = $<HTMLTextAreaElement>(at.el, "textarea");
    expect(box.getAttribute("aria-autocomplete")).toBe("list");
    expect(box.getAttribute("aria-controls")).toBeNull();
    act(() => box.focus());
    type(box, "/");
    const list = $(at.el, "[role=listbox]");
    expect(box.getAttribute("aria-controls")).toBe(list.id);
    expect(box.getAttribute("aria-activedescendant")).toBe(list.querySelector("[role=option]")!.id);
    expect([...list.querySelectorAll("[data-part=label]")].map(textOf)).toEqual(["/retry", "/plan"]);
    // above the box: before its row, against the composer
    expect(list.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    press("ArrowDown");
    expect(box.getAttribute("aria-activedescendant")).toBe(list.querySelectorAll("[role=option]")[1].id);
    expect(press("Enter")).toBe(false);
    expect(box.value).toBe("/plan ");
    expect(onCommand.mock.calls).toEqual([["plan"]]);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(at.el.querySelector("[role=listbox]")).toBeNull();
    // closed, Enter sends as always
    type(box, "now");
    press("Enter");
    expect(onSubmit.mock.calls).toEqual([["/plan now"]]);
  });

  it("Escape closes it and keeps the text; without commands the composer draws nothing of them", () => {
    const at = mountComposer(shell, { turn: "idle", label: "Message", onSubmit: vi.fn(), commands: COMMANDS });
    const box = $<HTMLTextAreaElement>(at.el, "textarea");
    act(() => box.focus());
    type(box, "/re");
    expect(press("Escape")).toBe(false);
    expect(at.el.querySelector("[role=listbox]")).toBeNull();
    expect(box.value).toBe("/re");
    const plain = mountComposer(shell, { turn: "idle", label: "Message", onSubmit: vi.fn() });
    const other = $<HTMLTextAreaElement>(plain.el, "textarea");
    expect(other.hasAttribute("aria-autocomplete")).toBe(false);
    expect(plain.el.querySelector("[data-part=commands]")).toBeNull();
  });

  it("a whole Chat passes them to its composer, and reads new ones when the reader types", () => {
    const onCommand = vi.fn();
    const props: ChatProps = {
      state: createChatState(),
      label: "Chat",
      onSubmit: vi.fn(),
      commands: [],
      onCommand,
    };
    const at = mountChat(shell, props);
    const box = $<HTMLTextAreaElement>(at.el, "textarea");
    act(() => box.focus());
    at.set({ commands: COMMANDS });
    type(box, "/r");
    click($(at.el, '[role=option][data-command="retry"]'));
    expect(box.value).toBe("/retry ");
    expect(onCommand.mock.calls).toEqual([["retry"]]);
  });

  it("without commands of the app's own, a Chat offers the ones the agent advertises; [] offers none", () => {
    const state = {
      ...createChatState(),
      commands: [
        { name: "compact", detail: "Shrink the context" },
        { name: "review", hint: "a path to review" },
      ],
    };
    const at = mountChat(shell, { state, label: "Chat", onSubmit: vi.fn() });
    const box = $<HTMLTextAreaElement>(at.el, "textarea");
    act(() => box.focus());
    type(box, "/");
    const list = $(at.el, "[role=listbox]");
    expect([...list.querySelectorAll("[data-part=label]")].map(textOf)).toEqual(["/compact", "/review"]);
    expect(textOf(list)).toContain("a path to review");
    press("Enter");
    expect(box.value).toBe("/compact ");
    const none = mountChat(shell, { state, label: "Chat", onSubmit: vi.fn(), commands: [] });
    const other = $<HTMLTextAreaElement>(none.el, "textarea");
    act(() => other.focus());
    type(other, "/");
    expect(none.el.querySelector("[role=listbox]")).toBeNull();
    // an agent that advertises nothing: the box offers no list at all
    const quiet = mountChat(shell, { state: createChatState(), label: "Chat", onSubmit: vi.fn() });
    expect($<HTMLTextAreaElement>(quiet.el, "textarea").hasAttribute("aria-autocomplete")).toBe(false);
  });
});

describe.each(SHELLS)("ChatQuestion: a decision: %s", (shell) => {
  const decision = () =>
    decisionQuestion({
      id: "d1",
      title: "Drop five deliveries?",
      detail: "The endpoint is gone.",
      options: [
        { id: "drop", label: "Drop them", detail: "Deleted, not retried.", recommended: true },
        { id: "pause", label: "Pause the endpoint", detail: "They wait." },
      ],
      other: { label: "Something else" },
    });

  it("draws rows with their lines, the recommended option primary, and answers with an option", () => {
    const onAnswer = vi.fn();
    const at = mountQuestion(shell, { question: decision(), onAnswer, primary: true });
    const group = card(at.el, "d1");
    const rows = [...group.querySelectorAll("[data-part=option]")];
    expect(rows.map((row) => textOf($(row, "[data-part=detail]")))).toEqual(["Deleted, not retried.", "They wait."]);
    const drop = button(group, "Drop them, Recommended");
    expect(primaries(at.el)).toEqual([drop]);
    expect(document.getElementById(drop.getAttribute("aria-describedby")!)!.textContent).toBe("Deleted, not retried.");
    wait();
    click(button(group, "Pause the endpoint"));
    expect(onAnswer.mock.calls).toEqual([["d1", { type: "option", optionId: "pause" }]]);
  });

  it("refuses a blank answer in words with a message the box is described by, clears it on edit, sends words", () => {
    const onAnswer = vi.fn();
    // eslint-disable-next-line prefer-const
    let at: Mounted<ChatQuestionProps>;
    at = mountQuestion(shell, {
      question: decision(),
      onAnswer: (id, given) => {
        onAnswer(id, given);
        at.set({ question: answeredQuestion(decision(), given) });
      },
    });
    wait();
    const box = $<HTMLInputElement>(at.el, "[data-other]");
    click(button(at.el, "Send answer"));
    frame(2);
    expect(onAnswer).not.toHaveBeenCalled();
    const error = $(at.el, "[data-part=other] [data-part=error]");
    expect(box.getAttribute("aria-invalid")).toBe("true");
    expect(box.getAttribute("aria-describedby")).toBe(error.id);
    expect(document.activeElement).toBe(box);
    type(box, "Ask the owner");
    expect(at.el.querySelector("[data-part=other] [data-part=error]")).toBeNull();
    wait();
    act(
      () => void $(at.el, "[data-part=other]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );
    flushSync();
    expect(onAnswer.mock.calls).toEqual([["d1", { type: "text", text: "Ask the owner" }]]);
    expect(textOf($(card(at.el, "d1"), "[data-part=outcome]"))).toContain("Ask the owner");
  });

  it("is the same card in both shells", () => {
    const react = mountQuestion("react", { question: decision(), onAnswer: vi.fn(), primary: true });
    const svelte = mountQuestion("svelte", { question: decision(), onAnswer: vi.fn(), primary: true });
    expect(serialise(svelte.el)).toEqual(serialise(react.el));
  });
});
