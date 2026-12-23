import { type Place, placeKey } from "../../data/nodes"
import { offeredApps } from "../bench/offered-apps"

/** An App that the person can open without a chat. `detail`: what tells it from another one with the same title. */
export type Offered = { place: Place; server: string; tool: string; title: string; detail?: string }

export const keyOf = ({ place, server, tool }: Offered): string => `${placeKey(place)} ${server} ${tool}`

/**
 * The row as it stays: what comes later goes to its end, and what goes keeps its place. Where there was none, none comes:
 * it would move the chats. The very same as before when nothing came.
 */
export function rowOf(now: Offered[], before: Offered[] | undefined): Offered[] {
  if (!before) return now
  const known = new Set(before.map(keyOf))
  const coming = before.length === 0 ? [] : now.filter((one) => !known.has(keyOf(one)))
  return coming.length === 0 ? before : [...before, ...coming]
}

/** Those of all computers that are there. */
export function offeredBy(places: Place[]): Offered[] {
  const all = places.flatMap((place) =>
    place.view.status !== "online"
      ? []
      : offeredApps(place.view.servers, true).map(({ server, tool, title }): Offered => ({
          place,
          server,
          tool,
          title,
        })),
  )
  return all.map((one) => {
    const others = all.filter((other) => other !== one && other.title === one.title)
    if (others.length === 0) return one
    return { ...one, detail: others.some(({ place }) => place === one.place) ? one.server : one.place.name }
  })
}
