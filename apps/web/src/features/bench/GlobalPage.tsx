import { useMode, usePage } from "@veynode/navigation/react"
import { Spinner } from "@veynode/ui"
import { useRef } from "react"

import { useNodes, usePlace } from "../../data/node"
import { type Place, placeKey, showsDesktop } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { NotConnected } from "../../shell/NotConnected"
import { BackButton, Empty } from "../../shell/Page"
import { BlankPage, MoreApps, Offers } from "./BlankPage"
import { carry, land, putBack } from "./carry"
import { contentOf, type FromAbove, offeredAlone } from "./kinds"
import { useLinks } from "./links"
import { TabPanel } from "./grid/TabPanel"
import { offeredApps } from "./offered-apps"
import { MOVE_TO_CHAT } from "./tab-menu"
import { TabBar } from "./TabBar"
import { type GlobalTab, isBlank, useGlobalTabs } from "./use-global"
import { useOpeningTab } from "./use-tabs"

/** The tabs that belong to no chat, as a browser has them: those of all computers in one strip. */
export function GlobalPage(fromAbove: FromAbove) {
  const { backTo, goBack } = usePage()
  const phone = useMode() === "stack"
  const navigator = useAppNavigator()
  const { tabs, front, isComing, ...global } = useGlobalTabs()
  /** The tab that is held outside the strip. */
  const held = useRef<string>(undefined)
  return (
    <div
      data-pane=""
      className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background"
      onClick={useLinks(front?.sessionId ?? "")}
    >
      <TabBar
        label="Tabs"
        about={undefined}
        back={phone && backTo && <BackButton onClick={goBack} />}
        tabs={tabs}
        active={front?.key}
        canReopen={global.canReopen}
        onNew={global.addBlank}
        onSelect={global.select}
        onClose={global.close}
        onMove={global.move}
        onReopen={global.reopen}
        places={
          phone
            ? undefined
            : (key) =>
                isBlank(key)
                  ? []
                  : [{ label: MOVE_TO_CHAT, onChoose: () => navigator.openOverlay("move-tab", { param: key }) }]
        }
        onCarry={
          phone
            ? undefined
            : (key, at) => {
                const one = at && tabs.find((tab) => tab.key === key)
                held.current = one?.key
                if (one) carry(one, at)
                else putBack()
              }
        }
        onLand={() => land(() => held.current !== undefined && global.letGo(held.current))}
      />
      {isComing ? (
        <Waiting />
      ) : front && !isBlank(front.key) ? (
        <InTab {...front} key={front.key} fromAbove={fromAbove} />
      ) : (
        <Blank />
      )}
    </div>
  )
}

function InTab({ sessionId, tab, fromAbove }: GlobalTab & { fromAbove: FromAbove }) {
  const session = usePlace(sessionId).view.global?.session
  return (
    <TabPanel sessionId={sessionId} tab={tab}>
      {session && contentOf(tab, session, fromAbove)}
    </TabPanel>
  )
}

const Waiting = () => (
  <div className="grid flex-1 place-items-center">
    <Spinner />
  </div>
)

/** What can be opened on each of the computers that are there. */
function Blank() {
  const { places } = useNodes()
  const online = places.filter(({ view }) => view.status === "online")
  const those = online.filter(({ view }) => view.global)
  if (those.length > 0)
    return (
      <BlankPage>
        {those.map((place) => (
          <OffersOf key={placeKey(place)} place={place} title={those.length > 1 ? place.name : undefined} />
        ))}
        {those.length > 1 && <MoreApps />}
      </BlankPage>
    )
  if (online.length === 0) return <NotConnected main />
  if (places.some(({ view }) => view.status === "connecting")) return <Waiting />
  return <Empty title={`Update Veynode on ${online[0]!.name} to open something here`} />
}

function OffersOf({ place, title }: { place: Place; title: string | undefined }) {
  const { global, servers, webEngines } = place.view
  const sessionId = global?.session.id ?? ""
  const { open, opening } = useOpeningTab(sessionId)
  return (
    <Offers
      sessionId={sessionId}
      title={title}
      offers={offeredAlone({ hasDesktop: showsDesktop(place), hasWeb: webEngines !== undefined })}
      apps={offeredApps(servers, true)}
      opening={opening}
      onChoose={open}
    />
  )
}
