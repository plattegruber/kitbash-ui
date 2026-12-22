// Records what live.html shows when GitHub cannot be reached: the recent workflow runs of a public repository and
// the jobs of the runs the page would follow, trimmed to the fields it reads, into src/live/fixture.json.
// Run with `node scripts/record-live.mjs [owner/name]` (default plattegruber/kitbash-ui). Set GITHUB_TOKEN to record
// without the unauthenticated limit of 60 requests an hour; the token is sent to api.github.com only and is not saved.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DEFAULT_REPO, jobsUrl, jobsWanted, parseRepo, runsUrl, trimJob, trimRun } from "../src/live/github.ts";

const repo = parseRepo(process.argv[2] ?? DEFAULT_REPO);
if (!repo) throw new Error(`record-live: "${process.argv[2]}" is not owner/name`);
const headers = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

async function get(url) {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`record-live: ${url} answered ${res.status} ${await res.text()}`);
  return res.json();
}

const recordedAt = new Date().toISOString();
const runs = (await get(runsUrl(repo))).workflow_runs.map(trimRun);
const jobs = {};
for (const id of jobsWanted(runs, () => false)) jobs[id] = (await get(jobsUrl(repo, id))).jobs.map(trimJob);

const out = fileURLToPath(new URL("../src/live/fixture.json", import.meta.url));
const recording = {
  about:
    "A recording of GitHub's public REST API for live.html: the newest workflow runs of the repository and the jobs " +
    "of the runs the page follows, trimmed to the fields it reads. Made by scripts/record-live.mjs.",
  repo,
  recordedAt,
  runs,
  jobs,
};
writeFileSync(out, JSON.stringify(recording, null, 2) + "\n");
console.log(`record-live: ${runs.length} runs and the jobs of ${Object.keys(jobs).length} into ${out}`);
