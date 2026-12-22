# Critters: where they stand

How to use them is in [Components and patterns › Critters](./components.md#critters) and in `llms.txt`. This page
records why they are built the way they are, what is known to be weak, and what comes next.

![64 critters at 48 px, each seeded from its name and dealt a soft identity tint: bots, pods, beasts, sprouts, crawlers, people and carts, each in the pose of its status, with the status lamp on its chest](./assets/critters.png)

![Every built-in pose at 48 px while running, on a bot, a beast, a sprout, a person and a cart, each with its corner mark](./assets/critter-poses.png)

## What shipped

- `critter({ name, status, pose })` and the `Critter` shells (React, Svelte): a worker drawn from its name, with no
  model involved. It renders in under a millisecond, and the same name always draws the same critter.
- The default kit `CRITTER_KIT`:
  - 7 body plans: bot, pod, beast, crawler and sprout for agents, operator for people, cart for runners.
  - 121 parts in 10 slots: body, head, eyes, mouth, topper, arms, legs, gear, livery and quirk.
  - 13 props and 18 corner marks.
  - 19 poses, and aliases for every chat tool kind.
- Customisation in five levels: props; pinned `traits` or `seed`; poses as data; parts, props and marks as draw
  functions (`extendCritterKit`); and your own `genome`. `lintCritterKit(kit)` checks a kit in an app's own test.
- `chatActivity(state)`: a chat's current `{ status, pose, detail }`, ready for a critter.
- `agentCard({ figure })`: a slot in place of the identity plate. Pass it `critter({ name, status, frame: "plate" })`.
- Docs panels CN-09 (crew, sizes, contact sheet, custom kits) and CN-10 (the pose workbench), in both shells.

## How the request met the contract

The brief asked for animated critters whose states are not predefined. Two `AGENTS.md` rules shaped how:

- **Rule 2, one status vocabulary.** A pose is an open word, but it owns only shape: joints, eyes, mouth, held props
  and the corner mark. Colour, the lamp's glyph, a face override and permission to move all come from `status`. An
  unknown pose word falls back to the status's own pose, the way an unknown tool kind gets no icon.
- **Rule 5, motion means compute.** Loops play only while `running`, through one gate (`ResolvedCritterPose.active`)
  that a custom pose or part cannot get round. A change of pose or status glides in 200 ms. Every pose reads with
  motion off, through its mark, posture and props. The prototype's idle bob, blink and LED pulse were dropped for
  this reason.

Colour comes from tokens only. The status lamp is the only thing a status colours, so signal orange shows only on a
running critter. Identity colour came later (see below) and is kept apart from it: soft tints that never read as a
status, and overrides that must be tokens.

## Colour

The first round drew every critter in ink on the surface, with the lamp as its only colour. Feedback asked for more
colour control, in the theme and per critter. What answers it:

- **Theme tokens.** `--color-critter-line`, `-face`, `-shade`, `-detail` and `-eye`, so a theme can restyle critters
  apart from its panels, and `--color-critter-1` to `-6`, six identity tints per theme. `tests/tokens.test.ts` checks
  that the critter line (4.5:1) and detail (3:1) read on the face and every tint, and that a tint is less coloured
  than every status tone.
- **Dark critters are lit bodies in dark line.** The first dark palette took the theme's own roles: cream line on
  near-black bodies. It read as a photographic negative. In light, roles follow ink and surface; in dark they are
  their own values: mid-tone bodies (`#a9a79f`, tints around 65% lightness) drawn in the theme's hairline colour
  (`--bl-line`), one shade off the page, so a part drawn as line alone, such as an antenna or a wheel, still shows.
- **A seeded `tint` trait.** Dealt by name from `kit.tints` with the same stable pick as parts, so adding it moved no
  existing trait. `plain` has weight 0, so it is dealt only when pinned.
- **`paint` at generation.** The `paint` prop, and a kit's own `paint`, override any role. Values must be colour tokens
  or `currentColor` (rule 1). `lintCritterKit` checks a kit's tints and paint.
- **What stays untinted.** Eyes have their own role and never tint. Held props and the corner tag keep the untinted
  face so they read against any body.
- **The pose sheet above predates tints**; the crowd shows them. The docs page (CN-09) has a colour strip.

## Decisions made along the way

- **The agent card's critter is a `figure` slot, not a `critter` prop.** With a `critter` prop, every installed
  agent card would have pulled in the whole catalogue.
- **`chatSummary` moved to `src/core/chat/chat-summary.ts`**, so that `chatActivity` does not pull in the chat frame.
  `chat.ts` still exports it.
- **Pose tuning by eye:**
  - Resting eyes are open, not half-closed: half-lids made idle crowds look sullen.
  - Hair and ears are `fixed` toppers, so they stay on the head when a pose tilts it.
  - The bust crop starts 8.5 units above the crown, so tall toppers are not clipped.
  - Five arm presets were redrawn so that held pages stop covering the status lamp.
- **One seeded phase per critter.** All of a pose's loops share it, so `beat` can put two loops in step or in
  alternation (the legs in `ship`).
- **Lookups use `Object.hasOwn`.** An agent's free-text tool kind such as `constructor` cannot resolve to a built-in
  object member.

## Known weaknesses

1. **The chest panel is the biggest source of sameness.** It is the same square with a lamp on every critter, and
   takes about 9 of 48 px at `lg`.
2. **People read slightly robotic at `lg`.** The lamp panel and the sleeves do it, and the `curls` topper is lumpy.
3. **Some parts barely show.** Pods' short legs are mostly hidden. The cart's crane hangs at idle like a chain. Beasts'
   stub arms leave their poses to the mark.
4. **Lamp cover.** The folded arms in `wait` can still cover up to 40% of the lamp on some builds.
5. **Cropped hands.** Raised hands in `ask`, `cheer` and `fetch` are cut off by the bust crop at `sm` and `md`.
6. **Slow tests.** `tests/critter.test.ts` takes about 18 s, most of it in the never-NaN sweep. That is the slowest
   file in the suite.
7. **Not seen everywhere yet.** Tested in Chromium only. WebKit and Firefox have not been checked by eye.

## Open questions

1. **Status reactions.** A hop on `done` or a jolt on `failed` would need a DOM controller (`attachCritter`), so the
   shells would no longer be one line.
2. **More colour while running.** Should visors or eye wells take the signal colour, as the identity plate does?
3. **A default critter.** Should `AgentCard` draw a critter by default? That changes markup, so it would need an
   upgrade note.
4. **Catalogue policy.** The proposal: parts may be redrawn freely; adding parts reshuffles about 1/n of a slot;
   renaming or removing one is an upgrade note. Apps that must never change store `critterTraits(name)`.

## Next

- **Phase 2:**
  - A critter beside the lamp in the chat header, driven by `chatActivity`.
  - The example app adopts critters in its crew lists.
  - Answers to the open questions above.
- **Phase 3:** `isoCritter`, a flat figure facing the reader that walks the factory floor with the `travel` contract,
  and a `crew` prop on `FactoryFloor`.
