"use client";

import { diff, type DiffProps as CoreDiffProps } from "../core/ui/diff";
import { render, type ReactProps } from "./view";

export type DiffProps = ReactProps<CoreDiffProps>;
export const Diff = ({ className, ...p }: DiffProps) => render(diff({ ...p, class: className }));
