"use client";

import { useEffect, useRef } from "react";
import { attachMenu, menu, type MenuProps as CoreMenuProps } from "../core/ui/menu";
import { render, type ReactProps } from "./view";

export type MenuProps = ReactProps<CoreMenuProps> & { onSelect?: (id: string) => void };
export function Menu({ onSelect, className, ...p }: MenuProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const handler = useRef(onSelect);
  handler.current = onSelect;
  useEffect(() => attachMenu(ref.current!, { onSelect: (id) => handler.current?.(id) }), []);
  return (
    <span ref={ref} className="inline-flex">
      {render(menu({ ...p, class: className }))}
    </span>
  );
}
