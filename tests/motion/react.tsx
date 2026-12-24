import { FactoryFloor, IsoScene, PanZoom } from "@/react";
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { parts, type MotionSpec } from "./scene";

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
        extent={[8, 4, 3]}
        unit={spec.unit ?? 40}
        parts={parts(spec.kind, spec.status, spec.convoy, spec.inner, spec)}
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
