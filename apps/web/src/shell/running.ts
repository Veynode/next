import { type BackgroundTask, type BenchTab, canRun, type Session } from "@veynode/protocol"

import { isPlaceHeld, type Place } from "../data/nodes"

/** What runs beside one chat, with its side chats, or among the tabs that belong to none. */
export type RunningGroup = {
  /** The id of the chat, or of the session that has the tabs of none. */
  id: string
  place: Place
  /** Undefined: these belong to no chat. */
  session: Session | undefined
  /** With the session each is of: a side chat has tasks of its own. */
  tasks: { sessionId: string; task: BackgroundTask }[]
  tabs: { sessionId: string; tab: BenchTab }[]
}

/** Whether one of the computers says what runs there. */
export const hasRunning = (places: Place[]) => places.some(({ view }) => view.running !== undefined)

/** What runs on all computers that are there: the tabs that belong to no chat first, then by chat, the newest first. */
export function runningOn(places: Place[]): RunningGroup[] {
  const alone: RunningGroup[] = []
  const byChat = new Map<string, RunningGroup>()
  for (const place of places) {
    const { running, global, sessions, sides } = place.view
    if (!running || !isPlaceHeld(place)) continue
    const open = global?.bench.tabs.filter(canRun) ?? []
    if (global && open.length > 0) {
      const { id } = global.session
      alone.push({ id, place, session: undefined, tasks: [], tabs: open.map((tab) => ({ sessionId: id, tab })) })
    }
    const find = (id: string | undefined) => [...sessions, ...sides].find((one) => one.id === id)
    for (const { sessionId, tasks, tabs } of running) {
      const own = find(sessionId)
      // It is gone, or is being taken away.
      if (!own || tasks.length + tabs.length === 0) continue
      const session = find(own.parentSessionId) ?? own
      const group = byChat.get(session.id) ?? { id: session.id, place, session, tasks: [], tabs: [] }
      group.tasks.push(...tasks.map((task) => ({ sessionId, task })))
      group.tabs.push(...tabs.map((tab) => ({ sessionId, tab })))
      byChat.set(session.id, group)
    }
  }
  return [...alone, ...[...byChat.values()].toSorted((a, b) => b.session!.createdAt - a.session!.createdAt)]
}

export const countRunning = (groups: RunningGroup[]): number =>
  groups.reduce((sum, { tasks, tabs }) => sum + tasks.length + tabs.length, 0)
