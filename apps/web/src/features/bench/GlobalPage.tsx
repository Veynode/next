import { useMutation } from "@tanstack/react-query"
import { useMode, usePage } from "@veynode/navigation/react"
import { canSend, type Params } from "@veynode/protocol"
import { Spinner } from "@veynode/ui"
import { type ComponentProps, useRef } from "react"

import { useNodes, usePlace } from "../../data/node"
import { isPlaceHeld, showsDesktop } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { NotConnected } from "../../shell/NotConnected"
import { BackButton } from "../../shell/Page"
import { useOpenTabThere } from "../../shell/server-sign-in"
import { useTabSteps } from "../../shell/use-shortcuts"
import { BlankPage } from "./BlankPage"
import { carry, land, putBack } from "./carry"
import { contentOf, type FromAbove, offeredAlone } from "./kinds"
import { useLinks } from "./links"
import { TabPanel } from "./grid/TabPanel"
import { offeredApps } from "./offered-apps"
import { MOVE_TO_CHAT } from "./tab-menu"
import { TabBar } from "./TabBar"
import { type GlobalTab, isBlank, useGlobalTabs, useBringGlobalTab } from "./use-global"

/** The tabs that belong to no chat, as a browser has them: those of all computers in one strip. */
export function GlobalPage(fromAbove: FromAbove) {
  const { backTo, goBack, active } = usePage()
  const phone = useMode() === "stack"
  const navigator = useAppNavigator()
  const { tabs, front, isComing, ...global } = useGlobalTabs()
  useTabSteps(
    tabs.map(({ key }) => key),
    front?.key,
    active,
    global.select,
  )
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
                !tabs.some((one) => one.key === key && canSend(one.tab))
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
        <Blank onReopen={tabs.length === 0 && global.canReopen ? global.reopen : undefined} />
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

/** Opens a tab on any of the computers, whose `global` session says which. `opening`: as in `useOpeningTab`. */
function useOpeningGlobalTab() {
  const bring = useBringGlobalTab()
  const { mutate, isPending, variables } = useMutation({
    mutationFn: useOpenTabThere(),
    onMutate: ({ sessionId }) => bring(sessionId),
    onSuccess: (id, _params, bringIt) => bringIt(id),
  })
  return {
    open: (sessionId: string, what: object) => mutate({ sessionId, ...what } as Params<"bench/open">),
    opening: isPending ? variables : undefined,
  }
}
/** What can be opened on each of the computers that are there. */
function Blank({ onReopen }: Pick<ComponentProps<typeof BlankPage>, "onReopen">) {
  const { places } = useNodes()
  const { open, opening } = useOpeningGlobalTab()
  const those = places
    .filter(isPlaceHeld)
    .flatMap((place) => (place.view.global ? [{ place, sessionId: place.view.global.session.id }] : []))
  if (those.length > 0)
    return (
      <BlankPage
        groups={those.map(({ place, sessionId }) => {
          const hasWeb = place.view.webEngines !== undefined
          return {
            sessionId,
            title: those.length > 1 ? place.name : undefined,
            offers: offeredAlone({ hasDesktop: showsDesktop(place), hasWeb }),
            apps: offeredApps(place.view.servers, true),
            hasWeb,
          }
        })}
        opening={opening}
        onOpen={open}
        onReopen={onReopen}
      />
    )
  return <NotConnected main />
}
