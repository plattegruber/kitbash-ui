/**
 * A fourth demo scene, shared by both docs pages: a FactoryFloor line standing on a floor of the app's, through
 * isoGroup, with a tank and a mast beside it. Beside or in front, not behind: the line's labels rise over what stands
 * behind it.
 */
import { factoryFloor, isoFloor, isoGroup, isoMast, isoTank, type FloorStation, type IsoSceneProps } from "@/core";

export function siteScene({ stations, live }: { stations: FloorStation[]; live: boolean }): IsoSceneProps {
  const line = factoryFloor({ stations, rovers: 1, floor: false });
  const [w, d] = line.extent;
  return {
    extent: [w + 4, d, 3.6],
    unit: 24,
    label: `A site: a line, a cache and an endpoint beside it. ${line.label}`,
    parts: [
      isoFloor({ size: [w + 4, d] }),
      isoGroup({ key: "line" }, line.parts),
      isoTank({
        at: [w + 2.2, 0.4, 0],
        radius: 0.7,
        status: live ? "running" : "idle",
        level: 0.6,
        label: { title: "Cache" },
      }),
      isoMast({ at: [w + 1.8, d - 1.2, 0], status: live ? "running" : "idle", traffic: 0.5, label: { title: "Live" } }),
    ],
  };
}
