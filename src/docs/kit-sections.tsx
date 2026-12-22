import { useEffect, useId, useRef, useState } from "react";
import { CODE_INLINE_CLASS, INPUT_GROUP, LINK_CLASS, cn, inputGroupControlClass, scrollToEnd } from "@/core";
import {
  AppFrame,
  Button,
  Callout,
  Checkbox,
  Choice,
  CodeBlock,
  Dialog,
  Diff,
  Disclosure,
  Divider,
  EmptyState,
  Field,
  Fieldset,
  Icon,
  IdentityPlate,
  Input,
  InputGroup,
  Kbd,
  KeyValues,
  Markdown,
  Menu,
  Panel,
  Radio,
  RadioGroup,
  ScrollFollow,
  Segmented,
  Select,
  StatusLamp,
  Switch,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Textarea,
} from "@/react";
import {
  CALLOUTS,
  CALLOUT_ACTION,
  CALLOUT_NOTICE,
  CODE_INLINE,
  CODE_OUTPUT,
  CODE_SAMPLE,
  COST_ITEMS,
  COST_TOTAL,
  DIFF_HUNKS,
  DIFF_SAME,
  DIFF_SMALL,
  DISCLOSURE_TEXT,
  DIVIDER_LABEL,
  EMPTY_TEXT,
  FIELD_TEXT,
  FRAME_SESSION,
  FRAME_SESSIONS,
  FRAME_TEXT,
  GATE_CHOICES,
  GROUP_TEXT,
  ICON_BUTTONS,
  ICON_NAMES,
  MARKDOWN_REPLY,
  MARKDOWN_STREAM,
  MARKDOWN_TITLE,
  MERGE_DEFAULT,
  MERGE_OPTIONS,
  MODE_DEFAULT,
  NOTIFY_OPTIONS,
  PLAN_STEPS,
  PLATE_AGENTS,
  QUEUE_FOOTER,
  QUEUE_ROWS,
  RANGE_DEFAULT,
  RANGE_OPTIONS,
  REVIEW_DEFAULT,
  REVIEW_OPTIONS,
  RUNNER_POOLS,
  RUNNER_POOL_DEFAULT,
  RUN_FACTS,
  RUN_FACTS_INLINE,
  RUN_TABS,
  SHEET_TEXT,
  TRANSCRIPT_LIMIT,
  TRANSCRIPT_MORE,
  TRANSCRIPT_START,
  TRANSCRIPT_TICK_MS,
  VIEW_DEFAULT,
  VIEW_OPTIONS,
  WORKSPACE_CHOICES,
  modeItems,
  modeLabel,
} from "./kit-samples";
import { CodeActionsDemo, ListDemos } from "./list-demos";
import { QUEUE_DEFAULT, QUEUE_MAX, QUEUE_VIEWS } from "./decide-samples";
import { Caption, Section } from "./parts";
import { PanesDemo, SuggestDemo } from "./work-demos";
import { CollapsiblePanesDemo } from "./fold-demos";
import { CritterCrewDemo, CritterPosesDemo } from "./critter-demos";

/* ── 03 Forms ──────────────────────────────────────────────────────────── */

export function FormsSection() {
  return (
    <Section
      id="forms"
      code="03"
      title="Forms"
      lede="Native controls, drawn. A Field or a Fieldset wires the label, the hint and the error to what is inside it; the keyboard and the form value stay the browser's own."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Panel code="FM-01" title="Field · Input · Select · Textarea">
          <FieldsDemo />
        </Panel>
        <Panel code="FM-02" title="Radio · Fieldset · Segmented · Switch">
          <ChoicesDemo />
        </Panel>
        <Panel code="FM-03" title="Choice · option cards" className="md:col-span-2">
          <CardsDemo />
        </Panel>
        <Panel code="FM-04" title="Input group" className="md:col-span-2">
          <GroupsDemo />
        </Panel>
        <Panel code="FM-05" title="Input · suggestions">
          <SuggestDemo />
        </Panel>
        <Panel
          code="FM-06"
          title="Tag input · Check item · controls in a row · text on a texture"
          className="md:col-span-2"
        >
          <ListDemos />
        </Panel>
      </div>
    </Section>
  );
}

