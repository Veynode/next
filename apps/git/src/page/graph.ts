import type { GitCommit } from "../git"

/** `lane`: how far to the right, from 0. `color`: the number of the line it belongs to. */
export type GraphLine = { lane: number; color: number }

/** What a commit's row shows of the graph. Every line of it goes on in the row below. */
export type GraphRow = {
  dot: GraphLine
  /** From the head of the row to the dot. */
  into: GraphLine[]
  /** Past the dot, from the head to the foot. */
  past: GraphLine[]
  /** From the dot to the foot. */
  out: GraphLine[]
}

/** Those of these commits that the one called `head` comes from, and that one. They come newest first. */
export function ancestorsOf(head: string | null, commits: Pick<GitCommit, "hash" | "parents">[]): Set<string> {
  const known = new Set(head === null ? [] : [head])
  for (const { hash, parents } of commits) if (known.has(hash)) for (const parent of parents) known.add(parent)
  return known
}

/** Draws which commit comes from which. They come newest first; a parent that came before its child has no line. */
export function graphOf(commits: Pick<GitCommit, "hash" | "parents">[]): GraphRow[] {
  /** Each line that is open below the last row, with the commit it leads to. */
  const lanes: ({ to: string; color: number } | undefined)[] = []
  const drawn = new Set<string>()
  let colors = 0
  const free = () => {
    const lane = lanes.indexOf(undefined)
    return lane === -1 ? lanes.length : lane
  }
  return commits.map(({ hash, parents }) => {
    const open = lanes.flatMap((line, lane) => (line ? [{ lane, ...line }] : []))
    const [into, past] = [true, false].map((here) =>
      open.filter(({ to }) => (to === hash) === here).map(({ lane, color }) => ({ lane, color })),
    ) as [GraphLine[], GraphLine[]]
    const dot = into[0] ?? { lane: free(), color: colors++ }
    for (const { lane } of into) lanes[lane] = undefined
    drawn.add(hash)
    const out = parents
      .filter((parent) => !drawn.has(parent))
      .map((parent, i) => {
        // The first one goes straight on. Another one may have a line already, which this one joins.
        const known = i === 0 ? -1 : lanes.findIndex((line) => line?.to === parent)
        const lane = i === 0 ? dot.lane : known === -1 ? free() : known
        const color = i === 0 ? dot.color : (lanes[lane]?.color ?? colors++)
        lanes[lane] = { to: parent, color }
        return { lane, color }
      })
    return { dot, into, past, out }
  })
}
