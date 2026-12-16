// What each project plans beyond the work on the floor: a few steps over the next weeks, with what waits on what.
// Canned, like the rest of the fiction. Time is in weeks; week 5 is now.
import type { Status } from "@/core";

export interface Step {
  id: string;
  label: string;
  status: Status;
  start: number;
  end: number;
  after?: string[];
}

export const NOW_WEEK = 5;

const s = (id: string, label: string, status: Status, start: number, end: number, after?: string[]): Step => ({
  id,
  label,
  status,
  start,
  end,
  after,
});

export const ROADMAPS: Record<string, Step[]> = {
  homelab: [
    s("k3s", "Upgrade k3s to 1.31", "done", 0, 2),
    s("backup", "Nightly offsite backups", "done", 1, 4, ["k3s"]),
    s("ups", "Page me on UPS battery", "running", 4, 6, ["backup"]),
    s("grafana", "One Grafana board for all", "queued", 6, 8, ["ups"]),
    s("nas", "Move photos to the NAS", "blocked", 5, 9, ["backup"]),
    s("dr", "Restore drill", "idle", 9, 11, ["grafana", "nas"]),
  ],
  "garden-pi": [
    s("sensors", "Second soil sensor", "done", 0, 2),
    s("rain", "Skip watering on rain", "running", 3, 6, ["sensors"]),
    s("warmup", "Probe warm-up fix", "failed", 4, 5, ["sensors"]),
    s("zones", "Per-bed watering zones", "queued", 6, 9, ["rain", "warmup"]),
    s("report", "Weekly garden report", "idle", 8, 10, ["zones"]),
  ],
  ledger: [
    s("split", "Split transactions to the cent", "running", 3, 6),
    s("ofx", "Import OFX statements", "running", 4, 7),
    s("json", "--json on every report", "done", 1, 3),
    s("envelopes", "Envelope budgets", "queued", 7, 10, ["split", "ofx"]),
    s("v09", "Release 0.9", "idle", 10, 11, ["envelopes", "json"]),
  ],
  blog: [
    s("astro", "Astro 5.15", "done", 0, 1),
    s("rss", "Fix the RSS dates", "done", 1, 2, ["astro"]),
    s("dark", "Dark mode", "queued", 5, 7, ["astro"]),
    s("garden", "Write up the garden", "running", 4, 6),
    s("search", "Site search", "idle", 7, 10, ["dark"]),
  ],
  "recipe-box": [
    s("scale", "Scale by servings", "running", 3, 6),
    s("search", "Search ignores case", "queued", 5, 7),
    s("print", "Print view", "queued", 6, 8, ["scale"]),
    s("share", "Share links that expire", "blocked", 5, 9, ["search"]),
    s("v2", "Family launch", "idle", 9, 11, ["print", "share"]),
  ],
  dotfiles: [
    s("nvim", "Neovim plugin bumps", "done", 0, 1),
    s("starship", "Starship prompt", "running", 4, 6),
    s("node", "Node 24 default", "queued", 5, 6),
    s("sync", "Sync across three laptops", "idle", 6, 9, ["starship", "node"]),
  ],
};
