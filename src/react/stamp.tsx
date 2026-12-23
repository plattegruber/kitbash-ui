"use client";

import { stamp, type StampProps as CoreStampProps } from "../core/ui/stamp";
import { render, type ReactProps } from "./view";

export type StampProps = ReactProps<CoreStampProps>;
export const Stamp = ({ className, ...p }: StampProps) => render(stamp({ ...p, class: className }));
