import { cn } from "../cn";
import { TONE_TEXT, type Tone } from "../status";

export type TextureKind = "hatch" | "hatch-dense" | "cross" | "dots";
const TEXTURE_CLASS: Record<TextureKind, string> = {
  hatch: "tx-hatch",
  "hatch-dense": "tx-hatch-dense",
  cross: "tx-cross",
  dots: "tx-dots",
};
/** A Texture's props: a block filled with one texture, hidden from assistive technology. */
export interface TextureOptions {
  /** Which texture: `hatch` in progress, `hatch-dense` the same, denser, `cross` scrap, `dots` waiting. */
  kind: TextureKind;
  /** The colour the texture is drawn in. Default `neutral`. */
  tone?: Tone;
  class?: string;
}

/** Classes for a textured fill (legend swatch, empty state). hatch = in progress · cross = scrap · dots = waiting. */
export function textureClass(kind: TextureKind, tone: Tone = "neutral", className?: string) {
  return cn(TEXTURE_CLASS[kind], TONE_TEXT[tone], className);
}

export interface TextureTextOptions {
  /** What the texture is drawn on: the chip takes the same colour. Default `surface`. */
  ground?: "surface" | "paper" | "sunk";
  class?: string;
}
const GROUND = { surface: "bg-surface", paper: "bg-paper", sunk: "bg-sunk" } as const;
/**
 * Classes for text that stands on a texture: a chip of the ground's colour, so no dot or line runs through the letters.
 * It takes the ink, not the texture's tone, and each line of text that wraps has its own chip. Put one on every piece of
 * text in a textured row.
 */
export function textureTextClass({ ground = "surface", class: className }: TextureTextOptions = {}) {
  return cn("box-decoration-clone rounded-xs px-1 text-ink", GROUND[ground], className);
}
