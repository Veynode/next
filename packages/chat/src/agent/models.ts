import type { SessionConfigOption } from "@veynode/protocol"

import { type Choice, choicesOf, type Select, settingOf } from "./choices"

/** An agent names its current models first. With more than this many, the older ones have a menu of their own. */
const FIRST = 4
/** With more than this many they are searched. The menu itself has the chosen one, and those that choose by themselves. */
const MANY = 20
/** "Auto Free" and its like, as many as fit: who does not know the names of models finds one that works. */
const AUTO = /^auto\b/i
const MOST_AUTO = 6
/** What Claude Code calls the choice to choose nothing, for the model and for the effort. */
export const DEFAULT = "default"

/**
 * An agent's models as its menu shows them. Claude Code offers "Default", which its description says is one
 * of the others: they are one item here, that model with a mark.
 */
export function modelsOf(option: Select): {
  value: string
  name: string
  first: Choice[]
  more: Choice[]
  /** There are too many to look through. */
  search: boolean
} {
  const all = choicesOf(option)
  const usual = all.find(({ value }) => value === DEFAULT)
  const same = usual && all.find(({ value, name }) => value !== DEFAULT && name === usual.description)
  const isMany = all.length > MANY
  const named: Choice[] = all.flatMap(({ value, name, description }): Choice[] => {
    // Which model it is, is only in what the agent says about it.
    if (!same || !usual) return [value === DEFAULT ? { value, name, description } : { value, name }]
    if (value === DEFAULT) return []
    return value === same.value ? [{ value: DEFAULT, name, note: "Default" }] : [{ value, name }]
  })
  const choices = withMakers(named, isMany)
  const value = option.currentValue === same?.value ? DEFAULT : option.currentValue
  const chosen = choices.find((choice) => choice.value === value)
  const name = chosen?.name ?? value
  if (isMany) {
    const auto = choices.filter((choice) => AUTO.test(choice.name)).slice(0, MOST_AUTO)
    const first = chosen && !auto.includes(chosen) ? [chosen, ...auto] : auto
    // Under no heading there, each says itself whose it is.
    const alone = first.map(({ group, ...choice }) => (group ? { ...choice, description: group } : choice))
    return { value, name, first: alone, more: choices, search: true }
  }
  // Not a menu for one model.
  const cut = choices.length > FIRST + 1 ? FIRST : choices.length
  return { value, name, first: choices.slice(0, cut), more: choices.slice(cut), search: false }
}

/** What the model is called that the agent uses now. */
export function modelNameOf(config: SessionConfigOption[]): string | undefined {
  const model = settingOf(config, "model")
  return model && modelsOf(model).name
}

/** OpenCode puts the provider first, "Anthropic / Claude Opus 5.5", and Kilo "Kilo Gateway/Anthropic: Claude Opus 5.5". */
function providerIn({ value, name }: Choice): [provider: string | undefined, model: string] {
  const [first = "", ...rest] = name.split(" / ")
  if (rest.length > 0) return [first, rest.join(" / ")]
  const [, provider, model] = (value.includes("/") && /^([^/:]+)\/(\S.*)$/.exec(name)) || []
  return model === undefined ? [undefined, name] : [provider, model]
}

/**
 * The model is what is chosen, and a line has no room for more: who has it is said beside it, or over all of theirs when
 * there are many. Where one provider has them all, that tells nothing apart: then it is who made them.
 */
function withMakers(choices: Choice[], isMany: boolean): Choice[] {
  const split = choices.map((choice) => ({ choice, parts: providerIn(choice) }))
  const isOne = new Set(split.map(({ parts: [provider] }) => provider)).size === 1
  const named = split.map(({ choice, parts: [provider, model] }): Choice => {
    if (!isMany) return { ...choice, name: model, ...(provider && !isOne && { description: provider }) }
    const [maker = "", ...rest] = model.split(": ")
    if (!isOne) return { ...choice, name: model, group: provider }
    return rest.length > 0 ? { ...choice, name: rest.join(": "), group: maker } : { ...choice, name: model }
  })
  const [grouped, alone] = [named.filter(({ group }) => group), named.filter(({ group }) => !group)]
  if (grouped.length === 0) return named
  const isAuto = ({ name }: Choice) => AUTO.test(name)
  const others = alone.filter((choice) => !isAuto(choice)).map((choice) => ({ ...choice, group: "Others" }))
  return [...alone.filter(isAuto), ...grouped, ...others]
}