function FieldsDemo() {
  const [pool, setPool] = useState(RUNNER_POOL_DEFAULT);
  const offline = !RUNNER_POOLS.find((p) => p.value === pool)?.online;
  return (
    <div className="flex flex-col gap-4">
      <Field label={FIELD_TEXT.branch.label} hint={FIELD_TEXT.branch.hint}>
        <Input className="num" spellCheck={false} defaultValue={FIELD_TEXT.branch.value} />
      </Field>
      <Field label={FIELD_TEXT.title.label} hint={FIELD_TEXT.title.hint} required>
        <Input required placeholder={FIELD_TEXT.title.placeholder} />
      </Field>
      <Field
        label={FIELD_TEXT.pool.label}
        hint={FIELD_TEXT.pool.hint}
        error={offline ? FIELD_TEXT.pool.error : undefined}
      >
        <Select value={pool} invalid={offline} onChange={(e) => setPool(e.target.value)}>
          {RUNNER_POOLS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={FIELD_TEXT.brief.label} hint={FIELD_TEXT.brief.hint}>
        <Textarea autosize defaultValue={FIELD_TEXT.brief.value} />
      </Field>
      <Field label={FIELD_TEXT.run.label} hint={FIELD_TEXT.run.hint}>
        <Input className="num" readOnly value={FIELD_TEXT.run.value} />
      </Field>
    </div>
  );
}

function ChoicesDemo() {
  const id = useId();
  return (
    <div className="flex flex-col gap-5">
      <RadioGroup
        label="Review"
        hint="Who reads the diff before it merges."
        name={`${id}-review`}
        options={REVIEW_OPTIONS}
        defaultValue={REVIEW_DEFAULT}
      />
      <Fieldset label="Merge method" orientation="horizontal">
        {MERGE_OPTIONS.map((o) => (
          <Radio key={o.value} name={`${id}-merge`} value={o.value} defaultChecked={o.value === MERGE_DEFAULT}>
            {o.label}
          </Radio>
        ))}
      </Fieldset>
      <Fieldset label="Notify me when" hint="Sent to the channel of the order.">
        {NOTIFY_OPTIONS.map((o) => (
          <Checkbox key={o.name} name={o.name} defaultChecked={o.checked}>
            {o.label}
          </Checkbox>
        ))}
      </Fieldset>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-line pt-4">
        <Segmented label="View" name={`${id}-view`} options={VIEW_OPTIONS} defaultValue={VIEW_DEFAULT} />
        <Segmented size="sm" label="Range" name={`${id}-range`} options={RANGE_OPTIONS} defaultValue={RANGE_DEFAULT} />
        <Switch name="pause-intake">Pause intake</Switch>
      </div>
      <div className="flex flex-col gap-2 border-t border-line pt-4">
        <Caption>Segmented · max 3, the rest under More</Caption>
        <div className="relative overflow-x-auto p-1">
          <Segmented
            size="sm"
            label="Queue"
            name={`${id}-queue`}
            options={QUEUE_VIEWS}
            max={QUEUE_MAX}
            defaultValue={QUEUE_DEFAULT}
          />
        </div>
      </div>
    </div>
  );
}

function CardsDemo() {
  const id = useId();
  return (
    <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
      <Fieldset label="Workspace" hint="Radio cards share a name: one of them is chosen.">
        {WORKSPACE_CHOICES.map((c) => (
          <Choice
            key={c.value}
            name={`${id}-workspace`}
            value={c.value}
            title={c.title}
            description={c.description}
            defaultChecked={c.checked}
            disabled={c.disabled}
          />
        ))}
      </Fieldset>
      <Fieldset label="Gates" hint="Checkbox cards: any number of them.">
        {GATE_CHOICES.map((c) => (
          <Choice
            key={c.value}
            type="checkbox"
            name={`${id}-gate`}
            value={c.value}
            title={c.title}
            description={c.description}
            defaultChecked={c.checked}
            disabled={c.disabled}
          />
        ))}
      </Fieldset>
    </div>
  );
}

function GroupsDemo() {
  const [filter, setFilter] = useState(GROUP_TEXT.filter.value);
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState("");
  const filterInput = useRef<HTMLInputElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  return (
    <div className="grid gap-x-6 gap-y-4 md:grid-cols-2">
      <div className="grid content-start gap-4 sm:grid-cols-2">
        <Field label={GROUP_TEXT.search.label}>
          <InputGroup start={<Icon name="search" />} end={<Kbd>{GROUP_TEXT.search.kbd}</Kbd>}>
            <input type="search" className={INPUT_GROUP.control} placeholder={GROUP_TEXT.search.placeholder} />
          </InputGroup>
        </Field>
        <Field label={GROUP_TEXT.branch.label}>
          <InputGroup start={<span className="num">{GROUP_TEXT.branch.prefix}</span>}>
            <input
              className={inputGroupControlClass({ class: "num pl-0.5" })}
              spellCheck={false}
              defaultValue={GROUP_TEXT.branch.value}
            />
          </InputGroup>
        </Field>
        <Field label={GROUP_TEXT.filter.label}>
          <InputGroup
            end={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={GROUP_TEXT.filter.clear}
                disabled={!filter}
                onClick={() => {
                  setFilter("");
                  filterInput.current?.focus();
                }}
              >
                <Icon name="close" />
              </Button>
            }
          >
            <input
              ref={filterInput}
              className={INPUT_GROUP.control}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </InputGroup>
        </Field>
        <Field label={GROUP_TEXT.budget.label}>
          <InputGroup end={<span className="label">{GROUP_TEXT.budget.unit}</span>}>
            <input
              className={inputGroupControlClass({ class: "num text-right" })}
              inputMode="numeric"
              defaultValue={GROUP_TEXT.budget.value}
            />
          </InputGroup>
        </Field>
      </div>
      <Field
        label={GROUP_TEXT.composer.label}
        hint={
          sent
            ? `Sent: “${sent}”`
            : "One line tall. It grows with its text to about nine lines; the button stays on the last one."
        }
      >
        <InputGroup
          className="items-end"
          end={
            <Button
              size="icon-sm"
              aria-label={GROUP_TEXT.composer.send}
              disabled={!message.trim()}
              onClick={() => {
                setSent(message.trim());
                setMessage("");
                composer.current?.focus();
              }}
            >
              <Icon name="send" />
            </Button>
          }
        >
          <textarea
            ref={composer}
            rows={1}
            className={inputGroupControlClass({ multiline: true })}
            placeholder={GROUP_TEXT.composer.placeholder}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </InputGroup>
      </Field>
    </div>
  );
}

/* ── 04 Content ────────────────────────────────────────────────────────── */

/** Content: a title written in Markdown, on one line, whose links the app opens itself (`onOpen`). */
function MarkdownLine() {
  const [opened, setOpened] = useState("");
  return (
    <>
      <Markdown inline className="text-sm font-medium" text={MARKDOWN_TITLE} onOpen={setOpened} />
      {opened && <span className="num text-xs text-ink-2">onOpen("{opened}")</span>}
    </>
  );
}

export function ContentSection() {
  return (
    <Section
      id="content"
      code="04"
      title="Content"
      lede="What a run leaves behind, ready to read: messages in the status vocabulary, code, diffs, facts and agent replies. Markdown renders into the `prose` class, which styles any long-form block."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Panel code="CN-01" title="Icon" className="md:col-span-2">
          <IconsDemo />
        </Panel>
        <Panel code="CN-02" title="Disclosure · Divider">
          <DisclosureDemo />
        </Panel>
        <Panel code="CN-03" title="Callout">
          <div className="flex flex-col gap-2.5">
            {CALLOUTS.map((c) => (
              <Callout key={c.status} {...c} />
            ))}
            {/* no status: a notice, not a state */}
            <Callout title={CALLOUT_NOTICE.title} detail={CALLOUT_NOTICE.detail} />
            {/* on a phone the buttons go under the text instead of squeezing it into a narrow column */}
            <Callout
              status={CALLOUT_ACTION.status}
              title={CALLOUT_ACTION.title}
              detail={CALLOUT_ACTION.detail}
              className="max-sm:flex-wrap max-sm:[&>[data-part=actions]]:basis-full max-sm:[&>[data-part=actions]]:pl-5.5"
            >
              {CALLOUT_ACTION.actions.map((a) => (
                <Button key={a} size="sm">
                  {a}
                </Button>
              ))}
            </Callout>
          </div>
        </Panel>
        <Panel code="CN-04" title="Code block · inline code" className="md:col-span-2">
          <div className="grid gap-x-6 gap-y-4 md:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-2">
              <Caption>Title, language and copy · long lines scroll</Caption>
              <CodeBlock {...CODE_SAMPLE} copy />
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              <Caption>Wrap · copy beside the code</Caption>
              <CodeBlock code={CODE_OUTPUT} label="Test output" wrap copy />
              <p className="pt-1 text-sm leading-6 text-ink-2">
                Inside a sentence, code is a chip: run{" "}
                <code className={cn(CODE_INLINE_CLASS, "whitespace-nowrap")}>{CODE_INLINE}</code> before you open the
                order for review.
              </p>
            </div>
          </div>
        </Panel>
        <Panel code="CN-05" title="Diff" className="md:col-span-2">
          <div className="grid gap-x-6 gap-y-4 md:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-2">
              <Caption>One change</Caption>
              <Diff path={DIFF_SMALL.path} oldText={DIFF_SMALL.oldText} newText={DIFF_SMALL.newText} />
              <Caption>Nothing changed</Caption>
              <Diff path={DIFF_SAME.path} oldText={DIFF_SAME.text} newText={DIFF_SAME.text} />
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              <Caption>Several hunks</Caption>
              <Diff {...DIFF_HUNKS} />
            </div>
          </div>
        </Panel>
        <Panel code="CN-06" title="Key values · Identity plate">
          <FactsDemo />
        </Panel>
        {/* an empty state fills the region it stands in for: the two share the height the row gives the panel */}
        <Panel code="CN-07" title="Empty state" fill>
          <div className="flex h-full flex-col gap-3">
            <EmptyState title={EMPTY_TEXT.action.title} detail={EMPTY_TEXT.action.detail} className="flex-1">
              <Button size="sm">{EMPTY_TEXT.action.button}</Button>
            </EmptyState>
            <EmptyState title={EMPTY_TEXT.plain.title} detail={EMPTY_TEXT.plain.detail} className="flex-1" />
          </div>
        </Panel>
        <Panel code="CN-08" title="Markdown" className="md:col-span-2">
          {/* one column on a phone, or the grid track grows to the widest table or code line */}
          <div className="grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-3">
            <Markdown className="min-w-0 md:col-span-2" level={3} text={MARKDOWN_REPLY} />
            <div className="flex min-w-0 flex-col gap-2 border-line max-md:border-t max-md:pt-4 md:border-l md:pl-6">
              <Caption>Streaming · the text stops mid-sentence</Caption>
              <Markdown level={3} live text={MARKDOWN_STREAM} />
              <Caption>One line · inline, its links opened by the app</Caption>
              <MarkdownLine />
              <CodeActionsDemo />
              <p className="mt-2 border-t border-line pt-3 text-xs leading-5 text-ink-3">
                The text is untrusted and may be half-arrived: raw HTML is shown as text, and every prefix of a reply
                draws. A link outside <span className="num text-ink-2">prose</span> takes{" "}
                <span className="num text-ink-2">LINK_CLASS</span>, like{" "}
                <a href="#forms" className={LINK_CLASS}>
                  this one
                </a>
                .
              </p>
            </div>
          </div>
        </Panel>
        <Panel code="CN-09" title="Critter · crew, sizes, kit" className="md:col-span-2">
          <CritterCrewDemo />
        </Panel>
        <Panel code="CN-10" title="Critter · poses" className="md:col-span-2">
          <CritterPosesDemo />
        </Panel>
      </div>
    </Section>
  );
}

function IconsDemo() {
  return (
    <div className="flex flex-col gap-4">
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-8">
        {ICON_NAMES.map((name) => (
          <li key={name} className="flex flex-col items-center gap-2 rounded-xs border border-line px-1 py-3">
            <Icon name={name} size={16} />
            <span className="num text-[11px] text-ink-2">{name}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-x-8 gap-y-4 border-t border-line pt-3.5">
        <div className="flex items-end gap-4">
          {([12, 14, 16] as const).map((size) => (
            <span key={size} className="flex flex-col items-center gap-1.5">
              <Icon name="terminal" size={size} />
              <span className="num text-[11px] text-ink-3">{size}</span>
            </span>
          ))}
        </div>
        <div className="flex items-center gap-2.5">
          {ICON_BUTTONS.map((b, i) =>
            i < 2 ? (
              <Button key={b.label} size="icon" aria-label={b.label}>
                <Icon name={b.icon} size={14} />
              </Button>
            ) : (
              <Button key={b.label} size="icon-sm" aria-label={b.label}>
                <Icon name={b.icon} />
              </Button>
            ),
          )}
        </div>
        <p className="min-w-56 flex-1 text-sm leading-6 text-ink-2">
          Drawn for a 12 px square, in the colour of the text around them. Beside a word an icon is decoration; alone it
          needs a <span className="num text-ink">label</span>, and an icon button an accessible name.
        </p>
      </div>
    </div>
  );
}

function DisclosureDemo() {
  const [reruns, setReruns] = useState(0);
  return (
    <div className="flex flex-col gap-1.5">
      <Disclosure summary={DISCLOSURE_TEXT.plan.summary}>
        <ol className="list-decimal pl-5 text-sm leading-6 text-ink-2">
          {PLAN_STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </Disclosure>
      <Disclosure summary={DISCLOSURE_TEXT.output.summary} defaultOpen>
        <p className="text-sm leading-6 text-ink-2">{DISCLOSURE_TEXT.output.body}</p>
      </Disclosure>
      {/* The action sits in the body. A button inside the summary row is a control inside a control: axe rejects it
          (nested-interactive) and a screen reader may never reach it. */}
      <Disclosure summary={DISCLOSURE_TEXT.step.summary} defaultOpen>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" onClick={() => setReruns(reruns + 1)}>
            {DISCLOSURE_TEXT.step.action}
          </Button>
          {reruns > 0 && <span className="num text-xs text-ink-3">reran {reruns}×</span>}
          <span className="min-w-48 flex-1 text-xs leading-5 text-ink-3">{DISCLOSURE_TEXT.step.body}</span>
        </div>
      </Disclosure>
      <Divider label={DIVIDER_LABEL} className="mt-3" />
      <Disclosure summary="R-2291 · shipped 11:40">
        <p className="text-sm leading-6 text-ink-2">Merged to main after one rework at Test.</p>
      </Disclosure>
      <Divider className="mt-2" />
      <p className="pt-2 text-xs leading-5 text-ink-3">
        A native <span className="num">details</span> element: the browser brings the keyboard, the state and
        find-in-page. A plain rule is an <span className="num">hr</span>; a captioned one is a separator named by its
        caption.
      </p>
    </div>
  );
}

function FactsDemo() {
  return (
    <div className="flex flex-col gap-4">
      <KeyValues items={RUN_FACTS} />
      <KeyValues layout="inline" items={RUN_FACTS_INLINE} className="border-t border-line pt-3.5" />
      <div className="grid grid-cols-2 gap-3 border-t border-line pt-3.5">
        {PLATE_AGENTS.map((a) => (
          <div key={a.name} className="flex min-w-0 items-center gap-2.5">
            <IdentityPlate name={a.name} active={a.active} />
            <div className="min-w-0">
              <div className="num truncate text-xs font-medium text-ink">{a.name}</div>
              <div className="label text-ink-3">{a.role}</div>
            </div>
          </div>
        ))}
      </div>
      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs leading-5 text-ink-2">
        {/* each run of words is one flex item, so the gap never lands between a name and its comma */}
        <span>Built by</span>
        <IdentityPlate size="sm" name={PLATE_AGENTS[1].name} active />
        <span>
          <span className="num text-ink">{PLATE_AGENTS[1].name}</span>, reviewed by
        </span>
        <IdentityPlate size="sm" name={PLATE_AGENTS[3].name} />
        <span className="num text-ink">{PLATE_AGENTS[3].name}</span>
      </p>
    </div>
  );
}

/* ── 05 Layout ─────────────────────────────────────────────────────────── */

export function LayoutSection() {
  return (
    <Section
      id="layout"
      code="05"
      title="Layout"
      lede="The frame around the work: one region scrolls and the rest stays put. Sheets, menus and tabs keep working when the space runs out."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Panel code="LY-01" title="App frame · Scroll follow" flush className="md:col-span-2">
          <FrameDemo />
        </Panel>
        <Panel
          code="LY-02"
          title="Panel · footer"
          footer={
            <>
              <span className="label text-ink-3">{COST_TOTAL.label}</span>
              <span className="num text-sm text-ink">{COST_TOTAL.value}</span>
              <Button size="sm" className="ml-auto">
                {COST_TOTAL.action}
              </Button>
            </>
          }
        >
          <KeyValues items={COST_ITEMS} />
        </Panel>
        <Panel
          code="LY-03"
          title="Panel · fill and scroll"
          flush
          scroll
          className="h-64"
          footer={<span className="label text-ink-3">{QUEUE_FOOTER}</span>}
        >
          <ul>
            {QUEUE_ROWS.map((row) => (
              <li key={row.id} className="flex items-center gap-3 border-b border-line px-3.5 py-2 last:border-b-0">
                <StatusLamp status={row.status} label={row.id} className="num w-24 shrink-0 text-xs" />
                <span className="min-w-0 flex-1 truncate text-sm text-ink">{row.title}</span>
                <span className="num shrink-0 text-xs text-ink-3">{row.age}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel code="LY-04" title="Dialog sides · Menu">
          <SheetsDemo />
        </Panel>
        <Panel code="LY-05" title="Tabs · overflow">
          <Tabs defaultSelected={RUN_TABS[0].id}>
            <TabList label="Work order WO-1099">
              {RUN_TABS.map((t) => (
                <Tab key={t.id} id={t.id} disabled={t.disabled}>
                  {t.label}
                </Tab>
              ))}
            </TabList>
            {RUN_TABS.map((t) => (
              <TabPanel key={t.id} id={t.id} className="text-sm leading-6 text-ink-2">
                {t.body}
              </TabPanel>
            ))}
          </Tabs>
          <p className="mt-3 border-t border-line pt-3 text-sm leading-6 text-ink-2">
            Ten tabs in half a page: the list scrolls sideways and the arrow keys bring the next tab into view. A
            disabled tab is skipped.
          </p>
        </Panel>
        <Panel code="LY-06" title="Panes · chat, canvas, queue" flush className="md:col-span-2">
          <PanesDemo />
        </Panel>
        <Panel code="LY-07" title="Panes · side panes that collapse" flush className="md:col-span-2">
          <CollapsiblePanesDemo />
        </Panel>
      </div>
    </Section>
  );
}

interface TranscriptLine {
  n: number;
  text: string;
}

function FrameDemo() {
  const [streaming, setStreaming] = useState(false);
  const [pinned, setPinned] = useState(true);
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<TranscriptLine[]>(() => TRANSCRIPT_START.map((text, n) => ({ n: n + 1, text })));
  const scroller = useRef<HTMLDivElement>(null);
  // every line gets the next number, so a row keeps its key when older rows are dropped
  const append = (text: (n: number) => string) =>
    setLines((all) => {
      const n = all[all.length - 1].n + 1;
      return [...all, { n, text: text(n) }].slice(-TRANSCRIPT_LIMIT);
    });

  useEffect(() => {
    if (!streaming) return;
    const timer = setInterval(() => append((n) => TRANSCRIPT_MORE[n % TRANSCRIPT_MORE.length]), TRANSCRIPT_TICK_MS);
    return () => clearInterval(timer);
  }, [streaming]);

  const toLatest = () => {
    const el = scroller.current;
    if (!el) return;
    scrollToEnd(el, { smooth: true });
    // the button leaves once the reader is back at the end, so focus goes to the region it acted on
    el.focus();
  };

  return (
    <AppFrame
      landmarks={false}
      scroll={false}
      className="h-96"
      bar={
        <>
          <IdentityPlate size="sm" name={FRAME_TEXT.title} active={streaming} />
          <span className="label text-ink">{FRAME_TEXT.title}</span>
          <StatusLamp status={streaming ? "running" : "idle"} label={streaming ? "Streaming" : "Paused"} />
          <Switch className="ml-auto" checked={streaming} onChange={setStreaming}>
            <span className="label">{FRAME_TEXT.stream}</span>
          </Switch>
        </>
      }
      aside={
        <ul aria-label="Runs">
          {FRAME_SESSIONS.map((s) => (
            <li
              key={s.id}
              aria-current={s.id === FRAME_SESSION ? "true" : undefined}
              className="flex flex-col gap-1 border-b border-line px-3.5 py-2.5 aria-[current]:bg-sunk"
            >
              <span className="flex items-center justify-between gap-2">
                {/* the open run is the one this frame streams: it is only running while "Stream" is on */}
                <StatusLamp
                  size="sm"
                  status={s.id !== FRAME_SESSION ? s.status : streaming ? "running" : "idle"}
                  label={s.id}
                  className="num text-xs"
                />
                <span className="num text-[11px] text-ink-3">{s.age}</span>
              </span>
              <span className="truncate text-sm text-ink">{s.title}</span>
            </li>
          ))}
        </ul>
      }
      dock={
        <form
          className="p-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            const text = note.trim();
            if (!text) return;
            append(() => `Note: ${text}`);
            setNote("");
            // your own line is one you want to see: back to the end, where the transcript follows again
            if (scroller.current) scrollToEnd(scroller.current);
          }}
        >
          <InputGroup
            end={
              <Button type="submit" size="icon-sm" aria-label={FRAME_TEXT.send}>
                <Icon name="send" />
              </Button>
            }
          >
            <input
              className={INPUT_GROUP.control}
              aria-label={FRAME_TEXT.composer}
              placeholder={FRAME_TEXT.placeholder}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </InputGroup>
        </form>
      }
    >
      <ScrollFollow
        ref={scroller}
        label={FRAME_TEXT.transcript}
        onPinnedChange={setPinned}
        className="col-start-1 row-start-1 px-3.5 py-2.5"
      >
        {lines.map((line) => (
          <p key={line.n} className="flex gap-3 py-0.5 text-sm leading-6 text-ink-2">
            <span className="num w-7 shrink-0 text-right text-[11px] text-ink-3">{line.n}</span>
            <span className="min-w-0">{line.text}</span>
          </p>
        ))}
      </ScrollFollow>
      {!pinned && (
        <Button size="sm" className="col-start-1 row-start-1 mr-5 mb-3 self-end justify-self-end" onClick={toLatest}>
          <Icon name="arrow-down" />
          {FRAME_TEXT.latest}
        </Button>
      )}
    </AppFrame>
  );
}

function SheetsDemo() {
  const [sheet, setSheet] = useState<"right" | "bottom">();
  const [mode, setMode] = useState(MODE_DEFAULT);
  const [last, setLast] = useState("");
  const close = () => setSheet(undefined);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => setSheet("right")}>{SHEET_TEXT.right.open}</Button>
        <Button onClick={() => setSheet("bottom")}>{SHEET_TEXT.bottom.open}</Button>
      </div>
      <p className="text-sm leading-6 text-ink-2">
        The same native dialog on another edge: a sheet on the right keeps the page in view beside it, a sheet from the
        bottom is for a phone. Both close with <Kbd>Esc</Kbd> or a press on the backdrop.
      </p>
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <Menu
          side="top"
          label={`Mode · ${modeLabel(mode)}`}
          items={modeItems(mode)}
          onSelect={(id) => {
            setLast(id);
            if (modeLabel(id)) setMode(id);
          }}
        />
        {last && <span className="num text-xs text-ink-3">onSelect("{last}")</span>}
      </div>
      <p className="text-sm leading-6 text-ink-2">
        This menu opens upwards, as it would from a dock. A ticked item is a choice, not an action, and a rule starts
        the group of actions.
      </p>
      <Dialog
        side="right"
        open={sheet === "right"}
        onClose={close}
        title={SHEET_TEXT.right.title}
        footer={<Button onClick={close}>{SHEET_TEXT.right.close}</Button>}
      >
        <p>{SHEET_TEXT.right.body}</p>
        <KeyValues items={RUN_FACTS} className="mt-3" />
      </Dialog>
      <Dialog
        side="bottom"
        open={sheet === "bottom"}
        onClose={close}
        title={SHEET_TEXT.bottom.title}
        footer={
          <>
            <Button onClick={close}>{SHEET_TEXT.bottom.cancel}</Button>
            <Button onClick={close}>{SHEET_TEXT.bottom.confirm}</Button>
          </>
        }
      >
        {SHEET_TEXT.bottom.body}
      </Dialog>
    </div>
  );
}
