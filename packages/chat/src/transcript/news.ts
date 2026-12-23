/** `news`: it is, or so many things in it are. */
type Row = { id: string; news: boolean | number }

/** What a reader had before them: how many news, from the first one there was. */
export type Seen = { from: string; news: number }

const countIn = (rows: Row[]) => rows.reduce((sum, { news }) => sum + Number(news), 0)

export const seenIn = (rows: Row[]): Seen | undefined => rows[0] && { from: rows[0].id, news: countIn(rows) }

/** How many came since. Not older rows that were put before the others, but one that has become news in its place. */
export function newsSince(rows: Row[], seen: Seen | undefined): number {
  const from = seen ? rows.findIndex(({ id }) => id === seen.from) : -1
  return seen && from >= 0 ? Math.max(0, countIn(rows.slice(from)) - seen.news) : 0
}
