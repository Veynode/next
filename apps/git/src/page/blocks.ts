import { type DiffLine, fileDiff } from "@veynode/ui"

import type { GitBlock, GitChanges, GitFile, GitPart, GitStatus, GitText } from "../git"
import type { View } from "./store"

/** Changed lines that follow each other. */
export type Block = GitBlock & {
  /** The places of its lines in the diff. */
  from: number
  to: number
  /** Each of its lines by itself. */
  lines: GitBlock[]
  /** What is in them, which it keeps when the file changes elsewhere. */
  key: string
}

/** One line of it. That of the change begins with a sign, never with a number. */
const keyOf = ({ key }: Block, line: number) => `${line}${key}`

/** The changes in a diff, one after the other. */
export function blocksOf(lines: DiffLine[]): Block[] {
  const blocks: Block[] = []
  let [old, now] = [0, 0]
  for (let i = 0; i < lines.length;) {
    if (lines[i]!.kind === "context") {
      i++
      old++
      now++
      continue
    }
    const [from, oldFrom, newFrom] = [i, old, now]
    const single: GitBlock[] = []
    let text = ""
    /** Where the last removed lines began, and how many were added since. */
    let [removed, added] = [old, 0]
    for (; i < lines.length && lines[i]!.kind !== "context"; i++) {
      const { kind, text: line } = lines[i]!
      if (kind === "del") {
        if (added > 0) [removed, added] = [old, 0]
        single.push({ old: [old, old + 1], new: [now, now] })
        old++
      } else {
        // The first of them is for the first that was removed, and stands there when the others stay as they were.
        const place = Math.min(removed + ++added, old)
        single.push({ old: [place, place], new: [now, now + 1] })
        now++
      }
      text += `${kind === "del" ? "-" : "+"}${line}\n`
    }
    blocks.push({ from, to: i, old: [oldFrom, old], new: [newFrom, now], lines: single, key: text })
  }
  // The same change may be there twice. With another one of them nobody can tell which is which: then none is known.
  const same = new Map<string, Block[]>()
  for (const block of blocks) same.set(block.key, [...(same.get(block.key) ?? []), block])
  for (const [text, all] of same)
    if (all.length > 1) for (const [i, block] of all.entries()) block.key = `${text}${i + 1}/${all.length}`
  return blocks
}

/** Which lines of a change stay out, by their number in it. `out`: what stays out of its file. */
export const outOf = (block: Block, out: readonly string[]): number[] =>
  block.lines.flatMap((_, i) => (out.includes(block.key) || out.includes(keyOf(block, i)) ? [i] : []))

type Left = Pick<View, "left" | "leftBlocks">
type Chosen = {
  /** Which of the changes, and which of its lines if not all. */
  at: number
  line?: number | undefined
  into: boolean
}

/** A change of a file, or a line of one, goes into the commit or stays out of it. */
export function choose({ left, leftBlocks }: Left, path: string, blocks: Block[], { at, line, into }: Chosen): Left {
  const before = left.has(path) ? blocks.map(({ key }) => key) : (leftBlocks.get(path) ?? [])
  const out = blocks.flatMap((block, b) => {
    const were = outOf(block, before)
    const all = block.lines.map((_, i) => i)
    const now = b !== at ? were : all.filter((i) => (line === undefined || line === i ? !into : were.includes(i)))
    return now.length === all.length ? [block.key] : now.map((i) => keyOf(block, i))
  })
  const nothing = blocks.every(({ key }) => out.includes(key))
  return chooseFile({ left, leftBlocks }, path, !nothing, out)
}

/** What becomes of a place where two versions differ. */
export type Side = "ours" | "theirs" | "both"

/** Where the lines of theirs go in a file that is ours but for them. Of both ours are first. */
export const sidesOf = (blocks: Block[], sides: ReadonlyMap<string, Side>): GitBlock[] =>
  blocks.flatMap(({ key, old: [from, to], new: theirs }): GitBlock[] => {
    const side = sides.get(key)
    return side === "theirs" || side === "both" ? [{ old: [side === "both" ? to : from, to], new: theirs }] : []
  })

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
export function partOf(
  { path, version }: GitFile,
  text: GitText,
  out: readonly string[],
): { part: GitPart | undefined; gone: string[] } {
  if (!("oldText" in text)) throw new Error(`${path} can only be committed as a whole`)
  const all = blocksOf(fileDiff(text.oldText, text.newText).lines)
  const into = all.flatMap((block): GitBlock[] => {
    const stay = outOf(block, out)
    if (stay.length === 0) return [{ old: block.old, new: block.new }]
    // By their place in the file. What was added for a line stands before the next one that was removed.
    const added = ({ old: [from, to] }: GitBlock) => (from === to ? 0 : 1)
    return block.lines
      .filter((_, i) => !stay.includes(i))
      .toSorted((a, b) => a.old[0] - b.old[0] || added(a) - added(b))
  })
  const isGone = (key: string) => !all.some((block) => block.key === key.replace(/^\d+/, ""))
  return { part: into.length > 0 ? { path, version, blocks: into } : undefined, gone: out.filter(isGone) }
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
