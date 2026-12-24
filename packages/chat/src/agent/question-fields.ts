import type { ElicitationPropertySchema, ElicitationSchema } from "@veynode/protocol"

type Choice = { value: string; label: string; description?: string | undefined }

export type Value = string | number | boolean | string[]
export type Values = Record<string, Value>

/** One field of what an agent asks. `first`: what is in it before the person does anything. */
export type Field = {
  name: string
  label: string
  description?: string | undefined
  required: boolean
  first?: Value | undefined
} & (
  | { type: "text" }
  | { type: "number"; whole: boolean; min?: number | undefined; max?: number | undefined }
  | { type: "boolean" }
  /** One of them, or any number of them. */
  | { type: "choice" | "choices"; choices: Choice[] }
)

type Option = { const: string; title: string; description?: string | null }
const choice = (option: Option): Choice => ({
  value: option.const,
  label: option.title,
  description: option.description ?? undefined,
})
const plain = (value: string): Choice => ({ value, label: value })

/** The fields of ACP's question schema, a flat object of simple values. */
export function fieldsOf(schema: ElicitationSchema): Field[] {
  return Object.entries(schema.properties ?? {}).map(([name, property]) => ({
    name,
    label: typeof property.title === "string" && property.title ? property.title : name,
    description: typeof property.description === "string" ? property.description : undefined,
    required: schema.required?.includes(name) ?? false,
    ...typeOf(property),
  }))
}

function typeOf(property: ElicitationPropertySchema) {
  if (property.type === "boolean") return { type: "boolean" as const, first: property.default === true }
  if (property.type === "number" || property.type === "integer") {
    const {
      minimum,
      maximum,
      default: first,
    } = property as { [key in "minimum" | "maximum" | "default"]?: number | null }
    const range = { min: minimum ?? undefined, max: maximum ?? undefined }
    return { type: "number" as const, whole: property.type === "integer", ...range, first: first ?? undefined }
  }
  if (property.type === "array") {
    const { items, default: first } = property as { items?: { enum?: string[]; anyOf?: Option[] }; default?: string[] }
    const choices = items?.anyOf?.map(choice) ?? items?.enum?.map(plain) ?? []
    return { type: "choices" as const, choices, first: first?.filter((one) => isIn(choices, one)) }
  }
  type Said = { oneOf?: Option[] | null; enum?: string[] | null; default?: string | null }
  const { oneOf, enum: values, default: said } = property as Said
  const first = said ?? undefined
  const choices = oneOf?.map(choice) ?? values?.map(plain)
  if (!choices) return { type: "text" as const, first }
  return { type: "choice" as const, choices, first: first !== undefined && isIn(choices, first) ? first : undefined }
}

const isIn = (choices: Choice[], value: string) => choices.some((one) => one.value === value)
