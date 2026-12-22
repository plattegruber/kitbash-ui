"use client";

import { statusLamp, type StatusLampProps as CoreStatusLampProps } from "../core/ui/status-lamp";
import { render, type ReactProps } from "./view";

export type StatusLampProps = ReactProps<CoreStatusLampProps>;
export const StatusLamp = ({ className, ...p }: StatusLampProps) => render(statusLamp({ ...p, class: className }));
