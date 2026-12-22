// The fiction behind the example app: one engineer's side projects, the work their agents pick up,
// and what those agents say. Nothing here is real or fetched; it is canned text that the simulation draws from.

export type Kind = "feat" | "fix" | "docs" | "deps" | "chore";

export interface Project {
  id: string;
  /** What the repo is, in a few words. */
  about: string;
  lang: string;
  /** Test count the inspector reports for this repo. */
  tests: number;
}

export const PROJECTS: Project[] = [
  { id: "homelab", about: "The closet rack: k3s, backups, Grafana", lang: "Nix", tests: 64 },
  { id: "garden-pi", about: "Soil sensors and the drip valve", lang: "Python", tests: 41 },
  { id: "ledger", about: "Plain-text budgeting CLI", lang: "Rust", tests: 212 },
  { id: "blog", about: "Personal site and notes", lang: "Astro", tests: 18 },
  { id: "recipe-box", about: "Family recipes, scaled and searchable", lang: "TypeScript", tests: 96 },
  { id: "dotfiles", about: "Shells, editors, three laptops", lang: "Shell", tests: 7 },
];

export interface Change {
  path: string;
  old: string | null;
  next: string;
}

export interface Task {
  repo: string;
  kind: Kind;
  title: string;
  /** Hand-written change shown in review. Deps and docs changes are generated from the title. */
  change?: Change;
  /** What the builder says it did, as Markdown bullet points. */
  notes?: string[];
}

