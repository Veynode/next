import { useMutation } from "@tanstack/react-query"
import { type Session, SUGGEST_TITLE_PROTOCOL } from "@veynode/protocol"
import { Button, Spinner } from "@veynode/ui"
import { SparklesIcon } from "lucide-react"
import type { RefObject } from "react"

import { useNode, usePlace } from "../../data/node"
import { nodeMutation } from "../../data/queries"

type SuggestTitleProps = {
  session: Session
  /** Where the title is written. What the person writes there meanwhile stays. */
  field: RefObject<HTMLInputElement | null>
  onTitle: (title: string) => void
  className?: string
}

/** Beside the field of a chat's title: its agent thinks of one. The person sees it in the field first, and can ask again. */
export function SuggestTitle({ session, field, onTitle, className = "" }: SuggestTitleProps) {
  const { node, view } = usePlace(session.id)
  const agent = useNode().agents.find(({ id }) => id === session.agent)?.name ?? "the agent"
  const asking = useMutation(nodeMutation("session/suggest_title", node))
  if (session.agent === undefined || view.status !== "online" || view.protocol < SUGGEST_TITLE_PROTOCOL) return null
  const ask = () => {
    const before = field.current?.value
    asking.mutate(
      { sessionId: session.id },
      { onSuccess: (title) => void (field.current && field.current.value === before && onTitle(title)) },
    )
  }
  const label = `Let ${agent} think of a title`
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      disabled={asking.isPending}
      className={`flex-none text-muted-foreground disabled:opacity-100 ${className}`}
      // The field keeps the focus, and with it the keyboard: it is done once that goes.
      onPointerDown={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
      onClick={ask}
    >
      {asking.isPending ? <Spinner /> : <SparklesIcon />}
    </Button>
  )
}
