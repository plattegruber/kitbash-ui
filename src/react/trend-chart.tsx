"use client";

import { trendChart, type TrendChartProps as CoreTrendChartProps } from "../core/charts/trend-chart";
import { chartComponent, type WithClassName } from "./chart";

export type TrendChartProps = WithClassName<CoreTrendChartProps>;
export const TrendChart = chartComponent(trendChart);
