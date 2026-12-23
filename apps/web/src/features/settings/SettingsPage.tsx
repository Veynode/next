import { Link } from "@veynode/navigation/react"
import { Item, ItemActions, ItemContent, ItemMedia, ItemTitle } from "@veynode/ui"
import { ChevronRightIcon } from "lucide-react"

import { type SettingsPart, settingsPages, useAppNavigator } from "../../navigation"
import { Page } from "../../shell/Page"
import { PartAction, partNames, parts, PartView } from "./parts"
import { Rows } from "./Rows"

const column = "mx-auto flex w-full max-w-[calc(48rem+2rem)] flex-1 flex-col px-4 py-4"

/** Settings on a phone: its parts, each a page. A wide screen has SettingsDialog. */
export function SettingsPage() {
  const navigator = useAppNavigator()
  return (
    <Page>
      <div className={column}>
        <Rows>
          {partNames.map((part) => {
            const { title, icon: Icon } = parts[part]
            return (
              <div key={part} role="listitem">
                <Item size="sm" className="min-h-14" render={<Link to={navigator.href(settingsPages[part])} />}>
                  <ItemMedia className="w-7">
                    <Icon className="size-5" />
                  </ItemMedia>
                  <ItemContent>
                    <ItemTitle>{title}</ItemTitle>
                  </ItemContent>
                  <ItemActions>
                    <ChevronRightIcon className="size-4 text-muted-foreground" />
                  </ItemActions>
                </Item>
              </div>
            )
          })}
        </Rows>
      </div>
    </Page>
  )
}

export function SettingsPartPage({ part }: { part: SettingsPart }) {
  return (
    <Page
      action={
        // Above the rows' "…".
        <div className="mr-[15px] flex empty:hidden">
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
