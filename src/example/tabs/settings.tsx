// Settings: how the factory runs. The tier, the policies and the budget change the simulation at once; the
// notification form is drawn from a JSON Schema, as an agent's question would be, and Save is the view's one
// primary action. Stopping everything or starting over asks first.
import { useState, type FormEvent } from "react";
import { firstInvalid, inputGroupControlClass, readSchemaForm, schemaFields } from "@/core";
import {
  Button,
  Callout,
  Choice,
  Dialog,
  Field,
  Fieldset,
  InputGroup,
  KeyValues,
  LoadMatrix,
  Markdown,
  Meter,
  Panel,
  SchemaForm,
} from "@/react";
import { TIERS, type Policies, type Tier } from "../sim";
import { ACTIVITY, HOURS, money } from "../state";
import type { TabProps } from "./tab";

const POLICIES: { key: keyof Policies; title: string; detail: string }[] = [
  {
    key: "deps",
    title: "Dependency bumps merge on their own",
    detail: "When every test passes. You still see them under Shipped.",
  },
  {
    key: "docs",
    title: "Docs changes merge on their own",
    detail: "Changelogs, READMEs and notes, when the links check out.",
  },
  { key: "night", title: "Night shift", detail: "The janitor sweeps dependencies at 02:00 on the cheap tier." },
];

const NOTIFY = schemaFields({
  type: "object",
  required: ["channel"],
  properties: {
    channel: {
      type: "string",
      title: "Where to ping you",
      enum: ["phone", "email", "chat"],
      enumNames: ["Phone", "Email", "Only in the chat"],
      default: "phone",
    },
    events: {
      type: "array",
      title: "Ping me when",
      items: {
        type: "string",
        enum: ["review", "failed", "budget", "shipped"],
        enumNames: ["A pull request waits on me", "A test fails twice", "The budget is nearly used", "Something ships"],
      },
      default: ["review", "budget"],
    },
    quiet: {
      type: "string",
      title: "Quiet hours",
      description: "Nothing pings you in these hours. 21:00–07:30, say.",
      default: "21:00–07:30",
    },
    digest: { type: "boolean", title: "A morning digest of what shipped overnight", default: true },
  },
});

/** How a tier compares with Frugal, the cheapest: its pace and its cost per working minute. */
const compared = (t: Tier) =>
  t === "frugal"
    ? "slowest and cheapest"
    : `${(TIERS[t].speed / TIERS.frugal.speed).toFixed(1)}× the pace, ${(TIERS[t].rate / TIERS.frugal.rate).toFixed(1)}× the cost`;

/** What one agent costs for a minute of work on a tier, and an hour of the whole line (four slots) at that rate. */
const perMinute = (t: Tier) =>
  `$${TIERS[t].rate.toFixed(4)} an agent-minute · $${(TIERS[t].rate * 240).toFixed(2)} a busy hour`;

