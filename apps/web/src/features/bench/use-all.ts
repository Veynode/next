import { useQuery } from "@tanstack/react-query"
import { isAbout, type Timeline } from "@veynode/chat/log"
import type { Params } from "@veynode/protocol"
import { useEffect, useMemo, useRef } from "react"

import { useSession } from "../../data/node"
import { pickQuery } from "./queries"

type What = Params<"session/pick">["what"]

/**
 * A chat for what needs all of it that is about one thing: its page has only the last part of a long one. `ready`: all
 * of that is here.
 */
export function useAll(sessionId: string, what: What): { all: Timeline; ready: boolean; error: Error | null } {
  const { timeline, loaded } = useSession(sessionId)
  const { earlier, cut, missing = 0 } = timeline
  /** All of it as it was last. When the page lets go of more, that is still here until the answer. */
  const last = useRef<{ sessionId: string; all: Timeline }>(undefined)
  const known = last.current?.sessionId === sessionId ? last.current.all : undefined
  // Nothing was said between the two that neither has: the node is not asked for it once more.
  const isKnown = known !== undefined && known.seq >= (cut ? missing : (earlier?.seq ?? 0) - 1)
  const isPart = earlier !== undefined || cut !== undefined
  const { data, error } = useQuery({ ...pickQuery(sessionId, timeline, what), enabled: isPart && !isKnown })
  const from = isKnown ? known : (data ?? known)
  const all = useMemo(() => {
    if (!from || (!earlier && !cut)) return timeline
    const { items } = timeline
    const others = from.items.filter(isAbout[what])
    const end = cut ? (items.at(-1)?.seq ?? 0) : Number.POSITIVE_INFINITY
    return {
      ...timeline,
      // What came since is in neither.
      seq: cut ? (from === known ? known.seq : missing) : timeline.seq,
      items: [
        ...others.filter(({ seq }) => earlier && seq < earlier.seq),
        ...items,
        ...others.filter(({ seq }) => seq > end),
      ],
    }
  }, [timeline, earlier, cut, missing, from, known, what])
  // Of one whose end is left out there may be more by now: until the answer it is as it was.
  const isAll = loaded && (!isPart || data !== undefined || isKnown || (cut !== undefined && known !== undefined))
  useEffect(() => {
    if (isAll) last.current = { sessionId, all }
  }, [isAll, sessionId, all])
  return { all, ready: isAll, error: isAll ? null : error }
}
