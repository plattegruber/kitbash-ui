// The foreman: the one agent the reader talks to. A scripted session played into a real Kitbash chat store, the same
// store a live ACP connection would fill, so the Chat tab is drawn by the library's own `Chat`. What the foreman does
// to the factory (merge, send back, file new work, pause) goes through `effect` beats into the app's state.
import { createChat, openQuestions, type ChatStore, type SlashCommand } from "@/core";
import { changeFor, foremanReply, guessRepo, type Task } from "./content";
import { createRunner, type Beat, type Runner, type Script } from "./engine";
import { STAGES, stations, waitingOnYou, type FactoryState } from "./sim";

export const COMMANDS: SlashCommand[] = [
  { id: "status", label: "status", detail: "Every station, its work and its agent" },
  { id: "queue", label: "queue", detail: "What is waiting on you" },
  { id: "diff", label: "diff", detail: "Show a pull request's change: /diff 419" },
  { id: "merge", label: "merge", detail: "Merge a pull request: /merge 419" },
  { id: "pause", label: "pause", detail: "Stop the line after the current step" },
  { id: "resume", label: "resume", detail: "Start the line again" },
  { id: "help", label: "help", detail: "What the foreman understands" },
];

/** Starter asks, shown beside the chat. */
export const TRY = [
  "Move every Node repo to Node 24",
  "Why did garden-pi fail last night?",
  "Add a dark mode to the blog",
  "/status",
];

export interface ForemanEffects {
  approve: (n: number) => void;
  back: (n: number, note?: string) => void;
  file: (task: Task) => void;
  run: (on: boolean) => void;
}

export interface Foreman {
  store: ChatStore;
  runner: Runner;
  /** The foreman brings up the oldest pull request waiting on the reader, once. */
  ping: () => void;
  /** A pull request was settled somewhere else (the Review tab): any question about it is taken back. */
  settled: (n: number) => void;
}

const pad = (s: string, n: number) => s.padEnd(n);

function statusTable(s: FactoryState): string {
  const rows = stations(s).map((st) => {
    const here = s.orders.filter((o) => o.stage === st.id).length;
    return `${pad(st.label.toLowerCase(), 8)} ${pad(st.status, 8)} ${String(here).padStart(3)}  ${st.detail ?? ""}`;
  });
  return [`STATION  STATE    WIP  DETAIL`, ...rows].join("\n");
}

function queueTable(s: FactoryState): string {
  const waiting = waitingOnYou(s);
  if (!waiting.length) return "nothing is waiting on you";
  return [
    "PR    REPO        AGE  TITLE",
    ...waiting.map(
      (o) => `${pad(`#${o.n}`, 5)} ${pad(o.task.repo, 11)} ${pad(`${s.tick - o.born}m`, 4)} ${o.task.title}`,
    ),
  ].join("\n");
}

