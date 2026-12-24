import { type LeftOut, leftOutOf, linesChanged } from "@veynode/protocol"

import type { ThoughtItem, TimelineItem, ToolItem } from "./timeline"

/** One thing an agent did on its way to its next words. */
export type Step = {
  item: ToolItem | ThoughtItem
  /** What a subagent did, when this call started one. */
  nested: TimelineItem[]
}

/** `leftOut`: the texts are not here, only what the line of the file says. */
export type FileEdit = { path: string; oldText: string | null; newText: string; leftOut?: LeftOut | undefined }

export const textOf = (item: ToolItem) =>
  item.content
    .flatMap((part) => (part.type === "content" && part.content.type === "text" ? [part.content.text] : []))
    .join("\n\n")

/** Paths in the session's folder, from that folder. */
export const shorten = (text: string, cwd: string) => text.replaceAll(`${cwd}/`, "")

/** What a call does. Of a command that is what it is for: most are too long to read in a line. */
export const wordsOf = ({ purpose, title }: ToolItem, cwd: string) => shorten(purpose ?? title, cwd)

/** The words about a file in three, with its folder in the middle: that is what a narrow line can do without. */
export function aroundFolder(words: string, path: string): [string, string, string] | undefined {
  // An agent on Windows writes a `\` where others write a `/`.
  const folder = path.slice(0, Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1)
  const at = folder ? words.indexOf(path) : -1
  return at === -1 ? undefined : [words.slice(0, at), folder, words.slice(at + folder.length)]
}

const NO_EDITS: FileEdit[] = []

/** The diffs in a call, also in one that failed. */
export const editsIn = ({ content }: Pick<ToolItem, "content">): FileEdit[] =>
  content.flatMap((part) => {
    if (part.type !== "diff") return []
    const leftOut = leftOutOf(part)
    return [{ path: part.path, oldText: part.oldText ?? null, newText: part.newText, ...(leftOut && { leftOut }) }]
  })

/** It failed, or was stopped before it was done, as where nobody allowed it: nothing says that it changed a file. */
export const cameToNothing = ({ status }: ToolItem) => status === "failed" || status === "stopped"

/** The files a call changed. */
export const editsOf = ({ item }: Step): FileEdit[] =>
  item.kind !== "tool" || cameToNothing(item) ? NO_EDITS : editsIn(item)

const countOf = ({ oldText, newText, leftOut }: FileEdit): LeftOut =>
  leftOut ?? { ...linesChanged(oldText, newText), before: oldText?.length ?? 0, after: newText.length }

/** Two edits of a file as one. Agents tell of the part they changed, not of the whole file. */
function join(first: FileEdit, then: FileEdit): FileEdit {
  const { path, oldText, newText } = first
  if (first.leftOut || then.leftOut) {
    // Without the texts, lines that were changed twice count twice.
    const [one, two] = [countOf(first), countOf(then)]
    const leftOut = {
      added: one.added + two.added,
      removed: one.removed + two.removed,
      before: one.before,
      after: two.after,
    }
    return { path, oldText, newText: "", leftOut }
  }
  // Written anew.
  if (then.oldText === null) return { path, oldText, newText: then.newText }
  // It goes on with what the first one wrote.
  if (then.oldText !== "" && newText.includes(then.oldText))
    return { path, oldText, newText: newText.replace(then.oldText, () => then.newText) }
  // Another part of the file.
  const end = (text: string) => (text === "" || text.endsWith("\n") ? text : `${text}\n`)
  return { path, oldText: end(oldText ?? "") + then.oldText, newText: end(newText) + then.newText }
}

/** The files the steps changed, each once, in the order they were first changed. */
export function filesOf(steps: Step[]): FileEdit[] {
  const files = new Map<string, FileEdit>()
  for (const edit of steps.flatMap(editsOf)) {
    const before = files.get(edit.path)
    files.set(edit.path, before ? join(before, edit) : edit)
  }
  return [...files.values()]
}

/** One line of what several steps open to: a file they changed, with all the calls that did, or a step. */
export type StepLine = { path: string; calls: ToolItem[]; step?: undefined } | { step: Step; path?: undefined }

/** Each file is there once, where it was changed first. */
export function linesOf(steps: Step[]): StepLine[] {
  const files = new Map<string, ToolItem[]>()
  return steps.flatMap((step): StepLine[] => {
    const { item } = step
    // What a subagent changed is inside its own line.
    const paths = step.nested.length > 0 ? [] : [...new Set(editsOf(step).map(({ path }) => path))]
    if (item.kind !== "tool" || paths.length === 0) return [{ step }]
    return paths.flatMap((path) => {
      const calls = files.get(path)
      if (calls) {
        calls.push(item)
        return []
      }
      const first = [item]
      files.set(path, first)
      return [{ path, calls: first }]
    })
  })
}