export const BACKLOG: Task[] = [
  {
    repo: "garden-pi",
    kind: "feat",
    title: "Skip watering when the forecast says rain",
    change: {
      path: "garden/schedule.py",
      old: `def should_water(zone, now):
    if zone.moisture() > zone.target:
        return False
    return now.hour in zone.window`,
      next: `def should_water(zone, now, forecast):
    if zone.moisture() > zone.target:
        return False
    if forecast.rain_mm(hours=12) >= RAIN_SKIP_MM:
        log.info("skip %s: %.1fmm forecast", zone.name, forecast.rain_mm(12))
        return False
    return now.hour in zone.window`,
    },
    notes: [
      "Reads the 12-hour forecast the weather job already caches",
      "Threshold is `RAIN_SKIP_MM = 5`, set in `config.toml`",
      "Added 6 tests, including a dry spell and a cloudburst",
    ],
  },
  {
    repo: "ledger",
    kind: "fix",
    title: "Split transactions lose a cent when rounding",
    change: {
      path: "src/split.rs",
      old: `let share = total / parts as i64;
parts_vec.iter().map(|_| share).collect()`,
      next: `let share = total / parts as i64;
let rest = total - share * parts as i64;
(0..parts)
    .map(|i| share + if (i as i64) < rest { 1 } else { 0 })
    .collect()`,
    },
    notes: ["Remainder cents go to the first splits", "Property test: shares always sum to the total"],
  },
  { repo: "homelab", kind: "deps", title: "Bump k3s v1.34.1 → v1.34.2" },
  { repo: "blog", kind: "docs", title: "Write up the garden sensor build" },
  {
    repo: "homelab",
    kind: "feat",
    title: "Page me when the UPS battery drops below 40%",
    change: {
      path: "monitoring/alerts/ups.yaml",
      old: `- alert: UpsOnBattery
  expr: ups_on_battery == 1
  for: 2m`,
      next: `- alert: UpsOnBattery
  expr: ups_on_battery == 1
  for: 2m
- alert: UpsBatteryLow
  expr: ups_battery_charge_percent < 40
  for: 1m
  labels:
    severity: page`,
    },
    notes: ["New rule routes to the phone, not email", "Tested against last month's outage replay"],
  },
  { repo: "ledger", kind: "deps", title: "Bump clap 4.6.2 → 4.7.0" },
  { repo: "recipe-box", kind: "docs", title: "Document the recipe import format" },
  {
    repo: "blog",
    kind: "fix",
    title: "RSS feed drops posts with an emoji in the title",
    change: {
      path: "src/pages/rss.xml.ts",
      old: `title: post.data.title.replace(/[^\\x20-\\x7E]/g, ""),`,
      next: `title: post.data.title,`,
    },
    notes: ["The old filter stripped every non-ASCII character", "Feed validated with the W3C checker"],
  },
  {
    repo: "recipe-box",
    kind: "feat",
    title: "Scale ingredient amounts by servings",
    change: {
      path: "src/scale.ts",
      old: `export const amount = (i: Ingredient) => i.qty;`,
      next: `export const amount = (i: Ingredient, servings: number, base: number) =>
  roundToKitchen((i.qty * servings) / base, i.unit);`,
    },
    notes: ["Rounds to fractions a cook can measure (⅓, ½, ¾)", "Servings picker added under the title"],
  },
  { repo: "dotfiles", kind: "deps", title: "Update the neovim plugin lockfile" },
  { repo: "recipe-box", kind: "deps", title: "Bump tailwindcss 4.3.5 → 4.4.0" },
  {
    repo: "garden-pi",
    kind: "fix",
    title: "Sensor 3 reads 0% after a reboot",
    change: {
      path: "garden/sensors.py",
      old: `def read(self):
    return self.adc.read(self.channel)`,
      next: `def read(self):
    if not self._warm:
        time.sleep(0.5)  # the probe needs a moment after power-on
        self._warm = True
    return self.adc.read(self.channel)`,
    },
    notes: ["Reproduced on the bench Pi with a cold boot"],
  },
  { repo: "garden-pi", kind: "deps", title: "Bump pydantic 2.12 → 2.13" },
  { repo: "garden-pi", kind: "docs", title: "Explain how the valve schedule works" },
  {
    repo: "dotfiles",
    kind: "chore",
    title: "Lazy-load zsh plugins (shell starts in 90 ms)",
    change: {
      path: "zsh/plugins.zsh",
      old: `source ~/.zsh/plugins/nvm.zsh
source ~/.zsh/plugins/fzf.zsh`,
      next: `zsh-defer source ~/.zsh/plugins/nvm.zsh
zsh-defer source ~/.zsh/plugins/fzf.zsh`,
    },
    notes: ["Startup went from 410 ms to 90 ms on the old laptop"],
  },
  {
    repo: "blog",
    kind: "feat",
    title: "Reading-time estimate on posts",
    change: {
      path: "src/components/PostMeta.astro",
      old: `<time datetime={date.toISOString()}>{fmt(date)}</time>`,
      next: `<time datetime={date.toISOString()}>{fmt(date)}</time>
<span>· {Math.max(1, Math.round(words / 230))} min read</span>`,
    },
    notes: ["230 words a minute, rounded, never 0"],
  },
  { repo: "homelab", kind: "deps", title: "Bump nixpkgs 26.05 → 26.11" },
  {
    repo: "homelab",
    kind: "fix",
    title: "Restic prune overlaps the nightly backup",
    change: {
      path: "backups/restic.nix",
      old: `prune.startAt = "02:00";`,
      next: `prune.startAt = "Sun 04:30";
prune.after = [ "restic-backup.service" ];`,
    },
    notes: ["Prune now runs weekly, after the backup finishes"],
  },
  {
    repo: "ledger",
    kind: "feat",
    title: "Import OFX statements from the credit union",
    change: {
      path: "src/import/mod.rs",
      old: `pub fn import(path: &Path) -> Result<Vec<Txn>> {
    csv::read(path)
}`,
      next: `pub fn import(path: &Path) -> Result<Vec<Txn>> {
    match path.extension().and_then(|e| e.to_str()) {
        Some("ofx" | "qfx") => ofx::read(path),
        _ => csv::read(path),
    }
}`,
    },
    notes: ["Parses the three sample statements in `fixtures/`", "Duplicates are matched on FITID"],
  },
  { repo: "ledger", kind: "docs", title: "Changelog for v0.9" },
];

/** The change to show in review: the task's own, or one made up from its title. */
export function changeFor(t: Task): Change {
  if (t.change) return t.change;
  if (t.kind === "deps") {
    const m = /Bump (\S+) (\S+) → (\S+)/.exec(t.title);
    if (m) return { path: "versions.lock", old: `${m[1]} = "${m[2]}"`, next: `${m[1]} = "${m[3]}"` };
    return { path: "lazy-lock.json", old: `"telescope.nvim": "a1c4e2f",`, next: `"telescope.nvim": "9be03d7",` };
  }
  const slug = t.title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return { path: `docs/${slug}.md`, old: null, next: `# ${t.title}\n\nDrafted by Scribe from the commit history.\n` };
}

