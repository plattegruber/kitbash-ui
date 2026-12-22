import type { ChatItem, ChatTool } from "./chat-model";

/* ── which tools ask to be open ── */

const attention = new WeakMap<ChatItem[], Set<string>>();

/** The ids of every tool that needs the reader's eye, itself or through something inside it. One pass per list. */
function needsAttention(items: ChatItem[]): Set<string> {
  if (!Array.isArray(items)) return new Set();
  const known = attention.get(items);
  if (known) return known;
  const ids = new Set<string>();
  const parents = new Map<string, string | undefined>();
  for (const item of items) if (item?.kind === "tool") parents.set(item.id, item.parentId);
  // stops at a tool already marked: everything above it is marked too, and a chain that loops ends there
  const mark = (id: string | undefined) => {
    for (; id !== undefined && parents.has(id) && !ids.has(id); id = parents.get(id)) ids.add(id);
  };
  for (const item of items) {
    if (item?.kind === "tool" && (item.status === "blocked" || item.status === "failed")) mark(item.id);
    else if (item?.kind === "question" && item.toolId !== undefined) mark(item.toolId);
  }
  attention.set(items, ids);
  return ids;
}

/**
 * Whether a tool's detail should be asked open: it, or a tool inside it at any depth, is blocked or failed, or has a
 * question about it (open or answered). `chatThread` passes the answer as `slots.open`. The list is read once per
 * array object, so pass the model's `items` as they are (the model never changes an array in place).
 */
export function toolNeedsAttention(tool: ChatTool, items: ChatItem[]): boolean {
  return needsAttention(items).has(tool.id);
}
