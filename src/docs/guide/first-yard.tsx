import {
  factoryFloor,
  isoFloor,
  isoLabel,
  isoMast,
  isoRack,
  isoRover,
  isoShed,
  isoTank,
  isoTower,
  isoZone,
  type IsoChild,
} from "@/core";
import { IsoScene } from "@/react";
import { useState } from "react";
import { JOBS, STATIONS, toItems, type Job } from "./line";

export function FirstYard({ jobs = JOBS }: { jobs?: Job[] }) {
  const [selected, setSelected] = useState<string>();
  // the line as scene props: its parts sit on its own floor, from [0, 0, 0] to [w, d]
  const line = factoryFloor({ stations: STATIONS, items: toItems(jobs), selected, selectable: true });
  const [w, d] = line.extent;
  const busy = STATIONS.some((s) => s.status === "running") ? "running" : "idle";
  // the yard: a strip of floor 6 deep behind the line (−y), each building showing a state of its own
  const yard: IsoChild[] = [
    isoFloor({ at: [0, -6, 0], size: [w, 6] }),
    isoShed({ at: [0.6, -5.6, 0], size: [3, 2, 0.9], status: busy, code: "H1" }), // lit and smoking while it runs
    isoTower({ at: [4.4, -5.4, 0], status: busy, load: 0.6 }), // the scheduler: floors light with load
    isoTank({ at: [6.3, -5.6, 0], level: 0.4 }), // the cache: how full it is
    isoRack({ at: [8.7, -5.6, 0], bays: 4, count: 7, status: busy, stacker: true }), // stored builds
    isoMast({ at: [12, -5.4, 0], facing: "y", status: busy, traffic: 0.7 }), // what shipped, serving
    isoZone({ at: [w - 3.8, -3.2, 0], size: [3.4, 1.1], fill: "dots", title: "staging" }), // where work waits
    isoRover({
      route: [
        [0.8, -1.4, 0],
        [w - 1, -1.4, 0],
      ],
      loop: "shuttle",
      period: 8,
      status: busy,
      carrying: "info",
    }),
    isoLabel({ at: [2.1, -4.6, 1.3], title: "Build hall", detail: "2 agents", status: busy }),
    isoLabel({ at: [7.1, -4.8, 1.6], title: "Cache", detail: "40%" }),
    isoLabel({ at: [12.4, -5, 3], title: "API", detail: "70% traffic", status: busy }),
  ];
  return (
    <IsoScene
      // the area you mean to frame; parts outside it (the yard, at −y) grow the frame, so nothing is cut off
      extent={[w, d, 3]}
      unit={22}
      label={`Behind the line, a yard: a build hall, the scheduler, a cache, stored builds, the API. ${line.label}`}
      parts={[...yard, ...line.parts]}
      onSelect={(id) => setSelected((was) => (was === id ? undefined : id))}
    />
  );
}
