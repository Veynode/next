import { useMutation } from "@tanstack/react-query"

import type { Place } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { useAppNavigator } from "../../navigation"
import { useSessionLink } from "./session-link"

/** Opens a terminal on that computer, with what installs an agent behind its prompt: the person sees it, and starts it. */
export function useInstall({ node, view }: Place) {
  const navigator = useAppNavigator()
  const linkTo = useSessionLink()
  const { mutate, isPending } = useMutation({
    ...nodeMutation("terminal/create", node),
    onSuccess: ({ id }) => navigator.navigate(linkTo(id)),
  })
  return {
    install: (agent: string) => mutate({ agent, install: true }),
    canInstall: view.status === "online" && !isPending,
  }
}
