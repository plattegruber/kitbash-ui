"use client";

import { identityPlate, type IdentityPlateProps as CoreIdentityPlateProps } from "../core/ui/identity-plate";
import { render, type ReactProps } from "./view";

export type IdentityPlateProps = ReactProps<CoreIdentityPlateProps>;
export const IdentityPlate = ({ className, ...p }: IdentityPlateProps) =>
  render(identityPlate({ ...p, class: className }));
