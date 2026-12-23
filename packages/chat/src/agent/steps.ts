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

const NO_EDITS: FileEdit[] = []

/** The diffs in a call, also in one that failed. */
export const editsIn = ({ content }: Pick<ToolItem, "content">): FileEdit[] =>
  content.flatMap((part) => {
    if (part.type !== "diff") return []
    const leftOut = leftOutOf(part)
    return [{ path: part.path, oldText: part.oldText ?? null, newText: part.newText, ...(leftOut && { leftOut }) }]
  })

/** The files a call changed. One that failed changed none. */
export const editsOf = ({ item }: Step): FileEdit[] =>
  item.kind !== "tool" || item.status === "failed" ? NO_EDITS : editsIn(item)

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

const count = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`

/** What was done, in a few words: "Edited 6 files, ran 4 commands". And what did not come about. */
export function summaryOf(steps: Step[], cwd: string): { did: string; failed: string | undefined } {
  const calls = steps.flatMap(({ item, nested }) => (item.kind === "tool" ? [{ item, nested }] : []))
  const [edited, read] = [new Set<string>(), new Set<string>()]
  const times = { command: 0, search: 0, page: 0, agent: 0, tool: 0, failed: 0, declined: 0 }
  for (const { item, nested } of calls) {
    if (item.ask?.answer === "declined") {
      times.declined++
      continue
    }
    const failed = item.status === "failed"
    if (failed) times.failed++
    const edits = editsOf({ item, nested })
    const about = item.locations[0]?.path ?? item.title
    if (nested.length > 0) times.agent++
    else if (edits.length > 0) for (const { path } of edits) edited.add(path)
    else if (item.toolKind === "execute") times.command++
    else if (item.toolKind === "read") read.add(about)
    else if (item.toolKind === "search") times.search++
    else if (item.toolKind === "fetch") times.page++
    else if (item.toolKind === "edit" || item.toolKind === "delete" || item.toolKind === "move") {
      if (!failed) edited.add(about)
    } else times.tool++
  }
  const did = [
    edited.size && `edited ${count(edited.size, "file")}`,
    times.command && `ran ${count(times.command, "command")}`,
    read.size && `read ${count(read.size, "file")}`,
    times.search && (times.search === 1 ? "searched once" : `searched ${times.search} times`),
    times.page && `opened ${count(times.page, "page")}`,
    times.agent && `ran ${count(times.agent, "subagent")}`,
    times.tool && `used ${count(times.tool, "tool")}`,
  ]
    .filter(Boolean)
    .join(", ")
  const failed = [times.failed && `${times.failed} failed`, times.declined && `${times.declined} declined`]
    .filter(Boolean)
    .join(", ")
  return {
    // One call says itself what it was.
    did:
      calls.length === 1
        ? shorten(calls[0]!.item.title, cwd)
        : did
          ? did.charAt(0).toUpperCase() + did.slice(1)
          : count(calls.length, "step"),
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
  return { words: item ? shorten(item.title, cwd) : "", since: busy ? item?.startedAt : undefined }
}
