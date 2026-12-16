// How the five setups draw a conversation with the foreman. One renderer over Kitbash's chat state, in three looks:
// `page` (a reading column), `bubbles` (a phone) and `terminal` (a REPL). The state is the store's; this only draws
// it and sends the reader's answers back.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  childrenOf,
  cn,
  diffLines,
  diffStat,
  inputGroupControlClass,
  type ChatItem,
  type ChatPlanEntry,
  type ChatQuestion,
  type ChatState,
  type ChatStore,
  type ChatTool,
} from "@/core";
import { Button, Callout, CodeBlock, Diff, Disclosure, Icon, InputGroup, Markdown, StatusLamp } from "@/react";

export type Look = "page" | "bubbles" | "terminal";

export const useChat = (store: ChatStore) => useSyncExternalStore(store.subscribe, store.get, store.get);

const text = (item: Extract<ChatItem, { kind: "message" }>) =>
  item.parts.map((p) => (p.type === "text" ? p.text : "")).join("");

export function Transcript({
  state,
  store,
  look = "page",
  items,
  onOpen,
}: {
  state: ChatState;
  store: ChatStore;
  look?: Look;
  /** Draw these instead of the top-level items (a sub-agent's thread). */
  items?: ChatItem[];
  /** A diff or output was pressed: the page may open it bigger. */
  onOpen?: (tool: ChatTool) => void;
}) {
  const list = items ?? state.items.filter((i) => !("parentId" in i && i.parentId));
  return (
    <div className={cn("flex flex-col", look === "terminal" ? "num gap-2 text-sm" : "gap-4")}>
      {list.map((item) => (
        <Item key={item.id} item={item} state={state} store={store} look={look} onOpen={onOpen} />
      ))}
    </div>
  );
}

function Item({
  item,
  state,
  store,
  look,
  onOpen,
}: {
  item: ChatItem;
  state: ChatState;
  store: ChatStore;
  look: Look;
  onOpen?: (tool: ChatTool) => void;
}) {
  if (item.kind === "message" && item.from === "user") {
    if (look === "terminal")
      return (
        <p className="mt-2 text-ink">
          <span aria-hidden className="text-signal-ink">
            ›{" "}
          </span>
          <span className="sr-only">You: </span>
          {text(item)}
        </p>
      );
    return (
      <div className={cn("flex flex-col items-end gap-1", look === "bubbles" ? "pl-10" : "pl-16")}>
        <span className="label text-ink-3">You</span>
        <div className="border border-line bg-sunk px-3 py-2 text-sm leading-5 whitespace-pre-wrap">{text(item)}</div>
      </div>
    );
  }
  if (item.kind === "message")
    return (
      <div className="flex min-w-0 flex-col gap-1">
        {look !== "terminal" && <span className="label text-ink-3">Foreman</span>}
        <Markdown text={text(item)} live={item.live} level={4} className={look === "terminal" ? "text-ink-2" : ""} />
      </div>
    );
  if (item.kind === "thought")
    return (
      <Disclosure summary={<span className="label text-ink-3">{item.live ? "Thinking…" : "Thought"}</span>}>
        <p className="text-sm leading-5 whitespace-pre-wrap text-ink-3">{item.text}</p>
      </Disclosure>
    );
  if (item.kind === "tool") return <ToolRow tool={item} state={state} store={store} look={look} onOpen={onOpen} />;
  if (item.kind === "question") return <Question q={item} store={store} look={look} />;
  return <Callout status={item.status} title={item.title} detail={item.detail} live={false} />;
}

function ToolRow({
  tool,
  state,
  store,
  look,
  onOpen,
}: {
  tool: ChatTool;
  state: ChatState;
  store: ChatStore;
  look: Look;
  onOpen?: (tool: ChatTool) => void;
}) {
  const kids = childrenOf(state.items, tool.id);
  const diff = tool.content.find((c) => c.type === "diff");
  const out = tool.content.flatMap((c) => (c.type === "parts" ? c.parts : [])).find((p) => p.type === "text");
  const stat = diff ? diffStat(diffLines(diff.oldText, diff.newText)) : undefined;
  const head = (
    <span className="flex min-w-0 items-center gap-2">
      <StatusLamp status={tool.status} showLabel={false} size="sm" />
      <span className={cn("truncate text-sm", look === "terminal" ? "text-ink-2" : "text-ink")}>{tool.title}</span>
      {stat && (
        <span className="num shrink-0 text-xs text-ink-3">
          +{stat.added} −{stat.removed}
        </span>
      )}
      {tool.note && <span className="label shrink-0 text-ink-3">{tool.note}</span>}
    </span>
  );
  if (!diff && !out && !kids.length) return <div className={look === "terminal" ? "pl-5" : "px-1"}>{head}</div>;
  return (
    <Disclosure
      summary={head}
      defaultOpen={kids.length > 0 || (!!diff && look !== "bubbles")}
      className={look === "terminal" ? "" : "border border-line bg-surface px-2 py-1"}
    >
      <div className="flex flex-col gap-3 pb-2">
        {kids.length > 0 && (
          <div className="border-l border-line pl-3">
            <Transcript
              state={state}
              store={store}
              look={look === "bubbles" ? "page" : look}
              items={kids}
              onOpen={onOpen}
            />
          </div>
        )}
        {diff && <Diff path={diff.path} oldText={diff.oldText} newText={diff.newText} />}
        {out && out.type === "text" && <CodeBlock code={out.text} label={`Output of ${tool.title}`} />}
        {onOpen && diff && (
          <Button size="sm" variant="ghost" className="self-start" onClick={() => onOpen(tool)}>
            <Icon name="external" /> Open the change
          </Button>
        )}
      </div>
    </Disclosure>
  );
}

