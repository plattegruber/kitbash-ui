import { useEffect, useId, useRef } from "react";
import { attachMotion } from "../core/iso/motion";
import { isoScene, type IsoSceneProps as CoreIsoSceneProps } from "../core/iso/scene";
import { reuse, type VNode } from "../core/vnode";
import { attachSelect, type SelectHandlers } from "../core/ui/selectable";
import { render, type ReactProps } from "./view";

export type IsoSceneProps = ReactProps<Omit<CoreIsoSceneProps, "selectable">> & SelectHandlers;
/** The isometric canvas. Pass `parts` built with the core's `iso*` functions, in any order. */
export function IsoScene({ className, onSelect, ...props }: IsoSceneProps) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const handlers = useRef<SelectHandlers>({});
  handlers.current = { onSelect };
  useEffect(() => attachSelect(ref.current!, { onSelect: (id) => handlers.current.onSelect?.(id) }), []);
  useEffect(() => attachMotion(ref.current!), []);
  // what did not change since the last render keeps its elements, so React passes over it
  const last = useRef<VNode>(undefined);
  last.current = reuse(last.current, isoScene({ ...props, selectable: !!onSelect, class: className }, `bl${id}`));
  return (
    <div ref={ref} className="contents">
      {render(last.current)}
    </div>
  );
}
