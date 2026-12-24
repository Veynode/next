import { type Place, placeKey } from "../data/nodes"
import type { useAppNavigator } from "../navigation"

/** Leads to where a chat is started, with this agent of that computer chosen. */
export const startWith = (navigator: ReturnType<typeof useAppNavigator>, place: Place, agent: string) =>
  navigator.to("/new", {}, { search: { agent, on: placeKey(place) } })

/** What `startWith` asked for. */
export function wantedIn(search: string): { agent: string; on: string } | undefined {
  const asked = new URLSearchParams(search)
  const [agent, on] = [asked.get("agent"), asked.get("on")]
  return agent && on !== null ? { agent, on } : undefined
}
