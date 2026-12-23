/** What the reader chose: one of the two themes, or whatever the system uses. */
export type ThemeChoice = "light" | "dark" | "system";
/** The theme drawn. */
export type ThemeName = "light" | "dark";

export interface ThemeState {
  /** What the reader chose. */
  choice: ThemeChoice;
  /** What is drawn: the choice, or the system's theme when the choice is `system`. */
  theme: ThemeName;
}

export interface ThemeOptions {
  /** The choice before the reader makes one, and when nothing was kept. Default `system`. */
  initial?: ThemeChoice;
  /** Keep the reader's choice in `localStorage` under this key, and start from it. Leave out to keep nothing. */
  storageKey?: string;
  /**
   * The element that carries `data-theme`. Default the document's root element. Another element (a panel in the other
   * theme) themes everything inside it, charts and scenes included: give it a ground (`bg-paper`). See docs/theming.md
   * for what keys on a dark ancestor.
   */
  root?: HTMLElement;
}

/** A theme for a page: an object with `get` and `subscribe`, like the chat stores. */
export interface Theme {
  /** The choice and the theme drawn. The same object until one of them changes. */
  get: () => ThemeState;
  /** Called after each change, with the new state. Returns the function that stops it. */
  subscribe: (listener: (state: ThemeState) => void) => () => void;
  /** Choose: a theme, or `system` to follow the system again. */
  set: (choice: ThemeChoice) => void;
  /** Choose the theme that is not drawn now. */
  toggle: () => void;
  /** Stop following the system. The attribute stays as it is. */
  destroy: () => void;
}

const CHOICES: readonly ThemeChoice[] = ["light", "dark", "system"];
const isChoice = (value: unknown): value is ThemeChoice => CHOICES.includes(value as ThemeChoice);

function stored(key: string | undefined): ThemeChoice | undefined {
  if (!key || typeof localStorage === "undefined") return undefined;
  try {
    const value = localStorage.getItem(key);
    return isChoice(value) ? value : undefined;
  } catch {
    // storage refused (a sandboxed frame, a privacy setting): nothing was kept
    return undefined;
  }
}

function keep(key: string | undefined, choice: ThemeChoice): void {
  if (!key || typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(key, choice);
  } catch {
    // not kept; the page still changes
  }
}

/**
 * The theme of a page: sets `data-theme` on the root element (which is all Kitbash's styles read), follows the
 * system while the choice is `system`, and keeps the reader's choice between visits when given a `storageKey`.
 * Make one per page, outside any component: `export const theme = createTheme({ storageKey: "my-app.theme" })`;
 * render with `useTheme(theme)` (React) or `themeState(theme)` (Svelte). Without a document (server rendering) it
 * draws `light` (or the `initial` theme) and touches nothing.
 *
 * A page drawn dark before its script runs needs the attribute in its HTML; the store then takes over.
 */
export function createTheme(options: ThemeOptions = {}): Theme {
  const initial = isChoice(options.initial) ? options.initial : "system";
  const media =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : undefined;
  const root = options.root ?? (typeof document !== "undefined" ? document.documentElement : undefined);
  const resolve = (choice: ThemeChoice): ThemeName =>
    choice === "system" ? (media?.matches ? "dark" : "light") : choice;

  const choice = stored(options.storageKey) ?? initial;
  let state: ThemeState = { choice, theme: resolve(choice) };
  let listeners: ((state: ThemeState) => void)[] = [];
  const draw = () => {
    if (root && root.dataset.theme !== state.theme) root.dataset.theme = state.theme;
  };
  const change = (next: ThemeChoice) => {
    const theme = resolve(next);
    if (next === state.choice && theme === state.theme) return;
    state = { choice: next, theme };
    draw();
    for (const listener of listeners) listener(state);
  };
  // the system changed its mind: only a reader who follows it sees that
  const onSystem = () => {
    if (state.choice === "system") change("system");
  };
  media?.addEventListener("change", onSystem);
  draw();

  // methods that do not need `this`, so `onClick={theme.toggle}` works
  const set = (next: ThemeChoice) => {
    if (!isChoice(next)) return;
    keep(options.storageKey, next);
    change(next);
  };
  return {
    get: () => state,
    subscribe: (listener) => {
      listeners = [...listeners, listener];
      return () => {
        listeners = listeners.filter((other) => other !== listener);
      };
    },
    set,
    toggle: () => set(state.theme === "dark" ? "light" : "dark"),
    destroy: () => {
      media?.removeEventListener("change", onSystem);
      listeners = [];
    },
  };
}
