import { type ChatState } from "./chat-model";

// chatSummary lives in its own small file; the frame that draws it hands it on
export { chatSummary, type ChatSummary, type ChatSummaryUsage } from "./chat-summary";

/* ── a store, as a view reads it ── */

/** Anything a chat is read from: `createChat()`, `createAcpChat()`, or a store of your own with these two methods. */
export interface ChatSource<T = ChatState> {
  /** The current state: the same object until something changes. */
  get(): T;
  /** Calls `listener` after every change. Returns the unsubscribe function. */
  subscribe(listener: (state: T) => void): () => void;
}

/** How long a change waits to be shown while the page is hidden, where no frame comes (ms). */
export const HIDDEN_FRAME_MS = 100;
/** How long it waits where there are no frames at all (ms). */
const NO_FRAME_MS = 16;

/**
 * A store as a view should read it: however often the store changes, what `get` returns changes at most once per
 * animation frame, and `subscribe` is told then. A transcript that takes a hundred pieces of text a second is drawn
 * sixty times, and the state shown last is always the store's last. While the page is hidden no frame comes, so a
 * timer (`HIDDEN_FRAME_MS`) takes its place. The shells' bindings (`useChat`, `chatState`) are this plus their
 * framework's way to subscribe.
 *
 * It listens to the store only while something is subscribed to it: with nobody subscribed `get` is the store's own
 * state, and after the last unsubscribe no listener, frame or timer is left. A store that calls its listener from
 * inside `subscribe` is fine.
 */
export function chatFrames<T>(store: ChatSource<T>): ChatSource<T> {
  const listeners = new Set<{ tell: (state: T) => void }>();
  /** What the subscribers have been shown. Only meaningful while there are any. */
  let shown: T;
  let off: (() => void) | undefined;
  let frame: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const page = typeof document === "undefined" ? undefined : document;

  const flush = () => {
    frame = timer = undefined;
    const next = store.get();
    if (next === shown) return;
    shown = next;
    // a listener may leave, or take another one with it, while this goes round
    for (const listener of [...listeners]) if (listeners.has(listener)) listener.tell(next);
  };
  const schedule = () => {
    if (frame !== undefined || timer !== undefined || listeners.size === 0) return;
    const hidden = page?.hidden === true;
    if (!hidden && typeof requestAnimationFrame === "function") frame = requestAnimationFrame(flush);
    else timer = setTimeout(flush, hidden ? HIDDEN_FRAME_MS : NO_FRAME_MS);
  };
  const cancel = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    if (timer !== undefined) clearTimeout(timer);
    frame = timer = undefined;
  };
  // a page that goes out of sight gets no more frames: what was waiting for one waits for the clock instead
  const sight = () => {
    if (frame === undefined || page?.hidden !== true) return;
    cancel();
    schedule();
  };

  return {
    get: () => (listeners.size > 0 ? shown : store.get()),
    subscribe(tell) {
      const listener = { tell };
      if (listeners.size === 0) {
        shown = store.get();
        listeners.add(listener);
        page?.addEventListener("visibilitychange", sight);
        off = store.subscribe(schedule);
        // the store may have moved on while it was being subscribed to
        if (store.get() !== shown) schedule();
      } else listeners.add(listener);
      return () => {
        if (!listeners.delete(listener) || listeners.size > 0) return;
        cancel();
        page?.removeEventListener("visibilitychange", sight);
        off?.();
        off = undefined;
      };
    },
  };
}
