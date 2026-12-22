"use client";

import { yieldGauge, type YieldGaugeProps as CoreYieldGaugeProps } from "../core/charts/yield-gauge";
import { chartComponent, type WithClassName } from "./chart";

export type YieldGaugeProps = WithClassName<CoreYieldGaugeProps>;
export const YieldGauge = chartComponent(yieldGauge);
