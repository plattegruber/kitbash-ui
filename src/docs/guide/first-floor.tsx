import { FactoryFloor } from "@/react";
import { useState } from "react";
import { JOBS, STATIONS, toItems, type Job } from "./line";

export function FirstFloor({ jobs = JOBS, following }: { jobs?: Job[]; following?: string }) {
  const [selected, setSelected] = useState<string>();
  return (
    <FactoryFloor
      stations={STATIONS}
      items={toItems(jobs)}
      highlight={following} // the one job this view is about
      selected={selected} // the reader's choice: a station's id or a job's
      onSelect={(id) => setSelected((was) => (was === id ? undefined : id))}
      unit={24}
    />
  );
}
