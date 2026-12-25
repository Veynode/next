import { useMutation, useMutationState } from "@tanstack/react-query"
import type { SessionConfigOption } from "@veynode/protocol"
import { useMemo } from "react"

type Chosen = { configId: string; value: string | boolean }

/** With what the person has chosen, in that order. What an option cannot be, as with another agent by now, is left out. */
export function withChosen(config: SessionConfigOption[], chosen: Chosen[]): SessionConfigOption[] {
  if (chosen.length === 0) return config
  return config.map((option): SessionConfigOption => {
    const value = chosen.findLast(({ configId }) => configId === option.id)?.value
    if (value === undefined || value === option.currentValue) return option
    if (option.type === "boolean") return typeof value === "boolean" ? { ...option, currentValue: value } : option
    const values = option.options.flatMap((one) => ("options" in one ? one.options : one))
    return typeof value === "string" && values.some((one) => one.value === value)
      ? { ...option, currentValue: value }
      : option
  })
}

/**
 * How an agent is set, with what was just chosen: an agent that rests has to start before it takes that. `of`: what is
 * set. When it does not take it, the old one is there again and the person is told.
 */
export function useConfigure(
  of: string,
  config: SessionConfigOption[],
  send: (configId: string, value: string | boolean) => Promise<unknown>,
) {
  const mutationKey = ["configure", of]
  const { mutate } = useMutation({
    mutationKey,
    mutationFn: ({ configId, value }: Chosen) => send(configId, value),
  })
  const chosen = useMutationState({
    filters: { mutationKey, status: "pending" },
    select: ({ state }) => state.variables as Chosen,
  })
  return {
    config: useMemo(() => withChosen(config, chosen), [config, chosen]),
    onConfigure: (configId: string, value: string | boolean) => mutate({ configId, value }),
  }
}
