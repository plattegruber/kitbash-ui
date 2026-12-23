"use client";

import { timeline, type TimelineProps as CoreTimelineProps } from "../core/charts/timeline";
import { chartComponent, type WithClassName } from "./chart";

export type TimelineProps = WithClassName<CoreTimelineProps>;
export const Timeline = chartComponent(timeline);
