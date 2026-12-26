import { useMutation, useQuery } from "@tanstack/react-query"
import { type DiskAccess, PREVENT_SLEEP, type PreventSleep } from "@veynode/protocol"
import {
  Button,
  DropdownMenuItem,
  PageRow,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SwitchAction,
} from "@veynode/ui"

import { hasUpdate, isPlaceHeld, type Place, placeKey } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { useAppNavigator } from "../../navigation"
import { stateOf, useWayBack } from "../../shell/reach"
import { diskQuery } from "./queries"
import { Row, RowActions, Rows } from "./Rows"
import { whyByHand } from "./updates"

/** What is set on one computer. */
export function ComputerSettings({ place }: { place: Place }) {
  if (!isPlaceHeld(place)) return <Away place={place} />
  const { canPreventSleep, update } = place.view
  return (
    <Rows>
      {canPreventSleep && <Sleep place={place} />}
      <Disk place={place} />
      {update && !update.byHand && <AutoUpdate place={place} />}
      {update && <Version place={place} />}
    </Rows>
  )
}

function Away({ place }: { place: Place }) {
  const way = useWayBack(place)
  return (
    <Rows>
      <Row name={stateOf(place)}>
        {way && (
          <Button size="sm" variant="outline" onClick={way.act}>
            {way.label}
          </Button>
        )}
      </Row>
    </Rows>
  )
}

const SLEEP_NAMES: Record<PreventSleep, string> = {
  never: "Never",
  working: "While agents work",
  waiting: "Working or waiting",
  always: "Always",
}

function Sleep({ place: { name, node, view } }: { place: Place }) {
  const set = useMutation(nodeMutation("config/set", node))
  return (
    <Row name="Prevent sleep">
      <Select
        value={view.config.preventSleep}
        onValueChange={(preventSleep) => preventSleep && set.mutate({ preventSleep })}
      >
        {/* The whole row opens it. */}
        <SelectTrigger
          aria-label={`Prevent sleep of ${name}`}
          className="static! after:absolute after:inset-0! after:content-['']"
        >
          <SelectValue>{(value: PreventSleep) => SLEEP_NAMES[value]}</SelectValue>
        </SelectTrigger>
        <SelectContent
          align="end"
          alignItemWithTrigger={false}
          className="w-auto max-w-(--available-width) min-w-(--anchor-width)"
        >
          {PREVENT_SLEEP.map((value) => (
            <SelectItem key={value} value={value}>
              {SLEEP_NAMES[value]}
            </SelectItem>
          ))}
          {/* As wide as the choices, and no wider. */}
          <p className="w-0 min-w-full px-2 pt-1.5 pb-1 text-xs text-muted-foreground">
            The display still turns off, and closing a laptop&apos;s lid can still put it to sleep.
          </p>
        </SelectContent>
      </Select>
    </Row>
  )
}

const DISK: Record<DiskAccess["state"], string> = { missing: "Off", restart: "Needs a restart", allowed: "On" }

/** Only on a Mac. What it means, and the way to change it, is in its dialog. */
function Disk({ place }: { place: Place }) {
  const navigator = useAppNavigator()
  const { data: access } = useQuery(diskQuery(place))
  if (!access) return null
  return (
    <PageRow
      name="Full Disk Access"
      value={DISK[access.state]}
      onClick={() => navigator.openOverlay("disk-access", { param: placeKey(place) })}
    />
  )
}

function AutoUpdate({ place: { node, view } }: { place: Place }) {
  const set = useMutation(nodeMutation("config/set", node))
  return (
    <SwitchAction
      name="Update automatically"
      detail="Installs when idle"
      checked={view.config.autoUpdate}
      onChange={(autoUpdate) => set.mutate({ autoUpdate })}
    />
  )
}

function Version({ place }: { place: Place }) {
  const navigator = useAppNavigator()
  const check = useMutation(nodeMutation("update/check", place.node))
  const { version, next, byHand } = place.view.update ?? {}
  return (
    <Row
      name="Version"
      detail={next ? `${version} → ${next}` : check.isSuccess ? `${version} · Up to date` : version}
      problem={byHand && "By hand"}
      reason={byHand && whyByHand[byHand.why]}
    >
      {hasUpdate(place) ? (
        <Button size="sm" variant="outline" onClick={() => navigator.openOverlay("update")}>
          Update
        </Button>
      ) : (
        <Button size="sm" variant="outline" disabled={check.isPending} onClick={() => check.mutate({})}>
          {check.isPending ? "Checking…" : "Check"}
        </Button>
      )}
    </Row>
  )
}

/** What can be done with the computer itself. */
export function ComputerActions({ place }: { place: Place }) {
  const navigator = useAppNavigator()
  const { id, name, view } = place
  const online = view.status === "online"
  if (!online && id === undefined) return null
  return (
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
        <DropdownMenuItem variant="destructive" onClick={() => navigator.openOverlay("remove-device", { param: id })}>
          Remove
        </DropdownMenuItem>
      )}
    </RowActions>
  )
}
