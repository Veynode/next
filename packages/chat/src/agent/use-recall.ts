import { type KeyboardEvent, useRef } from "react"

import { recalled } from "./recalled"

type Browsing = { all: string[]; at: number; draft: string }

/**
 * The arrows go through what was asked before, as in a terminal: up from the start of the words, and then on for as long
 * as nothing is changed. Past the last one is what was being written.
 */
export function useRecall(load: (() => Promise<string[]>) | undefined, put: (words: string) => void) {
  const browsing = useRef<Browsing>(undefined)
  const loading = useRef(false)

  return (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const { key, shiftKey, altKey, ctrlKey, metaKey, currentTarget: field } = event
    const isUp = key === "ArrowUp"
    if (!load || (!isUp && key !== "ArrowDown") || shiftKey || altKey || ctrlKey || metaKey) return
    const { value, selectionStart: from, selectionEnd: to } = field
    if (from !== to) return
    const now = browsing.current
    if (now && now.all[now.at] === value) {
      // They went into the words, to change them.
      if (from !== value.length && !(isUp && from === 0)) return
      event.preventDefault()
      const at = now.at + (isUp ? -1 : 1)
      if (at < 0) return
      browsing.current = at < now.all.length ? { ...now, at } : undefined
      return put(now.all[at] ?? now.draft)
    }
    if (!isUp || from !== 0) return
    event.preventDefault()
    if (loading.current) return
    loading.current = true
    load()
      .then((prompts) => {
        const all = recalled(prompts)
        // They typed on meanwhile.
        if (all.length === 0 || field.value !== value) return
        browsing.current = { all, at: all.length - 1, draft: value }
        put(all.at(-1)!)
      })
      // There is no connection, which the page says itself, or an older node.
      .catch(() => {})
      .finally(() => (loading.current = false))
  }
}
