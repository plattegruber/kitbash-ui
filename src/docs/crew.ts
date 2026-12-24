/**
 * A fifth demo scene, shared by both docs pages: a hall of stations in two rows, each with its worker standing
 * beside it as an `isoCritter`. Larger than its panel at a size its labels can be read at, so the pages show it in
 * a `PanZoom`. A press on a station, its label or its critter selects the station.
 */
import { isoCritter, isoFloor, isoStation, type FloorStation, type IsoSceneProps, type Status } from "@/core";

/** What the worker at each kind of stage is doing, as a critter's pose. */
const POSE: Record<string, string> = {
  intake: "fetch",
  plan: "think",
  build: "build",
  test: "test",
  review: "review",
  ship: "ship",
};
/**
 * Stations stand this far apart along x, and the two rows this far apart along y: far enough that the back row's
 * workers stand clear of the front row's labels, which rise over the stations into the row behind.
 */
const PITCH: [number, number] = [4, 5.2];
const PER_ROW = 3;

/** The option for no spotlight, and one per station: for the `Segmented` under the frame. */
export const crewSpotlights = (stations: FloorStation[]) => [
  { value: "", label: "Whole hall" },
  ...stations.map((s) => ({ value: s.id, label: s.label })),
];

export function crewScene({ stations, selected }: { stations: FloorStation[]; selected?: string }): IsoSceneProps {
  const rows = Math.max(1, Math.ceil(stations.length / PER_ROW));
  const size: [number, number] = [PER_ROW * PITCH[0] + 0.4, rows * PITCH[1] + 0.2];
  const working = (status: Status) => (status === "done" ? "idle" : status);
  return {
    extent: [size[0], size[1], 2.6],
    unit: 32,
    label: `A hall of ${stations.length} stations, each with its worker beside it`,
    parts: [
      isoFloor({ size }),
      ...stations.flatMap((s, i) => {
        const [x, y] = [0.6 + (i % PER_ROW) * PITCH[0], 0.6 + Math.floor(i / PER_ROW) * PITCH[1]];
        return [
          isoStation({
            at: [x, y, 0],
            variant: s.variant,
            status: s.status,
            load: s.load,
            key: s.id,
            label: { title: s.label, detail: s.detail, select: s.id, selected: selected === s.id },
          }),
          isoCritter({
            // beside its station, towards its back corner: clear of the labels of the row in front
            at: [x + 2.6, y + 0.6, 0],
            name: `${s.id}-01`,
            status: working(s.status),
            pose: POSE[s.id],
            select: s.id,
            key: `${s.id}-crew`,
          }),
        ];
      }),
    ],
  };
}
