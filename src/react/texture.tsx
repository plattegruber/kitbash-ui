"use client";

import { type HTMLAttributes } from "react";
import { textureClass, type TextureOptions } from "../core/ui/texture";
import { type ReactProps } from "./view";

export interface TextureProps extends ReactProps<TextureOptions>, Omit<HTMLAttributes<HTMLDivElement>, "className"> {}
export function Texture({ kind, tone, className, ...props }: TextureProps) {
  return <div aria-hidden {...props} className={textureClass(kind, tone, className)} />;
}
