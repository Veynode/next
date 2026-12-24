import { useMutation } from "@tanstack/react-query"
import { UPDATE_PROTOCOL } from "@veynode/protocol"
import { Button, DropdownMenuItem, Switch } from "@veynode/ui"
import { PlusIcon } from "lucide-react"

import { loadAnew } from "../../data/new-page"
import { useNodes } from "../../data/node"
import { hasUpdate, type Place, placeKey, showsDesktop, tooOld } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { useAppNavigator } from "../../navigation"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { useScreenTab } from "../bench/use-global"
import { Row, RowActions, Rows, Section } from "./Rows"
import { ONCE_BY_HAND, whyByHand } from "./updates"

/** The computer the page comes from and the others of the account: whether each is there, and the way to its screen. */
export function ComputerList() {
  const { places } = useNodes()
  const updatable = places.filter(({ view }) => view.status === "online" && view.update)
  return (
    <div className="flex flex-col gap-4">
      <Rows>
        {places.map((place) => (
          <ComputerRow key={placeKey(place)} place={place} />
        ))}
      </Rows>
      {updatable.length > 0 && (
        <Section name="Update by itself">
          <Rows>
            {updatable.map((place) => (
              <AutoUpdate key={placeKey(place)} place={place} />
            ))}
          </Rows>
          <p className="px-3 pt-1 text-sm text-muted-foreground">
            It gets a new version beforehand, and starts it once nobody and no agent has used that computer for ten
            minutes.
          </p>
        </Section>
      )}
    </div>
  )
}

function AutoUpdate({ place }: { place: Place }) {
  const { name, node, view } = place
  const set = useMutation(nodeMutation("config/set", node))
  const byHand = view.update?.byHand
  return (
    <Row
      icon={<ComputerIcon place={place} size="row" />}
      name={name}
      detail={view.update?.version}
      problem={byHand && "By hand"}
      reason={byHand && whyByHand[byHand.why]}
    >
      {!byHand && (
        <Switch
          aria-label={`${name} updates by itself`}
          checked={view.config.autoUpdate}
          disabled={set.isPending}
          onCheckedChange={(autoUpdate) => set.mutate({ autoUpdate })}
        />
      )}
    </Row>
  )
}

function ComputerRow({ place }: { place: Place }) {
  const { id, isHere, name, view } = place
  const navigator = useAppNavigator()
  const online = view.status === "online"
  const old = tooOld(view)
  const state = isHere ? "This computer" : online ? "Connected" : "Not connected"
  return (
    <Row
      icon={<ComputerIcon place={place} size="row" />}
      name={name}
      detail={old === "computer" ? "Too old for this page" : old === "page" ? "This page is too old" : state}
      problem={online && view.protocol < UPDATE_PROTOCOL && "Older version"}
      reason={ONCE_BY_HAND}
    >
      {hasUpdate(place) && (
        <Button
          size="sm"
          variant="outline"
          aria-label={`Update ${name}`}
          onClick={() => navigator.openOverlay("update")}
        >
          Update
        </Button>
      )}
      {old === "page" && (
        <Button size="sm" variant="outline" onClick={loadAnew}>
          Reload
        </Button>
      )}
      {online && showsDesktop(place) && <Control place={place} />}
      {(online || id !== undefined) && (
        <RowActions of={name}>
          {online && (
            <>
              <DropdownMenuItem onClick={() => navigator.openOverlay("computer-name", { param: placeKey(place) })}>
                Rename
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigator.openOverlay("computer-icon", { param: placeKey(place) })}>
                Change icon
              </DropdownMenuItem>
            </>
          )}
          {id !== undefined && (
            <DropdownMenuItem
              variant="destructive"
              onClick={() => navigator.openOverlay("remove-device", { param: id })}
            >
              Remove
            </DropdownMenuItem>
          )}
        </RowActions>
      )}
    </Row>
  )
}

/** Opens its screen in a tab of Global. */
function Control({ place }: { place: Place }) {
  const tab = useScreenTab(place)
  if (!tab) return null
  return (
    <Button
      size="sm"
      variant="outline"
      aria-label={`Control ${place.name}`}
      disabled={tab.isOpening}
      onClick={tab.open}
    >
      Control
    </Button>
  )
}

/** Beside the page's title. */
export function OpenAddComputer() {
  const navigator = useAppNavigator()
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Add a computer"
      title="Add a computer"
      onClick={() => navigator.openOverlay("computer")}
    >
      <PlusIcon />
    </Button>
  )
}
