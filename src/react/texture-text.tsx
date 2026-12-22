"use client";

import { type HTMLAttributes } from "react";
import { textureTextClass, type TextureTextOptions } from "../core/ui/texture";
import { type ReactProps } from "./view";

export type TextureTextProps = ReactProps<TextureTextOptions> & HTMLAttributes<HTMLSpanElement>;
/** Text that stands on a texture (`tx-dots`, `tx-hatch` …), on a chip of the ground's colour so it can be read. */
export function TextureText({ ground, className, ...props }: TextureTextProps) {
  return <span {...props} className={textureTextClass({ ground, class: className })} />;
}
