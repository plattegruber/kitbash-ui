// The critter panels of the Content section (CN-09, CN-10): the crew, the sizes, a contact sheet, two kits of one's
// own, and the pose workbench. Same samples and copy as src/docs-svelte/CritterCrew.svelte and CritterPoses.svelte.
import { memo, useId, useState } from "react";
import {
  CODE_INLINE_CLASS,
  CRITTER_KIT,
  CRITTER_PX,
  cn,
  inputGroupControlClass,
  type CritterKind,
  type CritterSize,
  type Status,
} from "@/core";
import {
  Button,
  CodeBlock,
  Critter,
  Field,
  Icon,
  InputGroup,
  KeyValues,
  Segmented,
  Select,
  StatusLamp,
  Switch,
} from "@/react";
import KITS_SOURCE from "./critter-kits.ts?raw";
import {
  CRITTER_BENCH,
  CRITTER_CREW,
  CRITTER_KIND_OPTIONS,
  CRITTER_KIT_OPTIONS,
  CRITTER_NAMES,
  CRITTER_PAINTED,
  CRITTER_PARTY,
  CRITTER_STATUS_OPTIONS,
  CRITTER_TEAM,
  CRITTER_TEXT,
  CRITTER_TINT_NAME,
  PARTY_KIT,
  TEAM_KIT,
  critterBenchKit,
  critterPoseGroups,
  critterPoseLabel,
  critterReadout,
  critterStrip,
  nextCritterName,
} from "./kit-samples";
import { Caption } from "./parts";

const SIZES: CritterSize[] = ["sm", "md", "lg", "xl"];

/**
 * CN-09: the crew beside their names, one critter at every size, a contact sheet, colour, and two kits of one's own.
 * Memoised, as is the workbench: the page re-renders on every tick of its simulation, and these never change with it.
 */
