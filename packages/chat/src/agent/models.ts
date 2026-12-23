import { type Choice, choicesOf, type Select } from "./choices"

/** An agent names its current models first. With more than this many, the older ones have a menu of their own. */
const FIRST = 4
/** With more than this many, their order says nothing: they are searched, and only the chosen one is in the menu itself. */
const MANY = 20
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
  const choices: Choice[] = all
    .flatMap(({ value, name, description }): Choice[] => {
      // Which model it is, is only in what the agent says about it.
      if (!same || !usual) return [value === DEFAULT ? { value, name, description } : { value, name }]
      if (value === DEFAULT) return []
      return value === same.value ? [{ value: DEFAULT, name, note: "Default" }] : [{ value, name }]
    })
    .map(withProvider)
  const value = option.currentValue === same?.value ? DEFAULT : option.currentValue
  const chosen = choices.find((choice) => choice.value === value)
  const name = chosen?.name ?? value
  if (choices.length > MANY) return { value, name, first: chosen ? [chosen] : [], more: choices, search: true }
  // Not a menu for one model.
  const cut = choices.length > FIRST + 1 ? FIRST : choices.length
  return { value, name, first: choices.slice(0, cut), more: choices.slice(cut), search: false }
}

/** OpenCode puts the provider first, "Anthropic / Claude Opus 5.5": too long for a line, and the model is what is chosen. */
function withProvider(choice: Choice): Choice {
  const [provider, ...model] = choice.name.split(" / ")
  return model.length > 0 ? { ...choice, name: model.join(" / "), description: provider } : choice
}
