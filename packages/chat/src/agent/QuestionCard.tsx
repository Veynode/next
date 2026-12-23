import { Button, Checkbox, FieldLegend, FieldSet, Input, Label, RadioGroup, RadioGroupItem, Switch } from "@veynode/ui"
import { cn } from "cn"
import { useId } from "react"

import { useKept } from "../parts/kept"
import type { Field } from "./question-fields"
import type { QuestionItem } from "./timeline"
import type { OnAnswer } from "./types"

type Value = string | number | boolean | string[]
type Values = Record<string, Value>

/**
 * What is filled in and not sent, by question. The page goes when the person goes back or turns the phone, and what a
 * row keeps goes with it. This stays, as the words in the composer do.
 */
const unsent = new Map<string, Values>()

const isEmpty = (value: Value | undefined) => value === undefined || value === "" || (Array.isArray(value) && !value[0])

/** What the agent wants to know: its fields to fill in, then what was answered. */
export function QuestionCard({ item, onAnswer }: { item: QuestionItem; onAnswer: OnAnswer }) {
  const [values, setValues] = useKept(`${item.id} values`, unsent.get(item.id) ?? {})
  if (item.answer !== undefined) return <Answered fields={item.fields} answer={item.answer} />

  const filled = Object.fromEntries(Object.entries(values).filter(([, value]) => !isEmpty(value)))
  const ready = Object.keys(filled).length > 0 && item.fields.every((f) => !f.required || f.name in filled)
  return (
    <form
      data-slot="question"
      className="wrap-anywhere"
      onSubmit={(event) => {
        event.preventDefault()
        if (ready) onAnswer(item.id, { kind: "form", content: filled })
      }}
    >
      <div className="flex items-center gap-2 text-sm font-semibold">
        <span data-state-dot="waiting" className="shrink-0" />
        <span className="min-w-0">{item.message}</span>
      </div>
      {item.fields.map((field) => (
        <QuestionField
          key={field.name}
          field={field}
          value={values[field.name]}
          onChange={(value) =>
            setValues((before) => {
              const now = { ...before, [field.name]: value }
              unsent.set(item.id, now)
              return now
            })
          }
        />
      ))}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => onAnswer(item.id, { kind: "decline" })}>
          Skip
        </Button>
        <Button type="submit" disabled={!ready}>
          Answer
        </Button>
      </div>
    </form>
  )
}

function QuestionField({
  field,
  value,
  onChange,
}: {
  field: Field
  value: Value | undefined
  onChange: (value: Value) => void
}) {
  const id = useId()
  if (field.type === "choice" || field.type === "choices") {
    const chosen = Array.isArray(value) ? value : value === undefined ? [] : [String(value)]
    const choices = field.choices.map((choice) => (
      <Label key={choice.value} data-slot="question-choice">
        {field.type === "choice" ? (
          <RadioGroupItem value={choice.value} />
        ) : (
          <Checkbox
            checked={chosen.includes(choice.value)}
            onCheckedChange={(checked) =>
              onChange(checked ? [...chosen, choice.value] : chosen.filter((c) => c !== choice.value))
            }
          />
        )}
        <span className="min-w-0">
          <span className="block font-medium">{choice.label}</span>
          {choice.description && <span className="block text-sm text-muted-foreground">{choice.description}</span>}
        </span>
      </Label>
    ))
    return (
      <FieldSet className="min-w-0 gap-1.5">
        <FieldLegend id={id} variant="label" className="mb-1.5 font-normal">
          {askedOf(field)}
        </FieldLegend>
        {field.type === "choice" ? (
          <RadioGroup
            aria-labelledby={id}
            className="gap-1.5"
            value={chosen[0] ?? null}
            onValueChange={(choice) => onChange(String(choice))}
          >
            {choices}
          </RadioGroup>
        ) : (
          choices
        )}
      </FieldSet>
    )
  }
  const toggles = field.type === "boolean"
  return (
    <div data-field="" className={cn("flex gap-1.5", toggles ? "items-center justify-between" : "flex-col")}>
      <Label htmlFor={id} className="text-sm font-normal text-muted-foreground">
        {field.label}
      </Label>
      {toggles ? (
        <Switch id={id} checked={value === true} onCheckedChange={onChange} />
      ) : (
        <Input
          id={id}
          type={field.type}
          placeholder={field.description}
          value={typeof value === "string" || typeof value === "number" ? value : ""}
          onChange={({ target }) =>
            onChange(field.type === "number" && target.value ? Number(target.value) : target.value)
          }
        />
      )}
    </div>
  )
}

export function Answered({ fields, answer }: { fields: Field[]; answer: Values | null }) {
  const lines = answeredOf(fields, answer)
  return (
    <dl data-slot="question" data-answered="" className="wrap-anywhere">
      {lines.map(({ field, text }) => (
        <div key={field.name}>
          <dt className="text-sm text-muted-foreground">{askedOf(field)}</dt>
          <dd className="text-sm">{text}</dd>
        </div>
      ))}
      {!lines[0] && <dt className="text-sm text-muted-foreground">Question skipped</dt>}
    </dl>
  )
}

/** The words that ask for it: a choice has a whole question, the others a name. */
export const askedOf = (field: Field) => ("choices" in field ? (field.description ?? field.label) : field.label)

export const answeredOf = (fields: Field[], answer: Values | null) =>
  fields.flatMap((field) => {
    const value = answer?.[field.name]
    return value === undefined ? [] : [{ field, text: wordsOf(field, value) }]
  })

function wordsOf(field: Field, value: Value): string {
  const label = (v: string) => ("choices" in field && field.choices.find((c) => c.value === v)?.label) || v
  if (typeof value === "boolean") return value ? "Yes" : "No"
  return Array.isArray(value) ? value.map(label).join(", ") : label(String(value))
}
