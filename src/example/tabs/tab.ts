// What every tab is given: the factory's state and a way to change it. Tabs keep only where the reader is
// (what is selected, which view is showing); everything else comes from here.
import type { ChatState, ToasterStore } from "@/core";
import type { Foreman } from "../foreman";
import type { FactoryState } from "../sim";
import type { Action } from "../state";

export const TABS = [
  { id: "control-room", label: "Control room" },
  { id: "chat", label: "Chat" },
  { id: "review", label: "Review" },
  { id: "projects", label: "Projects" },
  { id: "settings", label: "Settings" },
] as const;
export type TabId = (typeof TABS)[number]["id"];

/** Where a tab lives: the address to link to. `href("review", 418)` opens pull request 418. */
export const href = (tab: TabId, arg?: string | number) => `#${tab}${arg !== undefined ? `/${arg}` : ""}`;

export interface TabProps {
  sim: FactoryState;
  act: (a: Action) => void;
  /** Merge a pull request or send it back, with a toast; the foreman takes back any question it asked about it. */
  decide: (n: number, verdict: "pass" | "rework", note?: string) => void;
  /** What follows the tab in the address (`#review/418` gives "418"). */
  arg?: string;
  toaster: ToasterStore;
  foreman: Foreman;
  chat: ChatState;
}
