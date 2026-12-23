import { useMode, usePage } from "@veynode/navigation/react"
import type { Session } from "@veynode/protocol"

import { usePlace } from "../../data/node"
import { showsDesktop } from "../../data/nodes"
import { Empty } from "../../shell/Page"
import { TakeoverNotice } from "../../shell/TakeoverNotice"
import { useTalk } from "../bench/use-talk"
import { Desktop } from "./Desktop"

/** The screen of the computer a session is on, in a tab beside it. */
export function DesktopTab({ session }: { session: Session }) {
  const place = usePlace(session.id)
  const { goBack } = usePage()
  const phone = useMode() === "stack"
  const talk = useTalk()
  // The tabs are the same on every device, so it may have been opened on another one.
  if (place.isHere) return <Empty title="You are at this computer. Its screen shows here on your other devices." />
  if (!showsDesktop(place)) return <Empty title={`${place.name} has no desktop`} />
  /** Its agent wants the person to do something there. */
  const asks = session.takeover !== undefined && !session.takeover.terminal
  const hasAgent = session.agent !== undefined
  return (
    <>
      <Desktop
        place={place}
        beside={{
          agentWorks: hasAgent && session.status === "running" && !asks,
          chat: hasAgent ? { id: session.id, show: talk.show } : undefined,
        }}
        notice={
          asks && (
            // Beside the conversation the person sees how it goes on.
            <TakeoverNotice session={session} className="mx-3 my-2 flex-none" onSettled={phone ? goBack : undefined} />
          )
        }
        // Also where the chat is beside it: on a phone on its side only the screen is there.
        onBack={goBack}
      />
      {talk.mark}
    </>
  )
}
