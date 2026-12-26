import { Link, usePage } from "@veynode/navigation/react"
import { Item, ItemActions, ItemContent, ItemMedia, ItemTitle, Sticker } from "@veynode/ui"
import { ChevronRightIcon } from "lucide-react"
import type { ReactElement, ReactNode } from "react"

import { useNodes } from "../../data/node"
import { pagesInSettings, type SettingsPart, settingsPages, useAppNavigator } from "../../navigation"
import { Dot } from "../../shell/Dot"
import { Empty, Page } from "../../shell/Page"
import { countRunning, hasRunning, runningOn } from "../../shell/running"
import { hasScheduled, markOf, scheduledOn } from "../../shell/scheduled"
import { usePlaceOf } from "../../shell/use-place-of"
import { ComputerActions, ComputerSettings } from "./ComputerSettings"
import { PartAction, PartIcon, partNames, parts, PartView } from "./parts"
import { Rows } from "./Rows"

const column = "mx-auto flex w-full max-w-[calc(48rem+2rem)] flex-1 flex-col px-4 py-4"

/** Settings on a phone: its parts, each a page, after what the list there has no room for. A wide screen has SettingsDialog. */
export function SettingsPage() {
  const navigator = useAppNavigator()
  const { places } = useNodes()
  const mark = markOf(scheduledOn(places))
  return (
    <Page>
      <div className={`${column} gap-4`}>
        <Rows>
          {hasRunning(places) && (
            <Way
              icon={<Sticker kind="hourglass" size="row" />}
              name="Running"
              mark={<span className="text-muted-foreground tabular-nums">{countRunning(runningOn(places)) || ""}</span>}
              to={<Link to={navigator.href(pagesInSettings["/running"])} />}
            />
          )}
          {hasScheduled(places) && (
            <Way
              icon={<Sticker kind="calendar" size="row" />}
              name="Scheduled"
              mark={mark && <Dot look={mark} />}
              to={<Link to={navigator.href(pagesInSettings["/scheduled"])} />}
            />
          )}
          <Way
            icon={<Sticker kind="store" size="row" />}
            name="Marketplace"
            to={<button type="button" onClick={() => navigator.openOverlay("store")} />}
          />
        </Rows>
        <Rows>
          {partNames.map((part) => (
            <Way
              key={part}
              icon={<PartIcon part={part} size="row" />}
              name={parts[part].title}
              to={<Link to={navigator.href(settingsPages[part])} />}
            />
          ))}
        </Rows>
      </div>
    </Page>
  )
}

/** A row that leads somewhere. */
const Way = ({ icon, name, mark, to }: { icon: ReactNode; name: string; mark?: ReactNode; to: ReactElement }) => (
  <div role="listitem">
    <Item size="sm" render={to}>
      <ItemMedia variant="icon">{icon}</ItemMedia>
      <ItemContent>
        <ItemTitle>{name}</ItemTitle>
      </ItemContent>
      <ItemActions>
        {mark}
        <ChevronRightIcon className="size-4 text-muted-foreground" />
      </ItemActions>
    </Item>
  </div>
)

export function SettingsPartPage({ part }: { part: SettingsPart }) {
  return (
    <Page
      action={
        // Above the rows' "…".
        <div className="mr-4 flex empty:hidden">
          <PartAction part={part} />
        </div>
      }
    >
      <div className={column}>
        <PartView part={part} />
      </div>
    </Page>
  )
}

/** One of the computers. */
export function ComputerSettingsPage() {
  const { place, missing } = usePlaceOf(usePage().entry.params.computerId)
  return (
    <Page
      title={place?.name}
      action={
        place && (
          // Where the list has its "+": the button of a menu reaches 12px further.
          <div className="mr-7 flex empty:hidden">
            <ComputerActions place={place} />
          </div>
        )
      }
    >
      {place ? (
        <div className={column}>
          <ComputerSettings place={place} />
        </div>
      ) : (
        <Empty title={missing} />
      )}
    </Page>
  )
}