export function Settings({ sim, act, toaster }: TabProps) {
  const [cap, setCap] = useState(String(sim.budget));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState<"stop" | "reset">();
  const capValue = Number(cap);
  const capBad = !Number.isFinite(capValue) || capValue < 1 || capValue > 200;

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = readSchemaForm(event.currentTarget, NOTIFY);
    setErrors(result.errors);
    if (!result.valid) {
      firstInvalid(event.currentTarget, NOTIFY, result.errors)?.focus();
      return;
    }
    const events = (result.values.events as string[] | undefined)?.length ?? 0;
    toaster.push({
      title: "Notifications saved",
      detail: `${String(result.values.channel)} · ${events} kind${events === 1 ? "" : "s"} of ping`,
      status: "done",
    });
  };

  const tier = (
    <Panel level={3} code="S-01" title="Model tier">
      <Fieldset
        label="How hard the agents think"
        hint="Changes the speed of the line and what each minute costs, from the next step on."
      >
        <div className="grid gap-2 sm:grid-cols-3">
          {(Object.keys(TIERS) as Tier[]).map((t) => (
            <Choice
              key={t}
              name="tier"
              value={t}
              title={TIERS[t].label}
              description={`${TIERS[t].detail} · ${compared(t)} · ${perMinute(t)}`}
              checked={sim.tier === t}
              onChange={() => act({ type: "tier", tier: t })}
            />
          ))}
        </div>
      </Fieldset>
    </Panel>
  );
  const policies = (
    <Panel level={3} code="S-02" title="Policies">
      <Fieldset label="What runs without you" hint="Each takes effect at the next step of the line.">
        {POLICIES.map((p) => (
          <Choice
            key={p.key}
            type="checkbox"
            name={p.key}
            title={p.title}
            description={p.detail}
            checked={sim.policies[p.key]}
            onChange={(e) => act({ type: "policy", key: p.key, on: e.target.checked })}
          />
        ))}
      </Fieldset>
    </Panel>
  );
  const hours = (
    <Panel level={3} code="S-03" title="When each agent works, by hour">
      <LoadMatrix
        label="How busy each agent is in each hour of the day: the janitor works nights, the builders evenings"
        rowHeading="Agent"
        // a busy hour is not a bottleneck here: no cell takes the signal colour
        saturation={2}
        columns={HOURS}
        rows={ACTIVITY}
      />
    </Panel>
  );
  const budget = (
    <Panel level={3} code="S-04" title="Budget">
      <div className="flex flex-col gap-4">
        <Meter
          label="Spent today"
          value={Math.min(1, sim.spend / sim.budget)}
          valueLabel={`${money(sim.spend)} of $${sim.budget}`}
          tone={sim.spend / sim.budget > 0.85 ? "warn" : "info"}
        />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (capBad) return;
            act({ type: "budget", by: capValue - sim.budget });
            toaster.push({ title: `Daily cap set to $${capValue}`, status: "done" });
          }}
        >
          <Field
            label="Daily cap"
            hint="The line stops when it is reached; work in progress is kept."
            error={capBad ? "Between $1 and $200." : undefined}
          >
            <InputGroup
              start="$"
              invalid={capBad}
              end={
                // sm and ghost: it sits inside the field's frame, beside the value
                <Button type="submit" size="sm" variant="ghost">
                  Set cap
                </Button>
              }
            >
              <input
                inputMode="decimal"
                // a number: the tabular face, as every figure in Kitbash
                className={inputGroupControlClass({ class: "num" })}
                value={cap}
                onChange={(e) => setCap(e.target.value)}
                aria-invalid={capBad || undefined}
              />
            </InputGroup>
          </Field>
        </form>
        <KeyValues
          items={[
            { label: "Tier", value: TIERS[sim.tier].label },
            { label: "This month", value: money(sim.spendByDay.reduce((a, b) => a + b, 0)), numeric: true },
          ]}
        />
      </div>
    </Panel>
  );
  const notify = (
    <Panel level={3} code="S-05" title="Notifications">
      <form noValidate onSubmit={save} aria-label="Notifications" className="flex flex-col gap-4">
        <SchemaForm fields={NOTIFY} errors={errors} />
        <div>
          <Button type="submit" variant="primary">
            Save notifications
          </Button>
        </div>
      </form>
    </Panel>
  );
  const stop = (
    <Panel level={3} code="S-06" title="Stop or start over">
      <div className="flex flex-col gap-3">
        <Callout
          live={false}
          title="Nothing is lost"
          detail="Stopping keeps work in progress on its branch; flip Run to start again. Resetting puts the factory back to this morning."
        />
        <div className="flex flex-wrap gap-3">
          <Button variant="danger" onClick={() => setConfirm("stop")}>
            Stop every agent
          </Button>
          <Button variant="ghost" onClick={() => setConfirm("reset")}>
            Reset the simulation
          </Button>
        </div>
      </div>
    </Panel>
  );

  return (
    // one column on a phone, in the order a reader goes through them; from 1280px two: what it costs on the left,
    // how it behaves on the right
    <div className="grid items-start gap-3 p-3 xl:grid-cols-2">
      <h2 className="sr-only">Settings</h2>
      <div className="flex min-w-0 flex-col gap-3">
        {tier}
        {budget}
        {hours}
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        {policies}
        {notify}
        {stop}
      </div>

      <Dialog
        open={confirm !== undefined}
        onClose={() => setConfirm(undefined)}
        title={confirm === "stop" ? "Stop every agent?" : "Reset the simulation?"}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(undefined)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (confirm === "stop") {
                  act({ type: "run", on: false });
                  toaster.push({
                    title: "Every agent stopped",
                    detail: "Work in progress is kept on its branch.",
                    status: "failed",
                  });
                } else {
                  act({ type: "reset" });
                  setCap("20");
                  toaster.push({ title: "Back to this morning", status: "idle" });
                }
                setConfirm(undefined);
              }}
            >
              {confirm === "stop" ? "Stop them" : "Reset"}
            </Button>
          </>
        }
      >
        <Markdown
          text={
            confirm === "stop"
              ? "Each agent finishes the tool call it is in and stands by. Nothing is lost."
              : "Every order, log line and setting goes back to how the factory started. The chat keeps its history."
          }
        />
      </Dialog>
    </div>
  );
}