const node24: Beat[] = [
  {
    think:
      "Which repos run on Node? blog (Astro), recipe-box (Vite), and dotfiles sets the default version. Three independent changes, then one check across all of them.",
  },
  {
    plan: [
      { title: "blog to Node 24 · smith-a", status: "running" },
      { title: "recipe-box to Node 24 · smith-b", status: "running" },
      { title: "dotfiles: nvm default · janitor", status: "running" },
      { title: "Check all three · inspector", status: "queued" },
    ],
  },
  {
    say: "Three repos use Node: **blog**, **recipe-box** and **dotfiles**. Splitting it three ways; inspector checks all of them at the end.",
  },
  { tool: { id: "a", title: "smith-a · blog to Node 24", kind: "agent", open: true } },
  { tool: { id: "b", title: "smith-b · recipe-box to Node 24", kind: "agent", open: true } },
  { tool: { id: "j", title: "janitor · dotfiles: nvm default to 24", kind: "agent", open: true } },
  {
    tool: {
      id: "a1",
      in: "a",
      title: "Edit .nvmrc",
      kind: "edit",
      ms: 500,
      diff: { path: ".nvmrc", old: "22", next: "24" },
    },
  },
  {
    tool: {
      id: "j1",
      in: "j",
      title: "Edit zsh/nvm.zsh",
      kind: "edit",
      ms: 500,
      diff: { path: "zsh/nvm.zsh", old: "nvm alias default 22", next: "nvm alias default 24" },
    },
  },
  {
    tool: {
      id: "b1",
      in: "b",
      title: "Edit package.json",
      kind: "edit",
      ms: 600,
      diff: { path: "package.json", old: `"engines": { "node": ">=22" }`, next: `"engines": { "node": ">=24" }` },
    },
  },
  { tool: { id: "a2", in: "a", title: "npm run build", kind: "execute", ms: 900, output: "built 46 pages in 3.2s" } },
  { say: "blog builds on 24 with no code changes.", in: "a" },
  { tool: { id: "a", status: "done" } },
  { tool: { id: "j2", in: "j", title: "shellcheck zsh/", kind: "execute", ms: 400, output: "clean" } },
  { tool: { id: "j", status: "done" } },
  {
    tool: {
      id: "b2",
      in: "b",
      title: "npm test",
      kind: "execute",
      ms: 1400,
      status: "failed",
      output:
        "✗ src/share.test.ts › signs share links\n  TypeError: crypto.createHmac is not a function\n95 passed · 1 failed",
    },
  },
  {
    say: "One test fails: the share-link signer reaches for a global `crypto` that Node 24 no longer gives the test environment.",
    in: "b",
  },
  {
    plan: [
      { title: "blog to Node 24 · smith-a", status: "done" },
      { title: "recipe-box to Node 24 · smith-b", status: "blocked" },
      { title: "dotfiles: nvm default · janitor", status: "done" },
      { title: "Check all three · inspector", status: "queued" },
    ],
  },
  {
    ask: {
      about: "b",
      title: "recipe-box fails one test on Node 24",
      detail:
        "The share-link signer uses an old crypto import. smith-b can fix it (about 10 minutes, ~$0.05), or recipe-box can stay on Node 22 for now.",
      options: [
        { id: "fix", label: "Let smith-b fix it", intent: "allow" },
        { id: "pin", label: "Keep it on 22", intent: "neutral" },
      ],
    },
    then: {
      fix: [
        {
          tool: {
            id: "b3",
            in: "b",
            title: "Edit src/share.ts",
            kind: "edit",
            ms: 900,
            diff: {
              path: "src/share.ts",
              old: `const sig = crypto.createHmac("sha256", key)`,
              next: `import { createHmac } from "node:crypto";\n\nconst sig = createHmac("sha256", key)`,
            },
          },
        },
        { tool: { id: "b4", in: "b", title: "npm test", kind: "execute", ms: 1200, output: "96 passed · 0 failed" } },
        { tool: { id: "b", status: "done" } },
        { tool: { id: "i", title: "inspector · check all three", kind: "agent", open: true } },
        {
          tool: {
            id: "i1",
            in: "i",
            title: "CI on Node 24: blog, recipe-box, dotfiles",
            kind: "execute",
            ms: 1600,
            output: "blog        ✓ build  ✓ links\nrecipe-box  ✓ test   ✓ build\ndotfiles    ✓ lint",
          },
        },
        { tool: { id: "i", status: "done" } },
        {
          plan: [
            { title: "blog to Node 24 · smith-a", status: "done" },
            { title: "recipe-box to Node 24 · smith-b", status: "done" },
            { title: "dotfiles: nvm default · janitor", status: "done" },
            { title: "Check all three · inspector", status: "done" },
          ],
        },
        {
          effect: "file",
          arg: { repo: "blog", kind: "deps", title: "Node 22 → 24 across blog, recipe-box, dotfiles" },
        },
        {
          say: "All three are on Node 24. It is one order now, on its way through test; it merges on its own under your dependency policy. Spent $1.84.",
        },
      ],
      pin: [
        { tool: { id: "b", status: "idle" } },
        { effect: "file", arg: { repo: "blog", kind: "deps", title: "Node 22 → 24 for blog and dotfiles" } },
        { say: "recipe-box stays on 22 for now. blog and dotfiles are on 24 and filed as one order." },
      ],
    },
  },
];

