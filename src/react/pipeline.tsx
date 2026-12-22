"use client";

import { pipeline, type PipelineProps as CorePipelineProps } from "../core/ui/pipeline";
import { render, type ReactProps } from "./view";

export type PipelineProps = ReactProps<CorePipelineProps>;
export const Pipeline = ({ className, ...p }: PipelineProps) => render(pipeline({ ...p, class: className }));
