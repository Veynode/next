import { useMode, usePage } from "@veynode/navigation/react"
import type { BenchTab, Session } from "@veynode/protocol"

import { useAtomValue } from "jotai"

import { usePlace, usePlaceWith } from "../../data/node"
import { type Place, showsDesktop } from "../../data/nodes"
import { Empty } from "../../shell/Page"
import { computerUsers } from "../../shell/computer-use"
import { TakeoverNotice } from "../../shell/TakeoverNotice"
import { watchedAtom, watchedKey } from "../bench/chat/use-at-work"
import { useTalk } from "../bench/use-talk"
import { asksOnScreen } from "./asks"
import { Desktop } from "./Desktop"

type Screen = Extract<BenchTab, { kind: "screen" }>

/** The screen of the computer a session is on, in a tab beside it, or in Global. `screen`: the one of another. */
export function DesktopTab({ session, screen }: { session: Session; screen?: Screen }) {
  const own = usePlace(session.id)
  return screen ? <OtherScreen session={session} screen={screen} /> : <InTab session={session} place={own} />
}

function OtherScreen({ session, screen }: { session: Session; screen: Screen }) {
  const place = usePlaceWith(screen.of)
  if (!place) return <Empty title={`${screen.name} is not connected`} sticker="monitor" state="gone" />
  return <InTab session={session} place={place} isOther />
}

function InTab({ session, place, isOther = false }: { session: Session; place: Place; isOther?: boolean }) {
  const { goBack } = usePage()
  const phone = useMode() === "stack"
  const talk = useTalk()
  // The tabs are the same on every device, so it may have been opened on another one.
  if (place.isHere)
    return (
      <Empty title="You are at this computer" detail="Its screen shows here on your other devices" sticker="monitor" />
    )
  if (!showsDesktop(place)) return <Empty title={`${place.name} has no desktop`} sticker="monitor" state="gone" />
  const isInGlobal = place.view.global?.session.id === session.id
  /** Its agent wants the person to do something there. In Global that is any of that computer. */
  const asks = asksOnScreen(isInGlobal ? place.view : { sessions: isOther ? [] : [session], sides: [] })
  const isWatched = useAtomValue(watchedAtom).includes(
    watchedKey(session.id, isOther ? `screen-${place.view.global?.session.id}` : "desktop"),
  )
  const hasAgent = session.agent !== undefined
  // The agent beside another computer's screen is there only while it uses that one.
  const user = computerUsers(place).find((one) => one.sessionId === session.id)
  const works = isOther ? user?.isBlocked === false : session.status === "running"
  return (
    <>
      <Desktop
        place={place}
        beside={{
          title: isInGlobal || isOther ? undefined : place.name,
          agentWorks: hasAgent && works && !asks,
          onlyWatches: isWatched && !asks,
          chat: hasAgent ? { id: session.id, show: talk.show } : undefined,
        }}
        notice={
          asks && (
            // Beside the conversation the person sees how it goes on.
            <TakeoverNotice session={asks} onSettled={phone && !isInGlobal ? goBack : undefined} />
          )
        }
        // Also where the chat is beside it: on a phone on its side only the screen is there.
        onBack={goBack}
      />
      {talk.mark}
    </>
  )
}
