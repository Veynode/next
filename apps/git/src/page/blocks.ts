import { type DiffLine, fileDiff } from "@veynode/ui"

import type { GitBlock, GitChanges, GitFile, GitPart, GitStatus, GitText } from "../git"
import type { View } from "./store"

/** Changed lines that follow each other. */
export type Block = GitBlock & {
  /** The places of its lines in the diff. */
  from: number
  to: number
  /** What is in them, which it keeps when the file changes elsewhere. */
  key: string
}

/** The changes in a diff, one after the other. */
export function blocksOf(lines: DiffLine[]): Block[] {
  const blocks: Block[] = []
  const times = new Map<string, number>()
  let [old, now] = [0, 0]
  for (let i = 0; i < lines.length;) {
    if (lines[i]!.kind === "context") {
      i++
      old++
      now++
      continue
    }
    const [from, oldFrom, newFrom] = [i, old, now]
    let text = ""
    for (; i < lines.length && lines[i]!.kind !== "context"; i++) {
      const { kind, text: line } = lines[i]!
      if (kind === "del") old++
      else now++
      text += `${kind === "del" ? "-" : "+"}${line}\n`
    }
    // The same change may be there twice.
    const time = times.get(text) ?? 0
    times.set(text, time + 1)
    blocks.push({ from, to: i, old: [oldFrom, old], new: [newFrom, now], key: time === 0 ? text : `${text}${time}` })
  }
  return blocks
}

type Left = Pick<View, "left" | "leftBlocks">

/** A change of a file goes into the commit, or stays out of it. */
export function choose({ left, leftBlocks }: Left, path: string, blocks: Block[], at: number, into: boolean): Left {
  const all = blocks.map(({ key }) => key)
  const before = leftBlocks.get(path) ?? []
  const out = all.filter((key, i) => (i === at ? !into : left.has(path) || before.includes(key)))
  return chooseFile({ left, leftBlocks }, path, out.length < all.length, out)
}

/** All of a file goes into the commit, or nothing of it; or `out` stays out. */
export function chooseFile({ left, leftBlocks }: Left, path: string, into: boolean, out: string[] = []): Left {
  const [files, blocks] = [new Set(left), new Map(leftBlocks)]
  files.delete(path)
  blocks.delete(path)
  if (!into) files.add(path)
  else if (out.length > 0) blocks.set(path, out)
  return { left: files, leftBlocks: blocks }
}

/** What of a file goes into the commit when these changes stay out: some of it, or nothing. `gone`: those not in it. */
export function partOf({ path, version }: GitFile, text: GitText, out: readonly string[]) {
  if (!("oldText" in text)) throw new Error(`${path} can only be committed as a whole`)
  const all = blocksOf(fileDiff(text.oldText, text.newText).lines)
  const into = all.filter(({ key }) => !out.includes(key))
  const part: GitPart = { path, version, blocks: into.map(({ old, new: now }) => ({ old, new: now })) }
  return { part: into.length > 0 ? part : undefined, gone: out.filter((key) => !all.some((one) => one.key === key)) }
}

/** Nothing is left out. Of a list that was cut nobody sees whether one of the others is. */
export const takesAll = ({ left, leftBlocks }: Left, { files, total }: GitChanges) =>
  files.length < total
    ? left.size === 0 && leftBlocks.size === 0
    : !files.some(({ path }) => left.has(path) || leftBlocks.has(path))

/**
 * What was left out stays out until there is another commit without it. Before that it may only be away, as while an
 * agent stashes it; and when the list is cut it may be further down.
 */
export function stillLeft(
  { left, leftBlocks }: Left,
  before: GitStatus | null | undefined,
  status: GitStatus | null,
): Left {
  const { files, total } = status?.uncommitted ?? { files: [], total: 0 }
  if (files.length < total || before?.commit === status?.commit) return { left, leftBlocks }
  const listed = new Set(files.map(({ path }) => path))
  return {
    left: new Set([...left].filter((path) => listed.has(path))),
    leftBlocks: new Map([...leftBlocks].filter(([path]) => listed.has(path))),
  }
}
