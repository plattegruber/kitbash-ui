"use client";

import { meter, type MeterProps as CoreMeterProps } from "../core/ui/meter";
import { render, type ReactProps } from "./view";

export type MeterProps = ReactProps<CoreMeterProps>;
export const Meter = ({ className, ...p }: MeterProps) => render(meter({ ...p, class: className }));
