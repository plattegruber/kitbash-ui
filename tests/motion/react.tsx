import { Board, DataTable, Dialog, Disclosure, FactoryFloor, IsoScene, PanZoom, WorkOrderList } from "@/react";
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  BOARD_COLUMNS,
  boardCards,
  boardMoved,
  extentOf,
  orderRows,
  sceneParts,
  TABLE_COLUMNS,
  tableRows,
  type MotionSpec,
} from "./scene";

function Motion() {
  const [spec, setSpec] = useState<MotionSpec | null>(null);
  window.motion = { show: (next) => flushSync(() => setSpec(next)) };
  if (!spec) return null;
  const drawing =
    spec.kind === "floor" ? (
      <FactoryFloor {...spec.floor!} onSelect={() => {}} />
    ) : spec.kind === "board" ? (
      <Board
        label="Cards"
        columns={BOARD_COLUMNS}
        cards={boardCards(spec)}
        onMove={(...move) => setSpec(boardMoved(spec, ...move))}
      />
    ) : spec.kind === "orders" ? (
      <WorkOrderList
        items={orderRows(spec)}
        selected={spec.selected}
        onSelect={(selected) => setSpec({ ...spec, selected })}
      />
    ) : spec.kind === "table" ? (
      <DataTable
        label="Rows"
        columns={TABLE_COLUMNS}
        rows={tableRows(spec)}
        selected={spec.selected}
        onSelect={(selected) => setSpec({ ...spec, selected })}
      />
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
  const box = (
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
  if (spec.wrap === "details")
    return (
      <details id="wrap">
        <summary>Floor</summary>
        {box}
      </details>
    );
  if (spec.wrap === "dialog")
    return (
      <Dialog open={!!spec.open} title="Floor" onClose={() => {}}>
        <div id="wrap">{box}</div>
      </Dialog>
    );
  if (spec.wrap === "disclosure")
    return (
      <Disclosure id="wrap" summary="Floor">
        {box}
      </Disclosure>
    );
  return box;
}

export function draw(root: HTMLElement) {
  flushSync(() => createRoot(root).render(<Motion />));
}
