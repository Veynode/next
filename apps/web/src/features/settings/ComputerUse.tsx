import { useMutation, useQuery } from "@tanstack/react-query"
import type { ComputerPermission, ComputerUseStatus } from "@veynode/protocol"
import { Button, Spinner, Switch } from "@veynode/ui"
import { AccessibilityIcon, CommandIcon, KeyboardIcon, MonitorIcon } from "lucide-react"

import { useNodes } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { windowBridge } from "../../data/web"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { stateOf } from "../../shell/reach"
import { computerUseQuery } from "../../shell/computer-use"
import { Row, Rows } from "./Rows"
import { otherVersion } from "./updates"

const PERMISSIONS = {
  accessibility: { name: "Accessibility", icon: AccessibilityIcon },
  screen_recording: { name: "Screen Recording", icon: MonitorIcon },
} as const satisfies Record<ComputerPermission, object>

/** On which computers agents may use the apps, and what macOS still wants for that. */
export function ComputerUse() {
  const { places } = useNodes()
  return (
    <div className="flex flex-col gap-4">
      <Rows>
        {places.map((place) => (
          <ComputerRow key={placeKey(place)} place={place} />
        ))}
      </Rows>
      <p className="px-3 text-sm text-muted-foreground">
        Agents can use the apps of every computer where this is on, also from another one. They ask in their chat first,
        for each computer, and again before they open an app or move the mouse. In Veynode itself they can only look. On
        each computer one chat does at a time.
      </p>
      <WindowShots />
      {places.map((place) => (
        <Permissions key={placeKey(place)} place={place} />
      ))}
    </div>
  )
}

/** The keys are heard on this computer, while this window is open. */
function WindowShots() {
  const here = useNodes().places.find(({ isHere }) => isHere)
  const set = useMutation(nodeMutation("config/set", here?.node))
  const key = windowBridge()?.shotKeys
  if (!here || !key) return null
  return (
    <Rows>
      <Row
        icon={key === "⌘" ? <CommandIcon /> : <KeyboardIcon />}
        name="Send a window to a chat"
        detail={`Press both ${key} keys in any app`}
      >
        <Switch
          aria-label={`Both ${key === "⌘" ? "Command" : key} keys send a window to a chat`}
          checked={here.view.config.windowShots}
          onCheckedChange={(windowShots) => set.mutate({ windowShots })}
        />
      </Row>
    </Rows>
  )
}

function ComputerRow({ place }: { place: Place }) {
  const { isHere, name, node, view } = place
  const set = useMutation(nodeMutation("config/set", node))
  const { data: status, error } = useQuery(computerUseQuery(place))
  const online = view.status === "online"
  const isOn = view.config.computerUse
  const [problem, reason] = whatIsWrong(place, status, error)
  return (
    <Row
      icon={<ComputerIcon place={place} size="row" />}
      name={name}
      detail={stateOf(place)}
      value={online && !status && !error && <Spinner className="size-3.5" />}
      problem={problem}
      reason={reason}
    >
      {online && status?.available !== false && (
        <Switch
          aria-label={`Agents can use ${isHere ? "this computer" : name}`}
          checked={isOn}
          onCheckedChange={(computerUse) => set.mutate({ computerUse })}
        />
      )}
    </Row>
  )
}

/** In two words, and why. */
function whatIsWrong(
  place: Place,
  status: ComputerUseStatus | undefined,
  error: Error | null,
): [problem: string, reason: string] | [] {
  const { view } = place
  const other = otherVersion(place)
  if (other) return [other.problem, other.reason]
  if (view.status !== "online") return []
  if (error) return ["Not checked", error.message]
  if (!status) return []
  if (!status.available)
    return [
      "Not available",
      view.hasDesktop === false
        ? "Veynode was not started in a desktop there, but on a server or over SSH."
        : "Veynode has nothing for this on this kind of computer.",
    ]
  if (!view.config.computerUse || status.missing.length === 0) return []
  return [
    "Not allowed yet",
    status.program === undefined
      ? "Veynode cannot reach the apps there. On Linux, start it in the desktop, not over SSH, and install at-spi2-core if it is missing."
      : "macOS wants you to allow it first. How to is below.",
  ]
}

/** What macOS on that computer still wants. Nothing when it has it all, or when it is another system. */
function Permissions({ place }: { place: Place }) {
  const { data: status } = useQuery(computerUseQuery(place))
  const { isHere, view } = place
  if (view.status !== "online") return null
  if (!status?.available || status.missing.length === 0 || status.program === undefined) return null
  const name = isHere ? "this computer" : place.name
  return (
    <section className="flex flex-col gap-2">
      <h3 className="px-3 text-sm font-medium max-md:text-base">Allow it on {name}</h3>
      {!view.config.computerUse && (
        <p className="px-3 text-sm text-muted-foreground">
          Remote control needs this too, also while agents cannot use the apps there.
        </p>
      )}
      <Rows>
        {(["accessibility", "screen_recording"] as const).map((permission) => (
          <Permission
            key={permission}
            place={place}
            permission={permission}
            isMissing={status.missing.includes(permission)}
          />
        ))}
      </Rows>
      <Guide program={status.program} computer={name} />
    </section>
  )
}

type PermissionProps = { place: Place; permission: ComputerPermission; isMissing: boolean }

function Permission({ place, permission, isMissing }: PermissionProps) {
  const open = useMutation(nodeMutation("computer_use/settings", place.node))
  const { name, icon: Icon } = PERMISSIONS[permission]
  return (
    <Row icon={<Icon />} name={name} value={!isMissing && "Allowed"}>
      {isMissing && (
        <Button size="sm" variant="outline" onClick={() => open.mutate({ permission })}>
          Open settings
        </Button>
      )}
    </Row>
  )
}

/** macOS lets nobody but the person do this, and says little about how. */
function Guide({ program, computer }: { program: string; computer: string }) {
  const name = program
    .split("/")
    .at(-1)!
    .replace(/\.app$/, "")
  return (
    <ol className="flex list-decimal flex-col gap-1.5 pr-3 pl-8 text-sm">
      <li>
        Press Open settings. System Settings opens on {computer}, with a small window beside it that says what to do.
      </li>
      <li>
        Allow <strong className="font-medium">{name}</strong> there. When macOS asks which apps it may use, choose all,
        or only those you want agents to use.
      </li>
      <li>
        If it is not offered there, press +, choose an app yourself, press ⌘⇧G and enter this path:
        <code className="mt-1 block text-xs wrap-anywhere text-muted-foreground">{program}</code>
      </li>
      <li>Come back here. If it still says Open settings, start Veynode again.</li>
    </ol>
  )
}
