"use client";

import { cycleStrip, type CycleStripProps as CoreCycleStripProps } from "../core/charts/cycle-strip";
import { chartComponent, type WithClassName } from "./chart";

export type CycleStripProps = WithClassName<CoreCycleStripProps>;
export const CycleStrip = chartComponent(cycleStrip);
