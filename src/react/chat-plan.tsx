"use client";

import { chatPlan, type ChatPlanProps as CoreChatPlanProps } from "../core/chat/chat-plan";
import { render, type ReactProps } from "./view";

export type ChatPlanProps = ReactProps<CoreChatPlanProps>;
/** The agent's plan as one closed row that opens to the whole list. Nothing is rendered for a plan with no entries. */
export function ChatPlan({ className, ...p }: ChatPlanProps) {
  return render(chatPlan({ ...p, class: className }) ?? []);
}
