import { savedAtom, strings } from "../../shell/use-saved"

/** The order the person dragged the list into: its folders by their key, and the chats of a folder by their id. */
export type Order = { folders: string[]; chats: Record<string, string[]> }

export function readOrder(saved: unknown): Order {
  const { folders, chats } = (saved ?? {}) as { folders?: unknown; chats?: unknown }
  return {
    folders: strings(folders),
    chats: Object.fromEntries(Object.entries(chats ?? {}).map(([key, ids]) => [key, strings(ids)])),
  }
}

/** Kept on this device: the list has the chats of all computers, and no one of them knows the others'. */
export const orderAtom = savedAtom("chat-order", readOrder, true)

/** The folders whose chats are folded away, by their key. */
export const closedAtom = savedAtom("closed-folders", strings, true)

/** The chats under which those that they began are shown. */
export const unfoldedAtom = savedAtom("unfolded-chats", strings, true)

/** Those that were never placed come first, as they are given: they are the newest. */
export function inOrder(ids: string[], order: string[]): string[] {
  const placed = new Set(order)
  const there = new Set(ids)
  return [...ids.filter((id) => !placed.has(id)), ...order.filter((id) => there.has(id))]
}

/** The order after what is shown was put into another one. What is not there now stays behind what it was behind. */
export function reordered(order: string[], shown: string[]): string[] {
  const all = [...shown]
  order.forEach((id, i) => {
    if (!all.includes(id)) all.splice(i === 0 ? 0 : all.indexOf(order[i - 1]!) + 1, 0, id)
  })
  return all
}

/** Those that another one began come right after it. `under`: whose each of them is. */
export function nested(ids: string[], under: ReadonlyMap<string, string>): string[] {
  const below = new Map<string, string[]>()
  for (const id of ids) {
    const top = under.get(id)
    if (top !== undefined) below.set(top, [...(below.get(top) ?? []), id])
  }
  return ids.filter((id) => !under.has(id)).flatMap((id) => [id, ...(below.get(id) ?? [])])
}

const NONE: ReadonlyMap<string, string> = new Map()

/**
 * The order with one of them in another place, its ends included, or the very same one if that is where it is. One goes
 * with those `under` it, and those stay there.
 */
export function movedTo(ids: string[], id: string, place: number, under = NONE): string[] {
  const from = ids.indexOf(id)
  const to = Math.max(0, Math.min(ids.length - 1, place))
  if (from < 0 || from === to) return ids
  const now = nested(ids.toSpliced(from, 1).toSpliced(to, 0, id), under)
  return now.every((one, i) => one === ids[i]) ? ids : now
}
