"use client";

import { type HTMLAttributes } from "react";
import { type Tone } from "../core/status";
import { textureClass, type TextureKind } from "../core/ui/texture";

export interface TextureProps extends HTMLAttributes<HTMLDivElement> {
  kind: TextureKind;
  tone?: Tone;
}
export function Texture({ kind, tone, className, ...props }: TextureProps) {
  return <div aria-hidden {...props} className={textureClass(kind, tone, className)} />;
}
