"use client"

import * as React from "react"
import { ExternalLinkIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import type {
  ChatAnswer,
  ChatFormAsk,
  ChatQuestion,
} from "@/lib/kitbash/chat/chat-model"
import {
  createAnswerGuard,
  primaryOption,
} from "@/lib/kitbash/chat/chat-question"
import { showMarks } from "@/lib/kitbash/ui/marks"
import {
  readSchemaValues,
  type SchemaField,
  type SchemaRaw,
} from "@/lib/kitbash/ui/schema-fields"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { StatusIcon } from "@/components/ui/status-icon"
import { Switch } from "@/components/ui/switch"

type Answer = (answer: ChatAnswer) => void

const OTHER = "\0other"
const OUTCOME: Record<string, string> = {
  answered: "Answered",
  declined: "Skipped",
  cancelled: "Cancelled",
  withdrawn: "No longer needed",
  awaiting: "Waiting for the page",
}

function startValue(field: SchemaField): SchemaRaw {
  if (field.type === "boolean") return { value: field.default ?? false }
  if (field.type === "multiselect") return { value: field.default ?? [] }
  if (field.type === "unsupported") return { value: "" }
  return { value: field.default === undefined ? "" : String(field.default) }
}

/** The free-text answer beside a list of choices. */
function OtherInput({
  id,
  label,
  raw,
  onChange,
}: {
  id: string
  label: string
  raw: SchemaRaw
  onChange: (raw: SchemaRaw) => void
}) {
  if (!raw.otherChosen) return null
  return (
    <Input
      id={id}
      aria-label={label}
      autoFocus
      value={raw.other ?? ""}
      onChange={(e) => onChange({ ...raw, other: e.target.value })}
    />
  )
}

function FormField({
  id,
  field,
  raw,
  error,
  onChange,
}: {
  id: string
  field: SchemaField
  raw: SchemaRaw
  error?: string
  onChange: (raw: SchemaRaw) => void
}) {
  const label = showMarks(field.label)
  const detail = "detail" in field && field.detail && (
    <p id={`${id}-detail`} className="text-sm text-muted-foreground">
      {showMarks(field.detail)}
    </p>
  )
  const problem = error && (
    <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
      {error}
    </p>
  )
  const describedBy =
    [detail && `${id}-detail`, problem && `${id}-error`]
      .filter(Boolean)
      .join(" ") || undefined

  if (field.type === "unsupported")
    return (
      <p className="text-sm text-muted-foreground">
        {label}: {showMarks(field.reason)}
      </p>
    )

  if (field.type === "boolean")
    return (
      <div className="flex items-start justify-between gap-4">
        <div className="grid gap-1">
          <Label htmlFor={id}>{label}</Label>
          {detail}
          {problem}
        </div>
        <Switch
          id={id}
          aria-describedby={describedBy}
          checked={raw.value === true}
          onCheckedChange={(value) => onChange({ value })}
        />
      </div>
    )

  if (field.type === "select" || field.type === "multiselect") {
    const picked = Array.isArray(raw.value) ? raw.value : []
    const choices = field.options.map((option, i) => (
      <div key={option.value} className="flex items-start gap-3">
        {field.type === "select" ? (
          <RadioGroupItem value={option.value} id={`${id}-${i}`} />
        ) : (
          <Checkbox
            id={`${id}-${i}`}
            checked={picked.includes(option.value)}
            onCheckedChange={(on) =>
              onChange({
                ...raw,
                value: on
                  ? [...picked, option.value]
                  : picked.filter((value) => value !== option.value),
              })
            }
          />
        )}
        <Label htmlFor={`${id}-${i}`} className="grid gap-1 font-normal">
          {showMarks(option.label)}
          {option.detail && (
            <span className="text-muted-foreground">
              {showMarks(option.detail)}
            </span>
          )}
        </Label>
      </div>
    ))
    const other = field.other && (
      <div className="flex items-center gap-3">
        {field.type === "select" ? (
          <RadioGroupItem value={OTHER} id={`${id}-other`} />
        ) : (
          <Checkbox
            id={`${id}-other`}
            checked={!!raw.otherChosen}
            onCheckedChange={(on) => onChange({ ...raw, otherChosen: !!on })}
          />
        )}
        <Label htmlFor={`${id}-other`} className="font-normal">
          Something else
        </Label>
      </div>
    )
    const otherText = (
      <OtherInput
        id={`${id}-other-text`}
        label={`Another answer for ${label}`}
        raw={raw}
        onChange={onChange}
      />
    )

    return (
      <fieldset className="grid min-w-0 gap-3" aria-describedby={describedBy}>
        <legend className="mb-1 text-sm font-medium">{label}</legend>
        {detail}
        {field.type === "select" ? (
          <RadioGroup
            aria-label={label}
            value={raw.otherChosen ? OTHER : String(raw.value)}
            onValueChange={(value) =>
              onChange(
                value === OTHER
                  ? { ...raw, value: "", otherChosen: true }
                  : { ...raw, value: String(value), otherChosen: false }
              )
            }
          >
            {choices}
            {other}
          </RadioGroup>
        ) : (
          <>
            {choices}
            {other}
          </>
        )}
        {otherText}
        {problem}
      </fieldset>
    )
  }

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      {detail}
      <Input
        id={id}
        inputMode={
          field.type === "number"
            ? field.integer
              ? "numeric"
              : "decimal"
            : undefined
        }
        value={String(raw.value)}
        aria-invalid={!!error}
        aria-describedby={describedBy}
        onChange={(e) => onChange({ value: e.target.value })}
      />
      {problem}
    </div>
  )
}

