import { createContext, useContext, useState } from "react"

/**
 * What the person did to a row: which lines are open, what is filled in. A row leaves the page when it is
 * scrolled away, so this is kept outside of it.
 */
export type Kept = {
  values: Map<string, unknown>
  /** Something is kept now: the row is no longer as high as what is in it says. */
  onChange: () => void
}

export const KeptContext = createContext<Kept | null>(null)

/** `useState`, for a row that comes back as it was left. */
export function useKept<T>(name: string, first: T): [T, (next: T | ((before: T) => T)) => void] {
  const kept = useContext(KeptContext)
  const [value, setValue] = useState(() => (kept?.values.has(name) ? (kept.values.get(name) as T) : first))
  return [
    value,
    (next) => {
      // Not `value`: something else in the same event may have changed it.
      const before = kept?.values.has(name) ? (kept.values.get(name) as T) : value
      const now = typeof next === "function" ? (next as (before: T) => T)(before) : next
      setValue(now)
      kept?.values.set(name, now)
      kept?.onChange()
    },
  ]
}
