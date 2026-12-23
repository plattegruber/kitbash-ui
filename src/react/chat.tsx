"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  attachAnnouncer,
  attachJump,
  CHAT,
  chatAnnouncements,
  chatAttention,
  chatCommands,
  chatHeader,
  chatHold,
  chatJump,
  chatOptionMenus,
  chatSummary,
  followChat,
  questionInView,
  type ChatAnnouncer,
} from "../core/chat/chat";
import { composerLabel } from "../core/chat/chat-composer";
import type { ChatAnswer, ChatState } from "../core/chat/chat-model";
import type { SlashCommand } from "../core/ui/commands";
import { ChatComposer } from "./chat-composer";
import { ChatPlan } from "./chat-plan";
import { ChatThread } from "./chat-thread";
import { Menu } from "./menu";
import { Panel } from "./panel";
import { ScrollFollow } from "./scroll-follow";
import { render } from "./view";

export interface ChatProps {
  /** The chat to show: `useChat(store)`, or a `ChatState` you keep yourself. */
  state: ChatState;
  /** Names this chat: the transcript's accessible name, and the title until the session has one. Unique among the chats on a page. */
  label: string;
  /** Heading level of the title, to fit the page outline. Default 3. A `#` heading in the agent's Markdown is one deeper. */
  level?: 2 | 3 | 4 | 5;
  /** Who the agent's rows are attributed to, in place of `state.agent`. */
  agent?: { name: string };
  /**
   * The composer's text. With `onDraftChange` it is yours: the box shows it (write a transcript into it, and the
   * caret stays where the reader had it), and every change comes back through `onDraftChange`. Without it, it is only
   * the text the box starts with.
   */
  draft?: string;
  /** Called with the composer's text when the reader changes it, and with "" once it has been sent. Makes `draft` the text. */
  onDraftChange?: (text: string) => void;
  /** Send this text to the agent. Return `false`, or a promise that rejects or resolves to `false`: not sent, the text stays or comes back. */
  onSubmit: (text: string) => unknown;
  /** The reader pressed Stop while a turn runs. Without it there is no Stop: Send waits for the turn to end. */
  onStop?: () => void;
  /** The reader answered a question. Hand it to the store (`chat.answer(id, answer)`). Leave it out only where nothing asks. */
  onAnswer?: (questionId: string, answer: ChatAnswer) => void;
  /** The reader chose another mode or model in the header. Without it the header offers no menus. */
  onOptionChange?: (optionId: string, value: string) => void;
  /** Opens a link or a question's page for the reader, in place of the browser. Throw or reject: not opened. */
  onOpen?: (href: string) => void | Promise<void>;
  /** Copies text for the reader, in place of the page's clipboard. Throw or reject: not copied. */
  onCopy?: (text: string) => void | Promise<void>;
  /** Shown in the composer's frame before the text: a context chip, an attach button (`ChatComposer`'s `start`). */
  composerStart?: ReactNode;
  /** Shown in the composer's frame after the text: a second action, such as Dictate (`ChatComposer`'s `end`). */
  composerEnd?: ReactNode;
  /** The line under the composer, in the app's own words while it owns the state (`ChatComposer`'s `hint`). */
  composerHint?: string;
  /**
   * Commands offered in the composer when the reader types "/" (`ChatComposer`'s `commands`). Left out: the
   * ones the agent advertises (`chatCommands(state)`); `[]` offers none.
   */
  commands?: SlashCommand[];
  /** A command was taken from the composer's list: its `/label ` is in the box already. */
  onCommand?: (id: string) => void;
  className?: string;
}
/**
 * A whole chat with an agent in one panel: the session's title, status and options in the header, the transcript
 * following its end, and under it what waits on the reader, the plan and the composer. It fills the height its
 * parent gives it. All it holds is where the reader is; the chat itself is `state`, and what the reader does comes
 * back through the callbacks.
 */
export function Chat({
  state,
  label,
  level = 3,
  agent,
  draft,
  onDraftChange,
  onSubmit,
  onStop,
  onAnswer,
  onOptionChange,
  onOpen,
  onCopy,
  composerStart,
  composerEnd,
  composerHint,
  commands,
  onCommand,
  className,
}: ChatProps) {
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const said = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const [pinned, setPinned] = useState(true);
  const [seen, setSeen] = useState(false);
  const summary = chatSummary(state);
  const menus = useMemo(() => chatOptionMenus(state.options), [state.options]);
  const who = agent ?? state.agent;
  const latest = useRef({ state, pinned });
  latest.current = { state, pinned };

  useEffect(() => attachJump(root.current!, { scroller: () => scroller.current }), []);

  const announcer = useRef<ChatAnnouncer | null>(null);
  useEffect(() => {
    const made = attachAnnouncer(said.current!);
    announcer.current = made;
    return () => {
      announcer.current = null;
      made.cleanup();
    };
  }, []);
  // For each new state, once it is drawn and before the scroller follows it: what happened is said aloud, what the
  // reader sent is brought into view, and a question that opened is kept in front of a reader who is at the end.
  const before = useRef<ChatState | null>(null);
  useLayoutEffect(() => {
    const prev = before.current;
    before.current = state;
    announcer.current?.announce(chatAnnouncements(prev, state));
    if (prev) followChat(scroller.current, prev, state, latest.current.pinned);
  }, [state]);
  // a chat that arrives with a question open shows it, once the scroller has gone to its end
  useEffect(() => followChat(scroller.current, null, latest.current.state, true), []);

  // whether the reader has the oldest question in front of them: the jump button then leads to the end instead
  const look = () => setSeen(questionInView(scroller.current, chatSummary(latest.current.state).oldestQuestionId));
  useEffect(look);

  return (
    <div ref={root} className="contents">
      <Panel
        fill
        flush
        level={level}
        title={summary.title ?? label}
        className={CHAT.root(className)}
        actions={
          <>
            {render(chatHeader(summary))}
            {onOptionChange &&
              menus.map((menu) => (
                <span key={menu.id} role="group" aria-label={menu.name}>
                  <Menu
                    label={menu.label}
                    items={menu.items}
                    size="sm"
                    variant="ghost"
                    align="end"
                    onSelect={(value) => onOptionChange(menu.id, value)}
                  />
                </span>
              ))}
          </>
        }
        footer={
          <div className={CHAT.footer}>
            {render(chatAttention(summary) ?? [])}
            <ChatPlan entries={state.plan ?? []} />
            <ChatComposer
              ref={box}
              turn={state.turn}
              questions={summary.questions}
              label={composerLabel(who)}
              placeholder={composerLabel(who)}
              value={onDraftChange ? (draft ?? "") : undefined}
              defaultValue={draft}
              onChange={onDraftChange}
              onSubmit={onSubmit}
              onStop={onStop}
              start={composerStart}
              end={composerEnd}
              hint={composerHint}
              commands={commands ?? chatCommands(state)}
              onCommand={onCommand}
            />
          </div>
        }
      >
        <ScrollFollow
          ref={scroller}
          label={label}
          className={CHAT.scroll}
          onPinnedChange={setPinned}
          onScroll={look}
          hold={() => chatHold(scroller.current)}
        >
          <ChatThread
            items={state.items}
            turn={state.turn}
            agent={who}
            level={level + 1}
            loading={state.loading}
            onAnswer={onAnswer}
            onOpen={onOpen}
            onCopy={onCopy}
            composer={() => box.current}
            className={CHAT.thread}
          />
        </ScrollFollow>
        <div className={CHAT.jump}>{render(chatJump(summary, pinned, seen) ?? [])}</div>
        <div ref={said} />
      </Panel>
    </div>
  );
}