function QuestionForm({
  ask,
  onAnswer,
}: {
  ask: ChatFormAsk
  onAnswer: Answer
}) {
  const id = React.useId()
  const [raw, setRaw] = React.useState(() => ask.fields.map(startValue))
  const [errors, setErrors] = React.useState<Record<string, string>>({})

  return (
    <form
      noValidate
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        const read = readSchemaValues(
          ask.fields,
          Object.fromEntries(ask.fields.map((field, i) => [field.key, raw[i]]))
        )
        setErrors(read.errors)
        if (read.valid) onAnswer({ type: "form", values: read.values })
      }}
    >
      {ask.fields.map((field, i) => (
        <FormField
          key={field.key}
          id={`${id}-${i}`}
          field={field}
          raw={raw[i]}
          error={
            Object.hasOwn(errors, field.key) ? errors[field.key] : undefined
          }
          onChange={(next) => {
            setRaw(raw.map((value, j) => (j === i ? next : value)))
            if (Object.hasOwn(errors, field.key))
              setErrors(
                Object.fromEntries(
                  Object.entries(errors).filter(([key]) => key !== field.key)
                )
              )
          }}
        />
      ))}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm">
          Send answer
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => onAnswer({ type: "decline" })}
        >
          Skip
        </Button>
      </div>
    </form>
  )
}

/**
 * Something the agent asks: a permission, a form, or a page to open. A card
 * while it is open, one line once it has ended. Each question is answered once,
 * and a press nobody meant (a double click, a card that just appeared under
 * the pointer) is ignored.
 */
function AgentQuestion({
  question,
  onAnswer,
  className,
  ...props
}: Omit<React.ComponentProps<"div">, "children"> & {
  question: ChatQuestion
  onAnswer?: (questionId: string, answer: ChatAnswer) => void
}) {
  const { ask, outcome } = question
  const [guard] = React.useState(() => createAnswerGuard())
  React.useEffect(() => guard.touch(), [guard, question.id])

  const title = showMarks(question.title)
  const answer: Answer = (value) => {
    if (guard.ignore({})) return
    guard.touch()
    onAnswer?.(question.id, value)
  }

  if (outcome)
    return (
      <div
        data-slot="agent-question"
        data-outcome={outcome}
        className={cn(
          "flex min-w-0 items-center gap-2 px-3 text-sm text-muted-foreground",
          className
        )}
        {...props}
      >
        <StatusIcon status={question.status} label="" />
        <span className="min-w-0 truncate">{title}</span>
        <span className="ml-auto max-w-1/2 shrink-0 truncate font-medium text-foreground">
          {question.answerLabel
            ? showMarks(question.answerLabel)
            : OUTCOME[outcome]}
        </span>
      </div>
    )

  const primary = ask.type === "options" ? primaryOption(ask.options) : null

  return (
    <div
      data-slot="agent-question"
      role="group"
      aria-label={title}
      className={cn(
        "grid min-w-0 gap-4 rounded-lg border border-status-blocked/50 bg-card p-4 text-sm text-card-foreground",
        className
      )}
      {...props}
    >
      <div className="grid gap-1">
        <p className="flex items-center gap-2 font-medium">
          <StatusIcon status="blocked" label="Needs you" />
          <span className="min-w-0 wrap-break-word">{title}</span>
        </p>
        {question.detail && (
          <p className="text-muted-foreground">{showMarks(question.detail)}</p>
        )}
      </div>

      {ask.type === "options" && (
        <div className="flex flex-wrap gap-2">
          {ask.options.map((option) => (
            <Button
              key={option.id}
              size="sm"
              variant={option.id === primary ? "default" : "outline"}
              // the agent's words, read in full before they are agreed to
              className="h-auto min-h-8 max-w-full py-1.5 text-left whitespace-normal"
              title={option.detail && showMarks(option.detail)}
              onClick={() => answer({ type: "option", optionId: option.id })}
            >
              {showMarks(option.label)}
            </Button>
          ))}
          {ask.options.length === 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => answer({ type: "cancel" })}
            >
              Dismiss
            </Button>
          )}
        </div>
      )}
      {ask.type === "form" && <QuestionForm ask={ask} onAnswer={answer} />}
      {ask.type === "url" && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={() => {
              if (guard.ignore({})) return
              window.open(ask.url, "_blank", "noopener,noreferrer")
              answer({ type: "accept" })
            }}
          >
            <ExternalLinkIcon />
            Open {showMarks(ask.host)}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => answer({ type: "decline" })}
          >
            Not now
          </Button>
        </div>
      )}
      {ask.type === "unsupported" && (
        <div className="grid justify-items-start gap-3">
          <p className="text-muted-foreground">{showMarks(ask.reason)}</p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => answer({ type: "cancel" })}
          >
            Dismiss
          </Button>
        </div>
      )}
    </div>
  )
}

export { AgentQuestion }
