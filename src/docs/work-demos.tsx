// Demos of the parts an app had to build itself: panes, attention cards, collapsibles, a workspace card, a stat row,
// and a searchable model list. The Svelte docs draw the same samples (src/docs-svelte/Work*.svelte).
import { useState } from "react";
import { attentionPrimary } from "@/core";
import {
  AppFrame,
  AttentionCard,
  Badge,
  Button,
  Collapsible,
  ExternalLink,
  Field,
  Input,
  Meter,
  Pane,
  Panel,
  Panes,
  ScrollFollow,
  Sparkline,
  Stat,
  StatRow,
  StatusLamp,
} from "@/react";
import {
  ATTENTION_QUEUE,
  ATTENTION_TEXT,
  MODEL_IDS,
  PANES_CHAT,
  PANES_COLUMNS,
  PANES_PLAN,
  PANES_QUEUE,
  PANES_TEXT,
  STAT_ROW_SAMPLES,
  STAT_ROW_TEXT,
  STAT_SIX_SAMPLES,
  SUGGEST_TEXT,
  TODO_ITEMS,
  TODO_TEXT,
  WORKSPACE,
} from "./work-samples";

/** Layout: a chat, a canvas and a queue side by side, each scrolling on its own. */
export function PanesDemo() {
  return (
    <>
      <AppFrame
        landmarks={false}
        scroll={false}
        className="h-[28rem]"
        bar={
          <>
            <StatusLamp status="blocked" label="Waiting" />
            <span className="label truncate text-ink">{PANES_TEXT.title}</span>
          </>
        }
      >
        <Panes columns={PANES_COLUMNS}>
          <Pane label={PANES_TEXT.chat} scroll={false}>
            <ScrollFollow className="px-3.5 py-2.5">
              {PANES_CHAT.map((m, i) => (
                <p key={i} className="flex flex-col py-1 text-sm leading-5">
                  <span className="num text-[11px] text-ink-3">{m.who}</span>
                  <span className="text-ink-2">{m.text}</span>
                </p>
              ))}
            </ScrollFollow>
          </Pane>
          <Pane label={PANES_TEXT.canvas} className="px-3.5 py-2.5">
            <ol className="flex flex-col gap-3">
              {PANES_PLAN.map((step) => (
                <li key={step.title} className="flex flex-col gap-0.5">
                  <StatusLamp status={step.status} label={step.title} />
                  <span className="pl-[18px] text-sm leading-5 text-ink-2">{step.note}</span>
                </li>
              ))}
            </ol>
          </Pane>
          <Pane label={PANES_TEXT.queue}>
            <ul>
              {PANES_QUEUE.map((row) => (
                <li key={row.id} className="flex flex-col gap-0.5 border-b border-line px-3.5 py-2">
                  <StatusLamp size="sm" status={row.status} label={row.id} className="num text-xs" />
                  <span className="text-sm leading-5 text-ink">{row.title}</span>
                </li>
              ))}
            </ul>
          </Pane>
        </Panes>
      </AppFrame>
      <p className="border-t border-line px-3.5 py-3 text-sm leading-6 text-ink-2">{PANES_TEXT.note}</p>
    </>
  );
}

