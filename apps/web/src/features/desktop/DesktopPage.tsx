import { usePage } from "@veynode/navigation/react"
import { Sticker } from "@veynode/ui"

import { useAnySession, useNode, useNodes } from "../../data/node"
import { placeKey } from "../../data/nodes"
import { sessionPages, useAppNavigator } from "../../navigation"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { NotConnected } from "../../shell/NotConnected"
import { HomeButton, Lost } from "../../shell/Lost"
import { TitleBar } from "../../shell/Page"
import { TakeoverNotice } from "../../shell/TakeoverNotice"
import { asksOnScreen, chatOf } from "./asks"
import { Desktop } from "./Desktop"

/**
 * Remote control: the screen of a computer the person does not sit at, for what an agent asks them to do there. It has an
 * address under the chat, so that the way back is to that. From anywhere else the screen opens in a tab of Global.
 */
export function DesktopPage() {
  const { entry, backTo, goBack } = usePage()
  const { status } = useNode()
  const { places } = useNodes()
  const place = places.find((one) => placeKey(one) === entry.params.computerId)
  const navigator = useAppNavigator()
  const { sessionId } = entry.params
  const hasAgent = useAnySession(sessionId ?? "")?.agent !== undefined
  /** Its agent wants the person to do something there. */
  const asks = place && asksOnScreen(place.view, entry.params.sessionId)
  // No button leads here then, but an address may.
  const hasNone = place?.view.hasDesktop === false
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background">
      {(!place || hasNone) && (
        <TitleBar
          wide
          title={place?.name ?? entry.title}
          icon={place ? <ComputerIcon place={place} size={24} /> : <Sticker kind="monitor" size={24} />}
          onBack={backTo && goBack}
        />
      )}
      {place && hasNone ? (
        <Lost mood="inactive" title={`${place.name} has no desktop`}>
          <HomeButton />
        </Lost>
      ) : place ? (
        <Desktop
          key={placeKey(place)}
          place={place}
          notice={
            asks && (
              <TakeoverNotice
                session={asks}
                // To where the agent goes on with it. This page was only for that.
                onSettled={() =>
                  entry.params.sessionId === chatOf(asks)
                    ? goBack()
                    : navigator.to(sessionPages.session, { sessionId: chatOf(asks) }, { replace: true })
                }
              />
            )
          }
          chat={sessionId !== undefined && hasAgent ? { id: sessionId, show: goBack } : undefined}
          onBack={backTo && goBack}
        />
      ) : status === "online" ? (
        <Lost mood="observing" title="This computer is not in Settings any more">
          <HomeButton />
        </Lost>
      ) : (
        <NotConnected main />
      )}
    </div>
  )
}
