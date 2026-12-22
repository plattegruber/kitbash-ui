import type { FloorItem, FloorStation, Status } from "@/core";

// Your app's own words for the state of a job...
export type JobState = "waiting" | "working" | "needs-review" | "errored" | "merged";
export interface Job {
  id: string;
  stage: string;
  state: JobState;
}

// ...mapped onto Kitbash's six, once, at the edge of your app
const STATUS: Record<JobState, Status> = {
  waiting: "queued",
  working: "running",
  "needs-review": "blocked",
  errored: "failed",
  merged: "done",
};
export const toItems = (jobs: Job[]): FloorItem[] =>
  jobs.map((j) => ({ id: j.id, at: j.stage, status: STATUS[j.state] }));

// One station per stage, in line order, each drawn by what the stage does
export const STATIONS: FloorStation[] = [
  { id: "intake", label: "Intake", status: "done", variant: "dock", queue: 3 },
  { id: "build", label: "Build", status: "running", variant: "press", load: 0.8, agents: 2 },
  { id: "test", label: "Test", status: "running", variant: "scanner" },
  { id: "review", label: "Review", status: "blocked", variant: "gate" },
  { id: "ship", label: "Ship", status: "idle", variant: "dock" },
];

export const JOBS: Job[] = [
  { id: "PR-412", stage: "build", state: "working" },
  { id: "PR-415", stage: "test", state: "working" },
  { id: "PR-409", stage: "review", state: "needs-review" },
  { id: "PR-418", stage: "intake", state: "waiting" },
  { id: "PR-401", stage: "ship", state: "merged" },
];
