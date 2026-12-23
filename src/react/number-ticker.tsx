"use client";

import { numberTicker, type NumberTickerProps as CoreNumberTickerProps } from "../core/ui/number-ticker";
import { render, type ReactProps } from "./view";

export type NumberTickerProps = ReactProps<CoreNumberTickerProps>;
export const NumberTicker = ({ className, ...p }: NumberTickerProps) =>
  render(numberTicker({ ...p, class: className }));
