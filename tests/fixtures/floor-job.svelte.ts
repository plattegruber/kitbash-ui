import type { Status } from "../../src/core/status";

/** A tracked item as a Svelte app may keep one: a class whose fields are `$state`, which compile to accessors. */
export class Job {
  id: string;
  at = $state("");
  status = $state<Status | undefined>(undefined);
  constructor(id: string, at: string, status?: Status) {
    this.id = id;
    this.at = at;
    this.status = status;
  }
}

/** A `$state` list, as the app holds it. */
export function jobs(list: Job[]): Job[] {
  const state = $state(list);
  return state;
}
