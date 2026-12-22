"use client";

import { keyValues, type KeyValuesProps as CoreKeyValuesProps } from "../core/ui/key-values";
import { render, type ReactProps } from "./view";

export type KeyValuesProps = ReactProps<CoreKeyValuesProps>;
export const KeyValues = ({ className, ...p }: KeyValuesProps) => render(keyValues({ ...p, class: className }));
