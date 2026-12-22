// Samples for the lists a reader edits in place, shared by the React and Svelte docs pages.
import type { TagCheck } from "@/core";

export const REPOS = ["web", "api", "ledger", "homelab", "recipe-box", "dotfiles"];
export const REPOS_DEFAULT = ["web", "ledger"];
/** Refuses what is not a repository, in a sentence that says what to do. */
export const checkRepo: TagCheck = (value) =>
  REPOS.includes(value) ? null : `No repository called ${value}. Correct it, or clear it.`;

export const LIST_TEXT = {
  repos: {
    label: "Repositories",
    hint: "Enter or a comma adds one. A name that does not exist stays here to correct.",
  },
  hour: { title: "This hour", empty: "Nothing left this hour." },
  row: { caption: "Input and Select · width auto", from: "From", to: "Every", unit: "At" },
  texture: {
    caption: "Text on a texture",
    title: "Movement",
    detail: "Provisional until the calendar syncs",
    time: "14:00",
  },
  code: { caption: "Code actions · one button per shell block", run: "Run" },
};
export const HOUR_UNITS = ["weekday", "day", "week"];
export const HOUR_PLACES = ["desk", "phone"];

export interface HourItem {
  id: string;
  title: string;
  href?: string;
  detail: string;
  value: string;
  done?: boolean;
}
export const HOUR_ITEMS: HourItem[] = [
  {
    id: "418",
    title: "Review the watering change",
    href: "#forms",
    detail: "garden-pi · waiting on you",
    value: "25m",
  },
  { id: "419", title: "Answer the ledger question", href: "#forms", detail: "One option splits the cent", value: "5m" },
  { id: "420", title: "Read last night's sweep", detail: "janitor · 3 findings", value: "10m", done: true },
];

export const CODE_ACTION_REPLY = `The lockfile is stale. Refresh it, then test:

\`\`\`sh
npm install
npm test
\`\`\`

This is what changed:

\`\`\`json
{ "vite": "^7.0.0" }
\`\`\`
`;
