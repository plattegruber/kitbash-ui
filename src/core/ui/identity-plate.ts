import { cn } from "../cn";
import { h, type VNode } from "../vnode";

export interface IdentityPlateProps {
  /** Seeds the pattern: the same name always draws the same plate. */
  name: string;
  /** Working right now: the plate turns signal. */
  active?: boolean;
  /** `md` (32 px) stands beside a name and role; `sm` (14 px) sits inline with small text. Default `md`. */
  size?: "sm" | "md";
  class?: string;
}

const PLATE_SIZE = { sm: "size-3.5 p-px", md: "size-8 p-0.5" } as const;

/** A 4×4 punched plate derived from a name, so workers are recognisable without avatars. Decoration: show the name too. */
export function identityPlate({ name, active, size = "md", class: className }: IdentityPlateProps): VNode {
  let hash = 2166136261;
  for (let i = 0; i < name.length; i++) hash = Math.imul(hash ^ name.charCodeAt(i), 16777619);
  const cells: VNode[] = [];
  for (let i = 0; i < 8; i++) {
    if (((hash >>> i) & 1) !== 1) continue;
    const x = i % 2,
      y = Math.floor(i / 2);
    // mirrored left/right so every plate is symmetric
    cells.push(
      h("rect", { x: x * 4, y: y * 4, width: 3.4, height: 3.4, fill: "currentColor" }),
      h("rect", { x: (3 - x) * 4, y: y * 4, width: 3.4, height: 3.4, fill: "currentColor" }),
    );
  }
  return h(
    "svg",
    {
      viewBox: "0 0 16 16",
      "aria-hidden": "true",
      class: cn(
        "shrink-0 rounded-xs border border-edge bg-paper",
        PLATE_SIZE[size] ?? PLATE_SIZE.md,
        active ? "text-signal" : "text-ink",
        className,
      ),
    },
    cells,
  );
}
