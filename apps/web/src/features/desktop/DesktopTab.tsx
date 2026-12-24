import { useMode, usePage } from "@veynode/navigation/react"
import { type Session, tabOfTakeover } from "@veynode/protocol"

import { usePlace } from "../../data/node"
import { showsDesktop } from "../../data/nodes"
import { Empty } from "../../shell/Page"
import { TakeoverNotice } from "../../shell/TakeoverNotice"
import { useTalk } from "../bench/use-talk"
import { Desktop } from "./Desktop"

/** The screen of the computer a session is on, in a tab beside it, or in Global. */
export function DesktopTab({ session }: { session: Session }) {
  const place = usePlace(session.id)
  const { goBack } = usePage()
  const phone = useMode() === "stack"
  const talk = useTalk()
  // The tabs are the same on every device, so it may have been opened on another one.
  if (place.isHere) return <Empty title="You are at this computer. Its screen shows here on your other devices." />
  if (!showsDesktop(place)) return <Empty title={`${place.name} has no desktop`} />
  const { global, sessions } = place.view
  const isInGlobal = global?.session.id === session.id
  /** Its agent wants the person to do something there. In Global that is any of that computer. */
  const asks = (isInGlobal ? sessions : [session]).find(({ takeover }) => takeover && !tabOfTakeover(takeover))
  const hasAgent = session.agent !== undefined
  return (
    <>
      <Desktop
        place={place}
        beside={{
          title: isInGlobal ? undefined : place.name,
          agentWorks: hasAgent && session.status === "running" && !asks,
          chat: hasAgent ? { id: session.id, show: talk.show } : undefined,
        }}
        notice={
          asks && (
            // Beside the conversation the person sees how it goes on.
            <TakeoverNotice
              session={asks}
              className="mx-3 my-2 flex-none"
              onSettled={phone && !isInGlobal ? goBack : undefined}
            />
          )
        }
        // Also where the chat is beside it: on a phone on its side only the screen is there.
        onBack={goBack}
      />
      {talk.mark}
    </>
  )
}
