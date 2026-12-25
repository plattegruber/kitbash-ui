/** Things to click in drawings, a floor that fits its width, a hall to pan and zoom, and a board in a narrow pane: panels for the React docs. */
import { useState } from "react";
import { Board, FactoryFloor, IsoScene, PanZoom, Panel, Segmented, TaskGraph } from "@/react";
import { crewScene, crewSpotlights } from "./crew";
import { describeMover, moverOptions, moverScene } from "./movers";
import { LINKED_PLAN, PANE_CARDS, PANE_COLUMNS, describeAction, describeChoice } from "./select-samples";
import { SceneScroll } from "./parts";
import { floorItems, type SimState } from "./sim";

export function SelectableGraphPanel() {
  const [selected, setSelected] = useState("api");
  const node = LINKED_PLAN.find((n) => n.id === selected);
  return (
    <Panel code="P-04" title="Task graph to click">
      <TaskGraph
        label="Plan for the session migration: select a task"
        nodes={LINKED_PLAN}
        selected={selected}
        onSelect={setSelected}
      />
      <p className="mt-3 text-xs leading-5 text-ink-2">
        Selected: <span className="text-ink">{node?.label}</span>. Click a task, or Tab into the graph, move with the
        arrow keys and press Enter. Spec and Ship carry an <code className="num">href</code>, so they are links.
      </p>
    </Panel>
  );
}

export function PaneBoardPanel() {
  const [selected, setSelected] = useState("order:checkout:wo-1093");
  const [action, setAction] = useState("");
  const card = PANE_CARDS.find((c) => c.id === selected);
  return (
    <Panel code="P-05" title="Board in a centre pane" flush>
      <div className="grid md:grid-cols-[10rem_1fr_12rem]">
        <ul className="flex flex-col gap-1.5 border-line p-3 text-sm text-ink-2 max-md:border-b md:border-r">
          <li className="label text-ink-3">Projects</li>
          <li className="text-ink">Checkout</li>
          <li>Billing</li>
          <li>Search</li>
        </ul>
        <div className="p-3">
          <Board
            label="Work orders in Checkout"
            columns={PANE_COLUMNS}
            cards={PANE_CARDS}
            selected={selected}
            onSelect={setSelected}
            onAction={(id, act) => setAction(describeAction(id, act))}
          />
        </div>
        <div className="flex flex-col gap-1 border-line p-3 text-sm max-md:border-t md:border-l">
          <span className="label text-ink-3">Selected</span>
          <span className="num text-ink-2">{card?.reference}</span>
          <span className="text-ink">{card?.title}</span>
          <span className="mt-2 label text-ink-3">Last action</span>
          <span className="num text-ink-2">{action || "None yet"}</span>
        </div>
      </div>
    </Panel>
  );
}

export function SelectableFloorPanel({ sim }: { sim: SimState }) {
  const [selected, setSelected] = useState("build");
  const items = floorItems(sim.orders);
  return (
    <Panel code="I-23" title="Select a station or an item; fit the width" flush>
      <div className="grid md:grid-cols-[1fr_14rem]">
        <SceneScroll className="p-3">
          <FactoryFloor
            fit
            unit={24}
            title="LINE 1 — MAIN"
            stations={sim.stations}
            items={items}
            selected={selected}
            onSelect={setSelected}
          />
        </SceneScroll>
        <div className="flex flex-col gap-1 border-line p-3 text-sm max-md:border-t md:border-l">
          <span className="label text-ink-3">Selected</span>
          <span className="text-ink">{describeChoice(selected, sim.stations, sim.orders, items)}</span>
          <span className="mt-2 text-xs leading-5 text-ink-2">
            Click a station or a crate, or Tab into the floor, move with the arrow keys and press Enter. The drawing
            takes the width it is given.
          </span>
        </div>
      </div>
    </Panel>
  );
}

export function PanZoomPanel({ sim }: { sim: SimState }) {
  const [selected, setSelected] = useState("build");
  const [spotlight, setSpotlight] = useState("");
  const [zoom, setZoom] = useState("fitted");
  return (
    <Panel code="I-25" title="Pan and zoom a hall; a critter at each station" flush>
      <PanZoom
        label="The hall: drag to pan, pinch to zoom"
        spotlight={spotlight || undefined}
        onViewChange={({ scale, fitted }) => setZoom(fitted ? "fitted" : `${Math.round(scale * 100)}%, yours`)}
        className="h-96 border-b border-line text-ink"
      >
        <IsoScene {...crewScene({ stations: sim.stations, selected })} onSelect={setSelected} />
      </PanZoom>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3">
        <Segmented
          label="Spotlight"
          name="react-spotlight"
          size="sm"
          max={3}
          options={crewSpotlights(sim.stations)}
          value={spotlight}
          onChange={setSpotlight}
        />
        <span className="text-xs leading-5 text-ink-2">
          Selected: <span className="text-ink">{describeChoice(selected, sim.stations, [], [])}</span>. View:{" "}
          <span className="num text-ink">{zoom}</span>. Drag or scroll to pan; pinch, or scroll with Ctrl or ⌘ held, to
          zoom about the pointer. A spotlight moves the view while it is not yours; Fit gives it back.
        </span>
      </div>
    </Panel>
  );
}

export function MoverPanel() {
  const [selected, setSelected] = useState("cart-1");
  return (
    <Panel code="I-26" title="Follow a cart, a drone or an agent" flush>
      <div className="grid md:grid-cols-[1fr_14rem]">
        <PanZoom
          label="The floor: drag to pan, pinch to zoom"
          spotlight={selected || undefined}
          className="h-80 border-line text-ink max-md:border-b md:border-r"
        >
          <IsoScene {...moverScene({ run: "running" })} onSelect={setSelected} />
        </PanZoom>
        <div className="flex flex-col gap-2 p-3 text-sm">
          <Segmented
            label="Follow"
            name="react-movers"
            size="sm"
            options={moverOptions}
            value={selected}
            onChange={setSelected}
            className="flex-wrap"
          />
          <span className="label text-ink-3">Selected</span>
          <span className="text-ink">{describeMover(selected)}</span>
          <span className="text-xs leading-5 text-ink-2">
            Press a mover in the drawing, or choose one here: the frame follows it round its route until you drag. A
            mover is not a stop for the keyboard, so the list is how a keyboard reaches it.
          </span>
        </div>
      </div>
    </Panel>
  );
}
