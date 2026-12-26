import type { OverlayComponent } from "@veynode/navigation/react"
import { DialogTitle, Tabs, TabsContent, TabsList, TabsTrigger } from "@veynode/ui"

import { computerOfParam, isSettingsPart, useAppNavigator } from "../../navigation"
import { BackButton, Empty } from "../../shell/Page"
import { usePlaceOf } from "../../shell/use-place-of"
import { ComputerActions, ComputerSettings } from "./ComputerSettings"
import { PartAction, PartIcon, partNames, parts, PartView } from "./parts"

/** Settings on a wide screen: its parts at the start, the chosen one beside them. A phone has SettingsPage. */
export const SettingsDialog: OverlayComponent = ({ overlay }) => {
  const navigator = useAppNavigator()
  const key = computerOfParam(overlay.param)
  const part = key !== undefined ? "computers" : isSettingsPart(overlay.param) ? overlay.param : "appearance"
  const { place, missing } = usePlaceOf(key)
  const show = (param: string) => navigator.openOverlay("settings", { param, replace: true })
  return (
    <div data-slot="dialog-pages" className="flex min-h-0 flex-col">
      <Tabs orientation="vertical" className="min-h-0 flex-1 gap-6 pl-3" value={part} onValueChange={show}>
        <div className="flex w-48 flex-none flex-col">
          <DialogTitle className="flex h-15 flex-none items-center px-3">Settings</DialogTitle>
          <TabsList className="w-full flex-none justify-start gap-0.5 bg-transparent group-data-vertical/tabs:p-0">
            {partNames.map((name) => {
              const { title } = parts[name]
              return (
                <TabsTrigger
                  key={name}
                  value={name}
                  className="flex-none justify-start gap-2.5 hover:bg-muted/60 data-active:bg-muted dark:data-active:bg-muted"
                >
                  <PartIcon part={name} size={24} />
                  {title}
                </TabsTrigger>
              )
            })}
          </TabsList>
        </div>
        {partNames.map((name) => (
          <TabsContent key={name} value={name} className="flex min-h-0 min-w-0 flex-col">
            {/* On the line of "Settings" and the close button, which has the corner: what can be added is beside it. */}
            <div className="flex h-15 flex-none items-center justify-between pr-13 pl-3">
              {name === "computers" && key !== undefined ? (
                <>
                  <div className="-ml-2 flex min-w-0 items-center gap-1">
                    <BackButton onClick={() => show("computers")} />
                    <h2 className="truncate text-sm font-medium">{place?.name ?? "Computer"}</h2>
                  </div>
                  {place && <ComputerActions place={place} />}
                </>
              ) : (
                <>
                  <h2 className="text-sm font-medium">{parts[name].title}</h2>
                  <PartAction part={name} />
                </>
              )}
            </div>
            {/* The pixel at the top is for the line along a card's edge. */}
            <div className="-mt-px min-h-0 flex-1 overflow-y-auto pr-6">
              <div className="flex min-h-full flex-col pt-px pb-6">
                {name !== "computers" || key === undefined ? (
                  <PartView part={name} />
                ) : place ? (
                  <ComputerSettings place={place} />
                ) : (
                  <Empty title={missing} />
                )}
              </div>
            </div>
          </TabsContent>
        ))}
      </Tabs>
    </div>
  )
}