export const AGENTS = [
  { name: "foreman", role: "Planner", station: "spec" },
  { name: "smith-a", role: "Builder", station: "build" },
  { name: "smith-b", role: "Builder", station: "build" },
  { name: "inspector", role: "Tester", station: "test" },
  { name: "scribe", role: "Docs", station: "ship" },
  { name: "janitor", role: "Night sweeps", station: "inbox" },
] as const;

export const TOOL_LINES = [
  "read src/ — 14 files",
  "run tests --changed",
  "grep -rn TODO src/",
  "edit 2 files (+31 −8)",
  "open branch agent/{n}",
  "screenshot /recipes/42 @ 390px",
  "plan: 3 steps, 2 files",
  "lint: clean",
];

export const MORNING_BRIEF = `**While you slept** the line ran 6 hours on the night tier.

- Shipped **9** work orders; 6 merged on their own under your policies (deps and docs).
- **janitor** swept dependencies in 4 repos. One bump (\`pydantic\`) broke a test and was sent back.
- \`garden-pi\` had a flaky test overnight. **inspector** re-ran it 3 times, then held the order for you.
- Spent **$4.12** of the night's $6.00.

Two pull requests need your eyes. Nothing is on fire.`;

export const FIRST_MESSAGE = `Morning. The line is up and **2 orders are waiting on you**. Tell me what you want built, in plain words, and I'll file it.`;

/** Starter prompts under the composer. */
export const SUGGESTIONS = [
  "Add a dark mode to the blog",
  "Why did garden-pi fail last night?",
  "Pause everything until Monday",
];

const REPO_WORDS: [string, RegExp][] = [
  ["blog", /\b(blog|post|rss|site|astro)\b/i],
  ["garden-pi", /\b(garden|water|soil|sensor|valve|pi)\b/i],
  ["ledger", /\b(ledger|budget|money|bank|ofx|transaction)/i],
  ["homelab", /\b(homelab|k3s|server|backup|grafana|ups|rack|nas)\b/i],
  ["dotfiles", /\b(dotfiles|zsh|vim|neovim|shell|terminal|laptop)\b/i],
  ["recipe-box", /\b(recipe|cook|ingredient|kitchen|meal)/i],
];

/** Which repo an ask is about, by the words in it. */
export const guessRepo = (text: string) => REPO_WORDS.find(([, re]) => re.test(text))?.[0] ?? "homelab";

export type Reply =
  | { kind: "file"; repo: string; title: string; text: string }
  | { kind: "pause"; text: string }
  | { kind: "answer"; text: string };

/** What the foreman says to an ask. `n` is the number the new work order will get. */
export function foremanReply(ask: string, n: number, queued: number): Reply {
  const t = ask.trim();
  if (/\b(pause|stop|halt|hold)\b/i.test(t))
    return {
      kind: "pause",
      text: `Done: **the line is paused.** Agents finish the step they are on and then stand by. Nothing is spent while it's paused. Flip **Run** in the top bar when you want it back.`,
    };
  if (/\?\s*$/.test(t) || /^(why|what|how|when|who|where|is|did|does|can)\b/i.test(t)) {
    const repo = guessRepo(t);
    return {
      kind: "answer",
      text: `Looked at the last 24 hours of \`${repo}\`:\n\n- **inspector** saw one failure: \`test_sensor_warmup\` timed out at 02:14 on the first try and passed on the second.\n- It is the third time this week, always within a minute of the Pi rebooting.\n- Likely cause: the probe needs ~500 ms after power-on. There is already a work order for it in your queue.\n\nWant me to quarantine the test until that lands? Say *"quarantine it"*.`,
    };
  }
  const repo = guessRepo(t);
  const title = t.length > 64 ? `${t.slice(0, 62).trimEnd()}…` : t.charAt(0).toUpperCase() + t.slice(1);
  const branch = `agent/${n}-${t
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 28)
    .replace(/-$/, "")}`;
  return {
    kind: "file",
    repo,
    title,
    text: `On it. Filed **#${n}** in \`${repo}\`${queued ? `, behind ${queued} other${queued === 1 ? "" : "s"} in the inbox` : ""}.\n\n1. **Spec**: read the code around it and write a short plan\n2. **Build** on \`${branch}\`\n3. **Test**, with a screenshot if anything visible changes\n\nAbout **$0.10** of agent time and **20 min** to a pull request. It will show up under *Waiting on you*.`,
  };
}
