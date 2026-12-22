"use client";

import { sparkline, type SparklineProps as CoreSparklineProps } from "../core/charts/sparkline";
import { chartComponent, type WithClassName } from "./chart";

export type SparklineProps = WithClassName<CoreSparklineProps>;
export const Sparkline = chartComponent(sparkline);
