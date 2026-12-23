"use client";

import { icon, type IconProps as CoreIconProps } from "../core/ui/icon";
import { render, type ReactProps } from "./view";

export type IconProps = ReactProps<CoreIconProps>;
export const Icon = ({ className, ...p }: IconProps) => render(icon({ ...p, class: className }));
