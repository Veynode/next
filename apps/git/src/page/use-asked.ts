import { useEffect, useRef, useState } from "react"

import { ask } from "./store"

/**
 * What a tool says, and again when it is another `version`: until then what it said before stays. Each is waited for: an
 * agent may write faster than Git can answer. Who asks for something else is another component.
 */
export function useAsked<Answer>(tool: string, args: Record<string, unknown>, version = "") {
  const wanted = JSON.stringify({ tool, args, version })
  const [answer, setAnswer] = useState<{ to: string; is: Answer | Error }>()
  const asking = useRef(false)
  useEffect(() => {
    if (asking.current || answer?.to === wanted) return
    asking.current = true
    const keep = (is: Answer | Error) => {
      asking.current = false
      setAnswer({ to: wanted, is })
    }
    const { tool, args } = JSON.parse(wanted) as { tool: string; args: Record<string, unknown> }
    ask<Answer>(tool, args).then(keep, keep)
  }, [wanted, answer])
  return answer?.is
}
