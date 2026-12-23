import { useEffect, useRef, useState } from "react"

import type { GitLog, GitLogOf } from "../git"
import { ask } from "./store"

/** As many are read at a time. */
const PAGE = 100
/** So many come in one answer. */
const MOST = 2000
const AGAIN_MS = 3000

type Loaded = GitLog & { of: string; version: string }

/** The commits of a history, from its start. `version`: another one means that they may be others now. */
export function useHistory({ ref, path, query }: GitLogOf, version: string) {
  const of = JSON.stringify({ ref, path, query })
  const [loaded, setLoaded] = useState<Loaded>()
  const [failed, setFailed] = useState<{ error: string; times: number }>()
  const same = loaded?.of === of
  const current = same && loaded.version === version
  // Who has scrolled far stays where they are.
  const most = same ? Math.min(Math.max(loaded.commits.length, PAGE), MOST) : PAGE
  const times = failed?.times
  useEffect(() => {
    if (current) return
    let here = true
    let again: ReturnType<typeof setTimeout> | undefined
    ask<GitLog>("log", { ...(JSON.parse(of) as GitLogOf), skip: 0, most }).then(
      (log) => {
        if (!here) return
        setLoaded({ ...log, of, version })
        setFailed(undefined)
      },
      (error: Error) => {
        if (here)
          again = setTimeout(() => setFailed({ error: error.message, times: (times ?? 0) + 1 }), times ? AGAIN_MS : 0)
      },
    )
    return () => {
      here = false
      clearTimeout(again)
    }
  }, [of, version, current, most, times])

  const adding = useRef<Loaded>(undefined)
  const more = () => {
    if (!current || !loaded.more || adding.current === loaded) return
    adding.current = loaded
    const { commits } = loaded
    ask<GitLog>("log", { ...(JSON.parse(of) as GitLogOf), skip: commits.length, most: PAGE })
      .then(
        (next) =>
          setLoaded((now) => (now === loaded ? { ...now, ...next, commits: [...commits, ...next.commits] } : now)),
        // The next time the end is seen.
        () => undefined,
      )
      .finally(() => {
        if (adding.current === loaded) adding.current = undefined
      })
  }
  /** What was found before stays until there is something else. */
  return { log: loaded, version: loaded?.version, busy: !same, error: failed?.error, more }
}
