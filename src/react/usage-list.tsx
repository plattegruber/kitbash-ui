"use client";

import { usageList, type UsageListProps as CoreUsageListProps } from "../core/ui/usage-list";
import { render, type ReactProps } from "./view";

export type UsageListProps = ReactProps<CoreUsageListProps>;
export const UsageList = ({ className, ...p }: UsageListProps) => render(usageList({ ...p, class: className }));