/** Components: a queue of four cards in which only the first that waits holds the primary action. */
export function AttentionQueueDemo() {
  const [queue, setQueue] = useState(ATTENTION_QUEUE);
  const lead = attentionPrimary(queue);
  const settle = (id: string) => setQueue((all) => all.filter((item) => item.id !== id));
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2">
        {queue.map((item, i) => (
          <li key={item.id}>
            <AttentionCard
              level={4}
              status={item.status}
              title={item.title}
              detail={item.detail}
              primary={i === lead}
              badges={item.badges.map((b) => (
                <Badge key={b}>{b}</Badge>
              ))}
              actions={(variant) => (
                <>
                  <Button size="sm" variant={variant} onClick={() => settle(item.id)}>
                    {item.action}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => settle(item.id)}>
                    {item.other}
                  </Button>
                </>
              )}
            >
              {item.body && (
                <ul className="num flex flex-col gap-0.5 text-xs leading-5 text-ink-2">
                  {item.body.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                  <li className="pt-1.5">
                    <ExternalLink href={item.href}>{ATTENTION_TEXT.open}</ExternalLink>
                  </li>
                </ul>
              )}
            </AttentionCard>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-3">
        <p className="min-w-0 flex-1 text-sm leading-6 text-ink-2">{ATTENTION_TEXT.note}</p>
        <Button size="sm" disabled={queue.length === ATTENTION_QUEUE.length} onClick={() => setQueue(ATTENTION_QUEUE)}>
          Put them back
        </Button>
      </div>
    </div>
  );
}

/** Components: to-dos whose actions stay in the header row; the second one is controlled. */
export function CollapsibleDemo() {
  const [open, setOpen] = useState(false);
  const [last, setLast] = useState("");
  const [first, second] = TODO_ITEMS;
  const actions = (title: string) => (
    <>
      <Button size="sm" onClick={() => setLast(`${TODO_TEXT.chat}: ${title}`)}>
        {TODO_TEXT.chat}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setLast(`${TODO_TEXT.done}: ${title}`)}>
        {TODO_TEXT.done}
      </Button>
    </>
  );
  const steps = (items: string[]) => (
    <ol className="list-decimal pl-4 text-sm leading-6 text-ink-2">
      {items.map((s) => (
        <li key={s}>{s}</li>
      ))}
    </ol>
  );
  return (
    <div className="flex flex-col gap-3">
      <Collapsible level={4} title={first.title} actions={actions(first.title)} defaultOpen>
        {steps(first.steps)}
      </Collapsible>
      <Collapsible level={4} title={second.title} actions={actions(second.title)} open={open} onOpenChange={setOpen}>
        {steps(second.steps)}
      </Collapsible>
      <p className="border-t border-line pt-3 text-sm leading-6 text-ink-2">
        {TODO_TEXT.note} The second is controlled: <span className="num text-ink">open={String(open)}</span>
        {last && (
          <>
            {" · "}
            <span className="num text-ink">{last}</span>
          </>
        )}
      </p>
    </div>
  );
}

/** Components: a workspace card is a Panel with a status lamp, badges and rows that link out. */
export function WorkspaceCardDemo() {
  const [opened, setOpened] = useState("");
  return (
    <div className="flex flex-col gap-3">
      <Panel level={4} title={WORKSPACE.name} actions={<StatusLamp status={WORKSPACE.status} />} flush>
        <div className="flex flex-wrap gap-1.5 border-b border-line px-3.5 py-2.5">
          {WORKSPACE.badges.map((b) => (
            <Badge key={b}>{b}</Badge>
          ))}
        </div>
        <ul>
          {WORKSPACE.tabs.map((tab) => (
            <li key={tab.href} className="flex items-center gap-2.5 border-b border-line px-3.5 py-2 last:border-b-0">
              <StatusLamp size="sm" status={tab.status} showLabel={false} />
              <ExternalLink href={tab.href} onOpen={setOpened} className="text-sm">
                {tab.title}
              </ExternalLink>
            </li>
          ))}
        </ul>
      </Panel>
      <p className="text-sm leading-6 text-ink-2">
        {WORKSPACE.note}
        {opened && (
          <>
            {" "}
            <span className="num text-ink">onOpen("{opened}")</span>
          </>
        )}
      </p>
    </div>
  );
}

/** Components: five stats in rows of three, the short last row left open; then six across, each saying how it is counted. */
export function StatRowDemo() {
  return (
    <>
      <StatRow columns={3}>
        {STAT_ROW_SAMPLES.map((s) => (
          <Stat key={s.label} {...s} />
        ))}
      </StatRow>
      <p className="border-t border-line px-3.5 py-3 text-sm leading-6 text-ink-2">{STAT_ROW_TEXT.note}</p>
      <StatRow columns={6} className="border-t border-line">
        {STAT_SIX_SAMPLES.map(({ spark, meter, ...s }) => (
          <Stat key={s.label} {...s}>
            {spark && <Sparkline height={18} {...spark} />}
            {meter && <Meter size="sm" hideLabel {...meter} />}
          </Stat>
        ))}
      </StatRow>
      <p className="border-t border-line px-3.5 py-3 text-sm leading-6 text-ink-2">{STAT_ROW_TEXT.six}</p>
    </>
  );
}

/** Forms: a searchable list of 70 model ids, on a native datalist. */
export function SuggestDemo() {
  const [model, setModel] = useState(SUGGEST_TEXT.value);
  // checked when the reader leaves the field, not at every key: "gem" is on its way to a model id
  const [checked, setChecked] = useState(SUGGEST_TEXT.value);
  const unknown = checked.trim() !== "" && !MODEL_IDS.includes(checked.trim());
  return (
    <Field label={SUGGEST_TEXT.label} hint={SUGGEST_TEXT.hint} error={unknown ? SUGGEST_TEXT.error : undefined}>
      <Input
        className="num"
        spellCheck={false}
        autoComplete="off"
        placeholder={SUGGEST_TEXT.placeholder}
        suggestions={MODEL_IDS}
        invalid={unknown}
        value={model}
        onChange={(e) => setModel(e.target.value)}
        onBlur={() => setChecked(model)}
      />
    </Field>
  );
}
