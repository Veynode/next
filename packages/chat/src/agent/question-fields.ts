import type { ElicitationPropertySchema, ElicitationSchema } from "@veynode/protocol"

type Choice = { value: string; label: string; description?: string | undefined }

/** One field of what an agent asks. */
export type Field = { name: string; label: string; description?: string | undefined; required: boolean } & (
  | { type: "text" }
  | { type: "number" }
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
  if (property.type === "boolean") return { type: "boolean" as const }
  if (property.type === "number" || property.type === "integer") return { type: "number" as const }
  if (property.type === "array") {
    const items = property.items as { enum?: string[]; anyOf?: Option[] } | undefined
    return { type: "choices" as const, choices: items?.anyOf?.map(choice) ?? items?.enum?.map(plain) ?? [] }
  }
  const { oneOf, enum: values } = property as { oneOf?: Option[] | null; enum?: string[] | null }
  const choices = oneOf?.map(choice) ?? values?.map(plain)
  return choices ? { type: "choice" as const, choices } : { type: "text" as const }
}
