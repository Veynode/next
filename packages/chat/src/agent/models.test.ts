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

const many = (name: (i: number) => string) =>
  Array.from({ length: 170 }, (_, i): [string, string] => [`lab${i % 2}/m${i}`, name(i)])

test("a very long list is searched, by provider, and the menu itself has the chosen one", () => {
  const { name, first, more, search } = modelsOf(
    model(
      "lab1/m99",
      many((i) => `Lab ${i % 2} / Model ${i}`),
    ),
  )
  expect(search).toBe(true)
  expect(name).toBe("Model 99")
  expect(first).toEqual([{ value: "lab1/m99", name: "Model 99", description: "Lab 1" }])
  expect(more).toHaveLength(170)
  expect(more[1]).toEqual({ value: "lab1/m1", name: "Model 1", group: "Lab 1" })
})

test("of one provider they are by who made them, and those that choose by themselves come first", () => {
  const all: [string, string][] = [
    ["kilo/amazon", "Kilo Gateway/Amazon Ergo"],
    ...many((i) => `Kilo Gateway/Lab ${i % 2}: Model ${i}`),
    ["kilo/free", "Kilo Gateway/Auto Free"],
  ]
  const { name, first, more } = modelsOf(model("lab1/m99", all))
  expect(name).toBe("Model 99")
  expect(first).toEqual([
    { value: "lab1/m99", name: "Model 99", description: "Lab 1" },
    { value: "kilo/free", name: "Auto Free" },
  ])
  expect(more[0]).toEqual({ value: "kilo/free", name: "Auto Free" })
  expect(more[1]).toEqual({ value: "lab0/m0", name: "Model 0", group: "Lab 0" })
  expect(more.at(-1)).toEqual({ value: "kilo/amazon", name: "Amazon Ergo", group: "Others" })
  expect(modelsOf(model("kilo/free", all)).first).toHaveLength(1)
})

test("a slash in a name is only one of a provider's when the model's id has it too", () => {
  expect(modelsOf(model("a", [["a", "Fast/cheap"]])).name).toBe("Fast/cheap")
})