const garden: Beat[] = [
  { think: "Check the night log for garden-pi, then the test that failed." },
  {
    tool: {
      id: "g",
      title: "rg -n FAIL logs/night/garden-pi.log",
      kind: "search",
      ms: 500,
      output: "02:14:07 FAIL test_sensor_warmup (timeout 2.0s)\n02:14:31 PASS test_sensor_warmup (retry 1)",
    },
  },
  { tool: { id: "r", title: "Read garden/sensors.py", kind: "read", ms: 400 } },
  {
    say: "Flaky, not broken: `test_sensor_warmup` timed out once right after the Pi rebooted, then passed. The probe needs about 500 ms after power-on.\n\n- third time this week, always within a minute of a reboot\n- nothing else failed",
  },
  {
    ask: {
      title: "File a fix for the sensor warm-up?",
      detail: "garden-pi · wait for the probe after power-on · about $0.05",
      options: [
        { id: "file", label: "File it", intent: "allow" },
        { id: "skip", label: "Leave it", intent: "neutral" },
      ],
    },
    then: {
      file: [
        { effect: "file", arg: { repo: "garden-pi", kind: "fix", title: "Wait for the soil probe after power-on" } },
        { say: "Filed. It goes through spec and build like anything else; you'll see it under Review." },
      ],
      skip: [{ say: "Okay. I'll keep an eye on it and tell you if it fails twice in a night." }],
    },
  },
];

