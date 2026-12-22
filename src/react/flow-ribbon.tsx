"use client";

import { flowRibbon, type FlowRibbonProps as CoreFlowRibbonProps } from "../core/charts/flow-ribbon";
import { chartComponent, type WithClassName } from "./chart";

export type FlowRibbonProps = WithClassName<CoreFlowRibbonProps>;
export const FlowRibbon = chartComponent(flowRibbon);
