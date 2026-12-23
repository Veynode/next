import { Button } from "@veynode/ui"
import { MessageSquarePlusIcon } from "lucide-react"

import { unsent } from "../../../data/unsent"
import { useTalk } from "../use-talk"

/** Puts the file into the chat's composer, and shows that where the bench hides it. */
export function AddToContext({ sessionId, path }: { sessionId: string; path: string }) {
  const talk = useTalk()
  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Add to Context"
        title="Add to Context"
        onClick={() => {
          unsent.addFile(sessionId, path)
          talk.show()
        }}
      >
        <MessageSquarePlusIcon />
      </Button>
      {talk.mark}
    </>
  )
}