/** All that some calls changed in one file. */
export const editIn = (path: string) => (calls: ToolItem[]) =>
  filesOf(calls.map((item) => ({ item, nested: [] }))).find((file) => file.path === path)

/** What was done: the word for it, what one of them is called, and several. */
const KINDS = {
  edit: ["edited", "a file", "files"],
  command: ["ran", "a command", "commands"],
  read: ["read", "a file", "files"],
  search: ["ran", "a search", "searches"],
  page: ["opened", "a page", "pages"],
  agent: ["ran", "a subagent", "subagents"],
  tool: ["used", "a tool", "tools"],
} as const
type Kind = keyof typeof KINDS

/** With more kinds than this, the last ones are only counted. */
const MOST_KINDS = 4
/** A longer name of a file is cut in its middle: on a phone it would hide what else was done. */
const LONGEST_NAME = 20

function nameOf(path: string): string {
  const name = path.split("/").findLast(Boolean) ?? path
  return name.length > LONGEST_NAME ? `${name.slice(0, LONGEST_NAME - 11)}…${name.slice(-10)}` : name
}

/** What was done in a few words: "Edited store.ts, ran 4 commands". And what did not come about. */
export function summaryOf(steps: Step[], cwd: string): { did: string; failed: string | undefined } {
  const calls = steps.flatMap(({ item, nested }) => (item.kind === "tool" ? [{ item, nested }] : []))
  /** By kind: the paths of files, each once, or the calls. */
  const done = new Map<Kind, Set<string | ToolItem>>()
  const add = (kind: Kind, what: string | ToolItem) => done.set(kind, (done.get(kind) ?? new Set()).add(what))
  const times = { failed: 0, declined: 0 }
  for (const { item, nested } of calls) {
    if (item.ask?.answer === "declined") {
      times.declined++
      continue
    }
    if (item.status === "failed") times.failed++
    const edits = editsOf({ item, nested })
    const file = item.locations[0]?.path ?? item
    if (nested.length > 0) add("agent", item)
    else if (edits.length > 0) for (const { path } of edits) add("edit", path)
    else if (item.toolKind === "execute") add("command", item)
    else if (item.toolKind === "read") add("read", file)
    else if (item.toolKind === "search") add("search", item)
    else if (item.toolKind === "fetch") add("page", item)
    else if (item.toolKind === "edit" || item.toolKind === "delete" || item.toolKind === "move") {
      if (!cameToNothing(item)) add("edit", file)
    } else add("tool", item)
  }
  // Who writes a file has read it, and its name is there already.
  for (const file of done.get("edit") ?? []) done.get("read")?.delete(file)
  if (done.get("read")?.size === 0) done.delete("read")
  // Files that were written come first, the others in the order in which they happened.
  const kinds = [...done]
    .sort(([one], [other]) => Number(other === "edit") - Number(one === "edit"))
    .map(([kind, all]) => {
      const [first] = all
      const [did, one, several] = KINDS[kind]
      const name = all.size === 1 && typeof first === "string" ? nameOf(first) : undefined
      return { name, count: all.size, words: `${did} ${name ?? (all.size === 1 ? one : `${all.size} ${several}`)}` }
    })
  const written = kinds.splice(0, kinds.length > MOST_KINDS ? MOST_KINDS - 1 : MOST_KINDS)
  const others = kinds.reduce((sum, { count }) => sum + count, 0)
  const did = [...written.map(({ words }) => words), ...(others > 0 ? [`and ${others} more actions`] : [])].join(", ")
  const failed = [times.failed && `${times.failed} failed`, times.declined && `${times.declined} declined`]
    .filter(Boolean)
    .join(", ")
  // One call says itself what it was, unless that is a file.
  const only = calls.length === 1 && !written.some(({ name }) => name) ? calls[0] : undefined
  return {
    did: only ? wordsOf(only.item, cwd) : did ? did.charAt(0).toUpperCase() + did.slice(1) : `${calls.length} steps`,
    failed: failed || undefined,
  }
}

export const runs = ({ item }: Pick<Step, "item">) =>
  item.kind === "tool" ? item.status === "running" : item.endedAt === undefined

/** What it is at, and since when, or what it was at last. Without words it thinks. */
export function nowOf(steps: Step[], cwd: string): { words: string | undefined; since: number | undefined } {
  const last = steps.at(-1)
  if (last?.item.kind === "thought" && runs(last)) return { words: undefined, since: last.item.startedAt }
  const calls = steps.flatMap((step) => (step.item.kind === "tool" ? [{ item: step.item, busy: runs(step) }] : []))
  const { item, busy } = calls.findLast((call) => call.busy) ?? calls.at(-1) ?? {}
  return { words: item ? wordsOf(item, cwd) : "", since: busy ? item?.startedAt : undefined }
}
