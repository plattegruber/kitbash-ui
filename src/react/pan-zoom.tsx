"use client";

import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import {
  PAN_ZOOM,
  PAN_ZOOM_START,
  attachPanZoom,
  panZoomControls,
  type PanZoomHandlers,
  type PanZoomOptions,
} from "../core/ui/pan-zoom";
import { render } from "./view";

export type PanZoomProps = Omit<PanZoomOptions, "class"> & Omit<ComponentProps<"div">, "ref">;
/**
 * A frame to move around a drawing in: an `IsoScene` or a `FactoryFloor` too large for its panel. It fits its content
 * until the reader drags, scrolls or pinches it; Fit hands the view back. Give it a height, and the scene no `fit`.
 */
export function PanZoom({ label, spotlight, maxZoom, onViewChange, className, children, ...props }: PanZoomProps) {
  const frame = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(PAN_ZOOM_START);
  // The controller reads these when it needs them, so a new callback or limit does not start it over: attaching
  // again would take the reader's view from them.
  const latest = useRef<PanZoomHandlers>({});
  latest.current = { maxZoom, onViewChange };
  // a layout effect: the content is fitted before the first paint, not drawn at its own size for a frame
  useLayoutEffect(
    () =>
      attachPanZoom(frame.current!, {
        get maxZoom() {
          return latest.current.maxZoom;
        },
        onViewChange: (state) => {
          setShown(state);
          latest.current.onViewChange?.(state);
        },
      }),
    [],
  );
  return (
    <div
      role="group"
      aria-label={label}
      {...props}
      ref={frame}
      data-spotlight={spotlight}
      className={PAN_ZOOM.root(className)}
    >
      <div data-part="content" className={PAN_ZOOM.content}>
        {children}
      </div>
      {render(panZoomControls(shown))}
    </div>
  );
}
