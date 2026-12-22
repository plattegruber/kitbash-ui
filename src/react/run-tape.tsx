"use client";

import { runTape, type RunTapeProps as CoreRunTapeProps } from "../core/charts/run-tape";
import { chartComponent, type WithClassName } from "./chart";

export type RunTapeProps = WithClassName<CoreRunTapeProps>;
export const RunTape = chartComponent(runTape);