export function createForeman(getSim: () => FactoryState, effects: ForemanEffects, pace = 1): Foreman {
  const store = createChat();
  const asked = new Map<number, string>();

  const mergeBeats = (n: number): Beat[] => {
    const o = getSim().orders.find((x) => x.n === n);
    if (!o || o.stage !== "review")
      return [{ say: `#${n} is not waiting on you${o ? `: it is in ${o.stage}` : ""}. \`/queue\` lists what is.` }];
    return [
      {
        tool: {
          id: "m",
          title: `gh pr merge ${n} --squash`,
          kind: "execute",
          ms: 900,
          output: `✓ Squashed and merged pull request ${n}\n✓ Deleted branch agent/${n}`,
        },
      },
      { effect: "approve", arg: n },
      { say: `Merged **#${n}** into \`${o.task.repo}\`. scribe writes the changelog line.` },
    ];
  };

  const script: Script = {
    history: [
      {
        beats: [
          {
            say: "Morning. Overnight the line shipped **7** orders, four of them on their own under your policies. **Two pull requests wait on you** in Review. Tell me what you want built, in plain words, or type `/` for commands.",
          },
        ],
      },
      {
        user: "Write the changelog for ledger 0.8.3",
        beats: [
          { tool: { id: "s", title: "scribe · changelog for ledger 0.8.3", kind: "agent", open: true } },
          {
            tool: {
              id: "s1",
              in: "s",
              title: "git log v0.8.2..HEAD",
              kind: "execute",
              ms: 0,
              output: "4 commits · 2 fixes, 1 feature, 1 chore",
            },
          },
          {
            tool: {
              id: "s2",
              in: "s",
              title: "Edit CHANGELOG.md",
              kind: "edit",
              ms: 0,
              diff: {
                path: "CHANGELOG.md",
                old: "## 0.8.2",
                next: "## 0.8.3\n\n- Fix: split transactions no longer lose a cent\n- New: `--json` on every report\n\n## 0.8.2",
              },
            },
          },
          { tool: { id: "s", status: "done" } },
          { say: "scribe wrote it; it rides along with **#419**." },
        ],
      },
    ],
    replies: [
      {
        match: /^\/help\b/,
        beats: [
          {
            say:
              COMMANDS.map((c) => `- \`/${c.label}\` ${c.detail?.toLowerCase()}`).join("\n") +
              "\n\nAnything else is plain words: ask why something failed, or for something new.",
          },
        ],
      },
      {
        match: /^\/status\b/,
        beats: () => [
          { tool: { id: "s", title: "line status", kind: "execute", ms: 300, output: statusTable(getSim()) } },
        ],
      },
      {
        match: /^\/queue\b/,
        beats: () => [
          { tool: { id: "q", title: "review queue", kind: "execute", ms: 300, output: queueTable(getSim()) } },
        ],
      },
      {
        match: /^\/diff\b/,
        beats: (t) => {
          const s = getSim();
          const n = Number(/\d+/.exec(t)?.[0] ?? waitingOnYou(s)[0]?.n);
          const o = s.orders.find((x) => x.n === n);
          if (!o) return [{ say: `There is no open order #${n}.` }];
          const c = changeFor(o.task);
          return [
            {
              tool: {
                id: "d",
                title: `gh pr diff ${n}`,
                kind: "read",
                ms: 300,
                diff: { path: c.path, old: c.old, next: c.next },
              },
            },
            {
              say:
                o.stage === "review"
                  ? `\`/merge ${n}\` to ship it.`
                  : `#${n} is in ${o.stage}; it is not ready for you yet.`,
            },
          ];
        },
      },
      {
        match: /^\/merge\b/,
        beats: (t) => mergeBeats(Number(/\d+/.exec(t)?.[0] ?? waitingOnYou(getSim())[0]?.n)),
      },
      {
        match: /^\/pause\b|\b(pause|halt)\b/i,
        beats: [
          { effect: "run", arg: false },
          {
            say: "**The line is paused.** Agents finish the step they are on, then stand by. Nothing is spent while it waits.",
          },
        ],
      },
      {
        match: /^\/resume\b|\b(resume|unpause|start the line)\b/i,
        beats: [{ effect: "run", arg: true }, { say: "Running again. The crew picks up where it stopped." }],
      },
      { match: /\bnode\b|upgrade/i, beats: node24 },
      { match: /\b(why|fail|red|broke)\b/i, beats: garden },
    ],
    fallback: (text) => {
      const s = getSim();
      const reply = foremanReply(text, s.next, s.orders.filter((o) => o.stage === "inbox").length);
      if (reply.kind !== "file") return [{ say: reply.text }];
      return [
        { tool: { id: "f", title: `Filed #${s.next} in ${reply.repo}`, kind: "other", ms: 600 } },
        { effect: "file", arg: { repo: reply.repo || guessRepo(text), kind: "feat", title: reply.title } },
        { say: reply.text },
      ];
    },
  };

  const runner = createRunner(store, script, {
    pace,
    onEffect: (name, arg) => {
      if (name === "approve") effects.approve(arg as number);
      else if (name === "back") effects.back(arg as number, "sent back from the chat");
      else if (name === "file") effects.file(arg as Task);
      else if (name === "run") effects.run(arg as boolean);
    },
  });

  let pinged = false;
  /** Orders the reader settled outside the chat; a question about one of them is withdrawn as soon as it opens. */
  const done = new Set<number>();
  const ping = () => {
    if (pinged) return;
    const o = waitingOnYou(getSim())[0];
    if (!o) return;
    pinged = true;
    const c = changeFor(o.task);
    void runner.push([
      {
        tool: {
          id: "t",
          title: `Ran ${o.task.repo} tests`,
          kind: "execute",
          ms: 1200,
          output: "41 passed · 0 failed · 9.8s",
        },
      },
      { say: `**#${o.n}** is ready: ${o.task.title.toLowerCase()}.` },
      { tool: { id: "d", title: c.path, kind: "edit", ms: 200, diff: { path: c.path, old: c.old, next: c.next } } },
      {
        ask: {
          title: `Merge #${o.n}?`,
          detail: `${o.task.repo} · tests pass · built by smith-a`,
          options: [
            { id: "merge", label: "Merge", intent: "allow" },
            { id: "later", label: "Tonight", intent: "neutral" },
            { id: "back", label: "Send back", intent: "reject" },
          ],
        },
        then: {
          merge: [
            { effect: "approve", arg: o.n },
            { say: `Merged. scribe is writing the changelog line for \`${o.task.repo}\`.` },
          ],
          later: [{ say: "Okay. It stays in Review; I'll bring it up again tonight." }],
          back: [
            { effect: "back", arg: o.n },
            { say: `Sent back to build. Tell me what was wrong and I'll pass it on.` },
          ],
        },
      },
    ]);
    // the question's id, so it can be taken back if the reader settles the order in Review instead
    const unsubscribe = store.subscribe((state) => {
      const q = openQuestions(state).find((x) => x.title === `Merge #${o.n}?`);
      if (!q) return;
      unsubscribe();
      // settled in Review or the Control Room while the foreman was still running the tests: take it back at once
      if (done.has(o.n)) store.withdraw(q.id);
      else asked.set(o.n, q.id);
    });
  };

  return {
    store,
    runner,
    ping,
    settled: (n) => {
      done.add(n);
      const id = asked.get(n);
      if (id) store.withdraw(id);
      asked.delete(n);
    },
  };
}

/** The stage names, for prose. */
export const stageName = (id: string) => STAGES.find((s) => s.id === id)?.label ?? id;
