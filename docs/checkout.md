[← README](../README.md)

# Using Kitbash from a local checkout or git submodule

To follow Kitbash as it changes instead of copying it, point your app at a checkout (a sibling folder or a git
submodule). This is what it takes, and all of it; it was tried in a fresh Vite app for each shell (types, build, and
the page in Chromium), not inside Electron or Tauri, whose renderers are Vite apps like it. To stay on a release
rather than `main`, check out its tag in the checkout or submodule (`git checkout v1.0.0`).

```ts
// vite.config.ts (React; for Svelte use svelte() and dedupe ["svelte"])
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@kitbash": fileURLToPath(new URL("../kitbash-ui/src", import.meta.url)) },
    // Kitbash's files import react from the checkout's own node_modules: without this the page has two Reacts and
    // the first hook fails ("Cannot read properties of null (reading 'useSyncExternalStore')")
    dedupe: ["react", "react-dom"],
  },
});
```

```css
/* your app's CSS, once */
@import "@kitbash/styles/fonts.css";
@import "@kitbash/styles/kitbash.css";
```

```jsonc
// tsconfig.json
{
  "compilerOptions": {
    "paths": {
      "@kitbash/*": ["../kitbash-ui/src/*"],
      // only when your @types/react is not the checkout's version: one copy of React's types for both
      "react": ["./node_modules/@types/react"],
      "react/*": ["./node_modules/@types/react/*"],
      "react-dom": ["./node_modules/@types/react-dom"],
      "react-dom/*": ["./node_modules/@types/react-dom/*"],
    },
  },
}
```

Then `import { Panel } from "@kitbash/react"` (or `@kitbash/svelte`), and `@kitbash/core` for the rest. Run `npm ci` in
the checkout once: its files find their own packages (`clsx`, `react-aria-components`, the fonts) there. Tailwind
then scans the whole checkout, docs included, so the CSS is larger than with registry items.

`createTheme()` holds the page's light or dark theme: it sets `data-theme` on the root element (all that Kitbash's
styles read), follows the system until the reader chooses, and keeps the choice under `storageKey`. Read it with
`useTheme(theme)` in React and `themeState(theme).current` in Svelte:

```tsx
export const theme = createTheme({ storageKey: "works.theme" }); // once, outside any component

const { theme: drawn } = useTheme(theme);
<Switch checked={drawn === "dark"} onChange={(on) => theme.set(on ? "dark" : "light")}>
  Night
</Switch>;
```

Before you pull a newer Kitbash, read [CHANGELOG.md](../CHANGELOG.md): its upgrade notes list what can change an app
that already uses it.
