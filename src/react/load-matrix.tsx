"use client";

import { loadMatrix, type LoadMatrixProps as CoreLoadMatrixProps } from "../core/charts/load-matrix";
import { chartComponent, type WithClassName } from "./chart";

export type LoadMatrixProps = WithClassName<CoreLoadMatrixProps>;
export const LoadMatrix = chartComponent(loadMatrix);
