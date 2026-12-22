"use client";

import { useMemo, useSyncExternalStore } from "react";
import { chatFrames, type ChatSource } from "../core/chat/chat";
import type { ChatState } from "../core/chat/chat-model";

/**
 * The state of a chat store, for rendering: `const state = useChat(chat)`, then `<Chat state={state} … />`. Any
 * object with `get` and `subscribe` will do (`createChat()`, `createAcpChat()`, your own). However fast the store
 * changes, the component renders at most once per animation frame (see the core's `chatFrames`), and always ends
 * on the store's last state. Hand it another store and it follows that one.
 */
export function useChat<T = ChatState>(store: ChatSource<T>): T {
  const frames = useMemo(() => chatFrames(store), [store]);
  return useSyncExternalStore(frames.subscribe, frames.get, frames.get);
}
