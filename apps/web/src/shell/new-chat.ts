import { atom } from "jotai"

import { type Place, placeKey } from "../data/nodes"
import type { useAppNavigator } from "../navigation"

/** They came with the keyboard, and what they type next is for the composer there. */
export const writesAtOnceAtom = atom(false)

/** Leads to where a chat is started, with this agent of that computer chosen. */
export const startWith = (navigator: ReturnType<typeof useAppNavigator>, place: Place, agent: string) =>
  navigator.to("/new", {}, { search: { agent, on: placeKey(place) } })

/** Leads to where a chat is started, in the folder of this one and with its agent. */
export const startLike = (navigator: ReturnType<typeof useAppNavigator>, sessionId: string) =>
  navigator.to("/new", {}, { search: { like: sessionId } })

/** The same for a folder of that computer, with the agent that was started there last. */
export function startIn(navigator: ReturnType<typeof useAppNavigator>, { view }: Place, folder: string): void {
  const here = view.sessions.filter(({ cwd, noFolder }) => cwd === folder && !noFolder)
  const like = here.find(({ agent }) => agent !== undefined) ?? here[0]
  if (like) startLike(navigator, like.id)
}

/** What that is called in the menus of a folder. */
export const NEW_CHAT_HERE = "New chat here"

/** What `startLike` asked for. */
export const likeIn = (search: string): string | null => new URLSearchParams(search).get("like")

/** What `startWith` asked for. */
export function wantedIn(search: string): { agent: string; on: string } | undefined {
  const asked = new URLSearchParams(search)
  const [agent, on] = [asked.get("agent"), asked.get("on")]
  return agent && on !== null ? { agent, on } : undefined
}
