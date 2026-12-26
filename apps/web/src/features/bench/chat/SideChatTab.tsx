import type { BenchTab, Session } from "@veynode/protocol"
import { ChatAction } from "@veynode/chat"
import { CornerDownLeftIcon } from "lucide-react"

import { usePlace, useSession } from "../../../data/node"
import { unsent } from "../../../data/unsent"
import { Empty } from "../../../shell/Page"
import { useTalk } from "../use-talk"
import { lastAnswer } from "./last-answer"
import { SessionRoom } from "./SessionRoom"

/** A question on the side: it knows the chat it is beside, and what is said here stays here. */
export function SideChatTab({ session, tab }: { session: Session; tab: Extract<BenchTab, { kind: "chat" }> }) {
  const talk = useTalk()
  const side = usePlace(session.id).view.sides.find(({ id }) => id === tab.sessionId)
  const { timeline, loaded } = useSession(tab.sessionId)
  const answer = lastAnswer(timeline)
  if (!side) return <Empty title="This side chat was removed" sticker="newChat" state="gone" />
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {talk.mark}
      {loaded && timeline.items.length === 0 && (
        <p className="pointer-events-none absolute inset-0 m-auto h-fit max-w-64 text-center text-sm text-muted-foreground">
          Knows this chat and only reads. What is said here stays here.
        </p>
      )}
      <SessionRoom
        session={side}
        action={
          answer !== undefined && (
            <ChatAction
              icon={<CornerDownLeftIcon />}
              onClick={() => {
                unsent.add(session.id, answer)
                talk.show()
              }}
            >
              Add to main chat
            </ChatAction>
          )
        }
      />
    </div>
  )
}
