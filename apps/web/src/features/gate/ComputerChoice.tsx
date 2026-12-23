import { useQuery } from "@tanstack/react-query"
import type { Device } from "@veynode/protocol"
import {
  Action,
  Actions,
  Button,
  Item,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
  Spinner,
  Sticker,
} from "@veynode/ui"
import { useAtomValue } from "jotai"
import { type ComponentType, type ReactNode, useEffect, useState } from "react"

import { askComputer, cancelAsking, confirmSame, type FarAsking, farAsking } from "../../data/far/asking"
import { useNode } from "../../data/node"
import { accountQuery } from "../../shell/account"
import { AskNumber } from "../../shell/AskNumber"
import { InstallSteps, Step } from "../../shell/InstallSteps"

/** While somebody looks at the list, a computer that was just signed in or started is soon in it. */
const LOOK_MS = 5000

/** The title of a page or of a dialog. */
type Titled = { Title: ComponentType<{ children: ReactNode }> }

/** The computers of the account that do not let this browser in yet, and the asking of the one that is pressed. */
export function ComputerChoice({ Title }: Titled) {
  const asking = useAtomValue(farAsking)
  // Whoever leaves here waits for no answer any more.
  useEffect(() => cancelAsking, [])
  return asking ? <Asking Title={Title} {...asking} /> : <Choice Title={Title} />
}

function Choice({ Title }: Titled) {
  const { data: account } = useQuery({ ...accountQuery, refetchInterval: LOOK_MS })
  const { computers } = useNode()
  const [isNew, setNew] = useState(false)
  const others = account?.devices.filter(
    ({ id, kind }) => kind === "computer" && !computers.some((known) => known.id === id),
  )
  if (others && (isNew || others.length === 0))
    return (
      <>
        <Title>Install Veynode on {isNew || computers.length > 0 ? "another" : "your"} computer</Title>
        <InstallSteps>
          <Step
            what="Sign in there with the same email, in Settings under Account. Or in a terminal"
            command="vn login"
          />
        </InstallSteps>
        <p role="status" className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Spinner />
          It appears here by itself
        </p>
        {others.length > 0 && (
          <Button variant="ghost" size="lg" className="w-full" onClick={() => setNew(false)}>
            Back
          </Button>
        )}
      </>
    )
  return (
    <>
      <Title>Choose a computer</Title>
      {others ? (
        <div className="flex w-full flex-col gap-3">
          <Actions>
            {others.map((device) => (
              <ComputerRow key={device.id} {...device} />
            ))}
          </Actions>
          {others.some(isOff) && (
            <p className="px-3 text-sm text-muted-foreground">
              To connect one, start Veynode on it: <code>vn</code>
            </p>
          )}
          <Button variant="ghost" size="lg" onClick={() => setNew(true)}>
            Another computer
          </Button>
        </div>
      ) : (
        <Spinner className="mx-auto" />
      )}
    </>
  )
}

const isOff = ({ online, relay }: Device) => !online && relay

function ComputerRow(device: Device) {
  const { id, name, online } = device
  const icon = <Sticker kind="monitor" size={28} />
  if (online) return <Action icon={icon} name={name} onClick={() => askComputer({ id, name })} />
  // Not a button that cannot be pressed: that is too pale to read what there is to do.
  return (
    <Item size="sm" role="listitem" className="min-h-13 flex-nowrap py-1.5 text-muted-foreground">
      <ItemMedia className="w-7 translate-y-0! self-center! opacity-50 [&_svg]:size-5">{icon}</ItemMedia>
      <ItemContent className="min-w-0 gap-0">
        <ItemTitle className="block max-w-full truncate text-base">{name}</ItemTitle>
        {/* One that never had a line to the relay is of a version that knows none. */}
        <ItemDescription>{isOff(device) ? "Not connected" : "Update Veynode on it"}</ItemDescription>
      </ItemContent>
    </Item>
  )
}

const ENDED: Record<NonNullable<FarAsking["ended"]>, (name: string) => [title: string, detail?: string]> = {
  refused: (name) => [`${name} refused`],
  busy: () => ["Try again in a few minutes", "Another browser is asking, or there were too many tries."],
  gone: (name) => [`${name} did not answer`],
  off: (name) => [`${name} cannot be reached`],
}

function Asking({ Title, computer, number, isSame, isAllowed, ended }: Titled & FarAsking) {
  const { name } = computer
  if (ended) {
    const [title, detail] = ENDED[ended](name)
    return (
      <>
        <Title>{title}</Title>
        {detail && <p className="text-center text-sm text-balance text-muted-foreground">{detail}</p>}
        <Answers back="Back">
          <Button size="lg" onClick={() => askComputer(computer)}>
            Ask again
          </Button>
        </Answers>
      </>
    )
  }
  return (
    <>
      <Title>{name}</Title>
      {number === undefined ? (
        <Spinner className="mx-auto" />
      ) : (
        <>
          <AskNumber number={number} />
          <p className="text-center text-sm text-balance wrap-anywhere text-muted-foreground">
            {isAllowed
              ? `${name} allows it. Go on only if it showed the same number.`
              : `Press Allow on ${name} if it shows the same number.`}
          </p>
        </>
      )}
      <Answers back="Cancel">
        {number !== undefined && (
          <Button size="lg" disabled={isSame} onClick={confirmSame}>
            {isSame && <Spinner />}
            {isSame ? "Waiting for the computer" : isAllowed ? "It showed the same number" : "It shows the same number"}
          </Button>
        )}
      </Answers>
      {number !== undefined && !isAllowed && (
        <p className="text-center text-xs text-muted-foreground">
          Without a screen there: <code>vn allow {number}</code>
        </p>
      )}
    </>
  )
}

/** The way on, if there is one, and the way back to the list. */
const Answers = ({ back, children }: { back: string; children: ReactNode }) => (
  <div className="flex w-full flex-col gap-1">
    {children}
    <Button variant="ghost" size="lg" onClick={cancelAsking}>
      {back}
    </Button>
  </div>
)
