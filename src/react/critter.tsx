"use client";

import { critter, type CritterProps as CoreCritterProps } from "../core/critter/critter";
import { render, type ReactProps } from "./view";

export type CritterProps = ReactProps<CoreCritterProps>;
export const Critter = ({ className, ...p }: CritterProps) => render(critter({ ...p, class: className }));
