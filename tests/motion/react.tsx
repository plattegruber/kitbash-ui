import { FactoryFloor, IsoScene } from "@/react";
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { parts, type MotionSpec } from "./scene";

function Motion() {
  const [spec, setSpec] = useState<MotionSpec | null>(null);
  window.motion = { show: (next) => flushSync(() => setSpec(next)) };
  if (!spec) return null;
  return (
    <div id="box" hidden={spec.hidden} style={{ width: 1000 }}>
      {spec.kind === "floor" ? (
        <FactoryFloor {...spec.floor!} onSelect={() => {}} />
      ) : (
        <IsoScene
          label={spec.kind}
          extent={[8, 4, 3]}
          unit={40}
          parts={parts(spec.kind, spec.status, spec.convoy, spec.inner, spec)}
        />
      )}
    </div>
  );
}

export function draw(root: HTMLElement) {
  flushSync(() => createRoot(root).render(<Motion />));
}
