import { useQueries } from "@tanstack/react-query"
import type { ToolItem } from "@veynode/chat/log"

import { wholeQuery } from "./queries"

/**
 * Calls with their long texts, for what shows more than the lines of a chat. `ready`: they are all here. They are read
 * one by one, so another call does not read the others again.
 */
export function useWholeCalls(
  sessionId: string,
  calls: ToolItem[],
): { calls: ToolItem[]; ready: boolean; error?: Error } {
  const left = calls.filter(({ more }) => more !== undefined)
  const read = useQueries({ queries: left.map((call) => wholeQuery(sessionId, call)) })
  const whole = new Map(left.map((call, i) => [call, read[i]?.data]))
  const error = read.find((one) => one.error)?.error
  return {
    calls: calls.map((call) => {
      const is = whole.get(call)
      return is ? { ...call, ...is, more: undefined } : call
    }),
    ready: read.every(({ data }) => data),
    ...(error && { error }),
  }
}
