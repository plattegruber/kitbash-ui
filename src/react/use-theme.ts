"use client";

import { useSyncExternalStore } from "react";
import type { Theme, ThemeState } from "../core/ui/theme";

/**
 * The page's theme, for rendering: `const { theme: drawn, choice } = useTheme(theme)`, where `theme` is the one
 * `createTheme()` made for the page. Change it with `theme.set(…)` or `theme.toggle()`; every component that reads
 * it renders again.
 */
export function useTheme(theme: Theme): ThemeState {
  return useSyncExternalStore(theme.subscribe, theme.get, theme.get);
}
