"use client";

import { agentCard, type AgentCardProps as CoreAgentCardProps } from "../core/ui/agent-card";
import { render, type ReactProps } from "./view";

export type AgentCardProps = ReactProps<CoreAgentCardProps>;
export const AgentCard = ({ className, ...p }: AgentCardProps) => render(agentCard({ ...p, class: className }));
