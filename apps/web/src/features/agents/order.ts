import { savedAtom } from "../../shell/use-saved"

/** The order the person dragged the list into: its folders by their key, and the chats of a folder by their id. */
export type Order = { folders: string[]; chats: Record<string, string[]> }

const strings = (saved: unknown) =>
  Array.isArray(saved) ? (saved as unknown[]).filter((one) => typeof one === "string") : []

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

/** The order with one of them in another place, its ends included, or the very same one if that is where it is. */
export function movedTo(ids: string[], id: string, place: number): string[] {
  const from = ids.indexOf(id)
  const to = Math.max(0, Math.min(ids.length - 1, place))
  return from < 0 || from === to ? ids : ids.toSpliced(from, 1).toSpliced(to, 0, id)
}
