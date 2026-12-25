import { stateOf } from "../../shell/reach"
import { useMutation, useQuery } from "@tanstack/react-query"
import { PREVENT_SLEEP, type PreventSleep } from "@veynode/protocol"
import {
  Button,
  DropdownMenuItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from "@veynode/ui"
import { PlusIcon } from "lucide-react"

import { loadAnew } from "../../data/new-page"
import { useNodes } from "../../data/node"
import { hasUpdate, type Place, placeKey, showsDesktop, tooOld } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { useAppNavigator } from "../../navigation"
import { accountQuery, ONLY_CONTROLLED, useOnlyControlled } from "../../shell/account"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { useScreenTab } from "../bench/use-global"
import { DiskAccess } from "./DiskAccess"
import { Row, RowActions, Rows, Section } from "./Rows"
import { whyByHand } from "./updates"

/** The computer the page comes from and the others of the account: whether each is there, and the way to its screen. */
export function ComputerList() {
  const { places } = useNodes()
  const check = useMutation({ mutationFn: checkAll })
  const updatable = places.filter(({ view }) => view.status === "online" && view.update)
  const sleepers = places.filter(({ view }) => view.status === "online" && view.canPreventSleep)
  return (
    <div className="flex flex-col gap-4">
      <Rows>
        {places.map((place) => (
          <ComputerRow key={placeKey(place)} place={place} />
        ))}
      </Rows>
      {sleepers.length > 0 && (
        <Section name="Prevent sleep">
          <Rows>
            {sleepers.map((place) => (
              <Sleep key={placeKey(place)} place={place} />
            ))}
          </Rows>
          <p className="px-3 pt-1 text-sm text-muted-foreground">
            The display still turns off, and closing a laptop&apos;s lid can still put it to sleep.
          </p>
        </Section>
      )}
      <DiskAccess />
      {updatable.length > 0 && (
        <Section
          name="Updates"
          action={
            <Button size="sm" variant="ghost" disabled={check.isPending} onClick={() => check.mutate(updatable)}>
              {check.isPending ? "Checking…" : "Check for updates"}
            </Button>
          }
        >
          <Rows>
            {updatable.map((place) => (
              <AutoUpdate key={placeKey(place)} place={place} isChecked={check.isSuccess} />
            ))}
          </Rows>
          <p className="px-3 pt-1 text-sm text-muted-foreground">
            With the switch on, a computer updates by itself: it gets a new version beforehand, and starts it once
            nobody and no agent has used it for ten minutes.
          </p>
        </Section>
      )}
    </div>
  )
}

const SLEEP_NAMES: Record<PreventSleep, string> = {
  never: "Never",
  working: "While agents work",
  waiting: "Working or waiting",
  always: "Always",
}

function Sleep({ place }: { place: Place }) {
  const { name, node, view } = place
  const set = useMutation(nodeMutation("config/set", node))
  return (
    <Row
      icon={<ComputerIcon place={place} size="row" />}
      name={name}
      // Under the name and not beside it: on a phone there is no room for both in one line.
      detail={SLEEP_NAMES[view.config.preventSleep]}
    >
      <Select
        value={view.config.preventSleep}
        onValueChange={(preventSleep) => preventSleep && set.mutate({ preventSleep })}
      >
        {/* The whole row opens it. */}
        <SelectTrigger
          aria-label={`Prevent sleep of ${name}`}
          className="static! after:absolute after:inset-0! after:content-['']"
        >
          <SelectValue className="sr-only">{(value: PreventSleep) => SLEEP_NAMES[value]}</SelectValue>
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
        </SelectContent>
      </Select>
    </Row>
  )
}

/** Each looks for a newer version now, and says by itself what it has found. */
async function checkAll(places: Place[]): Promise<void> {
  const asked = await Promise.allSettled(places.map(({ node }) => node.request("update/check", {})))
  const failed = places.filter((_, at) => asked[at]?.status === "rejected").map(({ name }) => name)
  if (failed.length > 0) throw new Error(`Could not check for updates: ${failed.join(", ")}`)
}

/** `isChecked`: the person has just had it looked for. */
function AutoUpdate({ place, isChecked }: { place: Place; isChecked: boolean }) {
  const { name, node, view } = place
  const set = useMutation(nodeMutation("config/set", node))
  const { version, next, byHand } = view.update ?? {}
  return (
    <Row
      icon={<ComputerIcon place={place} size="row" />}
      name={name}
      detail={next ? `${version} → ${next}` : isChecked ? `${version} · Up to date` : version}
      problem={byHand && "By hand"}
      reason={byHand && whyByHand[byHand.why]}
    >
      {!byHand && (
        <Switch
          aria-label={`${name} updates by itself`}
          checked={view.config.autoUpdate}
          onCheckedChange={(autoUpdate) => set.mutate({ autoUpdate })}
        />
      )}
    </Row>
  )
}

function ComputerRow({ place }: { place: Place }) {
  const { id, name, view } = place
  const navigator = useAppNavigator()
  const online = view.status === "online"
  const old = tooOld(view)
  const { data: account } = useQuery(accountQuery)
  const isControlled = place.isHere ? account?.controlled : account?.devices.find((one) => one.id === id)?.controlled
  const state = stateOf(place)
  // On a phone there is no room for both beside Control, which says too that it is connected.
  const detail = isControlled ? (online && !place.isHere ? ONLY_CONTROLLED : `${state} · ${ONLY_CONTROLLED}`) : state
  return (
    <Row icon={<ComputerIcon place={place} size="row" />} name={name} detail={detail}>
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
  if (useOnlyControlled()) return null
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
