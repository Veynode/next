import { usePage } from "@veynode/navigation/react"
import { tabOfTakeover } from "@veynode/protocol"
import { Sticker } from "@veynode/ui"

import { useNode, useNodes } from "../../data/node"
import { placeKey } from "../../data/nodes"
import { sessionPages, useAppNavigator } from "../../navigation"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { NotConnected } from "../../shell/NotConnected"
import { HomeButton, Lost } from "../../shell/Lost"
import { TitleBar } from "../../shell/Page"
import { TakeoverNotice } from "../../shell/TakeoverNotice"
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
  /** Their agents want the person to do something there. */
  const asking = place?.view.sessions.filter(({ takeover }) => takeover && !tabOfTakeover(takeover))
  const asks = asking?.find(({ id }) => id === entry.params.sessionId) ?? asking?.[0]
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
                className="mx-3 mt-2 flex-none"
                // To where the agent goes on with it. This page was only for that.
                onSettled={() =>
                  entry.params.sessionId === asks.id
                    ? goBack()
                    : navigator.to(sessionPages.session, { sessionId: asks.id }, { replace: true })
                }
              />
            )
          }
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
