"use client";

import { Fragment, useEffect, useId, useRef, useState } from "react";
import type { ChatAnswer } from "../core/chat/chat-model";
import {
  attachChat,
  chatThread,
  createThreadCache,
  heldEdited,
  heldExpanded,
  heldInvalid,
  threadHeld,
  type ChatThreadProps as CoreChatThreadProps,
} from "../core/chat/chat-thread";
import { render, type ReactProps } from "./view";

export type ChatThreadProps = ReactProps<Omit<CoreChatThreadProps, "idPrefix" | "errors" | "expanded" | "cache">> & {
  /** The reader answered a question. Hand it to the store (`chat.answer(id, answer)`). Leave it out only where nothing asks. */
  onAnswer?: (questionId: string, answer: ChatAnswer) => void;
  /** Opens a link or a question's page for the reader, in place of the browser. Throw or reject: not opened. */
  onOpen?: (href: string) => void | Promise<void>;
  /** Copies text for the reader, in place of the page's clipboard. Throw or reject: not copied. */
  onCopy?: (text: string) => void | Promise<void>;
  /** The composer's text area, if there is one: where focus goes after the last question is answered. */
  composer?: () => HTMLElement | null;
};
/**
 * The transcript of a chat: `state.items` drawn in order, with its questions, links, copy buttons and "Show all"
 * working. It keeps the mistakes of each question's form and what the reader expanded, and starts over when another
 * transcript is handed to it. It does not scroll: put it in a `ScrollFollow`, or use `Chat` for the whole frame.
 */
export function ChatThread({ items, onAnswer, onOpen, onCopy, composer, className, ...p }: ChatThreadProps) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const [cache] = useState(createThreadCache);
  const [stored, setHeld] = useState(() => threadHeld(undefined, items));
  // what is held follows the transcript: kept while it continues, started over when another stands in its place
  const held = threadHeld(stored, items);
  if (held !== stored) setHeld(held);
  // The controller reads these when something happens, so a new transcript or handler does not attach it again:
  // attaching again would make the questions that are already there deaf for a moment.
  const latest = useRef({ items, onAnswer, onOpen, onCopy, composer });
  latest.current = { items, onAnswer, onOpen, onCopy, composer };
  useEffect(
    () =>
      attachChat(ref.current!, {
        items: () => latest.current.items,
        onAnswer: (questionId, answer) => latest.current.onAnswer?.(questionId, answer),
        onInvalid: (questionId, messages) => setHeld((now) => heldInvalid(now, questionId, messages)),
        onEdit: (questionId, fieldKey) => setHeld((now) => heldEdited(now, questionId, fieldKey)),
        onExpand: (itemId) => setHeld((now) => heldExpanded(now, itemId)),
        get onOpen() {
          return latest.current.onOpen;
        },
        get onCopy() {
          return latest.current.onCopy;
        },
        composer: () => latest.current.composer?.() ?? null,
      }),
    [],
  );
  return (
    <div ref={ref}>
      <Fragment key={held.epoch}>
        {render(
          chatThread({
            ...p,
            items,
            idPrefix: `${id}-${held.epoch}`,
            errors: held.errors,
            expanded: held.expanded,
            cache,
            class: className,
          }),
        )}
      </Fragment>
    </div>
  );
}
