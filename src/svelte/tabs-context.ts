import { getContext, setContext } from "svelte";

export interface TabsContext {
  baseId: string;
  /** The tab that is shown and holds the tab stop: the selection if it is usable, otherwise the first enabled tab. */
  readonly current: string | undefined;
  select: (id: string) => void;
  /**
   * A tab announces itself (its id, and whether it is disabled) so the list can keep one enabled tab reachable. Both
   * are read when needed: a tab that Svelte keeps and hands another id stays in its place in the list.
   */
  register: (id: () => string, disabled: () => boolean) => () => void;
}
const KEY = Symbol("kitbash-tabs");
export const setTabs = (ctx: TabsContext) => setContext(KEY, ctx);
export const getTabs = () => getContext<TabsContext>(KEY);