export const CritterCrewDemo = memo(function CritterCrewDemo() {
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-x-8 gap-y-5 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="flex min-w-0 flex-col gap-2">
          <Caption>Crew · md, beside a name and a lamp</Caption>
          <ul className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {CRITTER_CREW.map((c) => (
              <li key={c.name} className="flex min-w-0 items-center gap-2.5">
                <Critter name={c.name} kind={c.kind} status={c.status} pose={c.pose} />
                <div className="min-w-0 flex-1">
                  <div className="num truncate text-xs font-medium text-ink">{c.name}</div>
                  <div className="label truncate text-ink-3">
                    {c.role}
                    {c.pose && ` · ${c.pose}`}
                  </div>
                </div>
                <StatusLamp status={c.status} />
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-2">
          <Caption>sm · md · lg · xl</Caption>
          <div className="flex items-end gap-4">
            {SIZES.map((size) => (
              <div key={size} className="flex flex-col items-center gap-1.5">
                <Critter name="planner-01" size={size} />
                <span className="num text-[11px] text-ink-3">{CRITTER_PX[size]}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="max-w-3xl text-sm leading-6 text-ink-2">{CRITTER_TEXT.crew}</p>

      <div className="flex flex-col gap-2 border-t border-line pt-4">
        <Caption>Contact sheet · {CRITTER_NAMES.length} names at lg, idle</Caption>
        <ul className="grid grid-cols-4 gap-x-2 gap-y-3 sm:grid-cols-6 md:grid-cols-8 xl:grid-cols-12">
          {CRITTER_NAMES.map((name) => (
            <li key={name} className="flex min-w-0 flex-col items-center gap-1">
              <Critter name={name} size="lg" />
              <span className="num w-full truncate text-center text-[11px] text-ink-2">{name}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-2 border-t border-line pt-4">
        <Caption>Colour · every tint, then paint over it</Caption>
        <ul className="flex flex-wrap items-end gap-x-3 gap-y-3">
          {(CRITTER_KIT.tints ?? []).map((t) => (
            <li key={t.id} className="flex w-18 flex-col items-center gap-1">
              <Critter name={CRITTER_TINT_NAME} traits={{ tint: t.id }} size="lg" />
              <span className="num w-full truncate text-center text-[11px] text-ink-2">{t.id}</span>
            </li>
          ))}
          {CRITTER_PAINTED.map((c) => (
            <li key={c.caption} className={cn("flex w-18 flex-col items-center gap-1", c.inText && "text-series-3")}>
              <Critter name={c.name} paint={c.paint} size="lg" />
              <span className="num w-full truncate text-center text-[11px] text-ink-2">{c.caption}</span>
            </li>
          ))}
        </ul>
        <p className="max-w-3xl text-sm leading-6 text-ink-2">{CRITTER_TEXT.colour}</p>
      </div>

      <div className="grid gap-x-6 gap-y-4 border-t border-line pt-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-2">
          <Caption>Your own kit · PARTY_KIT</Caption>
          <ul className="flex flex-wrap gap-x-4 gap-y-3">
            {CRITTER_PARTY.map((c) => (
              <li key={c.name} className="flex flex-col items-center gap-1">
                <Critter
                  name={c.name}
                  status={c.status}
                  pose={c.pose}
                  kit={PARTY_KIT}
                  traits={{ topper: "party-hat" }}
                  size="lg"
                />
                <span className="num text-[11px] text-ink-2">{c.pose ?? c.status}</span>
              </li>
            ))}
          </ul>
          <Caption>Your own generator · TEAM_KIT</Caption>
          <ul className="flex flex-wrap gap-x-2 gap-y-3">
            {CRITTER_TEAM.map((name) => (
              <li key={name} className="flex w-18 flex-col items-center gap-1">
                <Critter name={name} kit={TEAM_KIT} size="lg" />
                <span className="num w-full truncate text-center text-[11px] text-ink-2">{name}</span>
              </li>
            ))}
          </ul>
          <p className="text-sm leading-6 text-ink-2">{CRITTER_TEXT.kit}</p>
        </div>
        <CodeBlock title="critters.ts" language="ts" code={KITS_SOURCE} copy className="min-w-0 [&_pre]:max-h-96" />
      </div>
    </div>
  );
});

/** CN-10: one critter at xl driven by every control, the facts of what it draws, and every pose at lg. */
export const CritterPosesDemo = memo(function CritterPosesDemo() {
  const id = useId();
  const [name, setName] = useState(CRITTER_BENCH.name);
  const [kind, setKind] = useState<CritterKind>("agent");
  const [status, setStatus] = useState<Status>(CRITTER_BENCH.status);
  const [pose, setPose] = useState(CRITTER_BENCH.pose);
  const [kitName, setKitName] = useState(CRITTER_BENCH.kit);
  const [still, setStill] = useState(false);
  const kit = critterBenchKit(kitName);
  const bench = { name, kind, status, pose, kit: kitName, still };
  const out = critterReadout(bench);
  const shown = { name, kind, status, pose, kit, still };

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-x-6 gap-y-5 lg:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex flex-col items-center gap-3">
          <div className="rounded-xs border border-line bg-sunk p-3">
            <Critter {...shown} size="xl" label={out.label} />
          </div>
          <div className="flex items-end gap-3">
            {(["lg", "md", "sm"] as const).map((size) => (
              <div key={size} className="flex flex-col items-center gap-1">
                <Critter {...shown} size={size} />
                <span className="num text-[11px] text-ink-3">{size}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <Field label="Name" hint="Type any name: it is drawn at once.">
            <InputGroup
              end={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Another name"
                  onClick={() => setName(nextCritterName(name))}
                >
                  <Icon name="refresh" />
                </Button>
              }
            >
              <input
                className={inputGroupControlClass({ class: "num" })}
                value={name}
                onChange={(e) => setName(e.target.value)}
                spellCheck={false}
              />
            </InputGroup>
          </Field>
          <div className="flex flex-col gap-1.5">
            <Caption>Status · colour and motion</Caption>
            {/* a phone is narrower than six cells: they scroll, with room for the focus ring */}
            <div className="relative -m-1 overflow-x-auto p-1">
              <Segmented
                size="sm"
                label="Status"
                name={`${id}-status`}
                options={CRITTER_STATUS_OPTIONS}
                value={status}
                onChange={(v) => setStatus(v as Status)}
              />
            </div>
          </div>
          <Field label="Pose" hint="A word the kit does not know (standup) takes the status's pose.">
            <Select value={pose} onChange={(e) => setPose(e.target.value)}>
              {critterPoseGroups(kit, pose).map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.words.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </Field>
          <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
            <div className="flex flex-col gap-1.5">
              <Caption>Kind</Caption>
              <Segmented
                size="sm"
                label="Kind"
                name={`${id}-kind`}
                options={CRITTER_KIND_OPTIONS}
                value={kind}
                onChange={(v) => setKind(v as CritterKind)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Caption>Kit</Caption>
              <Segmented
                size="sm"
                label="Kit"
                name={`${id}-kit`}
                options={CRITTER_KIT_OPTIONS}
                value={kitName}
                onChange={setKitName}
              />
            </div>
            <Switch checked={still} onChange={setStill} className="pb-1">
              <span className="label">Still</span>
            </Switch>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          <Caption>The pose · shape only</Caption>
          <KeyValues items={out.pose} />
          <Caption>Traits · store them to keep the look</Caption>
          <KeyValues layout="inline" items={out.traits} className="[&_dd]:text-xs" />
          <code className={cn(CODE_INLINE_CLASS, "mt-1 self-start break-words")}>{out.code}</code>
        </div>
      </div>

      <div className="flex flex-col gap-2 border-t border-line pt-4">
        <Caption>Every pose · lg, {status}</Caption>
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-7 xl:grid-cols-11">
          {critterStrip(kit).map((word) => (
            <li key={word} className="min-w-0">
              <button
                type="button"
                aria-pressed={pose === word}
                onClick={() => setPose(word)}
                className={cn(
                  "flex w-full cursor-default flex-col items-center gap-1 rounded-xs border px-1 pt-1.5 pb-1 outline-none",
                  "transition-colors duration-150 ease-snap hover:border-ink focus-visible:focus-ring",
                  pose === word ? "border-ink bg-sunk" : "border-line bg-surface",
                )}
              >
                <Critter {...shown} pose={word} size="lg" />
                <span className="w-full truncate text-center text-xs text-ink">{critterPoseLabel(kit, word)}</span>
                <span className="num w-full truncate text-center text-[11px] text-ink-3">{word}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="text-xs leading-5 text-ink-3">{CRITTER_TEXT.note}</p>
      </div>
    </div>
  );
});
