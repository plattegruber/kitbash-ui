import { FactoryFloor, IsoScene, PanZoom } from "@/react";
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { extentOf, sceneParts, type MotionSpec } from "./scene";

function Motion() {
  const [spec, setSpec] = useState<MotionSpec | null>(null);
  window.motion = { show: (next) => flushSync(() => setSpec(next)) };
  if (!spec) return null;
  const drawing =
    spec.kind === "floor" ? (
      <FactoryFloor {...spec.floor!} onSelect={() => {}} />
    ) : (
      <IsoScene
        label={spec.kind}
        extent={extentOf(spec)}
        unit={spec.unit ?? 40}
        parts={sceneParts(spec)}
        onSelect={
          spec.kind === "tanks"
            ? (selected) => setSpec({ ...spec, selected })
            : spec.kind === "group" || spec.kind === "movers"
              ? (id) => (window.picked = [...(window.picked ?? []), id])
              : undefined
        }
      />
    );
  return (
    <div id="box" hidden={spec.hidden} style={{ width: 1000 }}>
      {spec.pan ? (
        <PanZoom label="The yard" spotlight={spec.pan.spotlight} style={{ height: spec.pan.height }}>
          {drawing}
        </PanZoom>
      ) : (
        drawing
      )}
    </div>
  );
}

export function draw(root: HTMLElement) {
  flushSync(() => createRoot(root).render(<Motion />));
}
