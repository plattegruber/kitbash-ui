[← README](../README.md)

# What is checked, and what is not

- **Checked by tests** (`npm test`): the pure logic (card moves and drop targets, table sorting, toasts, formatting,
  quantiles, the scene's draw order, rover banding, where tracked crates sit); every chart with empty, single-point
  and non-finite data; the DOM controllers (menu and board keyboard behaviour, drag cleanup); the colour tokens'
  contrast in both themes; the rule checker and registry generator themselves; and a small set of **mounted React
  and Svelte components** (a pending submit button, checkbox and switch inside a form, tabs with disabled and
  removed tabs, tooltip descriptions, element keys). Every code block in
  [Build your first factory](first-factory.md) is compared with the file it comes from, and those files are
  type-checked and mounted. For the chat: the state model and store; the ACP edge, against
  messages written out by hand and against the real SDK at both ends (`tests/acp-sdk.test.ts`); the schema form;
  the views and their DOM controllers; both shells mounted through a whole session; both shells mounted and wired as
  in [Chat over ACP](acp-chat.md) to an agent built with the real SDK, the reader acting through the page and the agent's side
  compared (`tests/shells-acp-sdk.test.tsx`); and the scripted agent of the docs, every message of which is put
  through the SDK's own validators.
- **Checked by a script** (`npm run rules`): no raw colours outside `kitbash.css`, no palette classes, no
  string-built class names, no blur or pills, no framework imports in the core, no barrel or alias imports in
  library files, no one-shot transition or animation longer than 700 ms (loops that show work are exempt).
- **Checked by compiling** (`npm run registry:consumer`): fifteen registry items are resolved through their
  `registryDependencies` into an empty folder and type-checked there, so a missing dependency fails the build.
  This does not run the shadcn CLI itself; the next check does.
- **Checked by installing** (`npm run install:smoke`): three fresh apps are made with their own scaffolders from
  npm (Vite + React, Next.js with the app router, SvelteKit), with Tailwind v4 and the stylesheet as the README says;
  a button, a chart, the board, the chat, the factory floor, a scene with a station, a belt and a hall, and a critter
  are installed into each with the shadcn CLI from this repository's registry, served locally. Each app is type-checked
  and built by its own scripts and served. Next and SvelteKit must send every drawing in the server's HTML, the same on
  every request; in Next, a critter, a chart and a display-only factory floor are rendered by the page itself, a server
  component. In Chromium, built and in development: no console error or warning (React's hydration mismatches
  among them), no failed request, nothing the server drew thrown away on hydration, the primary button in signal
  orange and the Plex typefaces in use, the loops of running work playing, and a crate gliding when its item moves on (its glides are held and stepped
  through, so a slow machine's frame rate does not decide it).
  Svelte reports no hydration mismatch of an attribute or of text, so for Svelte only a page it had to draw again
  would show.
- **Checked in a browser** (`npm run a11y`): axe-core, WCAG 2.1 A and AA plus best practices, on the docs pages and every tab of the example app (each Control Room view, a
  question open and answered in its chat, its dialogs and a form showing a mistake), in both themes, with the menu, dialog, both sheets and a toast open, and the chat in four states (a form with its
  mistakes shown, a permission waiting, the Mode menu open, the session ended). Contrast is judged twice (as drawn,
  and with decorative pseudo-elements removed so more text can be measured) and failures from either pass count.
  About a sixth of text nodes still cannot be judged automatically.
- **Checked end to end** (`npm run e2e`): the Chat section of both docs pages in Chromium, driven by keys, clicks,
  double clicks, taps and the wheel against the scripted agent, with what the agent received compared exactly. The
  session plays to its end; a permission is answered with the keyboard alone; a real double click on Allow answers
  once, a press on the next question in the moment after is dropped, and a double click on Stop does not send a draft;
  a form sent empty shows its mistake, sends nothing and moves focus, and the corrected form arrives as filled in; a
  page question opens its page and waits for the agent; Stop with a permission open cancels it; a question the agent
  takes back ends as withdrawn; Enter sends and Shift+Enter adds a line, and on an emulated 390 px touch screen Enter
  adds a line and the button sends; the transcript follows its end, lets go when the reader scrolls up and comes back
  with Latest; after the last answer the agent's next words are in view, also on that touch screen, where the buttons
  that answer (a form's and a permission's), Show, Latest, Send and Stop are at least 44 px tall; a form whose keys
  are `parentNode`, `setAttribute`, `remove`, `querySelectorAll` and `""` is filled and sent; long unbroken labels do
  not make a 390 px page scroll sideways; there is never more than one primary button in the chat; the console stays
  clean; and in a session of 1,200 rows Svelte's script time for one streamed piece stays within four times React's.
  On both docs pages it also checks selection in drawings (`scripts/e2e-select.mjs`): a task graph and a factory floor
  are each one stop for Tab, on the selected thing; the arrow keys, Home and End move inside and Enter selects, with
  the focus ring shown; focus stays in the floor while the simulation moves its crates (watched every 20 ms, on the
  docs floor and for 30 s on the example's Control Room, where a crate is hidden for a moment as it passes the arm:
  never on the page, never off a crate that is still there); and a crate's press area is at least 24 px wide where
  nothing is drawn before it.
- **Checked in Firefox and WebKit** (`npm run browsers`): the built site, served as it ships, in Playwright's Firefox
  and WebKit (Safari's engine, on Linux): both docs pages, the example app's five tabs and an inspect route, and
  live.html on its recording, each in light and dark. On every visit: no page error and no console error or warning;
  every scene and chart drew, with no `NaN` in any attribute; where something is running, the iso kit's loops play and
  a rover on its route and a belt's crate move within a second; the selectable factory floor (on both docs pages and
  on the Control Room's line) takes Tab from the control before it, and the arrow keys, Home and End move focus between
  its stations and crates without leaving it; and on the docs pages the chat sends a message to the scripted agent and
  shows its reply. Each page once more with reduced motion: nothing loops. A full-page screenshot of each visit is
  kept in `tests/browsers/output/` (an artifact on CI when the job fails); they are looked at, not compared with
  baselines.
- **Checked by screenshots** (`npm run visual`): a fixed catalogue of what the core draws
  (`tests/visual/catalogue.ts`), photographed in Chromium and compared with committed baselines
  (`tests/visual/baselines/`): every station variant in every status, reversed, the belts (straight, lifted, turning
  corners), the arm, rack, mast, halls, tank, tower, crane, carts and drones, agents, zones, pipes, labels and a group,
  at units 32 and 16; a yard where parts sort over and under each other; FactoryFloor as a line and as a U with tracked
  items; the charts; and the critters. Light and dark, and anything that moves at two moments of its cycle. The Svelte
  shell draws part of it against the same baselines, so the two shells must agree to the pixel. Motion is frozen at
  fixed moments, type comes only from the repository's own fonts, and Chromium is the build Playwright pins, so a
  run draws the same pixels every time; the comparison allows a few pixels of antialiasing and nothing else. A shot
  that differs is written to `tests/visual/output/` as expected, actual and difference (an artifact on CI), with the
  React shell's drawing of it in `actual/`, ready to copy into the baselines. The baselines are Linux Chromium's: on
  macOS or Windows text and edges differ, and a Playwright that moves to another Chromium needs them made again.
- **Not checked**: the chat has never been run against a real agent process or inside Tauri (see
  [Chat over ACP](acp-chat.md)); nobody has used this with a screen reader yet; touch dragging has only been run in an emulated
  phone; native drag-and-drop is exercised by hand in Chromium, not in CI; nothing has been run in Safari itself (on
  macOS or iOS), in a released Firefox (only Playwright's build), or on Windows. Firefox and WebKit are checked for
  errors, drawing (each scene and chart has a size, marks and no `NaN`; not what it looks like), motion, the floor's keys
  and the chat, not pixel by pixel, and the accessibility audit, the chat end to end and the screenshots run in Chromium
  alone. In Playwright's Firefox (162) the CSS textures `tx-hatch`, `tx-hatch-dense` and `tx-cross` paint a stripe or
  two instead of a repeating pattern, and `tx-belt` breaks into dashes wherever it is taller than a few pixels (a pending
  `Button`; a `Meter`'s thin belt looks right): a `repeating-linear-gradient` whose stop colour is a `color-mix()` stops
  repeating there. The scenes' and charts' textures are SVG patterns and draw as in Chromium.
