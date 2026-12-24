import type { OverlayComponent } from "@veynode/navigation/react"
import { useMode } from "@veynode/navigation/react"
import { DialogHeader, DialogScroll, DialogTitle, SearchInput, Tabs, TabsList, TabsTrigger } from "@veynode/ui"
import { useState } from "react"

import { useNodes } from "../../data/node"
import { useAppNavigator } from "../../navigation"
import { AgentShelf } from "./AgentShelf"
import { AppShelf } from "./AppShelf"
import { hasStore } from "./queries"

/** What can be installed on the computers. `overlay.param` is the shelf. */
export const StoreDialog: OverlayComponent = ({ overlay }) => {
  const navigator = useAppNavigator()
  const phone = useMode() === "stack"
  const [query, setQuery] = useState("")
  // An older Veynode can only get Apps.
  const usual = useNodes().places.some(hasStore) ? "agents" : "apps"
  const shelf = overlay.param === "apps" || overlay.param === "agents" ? overlay.param : usual
  return (
    <div data-slot={phone ? undefined : "dialog-pages"} className="flex min-h-0 flex-col gap-4 md:p-6 md:pb-0">
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">Marketplace</DialogTitle>
      </DialogHeader>
      <div className="flex gap-3 max-md:flex-col">
        <Tabs
          value={shelf}
          onValueChange={(param: string) => navigator.openOverlay("store", { param, replace: true })}
          className="flex-none"
        >
          <TabsList aria-label="What to install" className="max-md:w-full">
            <TabsTrigger value="agents">Agents</TabsTrigger>
            <TabsTrigger value="apps">Apps</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="min-w-0 flex-1">
          <SearchInput
            label={shelf === "apps" ? "Search Apps" : "Search agents"}
            autoFocus={!phone}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>
      {/* Another shelf, or other words, start from the top. */}
      <DialogScroll key={`${shelf} ${query}`} className="max-md:h-[70dvh] md:mb-0 md:flex-1 md:pb-6">
        {shelf === "apps" ? <AppShelf query={query} /> : <AgentShelf query={query} />}
      </DialogScroll>
    </div>
  )
}