function Question({ q, store, look }: { q: ChatQuestion; store: ChatStore; look: Look }) {
  const open = !q.outcome;
  const options = q.ask.type === "options" ? q.ask.options : [];
  if (!open)
    return (
      <p className="flex items-center gap-2 text-sm text-ink-3">
        <StatusLamp status={q.status} showLabel={false} size="sm" />
        <span className="truncate">
          {q.title}{" "}
          <span className="text-ink-2">· {q.answerLabel ?? (q.outcome === "cancelled" ? "Stopped" : q.outcome)}</span>
        </span>
      </p>
    );
  return (
    <div
      role="group"
      aria-label={q.title}
      className={cn(
        "flex flex-col gap-3 border bg-surface p-3 shadow-plate",
        look === "terminal" ? "border-line" : "border-ink",
      )}
    >
      <div className="flex items-start gap-2">
        <StatusLamp status="blocked" showLabel={false} size="sm" className="mt-1" />
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold">{q.title}</p>
          {q.detail && <p className="text-sm leading-5 text-ink-2">{q.detail}</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {options.map((o, i) => (
          <Button
            key={o.id}
            size="sm"
            variant={o.intent === "allow" && i === 0 ? "primary" : o.intent === "reject" ? "danger" : "secondary"}
            onClick={() => store.answer(q.id, { type: "option", optionId: o.id })}
          >
            {o.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function PlanList({ plan, className }: { plan: ChatPlanEntry[] | null; className?: string }) {
  if (!plan?.length) return null;
  return (
    <ol className={cn("flex flex-col gap-1.5", className)}>
      {plan.map((p) => (
        <li key={p.title} className="flex items-start gap-2 text-sm leading-5">
          <StatusLamp status={p.status} showLabel={false} size="sm" className="mt-0.5" />
          <span className={p.status === "done" ? "text-ink-3" : "text-ink"}>{p.title}</span>
        </li>
      ))}
    </ol>
  );
}

/** The reader's box: Enter sends, Shift+Enter is a new line; while a turn runs, the button stops it. */
export function Composer({
  busy,
  onSend,
  onStop,
  placeholder = "Tell the foreman what you want…",
  suggestions = [],
  look = "page",
  autoFocus,
  hint,
  onDraft,
}: {
  busy: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  placeholder?: string;
  suggestions?: string[];
  look?: Look;
  autoFocus?: boolean;
  hint?: ReactNode;
  /** Told what is in the box as the reader types (to show matching commands). */
  onDraft?: (text: string) => void;
}) {
  const [draft, setDraftState] = useState("");
  const setDraft = (v: string) => {
    setDraftState(v);
    onDraft?.(v);
  };
  const [history, setHistory] = useState<string[]>([]);
  const [back, setBack] = useState(-1);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (autoFocus) box.current?.focus({ preventScroll: true });
  }, [autoFocus]);
  const send = (t: string) => {
    const v = t.trim();
    if (!v || busy) return;
    onSend(v);
    setHistory((h) => [v, ...h]);
    setBack(-1);
    setDraft("");
  };
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        send(draft);
      }}
    >
      <InputGroup
        className="items-end"
        start={look === "terminal" ? <span className="num text-signal-ink">›</span> : undefined}
        end={
          busy ? (
            <Button type="button" size="icon-sm" variant="secondary" aria-label="Stop the foreman" onClick={onStop}>
              <Icon name="stop" />
            </Button>
          ) : (
            <Button type="submit" size="icon-sm" variant="secondary" aria-label="Send">
              <Icon name="send" />
            </Button>
          )
        }
      >
        <textarea
          ref={box}
          rows={1}
          value={draft}
          placeholder={placeholder}
          aria-label="Message the foreman"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(draft);
            } else if (look === "terminal" && e.key === "ArrowUp" && !draft.includes("\n") && history.length) {
              e.preventDefault();
              const i = Math.min(history.length - 1, back + 1);
              setBack(i);
              setDraft(history[i]);
            } else if (look === "terminal" && e.key === "ArrowDown" && back >= 0) {
              e.preventDefault();
              const i = back - 1;
              setBack(i);
              setDraft(i < 0 ? "" : history[i]);
            }
          }}
          className={inputGroupControlClass({ multiline: true, class: look === "terminal" ? "num" : undefined })}
        />
      </InputGroup>
      {(suggestions.length > 0 || hint) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {suggestions.map((s) => (
            <Button key={s} type="button" size="sm" variant="ghost" disabled={busy} onClick={() => send(s)}>
              {s}
            </Button>
          ))}
          {hint && <span className="ml-auto text-xs text-ink-3">{hint}</span>}
        </div>
      )}
    </form>
  );
}
