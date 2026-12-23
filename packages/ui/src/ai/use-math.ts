import { useEffect, useState, useSyncExternalStore } from "react"
import type { MathPlugin } from "streamdown/core"

import { withFormulas } from "./formulas"

let plugin: MathPlugin | undefined
let loading: Promise<void> | undefined
let hasFailed = false
const waiting = new Set<() => void>()

/** The two faces nearly every formula has: how much room it takes goes by them. */
const FACES = ["1em KaTeX_Main", "italic 1em KaTeX_Math"]

const load = () =>
  (loading ??= import("./math")
    .then(async ({ math }) => {
      await Promise.all(FACES.map((face) => document.fonts.load(face)))
      plugin = math
      for (const tell of waiting) tell()
    })
    .catch(() => {
      // The next formula tries again. Until then they are their text.
      loading = undefined
      hasFailed = true
    }))

function whenLoaded(tell: () => void): () => void {
  waiting.add(tell)
  void load()
  return () => waiting.delete(tell)
}
const never = () => () => {}

/** What draws formulas, once it is there. It is large, and most chats have none: it is loaded with the first `needed`. */
export const useMath = (needed: boolean): MathPlugin | undefined =>
  useSyncExternalStore(
    needed && !plugin ? whenLoaded : never,
    () => (needed ? plugin : undefined),
    () => undefined,
  )

/** Whether one of these texts has a formula in it, and what draws them is not there yet. */
export const lacksMath = (texts: readonly string[]): boolean =>
  !plugin && !hasFailed && texts.some((text) => withFormulas(text).some)

/** So long a chat waits for it. */
const WAIT_MS = 3000

/**
 * Loads it for a chat that `lacks` it. True while that is worth waiting for: the chat then opens with its formulas,
 * and does not move as they come.
 */
export function useMathWait(lacks: boolean): boolean {
  const math = useMath(lacks)
  const [isLate, setLate] = useState(false)
  useEffect(() => {
    if (!lacks) return
    const timer = setTimeout(() => setLate(true), WAIT_MS)
    return () => clearTimeout(timer)
  }, [lacks])
  return lacks && !math && !isLate
}
