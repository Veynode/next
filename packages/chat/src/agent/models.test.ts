import { expect, test } from "bun:test"

import type { Select } from "./choices"
import { modelsOf } from "./models"

const model = (currentValue: string, options: [value: string, name: string, description?: string][]): Select => ({
  id: "model",
  name: "Model",
  category: "model",
  type: "select",
  currentValue,
  options: options.map(([value, name, description]) => ({ value, name, description: description ?? null })),
})
const CLAUDE: [string, string, string?][] = [
  ["default", "Default (recommended)", "Opus 5.5"],
  ["fable", "Fable 5.2"],
  ["haiku", "Haiku 5.5"],
  ["opus", "Opus 5.5"],
  ["sonnet", "Sonnet 5.5"],
  ["claude-opus-5", "Opus 5"],
  ["claude-sonnet-5", "Sonnet 5"],
]

test("the default is the model it stands for, and older models are apart", () => {
  const { value, name, first, more } = modelsOf(model("default", CLAUDE))
  expect([value, name]).toEqual(["default", "Opus 5.5"])
  expect(first.map((choice) => choice.name)).toEqual(["Fable 5.2", "Haiku 5.5", "Opus 5.5", "Sonnet 5.5"])
  expect(first[2]).toEqual({ value: "default", name: "Opus 5.5", note: "Default" })
  expect(more.map((choice) => choice.name)).toEqual(["Opus 5", "Sonnet 5"])
  expect(modelsOf(model("opus", CLAUDE)).value).toBe("default")
  expect(modelsOf(model("claude-opus-5", CLAUDE)).name).toBe("Opus 5")
})

test("a default that stands for no model in the list stays as it is", () => {
  const { name, first, more } = modelsOf(model("default", [CLAUDE[0]!, CLAUDE[1]!]))
  expect(name).toBe("Default (recommended)")
  expect(first).toEqual([
    { value: "default", name: "Default (recommended)", description: "Opus 5.5" },
    { value: "fable", name: "Fable 5.2" },
  ])
  expect(more).toEqual([])
})

test("a very long list is searched, and the menu itself has the chosen one", () => {
  const many = Array.from({ length: 170 }, (_, i): [string, string] => [`lab/m${i}`, `Lab / Model ${i}`])
  const { name, first, more, search } = modelsOf(model("lab/m99", many))
  expect(search).toBe(true)
  expect(name).toBe("Model 99")
  expect(first).toEqual([{ value: "lab/m99", name: "Model 99", description: "Lab" }])
  expect(more).toHaveLength(170)
})
