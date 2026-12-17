// What an agent is doing right now, read from a chat's state: the status a lamp shows and a word for a critter's
// pose. Pure and memoised per state, like chatSummary, so a view drawn from it is the same for the same state.
import type { Status } from "../status";
import { showMarks } from "../ui/marks";
import type { ChatItem, ChatState, ChatTool } from "./chat-model";
import { chatSummary } from "./chat-summary";

export interface ChatActivity {
  /** As chatSummary gives it. */
  status: Status;
  /** A pose word: "ask", the newest running tool's kind, "think", "speak" or "work"; undefined lets the status pick. */
  pose?: string;
  /** The question's or tool's title, or the plan step, with marks written out (showMarks). */
  detail?: string;
}

const activities = new WeakMap<ChatState, ChatActivity>();

/** One line of someone else's words, marks written out; undefined when nothing is left. */
const line = (value: unknown): string | undefined => {
  const text = typeof value === "string" ? showMarks(value).replace(/\s+/g, " ").trim() : "";
  return text === "" ? undefined : text;
};

const isItem = (item: unknown): item is ChatItem => typeof item === "object" && item !== null;
const isRunningTool = (item: ChatItem): item is ChatTool =>
  item.kind === "tool" && item.status === "running" && !item.dropped;

/** Pure, memoised per state like chatSummary: what the agent is doing right now, ready for a critter's `pose`. */
export function chatActivity(state: ChatState): ChatActivity {
  const known = activities.get(state);
  if (known) return known;
  const summary = chatSummary(state);
  const items = (Array.isArray(state.items) ? state.items : []).filter(isItem);
  let activity: ChatActivity;

  if (summary.questions > 0) {
    activity = { status: "blocked", pose: "ask", detail: summary.oldestQuestionTitle ?? undefined };
  } else if (summary.status !== "running") {
    // a tool, thought or message can still read running after its turn ended (a late update after a cancel):
    // the status is the summary's, so the lamp and the critter never disagree
    activity = { status: summary.status };
  } else {
    // the innermost running tool: the newest one no other running tool runs inside
    const running = items.filter(isRunningTool);
    const parents = new Set(running.map((t) => t.parentId).filter((id) => id !== undefined));
    const tool = running.reverse().find((t) => !parents.has(t.id));
    if (tool) {
      activity = { status: "running", pose: line(tool.toolKind) ?? "work", detail: line(tool.title) };
    } else if (items.some((i) => i.kind === "thought" && i.live && !i.dropped)) {
      activity = { status: "running", pose: "think" };
    } else if (items.some((i) => i.kind === "message" && i.from === "agent" && i.live && !i.dropped)) {
      activity = { status: "running", pose: "speak" };
    } else {
      activity = { status: "running", pose: "work", detail: summary.plan?.current };
    }
  }

  // no undefined members: the result compares and serialises cleanly
  const out: ChatActivity = { status: activity.status };
  if (activity.pose !== undefined) out.pose = activity.pose;
  if (activity.detail !== undefined) out.detail = activity.detail;
  activities.set(state, out);
  return out;
}
