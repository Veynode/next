import type { ChatEdit, Timeline, ToolItem } from "@veynode/chat/log"
import { inFolder, type LeftOut, leftOutOf, linesChanged } from "@veynode/protocol"

/** A file the agent changed in a chat, as its line says it. `version`: another one has other texts. */
export type ChatFile = { path: string; isNew: boolean; added: number; deleted: number; version: string }

type Edit = ChatEdit & { path: string; leftOut: LeftOut | undefined; more: number | undefined }

/** The calls that changed files, in order. The texts of a long edit are left out of them. */
export const editingCalls = ({ items }: Timeline): ToolItem[] =>
  items.filter(
    (item): item is ToolItem =>
      item.kind === "tool" && item.status === "completed" && item.content.some(({ type }) => type === "diff"),
  )

/** Each edit the agent said it made, in order. Paths in the chat's folder start there. */
function* editsIn(calls: ToolItem[], cwd: string): Generator<Edit> {
  for (const { content, more } of calls) {
    for (const part of content) {
      if (part.type !== "diff") continue
      const path = inFolder(part.path, cwd)
      yield { path, oldText: part.oldText ?? null, newText: part.newText, leftOut: leftOutOf(part), more }
    }
  }
}

/** An agent tells of the part it changed, not of the whole file. One that changes what another wrote is part of that. */
function joined(edits: Edit[]): Edit[] {
  const all: Edit[] = []
  for (const edit of edits) {
    const { oldText } = edit
    const at = edit.leftOut || !oldText ? -1 : all.findLastIndex((one) => !one.leftOut && one.newText.includes(oldText))
    const into = all[at]
    if (!into) {
      all.push(edit)
      continue
    }
    const newText = into.newText.replace(oldText ?? "", () => edit.newText)
    // It is as it was: also a file that was made and deleted.
    if (newText === (into.oldText ?? "")) all.splice(at, 1)
    else all[at] = { ...edit, oldText: into.oldText, newText }
  }
  return all.filter(({ oldText, newText, leftOut }) => leftOut || oldText !== newText)
}

const lengthsOf = ({ oldText, newText, leftOut }: Edit) =>
  leftOut ?? { before: oldText?.length ?? 0, after: newText.length }

/**
 * The files the agent said it changed in a chat, in the order it came to them. Of long edits only the counts are here,
 * so a line that two of them changed counts twice.
 */
export function filesChanged(calls: ToolItem[], cwd: string): ChatFile[] {
  const files = new Map<string, Edit[]>()
  for (const edit of editsIn(calls, cwd)) {
    const known = files.get(edit.path)
    if (known) known.push(edit)
    else files.set(edit.path, [edit])
  }
  return [...files].flatMap(([path, all]) => {
    const edits = joined(all)
    const [first] = edits
    if (!first) return []
    const { before, after } = lengthsOf(first)
    const counts = edits.map(({ oldText, newText, leftOut }) => leftOut ?? linesChanged(oldText, newText))
    const added = counts.reduce((sum, one) => sum + one.added, 0)
    const deleted = counts.reduce((sum, one) => sum + one.removed, 0)
    const long = all.map(lengthsOf).reduce((sum, one) => sum + one.before + 2 * one.after, 0)
    const more = all.findLast((edit) => edit.more !== undefined)?.more
    const version = [all.length, long, added, deleted, more].join(" ")
    return [{ path, isNew: before === 0 && after > 0, added, deleted, version }]
  })
}

/** The files the agent changed in a chat, the one it changed last first. One it emptied may as well be deleted. */
export function lastChanged(calls: ToolItem[], cwd: string): string[] {
  const files = new Set<string>()
  for (const { path, newText, leftOut } of editsIn(calls, cwd)) {
    files.delete(path)
    if ((leftOut?.after ?? newText.length) > 0) files.add(path)
  }
  return [...files].reverse()
}

/** What the agent changed in one file. The calls have their long texts. */
export const editsOf = (calls: ToolItem[], cwd: string, path: string): ChatEdit[] =>
  joined([...editsIn(calls, cwd)].filter((edit) => edit.path === path)).map(({ oldText, newText }) => ({
    oldText,
    newText,
  }))

/**
 * The files the agent wrote whole in a chat, the last one first. What a command did to one is not known. How long a
 * text is says enough for this: at nothing the file was deleted.
 */
export function outputsOf(calls: ToolItem[], cwd: string): string[] {
  const files = new Map<string, number>()
  for (const { path, oldText, newText, leftOut } of editsIn(calls, cwd)) {
    const { before, after } = leftOut ?? { before: oldText?.length ?? 0, after: newText.length }
    const long = files.get(path)
    if (before === 0) {
      files.delete(path)
      files.set(path, after)
    }
    // A longer part than is known of the file is from what somebody else wrote in it.
    else if (long !== undefined && before <= long) files.set(path, long + after - before)
  }
  return [...files].flatMap(([path, long]) => (long > 0 ? [path] : [])).reverse()
}

/** The text of one of them, with the later edits. The calls that changed it have their long texts. */
export function outputText(calls: ToolItem[], cwd: string, output: string): string | undefined {
  let text: string | undefined
  for (const { path, oldText, newText } of editsIn(calls, cwd)) {
    if (path !== output) continue
    text = oldText ? text?.replace(oldText, () => newText) : newText
  }
  return text
}

/** The calls that changed one file. */
export const callsOn = (calls: ToolItem[], cwd: string, path: string): ToolItem[] =>
  calls.filter((call) => [...editsIn([call], cwd)].some((edit) => edit.path === path))
